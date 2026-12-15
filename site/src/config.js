// Commands interpolate only names from this subset. Executables and arguments
// stay in the configuration file, never in shell snippets.
const safeName = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

export const docsURL = "https://developers.openai.com/mcp";
export const notionURL = "https://mcp.notion.com/mcp";
export const publicServices = new Map([
  ["https://learn.microsoft.com/api/mcp", "Microsoft Learn"],
  ["https://docs.mcp.cloudflare.com/mcp", "Cloudflare Docs"],
  [docsURL, "OpenAI Docs"],
]);
const publicEndpoints = Array.from(publicServices.keys());
export const presets = ["docs", "notion", "git"];

export function newServer(id, existing = [], preset = presets[id - 1]) {
  let number = preset ? 1 : id;
  const taken = new Set(existing.map(({ name }) => name.toLowerCase()));
  let name = preset || "server" + number;
  while (taken.has(name))
    name = preset ? preset + ++number : "server" + ++number;
  // Keep both transport drafts populated so switching back restores edits.
  const url =
    preset === "notion"
      ? notionURL
      : preset
        ? docsURL
        : publicEndpoints[(id - presets.length - 1) % publicEndpoints.length];
  return {
    id,
    name,
    initialName: name,
    preset,
    type: preset === "git" ? "local" : "remote",
    program: "uvx",
    args: "mcp-server-git\n--repository\n.",
    url,
    auth: preset === "notion" ? "oauth" : "public",
    env: name.toUpperCase() + "_TOKEN",
  };
}

export const needsLogin = (server) =>
  server.type === "remote" && server.auth === "oauth";

export function endpoint(value) {
  if (!/^https:\/\/[^\s?#\\]+$/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return Boolean(parsed.hostname && !parsed.username && !parsed.password);
  } catch {
    return false;
  }
}

function specFor(server) {
  if (server.type === "remote") {
    const url = server.url.trim();
    if (!endpoint(url))
      throw Error(
        "Enter an HTTPS endpoint without credentials, a query or a fragment.",
      );
    if (server.auth === "env") {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(server.env))
        throw Error(
          "Enter the name of an environment variable, such as WORK_TOKEN.",
        );
      return { url, bearerTokenEnv: server.env };
    }
    return { url };
  }
  const command = server.program.trim();
  if (!command) throw Error("Enter the path or name of the server executable.");
  const args = server.args.split("\n").filter((arg) => arg.length);
  if (
    [command, ...args].some((arg) => arg === "--server" || arg.includes("\0"))
  )
    throw Error("MCPFS reserves --server and the null character.");
  return args.length ? { command, args } : { command };
}

export function buildConfig(
  servers,
  { installed = true, toolsOnly, reserve = "", executable, earlier = [] } = {},
) {
  // A single-server preview checks for duplicate names without validating
  // unrelated drafts. Combined exports check every definition in order.
  const names = new Set(earlier.map((item) => item.name.toLowerCase()));
  const fields = [];
  const oauth = [];
  for (const [index, server] of servers.entries()) {
    const { name } = server;
    if (!safeName.test(name))
      return {
        error:
          "Start the name with a letter. Use letters, digits, underscores or hyphens.",
        index,
      };
    if (names.has(name.toLowerCase()))
      return { error: "Give each server a unique name.", index };
    names.add(name.toLowerCase());
    try {
      fields.push([name, specFor(server)]);
    } catch (e) {
      return { error: e.message, index };
    }
    if (needsLogin(server)) oauth.push(name);
  }
  const reserved = reserve.split(/[,\s]+/).filter(Boolean);
  if (reserved.some((name) => !safeName.test(name)))
    return { error: "Use simple command names separated by spaces or commas." };
  const flags = [
    ...(oauth.length ? ["--no-mount"] : []),
    ...(toolsOnly ? ["--tools-only"] : []),
    ...reserved.map((name) => "--reserve " + name),
  ];
  const persistent = installed || oauth.length > 0;
  const command = [
    persistent ? "silicon-mcp install" : executable + " mount",
    "servers.json",
    ...flags,
  ].join(" ");
  const commands = [command];
  if (oauth.length) {
    for (const name of oauth) commands.push("silicon-mcp auth login " + name);
    // --no-mount applies to every server in the file.
    for (const [name] of fields) commands.push("silicon-mcp mount " + name);
  }
  return {
    json: JSON.stringify({ mcpServers: Object.fromEntries(fields) }, null, 2),
    commands,
  };
}
