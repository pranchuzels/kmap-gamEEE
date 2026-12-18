"""Ranked Survival sessions, including lost responses and paused reviews."""

from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

from rest_framework.test import APITestCase

from .models import SurvivalRun


MODES = ("practice", "reverse", "optimize", "error")


def correct_answer(game):
    # The generator fixture has minimum A + B. Drills may reorder the terms,
    # split them or introduce bad labels or groups, so inspect the live prompt.
    if game["mode"] == "reverse":
        return {"groups": [[2, 3], [1, 3]], "term_indices": [1, 0]}
    if game["mode"] == "optimize":
        return {"answer": "A + B", "map_terms": [1, 2, 3]}
    if game["mode"] == "error":
        shapes = {"A": [1, 3], "B": [2, 3]}
        return {"error_indices": [
            i for i, term in enumerate(game["expression"].split(" + "))
            if shapes.get(term) != game["display_groups"][i]
        ]}
    return {"answer": "A + B"}


def ids(game):
    return {"session_id": game["session_id"], "question_id": game["question_id"]}


class SurvivalTests(APITestCase):
    def setUp(self):
        self.clock = self.enterContext(patch(
            "django.utils.timezone.now", return_value=datetime(2026, 4, 2, 12, tzinfo=timezone.utc)
        ))
        self.generate = self.enterContext(patch(
            "kmap.kmap_solver.randomizeQuestion", return_value=(2, "min", [1, 2, 3], [], [])
        ))

    def post(self, path, data, status=200):
        response = self.client.post(path, data, format="json")
        self.assertEqual(response.status_code, status, response.content)
        return response.json()

    def start(self, name="Ada"):
        return self.post("/start-survival", {"username": name})

    def expire(self, game):
        self.clock.return_value += timedelta(seconds=game["time_limit"])
        return self.post("/resume-survival", ids(game))

    def next_problem(self, review):
        return self.post("/next-survival", ids(review))

    def last_life(self, game):
        for _ in range(2):
            game = self.next_problem(self.expire(game))
        return game

    def test_four_mode_bags_progress_by_solved_count_with_fresh_server_clocks(self):
        game = self.start()
        self.assertIsNone(game["previous"])
        seen = []
        for score in range(12):
            level = min(3, 1 + score // 5)
            self.assertEqual(self.generate.call_args.kwargs["difficulty"], level)
            self.assertEqual(game["difficulty"], level)
            self.assertEqual(game["time_limit"], 60 * level)
            self.assertEqual(game["questions_solved"], score)
            self.assertEqual(game["question_id"], score + 1)
            self.assertEqual(game["lives"], 3)
            remaining = datetime.fromisoformat(game["expires_at"]) - datetime.fromisoformat(game["server_time"])
            self.assertEqual(remaining, timedelta(seconds=60 * level))
            self.assertEqual(game["q_groupings"], [])
            if game["mode"] == "practice":
                self.assertNotIn("expression", game)
            if game["mode"] == "reverse":
                self.assertEqual(game["q_terms"], [])
            for key in (
                "last_map", "answers", "feedback", "error_index", "error_indices", "errors",
                "explanation", "modes_left",
            ):
                self.assertNotIn(key, game)
            seen.append(game["mode"])
            self.clock.return_value += timedelta(seconds=11)
            payload = {
                **ids(game), **correct_answer(game), "questions_solved": 999,
                "mode": "forged", "lives": 99, "difficulty": 3,
            }
            game = self.post("/check-survival", payload)
            self.assertEqual(game["previous"]["mode"], seen[-1])
            self.assertTrue(game["previous"]["correct"])
            self.assertEqual(game, self.post("/check-survival", payload))
        for i in range(0, len(seen), 4):
            self.assertCountEqual(seen[i:i + 4], MODES)
        self.assertEqual(self.client.get("/survival-leaderboard").json()["leaderboard"], [])

    def test_timeout_and_resume_only_charge_the_issued_question_once(self):
        first = self.start()
        self.assertEqual(first, self.next_problem(first))
        self.clock.return_value += timedelta(seconds=20)
        early = self.post("/resume-survival", {"session_id": first["session_id"]})
        self.assertEqual(early["expires_at"], first["expires_at"])
        self.assertEqual(early["lives"], 3)
        self.clock.return_value += timedelta(seconds=40)
        late = {**ids(first), **correct_answer(first), "expires_at": "2099-01-01"}
        review = self.post("/check-survival", late)
        self.assertTrue(review["reviewing"])
        self.assertFalse(review["game_over"])
        self.assertEqual(ids(review), ids(first))
        self.assertEqual(review["questions_solved"], 0)
        self.assertEqual(review["lives"], 2)
        self.assertTrue(review["previous"]["timed_out"])
        self.assertFalse(review["previous"]["correct"])
        self.assertEqual(review["previous"]["question_id"], 1)
        self.assertEqual(review["last_map"]["feedback"]["kind"], "correct")
        for key in ("expires_at", "server_time", "time_limit", "q_terms", "leaderboard"):
            self.assertNotIn(key, review)
        self.assertEqual(review, self.post("/resume-survival", ids(first)))
        self.assertEqual(review, self.post("/check-survival", late))

        self.clock.return_value += timedelta(days=1)
        self.assertEqual(review, self.post("/resume-survival", {"session_id": first["session_id"]}))
        self.assertEqual(self.generate.call_count, 1)
        second = self.next_problem(review)
        self.assertEqual(second["question_id"], 2)
        self.assertEqual(datetime.fromisoformat(second["expires_at"]), self.clock.return_value + timedelta(seconds=60))
        self.assertEqual(second, self.next_problem(review))
        self.assertEqual(second, self.post("/check-survival", late))
        self.assertEqual(second, self.post("/resume-survival", ids(first)))
        self.assertEqual(self.generate.call_count, 2)
        self.clock.return_value += timedelta(days=1)
        timeout = self.post("/resume-survival", {"session_id": first["session_id"]})
        self.assertTrue(timeout["reviewing"])
        self.assertEqual(timeout["lives"], 1)
        self.assertTrue(timeout["last_map"]["q_groupings"])
        self.assertNotIn("submitted_answer", timeout["last_map"])
        self.assertNotIn("feedback", timeout["last_map"])
        self.assertEqual(timeout, self.next_problem(review))  # Stale Next cannot skip this review.
        third = self.next_problem(timeout)
        self.assertEqual(third["question_id"], 3)
        self.assertEqual(third["lives"], 1)
        self.assertEqual(third, self.post("/resume-survival", ids(second)))
        final = self.expire(third)
        self.assertTrue(final["game_over"])
        self.assertEqual(final["lives"], 0)
        self.assertEqual(final["questions_solved"], 0)
        self.assertEqual(final["rank"], 1)
        self.assertEqual(final["last_map"]["mode"], third["mode"])
        self.assertTrue(final["last_map"]["q_groupings"])
        self.assertNotIn("submitted_answer", final["last_map"])
        self.assertNotIn("feedback", final["last_map"])
        self.assertEqual(final, self.post("/check-survival", late))
        self.assertEqual(final, self.post("/resume-survival", ids(first)))
        self.assertEqual(final, self.next_problem(third))

    def test_syntax_mistake_keeps_points_and_generation_time_is_free(self):
        with patch("kmap.survival.sample", return_value=["practice", "optimize", "reverse", "error"]):
            first = self.start()
        second = self.post("/check-survival", {**ids(first), **correct_answer(first)})
        self.clock.return_value += timedelta(seconds=59)

        def slow_question(**kwargs):
            self.clock.return_value += timedelta(seconds=5)
            return self.generate.return_value

        self.generate.side_effect = slow_question
        typo = {**ids(second), "answer": "A+", "map_terms": [1, 2, 3]}
        review = self.post("/check-survival", typo)
        self.assertTrue(review["reviewing"])
        self.assertEqual(review["lives"], 2)
        self.assertEqual(review["questions_solved"], 1)
        self.assertFalse(review["previous"]["correct"])
        self.assertFalse(review["previous"]["timed_out"])
        self.assertEqual(review["previous"]["question_id"], 2)
        self.assertEqual(review["last_map"]["submitted_answer"], "A+")
        self.assertEqual(review["last_map"]["feedback"]["kind"], "syntax")
        self.assertEqual(review, self.post("/check-survival", {**typo, "answer": "A + B"}))
        self.clock.return_value += timedelta(minutes=10)
        third = self.next_problem(review)
        self.assertNotIn("feedback", third)
        self.assertNotIn("last_map", third)
        self.assertEqual(datetime.fromisoformat(third["expires_at"]), self.clock.return_value + timedelta(seconds=60))
        self.assertEqual(third, self.post("/check-survival", typo))

    def test_optimize_requires_both_map_and_expression_and_reviews_each_separately(self):
        with patch("kmap.survival.sample", return_value=["optimize", "practice", "reverse", "error"]):
            first = self.start()
        answer = {**ids(first), "answer": "A + B"}
        for fields in ({}, {"map_terms": None}, {"map_terms": [1, 1]}):
            self.post("/check-survival", {**answer, **fields}, status=400)
        review = self.post("/check-survival", {**answer, "map_terms": [0, 1, 3]})
        self.assertTrue(review["reviewing"])
        self.assertEqual(review["lives"], 2)
        self.assertEqual(review["questions_solved"], 0)
        last = review["last_map"]
        self.assertEqual(last["map_feedback"], {"missing": [2], "extra": [0]})
        self.assertEqual(last["submitted_map_terms"], [0, 1, 3])
        self.assertEqual(last["q_terms"], [1, 2, 3])
        self.assertEqual(last["feedback"]["kind"], "correct")
        self.assertEqual(last["prompt_expression"], first["expression"])
        self.assertEqual(last["expression"], "A + B")
        self.assertEqual(review, self.post("/resume-survival", ids(first)))
        second = self.next_problem(review)
        self.post("/check-survival", {**ids(second), **correct_answer(first)}, status=400)

    def test_late_incorrect_optimize_attempt_is_kept_without_changing_the_outcome(self):
        with patch("kmap.survival.sample", return_value=["optimize", "practice", "reverse", "error"]):
            game = self.start()
        self.clock.return_value += timedelta(seconds=61)
        late = {**ids(game), "answer": "A", "map_terms": [1, 2]}
        review = self.post("/check-survival", late)
        self.assertTrue(review["previous"]["timed_out"])
        self.assertFalse(review["previous"]["correct"])
        self.assertEqual(review["lives"], 2)
        self.assertEqual(review["questions_solved"], 0)
        last = review["last_map"]
        self.assertEqual(last["submitted_answer"], "A")
        self.assertEqual(last["submitted_map_terms"], [1, 2])
        self.assertEqual(last["map_feedback"]["missing"], [3])
        self.assertEqual(last["feedback"]["kind"], "wrong_values")
        self.assertEqual(review, self.post("/check-survival", {**ids(game), **correct_answer(game)}))

    def two_error_game(self):
        # The label on the first group and the cells of the second are wrong.
        board = {
            "mode": "error", "q_num_var": 2, "q_terms": [1, 2, 3], "q_dont_cares": [],
            "q_form": "min", "expression": "A' + B", "display_groups": [[1, 3], [0, 1]],
        }
        with (
            patch("kmap.survival.sample", return_value=["error", "practice", "reverse", "optimize"]),
            patch("kmap.survival.drills.generate", return_value=board),
        ):
            return self.start()

    def test_error_finder_requires_every_error_and_accepts_any_selection_order(self):
        game = self.two_error_game()
        for invalid in ([], [0, 0], [1, 2], [True], [[0]]):
            self.post("/check-survival", {**ids(game), "error_indices": invalid}, status=400)
        self.post("/check-survival", {**ids(game), "groups": [0, 1]}, status=400)
        partial = self.post("/check-survival", {**ids(game), "error_indices": [1]})
        self.assertTrue(partial["reviewing"])
        self.assertEqual(partial["lives"], 2)
        self.assertEqual(partial["questions_solved"], 0)
        last = partial["last_map"]
        self.assertEqual(last["submitted_error_indices"], [1])
        self.assertEqual(last["error_indices"], [0, 1])
        self.assertEqual([(e["index"], e["kind"]) for e in last["errors"]], [(0, "name"), (1, "group")])
        self.assertEqual(last["expression"], "A + B")
        self.assertEqual(partial, self.post("/resume-survival", ids(game)))

        complete = {**ids(self.two_error_game()), "error_indices": [1, 0]}
        next_game = self.post("/check-survival", complete)
        self.assertEqual(next_game["lives"], 3)
        self.assertEqual(next_game["questions_solved"], 1)
        self.assertEqual(next_game, self.post("/check-survival", complete))

    def test_error_finder_timeout_preserves_late_picks_without_awarding_points(self):
        game = self.two_error_game()
        self.clock.return_value += timedelta(seconds=game["time_limit"])
        review = self.post("/check-survival", {**ids(game), "error_indices": [1, 0]})
        self.assertTrue(review["previous"]["timed_out"])
        self.assertEqual(review["questions_solved"], 0)
        self.assertEqual(review["last_map"]["submitted_error_indices"], [1, 0])
        self.assertEqual(review["last_map"]["error_indices"], [0, 1])
        self.assertEqual(review, self.post("/resume-survival", ids(game)))
        unanswered = self.expire(self.two_error_game())["last_map"]
        self.assertEqual(unanswered["error_indices"], [0, 1])
        self.assertNotIn("submitted_error_indices", unanswered)

    def test_failed_answers_preserve_a_review_of_each_final_mode(self):
        for mode in MODES:
            others = [name for name in MODES if name != mode]
            with self.subTest(mode=mode), patch("kmap.survival.sample", return_value=[*others[:2], mode, others[2]]):
                game = self.last_life(self.start())
                self.assertEqual(game["mode"], mode)
                if mode == "reverse":
                    wrong = {"groups": [[2, 3], [1, 3]], "term_indices": [0, 1]}
                elif mode == "error":
                    # Older clients can still submit a single scalar index.
                    wrong = {"error_index": 1 - correct_answer(game)["error_indices"][0]}
                else:
                    wrong = {**correct_answer(game), "answer": "A+"}
                final = self.post("/check-survival", {**ids(game), **wrong})
                self.assertFalse(final["previous"]["timed_out"])
                self.assertFalse(final["previous"]["correct"])
                self.assertEqual(final["lives"], 0)
                last = final["last_map"]
                self.assertEqual(last["mode"], mode)
                self.assertEqual(last["q_terms"], [1, 2, 3])
                self.assertTrue(last["q_groupings"])
                self.assertCountEqual(last["expression"].split(" + "), ["A", "B"])
                if mode == "error":
                    self.assertEqual(last["submitted_error_indices"], [wrong["error_index"]])
                    self.assertEqual(last["error_indices"], correct_answer(game)["error_indices"])
                    self.assertTrue(last["explanation"])
                elif mode == "reverse":
                    self.assertEqual(last["feedback"]["kind"], "different_groups")
                    self.assertEqual(last["term_indices"], wrong["term_indices"])
                else:
                    self.assertEqual(last["feedback"]["kind"], "syntax")
                    self.assertEqual(last["submitted_answer"], "A+")
                self.assertEqual(final, self.post("/resume-survival", ids(game)))

    def test_only_finished_runs_rank_and_ties_do_not_reveal_session_ids(self):
        self.start("Eve")
        for name, solved in [("Ada", 1), ("Bob", 0), ("Ada", 1)]:
            game = self.start(name)
            if solved:
                game = self.post("/check-survival", {**ids(game), **correct_answer(game)})
            final = self.expire(self.last_life(game))
        self.assertEqual(final["rank"], 1)
        self.assertEqual([row["is_current"] for row in final["leaderboard"]], [False, True, False])
        public = self.client.get("/survival-leaderboard").json()["leaderboard"]
        self.assertEqual([row["rank"] for row in public], [1, 1, 3])
        self.assertEqual([row["questions_solved"] for row in public], [1, 1, 0])
        for row in public:
            self.assertEqual(set(row), {"rank", "username", "questions_solved", "is_current"})
            self.assertFalse(row["is_current"])

    def test_invalid_requests_do_not_advance_and_generation_failure_rolls_back(self):
        self.post("/start-survival", {"username": "x"}, status=400)
        self.post("/resume-survival", {"session_id": str(uuid4())}, status=404)
        self.post("/resume-survival", {"session_id": "bad"}, status=400)
        with patch("kmap.survival.sample", return_value=list(MODES)):
            game = self.start()
        for fields in ({"question_id": True}, {"answer": 1}, {"groups": [[0]]}, {"error_index": 0}):
            self.post("/check-survival", {**ids(game), **fields}, status=400)
        self.post("/check-survival", {"session_id": game["session_id"], "answer": "A + B"}, status=400)
        self.post("/next-survival", {"session_id": game["session_id"]}, status=400)
        self.post("/next-survival", {**ids(game), "question_id": True}, status=400)
        self.generate.side_effect = RuntimeError("generation failed")
        with self.assertRaises(RuntimeError):
            self.post("/check-survival", {**ids(game), "answer": "A + B"})
        self.assertEqual(game, self.post("/resume-survival", ids(game)))
        review = self.post("/check-survival", {**ids(game), "answer": "B"})
        with self.assertRaises(RuntimeError):
            self.next_problem(review)
        self.assertEqual(review, self.post("/resume-survival", ids(game)))
        self.assertEqual(SurvivalRun.objects.count(), 1)
