mod auth;
mod config;
mod portable;
mod registry;
mod vault;

use anyhow::{Context, Result, bail, ensure};
use config::Roots;
use mcpfs_vfs::{Vfs, parse_mount};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    env,
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    process::{Command, ExitCode},
    time::Duration,
};

const USAGE: &str = "silicon-mcp setup [--add-to-path]
silicon-mcp install CONFIG [--no-mount] [--tools-only] [--reserve NAME]...
silicon-mcp mount NAME | unmount NAME | uninstall NAME | installed [--json]
silicon-mcp auth login NAME [--client-id ID] [--scope SCOPE] [--port N] [--no-browser]
silicon-mcp auth token NAME < TOKEN_FILE
silicon-mcp auth env NAME VARIABLE < SECRET_FILE
silicon-mcp auth status NAME | auth logout NAME | auth revoke NAME
silicon-mcp mount CONFIG [--tools-only | --fuse] [--reserve NAME]... [-- PROGRAM ARGS...]
silicon-mcp attach MOUNTPOINT [--name NAME] [--reserve NAME]... [-- PROGRAM ARGS...]
silicon-mcp list [--json]
silicon-mcp accounts --json
silicon-mcp login status --json
silicon-mcp --version

Silicon MCP runs locally without a Silicon Accounts login.
Use auth status NAME to check the credentials for an individual server.

Mount starts native MCPFS sessions with local file snapshots. --fuse uses Linux FUSE.
Attach uses an existing trusted MCPFS directory. Without a program, opens a shell.
Inside the session run COMMAND --help, COMMAND TOOL --help or COMMAND --path.";
const META: &str = "SILICON_MCP_MANIFEST";
const ENDPOINT: &str = "SILICON_MCP_ENDPOINT";
const RESERVED: &str = "silicon-mcp if then else elif fi case esac for select while until do done in function time coproc repeat foreach end always nocorrect command source alias unalias cd pushd popd dirs export set unset shopt local declare typeset readonly eval exec exit return break continue shift read getopts wait jobs fg bg disown trap kill umask ulimit type which whence hash rehash history fc let bind builtin enable help mapfile readarray compgen complete compopt logout suspend caller times test printf true false pwd echo print zmodload autoload functions setopt unsetopt emulate";

#[derive(Serialize, Deserialize)]
struct Row {
    server: String,
    command: String,
    path: PathBuf,
    tools: Vec<String>,
}

fn program_name(name: &str) -> String {
    format!("{name}{}", env::consts::EXE_SUFFIX)
}

fn link(exe: &Path, dest: &Path) -> Result<()> {
    #[cfg(unix)]
    std::os::unix::fs::symlink(exe, dest)?;
    #[cfg(windows)]
    if let Err(err) = fs::hard_link(exe, dest) {
        ensure!(!dest.exists(), "duplicate command at {}", dest.display());
        fs::copy(exe, dest).with_context(|| format!("hard link failed: {err}"))?;
    }
    Ok(())
}

fn executable(path: &Path) -> bool {
    let Ok(meta) = path.metadata() else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        meta.permissions().mode() & 0o111 != 0
    }
    #[cfg(windows)]
    {
        true
    }
}

fn taken(name: &str, dirs: &[PathBuf]) -> bool {
    #[cfg(windows)]
    {
        let suffixes = env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into());
        if "assoc break call chdir cls color copy date del dir erase goto md mkdir mklink move path pause prompt rd ren rename rmdir start title ver verify vol cat ls cp mv rm ps get curl wget diff sleep sort where write sc tee select sl gc".split_whitespace().any(|s|s==name)
            || dirs.iter().any(|d|suffixes.split(';').chain([".ps1",".exe"]).any(|ext|executable(&d.join(format!("{name}{ext}"))))) {return true}
    }
    dirs.iter().any(|dir| executable(&dir.join(name)))
}

fn allocate(name: &str, used: &mut HashSet<String>, dirs: &[PathBuf]) -> String {
    let mut base = String::new();
    for c in name.to_ascii_lowercase().chars().take(96) {
        if c.is_ascii_alphanumeric() || c == '_' || (c == '.' && !base.is_empty()) {
            base.push(c)
        } else if !base.is_empty() && !base.ends_with('-') {
            base.push('-')
        }
    }
    let base = base.trim_matches(['.', '-']);
    let base = if base.is_empty() { "mcp" } else { base };
    let mut candidate = base.to_owned();
    let mut n = 0;
    while used.contains(&candidate) || portable::device(&candidate) || taken(&candidate, dirs) {
        n += 1;
        candidate = format!("{base}{n}");
        if portable::device(&candidate) {
            candidate = format!("mcp-{candidate}")
        }
    }
    used.insert(candidate.clone());
    candidate
}

fn describe(row: &Row) -> String {
    format!(
        "{:?} → {}  ({} tools)  {}",
        row.server,
        row.command,
        row.tools.len(),
        row.path.display()
    )
}

async fn session(
    dir: &Path,
    roots: Roots,
    program: &[String],
    mut used: HashSet<String>,
    endpoint: Option<String>,
) -> Result<i32> {
    let bin = dir.join("bin");
    fs::create_dir(&bin)?;
    let mut paths: Vec<_> = env::split_paths(&env::var_os("PATH").unwrap_or_default()).collect();
    let exe = env::current_exe()?;
    link(&exe, &bin.join(program_name("silicon-mcp")))?;
    used.extend(RESERVED.split_whitespace().map(String::from));
    let mut rows = vec![];
    for (server, path) in roots {
        ensure!(path.is_dir(), "missing server directory {}", path.display());
        let command = allocate(&server, &mut used, &paths);
        let mut tools = vec![];
        if path.join("tools").is_dir() {
            for entry in fs::read_dir(path.join("tools"))? {
                let entry = entry?;
                if executable(&entry.path()) {
                    let name = entry.file_name().to_string_lossy().into_owned();
                    tools.push(
                        name.strip_suffix(env::consts::EXE_SUFFIX)
                            .unwrap_or(&name)
                            .to_owned(),
                    );
                }
            }
        }
        tools.sort();
        link(&exe, &bin.join(program_name(&command)))?;
        let row = Row {
            server,
            command,
            path,
            tools,
        };
        eprintln!("{}", describe(&row));
        rows.push(row);
    }
    let manifest = dir.join("commands.json");
    fs::write(&manifest, serde_json::to_vec_pretty(&rows)?)?;
    let map: BTreeMap<_, _> = rows.iter().map(|row| (&row.server, &row.command)).collect();
    eprintln!("Use COMMAND --help or silicon-mcp list --json");
    paths.push(bin);
    let shell = if cfg!(windows) {
        env::var("COMSPEC").unwrap_or_else(|_| "cmd.exe".into())
    } else {
        env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into())
    };
    let mut child = tokio::process::Command::new(program.first().unwrap_or(&shell));
    child
        .args(program.iter().skip(1))
        .env("PATH", env::join_paths(paths)?)
        .env(META, manifest)
        .env("SILICON_MCP_COMMANDS", serde_json::to_string(&map)?);
    if let Some(addr) = endpoint {
        child.env(ENDPOINT, addr);
    } else {
        child.env_remove(ENDPOINT);
    }
    // Keep the owner alive long enough to unmount FUSE and remove the
    // private command directory on interruption, including Ctrl+C on Windows.
    let mut running = child
        .kill_on_drop(true)
        .spawn()
        .context("starting session command")?;
    let termination = async {
        #[cfg(unix)]
        {
            let mut signal =
                tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
            signal.recv().await;
        }
        #[cfg(windows)]
        std::future::pending::<()>().await;
        Ok::<_, std::io::Error>(())
    };
    tokio::select! {
        status = running.wait() => Ok(status?.code().unwrap_or(1)),
        interrupt = tokio::signal::ctrl_c() => {
            interrupt?;
            let _ = running.kill().await;
            Ok(130)
        },
        terminated = termination => {
            terminated?;
            let _ = running.kill().await;
            Ok(143)
        }
    }
}

fn rows() -> Result<Vec<Row>> {
    let manifest = env::var_os(META).context("no active Silicon MCP session")?;
    Ok(serde_json::from_slice(&fs::read(manifest)?)?)
}

fn help_requested(args: &[String]) -> bool {
    args.iter()
        .take_while(|s| s.as_str() != "--")
        .any(|s| s == "--help")
}

fn show_help(script: &[u8], command: &str, tool: &str) -> String {
    let text = String::from_utf8_lossy(script);
    let mut section = "";
    let mut lines = String::new();
    for line in text.lines().skip(1).take_while(|s| s.starts_with('#')) {
        let s = line.trim_start_matches('#').strip_prefix(' ').unwrap_or("");
        if !s.is_empty() && !s.starts_with(' ') {
            section = s
        }
        if (section == "SYNOPSIS" || section == "NAME") && s.starts_with("  ") {
            lines.push_str(&format!("  {command} {tool}"));
            if section == "SYNOPSIS"
                && let Some((_, opts)) = s.trim_start().split_once(' ')
            {
                lines.push(' ');
                lines.push_str(opts);
            }
        } else {
            lines.push_str(s)
        }
        lines.push('\n');
    }
    let required = lines
        .lines()
        .filter_map(|line| {
            let (name, kind) = line.strip_prefix("  --")?.split_once(" (required)  ")?;
            Some(format!("--{name} {}", kind.to_ascii_uppercase()))
        })
        .collect::<Vec<_>>();
    if !required.is_empty() {
        let usage = format!("  {command} {tool} [--pretty] TOOL_OPTIONS");
        lines = lines.replace(
            &usage,
            &format!("  {command} {tool} {} [OPTIONS]", required.join(" ")),
        );
    }
    lines
}

fn dispatch(invoked: &Path, name: &str, args: &[String]) -> Result<i32> {
    let entries = if env::var_os(META).is_some() {
        rows()?
    } else {
        vec![]
    };
    let direct = invoked.parent().is_some_and(|d| d.ends_with("tools"));
    let directory = if direct {
        Some(invoked.parent().unwrap().canonicalize()?)
    } else {
        None
    };
    let local = entries.iter().find(|row| match &directory {
        Some(parent) => row.path.join("tools").canonicalize().ok().as_ref() == Some(parent),
        None => row.command == name,
    });
    let installed;
    let (row, endpoint) = if let Some(row) = local {
        (row, env::var(ENDPOINT).ok())
    } else {
        installed = registry::resolve(name, directory.as_deref())?;
        (&installed.row, Some(installed.endpoint))
    };
    let (tool, rest) = if direct {
        (name, args)
    } else {
        match args.first().map(String::as_str) {
            None | Some("-h" | "--help") => {
                println!(
                    "{} TOOL [--field VALUE ... | JSON]\n{}",
                    row.command,
                    row.tools.join("\n")
                );
                return Ok(0);
            }
            Some("--path") => {
                println!("{}", row.path.display());
                return Ok(0);
            }
            Some("--json") => {
                println!("{}", serde_json::to_string(&row)?);
                return Ok(0);
            }
            _ => {}
        }
        let args = if args[0] == "--" { &args[1..] } else { args };
        let (tool, rest) = args.split_first().context("expected tool name")?;
        (tool.as_str(), rest)
    };
    if tool.is_empty() || matches!(tool, "." | "..") || tool.contains(['/', '\\']) {
        eprintln!("expected one tool filename");
        return Ok(2);
    }
    if !row.tools.iter().any(|s| s == tool) {
        eprintln!("Unknown tool. Run with --help.");
        return Ok(127);
    }
    if let Some(endpoint) = endpoint {
        return portable::client(&endpoint, row, tool, rest);
    }
    let path = row.path.join("tools").join(tool);
    if help_requested(rest) {
        let script = fs::read(&path)?;
        if script.starts_with(b"#!/bin/bash\n# ") {
            print!("{}", show_help(&script, &row.command, tool));
            return Ok(0);
        }
    }
    Ok(Command::new(path).args(rest).status()?.code().unwrap_or(1))
}

async fn fuse(
    dir: &Path,
    args: Vec<std::ffi::OsString>,
    roots: Roots,
    program: &[String],
    used: HashSet<String>,
) -> Result<i32> {
    ensure!(
        cfg!(target_os = "linux"),
        "--fuse requires Linux. Omit it for native sessions."
    );
    let driver = env::var_os("MCPFS_DRIVER").unwrap_or_else(|| "mcpfs-fusefs".into());
    let mut child = Command::new(driver)
        .arg("mount")
        .args(&args)
        .stdin(std::process::Stdio::null())
        .spawn()?;
    let mount = Path::new(&args[0]);
    let result = async {
        for _ in 0..2400 {
            if let Some(status) = child.try_wait()? {
                bail!("MCPFS exited: {status}")
            }
            if mount.join("search").exists() {
                return session(dir, roots, program, used, None).await;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        bail!("FUSE mount timed out")
    }
    .await;
    if child.try_wait()?.is_none() {
        let _ = Command::new("fusermount3")
            .args(["-uz", "--"])
            .arg(mount)
            .status();
        for _ in 0..80 {
            if child.try_wait()?.is_some() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = child.kill();
        child.wait()?;
    }
    result
}

fn run() -> Result<i32> {
    let args: Vec<_> = env::args().collect();
    let invoked = Path::new(&args[0]);
    let raw = invoked
        .file_name()
        .and_then(OsStr::to_str)
        .context("no command name")?;
    let name = raw.strip_suffix(env::consts::EXE_SUFFIX).unwrap_or(raw);
    let args = &args[1..];
    if !name.eq_ignore_ascii_case("silicon-mcp")
        || invoked.parent().is_some_and(|p| p.ends_with("tools"))
    {
        return dispatch(invoked, name, args);
    }
    match args.first().map(String::as_str) {
        None | Some("--help" | "-h") => {
            println!("{USAGE}");
            return Ok(0);
        }
        Some("--version" | "-V") => {
            println!("silicon-mcp {}", env!("CARGO_PKG_VERSION"));
            return Ok(0);
        }
        Some("accounts") if args == ["accounts", "--json"] => {
            println!(
                "{}",
                serde_json::json!({
                    "app_id": env!("CARGO_PKG_NAME"),
                    "requires_login": false,
                    "authentication": "per_server"
                })
            );
            return Ok(0);
        }
        Some("login") if args == ["login", "status", "--json"] => {
            // Server credentials belong to each MCP provider. They never
            // establish a global Silicon Accounts session for the CLI.
            println!(
                "{}",
                serde_json::json!({
                    "app_id": env!("CARGO_PKG_NAME"),
                    "authenticated": false,
                    "account": null,
                    "requires_login": false
                })
            );
            return Ok(0);
        }
        Some("__worker") => return registry::worker(),
        Some("setup" | "install" | "installed" | "unmount" | "uninstall" | "auth") => {
            return registry::manage(args);
        }
        Some("mount")
            if args.len() == 2
                && (!Path::new(&args[1]).is_file() || registry::known(&args[1])?) =>
        {
            return registry::manage(args);
        }
        Some("list") => {
            let mut rows = if env::var_os(META).is_some() {
                rows()?
            } else {
                vec![]
            };
            rows.extend(registry::active()?);
            if args.get(1).is_some_and(|s| s == "--json") {
                println!("{}", serde_json::to_string_pretty(&rows)?)
            } else {
                for row in rows {
                    println!("{}", describe(&row))
                }
            }
            return Ok(0);
        }
        Some("mount" | "attach") if args.len() >= 2 => {}
        _ => bail!("{USAGE}"),
    }
    let attach = args[0] == "attach";
    let input = Path::new(&args[1]);
    let mut reserve = HashSet::new();
    let (mut name, mut tools_only, mut use_fuse) = (None, false, false);
    let mut options = args[2..].iter();
    while let Some(flag) = options.next() {
        match flag.as_str() {
            "--" => break,
            "--reserve" => {
                reserve.insert(options.next().context("missing name")?.to_ascii_lowercase());
            }
            "--name" if attach => name = Some(options.next().context("missing name")?.clone()),
            "--tools-only" if !attach => tools_only = true,
            "--fuse" if !attach => use_fuse = true,
            _ => bail!("{USAGE}"),
        }
    }
    let program = options.as_slice();
    let temp = tempfile::Builder::new().prefix("silicon-mcp-").tempdir()?;
    let dir = std::path::absolute(temp.path())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))?;
    }
    if attach {
        return tokio::runtime::Runtime::new()?.block_on(session(
            &dir,
            config::attached(input, name)?,
            program,
            reserve,
            None,
        ));
    }
    let mount = dir.join("mcp");
    fs::create_dir(&mount)?;
    let (args, mut roots) = config::parse(input, &mount)?;
    if use_fuse {
        ensure!(!tools_only, "--tools-only applies to portable sessions");
        return tokio::runtime::Runtime::new()?.block_on(fuse(&dir, args, roots, program, reserve));
    }
    let (_, servers) = parse_mount(&args)?;
    tokio::runtime::Runtime::new()?.block_on(async {
        let exe = env::current_exe()?;
        let (vfs, sessions) = Vfs::connect(servers, &exe, None).await?;
        let result = async {
            let index = portable::project(&vfs, &mut roots, &exe, tools_only).await?;
            let (endpoint, worker) = portable::serve(vfs, index).await?;
            let status = session(&dir, roots, program, reserve, Some(endpoint)).await;
            worker.abort();
            status
        }
        .await;
        sessions.shutdown().await?;
        result
    })
}

fn main() -> ExitCode {
    match run() {
        Ok(code) => ExitCode::from(code as u8),
        Err(error) => {
            eprintln!("silicon-mcp: {error:#}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use mcpfs_vfs::{native_input, server_directory};
    use serde_json::json;

    #[test]
    fn reserved_names_and_normalization_collisions() {
        let mut used = HashSet::from(["gmail".to_owned(), "gmail1".to_owned()]);
        assert_eq!(allocate("Gmail", &mut used, &[]), "gmail2");
        assert_eq!(allocate("Sales / Team", &mut used, &[]), "sales-team");
        assert_eq!(allocate("sales-team", &mut used, &[]), "sales-team1");
        assert_eq!(allocate("...", &mut used, &[]), "mcp");
        assert!(!portable::device(&allocate("COM1.txt", &mut used, &[])));
        assert_eq!(server_directory("search"), "~server-search");
        assert_eq!(server_directory("a/~.☀"), "a%2F%7E.%E2%98%80");
        assert!(server_directory(&"x".repeat(300)).starts_with("~sha256-"));
    }

    #[test]
    fn named_options_retain_schema_types_and_allow_escaped_flags() {
        let schema = json!({"type":"object","additionalProperties":false,"properties":{
            "value":{"type":"string"},"count":{"type":"integer"},"enabled":{"type":"boolean"},"pretty":{"type":"string"}
        }});
        let args = [
            "--pretty",
            "--count=5",
            "--value",
            "007",
            "--enabled",
            "--",
            "--pretty=--literal",
        ]
        .map(String::from);
        let (value, pretty) = native_input(&schema, &args, b"").unwrap();
        assert!(pretty);
        assert_eq!(
            serde_json::Value::Object(value),
            json!({"count":5,"enabled":true,"value":"007","pretty":"--literal"})
        );
        for bad in [
            ["--count", "abc"],
            ["--unknown", "x"],
            ["--count=1", "--count=2"],
            ["--value", "--count"],
        ] {
            assert!(native_input(&schema, &bad.map(String::from), b"").is_err());
        }
        assert!(native_input(&schema, &["-".into()], b"[]").is_err());
    }

    #[test]
    fn synopsis_has_alias_and_required_option() {
        let script = b"#!/bin/bash\n# NAME\n#   find\n# SYNOPSIS\n#   find [--pretty] TOOL_OPTIONS\n# INPUT SCHEMA\n#   --key (required)  string\n\nexit 0";
        let help = show_help(script, "docs2", "find");
        assert!(help.contains("docs2 find --key STRING"));
        assert!(!help.contains("exit 0"));
    }
}
