"""Shared helpers for KnowTerra developer scripts."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENV_DIR = ROOT / ".venv"


def venv_python_path() -> Path:
    """Return the expected Python executable path inside .venv."""
    if os.name == "nt":
        return VENV_DIR / "Scripts" / "python.exe"
    return VENV_DIR / "bin" / "python"


def resolve_python() -> str:
    """Prefer the repository .venv Python so scripts work without manual activation."""
    candidate = venv_python_path()
    return str(candidate) if candidate.is_file() else sys.executable


def reexec_in_venv(script_file: str) -> None:
    """Re-run the current script under .venv Python if not already using it."""
    target = venv_python_path()
    if not target.is_file():
        return
    if Path(sys.executable).resolve() == target.resolve():
        return
    result = subprocess.run([str(target), script_file, *sys.argv[1:]], check=False)
    raise SystemExit(result.returncode)


def find_npm() -> str | None:
    """Return the npm executable path if available on PATH."""
    return shutil.which("npm")
