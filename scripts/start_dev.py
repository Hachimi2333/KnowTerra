"""Start the KnowTerra backend and frontend development servers."""

from __future__ import annotations

import argparse
import os
import signal
import subprocess
import sys
import time

from _common import ROOT, find_npm, resolve_python


def terminate_tree(proc: subprocess.Popen[bytes]) -> None:
    """Terminate a child process and all descendants cleanly across platforms."""
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        try:
            os.killpg(proc.pid, signal.SIGTERM)
            proc.wait(timeout=5)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass


def spawn(cmd: list[str], env: dict[str, str]) -> subprocess.Popen[bytes]:
    kwargs: dict[str, object] = {"cwd": ROOT, "env": env}
    if os.name != "nt":
        kwargs["start_new_session"] = True
    return subprocess.Popen(cmd, **kwargs)


def main() -> int:
    parser = argparse.ArgumentParser(description="Start KnowTerra local dev servers.")
    parser.add_argument(
        "--backend-only",
        action="store_true",
        help="Only start the FastAPI backend (serves frontend/dist if built).",
    )
    parser.add_argument("--backend-port", type=int, default=8765)
    args = parser.parse_args()

    python_exe = resolve_python()
    npm_exe = find_npm()
    if not args.backend_only and not npm_exe:
        print("错误: 未找到 npm，请先安装 Node.js 或使用 --backend-only。", file=sys.stderr)
        return 1
    if not args.backend_only and not (ROOT / "frontend" / "node_modules").exists():
        print("错误: 缺少 frontend/node_modules，请先运行 `python scripts/setup.py`。", file=sys.stderr)
        return 1

    env = os.environ.copy()
    env["KNOWTERRA_DEV_API"] = f"http://127.0.0.1:{args.backend_port}"

    procs: list[tuple[str, subprocess.Popen[bytes]]] = []
    backend_cmd = [
        python_exe,
        "-m",
        "uvicorn",
        "knowterra.main:app",
        "--app-dir",
        "backend",
        "--host",
        "127.0.0.1",
        "--port",
        str(args.backend_port),
        "--reload",
        "--reload-dir",
        "backend",
    ]

    print(f"Backend:  http://127.0.0.1:{args.backend_port}")
    if not args.backend_only:
        print("Frontend: http://127.0.0.1:5173")

    try:
        procs.append(("backend", spawn(backend_cmd, env)))
        if not args.backend_only and npm_exe:
            procs.append(("frontend", spawn([npm_exe, "--prefix", "frontend", "run", "dev"], env)))

        while True:
            for name, proc in procs:
                code = proc.poll()
                if code is not None:
                    print(f"{name} exited with code {code}; shutting down.", file=sys.stderr)
                    return code if code != 0 else 0
            time.sleep(0.3)
    except KeyboardInterrupt:
        print("\nStopping dev servers...")
        return 0
    finally:
        for _, proc in reversed(procs):
            terminate_tree(proc)


if __name__ == "__main__":
    raise SystemExit(main())
