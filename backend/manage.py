#!/usr/bin/env python
"""Django's command-line utility for administrative tasks."""
import os
import sys


def main():
    """Run administrative tasks."""
    # The deployment runs Django directly from a bind-mounted Git submodule.
    # Avoid rewriting bytecode while the server updates that checkout.
    sys.dont_write_bytecode = True
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'backend.settings')
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Couldn't import Django. Are you sure it's installed and "
            "available on your PYTHONPATH environment variable? Did you "
            "forget to activate a virtual environment?"
        ) from exc
    command = sys.argv[1:2]
    if command == ["runserver"] and ("--noreload" in sys.argv or os.environ.get("RUN_MAIN") == "true"):
        # Run in the serving process, including after an in-place code update.
        # The autoreloader's parent must never race the child to migrate.
        from start_server import prepare_database
        prepare_database()
    elif command == ["migrate"]:
        # A release that already runs migrate must import the old scores first.
        from start_server import initialize_default_database
        initialize_default_database()

    execute_from_command_line(sys.argv)


if __name__ == '__main__':
    main()
