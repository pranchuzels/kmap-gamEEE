"""Prepare the existing deployment before Django starts serving requests."""

from contextlib import closing
import os
from pathlib import Path
import subprocess
import sys

from django.conf import settings

from prepare_sqlite import initialize_sqlite, leaderboard_counts, open_source


def initialize_default_database():
    if settings.USE_DEFAULT_SQLITE:
        initialize_sqlite(settings.BASE_DIR / "db.sqlite3", Path(settings.DATABASES["default"]["NAME"]))


def prepare_database():
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
    initialize_default_database()
    database = settings.DATABASES["default"]
    sqlite = database["ENGINE"] == "django.db.backends.sqlite3"
    if sqlite:
        path = Path(database["NAME"])
        if not path.is_file() or not path.stat().st_size:
            raise SystemExit(
                f"No existing database at {path}. Check the configured database path."
            )
        with closing(open_source(path)) as db:
            before = leaderboard_counts(db)
        # A failed or interrupted migration can trigger a Compose restart.
        # Never treat changed counts on a retry as a new baseline.
        marker = path.with_name(path.name + ".migrating")
        expected = f"Daily: {before[0]}, Time Attack: {before[1]}\n"
        if marker.exists():
            if marker.read_text() != expected:
                raise SystemExit(f"Leaderboard counts differ from {marker}. Check the backup before restarting.")
        else:
            with marker.open("x") as saved:
                saved.write(expected)

    manage = Path(__file__).with_name("manage.py")
    subprocess.run([sys.executable, str(manage), "migrate", "--noinput"], check=True)

    if sqlite:
        with closing(open_source(path)) as db:
            daily, attack = leaderboard_counts(db)
        if (daily, attack) != before:
            raise SystemExit("Leaderboard counts changed during migration. Check the database before serving.")
        marker.unlink()
        print(f"Leaderboard rows preserved (Daily: {daily}, Time Attack: {attack})", flush=True)
