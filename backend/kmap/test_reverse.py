"""Reverse-mode grading against the specific expression shown to the player."""

import random
from unittest import TestCase

from rest_framework.exceptions import ValidationError

from . import kmap_solver as solver
from .reverse import grade_groups, restore_board


def prompt(size, form, expression, xs=()):
    return {
        "q_num_var": size, "q_form": form, "expression": expression,
        "q_dont_cares": list(xs),
    }


class ReverseGradingTests(TestCase):
    def test_overlaps_are_allowed_and_group_and_cell_order_do_not_affect_grading(self):
        for form, expression, submitted in [
            ("min", "B + A", "A + B"),
            ("max", "(B') (A')", "(A') (B')"),
        ]:
            board = restore_board(prompt(2, form, expression))
            self.assertEqual(board["q_terms"], [1, 2, 3])
            self.assertEqual(board["q_groupings"], [
                [0, 0, 0, 1, 0, 1, 2, 0],  # B is first in the prompt.
                [1, 0, 0, 0, 1, 2, 1, 0],
            ])
            result = grade_groups(board, [[3, 1], [3, 2]])
            self.assertEqual(result["result"], 1)
            self.assertEqual(result["feedback"]["kind"], "correct")
            self.assertEqual(result["submitted_answer"], submitted)

    def test_assignments_follow_the_displayed_terms_in_either_form(self):
        groups = [[4, 5, 6, 7], [2, 3, 6, 7], [1, 3, 5, 7]]  # C, A, B
        for form, expression in [("min", "A + B + C"), ("max", "(A') (B') (C')")]:
            board = restore_board(prompt(3, form, expression))
            legacy = grade_groups(board, groups)
            self.assertEqual(legacy["result"], 1)
            self.assertEqual(grade_groups(board, groups, [2, 0, 1]), legacy)
            swapped = grade_groups(board, groups, [2, 1, 0])
            self.assertEqual(swapped["result"], 0)
            self.assertEqual(swapped["term_indices"], [2, 1, 0])
            hint = swapped["feedback"]
            self.assertEqual(hint["kind"], "different_groups")
            self.assertEqual(hint["missing"], [])
            self.assertEqual(hint["extra"], [])
            self.assertIn("group 2", hint["message"])
            self.assertIn("term 2", hint["message"])
            self.assertIn("term 1", hint["message"])

    def test_term_indices_must_be_unique_valid_integers_parallel_to_the_groups(self):
        board = restore_board(prompt(2, "min", "A + B"))
        for indices in (
            [], [1], [0, 1, 2], [0, 0], [1, -1], [0, 2], [True, 0], [0, 1.0],
            ["0", 1], [[], 1], [None, 1], "01", {"a": 0, "b": 1},
        ):
            with self.subTest(indices=indices), self.assertRaises(ValidationError):
                grade_groups(board, [[1, 3], [2, 3]], indices)

        incomplete = grade_groups(board, [[2, 3]], [1])
        self.assertEqual(incomplete["term_indices"], [1])
        self.assertEqual(incomplete["feedback"]["kind"], "wrong_values")
        self.assertEqual(incomplete["feedback"]["missing"], [1])

    def test_wraps_and_layers(self):
        for size, sop, pos in [
            (3, "B'", "(B)"), (4, "B'D'", "(B+D)"),
            (5, "C'E'", "(C+E)"), (6, "D'F'", "(D+F)"),
        ]:
            cells = [i for i in range(2**size) if i & 1 == 0 and (size == 3 or i & 4 == 0)]
            for form, expression in [("min", sop), ("max", pos)]:
                with self.subTest(size=size, form=form):
                    board = restore_board(prompt(size, form, expression))
                    self.assertEqual(board["q_terms"], cells)
                    self.assertEqual(len(board["q_groupings"]), 2 ** (size - 2))
                    result = grade_groups(board, [cells])
                    self.assertEqual(result["result"], 1)
                    self.assertEqual(result["submitted_answer"], expression)

    def test_equivalent_optimal_cover_is_wrong_when_it_uses_different_groups(self):
        for form, expression in [("min", "AC + A'B + B'C'"), ("max", "(A+B') (A'+C') (B+C)")]:
            board = restore_board(prompt(3, form, expression))
            alternate = grade_groups(board, [[2, 6], [0, 1], [5, 7]])
            self.assertEqual(alternate["result"], 0)
            hint = alternate["feedback"]
            self.assertEqual(hint["kind"], "different_groups")
            self.assertEqual(hint["submitted"], hint["minimum"])
            self.assertEqual(hint["missing"], [])
            self.assertEqual(hint["extra"], [])
            self.assertEqual(grade_groups(board, [[1, 5], [0, 2], [6, 7]])["result"], 1)

    def test_dont_cares_affect_the_requested_groups_but_never_count_as_value_errors(self):
        for form, expression in [("min", "A'"), ("max", "(A)")]:
            board = restore_board(prompt(2, form, expression, [1, 2]))
            self.assertEqual(board["q_terms"], [0])
            self.assertEqual(grade_groups(board, [[0, 2]])["result"], 1)
            for groups in ([[0, 1]], [[0]], [[0, 2], [0, 2]], [[0, 2], [1]]):
                result = grade_groups(board, groups)
                self.assertEqual(result["result"], 0)
                self.assertEqual(result["feedback"]["kind"], "different_groups")

    def test_legal_cubes_on_wrong_cells_receive_feedback(self):
        for form, expression in [("min", "A"), ("max", "(A')")]:
            board = restore_board(prompt(2, form, expression))
            result = grade_groups(board, [[2, 3]])
            self.assertEqual(result["result"], 0)
            self.assertEqual(result["feedback"]["kind"], "wrong_values")
            self.assertEqual(result["feedback"]["missing"], [1])
            self.assertEqual(result["feedback"]["extra"], [2])
            full = grade_groups(board, [[0, 1, 2, 3]])
            self.assertEqual(full["feedback"]["extra"], [0, 2])

    def test_malformed_groups_and_non_cubes_raise_validation_errors(self):
        board = restore_board(prompt(3, "min", "A"))
        for groups in [
            None, {}, "1", [], [1], [None], [{}], [(0, 1)], [[]], [[False]], [[True]],
            [["1"]], [[1.0]], [[-1]], [[8]], [[0, 0]], [[1, 2, 3]], [[0, 3]],
            [[0, 1, 2, 5]], [[0, 1, 2, 3, 4, 5, 6, 7], [0, 3]],
        ]:
            with self.subTest(groups=groups), self.assertRaises(ValidationError) as error:
                grade_groups(board, groups)
            self.assertEqual(error.exception.status_code, 400)
            self.assertIn("error", error.exception.detail)


class FormOverrideTests(TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(24)

    def test_omitting_override_keeps_the_random_form(self):
        default = solver.randomizeQuestion(1)
        random.seed(24)
        self.assertEqual(default, solver.randomizeQuestion(1, form_override=None))

    def test_forced_forms_restore_the_generated_map(self):
        for level in (1, 2, 3):
            for form in ("min", "max"):
                for xs in (0, 1):
                    size, actual, terms, dc, overlays = solver.randomizeQuestion(
                        level, num_dc_override=xs, form_override=form
                    )
                    self.assertEqual(actual, form)
                    self.assertEqual(len(dc), xs)
                    solution = solver.tutorial_solve(size, terms, dc, form)
                    board = restore_board(prompt(size, form, solution["expression"], dc))
                    self.assertEqual(board["q_terms"], terms)
                    self.assertEqual(board["q_groupings"], overlays)

    def test_rejects_unknown_forms(self):
        for form in ("", "sop", "pos", True, 0, []):
            with self.subTest(form=form), self.assertRaises(ValueError):
                solver.randomizeQuestion(1, form_override=form)
