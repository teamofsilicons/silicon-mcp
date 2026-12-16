# Silicon MCP local interface

Silicon MCP exposes an MCP server as a local command and its tools as subcommands. A desktop app, terminal agent or script can use the same interface. The website generates configuration files in the browser. All server connections and tool calls run on the user's machine.

## Install and check the CLI

```sh
silicon-apps install silicon-mcp
silicon-mcp --version
silicon-mcp --help
```

You can also extract a [release archive](https://github.com/teamofsilicons/silicon-mcp/releases). For installation from an archive, run `./silicon-mcp setup --add-to-path` in its folder, or `.\silicon-mcp.exe setup --add-to-path` in PowerShell. Open a new terminal afterward.

The application requires no Silicon Accounts sign-in. `silicon-mcp accounts --json` returns the app ID `silicon-mcp`. The app-level `silicon-mcp login status --json` returns `authenticated: false` and `account: null`. Check individual MCP accounts with `silicon-mcp auth status NAME`.

## Connect a server for one session

Save the following as `servers.json` or [download an example](https://mcp.teamofsilicons.com/#home/remote).

```json
{
  "mcpServers": {
    "docs": {"url": "https://developers.openai.com/mcp"}
  }
}
```

```sh
silicon-mcp mount servers.json --tools-only
```

Run the next commands inside the new shell. To start a child program directly, append `-- PROGRAM` and its arguments to the mount command. Pass through PATH and the SILICON_MCP_* environment variables. The temporary commands last until the child exits.

```sh
silicon-mcp list --json
docs --help
docs search_openai_docs --help
docs search_openai_docs --query webhooks --limit 1
```

For local stdio, replace the URL object with an executable and its arguments, such as `{"command":"node","args":["./server.js"]}`. Use a real script you trust. Each launch runs as your OS user. Relative paths resolve from the working directory at launch or installation.

## Discover and invoke tools from code

Read `silicon-mcp list --json` from standard output. Each array entry has four fields.

| Field | Meaning |
| --- | --- |
| server | Original configuration key, used for mount and authentication commands |
| command | Assigned executable name, such as docs1 if docs was already taken |
| path | Local directory of the mount |
| tools | Array of available tool names |

Use argument arrays to launch tools. Pass named fields, a single JSON object argument, or a dash and a JSON object on standard input. This Python example runs inside the mounted shell and prints a matching documentation result.

```python
import json
import subprocess

def invoke(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout

rows = json.loads(invoke("silicon-mcp", "list", "--json"))
docs = next(row for row in rows if row["server"] == "docs")
tool = "search_openai_docs"
if tool in docs["tools"]:
    result = invoke(docs["command"], tool, json.dumps({"query": "webhooks", "limit": 1}))
    print(result)
```

Tool output can be text or JSON. Check the exit status and keep diagnostics on standard error separate. A nonzero exit may mean an invalid argument, an unavailable server or a failed tool call. Check the actual outcome before retrying an operation that could change data. Read the list again after a mount or unmount.

## Keep a server and sign in with OAuth

Download the [Notion example](https://mcp.teamofsilicons.com/#home/notion) as `servers.json` in a separate folder. Run each command from there. Approve access in the browser before mounting.

```sh
silicon-mcp install servers.json --no-mount
silicon-mcp auth login notion
silicon-mcp mount notion
silicon-mcp list --json
```

Use the original server name for management. `silicon-mcp unmount notion` pauses access. `silicon-mcp auth logout notion` clears its local sign-in. `silicon-mcp uninstall notion` removes the definition and stored credentials. Use `silicon-mcp installed --json` to inspect registered servers without starting them.

Keep secrets out of arguments and configuration. For a provider that accepts bearer tokens, set `bearerTokenEnv` to an environment variable name or pipe the secret to `silicon-mcp auth token NAME`. Only share the shell with trusted programs. An agent that can run a command can act with the permissions granted to the server.

[Configuration builder](https://mcp.teamofsilicons.com/#power-users/builder) · [Source and reference](https://github.com/teamofsilicons/silicon-mcp)
