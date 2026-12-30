"""Makes scanner/rec-ascii-1.onnx, the reader the website scanner runs in the browser (30 Dec 2026).

    pip install rapidocr onnx onnxruntime        (the wheel holds PP-OCRv6_rec_small.onnx, Apache 2.0)
    python make-model.py path/to/PP-OCRv6_rec_small.onnx rec-ascii-1.onnx

The original (21 MB) knows 18,708 characters. A card number and an English name need 95, so the last layer is cut to
those (12 MB), and every big table is stored as whole numbers from -127 to 127 with one scale per row (3.2 MB). The
sums are still done in full precision: on 558 test photos it read as well as the uncut one, give or take 3 in 100.
"""
import sys
import numpy as np
import onnx
from onnx import helper, numpy_helper as nh

src, out = sys.argv[1:3]
m = onnx.load(src)
g = m.graph
chars = next(p.value for p in m.metadata_props if p.key == "character").split("\n")
keep = [0] + [chars.index(chr(c)) + 1 for c in range(33, 127)] + [len(chars) + 1]      # nothing, ! to ~, space
for t in g.initializer:
    if t.name == "linear_8.w_0":
        t.CopyFrom(nh.from_array(nh.to_array(t)[:, keep].copy(), t.name))
    elif t.name == "linear_8.b_0":
        t.CopyFrom(nh.from_array(nh.to_array(t)[keep].copy(), t.name))
del m.metadata_props[:]
del g.value_info[:]
g.output[0].type.tensor_type.shape.dim[2].dim_value = len(keep)
m = onnx.version_converter.convert_version(m, 13)
g = m.graph
new, nodes = [], []
for t in list(g.initializer):
    a = nh.to_array(t)
    if a.dtype != np.float32 or a.size <= 1500 or a.ndim < 2:
        continue
    ax = 0 if a.ndim == 4 else a.ndim - 1
    s = np.maximum(np.abs(a).max(axis=tuple(i for i in range(a.ndim) if i != ax)), 1e-9) / 127
    q = np.clip(np.round(a / s.reshape([-1 if i == ax else 1 for i in range(a.ndim)])), -127, 127).astype(np.int8)
    g.initializer.remove(t)
    new += [nh.from_array(q, t.name + "_q"), nh.from_array(s.astype(np.float32), t.name + "_s"), nh.from_array(np.zeros(len(s), np.int8), t.name + "_z")]
    nodes.append(helper.make_node("DequantizeLinear", [t.name + "_q", t.name + "_s", t.name + "_z"], [t.name], axis=ax))
g.initializer.extend(new)
old = list(g.node)
del g.node[:]
g.node.extend(nodes + old)
del g.value_info[:]
onnx.checker.check_model(m)
onnx.save(m, out)
