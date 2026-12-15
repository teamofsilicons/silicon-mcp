import { useState } from "react";

import s from "./landing.module.css";

export const docTools = [
  "fetch_openai_doc",
  "get_openapi_spec",
  "list_api_endpoints",
  "list_openai_docs",
  "search_openai_docs",
];

// A small phosphor sprite drawn at integer pixel positions. The glass stays still when the eyes blink.
function Assistant() {
  return (
    <g className={s.sprite}>
      <path fill="#cdeaff" d="M8 4h2V1H8zm-6 2h14v1h1v9H1V7h1z" />
      <path
        fill="#80a7ff"
        d="M3 15h12v2H3zM6 4h6v1H6zM0 8h2v6H0zm16 0h2v6h-2z"
      />
      <path fill="#efffff" d="M3 5h12v1h1v9H2V6h1z" />
      <path fill="#162736" d="M4 7h10v1h1v5h-1v1H4v-1H3V8h1z" />
      <path fill="#75ffe2" className={s.eyes} d="M5 9h2v3H5zm6 0h2v3h-2z" />
      <path fill="#ff9d58" d="M8 0h2v2H8z" />
    </g>
  );
}

function Display({ output }) {
  return (
    <svg
      className={s.display}
      viewBox="0 0 1000 877"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="scanlines"
          width="8"
          height="4"
          patternUnits="userSpaceOnUse"
        >
          <rect
            y="1"
            width="8"
            height="1"
            fill="#071425"
            opacity={output ? ".17" : ".32"}
          />
        </pattern>
        <radialGradient id="tube">
          <stop stopColor="#67beff" stopOpacity=".095" />
          <stop offset="1" stopColor="#67beff" stopOpacity="0" />
        </radialGradient>
        <path
          id="spark"
          d="M-2-9h4v5h2v2h5v4H4v2H2v5h-4V4h-2V2h-5v-4h5v-2h2z"
        />
      </defs>
      {/* Match the four corners projected by scripts/hardware.py. */}
      <g transform="matrix(1 .18485 0 1 287.32 248.44)">
        <rect width="369" height="243" fill="url(#tube)" />
        <g className={s.phosphor}>
          {output ? (
            <g fontSize="21" fill="#dcf2fa">
              <text x="37" y="48" fill="#98fbe3">
                $ docs --help
              </text>
              {docTools.map((tool, i) => (
                <text key={tool} x="37" y={80 + i * 29}>
                  {tool}
                </text>
              ))}
            </g>
          ) : (
            <>
              <g transform="translate(118 33) scale(7.4)">
                <Assistant />
              </g>
              <g fill="#a1ccff" className={s.stars}>
                <use href="#spark" transform="translate(81 75)" />
                <use href="#spark" transform="translate(283 124) scale(.95)" />
                <use href="#spark" transform="translate(278 56) scale(.55)" />
                <use href="#spark" transform="translate(99 132) scale(.56)" />
              </g>
              <text x="66" y="202" fontSize="28" fill="#eaffff">
                <tspan fill="#87ffe3">$ </tspan>docs --help
              </text>
              <rect
                x="290"
                y="181"
                width="14"
                height="24"
                fill="#83ffe0"
                className={s.cursor}
              />
            </>
          )}
        </g>
        <rect width="368" height="243" rx="28" fill="url(#scanlines)" />
      </g>
    </svg>
  );
}

export function Hardware({ power }) {
  const [output, setOutput] = useState(false);
  if (power)
    return (
      <div className={s.panel}>
        <img
          fetchPriority="high"
          src="./panel.webp"
          alt="Stack of connected servers with git1 and docs on their displays"
          width="1400"
          height="960"
        />
      </div>
    );
  return (
    <figure className={s.machine}>
      <button
        type="button"
        className={s.computer}
        data-output={output}
        onClick={() => setOutput(!output)}
        aria-label={
          output
            ? "Show the docs command"
            : "Show example output for docs --help"
        }
      >
        <span className={s.scene}>
          <img
            fetchPriority="high"
            src="./terminal.webp"
            alt=""
            width="1720"
            height="1509"
          />
          <Display output={output} />
        </span>
        <span className={s.hint} aria-hidden="true">
          {output ? "Reset" : "See tools"}
          <svg
            viewBox="0 0 60 35"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.65"
          >
            <path d="M57 3C55 17 34 29 5 23" strokeDasharray="4 4" />
            <path d="M15 18 4 23l8 8" />
          </svg>
        </span>
      </button>
      <figcaption role="status" className={s.reader}>
        {output
          ? "OpenAI Docs tools. " + docTools.join(", ")
          : "An illustrated computer displaying the command docs --help."}
      </figcaption>
    </figure>
  );
}
