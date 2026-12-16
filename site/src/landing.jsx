import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Download,
  Menu,
  ArrowRight,
  ArrowDown,
  X,
} from "lucide-react";
import {
  CopyButton,
  downloadPath,
  storeURL,
  repo,
  release,
  systems,
  version,
} from "./landing-shared";

import { Hardware } from "./terminal";
import { Overview } from "./overview";
import { PowerUsers } from "./power-users";
import s from "./landing.module.css";

const routes = [
  ["home", "Overview"],
  ["home/notion", "Add an MCP"],
  ["power-users", "Power users"],
];

function Brand() {
  return (
    <a className={s.brand} href="#home" aria-label="Silicon MCP">
      <img width="30" height="30" src="./mark.svg" alt="" />
      <strong>Silicon</strong> <span>MCP</span>
    </a>
  );
}

function Header({ power, section }) {
  const [menu, setMenu] = useState(null);
  const header = useRef(null);
  const current = power
    ? "power-users"
    : ["notion", "remote", "local"].includes(section)
      ? "home/notion"
      : "home";
  useEffect(() => {
    if (!menu) return;
    function close() {
      setMenu(null);
    }
    function outside(event) {
      if (!header.current?.contains(event.target)) close();
    }
    function escape(event) {
      if (event.key === "Escape") {
        header.current?.querySelector('[aria-expanded="true"]')?.focus();
        close();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", close);
    window.addEventListener("hashchange", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", close);
      window.removeEventListener("hashchange", close);
    };
  }, [menu]);

  const navigation = (
    <>
      {routes.map(([id, title]) => (
        <a
          key={id}
          href={"#" + id}
          aria-current={id === current ? "page" : undefined}
        >
          {title}
        </a>
      ))}
      <a href={repo + "#readme"}>
        Documentation <ArrowUpRight size={14} />
      </a>
    </>
  );
  return (
    <header
      className={s.header}
      ref={header}
      onClick={(e) => {
        if (e.target.closest("a")) setMenu(null);
      }}
    >
      <div className={s.wrap + " " + s.headerInner}>
        <Brand />
        <nav className={s.mainNav} aria-label="Main">
          {navigation}
        </nav>
        <div className={s.headerActions}>
          <a className={s.codeLink} href={repo}>
            <GitHubMark />
            GitHub
          </a>
          <button
            type="button"
            className={s.primary}
            aria-expanded={menu === "downloads"}
            aria-controls="downloads"
            onClick={() => setMenu(menu === "downloads" ? null : "downloads")}
          >
            Download
            <ChevronDown aria-hidden="true" size={15} />
          </button>
          <div
            className={s.popover}
            id="downloads"
            hidden={menu !== "downloads"}
          >
            <section className={s.storeInstall} aria-label="Silicon Apps">
              <a href={storeURL}>
                Install with Silicon Apps{" "}
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
              <div>
                <code>silicon-apps install silicon-mcp</code>
                <CopyButton
                  text="silicon-apps install silicon-mcp"
                  label="Silicon Apps install command"
                />
              </div>
            </section>
            <strong>Download Silicon MCP</strong>
            {systems.map(({ id, label, arch }) => (
              <a key={id} href={downloadPath(id)} download>
                <span>
                  {label}
                  <small>{arch}</small>
                </span>
                <Download size={16} aria-hidden="true" />
              </a>
            ))}
            <small>Experimental builds, unsigned and unnotarized.</small>
            <div>
              <a href="#home/start">Setup guide</a>
              <a href={release + "SHA256SUMS"} download>
                Checksums
              </a>
            </div>
          </div>
          <button
            className={s.menuButton}
            aria-label="Navigation"
            type="button"
            aria-controls="mobile-nav"
            aria-expanded={menu === "nav"}
            onClick={() => setMenu(menu === "nav" ? null : "nav")}
          >
            {menu === "nav" ? <X size={21} /> : <Menu size={21} />}
          </button>
          <nav
            className={s.popover}
            id="mobile-nav"
            hidden={menu !== "nav"}
            aria-label="Mobile navigation"
          >
            {navigation}
          </nav>
        </div>
      </div>
    </header>
  );
}

function GitHubMark() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

function Platforms() {
  return (
    <ul className={s.platforms} aria-label="Supported operating systems">
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M16.8 1.1c.2 1.5-.4 3.1-1.4 4.2-1 1.1-2.4 1.8-3.9 1.7-.1-1.4.5-3 1.4-4A6.1 6.1 0 0 1 16.8 1ZM20.6 8.5c-1.8 1-2.8 2.6-2.8 4.5 0 2.2 1.3 4.1 3.4 5-.5 1.3-1.3 2.8-2.3 4-1 1.1-1.9 1.4-3.1 1-1.5-.6-2.4-1-3.6-1-1.1 0-2 .4-3.3 1-1 .4-2.3.2-3.3-1-3.8-4.3-5.5-11.6-.7-14.4 1.5-.9 3.3-.9 5-.3 1.8.8 2.4.8 4.3 0 2.2-1 4.8-.6 6.4 1.2Z" />
        </svg>
        macOS
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M1 2h10v9H1zm11.5 0H23v9H12.5zM1 12.5h10V22H1zm11.5 0H23V22H12.5z" />
        </svg>
        Windows
      </li>
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M11.8.5c-3.3 0-4.5 2.5-4.5 5.8 0 2-.7 3.5-2.1 5.6-1.5 2.2-2 4.3-2 5.5C2.4 18 2 18 2 18.9c-.3 1.1-1.3 2 .2 2.7l4.8 1.6c1.4.5 2.1-.3 2.7-1l4.7-.1c.4.9 1.4 1.5 2.7 1.1l4.9-2.4c1.6-1.4-.7-2.7-1-3.4-.1-2.3-.4-3.5-2.1-5.6-1.4-2-2.1-3.8-2.1-5.4C16.8 3.2 15.7.5 11.8.5z" />
          <g fill="var(--paper)">
            <ellipse cx="10" cy="6.5" rx="1.3" ry="1.9" />
            <ellipse cx="13.6" cy="6.5" rx="1.5" ry="2" />
            <path d="M8.8 8.5 11.5 7l3.6 1.4-3.5 2zm.4 1.5 2.5 1.4 3.3-1.8c2.6 4.9 3.1 6.2.8 7.3l-1.4 3.7H9.7l-3.2-4.4C6.9 14.1 8 12.5 9.2 10z" />
          </g>
          <ellipse cx="10.5" cy="6.6" rx=".65" ry="1" />
          <ellipse cx="13.4" cy="6.5" rx=".7" ry="1" />
        </svg>
        Linux
      </li>
    </ul>
  );
}

function Hero({ power }) {
  return (
    <section className={s.hero}>
      <div className={s.wrap + " " + s.heroInner}>
        <div className={s.heroCopy}>
          {power ? (
            <span className={s.kicker}>Power users</span>
          ) : (
            <a href={repo + "/releases/tag/" + version} className={s.version}>
              <span>{version}</span> Open source CLI <ArrowUpRight size={14} />
            </a>
          )}
          <h1>
            {power ? (
              <>
                Choose how your
                <br /> servers <em>run.</em>
              </>
            ) : (
              <>
                Turn MCP servers
                <br /> into <em>commands.</em>
              </>
            )}
          </h1>
          <p>
            {power
              ? "Connect local and remote servers, manage credentials, and choose which commands stay on your PATH."
              : "Each server gets a terminal command. Every tool it offers becomes a subcommand you or your AI agent can run."}
          </p>
          <div className={s.buttons}>
            <a
              className={s.primary}
              href={power ? "#power-users/builder" : "#home/start"}
            >
              {power ? "Build a configuration" : "Get started"}{" "}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a
              className={s.secondary}
              href={power ? "#power-users/guide" : "#home/how"}
            >
              {power ? "Read the guide" : "How it works"}{" "}
              <ArrowDown size={16} aria-hidden="true" />
            </a>
          </div>
          {!power && <Platforms />}
        </div>
        <Hardware power={power} />
      </div>
    </section>
  );
}

function Footer({ power }) {
  return (
    <footer className={s.footer}>
      <div className={s.wrap}>
        <Brand />
        <nav aria-label="More resources">
          <a href={power ? "#home" : "#power-users"}>
            {power ? "Overview" : "Power users"}
          </a>
          <a href={repo + "/releases"}>
            Releases <ArrowUpRight size={14} />
          </a>
          <a href={repo}>
            GitHub <ArrowUpRight size={14} />
          </a>
          <a href="https://github.com/openai/mcpfs">
            OpenAI MCPFS <ArrowUpRight size={14} />
          </a>
        </nav>
        <a href={power ? "#power-users" : "#home"}>
          Back to top <ArrowUp size={15} />
        </a>
      </div>
    </footer>
  );
}

function goToSection(section, smooth) {
  const main = document.getElementById("landing-main");
  const target = section && document.getElementById(section);
  const behavior =
    smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "smooth"
      : "instant";
  if (target && main.contains(target)) target.scrollIntoView({ behavior });
  else window.scrollTo({ top: 0, behavior });
  if (target && main.contains(target)) target.focus({ preventScroll: true });
  else if (smooth) main.focus({ preventScroll: true });
}

export function Landing({ power, section, preset }) {
  const previous = useRef();
  useLayoutEffect(() => {
    goToSection(section, previous.current === power);
    previous.current = power;
  }, [power, section, preset]);

  // A second click on a section permalink doesn't fire hashchange.
  function onClick(event) {
    const link = event.target.closest("a");
    if (
      link?.hash &&
      link.hash === (location.hash || "#home") &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      event.preventDefault();
      goToSection(section, true);
    }
  }
  return (
    <div className={s.page} data-power={power} onClick={onClick}>
      <a className="skip" href={power ? "#power-users/builder" : "#home/how"}>
        Skip to content
      </a>
      <Header power={power} section={section} />
      <main id="landing-main" tabIndex={-1}>
        <Hero power={power} />
        {power ? (
          <PowerUsers preset={section === "builder" ? preset : undefined} />
        ) : (
          <Overview section={section} />
        )}
      </main>
      <Footer power={power} />
    </div>
  );
}
