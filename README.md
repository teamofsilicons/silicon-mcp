# Silicon MCP

**Turn MCP servers into terminal commands.** Connect a local program or a remote MCP endpoint. Silicon MCP gives the server a command on your PATH. Each tool the server advertises becomes a subcommand, with help and arguments derived from the tool schema.

For example, name the OpenAI Docs server `docs`. You and any AI agent with access to your shell can now use this command.

```sh
docs search_openai_docs --query webhooks --limit 1
```

Change the server and you change the available tools. You can use an existing MCP server or build your own. Silicon MCP handles tool discovery, argument parsing, name conflicts and connections. It builds on [OpenAI MCPFS](https://github.com/openai/mcpfs/tree/48b359f59fb58b7d679594d42dadaa205fd2e62c).

[Download for macOS, Windows or Linux](https://github.com/teamofsilicons/silicon-mcp/releases) · [Add an MCP](https://mcp.teamofsilicons.com/#home/notion) · [Configuration guide](#configure-a-session) · [Credentials](#credentials) · [Build from source](#build-from-source)

## Install with Silicon Apps

With [Silicon Apps](https://apps.teamofsilicons.com/) on your PATH, run the following commands.

```sh
silicon-apps install silicon-mcp
silicon-mcp --help
```

Download `servers.json` from the [public OpenAI Docs example](https://mcp.teamofsilicons.com/#home/remote). In its folder, run `silicon-mcp mount servers.json --tools-only`. Inside the new shell, run `docs --help` or use the command name printed at startup. Type `exit` when you are done. The temporary mount leaves no commands installed.

The CLI runs without a Silicon Accounts session. `silicon-mcp accounts --json` identifies the application and `silicon-mcp login status --json` reports its signed-out state. For an individual provider, use `silicon-mcp auth status NAME`. See the [local interface reference](https://mcp.teamofsilicons.com/interface-api.md) for use from other applications.

## Run your first command from a release archive

Extract a [release archive](https://github.com/teamofsilicons/silicon-mcp/releases) and open a terminal in its folder. The archive includes `docs.json`, the same configuration as [examples/docs.json](examples/docs.json) in this repository. It connects to the public OpenAI Docs server over HTTPS. You need an internet connection.

On macOS or Linux, start a temporary shell.

```sh
./silicon-mcp mount docs.json --tools-only
```

On Windows, start the shell from PowerShell.

```powershell
.\silicon-mcp.exe mount docs.json --tools-only
```

Inside the new shell, use the command name printed at startup. If `docs` already exists, Silicon MCP tries `docs1`, `docs2` and so on, leaving existing programs alone.

```sh
docs --help
docs search_openai_docs --help
docs search_openai_docs --query webhooks --limit 1
```

The first command lists the server’s tools. The second shows the search parameters. The third asks the server for one matching result. Type `exit` to remove the temporary commands. To use your own server, replace the `docs` key and its URL in the JSON file, or [configure a local program](#configure-a-session).

**Trust and access.** Mount only servers and start only child programs you trust. Server startup runs code or contacts an endpoint. Tool calls can change data. Processes inheriting the session environment can access its servers. Use `--tools-only` to skip resource and skill snapshots.

## Persistent installation and hot mounts

Run `./silicon-mcp setup` from the extracted folder (`.\silicon-mcp.exe setup` on Windows). This copies the manager to the current user's `.local/bin`. If that directory is outside PATH, use `setup --add-to-path` and open a new terminal. The flag updates the Windows user PATH or appends a line to the current user's zsh, bash or sh startup file. Plain setup and install leave shell profiles alone.

Only configurations you explicitly install are saved. The manager does not scan other apps or import their MCP credentials. It records the install-time working directory, server definitions, command aliases and which mounts should resume. Keep referenced programs and files in place. Use a separate config for each subset you wish to install. To keep the documentation server available across sessions, run the following in the extracted folder.

```sh
silicon-mcp install docs.json --tools-only
silicon-mcp installed --json
silicon-mcp list --json
docs search_openai_docs --query webhooks --limit 1
silicon-mcp unmount docs
silicon-mcp mount docs
silicon-mcp uninstall docs
```

- `install` also runs setup if needed. It reserves names against PATH, shell builtins and all installed entries, including unmounted ones. Use the alias shown by the command. A conflicting file that appears later is preserved. Uninstall and reinstall to choose a new alias.
- Each mounted server has its own portable worker, private snapshot and authenticated loopback connection. An open terminal or agent on the same PATH can use the new command immediately. After a process exit or reboot, a command invocation or `list` restarts enabled workers on demand. No login service is required. Calls in flight can be interrupted by an unmount or credential change. The manager never retries a tool call automatically.
- `unmount NAME` stops the worker and removes the command and files. `mount NAME` restores them. `uninstall NAME` also forgets its configuration and local credentials. Use the original, case-sensitive server name for management. Shell command caches may display old paths until `hash -r` or `rehash`.
- `installed --json` reports the registry without launching anything. Agents should read `list --json` for current mappings and tools. A temporary session's environment variables describe the original session only. Persistent mounts use the portable adapter on every OS. Temporary Linux FUSE mounts have their own lifetime.
- Use `--no-mount` to save a definition before signing in, and `--tools-only` to skip resource and skill snapshots. A failed install-time connection leaves the server registered and unmounted. Fix access and run `mount NAME`.
- The default private state directory is `~/.silicon-mcp`. To isolate a profile set `SILICON_MCP_HOME` to an absolute private directory. Its bin directory defaults to `$SILICON_MCP_HOME/bin`. You can override it with `SILICON_MCP_BIN`. Keep overrides consistent across calls. Other processes running as your user can invoke your installed commands.

## Credentials

Keep passwords and tokens out of configuration, program arguments and URLs. The registry stores the full launch configuration, including arguments, as ordinary JSON. An installed HTTP endpoint must have no embedded credentials, query or fragment. Use either the existing HTTPS `bearerTokenEnv` mechanism or managed credentials.

For an HTTP MCP named work that implements [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization), use the following commands.

```sh
silicon-mcp install work.json --no-mount
silicon-mcp auth login work
silicon-mcp auth status work
silicon-mcp mount work
```

The OAuth client reads protected resource and authorization server metadata for this endpoint. It uses a public client, a [loopback browser callback](https://www.rfc-editor.org/rfc/rfc8252#section-7.3), PKCE S256, a random state value and a resource indicator. HTTPS is required except for loopback testing. By default it requests dynamic client registration. For a pre-registered public client use `--client-id ID --port 8765` with redirect URI `http://127.0.0.1:8765/callback`. Pass `--scope 'read offline_access'` only when appropriate for that provider. With `--no-browser`, open the printed authorization link on the same machine. Confidential clients that require a client secret are unsupported.

Expiring tokens refresh on the next use, 15 seconds before expiry or later. Silicon MCP saves a rotated refresh token and reconnects before a new invocation. If a token is revoked early, sign in again. `auth revoke work` requests provider revocation if advertised, then clears the local credential and unmounts. `auth logout work` performs local cleanup only.

For a bearer token, pipe its value into `silicon-mcp auth token work`. For a local stdio program, pipe each required secret into `silicon-mcp auth env NAME VARIABLE`. The named worker passes stored variables to its own child. Other installed workers do not receive them. Programs still inherit ordinary environment variables from the initiating shell. Secret inputs are read from a pipe or redirected file. Status never prints saved values. Changing credentials restarts an active mount.

The vault encrypts records with AES-256-GCM. Each installation has a random wrapping key in macOS Keychain, Windows Credential Manager or Linux Secret Service (install libsecret-tools and unlock the keyring). Headless hosts can supply a persistent high-entropy 32-byte key in standard Base64 via `SILICON_MCP_VAULT_KEY` from a secret manager **before** saving credentials. Keep the same key for later use. Loss of the key requires a new sign-in. The CLI fails if the chosen backend is unavailable.

## Build from source

Use recent stable Rust with the native platform build tools. Linux needs pkg-config and the OpenSSL development package. Building the Silicon package on its own excludes the Linux-only FUSE and virtio-fs drivers.

```sh
cargo build --locked --release -p silicon-mcp
./target/release/silicon-mcp mount examples/docs.json --tools-only
```

On Windows, use `.\target\release\silicon-mcp.exe`. Run `python3 scripts/bundle.py macos target/release` from the repository root to package a macOS binary. Use `windows`, `linux` or `linux-arm64` with the corresponding native build. Archives are written to `target/bundles`. The label selects the package name and does not cross-compile the binary.

## Configure a session

```json
{
  "mcpServers": {
    "local": { "command": "node", "args": ["./my-server.js"] },
    "docs": { "url": "https://developers.openai.com/mcp" }
  }
}
```

Use the executable's actual path. Relative programs and arguments resolve from your working directory. For stdio, use `command` and an optional string array `args`. For authenticated HTTPS endpoints, set `bearerTokenEnv` to the **name** of an environment variable. Both transports accept `resources`, an optional list of extra resource URIs. MCPFS reserves the argument `--server`. The config parser rejects duplicate server keys and unsupported settings.

- `silicon-mcp mount config.json` starts the default shell. Supply `-- PROGRAM ARGS...` to run an agent or any other process instead. On Windows you can pass `-- pwsh` to start PowerShell.
- Each server gets its own lowercased, shell-safe name. The launcher checks PATH, OS-specific builtins, names already assigned and repeated `--reserve NAME` values. It tries numbered suffixes starting at 1. In-memory aliases and functions that exist only in another shell cannot be inspected. Reserve them explicitly. PATH is checked at launch.
- The session prints the mapping on stderr. `SILICON_MCP_COMMANDS` contains a JSON map from server names to commands. `SILICON_MCP_MANIFEST` points to a JSON array containing the name, selected command, directory and tools. `silicon-mcp list --json` exposes the same rows. An agent can read that variable or command without parsing the startup message. Agents that scrub environment variables must retain PATH and the SILICON_MCP_* variables.
- Use `COMMAND --json`, `COMMAND --path` and `COMMAND TOOL --help` for discovery. Supply named options, a JSON object, or `-` for explicit stdin. Use `COMMAND -- TOOL` for a tool that collides with a local flag.
- The portable adapter uses the upstream Rust VFS for discovery, schemas, resources, live tool execution and session shutdown. It creates a temporary directory with executable links under each server's tools directory. The owning process serves requests over authenticated loopback. Resources and skills are local snapshots, limited to 64 MiB total. Unreadable entries are skipped with a warning. Restart to refresh them. Ordinary files are subject to host path limits and case sensitivity.
- For on-demand filesystem reads on Linux, build `cargo build --locked --release -p mcpfs-fusefs`, put that driver on PATH or set `MCPFS_DRIVER` to its absolute path, install fuse3 and use `mount config.json --fuse`. FUSE requires /dev/fuse. Use `silicon-mcp attach MOUNTPOINT` for an existing trusted named MCPFS mount, or add `--name NAME` for an unnamed single server. Attach never unmounts the original filesystem.

## Tests

From the project root after building the release binary, run `python3 tests/test_apps.py -v`, `python3 tests/test_path.py -v` and `python3 tests/test_installed.py -v`. The second suite exercises isolated installations and a local OAuth provider. Set MCPFS_DRIVER on Linux to include the FUSE mount test. Use `cargo test --locked --workspace` on Linux, `cargo test --locked -p silicon-mcp -p mcpfs-vfs` on macOS or `cargo test --locked -p silicon-mcp` on Windows. Some upstream tests execute /bin/bash directly. Native CI jobs for Ubuntu, macOS and Windows are in [.github/workflows/native.yml](.github/workflows/native.yml).

## License

Silicon MCP and OpenAI MCPFS use the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) and the [original MCPFS guide](MCPFS.md) for upstream attribution and filesystem documentation.
