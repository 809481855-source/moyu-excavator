from pathlib import Path
import subprocess
import sys


if __name__ == "__main__":
    builder = Path(__file__).with_suffix(".js")
    raise SystemExit(subprocess.call(["node", str(builder), *sys.argv[1:]]))
