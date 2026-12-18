"""Copy the server's original SQLite database once without changing it."""

from contextlib import closing
import os
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory


def open_source(path):
    # A typo must not cause SQLite to create an empty source database.
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


def leaderboard_counts(db):
    daily = db.execute("SELECT COUNT(*) FROM kmap_dailychallengeresult").fetchone()[0]
    attack = db.execute("SELECT COUNT(*) FROM kmap_timeattackresult").fetchone()[0]
    return daily, attack


def require_unused(path):
    for suffix in ("", "-wal", "-shm", "-journal", ".migrating"):
        candidate = path.with_name(path.name + suffix)
        if os.path.lexists(candidate):
            raise FileExistsError(f"Refusing to overwrite {candidate}")


def snapshot(source, destination):
    require_unused(destination)
    with closing(open_source(source)) as original:
        original.execute("BEGIN")
        counts = leaderboard_counts(original)
        destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with TemporaryDirectory(dir=destination.parent) as staging:
            staged = Path(staging) / "snapshot.sqlite3"
            with closing(sqlite3.connect(staged)) as copy:
                # The backup API includes committed changes still in the WAL.
                original.backup(copy)
                copy.execute("PRAGMA journal_mode=DELETE")
                if copy.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("SQLite integrity check failed")
                if copy.execute("PRAGMA foreign_key_check").fetchone() is not None:
                    raise ValueError("SQLite foreign key check failed")
                if leaderboard_counts(copy) != counts:
                    raise ValueError("Leaderboard counts changed during backup")
            staged.chmod(0o600)
            # Publish the completed file atomically, without replacing a file
            # another process might have created while the copy was running.
            require_unused(destination)
            if os.name == "nt":
                os.rename(staged, destination)  # Windows rename never replaces an existing file.
            else:
                os.link(staged, destination)
    print(f"Verified {destination} (Daily: {counts[0]}, Time Attack: {counts[1]})")


def initialize_sqlite(source, destination):
    if destination.is_file():
        return
    backup = destination.with_name("before-upgrade.sqlite3")
    # Never re-seed a lost working database from the now stale legacy file.
    if backup.exists():
        raise FileNotFoundError(f"{destination} is missing after the initial transfer. Check the server's backups.")
    require_unused(destination)
    snapshot(source, backup)
    snapshot(backup, destination)
