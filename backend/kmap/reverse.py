"""Reconstruct and grade groups for a supplied SOP or POS expression."""

from rest_framework.exceptions import ValidationError

from . import feedback, group_generator as gg, kmap_solver as solver


def _prompt_masks(board):
    size, form = board["q_num_var"], board["q_form"]
    terms = solver.parse_terms(board["expression"], form, size)
    return [feedback._mask(term, size, form) for term in terms]


def restore_board(prompt):
    """Recover the answer from a signed prompt, preserving its group colors."""
    groups = [list(gg.cells(mask)) for mask in _prompt_masks(prompt)]
    covered = set().union(*groups)
    return {
        **prompt,
        "q_terms": sorted(covered.difference(prompt["q_dont_cares"])),
        "q_groupings": gg.groupings(prompt["q_num_var"], groups),
    }


def _submission(size, form, groups):
    """Validate geometry without restricting which cells the player can choose."""
    if not isinstance(groups, list) or not groups:
        raise ValidationError({"error": "Submit at least one group."})
    patterns = {mask: pattern for pattern, mask in gg.cube_masks(size).items()}
    masks = []
    terms = []
    for number, group in enumerate(groups, 1):
        if not isinstance(group, list) or not group:
            raise ValidationError({"error": f"Group {number} needs a list of cells."})
        try:
            mask = solver._cell_mask(size, group)
        except ValueError as error:
            raise ValidationError({
                "error": f"Group {number} needs unique integer cell numbers from 0 to {2**size - 1}."
            }) from error
        if mask not in patterns:
            raise ValidationError({
                "error": f"Group {number} must include every combination of the variables that change."
            })
        masks.append(mask)
        terms.append(solver._implicant_to_literal_set(size, patterns[mask], form))

    if not all(terms):
        # A full-map group forces the expression to a constant.
        return masks, solver.stringifyExpression(terms, form)
    # Keep the user's color order when feedback refers to a group by number.
    separator = " + " if form == "min" else " "
    answer = separator.join(solver._term_string(term, form) for term in terms)
    if len(answer) > 2048:
        raise ValidationError({"error": "These groups exceed the expression length limit."})
    return masks, answer


def _first_mismatch(submitted, expected, indices):
    if not isinstance(indices, list) or len(indices) != len(submitted):
        raise ValidationError({"error": "Assign one term to each group."})
    if any(type(i) is not int or not 0 <= i < len(expected) for i in indices):
        raise ValidationError({"error": "Choose a term from the displayed expression for each group."})
    if len(set(indices)) != len(indices):
        raise ValidationError({"error": "Assign each term to at most one group."})
    return next((i for i, term in enumerate(indices) if submitted[i] != expected[term]), None)


def grade_groups(board, groups, term_indices=None):
    """Match the displayed cubes in any order, respecting explicit term assignments."""
    size, form = board["q_num_var"], board["q_form"]
    submitted, answer = _submission(size, form, groups)
    expected = _prompt_masks(board)
    same_groups = sorted(submitted) == sorted(expected)
    mismatch = None if term_indices is None else _first_mismatch(submitted, expected, term_indices)
    result = int(same_groups and mismatch is None)
    hint, _ = feedback.explain(board, answer, result, [board["expression"]])
    if result:
        hint["message"] = "Each group matches one term of the expression."
    elif same_groups:
        assigned = term_indices[mismatch] + 1
        actual = expected.index(submitted[mismatch]) + 1
        hint.update(
            kind="different_groups",
            message=f"The shapes are correct. You assigned group {mismatch + 1} to term {assigned}. "
                    f"Move it to term {actual} and check the other assignments.",
        )
    elif not hint["missing"] and not hint["extra"]:
        missing = next((i for i, mask in enumerate(expected, 1) if mask not in submitted), None)
        if missing:
            target = 1 if form == "min" else 0
            message = f"The cell values match. Draw one group covering every cell where term {missing} gives {target}."
        else:
            message = "The cell values match. Remove the extra groups so each term has only one group."
        hint.update(kind="different_groups", message=message)
    response = {"result": result, "feedback": hint, "submitted_answer": answer}
    if not result and term_indices is not None:
        response["term_indices"] = term_indices
    return response
