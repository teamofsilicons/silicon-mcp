"""End-to-end tests with isolated installations, real MCP transports and a local OAuth issuer."""

import base64
import hashlib
import json
import os
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse as url
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer
from pathlib import Path

import mcp_server
from test_path import CLI, ROOT

EXT = ".exe" if os.name == "nt" else ""
FIXTURE = {"command": sys.executable, "args": [str(ROOT / "tests/mcp_server.py")]}
REPORT = {"steps": [], "skills": {}}


def record(command, result):
    REPORT["steps"].append(
        {
            "command": command,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit": result.returncode,
        }
    )


class Provider(mcp_server.Handler):
    def reply(self, content):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(content).encode())

    def do_GET(self):
        base = self.server.base
        if self.path == "/.well-known/oauth-protected-resource/mcp":
            self.reply({"resource": base + "/mcp", "authorization_servers": [base]})
        elif self.path == "/.well-known/oauth-authorization-server":
            self.reply(
                {
                    "issuer": base,
                    "authorization_endpoint": base + "/consent",
                    "token_endpoint": base + "/token",
                    "registration_endpoint": base + "/register",
                    "revocation_endpoint": base + "/revoke",
                    "authorization_response_iss_parameter_supported": True,
                    "code_challenge_methods_supported": ["S256"],
                }
            )
        elif self.path.startswith("/consent?"):
            q = dict(url.parse_qsl(url.urlsplit(self.path).query))
            assert q["client_id"] == "public-app" and q["resource"] == base + "/mcp"
            assert q["code_challenge_method"] == "S256" and q["scope"] == "read"
            self.server.challenge = q["code_challenge"]
            params = {"state": q["state"], "iss": base, "code": "synthetic-code"}
            if self.server.invalid:
                params[self.server.invalid] = "mismatch"
            self.send_response(302)
            self.send_header(
                "Location", q["redirect_uri"] + "?" + url.urlencode(params)
            )
            self.end_headers()
        else:
            super().do_GET()

    def do_POST(self):
        svc = self.server
        if self.path == "/mcp":
            if self.headers.get("Authorization") != "Bearer " + svc.credential:
                self.send_error(401)
                return
            return super().do_POST()
        body = self.rfile.read(int(self.headers["Content-Length"]))
        if self.path == "/revoke":
            fields = dict(url.parse_qsl(body.decode()))
            assert fields == {
                "client_id": "public-app",
                "token": svc.refresh,
                "token_type_hint": "refresh_token",
            }
            svc.revoked = True
            return self.reply({})
        if self.path == "/register":
            req = json.loads(body)
            assert req["token_endpoint_auth_method"] == "none"
            assert req["redirect_uris"][0].startswith("http://127.0.0.1:")
            return self.reply({"client_id": "public-app"})
        assert self.path == "/token"
        q = dict(url.parse_qsl(body.decode()))
        assert q["resource"] == svc.base + "/mcp" and q["client_id"] == "public-app"
        if q["grant_type"] == "authorization_code":
            digest = hashlib.sha256(q["code_verifier"].encode()).digest()
            assert (
                base64.urlsafe_b64encode(digest).decode().rstrip("=") == svc.challenge
            )
            assert q["code"] == "synthetic-code"
        else:
            assert (
                q["grant_type"] == "refresh_token" and q["refresh_token"] == svc.refresh
            )
            svc.refreshes += 1
        svc.credential = secrets.token_hex(24)
        svc.refresh = secrets.token_hex(24)
        self.reply(
            {
                "token_type": "Bearer",
                "access_token": svc.credential,
                "refresh_token": svc.refresh,
                "expires_in": 17 if svc.refreshes < 2 else 3600,
            }
        )


class Installed(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.home = self.root / "Silicon MCP"
        self.bin = self.home / "bin"
        self.env = dict(
            os.environ,
            SILICON_MCP_HOME=str(self.home),
            SILICON_MCP_BIN=str(self.bin),
            PATH=str(self.bin) + os.pathsep + os.environ["PATH"],
            SILICON_MCP_VAULT_KEY=base64.b64encode(os.urandom(32)).decode(),
        )
        for key in (
            "SILICON_MCP_ENDPOINT",
            "SILICON_MCP_MANIFEST",
            "SILICON_MCP_COMMANDS",
        ):
            self.env.pop(key, None)
        if os.getenv("SILICON_TEST_NATIVE_KEYRING"):
            self.env.pop("SILICON_MCP_VAULT_KEY")
        self.config = self.root / "servers.json"
        self.addCleanup(self.clean)

    def clean(self):
        if (self.home / "registry.json").exists():
            for server in json.loads((self.home / "registry.json").read_text()):
                self.run_cli("uninstall", server)

    def run_cli(self, *args, check=True, program=CLI, data="", env=None, capture=False):
        result = subprocess.run(
            [program, *args],
            cwd=self.root,
            env=env or self.env,
            text=True,
            input=data,
            capture_output=True,
            timeout=40,
            check=False,
        )
        if check:
            self.assertEqual(result.returncode, 0, result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0, result.stdout)
        if capture:
            record(
                " ".join(["silicon-mcp" if program == CLI else program.stem, *args]),
                result,
            )
        return result

    def install(self, specs, *opts, **kwargs):
        self.config.write_text(json.dumps({"mcpServers": specs}))
        return self.run_cli("install", "servers.json", *opts, **kwargs)

    def alias(self, name):
        return self.bin / (name + EXT)

    @unittest.skipUnless(os.name == "nt", "Windows pipe inheritance")
    def test_background_worker_releases_parent_pipes(self):
        self.install({"pipeprobe": FIXTURE}, "--no-mount")
        with subprocess.Popen(
            [CLI, "mount", "pipeprobe"],
            env=self.env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        ) as child:
            # The worker should still be running when both readers reach EOF.
            try:
                out, err = child.communicate(timeout=20)
            finally:
                self.run_cli("unmount", "pipeprobe")
            self.assertEqual(child.returncode, 0, err)
            self.assertIn(b"pipeprobe", out)

    def test_hot_mount_and_skills(self):
        self.install(
            {"Gmail": FIXTURE, "notes-mcp": FIXTURE},
            "--reserve",
            "gmail",
            "--no-mount",
            capture=True,
        )
        self.config.unlink()
        self.assertEqual(
            json.loads(self.run_cli("list", "--json", capture=True).stdout), []
        )
        self.run_cli("mount", "Gmail", program=self.alias("silicon-mcp"), capture=True)
        folder = Path(
            self.run_cli("--path", program=self.alias("gmail1")).stdout.strip()
        )
        files = {
            str(f.relative_to(folder).as_posix()): f.read_bytes().decode()
            for f in sorted((folder / "skills").rglob("*"))
            if f.is_file()
        }
        self.assertEqual(files["skills/org/demo/SKILL.md"], mcp_server.DOC)
        REPORT["skills"] = files
        self.run_cli("mount", "notes-mcp", capture=True)
        self.run_cli("installed", "--json", capture=True)
        self.run_cli(
            "do_stuff", "--foo", "42", program=self.alias("gmail1"), capture=True
        )
        self.run_cli("unmount", "Gmail", capture=True)
        self.assertFalse(folder.exists())
        self.assertFalse(self.alias("gmail1").exists())
        self.assertEqual(len(json.loads(self.run_cli("list", "--json").stdout)), 1)
        self.run_cli(
            "do_stuff", "--foo", "7", program=self.alias("notes-mcp"), capture=True
        )
        self.run_cli("mount", "Gmail", capture=True)
        self.assertIn("gmail1", self.run_cli("installed", "--json").stdout)
        self.run_cli("uninstall", "Gmail", capture=True)
        self.run_cli("uninstall", "notes-mcp", capture=True)

    @unittest.skipIf(os.name == "nt", "POSIX shell")
    def test_open_shell(self):
        self.install({"hotprobe": FIXTURE}, "--no-mount")
        with subprocess.Popen(
            ["/bin/sh"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            env=self.env,
            text=True,
        ) as shell:

            def check():
                shell.stdin.write(
                    "hotprobe do_stuff --foo 8 2>/dev/null || echo absent\n"
                )
                shell.stdin.flush()
                return shell.stdout.readline().strip()

            self.assertEqual(check(), "absent")
            self.run_cli("mount", "hotprobe")
            self.assertEqual(json.loads(check()), {"foo": 8})
            self.run_cli("unmount", "hotprobe")
            self.assertEqual(check(), "absent")
            shell.stdin.close()

    def test_concurrent_resume_and_collision(self):
        self.install({"hotprobe": FIXTURE})
        run = next(self.home.glob("mount-*/run"))
        run.unlink()  # Worker exit, with persistent enabled state left in place.
        for _ in range(100):
            if not json.loads(self.run_cli("installed", "--json").stdout)[0]["mounted"]:
                break
            time.sleep(0.05)
        else:
            self.fail("worker did not exit")

        def invoke(i):
            r = self.run_cli(
                "do_stuff", "--foo", str(i), program=self.alias("hotprobe")
            )
            return json.loads(r.stdout)["foo"]

        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(list(pool.map(invoke, range(8))), list(range(8)))
        self.run_cli("unmount", "hotprobe")
        self.alias("hotprobe").write_text("keep")
        self.run_cli("mount", "hotprobe", check=False)
        self.run_cli("uninstall", "hotprobe")
        self.assertEqual(self.alias("hotprobe").read_text(), "keep")

    @unittest.skipIf(os.name == "nt", "POSIX shell startup")
    def test_opt_in_path(self):
        profile = self.root / ".zshrc"
        dot = dict(
            self.env, HOME=str(self.root), SHELL="/bin/zsh", PATH=str(self.root)
        )
        self.run_cli("setup", env=dot)
        self.assertFalse(profile.exists())
        for _ in range(2):
            self.run_cli("setup", "--add-to-path", env=dot)
        self.assertEqual(profile.read_text().count("# Silicon MCP"), 1)
        p = subprocess.run(
            ["/bin/sh", "-c", '. "$HOME/.zshrc" && command -v silicon-mcp'],
            env=dot,
            check=True,
            text=True,
            capture_output=True,
        )
        self.assertEqual(p.stdout.strip(), str(self.alias("silicon-mcp")))

    def test_install_failures(self):
        self.install({"broken": {"command": "no-such-mcp-command-1234"}}, check=False)
        self.assertFalse(self.alias("broken").exists())
        self.install({"broken": FIXTURE}, check=False)
        self.run_cli("mount", "unregistered", check=False)
        self.install(
            {"unsafe": {"url": "https://localhost/mcp?key=secret"}}, check=False
        )
        self.install({"unsafe": {"url": "http://example.invalid/mcp"}}, "--no-mount")
        self.run_cli("auth", "token", "unsafe", data="secret", check=False)

    def provider(self):
        svc = ThreadingHTTPServer(("127.0.0.1", 0), Provider)
        self.addCleanup(svc.server_close)
        self.addCleanup(svc.shutdown)
        svc.credential = secrets.token_hex(24)
        svc.refreshes = 0
        svc.invalid = None
        svc.base = "http://127.0.0.1:" + str(svc.server_port)
        threading.Thread(target=svc.serve_forever, daemon=True).start()
        self.install(
            {"private-mcp": {"url": svc.base + "/mcp"}}, "--no-mount", "--tools-only"
        )
        return svc

    def login(self, svc, *extra):
        with subprocess.Popen(
            [
                CLI,
                "auth",
                "login",
                "private-mcp",
                "--no-browser",
                "--scope",
                "read",
                *extra,
            ],
            env=self.env,
            text=True,
            stderr=subprocess.PIPE,
            stdout=subprocess.PIPE,
        ) as child:
            try:
                link = child.stdout.readline().strip()
                if not link:
                    self.fail(child.stderr.read())
                try:
                    with urllib.request.urlopen(link, timeout=10) as resp:
                        self.assertEqual(resp.status, 200)
                except urllib.error.HTTPError as exc:
                    self.assertTrue(svc.invalid)
                    self.assertEqual(exc.code, 400)
                    exc.close()
                out, err = child.communicate(timeout=10)
                self.assertEqual(child.returncode, int(bool(svc.invalid)), err)
                self.assertNotIn(svc.credential, out + err)
                record(
                    "silicon-mcp auth login private-mcp --no-browser --scope read"
                    + (" " + " ".join(extra) if extra else ""),
                    subprocess.CompletedProcess([], child.returncode, out, err),
                )
                return out + err
            finally:
                # Avoid waiting for the full browser login window on a failed redirect.
                if child.poll() is None:
                    child.kill()

    def test_oauth_pkce_and_rotation(self):
        svc = self.provider()
        self.assertIn("OAuth", self.login(svc))
        self.run_cli("auth", "status", "private-mcp", capture=True)
        self.run_cli("mount", "private-mcp", capture=True)
        for i in (1, 2):
            time.sleep(2.1)
            r = self.run_cli(
                "do_stuff",
                "--foo",
                str(i),
                program=self.alias("private-mcp"),
                capture=True,
            )
            self.assertEqual(json.loads(r.stdout)["foo"], i)
            self.assertEqual(svc.refreshes, i)
        for path in self.home.rglob("*"):
            if (
                path.is_file()
                and path.suffix != ".exe"
                and not os.access(path, os.X_OK)
            ):
                raw = path.read_bytes()
                self.assertNotIn(svc.credential.encode(), raw)
                self.assertNotIn(svc.refresh.encode(), raw)
        self.run_cli("auth", "logout", "private-mcp", capture=True)
        self.assertFalse(self.alias("private-mcp").exists())
        self.assertIn(
            "signed out",
            self.run_cli("auth", "status", "private-mcp", capture=True).stdout,
        )

    def test_reject_oauth_mixup(self):
        svc = self.provider()
        for field, error in [("state", "state mismatch"), ("iss", "issuer mismatch")]:
            svc.invalid = field
            self.assertIn(error, self.login(svc, "--client-id", "public-app"))
        self.assertFalse(list(self.home.glob("auth-*")))

    def test_oauth_revoke(self):
        svc = self.provider()
        svc.revoked = False
        self.login(svc, "--client-id", "public-app")
        self.run_cli("auth", "revoke", "private-mcp", capture=True)
        self.assertTrue(svc.revoked)
        self.assertFalse(list(self.home.glob("auth-*")))

    def test_stdio_credential_isolation(self):
        value = secrets.token_hex(25)
        fingerprint = hashlib.sha256(value.encode()).hexdigest()

        def spec(expected):
            script = (
                "import os, sys, hashlib, runpy\n"
                "assert 'SILICON_MCP_VAULT_KEY' not in os.environ\n"
                "digest = hashlib.sha256(os.getenv('EXAMPLE_KEY','').encode()).hexdigest()\n"
                "assert digest == " + repr(expected) + "\n"
                "runpy.run_path(sys.argv[1],run_name='__main__')"
            )
            return {
                "command": sys.executable,
                "args": ["-c", script, str(ROOT / "tests/mcp_server.py")],
            }

        self.install(
            {
                "keyed": spec(fingerprint),
                "unkeyed": spec(hashlib.sha256(b"").hexdigest()),
            },
            "--no-mount",
        )
        self.run_cli("auth", "env", "keyed", "PATH", data=value, check=False)
        result = self.run_cli("auth", "env", "keyed", "EXAMPLE_KEY", data=value)
        self.assertNotIn(value, result.stdout + result.stderr)
        self.assertNotIn(value, (self.home / "registry.json").read_text())
        self.run_cli("mount", "keyed")
        self.run_cli("mount", "unkeyed")
        self.run_cli("auth", "logout", "keyed")
        self.run_cli("mount", "keyed", check=False)

    def test_bearer_storage_and_rotation(self):
        svc = self.provider()
        self.run_cli("mount", "private-mcp", check=False)
        self.run_cli("auth", "token", "private-mcp", data=svc.credential)
        bad = dict(
            self.env, SILICON_MCP_VAULT_KEY=base64.b64encode(os.urandom(32)).decode()
        )
        if "SILICON_MCP_VAULT_KEY" in self.env:
            self.run_cli("auth", "status", "private-mcp", env=bad, check=False)
        self.run_cli("mount", "private-mcp")
        svc.credential = secrets.token_hex(24)
        self.run_cli("auth", "token", "private-mcp", data=svc.credential)
        self.run_cli("do_stuff", "--foo", "11", program=self.alias("private-mcp"))
        self.run_cli("uninstall", "private-mcp")
        self.assertFalse(list(self.home.glob("auth-*")))


if __name__ == "__main__":
    result = unittest.main(exit=False).result
    if result.wasSuccessful() and os.getenv("SILICON_TEST_REPORT"):
        Path(os.environ["SILICON_TEST_REPORT"]).write_text(
            json.dumps(REPORT, indent=2) + "\n"
        )
    sys.exit(not result.wasSuccessful())
