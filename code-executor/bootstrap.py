import os
import sys
from pathlib import Path

EXECUTOR_DIR = Path(__file__).resolve().parent
REPO_ROOT = EXECUTOR_DIR.parent
BACKEND_DIR = REPO_ROOT / "backend"


def setup_django() -> None:
    """Expose backend packages on sys.path and initialize Django once."""
    for path in (str(BACKEND_DIR), str(EXECUTOR_DIR), str(REPO_ROOT)):
        if path not in sys.path:
            sys.path.insert(0, path)

    env_file = REPO_ROOT / ".env"
    if env_file.exists():
        import environ

        environ.Env.read_env(env_file)

    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.development")

    import django
    from django.apps import apps

    if not apps.ready:
        django.setup()
