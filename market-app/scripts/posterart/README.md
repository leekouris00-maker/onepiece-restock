# The wanted posters' art

Every rank and every design in the points shop is a whole poster, drawn here as shapes, turned into a height map and lit. All our own drawing.

- `engine.py` the light, the materials (metals, enamel, wood, paper, cloth) and the ornament
- `ranks.py` the six ranks, `shop.py` the eight shop designs
- `preview/` draws the finished poster with the app's own code, and makes the small pictures in `assets/looks` and `assets/poster/thumb_*`

To change one: install the fonts in `public/fonts` as .ttf, `pip install numpy opencv-python-headless cairosvg fonttools brotli`, then
`OUT=../../assets/poster python3 ranks.py king` (add `K=1` for a quick look). About 30 seconds each.
Then the small pictures: copy `public/fonts` to `fonts` beside `assets` (or serve both), `node preview/build.mjs`, `python3 -m http.server 8899` from `market-app`, `python3 preview/thumbs.py`.

What the app adds on top is in `src/posterplates.js`: the card, the name, the bounty (metal letters are lit there in the same light), the medal and the small print.
`WIN` (where the card sits) must match in both.
