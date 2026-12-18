"""Check all 13,284 small tutorial maps and forms without using the solver's helpers."""

from itertools import product
import re
from unittest import TestCase

from .kmap_solver import tutorial_solve


def minimum_costs(width):
    """Find the cheapest union of cubes for every fully specified target set."""
    cells = range(2**width)
    costs = {frozenset(): (0, 0)}
    for fixed in range(1, 2**width):
        # Each set bit fixes one literal. All other inputs are free.
        for value in cells:
            if value & ~fixed:
                continue
            cube = frozenset(cell for cell in cells if cell & fixed == value)
            # Consider adding this cube to every cover found so far.
            for covered, (groups, literals) in list(costs.items()):
                union = covered | cube
                candidate = groups + 1, literals + fixed.bit_count()
                if union not in costs or candidate < costs[union]:
                    costs[union] = candidate
    # Both constants are displayed without any groups or literals.
    costs[frozenset(cells)] = (0, 0)
    return costs


def evaluate(expression, order, form):
    """Read the displayed SOP or POS and calculate its truth table and cost."""
    if expression in ("0", "1"):
        return (int(expression),) * (2**len(order)), (0, 0)

    text = expression.replace(" ", "")
    if form == "min":
        groups = [re.findall(r"[A-F]'?", term) for term in text.split("+")]
        reconstructed = "+".join("".join(group) for group in groups)
        inner, outer = all, any
    else:
        groups = [term.split("+") for term in re.findall(r"\(([^()]*)\)", text)]
        reconstructed = "".join("(" + "+".join(group) + ")" for group in groups)
        inner, outer = any, all
    if text != reconstructed or not groups or not all(groups):
        raise AssertionError(f"Malformed {form} expression {expression!r}")

    table = []
    for bits in product((0, 1), repeat=len(order)):
        values = dict(zip(order, bits))
        values.update({name + "'": not bit for name, bit in zip(order, bits)})
        table.append(outer(inner(values[lit] for lit in group) for group in groups))
    return table, (len(groups), sum(map(len, groups)))


class ExhaustiveTutorialTests(TestCase):
    def check_maps(self, order):
        width = len(order)
        costs = minimum_costs(width)
        for board in product((0, 1, None), repeat=2**width):
            optional = {i for i, bit in enumerate(board) if bit is None}
            for form, target in (("min", 1), ("max", 0)):
                required = {i for i, bit in enumerate(board) if bit == target}
                allowed = required | optional
                # Any completion of the don't-care cells is legal.
                optimum = min(cost for cells, cost in costs.items() if required <= cells <= allowed)
                result = tutorial_solve(width, sorted(required), sorted(optional), form)
                expression = result["expression"]
                with self.subTest(board=board, form=form, expression=expression):
                    table, cost = evaluate(expression, order, form)
                    for cell, bit in enumerate(board):
                        if bit is not None:
                            self.assertEqual(table[cell], bit, f"cell {cell}")
                    self.assertEqual(cost, optimum)

    def test_two_variables(self):
        self.check_maps("BA")

    def test_three_variables(self):
        self.check_maps("CAB")
