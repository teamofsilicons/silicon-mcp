import { ArrowRight, ArrowUpRight, CircleCheck } from "lucide-react";
import { useSetup } from "./setup-state";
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
const tools = [
  "fetch_openai_doc",
  "get_openapi_spec",
  "list_api_endpoints",
  "list_openai_docs",
  "search_openai_docs",
];

function Point({ title, children }) {
  return (
    <li>
      <CircleCheck size={19} aria-hidden="true" />
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </li>
  );
}

function Example() {
  return (
    <div className={s.stage}>
      <div className={s.terminal}>
        <div className={s.window}>
          <span aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          OpenAI Docs · Terminal
        </div>
        <div className={s.transcript}>
          <div className={s.line}>
            <code>
              <b>$</b> docs --help
            </code>
            <CopyButton text="docs --help" label="tool list command" />
          </div>
          <pre>
            docs TOOL [--field VALUE ... | JSON]{"\n"}
            {tools.join("\n")}
          </pre>
          <div className={s.line}>
            <code>
              <b>$</b> docs search_openai_docs <em>--query</em> webhooks{" "}
              <em>--limit</em> 1
            </code>
            <CopyButton text={query} label="example search" />
          </div>
        </div>
        <div className={s.searchResult}>
          First result{" "}
          <a href="https://developers.openai.com/api/docs/guides/webhooks">
            Webhooks <ArrowUpRight size={14} />
          </a>
        </div>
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
          <h2>Which tools can you run?</h2>
          <ul className={s.points}>
            <Point title="Your server supplies the tools">
              An MCP server makes an app’s tools available to AI agents. A
              project tracker might let you create issues. A database might let
              you run queries. Connect a server using its URL or the command
              that starts it.
            </Point>
            <Point title="Silicon MCP gives them command names">
              Name the OpenAI Docs server <code>docs</code> and run{" "}
              <code>docs --help</code> to see its tools. Connect a different
              server and you’ll get its own commands and options.
            </Point>
            <Point title="Your agent can use the same commands">
              Start your agent in the same shell. It can run{" "}
              <code>silicon-mcp list --json</code> to find servers and call
              their tools from scripts or the terminal.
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
    <section className={s.section}>
      <div className={s.wrap + " " + s.split}>
        <div className={s.aside}>
          <span className={s.kicker}>Your own setup</span>
          <h2>Bring your servers.</h2>
          <p>
            Build one configuration for the local programs and remote services
            you use.
          </p>
          <a className={s.link} href="#power-users/builder">
            Build a configuration <ArrowRight size={16} />
          </a>
        </div>
        <div>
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

export function Overview() {
  return (
    <>
      <HowItWorks />
      <Start />
      <Questions />
    </>
  );
}
