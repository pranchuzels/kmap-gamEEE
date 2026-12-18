"""Regression cases for the game grader, generator and overlay coordinates."""

import json
import random
import unittest

from . import kmap_solver as solver
from .test_exhaustive import evaluate


class GradingTests(unittest.TestCase):
    def test_compare_whole_expression(self):
        for expression in ["A'", "A+B", "AB", "A+A", "AA", "AA'", "0", "1"]:
            with self.subTest(expression=expression):
                self.assertEqual(solver.minimizeAndCheck(2, [1, 3], input_answer=expression), (0, ["A"]))
        self.assertEqual(solver.checkAnswer([[{"A"}, {"B"}]], "A+B+C"), 0)
        self.assertEqual(solver.checkAnswer([[{"A", "B"}]], "AC"), 0)
        self.assertEqual(solver.checkAnswer([[{"A"}]], "A'"), 0)

    def test_order_case_and_prime_marks(self):
        for expr in [" A'C ", "ca’", "a′ c", "(CA')"]:
            self.assertEqual(solver.minimizeAndCheck(3, [4, 5], input_answer=expr)[0], 1)
        self.assertEqual(solver.minimizeAndCheck(2, [0, 3], [], "max", "(B'+A')(B+A)")[0], 1)
        self.assertEqual(solver.minimizeAndCheck(2, [0, 2], [], "max", "A")[0], 1)

    def test_invalid_answers(self):
        for form, expr in [
            ("min", ""), ("min", "A+"), ("min", "(A+B)C"), ("min", "A''"),
            ("min", "'A"), ("min", "C"), ("min", "A+B!"), ("min", "((A)"),
            ("max", "(A+)(B)"), ("max", "(AB)"), ("max", "(A)+(B)"), ("max", "A++B"),
        ]:
            with self.subTest(expr=expr):
                self.assertLess(solver.minimizeAndCheck(2, [1, 3], [], form, expr)[0], 0)

    def test_alternate_minimums_and_redundant_cover(self):
        for form, options, redundant in [
            ("min", ["A'", "B'"], "A'+B'"), ("max", ["(A)", "(B)"], "(A)(B)"),
        ]:
            for answer in options:
                result, shown = solver.minimizeAndCheck(2, [0], [1, 2], form, answer)
                self.assertEqual(result, 1)
                self.assertCountEqual(shown, options)
            self.assertEqual(solver.minimizeAndCheck(2, [0], [1, 2], form, redundant)[0], 0)
        # A larger literal count still loses when group counts are tied.
        self.assertEqual(solver.minimizeAndCheck(3, [1, 5, 6], [2, 4, 7], "min", "A'B+AB'")[0], 0)

    def test_display_limit_does_not_limit_grading(self):
        xs = [i for i in range(64) if i.bit_count() == 2]
        answer = "AC'D'E'F' + A'B'D'E'F + A'C'DE'F' + A'C'D'EF' + BC'D'E'F' + B'CD'E'F'"
        result, shown = solver.minimizeAndCheck(6, [1, 2, 4, 8, 16, 32], xs, "min", answer)
        self.assertEqual(result, 1)
        self.assertEqual(len(shown), solver.DISPLAY_LIMIT)
        self.assertNotIn(answer, shown)

    def test_constant_answers(self):
        for form, empty, full in [("min", "0", "1"), ("max", "1", "0")]:
            self.assertEqual(solver.minimizeAndCheck(2, [], [], form, empty), (1, [empty]))
            self.assertEqual(solver.minimizeAndCheck(2, [0, 1, 2], [3], form, full), (1, [full]))
            for answer in ("0", "1"):
                self.assertEqual(solver.minimizeAndCheck(2, [], range(4), form, answer)[0], 1)

    def test_multi_digit_prime_indices(self):
        # Every 1 in odd parity is isolated. No cell can be dropped or merged.
        for size in (5, 6):
            terms = [i for i in range(2**size) if i.bit_count() % 2]
            for form in ("min", "max"):
                solution = solver.tutorial_solve(size, terms, [], form)
                self.assertEqual(len(solution["terms"]), len(terms))
                self.assertEqual(solver.minimizeAndCheck(size, terms, [], form, solution["expression"])[0], 1)
                self.assertEqual({layer * 16 + [0, 1, 3, 2][r] * 4 + [0, 1, 3, 2][c]
                                  for _, _, _, r, c, _, _, layer in solution["groupings"]}, set(terms))


class QuestionTests(unittest.TestCase):
    def check_overlay(self, n, answer, form):
        # Reconstruct each colored group from its rendered pieces in layer and Gray order.
        order = {2: "BA", 3: "CAB", 4: "CDAB", 5: "ADEBC", 6: "BAEFCD"}[n]
        gray = [0, 1, 3, 2]
        cols = 2 if n == 2 else 4
        covered = [set() for _ in answer["terms"]]
        for number, _, _, row, col, height, width, layer in answer["groupings"]:
            for r in range(row, row + height):
                for c in range(col, col + width):
                    covered[number].add(layer * 16 + gray[r] * cols + gray[c])
        for term, group in zip(answer["terms"], covered):
            values, _ = evaluate(term, order, form)
            self.assertEqual(group, {i for i, value in enumerate(values) if value == (form == "min")})

    def test_corner_group_spans_four_layers(self):
        cells = [x + 16 * layer for layer in range(4) for x in [0, 2, 8, 10]]
        solution = solver.tutorial_solve(6, cells, [])
        self.assertEqual(len(solution["groupings"]), 16)
        self.assertTrue(all(piece[1] == 3 for piece in solution["groupings"]))
        self.check_overlay(6, solution, "min")

    def test_generated_maps(self):
        original = random.getstate()
        self.addCleanup(random.setstate, original)
        random.seed(42)
        for level, sizes in [(1, (2, 3)), (2, (4,)), (3, (5, 6))]:
            for override in [None, 0, 1]:
                for _ in range(24):
                    board = solver.randomizeQuestion(level, override)
                    json.dumps(board)
                    n, form, terms, xs, groups = board
                    self.assertIn(n, sizes)
                    self.assertTrue(terms)
                    self.assertFalse(set(terms) & set(xs))
                    self.assertLess(len(terms) + len(xs), 2**n)
                    if override is not None:
                        self.assertEqual(len(xs), override)
                    solution = solver.tutorial_solve(n, terms, xs, form)
                    self.assertEqual(solution["groupings"], groups)
                    self.check_overlay(n, solution, form)
                    result, answers = solver.minimizeAndCheck(n, terms, xs, form, solution["expression"])
                    self.assertEqual(result, 1)
                    self.assertEqual(answers[0], solution["expression"])

    def test_medium_fallback_keeps_four_variables(self):
        # With 14 Xs, only one required cell remains. Medium's target of at
        # least two groups is impossible, so the generator uses its best try.
        self.addCleanup(random.setstate, random.getstate())
        random.seed(24)
        for form in ("min", "max"):
            n, actual_form, terms, xs, _ = solver.randomizeQuestion(
                2, num_dc_override=14, form_override=form
            )
            self.assertEqual((n, actual_form, len(terms), len(xs)), (4, form, 1, 14))
