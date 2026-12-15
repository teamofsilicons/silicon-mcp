import { ArrowRight, Box, Cloud, SquareTerminal } from "lucide-react";
import { buildConfig, newServer } from "./config";
import {
  Archive,
  executable,
  JsonPreview,
  Snippet,
  systems,
} from "./landing-shared";
import { useSetup } from "./setup-state";
import s from "./landing.module.css";
import g from "./connection-guide.module.css";

const guides = [
  { id: "notion", preset: "notion", icon: Box, title: "Notion", type: "OAuth" },
  { id: "remote", preset: "docs", icon: Cloud, title: "Remote", type: "HTTPS" },
  {
    id: "local",
    preset: "git",
    icon: SquareTerminal,
    title: "Local",
    type: "stdio",
  },
];

function Requirements({ kind }) {
  switch (kind) {
    case "notion":
      return (
        <p>
          <strong>Notion is a remote server.</strong> All you need is a name and
          its MCP URL. You choose the workspace when you sign in through your
          browser. The file needs no password, token or workspace ID.
        </p>
      );
    case "local":
      return (
        <p>
          Choose <strong>Local</strong> when the provider gives you a command to
          run. Silicon MCP starts that program on your computer and talks to it
          through standard input and output (stdio). This example runs the Git
          MCP server in a repository you choose.
        </p>
      );
    default:
      return (
        <p>
          Choose <strong>Remote</strong> when a service gives you a Streamable
          HTTP URL. You’ll need the full MCP endpoint and its sign-in method.
          The public OpenAI Docs server below works without an account.
        </p>
      );
  }
}

function Configure({ kind }) {
  if (kind === "notion")
    return (
      <>
        <h3>Save the Notion configuration</h3>
        <p>
          Download <code>servers.json</code> here and open a terminal in its
          folder. In the builder, the same settings are{" "}
          <strong>Remote · HTTPS</strong>, name <code>notion</code> and{" "}
          <strong>OAuth in the browser</strong>.
        </p>
        <p>
          The{" "}
          <a href="https://developers.notion.com/guides/mcp/get-started-with-mcp">
            official Notion endpoint
          </a>{" "}
          is already in the file. If you use another name, use it in the
          commands below too.
        </p>
      </>
    );
  if (kind === "local")
    return (
      <>
        <h3>Choose the program and its arguments</h3>
        <p>
          Install Git and{" "}
          <a href="https://docs.astral.sh/uv/getting-started/installation/">
            uv
          </a>
          , which includes <code>uvx</code>. It can download and run the{" "}
          <a href="https://github.com/modelcontextprotocol/servers/tree/main/src/git">
            Git MCP server
          </a>
          . Review the package before running it.
        </p>
        <p>
          In the builder, enter <code>uvx</code> as the executable. Put{" "}
          <code>mcp-server-git</code>, <code>--repository</code> and{" "}
          <code>.</code> on separate argument lines. The dot means the folder
          where you run the install command.
        </p>
      </>
    );
  return (
    <>
      <h3>Get the endpoint and choose how to sign in</h3>
      <p>
        Find the MCP URL in your provider’s documentation. Paste it into{" "}
        <strong>Endpoint URL</strong> and give the server a short name, like{" "}
        <code>docs</code>. A regular link to a website or document won’t work.
      </p>
      <p>
        Use <strong>Public endpoint</strong> for this example. For a protected
        service, choose <a href="#home/notion">OAuth</a> or enter a bearer
        token’s variable name, such as <code>WORK_TOKEN</code>. Set the value in
        your shell and keep it out of the file.
      </p>
    </>
  );
}

function Connect({ kind, commands }) {
  const [install, login, mount] = commands;
  if (kind === "notion")
    return (
      <>
        <li>
          <h3>Sign in to your Notion workspace</h3>
          <p>
            Save the server first, then start sign-in. Run each line separately.
          </p>
          <Snippet
            text={install + "\n" + login}
            label="Notion login commands"
          />
          <p>
            In the browser, choose your workspace, review the requested
            permissions and approve access. Wait for the terminal to confirm
            sign-in.
          </p>
        </li>
        <li>
          <h3>Mount Notion and see its tools</h3>
          <Snippet
            text={mount + "\nsilicon-mcp list"}
            label="Notion mount commands"
          />
          <p>
            Run <code>notion --help</code> to list the tools. If the command is
            already taken, use the name printed by <code>list</code>, such as{" "}
            <code>notion1</code>. Manage the server using its original name,{" "}
            <code>notion</code>.
          </p>
        </li>
      </>
    );
  const local = kind === "local";
  return (
    <>
      <li>
        <h3>Install {local ? "the local server" : "OpenAI Docs"}</h3>
        <p>
          {local ? (
            <>
              Download <code>servers.json</code> into a Git repository you
              trust. Open a terminal there. For a different folder, replace the
              dot with its full path in the builder before downloading.
            </>
          ) : (
            <>
              Download <code>servers.json</code> and open a terminal in its
              folder. The CLI connects to the public endpoint when you install
              it. For a different sign-in method, follow the commands in the
              builder.
            </>
          )}
        </p>
        <Snippet
          text={install + "\nsilicon-mcp list"}
          label="server installation"
        />
      </li>
      <li>
        <h3>{local ? "Check your repository" : "Run a search"}</h3>
        <p>
          {local ? (
            <>
              Your regular <code>git</code> command stays in place. Use the name
              Silicon MCP printed, usually <code>git1</code>. This example asks
              for the working tree status.
            </>
          ) : (
            <>
              Use the command printed by <code>list</code>. The first line shows
              available tools. The second asks for one matching document.
            </>
          )}
        </p>
        <Snippet
          text={
            local
              ? "git1 --help\ngit1 git_status --repo_path ."
              : "docs --help\ndocs search_openai_docs --query webhooks --limit 1"
          }
          label="tool example"
        />
      </li>
    </>
  );
}

export function ConnectionGuide({ section }) {
  const { os, setOS } = useSetup();
  const guide = guides.find((item) => item.id === section) || guides[0];
  const { id, preset, title } = guide;
  const { json, commands } = buildConfig([newServer(1, [], preset)]);
  return (
    <section
      className={s.section}
      id={id}
      tabIndex={-1}
      aria-label="Add an MCP"
    >
      <div className={s.wrap + " " + s.split}>
        <div className={s.aside}>
          <span className={s.kicker}>Connection guide</span>
          <h2>Add your own MCP.</h2>
          <nav className={g.picker} aria-label="Connection guides">
            {guides.map(({ id: key, icon: Icon, title, type }) => (
              <a
                key={key}
                href={"#home/" + key}
                aria-current={id === key ? "page" : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span>
                  {title}
                  <small>{type}</small>
                </span>
              </a>
            ))}
          </nav>
          <Requirements kind={id} />
          <div className={g.file}>
            <JsonPreview
              key={id}
              json={json}
              copyLabel={title + " configuration"}
            />
          </div>
          <a className={s.link} href={"#power-users/builder/" + preset}>
            Edit{" "}
            {preset === "git"
              ? "Git"
              : preset === "docs"
                ? "OpenAI Docs"
                : title}{" "}
            in the builder <ArrowRight size={16} />
          </a>
        </div>
        <ol className={s.steps} key={id}>
          <li>
            <div className={g.os}>
              <h3>Set up Silicon MCP once</h3>
              <select
                aria-label="Setup platform"
                value={os.startsWith("linux") ? "linux" : os}
                onChange={(e) => setOS(e.target.value)}
              >
                {systems.slice(0, 3).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <p>
              Already have <code>silicon-mcp</code> on your PATH? Skip to step
              2. Otherwise, <Archive os={os} /> and unzip it. Run this in{" "}
              {os === "windows" ? "PowerShell" : "a terminal"} from the
              extracted folder, then open a new terminal.
            </p>
            <Snippet
              text={executable(os) + " setup --add-to-path"}
              label="one-time setup"
            />
            {id === "notion" && os.startsWith("linux") && (
              <p>
                On Linux, install <code>libsecret-tools</code> and unlock your
                desktop keyring before sign-in. See the{" "}
                <a href="#power-users/guide">operator guide</a> for headless
                machines.
              </p>
            )}
          </li>
          <li>
            <Configure kind={id} />
          </li>
          <Connect kind={id} commands={commands} />
        </ol>
      </div>
    </section>
  );
}
