from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

from django.core import signing
from rest_framework.test import APITestCase

from .gameplay import PRACTICE_SALT
from .kmap_solver import tutorial_solve
from .models import DailyChallenge, DailyChallengeResult, TimeAttackResult


# A different map from the opening A. The solver groups three zeros and an X for (B').
NEXT_QUESTION = (3, "max", [1, 3, 5], [7], [[0, 0, 0, 0, 1, 2, 2, 0]])


class GameplayTests(APITestCase):
    def setUp(self):
        start = datetime(2026, 4, 2, 12, tzinfo=timezone.utc)
        clock = patch("django.utils.timezone.now", return_value=start)
        self.now = clock.start()
        self.addCleanup(clock.stop)

        # This map simplifies to A. Exercise the real grader on each submission.
        generator = patch(
            "kmap.kmap_solver.randomizeQuestion",
            autospec=True,
            return_value=(2, "min", [1, 3], [], []),
        )
        self.generate = generator.start()
        self.addCleanup(generator.stop)

    def post(self, path, data, status=200):
        response = self.client.post(path, data, format="json")
        self.assertEqual(response.status_code, status, response.content)
        return response.json()

    def answer(self, game, expression, **overrides):
        user = {**game, **overrides, "answer": expression}
        return self.post("/game", {"type": 0, "user": user})

    def start_attack(self, username="Ada"):
        return self.post("/start-time-attack", {"username": username, "difficulty": 1})

    def check_attack(self, game, answer, **overrides):
        return self.post("/check-time-attack", {
            "session_id": game["session_id"],
            "question_id": game["question_id"],
            "answer": answer,
            **overrides,
        })

    def assert_attack_review(self, result, issued, submitted_answer=None):
        self.assertTrue(result["game_over"])
        self.assertNotIn("submitted_answer", result)
        self.assertNotIn("feedback", result)
        board = {key: issued[key] for key in ("q_num_var", "q_form", "q_terms", "q_dont_cares")}
        solution = tutorial_solve(
            board["q_num_var"], board["q_terms"], board["q_dont_cares"], board["q_form"]
        )
        review = result["last_map"].copy()
        if submitted_answer is not None:
            self.assertEqual(review.pop("submitted_answer"), submitted_answer)
            self.assertTrue(review.pop("feedback")["message"])
        self.assertEqual(review, {
            **board, "expression": solution["expression"], "q_groupings": solution["groupings"],
        })

    def test_practice_stays_anonymous_through_grading_retries_and_advancement(self):
        for mode in ["easy", "medium", "hard", "progressive"]:
            with self.subTest(mode=mode):
                first = self.post("/user", {"difficulty": mode})
                second = self.answer(first, "A", username="Ada")["next_user"]
                self.assertEqual(second["score"], 1)
                wrong = self.answer(second, "B")
                self.assertEqual(wrong["next_user"]["score"], 0)
                retry = wrong["retry_token"]
                self.assertNotIn("username", signing.loads(retry, salt=PRACTICE_SALT))
                recovered = self.answer({"practice_token": retry}, "A")["next_user"]
                self.assertEqual(recovered["score"], 1)
                for game in (first, second, wrong["next_user"], recovered):
                    self.assertNotIn("username", game)
                    signed = signing.loads(game["practice_token"], salt=PRACTICE_SALT)
                    self.assertNotIn("username", signed)

    def test_practice_accepts_blank_and_legacy_named_requests(self):
        for name in (None, "", "   "):
            game = self.post("/user", {"difficulty": "easy", "username": name})
            self.assertNotIn("username", game)
        named = self.post("/user", {"difficulty": "easy", "username": " Ada "})
        self.assertEqual(named["username"], "Ada")
        self.assertEqual(self.answer(named, "A")["next_user"]["username"], "Ada")
        for invalid in ("Ab", "Ada!", 123):
            self.post("/user", {"difficulty": "easy", "username": invalid}, status=400)

    def test_ranked_starts_still_require_a_valid_name(self):
        for path, mode in [("/user", "timed"), ("/start-time-attack", 1)]:
            for fields in ({}, {"username": None}, {"username": " "}, {"username": "Ada!"}):
                with self.subTest(path=path, fields=fields):
                    self.post(path, {"difficulty": mode, **fields}, status=400)
        self.generate.assert_not_called()

    def test_regenerate_requires_a_signed_practice_question(self):
        for data in [{}, {"session_id": str(uuid4())}, {"practice_token": "bad"},
                     {"practice_token": None}, {"practice_token": ["bad"]}]:
            self.post("/regenerate-practice", data, status=400)
        self.generate.assert_not_called()

    def test_regenerate_from_retry_keeps_reset_streak_and_skips_duplicate_maps(self):
        first = self.post("/user", {"difficulty": "easy"})
        second = self.answer(first, "A")["next_user"]
        self.assertEqual(second["score"], 1)
        wrong = self.answer(second, "B")
        self.generate.side_effect = [(2, "min", [3, 1], [], []), NEXT_QUESTION]
        replacement = self.post("/regenerate-practice", {"practice_token": wrong["retry_token"]})
        self.assertEqual(replacement["score"], 0)
        self.assertEqual(replacement["q_terms"], NEXT_QUESTION[2])
        self.generate.side_effect = None
        self.assertEqual(self.answer(replacement, "(B')")["next_user"]["score"], 1)

    def test_regeneration_failure_leaves_original_question_gradable(self):
        first = self.post("/user", {"difficulty": "easy"})
        # This fixture always generates the same question.
        self.post("/regenerate-practice", {"practice_token": first["practice_token"]}, status=409)
        self.assertEqual(self.answer(first, "A")["result"], 1)

    def test_progressive_keeps_preference_across_levels_and_reset(self):
        game = self.post("/user", {
            "username": "Ada", "difficulty": "progressive", "allow_dont_cares": False,
        })
        for score in range(1, 11):
            game = self.answer(game, "A")["next_user"]
            self.assertEqual(game["score"], score)
            self.assertFalse(game["allow_dont_cares"])
            level = 1 + score // 5
            self.generate.assert_called_with(difficulty=level, num_dc_override=0)

        game = self.answer(game, "B")["next_user"]
        self.assertEqual(game["score"], 0)
        self.assertFalse(game["allow_dont_cares"])
        self.generate.assert_called_with(difficulty=1, num_dc_override=0)

    def test_practice_forms_are_signed_and_daily_is_unchanged(self):
        first = self.post("/user", {"difficulty": "easy"})
        self.assertFalse(first["reverse"])
        self.assertEqual(first["forms"], ["min", "max"])
        self.generate.assert_called_with(difficulty=1, num_dc_override=None)
        for form, answer in [("min", "A"), ("max", "(A')")]:
            self.generate.return_value = (2, form, [1, 3], [], [])
            first = self.post("/user", {"difficulty": "easy", "forms": [form]})
            self.generate.assert_called_with(difficulty=1, num_dc_override=None, form_override=form)
            next_game = self.answer(first, answer, forms=["min", "max"], reverse=True)["next_user"]
            self.assertEqual(next_game["forms"], [form])
            self.assertFalse(next_game["reverse"])
            self.generate.assert_called_with(difficulty=1, num_dc_override=None, form_override=form)

        daily = self.post("/user", {
            "difficulty": "timed", "username": "Ada", "reverse": True, "forms": ["min"],
        })
        self.generate.assert_called_with(difficulty=3)
        self.assertEqual(daily["q_terms"], [1, 3])
        self.assertNotIn("expression", daily)
        self.assertNotIn("reverse", daily)

    def test_invalid_practice_choices_and_reverse_flags_are_rejected(self):
        for forms in [[], "min", ["other"], ["max", "max"], [["min"]], None]:
            self.post("/user", {"difficulty": "easy", "forms": forms}, status=400)
        for path, difficulty in [("/user", "easy"), ("/start-time-attack", 1)]:
            for value in (1, "true", None):
                self.post(path, {"username": "Ada", "difficulty": difficulty, "reverse": value}, status=400)
        self.generate.assert_not_called()

    def test_reverse_practice_uses_signed_prompt_and_keeps_settings_on_retry(self):
        self.generate.return_value = NEXT_QUESTION
        game = self.post("/user", {"difficulty": "progressive", "forms": ["max"], "reverse": True})
        self.assertEqual(game["expression"], "(B')")
        self.assertEqual(game["q_dont_cares"], [7])
        signed = signing.loads(game["practice_token"], salt=PRACTICE_SALT)
        for prompt in (game, signed):
            self.assertEqual(prompt["q_terms"], [])
            self.assertEqual(prompt["q_groupings"], [])

        # These groups match the required cells but split the prompt's one group.
        user = {**game, "groups": [[1, 3], [5]], "reverse": False, "expression": "(A)", "score": 99}
        wrong = self.post("/game", {"type": 0, "user": user})
        self.assertEqual(wrong["result"], 0)
        self.assertEqual(wrong["feedback"]["kind"], "different_groups")
        self.assertEqual(wrong["next_user"]["score"], 0)
        retry = {"practice_token": wrong["retry_token"], "groups": [[1, 3, 5, 7]]}
        correct = self.post("/game", {"type": 0, "user": retry})
        self.assertEqual(correct["result"], 1)
        self.assertEqual(correct["submitted_answer"], game["expression"])
        self.assertEqual(correct["next_user"]["score"], 1)
        for outcome in (wrong, correct):
            self.assertEqual(outcome["q_terms"], [1, 3, 5])
            self.assertEqual(outcome["q_groupings"], tutorial_solve(3, [1, 3, 5], [7], "max")["groupings"])
            self.assertEqual(outcome["answers"], [game["expression"]])
            following = outcome["next_user"]
            self.assertTrue(following["reverse"])
            self.assertEqual(following["forms"], ["max"])
            self.assertEqual(following["q_terms"], [])
        self.generate.assert_called_with(difficulty=1, num_dc_override=None, form_override="max")

    def test_reverse_practice_shows_the_prompt_colors_when_groups_are_reordered(self):
        self.generate.return_value = (2, "min", [1, 2, 3], [], [])
        game = self.post("/user", {"difficulty": "easy", "reverse": True})
        user = {**game, "groups": [[2, 3], [1, 3]]}
        correct = self.post("/game", {"type": 0, "user": user})
        self.assertEqual(correct["result"], 1)
        self.assertEqual(correct["answers"], ["A + B"])
        self.assertEqual(correct["submitted_answer"], "B + A")
        self.assertEqual(correct["q_groupings"], tutorial_solve(2, [1, 2, 3], [])["groupings"])

    def test_reverse_practice_grades_assignments_against_the_signed_prompt_and_allows_retry(self):
        self.generate.return_value = (2, "min", [1, 2, 3], [], [])
        game = self.post("/user", {"difficulty": "easy", "reverse": True})
        user = {**game, "expression": "B + A", "groups": [[2, 3], [1, 3]]}
        for indices in (None, [0], [1, 1], [0, 2]):
            self.post("/game", {"type": 0, "user": {**user, "term_indices": indices}}, status=400)

        wrong = self.post("/game", {"type": 0, "user": {**user, "term_indices": [0, 1]}})
        self.assertEqual(wrong["result"], 0)
        self.assertEqual(wrong["feedback"]["kind"], "different_groups")
        self.assertEqual(wrong["term_indices"], [0, 1])
        self.assertEqual(wrong["submitted_answer"], "B + A")
        self.assertEqual(wrong["answers"], ["A + B"])
        self.assertNotIn("term_indices", wrong["next_user"])
        retry = {**user, "practice_token": wrong["retry_token"], "term_indices": [1, 0]}
        correct = self.post("/game", {"type": 0, "user": retry})
        self.assertEqual(correct["result"], 1)
        self.assertEqual(correct["next_user"]["score"], 1)
        self.assertNotIn("term_indices", correct)

    def test_submission_kind_must_match_the_issued_mode(self):
        reverse = self.post("/user", {"difficulty": "easy", "reverse": True})
        for fields in ({"answer": "A"}, {"answer": "A", "groups": [[1, 3]]}, {"groups": [[0, 3]]}):
            user = {**reverse, "reverse": False, **fields}
            self.post("/game", {"type": 0, "user": user}, status=400)
        game = self.post("/user", {"difficulty": "easy"})
        user = {**game, "reverse": True, "groups": [[1, 3]]}
        self.post("/game", {"type": 0, "user": user}, status=400)
        self.post("/game", {"type": 0, "user": {**game, "answer": "A", "term_indices": [0]}}, status=400)
        self.post("/check-time-attack", {**self.start_attack(), "reverse": True, "groups": [[1, 3]]}, status=400)

    def test_only_the_issued_practice_question_and_score_are_used(self):
        game = self.post("/user", {"username": "Ada", "difficulty": "medium"})
        wrong = self.answer(game, "B", q_terms=[2, 3], score=100, result=1)
        self.assertEqual(wrong["result"], 0)
        self.assertEqual(wrong["next_user"]["score"], 0)
        self.assertEqual(self.answer(game, "A", score=99)["next_user"]["score"], 1)
        malformed = self.answer(game, "A+")
        self.assertLess(malformed["result"], 0)
        self.assertNotIn("next_user", malformed)
        self.assertEqual(malformed["answers"], [])
        self.post("/game", {"type": 0, "user": {
            "practice_token": game["practice_token"] + "x", "answer": "A",
        }}, status=400)

    def test_daily_recovers_lost_start_without_publicly_exposing_a_board(self):
        start = {"username": "Ada", "difficulty": "timed", "start_id": str(uuid4())}
        first = self.post("/user", start)
        self.assertEqual(first["q_groupings"], [])
        self.now.return_value += timedelta(seconds=9)
        second = self.post("/user", {**start, "username": "  ADA "})
        self.assertEqual(second["session_id"], first["session_id"])
        self.assertEqual(second["time_started"], first["time_started"])
        self.post("/user", {**start, "start_id": str(uuid4())}, status=409)
        for path in ("/daily-challenge", "/daily-leaderboard"):
            public = self.client.get(path, {"username": "Ada"}).json()
            for key in ("terms", "groupings", "session_id", "start_id", "q_terms"):
                self.assertNotIn(key, public)

    def test_legacy_daily_x_and_unfinished_result_are_repaired(self):
        challenge = DailyChallenge.objects.create(
            date=self.now.return_value.date(), num_var=2, form="min",
            terms=[1, 3], dont_cares=[3, 3], groupings=[],
        )
        legacy = DailyChallengeResult.objects.create(username="Ada", daily_challenge=challenge)
        first = self.post("/user", {"username": "Ada", "difficulty": "timed"})
        self.assertEqual(first["q_terms"], [1])
        self.assertEqual(first["q_dont_cares"], [3])
        self.now.return_value += timedelta(seconds=7)
        self.assertEqual(self.answer(first, "A")["elapsed_seconds"], 7)
        legacy.refresh_from_db()
        self.assertEqual(legacy.completion_time_seconds, 7)
        self.assertEqual(self.post("/finish-timed", first)["rank"], 1)

    def test_no_partial_daily_record_on_generator_failure(self):
        self.generate.side_effect = RuntimeError("generation failed")
        with self.assertRaises(RuntimeError):
            self.post("/user", {"username": "Ada", "difficulty": "timed"})
        self.assertFalse(DailyChallenge.objects.exists())

    def test_daily_resume_keeps_clock_and_wrong_answer_cannot_finish(self):
        start = {"username": "Ada", "difficulty": "timed"}
        game = self.post("/user", start)
        session = {"session_id": game["session_id"]}
        self.now.return_value += timedelta(seconds=10)
        self.post("/user", start, status=409)
        resumed = self.post("/user", {**start, **session})
        self.assertEqual(resumed["time_started"], game["time_started"])

        # The submitted map would make B correct. The issued map requires A.
        wrong = self.answer(resumed, "B", q_terms=[2, 3])
        self.assertEqual(wrong["result"], 0)
        self.assertEqual(wrong["answers"], [])
        premature = self.client.post("/finish-timed", session, format="json")
        self.assertIn(premature.status_code, range(400, 500))
        self.assertFalse(DailyChallengeResult.objects.exists())

        self.assertEqual(self.answer(resumed, "A")["result"], 1)
        self.now.return_value += timedelta(seconds=15)
        replay = self.client.post("/game", {
            "type": 0, "user": {**resumed, "answer": "A"},
        }, format="json")
        self.assertIn(replay.status_code, (200, 409))
        self.post("/user", start, status=409)
        for _ in range(2):
            result = self.post("/finish-timed", {**session, "elapsed_seconds": 1})
            self.assertEqual(result["elapsed_seconds"], 10)
        self.assertEqual(DailyChallengeResult.objects.get().completion_time_seconds, 10)

    def test_daily_completion_belongs_to_the_day_the_map_was_issued(self):
        start = self.now.return_value.replace(hour=23, minute=59, second=58)
        self.now.return_value = start
        game = self.post("/user", {"username": "Ada", "difficulty": "timed"})
        self.now.return_value += timedelta(seconds=7)
        self.post("/user", {"username": "Maya", "difficulty": "timed"})
        self.answer(game, "A", time_started=self.now.return_value.isoformat())
        result = self.post("/finish-timed", {"session_id": game["session_id"]})
        self.assertEqual(result["elapsed_seconds"], 7)
        self.assertEqual(DailyChallengeResult.objects.get().daily_challenge.date, start.date())

    def test_attack_retries_and_client_counts_cannot_add_points(self):
        first = self.start_attack()
        session = {"session_id": first["session_id"]}
        self.generate.return_value = NEXT_QUESTION
        second = self.check_attack(first, "A", questions_solved=99)
        self.assertNotEqual(first["q_terms"], second["q_terms"])
        self.assertEqual(second["questions_solved"], 1)
        self.assertEqual(second["question_id"], first["question_id"] + 1)
        retry = self.check_attack(first, "A")
        self.assertEqual(retry["question_id"], second["question_id"])
        self.assertEqual(retry["questions_solved"], 1)

        forged = {**session, "is_valid": True, "questions_solved": 99, "time_remaining": 0}
        early = self.post("/finish-time-attack", forged)
        for live in (first, second, retry, early):
            self.assertFalse(live["game_over"])
            self.assertEqual(live["q_groupings"], [])
            for key in ("last_map", "expression", "answers", "groupings", "hint", "feedback", "submitted_answer"):
                self.assertNotIn(key, live)
        self.assertFalse(TimeAttackResult.objects.exists())

        self.now.return_value += timedelta(seconds=first["time_remaining"])
        for _ in range(2):
            result = self.post("/finish-time-attack", forged)
            self.assert_attack_review(result, second)
            self.assertEqual(result["rank"], 1)
            self.assertTrue(result["leaderboard"][0]["is_current"])
        self.assertEqual(TimeAttackResult.objects.get().questions_solved, 1)

    def test_reverse_attack_resumes_hidden_prompt_and_ranks_separately_on_expiry(self):
        TimeAttackResult.objects.create(username="Bob", difficulty=1, questions_solved=12)
        first = self.post("/start-time-attack", {"username": "Ada", "difficulty": 1, "reverse": True})
        self.assertEqual(first["expression"], "A")
        session = {"session_id": first["session_id"], "reverse": False}
        check = {**session, "question_id": 1}
        for fields in ({"answer": "A"}, {"groups": []}, {"groups": [[4]]}):
            self.post("/check-time-attack", {**check, **fields}, status=400)

        self.generate.return_value = NEXT_QUESTION
        self.now.return_value += timedelta(seconds=7)
        submitted = {**check, "groups": [[1, 3]], "questions_solved": 99}
        second = self.post("/check-time-attack", submitted)
        stale = self.post("/check-time-attack", submitted)
        resumed = self.post("/finish-time-attack", session)
        for live in (first, second, stale, resumed):
            self.assertTrue(live["reverse"])
            self.assertEqual(live["q_terms"], [])
            self.assertEqual(live["q_groupings"], [])
            self.assertEqual(live["expires_at"], first["expires_at"])
            for key in ("feedback", "last_map", "answers", "submitted_answer"):
                self.assertNotIn(key, live)
        self.assertEqual(stale, resumed)
        self.assertEqual(second, {**resumed, "result": 1})
        self.assertEqual(resumed["expression"], "(B')")
        self.assertEqual(resumed["time_remaining"], 53)
        self.assertEqual(resumed["questions_solved"], 1)
        self.assertFalse(TimeAttackResult.objects.filter(reverse=True).exists())

        self.now.return_value += timedelta(seconds=53)
        final = self.post("/check-time-attack", {**session, "question_id": 2, "groups": [[1, 3, 5, 7]]})
        self.assertEqual(final, self.post("/finish-time-attack", session))
        self.assertTrue(final["reverse"])
        self.assertEqual(final["questions_solved"], 1)
        self.assertEqual(final["rank"], 1)
        self.assertEqual([row["username"] for row in final["leaderboard"]], ["Ada"])
        review = final["last_map"]
        self.assertTrue(review["reverse"])
        self.assertEqual(review["q_terms"], [1, 3, 5])
        self.assertEqual(review["expression"], resumed["expression"])
        self.assertEqual(review["q_groupings"], tutorial_solve(3, [1, 3, 5], [7], "max")["groupings"])
        self.assertNotIn("feedback", review)
        self.assertNotIn("submitted_answer", review)
        for query, name in [({}, "Bob"), ({"reverse": "true"}, "Ada")]:
            rows = self.client.get("/time-attack-leaderboard", {"difficulty": 1, **query}).json()["leaderboard"]
            self.assertEqual([row["username"] for row in rows], [name])

    def test_wrong_reverse_attack_reviews_the_issued_board_without_awarding_points(self):
        first = self.post("/start-time-attack", {"username": "Ada", "difficulty": 1, "reverse": True})
        second = self.post("/check-time-attack", {**first, "groups": [[1, 3]]})
        forged = {**second, "q_terms": [2, 3], "expression": "B", "groups": [[2, 3]]}
        final = self.post("/check-time-attack", forged)
        self.assertFalse(final["is_valid"])
        self.assertEqual(final, self.post("/finish-time-attack", first))
        review = final["last_map"]
        self.assertTrue(review["reverse"])
        self.assertEqual(review["q_terms"], [1, 3])
        self.assertEqual(review["expression"], "A")
        self.assertEqual(review["submitted_answer"], "B")
        self.assertEqual(review["feedback"]["missing"], [1])
        self.assertEqual(review["feedback"]["extra"], [2])
        self.assertNotIn("term_indices", review)
        self.assertFalse(TimeAttackResult.objects.exists())

    def test_reverse_attack_only_returns_assignments_in_the_failed_map_review(self):
        self.generate.return_value = (2, "min", [1, 2, 3], [], [])
        first = self.post("/start-time-attack", {"username": "Ada", "difficulty": 1, "reverse": True})
        submission = {"session_id": first["session_id"], "question_id": 1, "groups": [[2, 3], [1, 3]]}
        for indices in (None, [0, 0], [False, 1], [2, 1]):
            self.post("/check-time-attack", {**submission, "term_indices": indices}, status=400)
        second = self.post("/check-time-attack", {**submission, "term_indices": [1, 0]})
        self.assertEqual(second["questions_solved"], 1)
        self.assertEqual(second["question_id"], 2)
        for live in (first, second, self.post("/finish-time-attack", first)):
            self.assertNotIn("term_indices", live)
            self.assertNotIn("feedback", live)
            self.assertEqual(live["q_groupings"], [])

        wrong = {**submission, "question_id": 2, "term_indices": [0, 1]}
        final = self.post("/check-time-attack", wrong)
        self.assertFalse(final["is_valid"])
        self.assertNotIn("term_indices", final)
        self.assertEqual(final["last_map"]["term_indices"], [0, 1])
        self.assertEqual(final["last_map"]["feedback"]["kind"], "different_groups")
        self.assertEqual(final["last_map"]["submitted_answer"], "B + A")
        self.assertEqual(self.post("/finish-time-attack", first), final)
        self.assertFalse(TimeAttackResult.objects.exists())

    def test_wrong_or_malformed_attack_answer_disqualifies_the_whole_run(self):
        for name, answer in [("Ada", "B"), ("Maya", "A!")]:
            with self.subTest(answer=answer):
                game = self.check_attack(self.start_attack(name), "A")
                result = self.check_attack(game, answer, q_terms=[2, 3])
                self.assert_attack_review(result, game, answer)
                self.assertFalse(result["is_valid"])
                retry = self.post("/finish-time-attack", {
                    "session_id": game["session_id"], "is_valid": True, "questions_solved": 1,
                })
                self.assert_attack_review(retry, game, answer)
                self.assertEqual(retry["last_map"], result["last_map"])
                self.assertEqual(self.check_attack(game, "A")["last_map"], result["last_map"])
                self.assertFalse(retry["is_valid"])
                self.assertFalse(TimeAttackResult.objects.exists())

    def test_expired_attack_with_no_answers_never_enters_leaderboard(self):
        game = self.start_attack()
        self.now.return_value += timedelta(seconds=game["time_remaining"] + 1)
        result = self.post("/finish-time-attack", {
            "session_id": game["session_id"], "questions_solved": 42, "is_valid": True,
        })
        self.assert_attack_review(result, game)
        self.assertEqual(result["questions_solved"], 0)
        self.assertIsNone(result["rank"])
        self.assertFalse(TimeAttackResult.objects.exists())

    def test_answer_accepted_before_deadline_and_processed_afterwards(self):
        first = self.start_attack()
        self.now.return_value += timedelta(seconds=59)

        def slow_next_question(**kwargs):
            self.now.return_value += timedelta(seconds=2)
            return NEXT_QUESTION

        self.generate.side_effect = slow_next_question
        final = self.check_attack(first, "A")
        self.assert_attack_review(final, first)
        self.assertEqual(final["questions_solved"], 1)
        retry = self.post("/finish-time-attack", {"session_id": first["session_id"]})
        self.assert_attack_review(retry, first)
        self.assertEqual(TimeAttackResult.objects.get().questions_solved, 1)

    def test_tied_ranks_and_current_entry_use_the_run_id(self):
        for score in [3, 1, 1]:
            TimeAttackResult.objects.create(username="Ada", difficulty=1, questions_solved=score)
        run = self.check_attack(self.start_attack(), "A")
        self.now.return_value += timedelta(seconds=60)
        result = self.post("/finish-time-attack", {"session_id": run["session_id"]})
        self.assertEqual(result["rank"], 2)
        self.assertEqual([row["rank"] for row in result["leaderboard"]], [1, 2, 2, 2])
        self.assertEqual([row["is_current"] for row in result["leaderboard"]], [False, False, False, True])

    def test_late_answer_does_not_count_and_rank_includes_runs_beyond_top_ten(self):
        names = ["Ada", "Bob", "Cal", "Dee", "Eli", "Flo", "Gil", "Hal", "Ian", "Jay"]
        for points, name in enumerate(names, start=2):
            TimeAttackResult.objects.create(
                username=name, difficulty=1, questions_solved=points,
            )
        first = self.start_attack()
        second = self.check_attack(first, "A")
        self.now.return_value += timedelta(seconds=first["time_remaining"] + 1)
        result = self.check_attack(second, "A", time_remaining=30)
        self.assert_attack_review(result, second)
        self.assertEqual(result["questions_solved"], 1)
        self.assertEqual(result["rank"], 11)
        self.assertEqual(TimeAttackResult.objects.filter(username="Ada").count(), 2)

    def test_malformed_requests_and_unverified_finishes_are_rejected(self):
        for path, payload in [
            ("/user", {"username": "Ada", "difficulty": "unknown"}),
            ("/game", {"type": 0, "user": None}),
            ("/game", {"type": 0, "user": {"practice_token": "invalid", "answer": "A"}}),
            ("/game", {"type": 1, "user": {"score": 15, "result": 1}}),
            ("/start-time-attack", {"username": "Ada", "difficulty": 0}),
            ("/check-time-attack", {"session_id": "bad-id", "question_id": 1, "answer": "A"}),
            ("/finish-timed", {"username": "Ada", "difficulty": 4, "elapsed_seconds": 1}),
            ("/finish-time-attack", {
                "username": "Ada", "difficulty": 1, "is_valid": True, "questions_solved": 20,
            }),
        ]:
            with self.subTest(path=path, payload=payload):
                response = self.client.post(path, payload, format="json")
                self.assertIn(response.status_code, range(400, 500), response.content)
        self.assertFalse(DailyChallengeResult.objects.exists())

    def test_tutorial_validates_maps_and_handles_alternative_implicants(self):
        board = {"num_var": 3, "terms": [6, 7], "dont_cares": [3, 4]}
        self.assertEqual(self.post("/tutorial-solve", board)["expression"], "AC")
        for invalid in [
            {"num_var": None}, {"num_var": 7}, {"num_var": []}, {"form_terms": "other"},
            {"terms": None}, {"terms": [6, 6]}, {"terms": [True]}, {"terms": [8]},
            {"dont_cares": [7]}, {"dont_cares": [-1]}, {"dont_cares": "abc"},
        ]:
            with self.subTest(invalid=invalid):
                self.post("/tutorial-solve", {**board, **invalid}, status=400)
        self.assertFalse(TimeAttackResult.objects.exists())
