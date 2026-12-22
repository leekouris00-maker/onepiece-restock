"""Ordered reads for the jobs that share Deal Hunter's membership and catalogue."""
def pages(sb, query):
    offset = 0
    while True:
        rows = sb("GET", f"{query}&limit=1000&offset={offset}") or []
        yield from rows
        if len(rows) < 1000:
            return
        offset += len(rows)
