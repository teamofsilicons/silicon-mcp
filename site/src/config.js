// Only names from this subset are interpolated into shell commands.
// Programs and arguments remain JSON strings, never shell snippets.
const safeName = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

export function newServer(number) {
  return {
    name: number === 1 ? "docs" : "server" + number,
    type: number === 1 ? "remote" : "local",
    program: "",
    args: "",
    url: number === 1 ? "https://developers.openai.com/mcp" : "",
    auth: "public",
    env: "",
  };
}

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
  { installed, toolsOnly, reserve, executable },
) {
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
    if (fields.some(([key]) => key === name))
      return { error: "Give each server a unique name.", index };
    try {
      fields.push([name, specFor(server)]);
    } catch (e) {
      return { error: e.message, index };
    }
    if (server.type === "remote" && server.auth === "oauth") oauth.push(name);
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
    commands: commands.join("\n"),
  };
}
