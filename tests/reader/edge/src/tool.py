"""! @brief A Python module."""

LIMIT = 10  ##< Upper limit.


class Reader:
    """! Reads things."""

    ## How many.
    count = 0

    def read(self, path: str, limit: int = LIMIT) -> list:
        """! Reads a file.
        @param path   Where it is.
        @param limit  Lines at most.
        @return The lines.
        @throws OSError If it is not there.
        """
        return open(path).readlines()[:limit]


def main():
    """Plain docstring, *without* commands."""
