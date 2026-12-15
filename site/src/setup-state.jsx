import { createContext, useContext, useState } from "react";
import { defaultOS } from "./landing-shared";
import { newServer } from "./config";

// Retain the draft across hash navigation. Never write launch settings to
// local storage, the URL or a backend.
const SetupContext = createContext(null);

export function SetupProvider({ children }) {
  const [os, setOS] = useState(
    defaultOS.startsWith("linux") ? "linux" : defaultOS,
  );
  const [servers, setServers] = useState(() => [newServer(1)]);
  const [active, setActive] = useState(0);
  const [persist, setPersist] = useState(true);
  const [toolsOnly, setToolsOnly] = useState(false);
  const [reserve, setReserve] = useState("");
  return (
    <SetupContext.Provider
      value={{
        os,
        setOS,
        servers,
        setServers,
        active,
        setActive,
        persist,
        setPersist,
        toolsOnly,
        setToolsOnly,
        reserve,
        setReserve,
      }}
    >
      {children}
    </SetupContext.Provider>
  );
}

export const useSetup = () => useContext(SetupContext);
