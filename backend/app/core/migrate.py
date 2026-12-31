"""Apply Alembic migrations before the API starts serving requests."""

import logging
import subprocess
import sys
from pathlib import Path

logger = logging.getLogger(__name__)

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


def upgrade_database() -> None:
    """Bring the configured database to the latest schema revision."""
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        check=False,
        capture_output=True,
        text=True,
    )
    output = "\n".join(part.strip() for part in (result.stdout, result.stderr) if part.strip())
    if result.returncode != 0:
        logger.error("Database migration failed:\n%s", output)
        raise RuntimeError("Database migration failed. Check the API logs.")
    if output:
        logger.info("Database migration:\n%s", output)
