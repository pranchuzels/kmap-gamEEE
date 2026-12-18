"""Exact two-level minimization for maps of up to 64 cells."""

from .group_generator import cells, cube_masks


def prime_patterns(num_var, required, allowed):
    """A prime cube covers a required cell and has no legal one-bit expansion."""
    usable = {
        pattern for pattern, mask in cube_masks(num_var).items()
        if mask & required and not mask & ~allowed
    }
    return sorted(
        pattern for pattern in usable
        if not any(
            pattern[:i] + "-" + pattern[i + 1:] in usable
            for i, bit in enumerate(pattern) if bit != "-"
        )
    )


class Cover:
    """Solve a prime implicant chart, minimizing groups and then literals.

    Each row is a required cell and each column is a candidate implicant.
    A bitset of rows still to cover uniquely identifies a subproblem. The
    cost cache belongs to one chart, so unrelated requests share no state.
    """

    def __init__(self, num_var, required, patterns):
        masks = cube_masks(num_var)
        self.patterns = sorted(set(patterns), key=lambda p: (-p.count("-"), p))
        self.literals = [num_var - p.count("-") for p in self.patterns]
        columns = [masks[p] & required for p in self.patterns]

        # First visit the most constrained cells. Drop a row if covering
        # an earlier row necessarily covers this one as well.
        rows = [
            {i for i, mask in enumerate(columns) if mask & (1 << cell)}
            for cell in cells(required)
        ]
        kept = []
        self.options = {}
        self.coverage = [0] * len(columns)
        for row in sorted(rows, key=len):
            if not row:
                raise ValueError("The given implicants cannot cover the map.")
            if any(previous <= row for previous in kept):
                continue
            bit = 1 << len(kept)
            kept.append(row)
            self.options[bit] = sorted(row)
            for i in row:
                self.coverage[i] |= bit
        self.remaining = (1 << len(kept)) - 1
        self.conflicts = {}
        for bit, options in self.options.items():
            shared = 0
            for i in options:
                shared |= self.coverage[i]
            self.conflicts[bit] = shared
        self.costs = {0: (0, 0)}

    def _bound(self, remaining):
        # Greedily find cells that cannot share any group. Each needs at
        # least one distinct implicant and at least its cheapest literal cost.
        groups = literals = 0
        while remaining:
            bit = remaining & -remaining
            groups += 1
            literals += self.literals[self.options[bit][0]]
            remaining &= ~self.conflicts[bit]
        return groups, literals

    def cost(self, remaining):
        if remaining in self.costs:
            return self.costs[remaining]
        options = self.options[remaining & -remaining]
        best = None
        for i in sorted(options, key=lambda i: -(self.coverage[i] & remaining).bit_count()):
            rest = remaining & ~self.coverage[i]
            if best is not None:
                groups, literals = self._bound(rest)
                if (groups + 1, literals + self.literals[i]) >= best:
                    continue
            groups, literals = self.cost(rest)
            cost = groups + 1, literals + self.literals[i]
            if best is None or cost < best:
                best = cost
        self.costs[remaining] = best
        return best

    def solutions(self):
        """Yield optimal pattern lists lazily, without repeated permutations."""
        for indices in self._solutions(self.remaining, 0):
            yield [self.patterns[i] for i in sorted(indices)]

    def _solutions(self, remaining, excluded):
        if not remaining:
            yield ()
            return
        target = self.cost(remaining)
        for i in self.options[remaining & -remaining]:
            if excluded & (1 << i):
                continue
            rest = remaining & ~self.coverage[i]
            groups, literals = self.cost(rest)
            if (groups + 1, literals + self.literals[i]) == target:
                for suffix in self._solutions(rest, excluded):
                    yield (i,) + suffix
            # Any solution that uses i has already been visited here.
            excluded |= 1 << i
