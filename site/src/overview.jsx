import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Cable,
  GitBranch,
  SquareTerminal,
} from "lucide-react";
import { useSetup } from "./setup-state";
import { ConnectionGuide } from "./connection-guide";
import { docTools } from "./terminal";
import {
  CopyButton,
  Disclosure,
  DownloadLink,
  executable,
  Platform,
  release,
  Snippet,
} from "./landing-shared";
import s from "./landing.module.css";

const query = "docs search_openai_docs --query webhooks --limit 1";
const gitTools = [
  "git_add",
  "git_branch",
  "git_checkout",
  "git_commit",
  "git_create_branch",
  "git_diff",
  "git_diff_staged",
  "git_diff_unstaged",
  "git_log",
  "git_merge",
  "git_remote",
  "git_reset",
  "git_show",
  "git_status",
];

function Point({ title, icon: Icon, children }) {
  return (
    <li>
      <Icon size={23} strokeWidth={1.7} aria-hidden="true" />
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </li>
  );
}

function Command({ text, label }) {
  return (
    <div className={s.line}>
      <code>
        <b>$ </b>
        {text
          .split(/(--\w+)/)
          .map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))}
      </code>
      <CopyButton text={text} label={label} />
    </div>
  );
}

function Example() {
  const [git, setGit] = useState(false);
  const tools = git ? gitTools : docTools;
  const name = git ? "git1" : "docs";
  return (
    <div className={s.terminal}>
      <div className={s.window} role="group" aria-label="Example server">
        <button type="button" aria-pressed={!git} onClick={() => setGit(false)}>
          <BookOpen size={16} aria-hidden="true" />
          OpenAI Docs
        </button>
        <button type="button" aria-pressed={git} onClick={() => setGit(true)}>
          <GitBranch size={16} aria-hidden="true" />
          Git
        </button>
        <span>{tools.length} tools</span>
      </div>
      <div className={s.transcript} aria-live="polite">
        <Command text={name + " --help"} label="tool list command" />
        <pre>
          {name} TOOL [--field VALUE ... | JSON]{"\n"}
          <span className={git ? s.columns : undefined}>
            {tools.join("\n")}
          </span>
        </pre>
        <Command
          text={git ? "git1 git_status --repo_path ." : query}
          label={git ? "Git status" : "example search"}
        />
      </div>
      <div className={s.searchResult}>
        {git ? (
          <>
            Example output <code>On branch main</code>
          </>
        ) : (
          <>
            First result{" "}
            <a href="https://developers.openai.com/api/docs/guides/webhooks">
              Webhooks <ArrowUpRight size={14} />
            </a>
          </>
        )}
      </div>
    </div>
  );
}

function HowItWorks() {
  return (
    <section className={s.section} id="how" tabIndex={-1}>
      <div className={s.wrap + " " + s.how}>
        <div>
          <span className={s.kicker}>How it works</span>
          <h2>Your server defines the tools.</h2>
          <ul className={s.points}>
            <Point title="Connect a server" icon={Cable}>
              An MCP server gives agents access to an app’s tools, from creating
              issues to querying a database. Give Silicon MCP its URL or the
              command that starts it.
            </Point>
            <Point title="Use its name in your terminal" icon={SquareTerminal}>
              Name the OpenAI Docs server <code>docs</code>. Run{" "}
              <code>docs --help</code> to see its tools. If a name like{" "}
              <code>git</code> is taken, Silicon MCP finds a free one like{" "}
              <code>git1</code>.
            </Point>
            <Point title="Give your agent the same commands" icon={Bot}>
              Start your agent in the same shell. It can run{" "}
              <code>silicon-mcp list --json</code> to find your servers, their
              assigned names, and every available tool.
            </Point>
          </ul>
        </div>
        <Example />
      </div>
    </section>
  );
}

function Start() {
  const { os, setOS } = useSetup();
  const linux = os.startsWith("linux");
  return (
    <section className={s.section + " " + s.tinted} id="start" tabIndex={-1}>
      <div className={s.wrap + " " + s.split}>
        <div className={s.aside}>
          <span className={s.kicker}>Get started</span>
          <h2>Run your first command.</h2>
          <p>
            The download includes a configuration for the public OpenAI Docs
            server. You’ll need an internet connection. No account is required.
          </p>
          <Platform os={os} onChange={setOS} />
        </div>
        <ol className={s.steps}>
          <li>
            <h3>Download and unzip Silicon MCP</h3>
            <p>
              Open {os === "windows" ? "PowerShell" : "a terminal"} in the
              extracted folder.{" "}
              {linux
                ? "Linux builds need glibc and OpenSSL 3."
                : os === "macos"
                  ? "The macOS archive supports Apple silicon and Intel."
                  : "Use this build on Windows x64."}
            </p>
            <div className={s.buttons}>
              <DownloadLink os={linux ? "linux" : os} />
              {linux && <DownloadLink os="linux-arm64" />}
            </div>
            <small>
              Experimental builds without publisher signatures.{" "}
              <a href={release + "SHA256SUMS"}>
                Checksums <ArrowUpRight size={13} />
              </a>
            </small>
          </li>
          <li>
            <h3>Connect the documentation server</h3>
            <p>
              This command reads the server address from <code>docs.json</code>{" "}
              and opens a new shell with its tools on your PATH.
            </p>
            <Snippet
              text={executable(os) + " mount docs.json --tools-only"}
              label="mount command"
            />
          </li>
          <li>
            <h3>Search for webhooks</h3>
            <p>
              Use the name printed at startup. If <code>docs</code> is taken,
              Silicon MCP picks the next free name, such as <code>docs1</code>.
            </p>
            <Snippet text={query} label="search command" />
            <p>
              You’ll get a JSON search result from OpenAI Docs. Type{" "}
              <code>exit</code> to close the shell and remove the temporary
              command.
            </p>
          </li>
        </ol>
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section className={s.section + " " + s.tinted}>
      <div className={s.wrap + " " + s.split}>
        <div className={s.aside}>
          <span className={s.kicker}>Common questions</span>
          <h2>Working with your servers.</h2>
          <p>
            Keep one server available across sessions, add a second, or stop a
            connection when you’re finished.
          </p>
          <a className={s.link} href="#power-users/builder">
            Build a configuration <ArrowRight size={16} />
          </a>
        </div>
        <div>
          <Disclosure title="How do I add a second server?">
            <p>
              Check <code>silicon-mcp installed --json</code> for names you’ve
              already used. In the builder, select <strong>Add server</strong>,
              edit the example and download <strong>This server</strong>. Run
              its install commands to add it alongside the others. To start
              fresh with several servers, use <strong>All servers</strong>.
            </p>
          </Disclosure>
          <Disclosure title="How do I look up arguments for a tool?">
            <p>
              Start with the command followed by <code>--help</code>. Add a tool
              name before <code>--help</code> for details about required
              arguments and optional filters. These commands only show help.
            </p>
            <Snippet
              text={"docs --help\ndocs search_openai_docs --help"}
              label="tool help"
            />
          </Disclosure>
          <Disclosure title="Can I connect my own MCP server?">
            <p>
              Yes. Use a local executable that speaks MCP over standard input
              and output, or a Streamable HTTP endpoint. Add its launch command
              or URL to <code>mcpServers</code> in your JSON file. You choose
              which servers to load.
            </p>
          </Disclosure>
          <Disclosure title="Do I need an AI agent or a model?">
            <p>
              No. You can run commands directly in your terminal, use them in
              shell scripts, or let a terminal-based agent call them. The server
              handles the request.
            </p>
          </Disclosure>
          <Disclosure title="What happens if I already have that command?">
            <p>
              Existing programs stay in place. If you connect a server named{" "}
              <code>git</code> and Git is already installed, the server can use{" "}
              <code>git1</code>. Run <code>silicon-mcp list</code> for the
              actual names.
            </p>
          </Disclosure>
          <Disclosure title="Can I keep a server available across sessions?">
            <p>
              Yes. Install the server once, then mount or unmount it as needed.
              The <a href="#power-users/guide">power user guide</a> covers
              persistent installation and OAuth.
            </p>
          </Disclosure>
          <Disclosure title="How do I pause or disconnect Notion?">
            <p>
              Run <code>silicon-mcp unmount notion</code> to stop the
              connection. You can bring it back later with{" "}
              <code>silicon-mcp mount notion</code>. To clear your saved
              sign-in, run <code>silicon-mcp auth logout notion</code>. To also
              remove the server definition, run{" "}
              <code>silicon-mcp uninstall notion</code>.
            </p>
          </Disclosure>
          <Disclosure title="What can a connected server access?">
            <p>
              A local server runs code as your user. A remote server receives
              the requests you send it and can act with the permissions you
              grant. Use trusted servers and only share the shell with programs
              you trust.
            </p>
          </Disclosure>
        </div>
      </div>
    </section>
  );
}

export function Overview({ section }) {
  return (
    <>
      <HowItWorks />
      <Start />
      <ConnectionGuide section={section} />
      <Questions />
    </>
  );
}
