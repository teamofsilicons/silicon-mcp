"""Run Silicon Apps discovery on the actual native distribution executable."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import mcp_server
from test_path import CLI

PREFIX = []
if "--intel" in sys.argv:
    sys.argv.remove("--intel")
    PREFIX = ["arch", "-x86_64"]


class AppDiscovery(unittest.TestCase):
    def test_silicon_apps(self):
        with tempfile.TemporaryDirectory() as d:
            state = Path(d) / "profile"
            env = dict(os.environ, SILICON_MCP_HOME=str(state))

            def run(*args):
                return subprocess.run(
                    [*PREFIX, CLI, *args], env=env, check=True, cwd=d, timeout=10,
                    stdin=subprocess.DEVNULL, capture_output=True, text=True,
                ).stdout

            self.assertIn("silicon-mcp mount", run("--help"))
            account = json.loads(run("accounts", "--json"))
            self.assertEqual(account["app_id"], "silicon-mcp")
            self.assertIs(account["requires_login"], False)
            status = json.loads(run("login", "status", "--json"))
            self.assertIs(status["authenticated"], False)
            self.assertIsNone(status["account"])
            self.assertRegex(run("--version"), r"^silicon-mcp \d+\.\d+\.\d+\s*$")
            self.assertFalse(state.exists())

    def test_http_fixture_starts_without_dns(self):
        with patch("socket.getfqdn", side_effect=AssertionError("unexpected DNS lookup")):
            with mcp_server.LoopbackHTTPServer(("127.0.0.1", 0), mcp_server.Handler) as server:
                self.assertGreater(server.server_port, 0)


if __name__ == "__main__":
    unittest.main()
