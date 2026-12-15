import { useSetup } from "./setup-state";
import { ArrowRight, Download, FileJson, Plus, Trash2 } from "lucide-react";
import { buildConfig, newServer } from "./config";
import {
  Choices,
  CopyButton,
  Disclosure,
  executable,
  Platform,
  repo,
  Snippet,
} from "./landing-shared";
import s from "./landing.module.css";

function ServerFields({ server, update }) {
  const bind = (key) => ({
    value: server[key],
    onChange: (event) => update({ [key]: event.target.value }),
  });
  return (
    <>
      <Choices
        label="Connection"
        options={[
          ["local", "Local · stdio"],
          ["remote", "Remote · HTTPS"],
        ]}
        value={server.type}
        onChange={(type) => update({ type })}
      />
      <label>
        Server name
        <input id="server-name" {...bind("name")} placeholder="docs" />
      </label>
      {server.type === "local" ? (
        <>
          <label>
            Executable
            <input {...bind("program")} placeholder="Path to your server" />
          </label>
          <label>
            Arguments <span>Optional, one per line</span>
            <textarea rows={2} {...bind("args")} placeholder={"--port\n8080"} />
          </label>
        </>
      ) : (
        <>
          <label>
            Endpoint URL
            <input
              type="url"
              {...bind("url")}
              placeholder="https://example.com/mcp"
            />
          </label>
          <label>
            Authentication
            <select {...bind("auth")}>
              <option value="public">Public endpoint</option>
              <option value="oauth">OAuth in the browser</option>
              <option value="env">Bearer token via environment</option>
            </select>
          </label>
          {server.auth === "env" && (
            <label>
              Variable name <span>Keep the value in your shell</span>
              <input {...bind("env")} placeholder="WORK_TOKEN" />
            </label>
          )}
        </>
      )}
    </>
  );
}

function ConfigPreview({ result, installed, os, active, openServer }) {
  if (result.error)
    return (
      <div role="status" className={s.error}>
        <h3>
          {result.index === undefined
            ? "Reserved names"
            : "Server " + (result.index + 1)}
        </h3>
        <p>{result.error}</p>
        {result.index !== undefined && result.index !== active && (
          <button
            type="button"
            className={s.link}
            onClick={() => {
              openServer(result.index);
              document.getElementById("server-name").focus();
            }}
          >
            Edit this server <ArrowRight size={15} />
          </button>
        )}
      </div>
    );
  const { json, commands } = result;
  return (
    <>
      <div className={s.preview}>
        <div className={s.chrome}>
          <span>
            <FileJson size={16} /> servers.json
          </span>
          <CopyButton label="configuration" text={json} />
        </div>
        <pre aria-label="Generated configuration">
          {json.split(/("(?:\\.|[^"\\])*")/g).map((part, i, parts) => (
            <span
              key={i}
              className={
                i % 2
                  ? parts[i + 1].startsWith(":")
                    ? s.flag
                    : s.arg
                  : undefined
              }
            >
              {part}
            </span>
          ))}
        </pre>
        <a
          className={s.save}
          download="servers.json"
          href={
            "data:application/json;charset=utf-8," +
            encodeURIComponent(json + "\n")
          }
        >
          <Download size={16} /> Download servers.json
        </a>
      </div>
      <div className={s.run}>
        <h3>
          {installed ? "Install your configuration" : "Start a temporary shell"}
        </h3>
        <p>
          Save the file in the extracted Silicon MCP folder. Run each command
          from that folder.
        </p>
        {installed && (
          <>
            <p>
              For first-time setup, this adds the manager to your user PATH.
              Open a new terminal afterward.
            </p>
            <Snippet
              text={executable(os) + " setup --add-to-path"}
              label="setup command"
            />
          </>
        )}
        <Snippet
          text={commands}
          label={installed ? "install commands" : "mount command"}
        />
        <p>
          Run <code>silicon-mcp list --json</code> in the{" "}
          {installed ? "same terminal" : "new shell"} to check the assigned
          names.{" "}
          {installed
            ? "Keep the executables and working folder in place."
            : "Type exit to close the session."}
        </p>
      </div>
    </>
  );
}

function ConfigBuilder() {
  const {
    os,
    setOS,
    servers,
    setServers,
    active,
    setActive,
    persist,
    setPersist,
    toolsOnly,
    setToolsOnly,
    reserve,
    setReserve,
  } = useSetup();
  const oauth = servers.some(
    (item) => item.type === "remote" && item.auth === "oauth",
  );
  const installed = oauth || persist;
  const result = buildConfig(servers, {
    installed,
    toolsOnly,
    reserve,
    executable: executable(os),
  });

  function update(patch) {
    setServers(
      servers.map((item, i) => (i === active ? { ...item, ...patch } : item)),
    );
  }
  function add() {
    let number = servers.length + 1;
    while (servers.some((item) => item.name === "server" + number)) number++;
    setServers([...servers, newServer(number)]);
    setActive(servers.length);
  }
  function remove() {
    setServers(servers.filter((_, i) => i !== active));
    setActive(Math.max(0, active - 1));
  }

  return (
    <section id="builder" tabIndex={-1} className={s.section}>
      <div className={s.wrap}>
        <div className={s.builderHeading}>
          <div>
            <h2>Configuration builder</h2>
            <p>
              Start with OpenAI Docs or replace it with your own server. Your
              draft stays in this tab until you reload.
            </p>
          </div>
          <Platform os={os} onChange={setOS} />
        </div>
        <div className={s.builder}>
          <form
            className={s.fields}
            spellCheck="false"
            autoComplete="off"
            onSubmit={(e) => e.preventDefault()}
          >
            <div className={s.serverTabs}>
              <h3>Servers</h3>
              <button type="button" className={s.link} onClick={add}>
                <Plus size={16} /> Add server
              </button>
            </div>
            {servers.length > 1 && (
              <div className={s.serverList}>
                {servers.map((item, index) => (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={index === active}
                    onClick={() => setActive(index)}
                  >
                    {item.name || "Server " + (index + 1)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={remove}
                  aria-label="Remove selected server"
                  title="Remove selected server"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
            <ServerFields server={servers[active]} update={update} />
            {result.error && result.index === active && (
              <span className={s.inlineError}>{result.error}</span>
            )}
            <small>
              Only add trusted servers. Commands and arguments are stored as
              plain text. Keep passwords and tokens out of these fields.
            </small>
            <div className={s.options}>
              <h3>Session settings</h3>
              {oauth ? (
                <p>
                  Managed OAuth requires an installation. You’ll sign in before
                  mounting the servers.
                </p>
              ) : (
                <Choices
                  label="Session type"
                  options={[
                    [true, "Installed"],
                    [false, "Temporary"],
                  ]}
                  value={installed}
                  onChange={setPersist}
                />
              )}
              <label className={s.toggle}>
                <input
                  type="checkbox"
                  checked={toolsOnly}
                  onChange={(e) => setToolsOnly(e.target.checked)}
                />
                Skip resource and skill snapshots
              </label>
              <label>
                Reserved commands <span>Optional</span>
                <input
                  value={reserve}
                  onChange={(e) => setReserve(e.target.value)}
                  placeholder="gmail, git"
                />
              </label>
              {result.error && result.index === undefined && (
                <span className={s.inlineError}>{result.error}</span>
              )}
            </div>
          </form>
          <div className={s.output}>
            <ConfigPreview
              result={result}
              os={os}
              installed={installed}
              active={active}
              openServer={setActive}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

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

export function PowerUsers() {
  return (
    <>
      <ConfigBuilder />
      <Guide />
    </>
  );
}
