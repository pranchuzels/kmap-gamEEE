"""Boolean cubes and their positions on the game's Gray-code maps."""

from functools import lru_cache
from itertools import product
import random


# From most to least significant bit of a cell number. Layers come first,
# followed by the variables labelling the rows and then the columns.
VARIABLES = {2: "BA", 3: "CAB", 4: "CDAB", 5: "ADEBC", 6: "BAEFCD"}
GRAY = (0, 1, 3, 2)


def validate_size(num_var):
    if type(num_var) is not int or num_var not in VARIABLES:
        raise ValueError("A K-map needs 2 to 6 variables.")


def cells(mask):
    """Yield the cell numbers in an integer bitset, lowest first."""
    while mask:
        bit = mask & -mask
        yield bit.bit_length() - 1
        mask ^= bit


@lru_cache(maxsize=5)
def cube_masks(num_var):
    """All 3**n cubes. A '-' in the bit pattern denotes a free variable."""
    validate_size(num_var)
    result = {}
    for pattern in product("01-", repeat=num_var):
        choices = ["01" if bit == "-" else bit for bit in pattern]
        result["".join(pattern)] = sum(
            1 << int("".join(bits), 2) for bits in product(*choices)
        )
    return result


def generateTerms(num_var):
    """Return the legacy (shape, NumPy array) representation of a map."""
    validate_size(num_var)
    import numpy as np

    shape = {2: (2, 2), 3: (2, 4), 4: (4, 4), 5: (2, 4, 4), 6: (2, 2, 4, 4)}[num_var]
    terms = np.arange(2**num_var).reshape(shape)
    for axis, length in enumerate(shape):
        if length == 4:
            terms = terms.take(GRAY, axis=axis)
    return shape, terms


@lru_cache(maxsize=5)
def _groups_by_size(num_var):
    # The full-map cube would produce a constant question.
    groups = [[] for _ in range(num_var)]
    for pattern, mask in cube_masks(num_var).items():
        size = pattern.count("-")
        if size < num_var:
            groups[size].append(mask)
    return groups


def generateGroups(num_var):
    """Return nonconstant groups bucketed by log2 of their size."""
    validate_size(num_var)
    return [[set(cells(mask)) for mask in bucket] for bucket in _groups_by_size(num_var)]


def _spans(indices):
    # A cube can only be split within a Gray-code axis at the 00/10 seam.
    if indices == {0, 3}:
        return [(0, 1), (3, 1)]
    return [(min(indices), len(indices))]


def groupings(num_var, groups):
    """Split each solution group by layer and wrap for Kmap.jsx."""
    cols = 2 if num_var == 2 else 4
    result = []
    for index, group in enumerate(groups):
        layers = {}
        for cell in group:
            layer, offset = divmod(cell, 16)
            row, col = divmod(offset, cols)
            rows, columns = layers.setdefault(layer, (set(), set()))
            rows.add(GRAY[row])
            columns.add(GRAY[col])
        for layer, (rows, columns) in sorted(layers.items()):
            vertical, horizontal = _spans(rows), _spans(columns)
            wrap = (len(vertical) - 1) * 2 + len(horizontal) - 1
            for part, ((row, height), (col, width)) in enumerate(product(vertical, horizontal)):
                # Corner pieces use the opposite anchor from edge pieces.
                anchor = 3 - part if wrap == 3 else part
                result.append([index, wrap, anchor, row, col, height, width, layer])
    return result


def sample_cells(num_var, group_count, dc_count):
    """Seed a board with cubes, keeping a required cell and a forbidden cell."""
    choices = _groups_by_size(num_var)
    universe = (1 << (1 << num_var)) - 1
    selected = []
    covered = overlap = 0
    for _ in range(group_count):
        for _ in range(20):
            group = random.choice(random.choice(choices))
            if not group & ~covered or (covered | group) == universe:
                continue
            if any(not old & ~group for old in selected):
                continue
            selected.append(group)
            overlap |= covered & group
            covered |= group
            break

    # Prefer Xs in intersections, so a shared cell can simplify two groups.
    # Never exhaust either the required cells or their complement.
    outside = universe ^ covered
    minimum = max(0, dc_count - outside.bit_count() + 1)
    maximum = min(dc_count, covered.bit_count() - 1)
    inside_count = random.randint(minimum, maximum)
    shared_count = min(inside_count, overlap.bit_count())
    shared = random.sample(list(cells(overlap)), shared_count)
    single = random.sample(list(cells(covered ^ overlap)), inside_count - shared_count)
    extra = random.sample(list(cells(outside)), dc_count - inside_count)
    dont_cares = sorted(shared + single + extra)
    return sorted(set(cells(covered)).difference(dont_cares)), dont_cares
