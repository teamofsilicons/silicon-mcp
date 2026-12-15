"""Portable tests plus a real FUSE round-trip when MCPFS_DRIVER is set."""

import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLI = Path(
    os.environ.get(
        "SILICON_BIN",
        ROOT
        / "target/release"
        / ("silicon-mcp.exe" if os.name == "nt" else "silicon-mcp"),
    )
)


@unittest.skipIf(os.name == "nt", "POSIX shell attachment tests")
class Session(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.mount = self.root / "mount with 'quotes'"
        self.mount.mkdir()
        self.env = dict(os.environ, PATH=f"{self.root}:{os.environ['PATH']}")
        self.exe(self.root / "gmail", "echo original")
        self.exe(self.root / "gmail1", "echo second")

    @staticmethod
    def exe(path, body):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("#!/bin/sh\n" + body + "\n")
        path.chmod(0o755)

    def attach(self, *argv, options=(), check=True):
        return subprocess.run(
            [CLI, "attach", self.mount, *options, "--", *argv],
            env=self.env,
            capture_output=True,
            text=True,
            check=check,
            input="stdin\n",
        )

    def test_conflicts_mapping_and_cleanup(self):
        self.exe(self.mount / "Gmail/tools/read", 'printf "%s\\n" "$@"; cat')
        proc = self.attach(
            "sh",
            "-c",
            """gmail; gmail1; gmail2 read 'a b' '$(false)'
silicon-mcp list --json
""",
        )
        self.assertEqual(
            proc.stdout.splitlines()[:5],
            ["original", "second", "a b", "$(false)", "stdin"],
        )
        (row,) = json.loads(proc.stdout.split("stdin\n")[1])
        self.assertEqual(
            row,
            {
                "server": "Gmail",
                "command": "gmail2",
                "tools": ["read"],
                "path": str(self.mount / "Gmail"),
            },
        )
        proc = self.attach(
            "sh",
            "-c",
            'echo "$SILICON_MCP_MANIFEST"; echo "$SILICON_MCP_COMMANDS"; command -v gmail2',
        )
        manifest, commands, exe = proc.stdout.splitlines()
        self.assertEqual(json.loads(commands), {"Gmail": "gmail2"})
        self.assertFalse(Path(manifest).exists())
        self.assertFalse(Path(exe).exists())

    def test_reserved_and_resource_only(self):
        for name in ("cd", "myapp", "~server-tools", "Gmail", "gmail3"):
            (self.mount / name).mkdir()
        proc = self.attach(
            "silicon-mcp",
            "list",
            "--json",
            options=["--reserve", "gmail2", "--reserve", "myapp"],
        )
        rows = json.loads(proc.stdout)
        self.assertEqual(
            {r["server"]: r["command"] for r in rows},
            {
                "cd": "cd1",
                "myapp": "myapp1",
                "tools": "tools",
                "Gmail": "gmail3",
                "gmail3": "gmail31",
            },
        )
        self.assertEqual(
            self.attach("tools", "--path").stdout.strip(),
            str(self.mount / "~server-tools"),
        )

    def test_cleanup_after_termination(self):
        self.exe(self.mount / "drive/tools/list", "echo ok")
        record = self.root / "manifest-location"
        command = [
            CLI,
            "attach",
            self.mount,
            "--",
            sys.executable,
            "-c",
            "import os,sys,pathlib,time; pathlib.Path(sys.argv[1]).write_text(os.environ['SILICON_MCP_MANIFEST']); time.sleep(30)",
            str(record),
        ]
        with subprocess.Popen(command, env=self.env, stderr=subprocess.PIPE) as child:
            try:
                for _ in range(150):
                    if record.is_file() and record.stat().st_size:
                        break
                    time.sleep(0.02)
                manifest = Path(record.read_text())
                self.assertTrue(manifest.is_file())
                child.terminate()
                self.assertEqual(child.wait(timeout=5), 143)
                self.assertFalse(manifest.exists())
            finally:
                if child.poll() is None:
                    child.kill()

    def test_invalid_tool_and_status(self):
        self.exe(self.mount / "drive/tools/fail", "exit 37")
        self.exe(self.mount / "drive/escape", "exit 99")
        for args, expected in [
            (("fail",), 37),
            (("../escape",), 2),
            (("x",), 127),
            (("--", ".."), 2),
        ]:
            self.assertEqual(
                self.attach("drive", *args, check=False).returncode, expected
            )

    def test_unnamed_and_nonstandard_names(self):
        self.exe(self.mount / "tools/go", "echo yes")
        proc = self.attach("hello-world", "go", options=["--name", "Hello World"])
        self.assertEqual(proc.stdout.strip(), "yes")

    def test_bad_config(self):
        for spec in [
            '{"x":{"command":"a"},"x":{"command":"b"}}',
            '{"x":{"args":[]}}',
            '{"x":{"url":"http://host","bearerTokenEnv":"TOKEN"}}',
            '{"x":{"command":"x","args":["--server"]}}',
        ]:
            config = self.root / "cfg"
            config.write_text('{"mcpServers":' + spec + "}")
            proc = subprocess.run(
                [CLI, "mount", config, "--", "false"], capture_output=True, check=False
            )
            self.assertEqual(proc.returncode, 1)
            self.assertIn(b"silicon-mcp:", proc.stderr)

    @unittest.skipUnless(os.getenv("MCPFS_DRIVER"), "set MCPFS_DRIVER for live FUSE")
    def test_live(self):
        config = self.root / "cfg"
        config.write_text(
            json.dumps(
                {
                    "mcpServers": {
                        name: {
                            "command": "python3",
                            "args": [
                                str(ROOT / "tests/mcp_server.py"),
                                "--fixture-name",
                                label,
                            ],
                        }
                        for name, label in [
                            ("Gmail", "mail"),
                            ("tools", "files"),
                            ("a/b", "third"),
                        ]
                    }
                }
            )
        )
        proc = subprocess.run(
            [
                CLI,
                "mount",
                config,
                "--fuse",
                "--",
                "bash",
                "-ec",
                """
            test "$(gmail)" = original
            gmail2 do_stuff --foo 7
            tools files_only --foo 9
            a-b third_only --foo 10
            cat "$(tools --path)/skills/org/demo/SKILL.md"
            echo "$SILICON_MCP_MANIFEST"
        """,
            ],
            env=self.env,
            text=True,
            capture_output=True,
            timeout=45,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn('"foo":7', proc.stdout)
        self.assertIn("Server: files", proc.stdout)
        self.assertFalse(Path(proc.stdout.splitlines()[-1]).exists())


class Portable(unittest.TestCase):
    def test_native(self):
        with tempfile.TemporaryDirectory() as temp:
            config = Path(temp) / "fixture.json"
            spec = {
                "command": sys.executable,
                "args": [str(ROOT / "tests/mcp_server.py"), "--fixture-name", "inbox"],
            }
            config.write_text(
                json.dumps(
                    {
                        "mcpServers": {
                            k: spec for k in ("Gmail", "gmail", "CON", "tools", "a/b")
                        }
                    }
                )
            )
            suffix = ".cmd" if os.name == "nt" else ""
            for name in ["gmail", "gmail1"]:
                fake = Path(temp) / (name + suffix)
                fake.write_text(
                    "@echo original\n" if suffix else "#!/bin/sh\necho original\n"
                )
                fake.chmod(0o755)
            env = dict(os.environ, PATH=temp + os.pathsep + os.environ["PATH"])
            p = subprocess.run(
                [CLI, "mount", config, "--", sys.executable, __file__, "--probe"],
                capture_output=True,
                text=True,
                env=env,
                timeout=60,
                check=False,
            )
            self.assertEqual(p.returncode, 0, p.stderr)
            self.assertFalse(Path(p.stdout.strip()).exists())


def probe():
    from concurrent.futures import ThreadPoolExecutor

    def invoke(*args, data=None):
        return subprocess.run(
            args, check=True, input=data, text=True, capture_output=True, timeout=10
        ).stdout

    mapping = json.loads(os.environ["SILICON_MCP_COMMANDS"])
    assert mapping["Gmail"] == "gmail2" and mapping["gmail"] == "gmail3", mapping
    assert mapping["CON"] != "con" and mapping["a/b"] == "a-b"
    assert len(json.loads(invoke("silicon-mcp", "list", "--json"))) == 5
    assert "gmail2 do_stuff --help" in invoke("gmail2", "do_stuff", "--help")
    assert (
        json.loads(invoke("gmail2", "do_stuff", "--value", "007", "--enabled"))["value"]
        == "007"
    )
    assert json.loads(invoke("a-b", "do_stuff", "-", data='{"foo":3}'))["foo"] == 3
    root = Path(invoke("gmail2", "--path").strip())
    assert "Server: inbox" in (root / "skills/org/demo/SKILL.md").read_text()
    file = root / "tools" / ("do_stuff.exe" if os.name == "nt" else "do_stuff")
    assert json.loads(invoke(str(file), "--foo=4"))["foo"] == 4
    with ThreadPoolExecutor(max_workers=4) as pool:
        assert list(
            pool.map(
                lambda i: json.loads(invoke("gmail3", "do_stuff", "--foo", str(i)))[
                    "foo"
                ],
                range(8),
            )
        ) == list(range(8))
    assert (
        subprocess.run(
            ["gmail2", "fail", "{}"], capture_output=True, check=False
        ).returncode
        != 0
    )
    print(os.environ["SILICON_MCP_MANIFEST"])


if __name__ == "__main__":
    if "--probe" in sys.argv:
        probe()
    else:
        unittest.main()
