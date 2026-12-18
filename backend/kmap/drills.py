"""Practice and ranked prompts for Optimize it and Error finder."""

import random

from rest_framework.exceptions import ValidationError

from . import feedback, group_generator as gg, kmap_solver as solver
from .cover import Cover


MODES = ("optimize", "error")
NO_MAP = object()  # Older Practice clients submit just the expression.


def _replace(pattern, index, bit):
    return pattern[:index] + bit + pattern[index + 1:]


def _label(size, form, pattern):
    literals = solver._implicant_to_literal_set(size, pattern, form)
    return solver._term_string(literals, form)


def _expression(size, form, patterns):
    # Preserve the pairing between each term and its numbered outline.
    separator = " + " if form == "min" else " "
    return separator.join(_label(size, form, pattern) for pattern in patterns)


def _splits(size, required, patterns):
    cubes = gg.cube_masks(size)
    for i, pattern in enumerate(patterns):
        for axis, bit in enumerate(pattern):
            if bit == "-":
                halves = [_replace(pattern, axis, value) for value in "01"]
                if all(cubes[half] & required for half in halves):
                    yield i, halves


def _sample(level, mode, allow_dont_cares, forms):
    # A one-term minimum has no distractor. A map of isolated cells may
    # have no useful split. Bound retries even for tiny two-variable maps.
    for _ in range(6):
        size, form, terms, xs, _ = solver.randomizeQuestion(
            difficulty=level, num_dc_override=None if allow_dont_cares else 0,
            form_override=forms[0] if len(forms) == 1 else None,
        )
        required = solver._cell_mask(size, terms)
        primes = solver.getPrimeImplicants(size, terms, xs, form)
        patterns = next(Cover(size, required, primes).solutions())
        if mode == "error" and len(patterns) >= 2:
            break
        if mode == "optimize" and any(_splits(size, required, patterns)):
            break
    else:
        # Two intersecting half-maps always give two distinct prime terms.
        patterns = [_replace("-" * size, i, random.choice("01")) for i in random.sample(range(size), 2)]
        cubes = gg.cube_masks(size)
        required = cubes[patterns[0]] | cubes[patterns[1]]
        terms, xs = list(gg.cells(required)), []

    if mode == "optimize":
        # Splitting a minimum term adds exactly one group without changing
        # any cell, including any Xs the chosen minimum happens to cover.
        index, halves = random.choice(list(_splits(size, required, patterns)))
        patterns[index:index + 1] = halves
    random.shuffle(patterns)
    return size, form, terms, xs, patterns


def generate(level, mode, allow_dont_cares=True, forms=("min", "max")):
    if mode not in MODES:
        raise ValueError("Unknown drill mode.")
    size, form, terms, xs, patterns = _sample(level, mode, allow_dont_cares, forms)
    names = patterns.copy()
    if mode == "error":
        # Keep a correct pair on larger maps. With two groups, either or
        # both can be wrong so Easy can also ask for multiple selections.
        count = random.randint(1, max(2, len(patterns) - 1))
        axes = random.sample(range(size), size)
        for index in random.sample(range(len(patterns)), count):
            pattern = patterns[index]
            # The opposite half of a prime contains a forbidden cell. Using
            # the same axis order for equal shapes also keeps flips unique.
            axis = next(i for i in axes if pattern[i] != "-")
            changed = random.choice((names, patterns))
            changed[index] = _replace(pattern, axis, "1" if pattern[axis] == "0" else "0")
    cubes = gg.cube_masks(size)
    return {
        "mode": mode, "q_num_var": size, "q_form": form, "q_terms": terms,
        "q_dont_cares": xs, "expression": _expression(size, form, names),
        "display_groups": [list(gg.cells(cubes[p])) for p in patterns],
    }


def public(board):
    fields = ("mode", "q_num_var", "q_form", "q_terms", "q_dont_cares", "expression", "display_groups")
    return {key: board[key] for key in fields} | {"q_groupings": []}


def _correction(board):
    # Practice tokens are signed but readable. Derive the key from the
    # issued prompt, so neither the token nor ranked responses contain it.
    size, form = board["q_num_var"], board["q_form"]
    cubes = gg.cube_masks(size)
    by_mask = {mask: pattern for pattern, mask in cubes.items()}
    terms = solver.parse_terms(board["expression"], form, size)
    names = [by_mask[feedback._mask(term, size, form)] for term in terms]
    drawn = [by_mask[solver._cell_mask(size, group)] for group in board["display_groups"]]
    allowed = solver._cell_mask(size, board["q_terms"] + board["q_dont_cares"])
    correct = names.copy()
    errors = []
    for index, (name, outline) in enumerate(zip(names, drawn)):
        if name == outline:
            continue
        axis = next(i for i, bit in enumerate(name) if bit != outline[i])
        variable = gg.VARIABLES[size][axis]
        label = _label(size, form, name)
        if cubes[name] & ~allowed:
            kind = "name"
            correct[index] = outline
            detail = (
                f"Group {index + 1} is labeled {label}, which requires {variable}={name[axis]}. "
                f"Its cells have {variable}={outline[axis]}, so the label should be {_label(size, form, outline)}."
            )
        else:
            kind = "group"
            detail = (
                f"Group {index + 1} marks cells with {variable}={outline[axis]}. "
                f"Move it to the cells with {variable}={name[axis]} to match {label}."
            )
        errors.append({"index": index, "kind": kind, "explanation": detail})
    answer = {
        "expression": _expression(size, form, correct),
        "q_groupings": gg.groupings(size, [gg.cells(cubes[p]) for p in correct]),
        "error_indices": [error["index"] for error in errors],
        "errors": errors, "explanation": " ".join(error["explanation"] for error in errors),
    }
    if len(errors) == 1:
        answer.update(error_index=errors[0]["index"], error_kind=errors[0]["kind"])
    return answer


def solution(board):
    """Return the correct expression and its outlines, including on timeout."""
    if board["mode"] == "error":
        return _correction(board)
    solved = solver.tutorial_solve(board["q_num_var"], board["q_terms"], board["q_dont_cares"], board["q_form"])
    return {"expression": solved["expression"], "q_groupings": solved["groupings"]}


def _map_feedback(board, selected):
    """Compare the student's 1s (SOP) or 0s (POS) with the issued map."""
    if board.get("mode") != "optimize" or not isinstance(selected, list):
        raise ValidationError({"error": "Only Optimize it accepts a list of map cells."})
    size = board["q_num_var"]
    try:
        marked, _ = solver._validate_map(size, selected, board["q_dont_cares"], board["q_form"])
    except ValueError as exc:
        raise ValidationError({"error": "Use unique cell numbers from this map and leave X cells unchanged."}) from exc
    expected = solver._cell_mask(size, board["q_terms"])
    return {"missing": list(gg.cells(expected & ~marked)), "extra": list(gg.cells(marked & ~expected))}


def grade(board, submission, *, map_terms=NO_MAP):
    """Keep the expression's feedback and solution independent of map mistakes."""
    check = _map_feedback(board, map_terms) if map_terms is not NO_MAP else None
    response = _grade_submission(board, submission)
    if check is not None:
        response.update(map_feedback=check, submitted_map_terms=map_terms)
        if response["result"] == 1 and (check["missing"] or check["extra"]):
            response["result"] = 0
    return response


def _grade_submission(board, submission):
    mode = board.get("mode", "practice")
    if mode == "error":
        indices = [submission] if type(submission) is int else submission
        count = len(board["display_groups"])
        if (not isinstance(indices, list) or not 1 <= len(indices) <= count
                or any(type(i) is not int or not 0 <= i < count for i in indices)
                or len(indices) != len(set(indices))):
            raise ValidationError({"error": "Choose one or more distinct groups from the map."})
        answer = solution(board)
        correct = sorted(indices) == answer["error_indices"]
        expression = answer.pop("expression")
        message = "You found every error." if correct else "Check the fixed variables in each group against its label."
        return {
            **answer, "result": int(correct), "answers": [expression],
            "feedback": {
                "kind": "correct" if correct else "wrong_group",
                "message": message, "missing": [], "extra": [],
            },
        }

    if not isinstance(submission, str):
        raise ValidationError({"error": "This question requires an expression."})
    result, answers = solver.minimizeAndCheck(
        board["q_num_var"], board["q_terms"], board["q_dont_cares"], board["q_form"], submission
    )
    explanation, groups = feedback.explain(board, submission, result, answers)
    if result < 0:
        return {"result": result, "answers": [], "feedback": explanation, "error": explanation["message"]}
    if not result:
        groups = solution(board)["q_groupings"] if mode == "optimize" else board["q_groupings"]
    return {"result": result, "answers": answers, "feedback": explanation, "q_groupings": groups}
