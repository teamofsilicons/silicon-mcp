import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { SetupProvider } from "./setup-state";
import "./main.css";
import { Landing } from "./landing";

function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => setHash(location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const [page, section, preset] = hash.slice(1).split("/");
  const power = page === "power-users";
  useEffect(() => {
    document.title = power
      ? "Power users · Silicon MCP"
      : "Silicon MCP · Turn MCP servers into commands";
  }, [power]);

  return <Landing power={power} section={section} preset={preset} />;
}

createRoot(document.getElementById("root")).render(
  <SetupProvider>
    <App />
  </SetupProvider>,
);
