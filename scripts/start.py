"""Build and serve Lumi from one process. Run with the project venv active."""
import argparse
import os
import subprocess
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--demo", action="store_true", help="Use labelled local fixtures.")
    parser.add_argument("--skip-build", action="store_true")
    parser.add_argument("--cert", help="HTTPS certificate path")
    parser.add_argument("--key", help="HTTPS private key path")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    os.chdir(root)
    if not args.skip_build:
        npm = "npm.cmd" if os.name == "nt" else "npm"
        subprocess.run([npm, "--prefix", "frontend", "run", "build"], check=True)
    if args.demo:
        os.environ["LUMI_DEMO_MODE"] = "true"
    command = [sys.executable, "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", str(args.port)]
    if args.cert and args.key:
        command.extend(["--ssl-certfile", args.cert, "--ssl-keyfile", args.key])
    elif args.cert or args.key:
        parser.error("--cert and --key must be supplied together")
    subprocess.run(command, check=True)


if __name__ == "__main__":
    main()
