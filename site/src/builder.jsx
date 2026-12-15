import { useLayoutEffect } from "react";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Box,
  Cloud,
  GitBranch,
  HelpCircle,
  Plus,
  SquareTerminal,
  Trash2,
} from "lucide-react";
import { useSetup } from "./setup-state";
import {
  buildConfig,
  needsLogin,
  notionURL,
  docsURL,
  publicServices,
} from "./config";
import {
  Archive,
  Choices,
  JsonPreview,
  executable,
  Platform,
  Snippet,
} from "./landing-shared";
import s from "./landing.module.css";
import b from "./builder.module.css";

function ServerTabs() {
  const { servers, active, dispatch } = useSetup();
  function move(event, index) {
    const end = servers.length - 1;
    const next = {
      ArrowRight: index === end ? 0 : index + 1,
      ArrowLeft: index === 0 ? end : index - 1,
      Home: 0,
      End: end,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const id = servers[next].id;
    dispatch({ type: "select", id });
    document.getElementById("tab-" + id).focus();
  }
  return (
    <div className={b.tabs}>
      <div role="tablist" aria-label="Servers" className={b.tabList}>
        {servers.map((item, index) => {
          const Icon =
            item.type === "local"
              ? item.args.includes("mcp-server-git")
                ? GitBranch
                : SquareTerminal
              : item.url === docsURL
                ? BookOpen
                : item.url === notionURL
                  ? Box
                  : Cloud;
          return (
            <button
              key={item.id}
              id={"tab-" + item.id}
              role="tab"
              type="button"
              aria-selected={active === item.id}
              aria-controls="server-editor"
              tabIndex={active === item.id ? 0 : -1}
              onKeyDown={(event) => move(event, index)}
              onClick={() => dispatch({ type: "select", id: item.id })}
            >
              <Icon aria-hidden="true" size={17} />
              <span>{item.name || "Server " + item.id}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className={b.add}
        onClick={() => dispatch({ type: "add" })}
      >
        <Plus size={16} aria-hidden="true" /> Add server
      </button>
    </div>
  );
}
function ServerFields({ server, update }) {
  const bind = (key) => ({
    value: server[key],
    onChange: (event) => {
      const value = event.target.value;
      update(
        key === "url" && value.trim() === notionURL
          ? { url: value, auth: "oauth" }
          : { [key]: value },
      );
    },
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
            <textarea rows={3} {...bind("args")} placeholder={"--port\n8080"} />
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

function ContextHelp({ server }) {
  if (server.type === "local") {
    if (
      server.program === "uvx" &&
      server.args.split("\n").includes("mcp-server-git")
    )
      return (
        <p>
          This example uses Git and <code>uvx</code>. For{" "}
          <code>--repository</code>, enter the full path to a repository you
          trust, or use <code>.</code> to run from that repository.{" "}
          <a href="#home/local">Local setup</a>
        </p>
      );
    return (
      <p>
        Use an executable on your PATH or its full path. Enter each argument on
        a separate line, without shell quotes.{" "}
        <a href="#home/local">Local setup</a>
      </p>
    );
  }
  if (server.url === notionURL)
    return (
      <p>
        Notion uses OAuth.{" "}
        {server.auth === "oauth"
          ? "Choose your workspace in the browser when you run the login command."
          : "Select OAuth in the browser to sign in."}{" "}
        <a href="#home/notion">Notion walkthrough</a>
      </p>
    );
  if (server.auth === "env")
    return (
      <p>
        Set this variable in the shell that will launch Silicon MCP. Only its
        name goes into the file.
      </p>
    );
  if (server.auth === "oauth")
    return (
      <p>
        The CLI opens your browser for consent when you run the login command.
        Check that the provider supports MCP OAuth.
      </p>
    );
  const service = publicServices.get(server.url);
  if (service)
    return (
      <p>
        {service} uses a public endpoint. Replace the URL and authentication
        method to connect a different service.{" "}
        <a href="#home/remote">Remote setup</a>
      </p>
    );
  return (
    <p>
      Use the full Streamable HTTP endpoint from your provider. Public servers
      work without a login. <a href="#home/remote">Remote setup</a>
    </p>
  );
}

function SessionSettings({ oauth, all, issue }) {
  const {
    session: { persist, toolsOnly, reserve },
    dispatch,
  } = useSetup();
  const change = (patch) => dispatch({ type: "session", patch });
  return (
    <div className={s.options}>
      <h3>{all ? "Settings for all servers" : "Session settings"}</h3>
      {oauth ? (
        <p>
          OAuth needs an installed server. Sign in before mounting{" "}
          {all ? "this group" : "it"}.
        </p>
      ) : (
        <Choices
          label="Session type"
          options={[
            [true, "Installed"],
            [false, "Temporary"],
          ]}
          value={persist}
          onChange={(persist) => change({ persist })}
        />
      )}
      <label className={s.toggle}>
        <input
          type="checkbox"
          checked={toolsOnly}
          onChange={(event) => change({ toolsOnly: event.target.checked })}
        />
        Skip resource and skill snapshots
      </label>
      <label>
        Reserved commands <span>Optional</span>
        <input
          value={reserve}
          onChange={(event) => change({ reserve: event.target.value })}
          placeholder="gmail, git"
        />
      </label>
      {issue && <span className={s.inlineError}>{issue}</span>}
    </div>
  );
}

function ConfigPreview({ result, installed, os, server, targets, oauth }) {
  const { dispatch } = useSetup();
  if (result.error) {
    const invalid = targets[result.index];
    return (
      <div role="status" className={s.error}>
        <h3>
          {invalid ? invalid.name || "Server " + invalid.id : "Reserved names"}
        </h3>
        <p>{result.error}</p>
        {invalid && invalid.id !== server.id && (
          <button
            type="button"
            className={s.link}
            onClick={() => {
              dispatch({ type: "select", id: invalid.id });
              document.getElementById("server-name").focus();
            }}
          >
            Edit this server <ArrowRight size={15} />
          </button>
        )}
      </div>
    );
  }
  const { json, commands } = result;
  const local = targets.some((t) => t.type === "local");
  const single = targets.length === 1;
  return (
    <>
      <JsonPreview json={json} count={targets.length} />
      <div className={s.run}>
        <h3>
          {installed
            ? single
              ? "Install " + server.name
              : "Install all servers"
            : "Start a temporary shell"}
        </h3>
        {installed && (
          <>
            <p>
              For first-time setup, <Archive os={os} /> and unzip it. Run this
              in the extracted folder to add Silicon MCP to your PATH, then open
              a new terminal.
            </p>
            <Snippet
              text={executable(os) + " setup --add-to-path"}
              label="setup command"
            />
          </>
        )}
        <p>
          {installed ? (
            <>
              In your terminal, go to the folder where you saved{" "}
              <code>servers.json</code>.
            </>
          ) : (
            <>
              Save <code>servers.json</code> beside the downloaded executable
              and open a terminal there.
            </>
          )}{" "}
          {local && "Relative paths start in that folder. "}
          {oauth
            ? "The login step opens your browser for approval."
            : installed
              ? "Only install names you haven’t already registered."
              : "The command opens a new shell until you type exit."}
        </p>
        <Snippet
          text={commands.join("\n")}
          label={installed ? "install commands" : "mount command"}
        />
        <p>
          Run <code>silicon-mcp list --json</code> in the{" "}
          {installed ? "same terminal" : "new shell"} to check the assigned
          names.{" "}
          {single && (
            <>
              Use the printed command with <code>--help</code> to see all its
              tools.
            </>
          )}
        </p>
      </div>
    </>
  );
}

export function ConfigBuilder({ preset }) {
  const { os, setOS, servers, active, all, session, dispatch } = useSetup();
  useLayoutEffect(() => {
    if (preset) dispatch({ type: "example", preset });
  }, [dispatch, preset]);
  const server = servers.find((item) => item.id === active);
  const targets = all ? servers : [server];
  const oauth = targets.some(needsLogin);
  const installed = oauth || session.persist;
  const result = buildConfig(targets, {
    installed,
    toolsOnly: session.toolsOnly,
    reserve: session.reserve,
    executable: executable(os),
    earlier: all ? [] : servers.filter((item) => item.id < server.id),
  });
  const issue = targets[result.index]?.id === active && result.error;
  return (
    <section id="builder" tabIndex={-1} className={s.section}>
      <div className={s.wrap}>
        <div className={s.builderHeading}>
          <div>
            <h2>Configuration builder</h2>
            <p>
              Choose a server to edit its settings and see the commands to run.
              Download one configuration or combine them all in a single file.
            </p>
          </div>
          <Platform os={os} onChange={setOS} />
        </div>
        <details className={b.instructions}>
          <summary>
            <HelpCircle size={16} aria-hidden="true" />
            How to use the builder
          </summary>
          <ol>
            <li>
              <strong>Choose a starting point.</strong> Use{" "}
              <a href="#home/notion">Notion</a> for browser sign-in,{" "}
              <a href="#home/remote">Docs</a> for a public URL, or{" "}
              <a href="#home/local">Git</a> for a local program. Select{" "}
              <strong>Add server</strong> for another working example. Replace
              its name and connection details with your own.
            </li>
            <li>
              <strong>Choose what to save.</strong> Each tab previews just that
              server. Select All servers to combine them in one file. When
              adding to an existing installation, export only the new server.
            </li>
            <li>
              <strong>Run the matching commands.</strong> Copying the JSON alone
              won’t sign you in. The website never connects to your servers.
              Edits stay in this tab until you reload.
            </li>
          </ol>
        </details>
        <ServerTabs />
        <div
          id="server-editor"
          role="tabpanel"
          aria-labelledby={"tab-" + server.id}
          className={s.builder}
        >
          <form
            className={s.fields}
            spellCheck="false"
            autoComplete="off"
            onSubmit={(e) => e.preventDefault()}
          >
            <div className={b.row}>
              <h3>Connection</h3>
              {servers.length > 1 && (
                <button
                  type="button"
                  className={b.remove}
                  aria-label="Remove selected server"
                  title="Remove selected server"
                  onClick={() => dispatch({ type: "remove" })}
                >
                  <Trash2 size={15} aria-hidden="true" /> Remove
                </button>
              )}
            </div>
            <ServerFields
              server={server}
              update={(patch) => dispatch({ type: "update", patch })}
            />
            {issue && <span className={s.inlineError}>{issue}</span>}
            <div className={b.context}>
              <ContextHelp server={server} />
            </div>
            <button
              type="button"
              className={b.jump}
              onClick={() => {
                const output = document.getElementById("server-output");
                output.focus({ preventScroll: true });
                output.scrollIntoView({ block: "start" });
              }}
            >
              View export and commands{" "}
              <ArrowDown size={15} aria-hidden="true" />
            </button>
            <small>
              Only use trusted servers. Files store settings in plain text. Keep
              passwords and tokens out of these fields.
            </small>
            <SessionSettings
              oauth={oauth}
              all={all}
              issue={result.index === undefined && result.error}
            />
          </form>
          <div id="server-output" tabIndex={-1} className={s.output}>
            <div className={b.row + " " + b.exportHeading}>
              <h3>Export</h3>
              {servers.length > 1 && (
                <Choices
                  label="Export scope"
                  value={all}
                  options={[
                    [false, "This server"],
                    [true, "All servers (" + servers.length + ")"],
                  ]}
                  onChange={(all) => dispatch({ type: "scope", all })}
                />
              )}
            </div>
            <ConfigPreview
              key={all ? "all" : server.id}
              result={result}
              installed={installed}
              os={os}
              server={server}
              targets={targets}
              oauth={oauth}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
