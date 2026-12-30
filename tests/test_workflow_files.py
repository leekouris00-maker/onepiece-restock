"""A GitHub job that downloads only some files must list every file its code needs to start (30 Dec 2026: the eBay shop
job stopped because push_alerts.py began using sold_now.py, which wasn't on its list; every other test has all the files)."""
import glob
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def jobs():
    for w in sorted(glob.glob(os.path.join(ROOT, '.github', 'workflows', '*.yml'))):
        for block in re.findall(r'sparse-checkout: *\|\n((?: +\S+\n)+)', open(w, encoding='utf-8').read()):
            files = [x.strip().lstrip('/') for x in block.splitlines()]
            yield os.path.basename(w), [f for f in files if re.fullmatch(r'[\w.-]+\.py', f)]


class ListedFiles(unittest.TestCase):
    def test_each_listed_script_loads_with_only_the_listed_files(self):
        seen = 0
        for name, files in jobs():
            with tempfile.TemporaryDirectory() as d:
                for f in files:
                    shutil.copy(os.path.join(ROOT, f), d)
                for f in files:
                    seen += 1
                    with self.subTest(job=name, script=f):
                        r = subprocess.run([sys.executable, '-c', f'import {f[:-3]}'], cwd=d, capture_output=True, text=True,
                                           env={k: v for k, v in os.environ.items() if k != 'PYTHONPATH'}, timeout=60)
                        self.assertEqual(r.returncode, 0, r.stderr[-400:])
        self.assertGreater(seen, 0)


if __name__ == '__main__':
    unittest.main()
