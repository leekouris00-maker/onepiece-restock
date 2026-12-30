"""Small fonts for the website (30 Dec 2026): webfonts/*.woff2, copied over the full ones by build-web.sh.

    python3 scripts/webfonts.py          make them again (needs: pip install fonttools brotli, and node_modules)
    python3 scripts/webfonts.py --check  is every icon the app uses in the small icon font? (exit 1 and the names if not)

The full icon font has 1,357 icons (390 KB); the app uses about 250. The four text fonts carry languages the app
isn't written in; letters left out fall back to the phone's own font. The iPhone app keeps the full files.
"""
import glob, json, os, re, subprocess, sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(HERE)
MAP = "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json"
ION = "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf"
TEXT = ["geist/400Regular/Geist_400Regular", "geist/500Medium/Geist_500Medium", "geist/600SemiBold/Geist_600SemiBold", "geist-mono/500Medium/GeistMono_500Medium"]
KEEP = "U+0000-024F,U+2000-206F,U+2070-209F,U+20A0-20CF,U+2100-214F,U+2190-21FF,U+2200-22FF,U+25A0-25FF,U+2600-27BF"


def used(gm):
    """Icon names in the app's code, plus the solid and outline twin of each (some are put together as name + '-outline')."""
    src = "".join(open(p, encoding="utf-8").read() for p in glob.glob("app/**/*.jsx", recursive=True) + glob.glob("src/*.js*") + glob.glob("supabase/**/*.sql", recursive=True) + glob.glob("../*.py"))
    out = set()
    for s in set(re.findall(r"['\"`]([a-z][a-z0-9-]{1,40})['\"`]", src)):
        base = re.sub(r"-(outline|sharp)$", "", s)
        if s in gm or base in gm:
            out |= {n for n in (s, base, base + "-outline") if n in gm}
    return out


def main():
    gm = json.load(open(MAP))
    names = used(gm)
    if "--check" in sys.argv:
        have = set(json.load(open("webfonts/icons.json")))
        missing = sorted(names - have)
        if missing:
            print("icons not in the small font (run scripts/webfonts.py):", ", ".join(missing))
        return 1 if missing else 0
    os.makedirs("webfonts", exist_ok=True)
    sub = lambda src, uni, out: subprocess.run(["pyftsubset", src, "--unicodes=" + uni, "--layout-features=*", "--flavor=woff2", "--output-file=" + out], check=True, stderr=subprocess.DEVNULL)
    sub(ION, ",".join("U+%X" % gm[n] for n in sorted(names)), "webfonts/Ionicons.woff2")
    json.dump(sorted(names), open("webfonts/icons.json", "w"), separators=(",", ":"))
    for t in TEXT:
        sub("node_modules/@expo-google-fonts/%s.ttf" % t, KEEP, "webfonts/%s.woff2" % os.path.basename(t))
    print(len(names), "icons;", {os.path.basename(f): os.path.getsize(f) for f in sorted(glob.glob("webfonts/*.woff2"))})
    return 0


sys.exit(main())
