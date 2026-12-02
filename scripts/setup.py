"""Initialize the KnowTerra virtual environment and install dependencies."""

from __future__ import annotations

import argparse
import subprocess
import sys

from _common import ROOT, VENV_DIR, find_npm, venv_python_path


def run_step(title: str, cmd: list[str]) -> None:
    """Execute a setup step in ROOT and fail fast on non-zero exit."""
    print(f"\n==> {title}")
    subprocess.run(cmd, cwd=ROOT, check=True)


def ensure_venv() -> str:
    """Create .venv (with pip) if missing or incomplete, and return its python path."""
    venv_python = venv_python_path()
    if not venv_python.is_file():
        run_step("创建 Python 虚拟环境 (.venv)", [sys.executable, "-m", "venv", str(VENV_DIR)])
    else:
        has_pip = subprocess.run(
            [str(venv_python), "-m", "pip", "--version"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        if has_pip.returncode != 0:
            run_step("修复 .venv 中的 pip", [str(venv_python), "-m", "ensurepip", "--upgrade"])
    return str(venv_python)


def main() -> int:
    parser = argparse.ArgumentParser(description="Install KnowTerra backend and frontend dependencies.")
    parser.add_argument("--skip-frontend", action="store_true", help="Skip installing frontend npm packages.")
    args = parser.parse_args()

    if sys.version_info < (3, 11):
        print("错误: 需要 Python 3.11 或更高版本。", file=sys.stderr)
        return 1

    npm_exe = None if args.skip_frontend else find_npm()
    if not args.skip_frontend and not npm_exe:
        print("错误: 未在 PATH 中找到 npm，请先安装 Node.js 22.12+（或加 --skip-frontend）。", file=sys.stderr)
        return 1

    try:
        venv_python = ensure_venv()
        run_step(
            "安装后端 Python 依赖 (requirements.txt)",
            [venv_python, "-m", "pip", "install", "-r", str(ROOT / "requirements.txt")],
        )
        if not args.skip_frontend and npm_exe:
            npm_subcmd = "ci" if (ROOT / "frontend" / "package-lock.json").is_file() else "install"
            run_step(
                f"安装前端依赖 (npm --prefix frontend {npm_subcmd})",
                [npm_exe, "--prefix", "frontend", npm_subcmd],
            )
    except subprocess.CalledProcessError as error:
        print(f"\n安装失败，命令退出码: {error.returncode}", file=sys.stderr)
        return error.returncode or 1

    print("\n环境安装完成。后续可使用:")
    print("  1. 配置模型与环境变量: python scripts/configure_env.py")
    print("  2. 启动本地开发服务器: python scripts/start_dev.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
