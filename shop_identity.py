"""Which exact printing is a shop's listing? (2 Jan 2027)

Shop singles carry more than an eBay title does: the card number, the set it is sold under and the printing's name, in
the same words TCGplayer uses ("Carrot (Alternate Art) - OP08-023 [Two Legends]"). So a listing is a printing only when
all three, number + set + name, name ONE catalogue product. This sits on top of printing_identity.py (Printing Safety)
and never overrules it: where that module can name the printing from the version words alone, the two must agree.

Anything else is quarantined with the reason, never guessed:
  graded | language | no_number | several_numbers | no_set | unknown_set | no_such_name | several | conflict
"""
import collections
import re

import catalogue
import deal_finder as df
import printing_identity as pi

ALGO = "shop-identity/1"
_COLOURS = r"red|green|blue|purple|black|yellow|ex"
_SUFFIX = re.compile(r"\s*-\s*(?:non[\s-]?foil|foil|normal)\s*$", re.I)


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", re.sub(r"['’‘!.]", "", str(s or "").lower())).strip()


def set_key(name):
    """A set's name as both the catalogue ("OP18: The Dominance of God", "ST-25: Starter Deck 25 BLUE Buggy") and the
    shops ("The Dominance of God", "Starter Deck: Blue Buggy") would write it."""
    s = re.sub(r"^[A-Z]{1,4}-?\d{0,2}(?:[ /-][A-Z]{2,3}\d{2})*:\s*", "", str(name or "").strip())
    s = norm(s)
    m = re.match(r"starter deck\s*(?:\d+\s+)?(.*)$", s)
    if m:
        s = "starter " + re.sub(rf"^(?:(?:{_COLOURS})\s+)+", "", m.group(1)).strip()
    return s


def name_key(name, num):
    """A printing's name without its number ("Nami (016) (Parallel)" and "Nami (Parallel)" are one name)."""
    s = re.sub(r"\(\s*(?:\d{3}|" + re.escape(num) + r")\s*\)", " ", str(name or ""), flags=re.I)
    return norm(re.sub(re.escape(num), " ", s, flags=re.I))


class Shops:
    """The index, built once from market_catalog.json."""

    def __init__(self, cat, printing=None):
        self.pi = printing
        self.sets, self.names = collections.defaultdict(set), collections.defaultdict(list)
        for s in cat.get("sets") or []:
            self.sets[set_key(s["name"])].add(str(s["id"]))
        self.words = {}                       # app key -> the version words of its catalogue name
        for c in cat.get("cards") or []:
            if len(c) < 6 or c[5] != "card" or not c[2]:
                continue
            num, key = str(c[2]).upper(), "t:" + str(c[0])
            self.names[(num, str(c[1]), name_key(c[3], num))].append(key)
            self.words[key] = df.tags_of(" ".join(re.findall(r"[(\[]([^)\]]*)[)\]]", str(c[3]))))

    def split(self, title):
        """(name part, set ids, the set as the shop wrote it). The set is the last [...] or (...) that is a set's name;
        with none that is, the last [...] is reported as the unknown set."""
        groups = list(re.finditer(r"\[([^\]]*)\]|\(([^()]*(?:\([^()]*\))?[^()]*)\)", title))
        for m in reversed(groups):
            said = m.group(1) if m.group(1) is not None else m.group(2)
            ids = self.sets.get(set_key(said))
            if ids:
                return title[:m.start()] + " " + title[m.end():], ids, said
        square = [m for m in groups if m.group(1) is not None]
        return title, None, (square[-1].group(1) if square else "")

    def resolve(self, title, label=""):
        """(app key, None) or (None, why)."""
        title = re.sub(r"\s+", " ", str(title or "")).strip()
        if catalogue.graded(title, label):
            return None, "graded"
        if catalogue.language(title, label) != "en":
            return None, "language"            # the catalogue's set names and printings here are the English ones
        nums = df.card_numbers(title)
        if len(nums) != 1:
            return None, "no_number" if not nums else "several_numbers"
        num = next(iter(nums))
        name, ids, said = self.split(title)
        if not ids:
            return None, "unknown_set" if said else "no_set"
        name = _SUFFIX.sub("", re.sub(r"\s+", " ", name).strip(" -"))
        hit = {k for i in ids for k in self.names.get((num, i, name_key(name, num)), [])}
        if len(hit) != 1:
            return None, "several" if hit else "no_such_name"
        key = next(iter(hit))
        words = df.tags_of(" ".join(re.findall(r"[(\[]([^)\]]*)[)\]]", name)))
        if words != self.words.get(key):
            return None, "conflict"
        if self.pi:
            r = self.pi.resolve("en", num, df.tags_of(title))
            if r.key and r.how == "words" and r.key != key and key not in r.candidates:
                # the words point at one other printing: fine only when this one reads the same there
                mine = dict(self.pi.en.get(num, [])).get(key)
                if mine is not None and mine != df.tags_of(title):
                    return None, "conflict"
        return key, None


def load(here=pi.HERE):
    import json
    import os
    with open(os.path.join(here, "market_catalog.json"), encoding="utf-8") as f:
        return Shops(json.load(f), pi.load(here))
