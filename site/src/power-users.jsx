import { ArrowRight } from "lucide-react";
import { Disclosure, repo, Snippet } from "./landing-shared";
import { ConfigBuilder } from "./builder";
import s from "./landing.module.css";

function Guide() {
  return (
    <section id="guide" tabIndex={-1} className={s.section + " " + s.tinted}>
      <div className={s.wrap + " " + s.split}>
        <div className={s.aside}>
          <h2>Operator guide</h2>
          <p>
            Use the original server name to manage a connection and its assigned
            command to run tools. The installation and authentication examples
            use a server named <code>work</code>.
          </p>
          <a href={repo + "#credentials"} className={s.link}>
            Read the CLI documentation <ArrowRight size={16} />
          </a>
        </div>
        <div>
          <Disclosure title="Add a server without changing the others">
            <p>
              Check your saved servers first. Each entry has a registered name
              and a command. A server called <code>work</code> might run as{" "}
              <code>work1</code> if you already have a program named{" "}
              <code>work</code>.
            </p>
            <Snippet
              text="silicon-mcp installed --json"
              label="installed servers"
            />
            <p>
              In the <a href="#power-users/builder">builder</a>, choose a new
              name and select <strong>This server</strong>. Download the file
              and run the install commands beside it. The CLI keeps your other
              servers and their credentials.
            </p>
            <p>
              Already installed it? If it’s offline, mount it again by its
              registered name. Check the command with <code>list</code> before
              calling a tool.
            </p>
            <Snippet
              text={"silicon-mcp mount work\nsilicon-mcp list --json"}
              label="restore server"
            />
          </Disclosure>
          <Disclosure title="Use Git and OpenAI Docs in one shell">
            <p>
              With <code>silicon-mcp</code>, Git and <code>mcp-server-git</code>{" "}
              on your PATH, save this file as <code>servers.json</code> in a Git
              repository you trust. The Git server runs locally in that
              repository. The Docs server connects over HTTPS.
            </p>
            <Snippet
              label="two-server configuration"
              text={JSON.stringify(
                {
                  mcpServers: {
                    docs: { url: "https://developers.openai.com/mcp" },
                    git: {
                      command: "mcp-server-git",
                      args: ["--repository", "."],
                    },
                  },
                },
                null,
                2,
              )}
            />
            <Snippet text="silicon-mcp mount servers.json --tools-only" />
            <p>
              In the new shell, use the names printed at startup. In this
              example, <code>git</code> already points to Git, so the server
              gets <code>git1</code>. Each help command lists a different set of
              tools.
            </p>
            <Snippet
              text={"docs --help\ngit1 --help\ngit1 git_status --repo_path ."}
            />
            <p>
              Type <code>exit</code> to close the session.
            </p>
          </Disclosure>
          <Disclosure title="Mount and unmount servers on demand">
            <p>
              Check the saved registry with <code>installed</code>. Use{" "}
              <code>list</code> to find active commands. Both read the servers
              you explicitly installed. Silicon MCP doesn’t import other apps’
              settings.
            </p>
            <Snippet
              text={"silicon-mcp installed --json\nsilicon-mcp list --json"}
            />
            <p>
              Unmounting stops the worker, removes its command and can interrupt
              calls in progress. Mount it again to restore the command without
              restarting your terminal.
            </p>
            <Snippet
              text={"silicon-mcp unmount work\nsilicon-mcp mount work"}
            />
            <p>
              Enabled workers restart on demand after a reboot. To remove the
              definition and local credentials permanently, use{" "}
              <code>silicon-mcp uninstall work</code>.
            </p>
          </Disclosure>
          <Disclosure title="Sign in with OAuth">
            <p>
              For a protected HTTP server in <code>servers.json</code>, save the
              definition first. The browser opens for consent and returns to a
              loopback callback. Silicon MCP uses PKCE and refreshes expiring
              tokens on demand.
            </p>
            <Snippet
              text={
                "silicon-mcp install servers.json --no-mount\nsilicon-mcp auth login work\nsilicon-mcp auth status work\nsilicon-mcp mount work"
              }
            />
            <p>
              When dynamic registration is unavailable, register a public client
              with <code>http://127.0.0.1:8765/callback</code>. Add{" "}
              <code>--client-id ID --port 8765</code> to the login command. Use{" "}
              <code>--no-browser</code> to open the link manually on the same
              machine.
            </p>
            <p>
              <code>auth logout work</code> clears local access and unmounts the
              server. <code>auth revoke work</code> also requests revocation
              from providers that support it.
            </p>
          </Disclosure>
          <Disclosure title="Store tokens and environment secrets">
            <p>
              Pipe a token from your secret manager into{" "}
              <code>silicon-mcp auth token work</code>. For a local process,
              pipe the value into <code>silicon-mcp auth env work API_KEY</code>
              . Each command reads standard input.
            </p>
            <p>
              Secrets are encrypted using a key stored in macOS Keychain,
              Windows Credential Manager or Linux Secret Service. Linux needs an
              unlocked keyring and <code>libsecret-tools</code>.
            </p>
            <p>
              On a headless host, inject a stable, random 32-byte key encoded in
              standard Base64 as <code>SILICON_MCP_VAULT_KEY</code> before
              storing any credentials. Losing the key requires a new sign-in.
            </p>
          </Disclosure>
          <Disclosure title="Give an agent the right command names">
            <p>
              Start a child process inside a temporary session by placing its
              executable after <code>--</code>. Replace <code>your-agent</code>{" "}
              with the program you use.
            </p>
            <Snippet text="silicon-mcp mount servers.json --tools-only -- your-agent" />
            <p>
              Keep PATH and the <code>SILICON_MCP_*</code> variables in the
              child environment. <code>SILICON_MCP_COMMANDS</code> maps server
              names to aliases. <code>SILICON_MCP_MANIFEST</code> points to the
              initial tool list. After hot mounts, refresh with{" "}
              <code>silicon-mcp list --json</code>.
            </p>
            <p>
              When a name is taken, Silicon MCP tries numbered suffixes. Add{" "}
              <code>--reserve work</code> before <code>--</code> to protect a
              shell alias the launcher can’t see.
            </p>
          </Disclosure>
          <Disclosure title="Isolate profiles and working directories">
            <p>
              Set <code>SILICON_MCP_HOME</code> to an absolute private directory
              to separate installations. Its <code>bin</code> directory holds
              the commands unless you set <code>SILICON_MCP_BIN</code>. Use the
              same paths in every shell that needs this profile.
            </p>
            <p>
              Relative server paths resolve from the directory where you
              installed the configuration. Other processes running as your user
              can invoke the installed commands.
            </p>
          </Disclosure>
          <Disclosure title="Diagnose a failed connection">
            <p>
              <strong>Command not found.</strong> Open a fresh terminal after
              setup. Run <code>silicon-mcp installed --json</code> to check the
              saved name and <code>silicon-mcp list</code> for the active
              command. If a connection failed during installation, the
              definition may already be saved.
            </p>
            <p>
              <strong>Login expired or HTTP 401.</strong> For OAuth, check the
              account’s access to the service and sign in again. For a bearer
              token, check that the variable is available in the shell where you
              mount the server.
            </p>
            <Snippet
              text={
                "silicon-mcp auth status work\nsilicon-mcp auth login work\nsilicon-mcp mount work"
              }
              label="reconnect with OAuth"
            />
            <p>
              <strong>Local server exits.</strong> Check that its executable is
              on PATH, that the folder exists and that each argument has its own
              line in the builder. For a relative path, check the folder you
              were in when you installed the server.
            </p>
          </Disclosure>
          <Disclosure title="Choose snapshots or Linux FUSE">
            <p>
              Portable mounts on macOS, Windows and Linux take up to 64 MiB of
              resource and skill snapshots at startup. Remount to refresh them.
              The <code>--tools-only</code> option skips these reads.
            </p>
            <p>
              For live filesystem reads on Linux, build the{" "}
              <code>mcpfs-fusefs</code> driver from source and place it on PATH.
              This needs FUSE 3 and access to <code>/dev/fuse</code>. Use a
              temporary mount without <code>--tools-only</code>.
            </p>
            <Snippet text="silicon-mcp mount servers.json --fuse" />
            <p>
              To reuse a trusted existing mount, run{" "}
              <code>silicon-mcp attach /mnt/mcp</code>. Ending the session
              leaves that filesystem mounted.
            </p>
          </Disclosure>
        </div>
      </div>
    </section>
  );
}

export function PowerUsers({ preset }) {
  return (
    <>
      <ConfigBuilder preset={preset} />
      <Guide />
    </>
  );
}
