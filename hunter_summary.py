"""Summarise artwork decisions. Blank decisions on positive cases count as abstentions."""
import csv
from collections import Counter

with open("hunter_results.csv", encoding="utf8") as data:
    rows = list(csv.DictReader(data))
assert len(rows) == 135
for negative in (False, True):
    cases = [r for r in rows if (r["expected_art"]=="reject")==negative]
    print("Wrong number" if negative else "Original number", len(cases))
    for key in ("orb_exact", "scanner_key"):
        scores = Counter()
        for row in cases:
            prediction = row[key]
            if key == "scanner_key" and row["scanner_status"] != "match":
                prediction = ""
            if negative:
                scores["false match" if prediction else "no match"] += 1
            elif not prediction:
                scores["abstained"] += 1
            else:
                scores["correct" if prediction in row["expected_art"].split("|") else "wrong"] += 1
        print(key, dict(scores))
print("Scanner incomplete reference sets",sum(r["refs_loaded"]!=r["refs_expected"] for r in rows))
print("Conflicting accepted ORB targets", sum(r["orb_verdict"]=="match" and bool(r["orb_exact"]) and
                                              r["orb_best"]!=r["orb_exact"] for r in rows))
