"""Explain a grade using the submitted groups, including non-primes."""

import re

from . import group_generator as gg
from .kmap_solver import parse_terms


def _format_error(answer, size, form, result):
    if result == -1:
        letters = "ABCDEF"[:size]
        if any(letter not in letters for letter in re.findall("[A-Z]", answer.upper())):
            return "syntax", f"This map uses only the variables {', '.join(letters)}."
        return "syntax", "Use + for OR, write factors side by side and use ' after a variable for NOT."

    other = "max" if form == "min" else "min"
    if not isinstance(parse_terms(answer, other, size), int):
        if form == "min":
            return "wrong_form", "This is POS. For SOP, join products such as AB' with +."
        return "wrong_form", "This is SOP. For POS, write sums such as (A+B') side by side."
    if answer.count("(") != answer.count(")"):
        return "syntax", "Match each opening parenthesis with a closing one."
    if re.search(r"(^|[+(])\s*\+|\+\s*(\)|$)", answer.strip()):
        return "syntax", "Place an expression on both sides of each +."
    if form == "min":
        return "syntax", "Write each product as adjacent variables, such as AB'. Separate products with +."
    return "syntax", "Put each sum in parentheses, such as (A+B'). Use + only between literals."


def _mask(group, size, form):
    # SOP products cover the inputs where they are true. POS sums cover
    # inputs where they are false. Opposite literals cover no inputs.
    bits = {}
    positive, negative = ("1", "0") if form == "min" else ("0", "1")
    for literal in group:
        variable = literal[0]
        value = positive if len(literal) == 1 else negative
        if variable in bits and bits[variable] != value:
            return 0
        bits[variable] = value
    pattern = "".join(bits.get(letter, "-") for letter in gg.VARIABLES[size])
    return gg.cube_masks(size)[pattern]


def _cost(groups):
    # Constants have no drawn groups, including the empty product/sum.
    return {"groups": sum(bool(group) for group in groups), "literals": sum(map(len, groups))}


def _wrong_values(size, form, masks, missing, extra):
    target = int(form == "min")
    cell = (extra or missing)[0]
    bits = zip(gg.VARIABLES[size], f"{cell:0{size}b}")
    inputs = ", ".join(f"{letter}={value}" for letter, value in sorted(bits))
    if extra:
        group = next(i for i, mask in enumerate(masks, 1) if mask & (1 << cell))
        action = "Try a smaller group." if masks[0].bit_count() == 2**size else f"Check group {group}."
        return f"At {inputs}, your answer gives {target} instead of {1 - target}. {action}"
    return f"At {inputs}, your answer gives {1 - target} instead of {target}. Include this cell in a group."


def _simplify(groups, masks, size, form, required, allowed):
    # A redundant group owns no required cell exclusively. Count shared
    # coverage once so we can test each group without rescanning the others.
    covered = shared = 0
    for index, (group, mask) in enumerate(zip(groups, masks), 1):
        if not mask:
            return f"Group {index} contains a variable and its complement. Remove the entire group."
        if len(set(group)) != len(group):
            repeated = next(lit for lit in group if group.count(lit) > 1)
            return f"Keep just one copy of {repeated} in group {index}."
        shared |= covered & mask
        covered |= mask
    for i in reversed(range(len(groups))):
        if not masks[i] & required & ~shared:
            return f"Remove group {i + 1}. The other groups already cover all required cells."

    for index, group in enumerate(groups, 1):
        for i, literal in enumerate(group):
            larger = _mask(group[:i] + group[i + 1:], size, form)
            if not larger & ~allowed:
                count = larger.bit_count()
                return f"Drop {literal} from group {index}. It can expand to {count} cells without changing any required value."
    return "Try a different overlap. Look for a group that covers cells now split between two groups."


def explain(board, answer, result, answers):
    """Explain the submission and include its overlays only when correct."""
    size, form = board["q_num_var"], board["q_form"]
    feedback = {"missing": [], "extra": [], "terms": []}
    if result < 0:
        kind, message = _format_error(answer, size, form, result)
        return {**feedback, "kind": kind, "message": message}, []

    groups = parse_terms(answer, form, size)
    masks = [_mask(group, size, form) for group in groups]
    required = sum(1 << cell for cell in board["q_terms"])
    allowed = required | sum(1 << cell for cell in board["q_dont_cares"])
    covered = 0
    for mask in masks:
        covered |= mask
    missing = list(gg.cells(required & ~covered))
    extra = list(gg.cells(covered & ~allowed))

    # All displayed optima have the same cost, even if the submitted cover
    # is a different optimum outside the display limit.
    feedback.update(
        missing=missing, extra=extra, submitted=_cost(groups),
        minimum=_cost(parse_terms(answers[0], form, size)),
        terms=["".join(g) if form == "min" else "(" + "+".join(g) + ")" for g in groups if g],
    )
    overlays = []
    if result == 1:
        feedback.update(kind="correct", message="Your expression matches the map with the fewest groups and literals.")
        if feedback["terms"]:
            overlays = gg.groupings(size, [gg.cells(mask) for mask in masks])
    elif missing or extra:
        feedback.update(kind="wrong_values", message=_wrong_values(size, form, masks, missing, extra))
    else:
        feedback.update(kind="nonminimal", message=_simplify(groups, masks, size, form, required, allowed))
    return feedback, overlays
