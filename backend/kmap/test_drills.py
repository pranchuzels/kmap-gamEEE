"""Prompt invariants, safe public fields, and signed practice round trips."""

import random
from unittest.mock import patch

from django.core import signing
from rest_framework.test import APISimpleTestCase

from . import drills, gameplay, group_generator as gg, kmap_solver as solver


def expression_cells(board, expression):
    """Evaluate each product at 1 or sum at 0 independently of the generator."""
    size, form = board["q_num_var"], board["q_form"]
    positive = "1" if form == "min" else "0"
    groups = []
    for term in solver.parse_terms(expression, form, size):
        cells = []
        for cell in range(2**size):
            bits = dict(zip(gg.VARIABLES[size], f"{cell:0{size}b}"))
            if all((bits[lit[0]] == positive) == (len(lit) == 1) for lit in term):
                cells.append(cell)
        groups.append(cells)
    return groups


class DrillTests(APISimpleTestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(193)

    def post(self, path, data, status=200):
        response = self.client.post(path, data, format="json")
        self.assertEqual(response.status_code, status, response.content)
        return response.json()

    def submit(self, token, status=200, **fields):
        user = {"practice_token": token, **fields}
        return self.post("/game", {"type": 0, "user": user}, status)

    def test_regenerate_keeps_signed_progressive_level_and_options_for_every_practice_mode(self):
        for options in ({}, {"reverse": True}, {"mode": "optimize"}, {"mode": "error"}):
            with self.subTest(options=options):
                current = gameplay.practice(None, 5, False, score=6, forms=["max"], **options)
                replacement = self.post("/regenerate-practice", {
                    "practice_token": current["practice_token"], "score": 99, "difficulty": "hard",
                    "forms": ["min"], "allow_dont_cares": True, "mode": "error", "username": "Ada",
                })
                self.assertNotIn("username", replacement)
                self.assertNotIn("feedback", replacement)
                self.assertNotIn("result", replacement)
                self.assertEqual(replacement["score"], 6)
                self.assertEqual(replacement["difficulty"], 5)
                self.assertEqual(replacement["q_num_var"], 4)
                self.assertEqual(replacement["forms"], ["max"])
                self.assertEqual(replacement["q_form"], "max")
                self.assertFalse(replacement["allow_dont_cares"])
                self.assertEqual(replacement["q_dont_cares"], [])
                self.assertEqual(replacement.get("mode"), current.get("mode"))
                self.assertEqual(replacement.get("reverse"), current.get("reverse"))
                if current.get("reverse"):
                    self.assertEqual(replacement["q_terms"], [])
                    self.assertNotEqual(replacement["expression"], current["expression"])
                else:
                    self.assertNotEqual(set(replacement["q_terms"]), set(current["q_terms"]))
                token = replacement.pop("practice_token")
                self.assertEqual(signing.loads(token, salt=gameplay.PRACTICE_SALT), replacement)

    def test_optimize_splits_a_minimum_with_useful_terms_in_either_form(self):
        for size in range(2, 7):
            for form in ("min", "max"):
                with self.subTest(size=size, form=form), patch.object(
                    solver, "_profile", return_value=(size, min(4, size), .5, size - 2)
                ):
                    board = drills.generate(1, "optimize", forms=[form])
                    self.assertEqual((board["q_num_var"], board["q_form"]), (size, form))
                    groups = expression_cells(board, board["expression"])
                    self.assertEqual(groups, board["display_groups"])
                    required = set(board["q_terms"])
                    self.assertTrue(all(required.intersection(group) for group in groups))
                    self.assertEqual(set().union(*groups).difference(board["q_dont_cares"]), required)
                    wrong = drills.grade(board, board["expression"])
                    self.assertEqual(wrong["result"], 0)
                    self.assertEqual(wrong["feedback"]["kind"], "nonminimal")
                    self.assertEqual(wrong["feedback"]["minimum"]["groups"] + 1, len(groups))
                    solution = drills.solution(board)
                    self.assertEqual(solution["q_groupings"], wrong["q_groupings"])
                    self.assertEqual(drills.grade(board, solution["expression"])["result"], 1)

    def test_each_error_has_one_invalid_side_and_preserves_corrected_group_order(self):
        kinds = set()
        for size in range(2, 7):
            for form in ("min", "max"):
                with self.subTest(size=size, form=form), patch.object(
                    solver, "_profile", return_value=(size, min(4, size), .5, size - 2)
                ):
                    board = drills.generate(1, "error", forms=[form])
                    drawn = board["display_groups"]
                    named = expression_cells(board, board["expression"])
                    self.assertGreaterEqual(len(drawn), 2)
                    self.assertEqual(len(drawn), len(named))
                    mismatches = [i for i, group in enumerate(drawn) if group != named[i]]
                    self.assertGreaterEqual(len(mismatches), 1)
                    self.assertLessEqual(len(mismatches), max(2, len(drawn) - 1))
                    self.assertEqual(len(set(map(tuple, named))), len(named))
                    self.assertEqual(len(set(map(tuple, drawn))), len(drawn))
                    allowed = set(board["q_terms"] + board["q_dont_cares"])
                    bad_names = [i for i, group in enumerate(named) if not allowed.issuperset(group)]
                    bad_groups = [i for i, group in enumerate(drawn) if not allowed.issuperset(group)]
                    self.assertEqual(sorted(bad_names + bad_groups), mismatches)
                    result = drills.grade(board, mismatches[::-1])
                    self.assertEqual((result["result"], result["error_indices"]), (1, mismatches))
                    self.assertEqual([e["index"] for e in result["errors"]], mismatches)
                    for error in result["errors"]:
                        index = error["index"]
                        self.assertEqual(error["kind"], "name" if index in bad_names else "group")
                        self.assertIn(f"Group {index + 1}", error["explanation"])
                        kinds.add(error["kind"])
                    corrected = [drawn[i] if i in bad_names else group for i, group in enumerate(named)]
                    self.assertEqual(expression_cells(board, result["answers"][0]), corrected)
                    self.assertEqual(result["q_groupings"], gg.groupings(size, corrected))
                    self.assertEqual(drills.solution(board)["expression"], result["answers"][0])
                    grade, _ = solver.minimizeAndCheck(
                        size, board["q_terms"], board["q_dont_cares"], form, result["answers"][0]
                    )
                    self.assertEqual(grade, 1)
        self.assertEqual(kinds, {"name", "group"})

    def test_error_counts_vary_even_on_two_group_maps(self):
        for size, expected in [(2, {1, 2}), (3, {1, 2}), (4, {1, 2, 3})]:
            # All cells except zero minimize to one literal per variable.
            sample = (size, "min", list(range(1, 2**size)), [], [])
            with self.subTest(size=size), patch.object(solver, "randomizeQuestion", return_value=sample):
                counts = set()
                for _ in range(40):
                    board = drills.generate(1, "error")
                    self.assertEqual(len(board["display_groups"]), size)
                    counts.add(len(drills.solution(board)["errors"]))
                self.assertEqual(counts, expected)

    def test_only_the_exact_selection_scores_for_a_bad_name_and_a_bad_outline(self):
        # In CAB cell order, the A label is inverted, B's outline is on B'
        # and the C term and outline agree.
        board = {
            "mode": "error", "q_num_var": 3, "q_form": "min", "q_dont_cares": [],
            "q_terms": list(range(1, 8)), "expression": "A' + B + C",
            "display_groups": [[2, 3, 6, 7], [0, 2, 4, 6], [4, 5, 6, 7]],
        }
        with patch.object(drills, "generate", return_value=board):
            game = self.post("/user", {"difficulty": "easy", "mode": "error"})
        token = game["practice_token"]
        for selection in [[0], [1], [2], [1, 2], [0, 1, 2]]:
            wrong = self.submit(token, error_indices=selection)
            self.assertEqual(wrong["result"], 0)
            self.assertEqual(wrong["feedback"]["kind"], "wrong_group")
            self.assertNotIn("Group 1", wrong["feedback"]["message"])
            self.assertNotIn("Group 2", wrong["feedback"]["message"])
        self.assertEqual(self.submit(token, error_index=0)["result"], 0)
        selected = [1, 0]
        result = self.submit(wrong["retry_token"], error_indices=selected)
        self.assertEqual(result["result"], 1)
        self.assertEqual(result["error_indices"], [0, 1])
        self.assertEqual([e["kind"] for e in result["errors"]], ["name", "group"])
        self.assertNotIn("error_index", result)
        self.assertNotIn("error_kind", result)
        self.assertEqual(result["answers"], ["A + B + C"])
        self.assertEqual(result["q_groupings"], gg.groupings(3, [[2, 3, 6, 7], [1, 3, 5, 7], [4, 5, 6, 7]]))
        drills.grade(board, selected)
        self.assertEqual(selected, [1, 0])

    def test_single_error_prompts_still_accept_a_legacy_scalar_index(self):
        board = {
            "mode": "error", "q_num_var": 2, "q_form": "min", "q_dont_cares": [],
            "q_terms": [1, 2, 3], "expression": "A' + B", "display_groups": [[1, 3], [2, 3]],
        }
        with patch.object(drills, "generate", return_value=board):
            game = self.post("/user", {"difficulty": "easy", "mode": "error"})
        for fields in [{"error_index": 0}, {"error_indices": [0]}]:
            result = self.submit(game["practice_token"], **fields)
            self.assertEqual(result["result"], 1)
            self.assertEqual((result["error_index"], result["error_kind"]), (0, "name"))
            self.assertEqual(result["error_indices"], [0])

    def test_unsuitable_sample_falls_back_to_a_nonconstant_question_without_xs(self):
        with patch.object(solver, "randomizeQuestion", return_value=(2, "max", [0], [], [])):
            for mode in drills.MODES:
                board = drills.generate(1, mode, False, ["max"])
                self.assertEqual(board["q_dont_cares"], [])
                self.assertGreaterEqual(len(board["display_groups"]), 2)
                self.assertTrue(drills.solution(board)["q_groupings"])

    def test_error_timeout_reveals_the_same_diagnosis_as_grading_only_in_review(self):
        board = drills.generate(2, "error")
        prompt = drills.public(board)
        review = drills.solution(board)
        graded = drills.grade(board, 0)
        for field in ("error_indices", "errors", "explanation", "q_groupings"):
            self.assertEqual(review[field], graded[field])
        self.assertEqual(review["expression"], graded["answers"][0])
        self.assertEqual(drills.public(board), prompt)
        self.assertFalse({"error_index", "error_kind", "error_indices", "errors", "explanation"}.intersection(prompt))

    def test_public_fields_and_readable_practice_tokens_exclude_the_answer_key(self):
        fields = {"mode", "q_num_var", "q_form", "q_terms", "q_dont_cares",
                  "display_groups", "expression", "q_groupings"}
        for mode in drills.MODES:
            game = self.post("/user", {"difficulty": "medium", "mode": mode})
            state = signing.loads(game["practice_token"], salt=gameplay.PRACTICE_SALT)
            self.assertEqual(set(state), fields | {"score", "difficulty", "allow_dont_cares", "forms"})
            self.assertEqual(state["q_groupings"], [])
            self.assertEqual(game, {**state, "practice_token": game["practice_token"]})
            public = drills.public({
                **state, "q_groupings": [[1]], "error_index": 0, "error_indices": [0, 1],
                "errors": [{"index": 0}], "explanation": "answer key", "answers": ["A"],
            })
            self.assertEqual(public, {key: state[key] for key in fields})

    def test_practice_retry_and_next_map_use_signed_settings_and_prompt(self):
        for mode in drills.MODES:
            game = self.post("/user", {
                "difficulty": "progressive", "mode": mode, "forms": ["max"], "allow_dont_cares": False,
            })
            if mode == "error":
                errors = drills.solution(game)["error_indices"]
                wrong = {"error_indices": [1] if errors == [0] else [0]}
                right = {"error_indices": errors}
            else:
                wrong = {"answer": game["expression"]}
                right = {"answer": drills.solution(game)["expression"]}
            result = self.submit(game["practice_token"], **wrong, mode="practice", q_terms=[], display_groups=[])
            self.assertEqual(result["result"], 0)
            self.assertEqual(result["next_user"]["score"], 0)
            if mode == "error":
                self.assertEqual(result["feedback"]["kind"], "wrong_group")
                for culprit in errors:
                    self.assertNotIn(str(culprit + 1), result["feedback"]["message"])
                    self.assertIn(f"Group {culprit + 1}", result["explanation"])
            recovered = self.submit(result["retry_token"], **right)
            self.assertEqual(recovered["result"], 1)
            self.assertEqual(recovered["next_user"]["score"], 1)
            for next_game in [result["next_user"], recovered["next_user"]]:
                self.assertEqual((next_game["mode"], next_game["difficulty"]), (mode, 5))
                self.assertEqual(next_game["forms"], ["max"])
                self.assertEqual(next_game["q_form"], "max")
                self.assertFalse(next_game["allow_dont_cares"])
                self.assertEqual(next_game["q_dont_cares"], [])

    def test_optimize_syntax_can_be_fixed_without_advancing(self):
        game = self.post("/user", {"difficulty": "easy", "mode": "optimize", "forms": ["min"]})
        result = self.submit(game["practice_token"], answer="A+")
        self.assertEqual(result["result"], -2)
        self.assertEqual(result["feedback"]["kind"], "syntax")
        self.assertNotIn("next_user", result)
        self.assertNotIn("retry_token", result)

    def optimize_with_x(self, form):
        # The final bit is B. The minimum covers the three required cells and X at 7.
        with patch.object(solver, "randomizeQuestion", return_value=(3, form, [1, 3, 5], [7], [])):
            return self.post("/user", {"difficulty": "easy", "mode": "optimize", "forms": [form]})

    def test_optimize_both_forms_check_the_map_separately_and_preserve_retry(self):
        for form, answer in [("min", "B"), ("max", "(B')")]:
            with self.subTest(form=form):
                game = self.optimize_with_x(form)
                token = game["practice_token"]
                self.assertEqual(game["q_terms"], [1, 3, 5])
                self.assertEqual(game["q_dont_cares"], [7])
                self.assertTrue(game["expression"] and game["display_groups"])
                legacy = self.submit(token, answer=answer)
                self.assertEqual(legacy["result"], 1)
                self.assertNotIn("map_feedback", legacy)
                self.assertNotIn("submitted_map_terms", legacy)

                # A forged q_terms field cannot make the student's map correct.
                wrong = self.submit(token, answer=answer, map_terms=[4, 1, 0], q_terms=[4, 1, 0])
                self.assertEqual(wrong["result"], 0)
                self.assertEqual(wrong["feedback"]["kind"], "correct")
                self.assertEqual(wrong["map_feedback"], {"missing": [3, 5], "extra": [0, 4]})
                self.assertEqual(wrong["submitted_map_terms"], [4, 1, 0])
                self.assertEqual(wrong["next_user"]["score"], 0)
                self.assertEqual(wrong["q_groupings"], gg.groupings(3, [[1, 3, 5, 7]]))
                fixed = self.submit(wrong["retry_token"], answer=answer, map_terms=[5, 3, 1])
                self.assertEqual(fixed["result"], 1)
                self.assertEqual(fixed["map_feedback"], {"missing": [], "extra": []})
                self.assertEqual(fixed["next_user"]["score"], 1)
                self.assertNotIn("retry_token", fixed)

                verbose = self.submit(token, answer=game["expression"], map_terms=game["q_terms"])
                self.assertEqual(verbose["result"], 0)
                self.assertEqual(verbose["feedback"]["kind"], "nonminimal")
                self.assertEqual(verbose["map_feedback"], {"missing": [], "extra": []})
                self.assertEqual(verbose["q_groupings"], fixed["q_groupings"])

    def test_optimize_empty_map_is_graded_and_keeps_equally_minimal_answer_order(self):
        with patch.object(solver, "randomizeQuestion", return_value=(2, "min", [1, 2, 3], [], [])):
            game = self.post("/user", {"difficulty": "easy", "mode": "optimize"})
        result = self.submit(game["practice_token"], answer="B + A", map_terms=[])
        self.assertEqual(result["result"], 0)
        self.assertEqual(result["map_feedback"], {"missing": [1, 2, 3], "extra": []})
        self.assertEqual(result["q_groupings"], gg.groupings(2, [[2, 3], [1, 3]]))

    def test_optimize_map_mistakes_do_not_turn_syntax_errors_into_graded_attempts(self):
        game = self.optimize_with_x("min")
        result = self.submit(game["practice_token"], answer="B+", map_terms=[1])
        self.assertEqual(result["result"], -2)
        self.assertEqual(result["feedback"]["kind"], "syntax")
        self.assertEqual(result["map_feedback"], {"missing": [3, 5], "extra": []})
        self.assertNotIn("next_user", result)
        self.assertNotIn("retry_token", result)

    def test_map_cells_must_be_unique_integer_labels_outside_xs_and_only_for_optimize(self):
        game = self.optimize_with_x("min")
        for invalid in [None, "1", 1, {}, [True], [1.0], [["1"]], [-1], [8], [1, 1], [1, 3, 5, 7]]:
            with self.subTest(invalid=invalid):
                self.submit(game["practice_token"], 400, answer="B", map_terms=invalid)
        for options, fields in [
            ({}, {"answer": "B"}), ({"mode": "error"}, {"error_index": 0}),
            ({"reverse": True}, {"groups": [[0]]}),
        ]:
            other = self.post("/user", {"difficulty": "easy", **options})
            self.submit(other["practice_token"], 400, map_terms=[], **fields)

    def test_invalid_modes_indices_and_mixed_submission_types(self):
        for params in [
            {"mode": "unknown"}, {"mode": []}, {"mode": "optimize", "reverse": True},
            {"mode": "error", "difficulty": "timed", "username": "Ada"},
        ]:
            self.post("/user", {"difficulty": "easy", **params}, 400)
        game = self.post("/user", {"difficulty": "easy", "mode": "error"})
        for index in [True, False, "0", -1, 1.5, None, [0], len(game["display_groups"])]:
            self.submit(game["practice_token"], 400, error_index=index)
            self.submit(game["practice_token"], 400, error_indices=[index])
        for selection in [True, "0", 0, None, {}, [], [0, 0], [0, False]]:
            self.submit(game["practice_token"], 400, error_indices=selection)
        self.submit(game["practice_token"], 400, error_indices=[0], error_index=0)
        for fields in [{"answer": "A"}, {"groups": [[0]]}, {"groups": [0]}, {"term_indices": [0]}, {"map_terms": []}]:
            self.submit(game["practice_token"], 400, **fields)
            self.submit(game["practice_token"], 400, error_index=0, **fields)
            self.submit(game["practice_token"], 400, error_indices=[0], **fields)
        for mode in ("practice", "optimize"):
            game = self.post("/user", {"difficulty": "easy", "mode": mode})
            self.submit(game["practice_token"], 400, error_index=0)
            self.submit(game["practice_token"], 400, error_indices=[0])
