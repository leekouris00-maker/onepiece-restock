"""Replay independently labelled eBay artwork. Run from the project root with Node and OpenCV."""
import csv
import json
from functools import lru_cache
from pathlib import Path
import art_match as art
import ebay_value as ev
import pick_photo as orb


def run(fetch=orb._get):
    fetch = lru_cache(maxsize=32)(fetch)
    cat = json.loads(Path(ev.CATALOG).read_text(encoding="utf8"))
    refs = {}
    with open("hunter_labels.csv", encoding="utf8") as source, open("hunter_results.csv","w",newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["item","candidate_number","expected_art","orb_exact","orb_verdict","orb_best","scanner_key","scanner_status","scanner_ms","refs_loaded","refs_expected"])
        for row in csv.DictReader(source):
            x = dict(row, lang="en")
            if not x["image"].startswith("https://i.ebayimg.com/images/"):
                raise ValueError("Expected eBay image")
            a = ev.photo_one(x,cat,{},{},refs,fetch=fetch)
            b = art.check(x,cat,{},refs=refs,fetch=fetch)
            writer.writerow([x["id"],x["num"],x["expected"],a.get("x"),a["v"],a.get("best"),b.get("k"),
                             b["status"],b.get("ms"),b.get("compared"),len(orb.version_images(cat,{},x)[0])])
            out.flush()


if __name__ == "__main__":
    run()
