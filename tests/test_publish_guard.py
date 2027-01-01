"""market-app/publish-web.sh (1 Jan 2027): the live site can't be overwritten by code that doesn't contain it.
Each test builds a throwaway GitHub stand-in (a bare repo) and working copies beside it. No network."""
import os
import shutil
import subprocess
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, "market-app", "publish-web.sh")
ENV = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t",
           GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_SYSTEM=os.devnull)


def git(cwd, *a):
    return subprocess.run(["git", *a], cwd=cwd, env=ENV, capture_output=True, text=True, check=True).stdout.strip()


class Guard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.origin = os.path.join(self.tmp, "origin.git")
        git(self.tmp, "init", "-q", "--bare", "-b", "master", self.origin)
        self.a = self.copy("a")
        os.makedirs(os.path.join(self.a, "market-app"))
        shutil.copy(SCRIPT, os.path.join(self.a, "market-app", "publish-web.sh"))
        self.write(self.a, "market-app/.gitignore", "web-dist\n")
        self.commit(self.a, "app.js", "one", "first")
        git(self.a, "push", "-q", "origin", "master")
        # the live site as it stands: published from that first commit
        site = os.path.join(self.tmp, "site")
        git(self.tmp, "clone", "-q", self.origin, site)
        git(site, "checkout", "-q", "--orphan", "gh-pages")
        git(site, "rm", "-rfq", ".")
        self.write(site, "index.html", "site one")
        git(site, "add", "-A")
        git(site, "commit", "-q", "-m", f"Website: first (master {git(self.a, 'rev-parse', '--short=8', 'HEAD')})")
        git(site, "push", "-q", "origin", "gh-pages")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def copy(self, name):
        d = os.path.join(self.tmp, name)
        git(self.tmp, "clone", "-q", self.origin, d)
        git(d, "checkout", "-q", "-B", "master")
        return d

    def write(self, repo, path, text):
        f = os.path.join(repo, path)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with open(f, "w") as h:
            h.write(text)

    def commit(self, repo, path, text, msg):
        self.write(repo, "market-app/" + path if not path.startswith("market-app/") else path, text)
        git(repo, "add", "-A")
        git(repo, "commit", "-q", "-m", msg)

    def build(self, repo, text):
        self.write(repo, "market-app/web-dist/index.html", text)

    def run_script(self, repo, *args):
        r = subprocess.run(["sh", "publish-web.sh", *args], cwd=os.path.join(repo, "market-app"), env=ENV, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr

    def live(self):
        return git(self.tmp, "--git-dir", self.origin, "log", "-1", "--format=%s", "gh-pages"), \
            git(self.tmp, "--git-dir", self.origin, "show", "gh-pages:index.html")

    def test_publishes_from_master_and_records_the_commit(self):
        self.commit(self.a, "app.js", "two", "second")
        git(self.a, "push", "-q", "origin", "master")
        self.build(self.a, "site two")
        code, out = self.run_script(self.a, "a new thing")
        self.assertEqual(code, 0, out)
        msg, page = self.live()
        self.assertEqual(msg, f"Website: a new thing (master {git(self.a, 'rev-parse', '--short=8', 'HEAD')})")
        self.assertEqual(page, "site two")

    def test_check_only_changes_nothing(self):
        before = self.live()
        code, out = self.run_script(self.a, "--check")
        self.assertEqual(code, 0, out)
        self.assertIn("Safe to publish", out)
        self.assertEqual(self.live(), before)

    def test_refuses_code_that_is_not_on_master(self):
        git(self.a, "checkout", "-q", "-b", "upgrade/thing")
        self.commit(self.a, "app.js", "branch work", "on a branch")
        self.build(self.a, "branch site")
        before = self.live()
        code, out = self.run_script(self.a, "from a branch")
        self.assertEqual(code, 1)
        self.assertIn("isn't on master yet", out)
        self.assertEqual(self.live(), before)

    def test_refuses_uncommitted_changes(self):
        self.write(self.a, "market-app/app.js", "edited, not committed")
        self.build(self.a, "x")
        code, out = self.run_script(self.a, "oops")
        self.assertEqual(code, 1)
        self.assertIn("aren't committed", out)

    def test_refuses_when_the_live_site_has_work_this_code_lacks(self):
        """31 Dec 2026: another chat published from its own branch; master didn't have that work yet."""
        b = self.copy("b")
        shutil.copy(SCRIPT, os.path.join(b, "market-app", "publish-web.sh"))
        git(b, "checkout", "-q", "-b", "upgrade/design-polish")
        self.commit(b, "design.js", "their work", "design polish")
        git(b, "push", "-q", "origin", "upgrade/design-polish")
        # they publish by hand, the old way, straight from their branch
        site = os.path.join(self.tmp, "site")
        self.write(site, "index.html", "their site")
        git(site, "add", "-A")
        git(site, "commit", "-q", "-m", f"Website: design polish (master {git(b, 'rev-parse', '--short=8', 'HEAD')})")
        git(site, "push", "-q", "origin", "gh-pages")
        # we are on master with our own new work, and would wipe theirs
        self.commit(self.a, "app.js", "our work", "site polish")
        git(self.a, "push", "-q", "origin", "master")
        self.build(self.a, "our site")
        code, out = self.run_script(self.a, "site polish")
        self.assertEqual(code, 1)
        self.assertIn("has an update your code doesn't contain", out)
        self.assertIn("design polish", out)
        self.assertEqual(self.live()[1], "their site")
        # once their work is merged into master, publishing goes through and carries both
        git(self.a, "fetch", "-q", "origin", "upgrade/design-polish")
        git(self.a, "merge", "-q", "--no-edit", "FETCH_HEAD")
        git(self.a, "push", "-q", "origin", "master")
        self.build(self.a, "both")
        code, out = self.run_script(self.a, "site polish and design polish")
        self.assertEqual(code, 0, out)
        self.assertEqual(self.live()[1], "both")

    def test_refuses_when_the_live_update_does_not_name_its_commit(self):
        site = os.path.join(self.tmp, "site")
        self.write(site, "index.html", "by hand")
        git(site, "add", "-A")
        git(site, "commit", "-q", "-m", "quick fix")
        git(site, "push", "-q", "origin", "gh-pages")
        self.build(self.a, "x")
        code, out = self.run_script(self.a, "next")
        self.assertEqual(code, 1)
        self.assertIn("doesn't say which code it was built from", out)

    def test_a_copy_with_only_part_of_the_history_cannot_vouch_for_a_no(self):
        for i in range(3):
            self.commit(self.a, "app.js", f"more {i}", f"more {i}")
        git(self.a, "push", "-q", "origin", "master")
        thin = os.path.join(self.tmp, "thin")
        git(self.tmp, "clone", "-q", "--depth", "1", "file://" + self.origin, thin)
        self.build(thin, "x")
        code, out = self.run_script(thin, "from a thin copy")
        self.assertEqual(code, 1)
        self.assertIn("git fetch --unshallow", out)          # it says how to get the rest, and publishes nothing
        self.assertTrue(self.live()[0].startswith("Website: first"))

    def test_nothing_to_publish_when_the_build_is_what_is_live(self):
        self.build(self.a, "site one")
        code, out = self.run_script(self.a, "same again")
        self.assertEqual(code, 0, out)
        self.assertIn("Nothing to publish", out)
        self.assertTrue(self.live()[0].startswith("Website: first"))


if __name__ == "__main__":
    unittest.main()
