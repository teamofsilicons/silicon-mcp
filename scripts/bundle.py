"""Package a native executable and the public documentation server config."""

import argparse
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("os", choices=["windows", "linux", "linux-arm64", "macos"])
parser.add_argument("release", type=Path, help="Directory containing the compiled binary")
parser.add_argument("--output", type=Path, default=root / "target" / "bundles")
args = parser.parse_args()
args.output.mkdir(exist_ok=True, parents=True)
windows = args.os == "windows"
binary = "silicon-mcp.exe" if windows else "silicon-mcp"
start = r".\silicon-mcp.exe" if windows else "./silicon-mcp"
archive = args.output / f"silicon-mcp-{args.os}.zip"
with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
    bundle.write(args.release / binary, binary)
    for name in ("LICENSE", "NOTICE", "README.md", "MCPFS.md", "examples/docs.json"):
        bundle.write(root / name, Path(name).name)
    bundle.writestr(
        "START.txt",
        f"""Silicon MCP

Open a terminal in this folder. Connect to the public OpenAI Docs MCP server
in docs.json for one session. This requires an internet connection.

{start} mount docs.json --tools-only

In the new shell, use the command name printed at startup. If docs is
already in use, substitute the assigned name in the commands below.

docs --help
docs search_openai_docs --query webhooks --limit 1
exit

Use your own server URL or local executable in place of the example.
Each server gets a command and each tool becomes a subcommand.
Only run trusted servers. Tools can change data.

For persistent installation and credentials see README.md.
https://github.com/teamofsilicons/silicon-mcp
""",
    )
print(archive)
