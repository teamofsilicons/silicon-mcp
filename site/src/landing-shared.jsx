import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, FileJson, Plus } from "lucide-react";
import s from "./landing.module.css";

export const systems = [
  { id: "macos", label: "macOS", arch: "Apple silicon & Intel" },
  { id: "windows", label: "Windows", arch: "x64" },
  { id: "linux", label: "Linux", arch: "x64" },
  { id: "linux-arm64", label: "Linux", arch: "ARM64" },
];
export const defaultOS = /Win/.test(navigator.platform)
  ? "windows"
  : /Mac|iPhone|iPad/.test(navigator.platform)
    ? "macos"
    : /aarch64|arm64/i.test(navigator.platform)
      ? "linux-arm64"
      : "linux";

export const executable = (os) =>
  os === "windows" ? ".\\silicon-mcp.exe" : "./silicon-mcp";
export const repo = "https://github.com/teamofsilicons/silicon-mcp";
export const version = "v0.1.1";
export const storeURL = "https://apps.teamofsilicons.com/apps/silicon-mcp";
export const release = repo + "/releases/download/" + version + "/";
export const downloadPath = (id) => release + "silicon-mcp-" + id + ".zip";

export function Choices({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className={s.choices}>
      {options.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function Platform({ os, onChange }) {
  return (
    <Choices
      label="Operating system"
      value={os.startsWith("linux") ? "linux" : os}
      onChange={onChange}
      options={systems.slice(0, 3).map(({ id, label }) => [id, label])}
    />
  );
}

export function Archive({ os }) {
  if (os.startsWith("linux"))
    return (
      <>
        download the Linux build for{" "}
        <a href={downloadPath("linux")} download>
          x64
        </a>{" "}
        or{" "}
        <a href={downloadPath("linux-arm64")} download>
          ARM64
        </a>
      </>
    );
  return (
    <a href={downloadPath(os)} download>
      get the {os === "windows" ? "Windows" : "macOS"} archive
    </a>
  );
}

export function DownloadLink({ os }) {
  const { label, arch } = systems.find((item) => item.id === os);
  return (
    <a className={s.primary} href={downloadPath(os)} download>
      <Download size={17} aria-hidden="true" />
      {os.startsWith("linux") ? label + " " + arch : "Download for " + label}
    </a>
  );
}

export function CopyButton({ text, label = "command" }) {
  const [status, setStatus] = useState("");
  const timer = useRef();
  useEffect(() => {
    setStatus("");
    return () => clearTimeout(timer.current);
  }, [text]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied");
    } catch {
      setStatus("Select and copy manually");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(""), 2200);
  }
  return (
    <button
      className={s.copy}
      type="button"
      onClick={copy}
      title={"Copy " + label}
      aria-label={"Copy " + label}
    >
      {status === "Copied" ? <Check size={16} /> : <Copy size={16} />}
      <span role="status">{status}</span>
    </button>
  );
}

export function JsonPreview({
  json,
  count = 1,
  filename = "servers.json",
  copyLabel = "configuration",
}) {
  return (
    <div className={s.preview}>
      <div className={s.chrome}>
        <span>
          <FileJson size={16} aria-hidden="true" />
          {filename}
        </span>
        <CopyButton label={copyLabel} text={json} />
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
        download={filename}
        aria-label={"Download " + filename}
        href={
          "data:application/json;charset=utf-8," +
          encodeURIComponent(json + "\n")
        }
      >
        <Download size={16} aria-hidden="true" />
        Download {filename}
        <span className={s.count}>
          {count} {count === 1 ? "server" : "servers"}
        </span>
      </a>
    </div>
  );
}

export function Snippet({ text, label }) {
  return (
    <div className={s.snippet}>
      <pre>{text}</pre>
      <CopyButton text={text} label={label} />
    </div>
  );
}

export function Disclosure({ title, children }) {
  return (
    <details className={s.disclosure}>
      <summary>
        {title}
        <Plus size={18} aria-hidden="true" />
      </summary>
      <div>{children}</div>
    </details>
  );
}
