"""Question generation, exact simplification, and grading for K-Map GamEEE.

Both forms minimize the same set of cells. They are the required ones for
SOP ("min") and the required zeros for POS ("max"). Only literal polarity
and the operators used to join them change between forms.
"""

from itertools import islice
import random
import re

from . import group_generator as gg
from .cover import Cover, prime_patterns


# Some maps have thousands of equally good covers. This limits display
# only. Grading checks coverage and cost directly against the chart.
DISPLAY_LIMIT = 16


def _cell_mask(num_var, terms):
    if not isinstance(terms, (list, tuple, set, frozenset, range)):
        raise ValueError("Cells must be a collection of integers.")
    mask = 0
    for cell in terms:
        if type(cell) is not int or not 0 <= cell < 2**num_var:
            raise ValueError("Cell number is outside this map.")
        if mask & (1 << cell):
            raise ValueError("Cell numbers must be unique.")
        mask |= 1 << cell
    return mask


def _validate_form(form):
    if form not in ("min", "max"):
        raise ValueError("Form must be 'min' or 'max'.")


def _validate_map(num_var, terms, dont_cares, form):
    gg.validate_size(num_var)
    _validate_form(form)
    required = _cell_mask(num_var, terms)
    optional = _cell_mask(num_var, dont_cares)
    if required & optional:
        raise ValueError("A required cell cannot also be a don't-care.")
    return required, required | optional


def _implicant_to_literal_set(num_var, implicant, form_terms="min"):
    positive = "1" if form_terms == "min" else "0"
    return {
        letter if bit == positive else letter + "'"
        for letter, bit in zip(gg.VARIABLES[num_var], implicant)
        if bit != "-"
    }


def getPrimeImplicants(num_var, terms, dont_cares=(), form_terms="min"):
    """Return all maximal legal cubes that cover a required cell."""
    required, allowed = _validate_map(num_var, terms, dont_cares, form_terms)
    return prime_patterns(num_var, required, allowed)


def minimizePrimeImplicants(num_var, terms, prime_implicants, form_terms="min"):
    """Enumerate all optimal expressions for a supplied prime chart.

    The empty list is an empty sum (0) or product (1). An empty set within
    an expression represents a group spanning the entire map.
    """
    required, _ = _validate_map(num_var, terms, (), form_terms)
    cubes = gg.cube_masks(num_var)
    if any(not isinstance(p, str) or p not in cubes for p in prime_implicants):
        raise ValueError("Invalid implicant pattern.")
    chart = Cover(num_var, required, prime_implicants)
    return [
        [_implicant_to_literal_set(num_var, p, form_terms) for p in cover]
        for cover in chart.solutions()
    ]


def _term_string(term, form):
    if form == "min":
        return "".join(sorted(term))
    return "(" + "+".join(sorted(term)) + ")"


def _term_key(term):
    return len(term), sorted(term)


def stringifyExpression(expression, form_answer="min"):
    """Format an expression without changing the order of the caller's groups."""
    _validate_form(form_answer)
    if not expression:
        return "0" if form_answer == "min" else "1"
    if any(not term for term in expression):
        return "1" if form_answer == "min" else "0"
    separator = " + " if form_answer == "min" else " "
    return separator.join(
        _term_string(term, form_answer) for term in sorted(expression, key=_term_key)
    )


def tutorial_solve(num_var, terms, dont_cares, form_terms="min"):
    """Return one optimal expression and its matching, color-ordered groups."""
    required, allowed = _validate_map(num_var, terms, dont_cares, form_terms)
    chart = Cover(num_var, required, prime_patterns(num_var, required, allowed))
    cubes = gg.cube_masks(num_var)
    solution = [
        (_implicant_to_literal_set(num_var, p, form_terms), cubes[p])
        for p in next(chart.solutions())
    ]
    solution.sort(key=lambda item: _term_key(item[0]))
    expression = [term for term, _ in solution]
    text = stringifyExpression(expression, form_terms)
    if text in ("0", "1"):
        return {"expression": text, "terms": [], "groupings": []}
    return {
        "expression": text,
        "terms": [_term_string(term, form_terms) for term in expression],
        "groupings": gg.groupings(num_var, [gg.cells(mask) for _, mask in solution]),
    }


_LITERAL = r"[A-F]'?"
_PRODUCT = rf"(?:{_LITERAL})+"
_SUM = rf"{_LITERAL}(?:\+{_LITERAL})*"
_APOSTROPHES = str.maketrans({"’": "'", "‘": "'", "′": "'"})


def parse_terms(answer, form, num_var=6):
    """Keep the player's term order and repeated literals for practice feedback."""
    if not isinstance(answer, str) or len(answer) > 2048:
        return -1
    text = "".join(answer.translate(_APOSTROPHES).split()).upper()
    if any(ch not in "ABCDEF"[:num_var] + "01'()+" for ch in text):
        return -1
    if text in ("0", "1"):
        return [] if text == ("0" if form == "min" else "1") else [[]]
    if not text:
        return -2

    if form == "min":
        # Parentheses may surround a complete product, never a sum
        # inside a product. Removing them unconditionally changes meaning.
        groups = text.split("+")
        if not all(re.fullmatch(rf"{_PRODUCT}|\({_PRODUCT}\)", g) for g in groups):
            return -2
    elif re.fullmatch(_SUM, text):
        groups = [text]
    else:
        # A POS factor is either a literal or a parenthesized sum.
        groups = re.findall(rf"\({_SUM}\)|{_LITERAL}", text)
        if "".join(groups) != text:
            return -2

    return [re.findall(_LITERAL, group) for group in groups]


def _parse_answer(answer, form, num_var=6):
    """Return a list of literal sets, or the legacy error/incorrect code."""
    groups = parse_terms(answer, form, num_var)
    if isinstance(groups, int):
        return groups
    if any(len({lit[0] for lit in group}) != len(group) for group in groups):
        return 0  # AA and AA' are both nonminimal.
    return [set(group) for group in groups]


def checkAnswer(minimal_expressions, input_answer, form_answer="min"):
    """Compare whole expressions, independent of group and literal order.

    Return 1 for correct, 0 for incorrect, -1 for invalid characters and
    -2 for invalid syntax or a different form.
    """
    _validate_form(form_answer)
    parsed = _parse_answer(input_answer, form_answer)
    if isinstance(parsed, int):
        return parsed
    actual = sorted(parsed, key=_term_key)
    return int(any(sorted(expected, key=_term_key) == actual for expected in minimal_expressions))


def minimizeAndCheck(num_var, terms, dont_cares=(), form_terms="min", input_answer=""):
    """Grade any optimal cover, even when it is outside the displayed sample."""
    required, allowed = _validate_map(num_var, terms, dont_cares, form_terms)
    patterns = prime_patterns(num_var, required, allowed)
    chart = Cover(num_var, required, patterns)
    literals = {p: _implicant_to_literal_set(num_var, p, form_terms) for p in patterns}
    answers = [
        stringifyExpression([literals[p] for p in cover], form_terms)
        for cover in islice(chart.solutions(), DISPLAY_LIMIT)
    ]
    parsed = _parse_answer(input_answer, form_terms, num_var)
    if isinstance(parsed, int):
        return parsed, answers

    if not required and allowed == (1 << (1 << num_var)) - 1:
        # With only Xs, either constant is correct.
        return int(parsed in ([], [set()])), ["0", "1"]
    if (len(parsed), sum(map(len, parsed))) != chart.cost(chart.remaining):
        return 0, answers

    # Every optimal term is prime. A non-prime could be expanded, reducing
    # the literal cost without changing the number of terms.
    cubes = gg.cube_masks(num_var)
    by_literals = {frozenset(term): cubes[p] for p, term in literals.items()}
    covered = 0
    for term in parsed:
        mask = by_literals.get(frozenset(term))
        if mask is None:
            return 0, answers
        covered |= mask
    return int(covered & required == required), answers


def _profile(difficulty):
    """Choose variable count, target group count, SOP probability and X count."""
    if type(difficulty) is not int or not 1 <= difficulty <= 5:
        raise ValueError("Difficulty must be an integer from 1 to 5.")
    if difficulty == 1:
        size = random.choices([2, 3], [40, 60])[0]
        return size, random.randint(1, 2 if size == 2 else 4), 0.7, random.randint(0, 1)
    if difficulty == 2:
        groups = random.choices([2, 3, 4, 5], [10, 35, 35, 20])[0]
        return 4, groups, 0.65, random.randint(0, 4)
    if difficulty == 3:
        size = random.choices([5, 6], [60, 40])[0]
        groups = random.choices([3, 4, 5, 6], [20, 30, 35, 15])[0]
        return size, groups, 0.6, random.randint(1, 6)
    if difficulty == 4:
        groups = random.choices([4, 5, 6], [35, 35, 30])[0]
        return 6, groups, 0.35, random.randint(3, 8)
    size = random.randint(2, 6)
    return size, random.randint(1, 2 ** (size - 1)), 0.5, random.randint(0, 2 ** (size - 2))


def randomizeQuestion(difficulty, num_dc_override=None, form_override=None):
    """Generate a nonconstant map. Force 'min' or 'max' to bypass the level's form mix."""
    size, target, sop_probability, dc_count = _profile(difficulty)
    if num_dc_override is not None:
        if type(num_dc_override) is not int or num_dc_override < 0:
            raise ValueError("The don't-care count must be a nonnegative integer.")
        dc_count = min(num_dc_override, 2**size - 2)
    if form_override is None:
        form = "min" if random.random() < sop_probability else "max"
    else:
        _validate_form(form_override)
        form = form_override

    # Overlaps and Xs can merge seed groups. Compare the *solved* count to
    # the target and bound retries for boards where the target is impossible.
    best = None
    for _ in range(8):
        terms, dont_cares = gg.sample_cells(size, target, dc_count)
        solution = tutorial_solve(size, terms, dont_cares, form)
        distance = abs(len(solution["terms"]) - target)
        if best is None or distance < best[0]:
            best = distance, terms, dont_cares, solution["groupings"]
        if distance == 0:
            break
    _, terms, dont_cares, groupings = best
    return size, form, terms, dont_cares, groupings
