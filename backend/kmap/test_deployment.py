"""Exercise the SQLite upgrade path in isolated processes and temporary files."""

from contextlib import closing
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase


BACKEND = Path(__file__).resolve().parents[1]
INITIALIZE = """
import sys
from pathlib import Path
from prepare_sqlite import initialize_sqlite
initialize_sqlite(Path(sys.argv[1]), Path(sys.argv[2]))
"""
PREPARE = "from start_server import prepare_database; prepare_database()"


def add_scores(db, row_id, name):
    db.execute(
        """INSERT INTO kmap_dailychallengeresult
           (id, username, daily_challenge_id, completion_time_seconds, score, created_at)
           VALUES (?, ?, 7, 23, 1, CURRENT_TIMESTAMP)""",
        (row_id, name),
    )
    db.execute(
        """INSERT INTO kmap_timeattackresult
           (id, username, difficulty, questions_solved, created_at)
           VALUES (?, ?, 2, 14, CURRENT_TIMESTAMP)""",
        (row_id, name),
    )
    db.commit()


def scores(path):
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
        daily = db.execute(
            "SELECT id, username, daily_challenge_id, completion_time_seconds, score "
            "FROM kmap_dailychallengeresult ORDER BY id"
        ).fetchall()
        attack = db.execute(
            "SELECT id, username, difficulty, questions_solved FROM kmap_timeattackresult ORDER BY id"
        ).fetchall()
        return daily, attack


class DeploymentTests(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        self.source = root / "old database.sqlite3"
        self.destination = root / "data" / "production.sqlite3"
        self.backup = self.destination.with_name("before-upgrade.sqlite3")

    def invoke(self, *args, database=None, success=True):
        env = {k: v for k, v in os.environ.items()
               if k not in ("DATABASE_URL", "POSTGRES_URL") and not k.startswith("KMAP_")}
        env.update(
            DJANGO_SETTINGS_MODULE="backend.settings", PYTHONDONTWRITEBYTECODE="1",
            KMAP_SQLITE_PATH=str(database or self.destination),
        )
        result = subprocess.run(
            [sys.executable, "-B", *args], cwd=BACKEND, env=env,
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)

    def initialize(self, *, success=True):
        self.invoke("-c", INITIALIZE, self.source, self.destination, success=success)

    def test_django_bypasses_tracked_bytecode(self):
        self.invoke("-c", """
import sys
from pathlib import Path
import django

sys.pycache_prefix = None
sys.dont_write_bytecode = False
django.setup()
from kmap import models
from kmap import migrations

assert sys.dont_write_bytecode
for module in (models, migrations):
    cache = Path(module.__cached__)
    assert cache.is_relative_to(Path.cwd() / ".runtime-pycache"), cache
""")

    def test_upgrade_and_restart_preserve_leaderboards(self):
        self.invoke("manage.py", "migrate", "kmap", "0005", "--noinput", database=self.source)
        with closing(sqlite3.connect(self.source)) as db:
            # Keep committed scores in the WAL while the backup runs.
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("PRAGMA wal_autocheckpoint=0")
            db.execute(
                """INSERT INTO kmap_dailychallenge
                   (id, date, num_var, form, terms, dont_cares, groupings, created_at)
                   VALUES (7, '2026-04-02', 2, 'min', '[1,3]', '[]', '[]', CURRENT_TIMESTAMP)"""
            )
            add_scores(db, 42, "Ada")
            self.initialize()

        original = ([(42, "Ada", 7, 23, 1)], [(42, "Ada", 2, 14)])
        self.assertEqual(scores(self.source), original)
        self.assertEqual(scores(self.backup), original)
        self.assertEqual(scores(self.destination), original)
        self.invoke("-c", PREPARE)
        self.assertEqual(scores(self.destination), original)
        with closing(sqlite3.connect(self.destination)) as db:
            tables = {name for name, in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertTrue({"kmap_dailyattempt", "kmap_timeattackrun", "kmap_survivalrun"} <= tables)
            self.assertEqual(db.execute("SELECT id, reverse FROM kmap_timeattackresult").fetchall(), [(42, 0)])
            add_scores(db, 87, "Grace")
            db.execute(
                """INSERT INTO kmap_survivalrun
                   (session_id, username, questions_solved, lives, question_id, question, modes_left, expires_at)
                   VALUES ('d40972f32b4843c58739836eb35dfd12', 'Grace', 12, 0, 15, '{}', '[]', CURRENT_TIMESTAMP)"""
            )
            db.commit()

        newer = (original[0] + [(87, "Grace", 7, 23, 1)], original[1] + [(87, "Grace", 2, 14)])
        self.initialize()
        self.invoke("-c", PREPARE)
        self.assertEqual(scores(self.destination), newer)
        with closing(sqlite3.connect(self.destination)) as db:
            saved = db.execute("SELECT username, questions_solved FROM kmap_survivalrun WHERE lives=0")
            self.assertEqual(saved.fetchall(), [("Grace", 12)])
        self.assertEqual(scores(self.source), original)
        self.assertEqual(scores(self.backup), original)
        self.source.unlink()
        self.initialize()
        self.assertEqual(scores(self.destination), newer)

        # A restart after a partial migration must not accept lost scores.
        marker = self.destination.with_name(self.destination.name + ".migrating")
        marker.write_text("Daily: 3, Time Attack: 2\n")
        self.invoke("-c", PREPARE, success=False)
        self.assertTrue(marker.is_file())
        self.assertEqual(scores(self.destination), newer)

    def test_missing_or_invalid_source_never_creates_an_empty_copy(self):
        self.initialize(success=False)
        self.assertFalse(self.source.exists())
        self.assertFalse(self.backup.exists())
        self.assertFalse(self.destination.exists())
        self.source.write_bytes(b"not a SQLite database")
        self.initialize(success=False)
        self.assertFalse(self.backup.exists())
        self.assertFalse(self.destination.exists())

    def test_missing_destination_after_upgrade_never_reimports_stale_scores(self):
        self.invoke("manage.py", "migrate", "kmap", "0005", "--noinput", database=self.source)
        self.initialize()
        backup = self.backup.read_bytes()
        self.destination.unlink()
        self.initialize(success=False)
        self.assertFalse(self.destination.exists())
        self.assertEqual(self.backup.read_bytes(), backup)

    def test_startup_refuses_to_create_a_missing_database(self):
        self.destination.parent.mkdir()
        self.invoke("-c", PREPARE, success=False)
        self.assertFalse(self.destination.exists())
