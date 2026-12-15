import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Download,
  Menu,
  Server,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import { downloadPath, repo, release, systems } from "./landing-shared";

import { Overview } from "./overview";
import { PowerUsers } from "./power-users";
import s from "./landing.module.css";

const routes = [
  ["home", "Overview"],
  ["power-users", "Power users"],
];

function Brand() {
  return (
    <a className={s.brand} href="#home" aria-label="Silicon MCP">
      <svg
        viewBox="0 0 24 11"
        width="23"
        height="11"
        aria-hidden="true"
        fill="currentColor"
      >
        <rect width="11" height="11" rx="2" />
        <circle cx="18.5" cy="5.5" r="5.5" />
      </svg>
      <strong>Silicon</strong> <span>MCP</span>
    </a>
  );
}

function Header({ power }) {
  const [menu, setMenu] = useState(null);
  const header = useRef(null);
  const current = power ? "power-users" : "home";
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
            GitHub <ArrowUpRight size={14} />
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

function PixelTile({ terminal }) {
  return (
    <svg
      aria-hidden="true"
      width="50"
      height="50"
      viewBox="0 0 25 25"
      shapeRendering="crispEdges"
    >
      <rect
        width="25"
        height="25"
        rx="4"
        fill={terminal ? "#d7d5ff" : "#cce3ff"}
      />
      {terminal ? (
        <>
          <path fill="#292751" d="M4 5h17v1h1v13h-1v1H4v-1H3V6h1z" />
          <path fill="#554e8d" d="M4 6h17v3H4z" />
          <path
            fill="#f7e9ff"
            d="M5 7h1v1H5zm2 0h1v1H7zm2 0h1v1H9zM6 11h2v1H6zm2 1h1v1H8zm1 1h1v2H9zm-1 2h1v1H8zm-2 1h2v1H6z"
          />
          <path fill="#61e3be" d="M12 16h6v1h-6z" />
        </>
      ) : (
        <>
          <path fill="#1b3e88" d="M7 3h11v1h2v2h1v15H4V6h1V4h2z" />
          <path fill="#6394ef" d="M7 4h11v1h1v1H6V5h1z" />
          {[7, 12, 17].map((y) => (
            <g key={y} transform={"translate(5 " + y + ")"}>
              <path fill="#3866ce" d="M0 0h15v3H0z" />
              <path fill="#9ecaff" d="M0 0h15v1H0z" />
              <path fill="#e1ecff" d="M1 1h6v1H1z" />
              <path fill="#74f4c8" d="M11 1h1v1h-1zm2 0h1v1h-1z" />
            </g>
          ))}
        </>
      )}
    </svg>
  );
}

function CommandCards({ power }) {
  return (
    <div
      className={s.cards}
      aria-label={
        power ? "Example of a reserved command" : "Example server and command"
      }
    >
      <div className={s.card}>
        <div className={s.cardTop}>
          <Server size={14} />
          MCP Server <i />
        </div>
        <div className={s.identity}>
          <PixelTile />
          <div>
            <strong>{power ? "Git" : "OpenAI Docs"}</strong>
            <code>{power ? "Local · stdio" : "Remote · HTTPS"}</code>
          </div>
        </div>
        <div className={s.cardBottom}>
          <Wrench size={14} />
          <span>{power ? "git_status" : "list_api_endpoints"}</span>
        </div>
      </div>
      <div className={s.card}>
        <div className={s.cardTop}>
          <Terminal size={15} />
          Terminal <i />
        </div>
        <div className={s.identity}>
          <PixelTile terminal />
          <div>
            <strong>{power ? "git1" : "docs"}</strong>
            <code>{power ? "git already in use" : "Added to PATH"}</code>
          </div>
        </div>
        <div className={s.cardBottom}>
          <span className={s.dollar}>$</span>
          <span>
            {power ? "git1 git_status --help" : "docs list_api_endpoints"}
          </span>
        </div>
      </div>
    </div>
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

function Hero({ power }) {
  return (
    <section className={s.hero}>
      <picture>
        <source media="(max-width: 640px)" srcSet="./landscape/mobile.png" />
        <source media="(max-width: 1100px)" srcSet="./landscape/tablet.png" />
        <img
          src="./landscape/wide.png"
          className={s.landscape}
          fetchPriority="high"
          alt=""
        />
      </picture>
      <div className={s.heroCopy}>
        <a href={repo} className={s.badge}>
          <GitHubMark />
          Open source on GitHub <ArrowUpRight size={14} />
        </a>
        <h1>
          {power
            ? "Choose how your servers run."
            : "Turn MCP servers into commands."}
        </h1>
        <p>
          {power
            ? "Keep servers on your PATH or run them for one session. Manage credentials and avoid command name conflicts."
            : "Each server gets a terminal command. Every tool it offers becomes a subcommand you or your AI agent can run."}
        </p>
        <div className={s.buttons}>
          {power ? (
            <>
              <a className={s.primary} href="#power-users/builder">
                Build a configuration
              </a>
              <a className={s.secondary} href="#power-users/guide">
                Read the guide
              </a>
            </>
          ) : (
            <>
              <a className={s.primary} href="#home/start">
                Get started
              </a>
              <a className={s.secondary} href="#home/how">
                How it works
              </a>
            </>
          )}
        </div>
      </div>
      <CommandCards power={power} />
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

export function Landing({ power, section }) {
  const previous = useRef();
  useLayoutEffect(() => {
    goToSection(section, previous.current === power);
    previous.current = power;
  }, [power, section]);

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
      <Header power={power} />
      <main id="landing-main" tabIndex={-1}>
        <Hero power={power} />
        {power ? <PowerUsers /> : <Overview />}
      </main>
      <Footer power={power} />
    </div>
  );
}
