"""Check practice explanations and postgame Time Attack feedback."""

from unittest.mock import patch

from rest_framework.test import APITestCase

from . import gameplay


class PracticeFeedbackTests(APITestCase):
    def setUp(self):
        generator = patch("kmap.kmap_solver.randomizeQuestion", return_value=(2, "min", [1, 3], [], []))
        self.generate = generator.start()
        self.addCleanup(generator.stop)

    def submit(self, token, expression):
        user = {"practice_token": token, "answer": expression, "score": 1234}
        response = self.client.post("/game", {"type": 0, "user": user}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def practice(self, size, form, cells, xs=(), score=0):
        self.generate.return_value = size, form, cells, list(xs), []
        return gameplay.practice("Ada", 5, True, score)["practice_token"]

    def test_invalid_input_is_distinct_from_wrong_form_and_keeps_streak(self):
        for form, wrong_form, correct in [("min", "(A+B)(A+B')", "A"), ("max", "AB+A'B", "(A')")]:
            token = self.practice(2, form, [1, 3], score=4)
            for answer, result, kind in [
                ("C", -1, "syntax"), ("A!", -1, "syntax"), ("A+", -2, "syntax"),
                ("(A", -2, "syntax"), (wrong_form, -2, "wrong_form"),
            ]:
                with self.subTest(form=form, answer=answer):
                    response = self.submit(token, answer)
                    self.assertEqual(response["result"], result)
                    self.assertEqual(response["feedback"]["kind"], kind)
                    self.assertTrue(response["feedback"]["message"])
                    self.assertNotIn("minimum", response["feedback"])
                    self.assertNotIn("retry_token", response)
                    self.assertNotIn("next_user", response)
                    self.assertEqual(response["answers"], [])
            self.assertEqual(self.submit(token, correct)["next_user"]["score"], 5)

    def test_wrong_values_ignore_xs_and_retry_keeps_map_but_loses_streak(self):
        for form, wrong, correct in [("min", "A", "A'B"), ("max", "(A')", "(A+B')")]:
            token = self.practice(3, form, [1, 5], [2, 6], score=8)
            self.generate.return_value = 2, "min", [0], [], []
            response = self.submit(token, wrong)
            self.assertEqual(response["result"], 0)
            self.assertEqual(response["next_user"]["score"], 0)
            self.assertEqual(response["next_user"]["q_terms"], [0])
            hint = response["feedback"]
            self.assertEqual(hint["kind"], "wrong_values")
            self.assertEqual(hint["missing"], [1, 5])
            self.assertEqual(hint["extra"], [3, 7])
            self.assertIn("A=1, B=1, C=0", hint["message"])
            retry = self.submit(response["retry_token"], correct)
            self.assertEqual(retry["result"], 1)
            self.assertEqual(retry["next_user"]["score"], 1)
            self.assertNotIn("retry_token", retry)

    def test_nonminimal_groups_are_explained_and_counted_before_deduplication(self):
        for form, expression, groups, literals, action in [
            ("min", "AA", 1, 2, "one copy"),
            ("max", "(A'+A')", 1, 2, "one copy"),
            ("min", "A+AB", 2, 3, "Remove group 2"),
            ("max", "(A')(A'+B)", 2, 3, "Remove group 2"),
            ("min", "A+BB'", 2, 3, "complement"),
            ("max", "(A')(B+B')", 2, 3, "complement"),
            ("min", "AB+AB'", 2, 4, "Drop B"),
            ("max", "(A'+B)(A'+B')", 2, 4, "Drop B"),
        ]:
            with self.subTest(form=form, expression=expression):
                response = self.submit(self.practice(2, form, [1, 3]), expression)
                self.assertEqual(response["result"], 0)
                self.assertTrue(response["retry_token"])
                hint = response["feedback"]
                self.assertEqual(hint["kind"], "nonminimal")
                self.assertEqual(hint["missing"], [])
                self.assertEqual(hint["extra"], [])
                self.assertEqual(hint["submitted"], {"groups": groups, "literals": literals})
                self.assertEqual(hint["minimum"], {"groups": 1, "literals": 1})
                self.assertIn(action, hint["message"])

    def test_same_number_of_groups_can_still_use_too_many_literals(self):
        token = self.practice(3, "min", [1, 5, 6], [2, 4, 7])
        hint = self.submit(token, "A'B+AB'")["feedback"]
        self.assertEqual(hint["kind"], "nonminimal")
        self.assertEqual(hint["submitted"], {"groups": 2, "literals": 4})
        self.assertEqual(hint["minimum"], {"groups": 2, "literals": 3})

    def test_alternate_optimum_shows_the_players_group(self):
        for form, expression in [("min", "B'"), ("max", "(B)")]:
            response = self.submit(self.practice(2, form, [0], [1, 2]), expression)
            self.assertEqual(response["feedback"]["kind"], "correct")
            self.assertEqual(response["feedback"]["terms"], [expression])
            self.assertEqual(response["q_groupings"], [[0, 0, 0, 0, 0, 1, 2, 0]])

    def test_colors_follow_submitted_group_order(self):
        for form, answer, terms in [
            ("min", "b + a", ["B", "A"]), ("max", "(B’)(A')", ["(B')", "(A')"]),
        ]:
            response = self.submit(self.practice(2, form, [1, 2, 3]), answer)
            self.assertEqual(response["feedback"]["terms"], terms)
            self.assertEqual(response["q_groupings"], [
                [0, 0, 0, 1, 0, 1, 2, 0],
                [1, 0, 0, 0, 1, 2, 1, 0],
            ])

    def test_incorrect_daily_answer_returns_no_hints_or_retry_token(self):
        daily = self.client.post("/user", {"username": "Ada", "difficulty": "timed"}, format="json").json()
        user = {"session_id": daily["session_id"], "answer": "AA"}
        wrong = self.client.post("/game", {"type": 0, "user": user}, format="json").json()
        self.assertEqual(wrong, {"result": 0, "answers": []})

    def test_disqualified_attack_reviews_match_practice_feedback(self):
        start = {"username": "Ada", "difficulty": 1}
        for form, answer, kind in [
            ("min", " b ", "wrong_values"),
            ("max", "(B')", "wrong_values"),
            ("min", "A!", "syntax"),
            ("min", "(A+B)(A+B')", "wrong_form"),
            ("max", "AB+A'B", "wrong_form"),
            ("min", "AA", "nonminimal"),
            ("max", " (a’ + b) (a’ + b’) ", "nonminimal"),
        ]:
            with self.subTest(form=form, answer=answer):
                token = self.practice(2, form, [1, 3])
                expected = self.submit(token, answer)["feedback"]
                self.assertEqual(expected["kind"], kind)

                run = self.client.post("/start-time-attack", start, format="json").json()
                data = {"session_id": run["session_id"], "question_id": run["question_id"], "answer": answer}
                outcome = self.client.post("/check-time-attack", data, format="json").json()
                self.assertTrue(outcome["game_over"])
                self.assertFalse(outcome["is_valid"])
                for field in ("feedback", "submitted_answer", "retry_token", "answers", "q_groupings"):
                    self.assertNotIn(field, outcome)
                review = outcome["last_map"]
                self.assertEqual(review["submitted_answer"], answer)
                self.assertEqual(review["feedback"], expected)
                self.assertNotIn("retry_token", review)
