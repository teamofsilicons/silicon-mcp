import { createContext, useContext, useReducer, useState } from "react";
import { defaultOS } from "./landing-shared";
import { newServer, presets } from "./config";

// Drafts live only in this tab. The hash may identify a built-in example,
// but never contains a user's endpoint, arguments or variable names.
const SetupContext = createContext(null);
const defaults = { persist: true, toolsOnly: false, reserve: "" };

function initialDraft() {
  return {
    servers: presets.map((name, i) => newServer(i + 1, [], name)),
    nextId: presets.length + 1,
    active: 1,
    all: false,
    sessions: {},
  };
}

function draftReducer(draft, action) {
  const { servers, active, nextId } = draft;
  switch (action.type) {
    case "select":
      return { ...draft, active: action.id, all: false };
    case "example":
    case "add": {
      const preset = action.preset;
      if (preset && !presets.includes(preset)) return draft;
      const sample = newServer(nextId, servers, preset);
      if (preset) {
        // A guide link must not silently replace an edited or deleted tab.
        const match = servers.find((server) => {
          if (
            server.preset !== preset ||
            server.name !== server.initialName ||
            server.type !== sample.type
          )
            return false;
          return sample.type === "remote"
            ? server.url === sample.url && server.auth === sample.auth
            : server.program === sample.program && server.args === sample.args;
        });
        if (match) return { ...draft, active: match.id, all: false };
      }
      return {
        ...draft,
        servers: [...servers, sample],
        active: sample.id,
        nextId: nextId + 1,
        all: false,
      };
    }
    case "update":
      return {
        ...draft,
        servers: servers.map((item) =>
          item.id === active ? { ...item, ...action.patch } : item,
        ),
      };
    case "remove": {
      if (servers.length === 1) return draft;
      const index = servers.findIndex((item) => item.id === active);
      const remaining = servers.filter((item) => item.id !== active);
      const sessions = { ...draft.sessions };
      delete sessions[active];
      return {
        ...draft,
        sessions,
        servers: remaining,
        active: remaining[Math.max(0, index - 1)].id,
        all: false,
      };
    }
    case "scope":
      return { ...draft, all: action.all };
    case "session": {
      const key = draft.all ? "all" : active;
      return {
        ...draft,
        sessions: {
          ...draft.sessions,
          [key]: { ...defaults, ...draft.sessions[key], ...action.patch },
        },
      };
    }
    default:
      throw Error("Unknown builder action");
  }
}

export function SetupProvider({ children }) {
  const [os, setOS] = useState(
    defaultOS.startsWith("linux") ? "linux" : defaultOS,
  );
  const [draft, dispatch] = useReducer(draftReducer, null, initialDraft);
  const session = draft.sessions[draft.all ? "all" : draft.active] || defaults;
  return (
    <SetupContext.Provider value={{ os, setOS, ...draft, session, dispatch }}>
      {children}
    </SetupContext.Provider>
  );
}

export const useSetup = () => useContext(SetupContext);
