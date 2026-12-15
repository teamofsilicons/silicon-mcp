import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Plus } from "lucide-react";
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
export const version = "v0.1.0";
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
  useEffect(() => () => clearTimeout(timer.current), []);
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
