// An installed server has an independent MCP lifetime. The registry lock
// serializes changes, never the actual tool calls or browser consent.
use super::{config::Spec, *};
use serde_json::json;
use std::{fs::File, io::Write, process::Stdio, thread, time::Instant};

#[derive(Serialize, Deserialize)]
struct Entry {
    id: String,
    spec: Spec,
    cwd: PathBuf,
    command: String,
    enabled: bool,
    tools_only: bool,
}
#[derive(Serialize, Deserialize)]
pub struct Live {
    pub row: Row,
    pub endpoint: String,
    expires: Option<u64>,
}
#[derive(Serialize, Deserialize)]
struct Start {
    dir: PathBuf,
    name: String,
    spec: Spec,
    alias: String,
    tools_only: bool,
    token: Option<String>,
    expires: Option<u64>,
}
struct Registry {
    home: PathBuf,
    bin: PathBuf,
    entries: BTreeMap<String, Entry>,
    _lock: File,
}

pub fn save(file: &Path, bytes: &[u8]) -> Result<()> {
    let mut temp = tempfile::NamedTempFile::new_in(file.parent().context("missing parent")?)?;
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    temp.persist(file)?;
    Ok(())
}
fn private(dir: &Path) -> Result<()> {
    let mut b = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        b.mode(0o700);
    }
    b.recursive(true).create(dir)?;
    ensure!(!dir.is_symlink(), "expected a private directory");
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let m = dir.metadata()?;
        ensure!(
            m.mode() & 0o077 == 0 && m.uid() == unsafe { libc::geteuid() },
            "use a private home directory (mode 0700)"
        );
    }
    Ok(())
}
fn location() -> Result<(PathBuf, PathBuf)> {
    let user = env::home_dir().context("no home directory")?;
    let custom = env::var_os("SILICON_MCP_HOME").map(PathBuf::from);
    let bin = env::var_os("SILICON_MCP_BIN")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            custom
                .as_ref()
                .map_or_else(|| user.join(".local/bin"), |h| h.join("bin"))
        });
    let home = custom.unwrap_or_else(|| user.join(".silicon-mcp"));
    ensure!(
        home.is_absolute() && bin.is_absolute(),
        "use absolute paths for SILICON_MCP_HOME and SILICON_MCP_BIN"
    );
    Ok((home, bin))
}
fn locked(file: &Path) -> Result<File> {
    let f = File::options()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(file)?;
    f.lock()?;
    Ok(f)
}
fn busy(dir: &Path) -> Result<bool> {
    if !dir.join("lease").exists() {
        return Ok(false);
    }
    let f = File::options()
        .read(true)
        .write(true)
        .open(dir.join("lease"))?;
    match f.try_lock() {
        Ok(()) => Ok(false),
        Err(std::fs::TryLockError::WouldBlock) => Ok(true),
        Err(e) => Err(e.into()),
    }
}
fn live(dir: &Path) -> Result<Option<Live>> {
    if busy(dir)? && dir.join("ready").exists() {
        return Ok(Some(serde_json::from_slice(&fs::read(dir.join("ready"))?)?));
    }
    Ok(None)
}
fn stop(dir: &Path) -> Result<()> {
    if !dir.exists() {
        return Ok(());
    }
    if dir.join("run").exists() {
        fs::remove_file(dir.join("run"))?;
    }
    let until = Instant::now() + Duration::from_secs(25);
    while busy(dir)? {
        ensure!(Instant::now() < until, "worker shutdown timed out");
        thread::sleep(Duration::from_millis(30));
    }
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[cfg(windows)]
fn isolate_worker_pipes() -> Result<()> {
    use std::io::{self, stderr, stdin, stdout};
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::{
        Foundation::{HANDLE_FLAG_INHERIT, SetHandleInformation},
        Storage::FileSystem::{FILE_TYPE_PIPE, GetFileType},
    };

    // CreateProcess can inherit the manager's redirected handles in addition
    // to the worker's explicit stdio. An extra writer keeps a caller reading
    // captured output blocked until the long-lived worker exits.
    for handle in [
        stdin().as_raw_handle(),
        stdout().as_raw_handle(),
        stderr().as_raw_handle(),
    ] {
        // SAFETY: these are borrowed standard handles. Only change the inherit
        // bit on pipes in this process. The worker gets a separate input pipe.
        unsafe {
            if GetFileType(handle) == FILE_TYPE_PIPE
                && SetHandleInformation(handle, HANDLE_FLAG_INHERIT, 0) == 0
            {
                return Err(io::Error::last_os_error()).context("isolating worker pipes");
            }
        }
    }
    Ok(())
}

impl Registry {
    fn open() -> Result<Self> {
        let (home, bin) = location()?;
        private(&home)?;
        let lock = locked(&home.join("lock"))?;
        let file = home.join("registry.json");
        let entries = if file.exists() {
            serde_json::from_slice(&fs::read(file)?)?
        } else {
            BTreeMap::new()
        };
        if home.join("bin-path").exists() {
            ensure!(
                serde_json::from_slice::<PathBuf>(&fs::read(home.join("bin-path"))?)? == bin,
                "SILICON_MCP_BIN differs from installed directory"
            );
        }
        Ok(Self {
            home,
            bin,
            entries,
            _lock: lock,
        })
    }
    fn commit(&self) -> Result<()> {
        save(
            &self.home.join("registry.json"),
            &serde_json::to_vec_pretty(&self.entries)?,
        )
    }
    fn exe(&self) -> PathBuf {
        self.bin.join(program_name("silicon-mcp"))
    }
    fn setup(&self) -> Result<()> {
        fs::create_dir_all(&self.bin)?;
        let exe = self.exe();
        let source = env::current_exe()?;
        let receipt = self.home.join("bin-path");
        if !exe.try_exists()? {
            let temp = tempfile::NamedTempFile::new_in(&self.bin)?;
            fs::copy(&source, temp.path())?;
            temp.persist_noclobber(&exe)?;
        } else if !same_file::is_same_file(&source, &exe)? {
            ensure!(
                receipt.exists() && std::fs::read(source)? == std::fs::read(&exe)?,
                "another silicon-mcp binary already exists at {}",
                exe.display()
            );
        }
        save(&receipt, &serde_json::to_vec(&self.bin)?)?;
        self.commit()?;
        if !env::split_paths(&env::var_os("PATH").unwrap_or_default()).any(|p| p == self.bin) {
            eprintln!(
                "Command directory {} is outside PATH. Use setup --add-to-path to persist it.",
                self.bin.display()
            );
        }
        Ok(())
    }
    fn dir(&self, e: &Entry) -> PathBuf {
        self.home.join(format!("mount-{}", e.id))
    }
    fn alias(&self, e: &Entry) -> PathBuf {
        self.bin.join(program_name(&e.command))
    }
    fn owned(&self, e: &Entry) -> bool {
        let dest = self.alias(e);
        #[cfg(unix)]
        {
            fs::read_link(dest).ok().as_ref() == Some(&self.exe())
        }
        #[cfg(windows)]
        {
            !dest.is_symlink()
                && dest.is_file()
                && matches!(
                    (fs::read(dest), fs::read(self.exe())), (Ok(a), Ok(b)) if a == b
                )
        }
    }
    fn disable(&mut self, name: &str) -> Result<()> {
        let e = self
            .entries
            .get_mut(name)
            .context("unknown installed server")?;
        e.enabled = false;
        self.commit()?;
        let e = &self.entries[name];
        stop(&self.dir(e))?;
        if self.owned(e) {
            fs::remove_file(self.alias(e)).context("removing installed command")?;
        }
        Ok(())
    }
    fn launch(&self, name: &str) -> Result<Live> {
        let e = &self.entries[name];
        let dir = self.dir(e);
        if let Some(info) = live(&dir)?
            && !auth::due(info.expires)
        {
            return Ok(info);
        }
        stop(&dir)?;
        let auth::Access {
            token,
            expires,
            env,
        } = auth::access(&self.home, &e.id)?;
        ensure!(
            env.is_empty() || e.spec.url.is_none(),
            "unexpected stdio credential"
        );
        private(&dir)?;
        File::create_new(dir.join("run"))?;
        let mut cmd = Command::new(self.exe());
        cmd.arg("__worker")
            .current_dir(&e.cwd)
            .env_remove(META)
            .env_remove(ENDPOINT)
            .env_remove("SILICON_MCP_COMMANDS")
            .env_remove(vault::KEY)
            .envs(env)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        for item in self.entries.values() {
            if let Some(key) = &item.spec.bearer_token_env
                && Some(key) != e.spec.bearer_token_env.as_ref()
            {
                cmd.env_remove(key);
            }
        }
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            // Run in a new session so closing the installing terminal is safe.
            unsafe {
                cmd.pre_exec(|| {
                    if libc::setsid() < 0 {
                        Err(std::io::Error::last_os_error())
                    } else {
                        Ok(())
                    }
                });
            }
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            isolate_worker_pipes()?;
            cmd.creation_flags(0x08000200);
        }
        let mut child = cmd.spawn().context("starting installed worker")?;
        let start = Start {
            dir: dir.clone(),
            name: name.into(),
            spec: e.spec.clone(),
            alias: e.command.clone(),
            tools_only: e.tools_only,
            token,
            expires,
        };
        let result = (|| {
            let mut pipe = child.stdin.take().context("worker pipe")?;
            pipe.write_all(&serde_json::to_vec(&start)?)?;
            drop(pipe);
            let until = Instant::now() + Duration::from_secs(60);
            while Instant::now() < until {
                if let Some(info) = live(&dir)? {
                    return Ok(info);
                }
                if child.try_wait()?.is_some() {
                    bail!(
                        "cannot mount {name:?}. Check server command, working directory and authentication"
                    )
                }
                thread::sleep(Duration::from_millis(25));
            }
            bail!("mount timed out")
        })();
        if result.is_err() {
            let _ = child.kill();
            let _ = child.wait();
            let _ = stop(&dir);
        }
        result
    }
    fn enable(&mut self, name: &str) -> Result<Live> {
        let e = self.entries.get(name).context("unknown installed server")?;
        let alias = self.alias(e);
        if !self.owned(e) {
            let paths =
                env::split_paths(&env::var_os("PATH").unwrap_or_default()).collect::<Vec<_>>();
            ensure!(
                !alias.is_symlink() && !alias.exists() && !taken(&e.command, &paths),
                "assigned command now occupied: {}",
                e.command
            );
            #[cfg(unix)]
            link(&self.exe(), &alias)?;
            // NT denies unlinking any hard link of a running executable.
            // Give each alias its own image, independent of the active worker.
            #[cfg(windows)]
            {
                let temp = tempfile::NamedTempFile::new_in(&self.bin)?;
                fs::copy(self.exe(), temp.path())?;
                temp.persist_noclobber(&alias)?;
            }
        }
        match self.launch(name) {
            Ok(info) => {
                self.entries.get_mut(name).unwrap().enabled = true;
                self.commit()?;
                Ok(info)
            }
            Err(err) => {
                self.disable(name)?;
                Err(err)
            }
        }
    }
    fn install(&mut self, args: &[String]) -> Result<()> {
        let mut used: HashSet<_> = RESERVED
            .split_whitespace()
            .map(String::from)
            .chain(self.entries.values().map(|e| e.command.clone()))
            .collect();
        let mut options = args.iter();
        let file = options.next().context("missing CONFIG")?;
        let (mut mount, mut tools_only) = (true, false);
        while let Some(opt) = options.next() {
            match opt.as_str() {
                "--reserve" => {
                    used.insert(
                        options
                            .next()
                            .context("missing reservation")?
                            .to_ascii_lowercase(),
                    );
                }
                "--no-mount" => mount = false,
                "--tools-only" => tools_only = true,
                _ => bail!("{USAGE}"),
            }
        }
        let specs = config::load(Path::new(file))?;
        let (args, _) = config::build(specs.clone(), &self.home)?;
        parse_mount(&args)?;
        for (name, spec) in &specs {
            ensure!(
                !self.entries.contains_key(name),
                "{name:?} is already installed"
            );
            if let Some(url) = &spec.url {
                let u = url::Url::parse(url)?;
                ensure!(
                    u.username().is_empty()
                        && u.password().is_none()
                        && u.fragment().is_none()
                        && u.query().is_none(),
                    "installed URLs must omit credentials, fragments and queries"
                );
            }
        }
        self.setup()?;
        let mut paths =
            env::split_paths(&env::var_os("PATH").unwrap_or_default()).collect::<Vec<_>>();
        paths.push(self.bin.clone());
        for item in fs::read_dir(&self.bin)? {
            let s = item?.file_name().to_string_lossy().to_ascii_lowercase();
            used.insert(s.strip_suffix(env::consts::EXE_SUFFIX).unwrap_or(&s).into());
        }
        let mut names = vec![];
        for (name, spec) in specs {
            let command = allocate(&name, &mut used, &paths);
            let id = auth::random()?;
            let cwd = env::current_dir()?;
            names.push(name.clone());
            self.entries.insert(
                name,
                Entry {
                    id,
                    spec,
                    cwd,
                    command,
                    tools_only,
                    enabled: false,
                },
            );
        }
        self.commit()?;
        let mut failures = vec![];
        for name in names {
            if mount {
                match self.enable(&name) {
                    Ok(l) => println!("{}", describe(&l.row)),
                    Err(e) => failures.push(format!("{e:#}")),
                }
            } else {
                println!(
                    "{name:?} → {} (installed, unmounted)",
                    self.entries[&name].command
                )
            }
        }
        ensure!(
            failures.is_empty(),
            "Installed but unmounted: {}",
            failures.join(", ")
        );
        Ok(())
    }
}

pub fn active() -> Result<Vec<Row>> {
    if !location()?.0.join("registry.json").exists() {
        return Ok(vec![]);
    }
    let r = Registry::open()?;
    let mut rows = vec![];
    for (name, e) in &r.entries {
        if e.enabled {
            match r.launch(name) {
                Ok(info) => rows.push(info.row),
                Err(err) => eprintln!("Cannot resume {name:?}: {err}"),
            }
        }
    }
    Ok(rows)
}

pub fn resolve(name: &str, directory: Option<&Path>) -> Result<Live> {
    let r = Registry::open()?;
    for (key, e) in &r.entries {
        if !e.enabled {
            continue;
        }
        let matches = match directory {
            Some(parent) => live(&r.dir(e))?.is_some_and(|l| {
                l.row.path.join("tools").canonicalize().ok().as_deref() == Some(parent)
            }),
            None => e.command.eq_ignore_ascii_case(name),
        };
        if matches {
            return r.launch(key);
        }
    }
    bail!("unknown or unmounted MCP command")
}
pub fn manage(args: &[String]) -> Result<i32> {
    let mut r = Registry::open()?;
    match args[0].as_str() {
        "setup" if args.len() == 1 || (args.len() == 2 && args[1] == "--add-to-path") => {
            r.setup()?;
            if args.len() == 2 {
                add_to_path(&r.bin)?;
            }
            println!("Installed {}", r.exe().display());
        }
        "install" => r.install(&args[1..])?,
        "installed" => {
            let mut rows = vec![];
            for (name, e) in &r.entries {
                let mounted = e.enabled && busy(&r.dir(e))?;
                if args.get(1).is_some_and(|s| s == "--json") {
                    rows.push(json!({"server":name,"command":e.command,"enabled":e.enabled,"mounted":mounted}));
                } else {
                    println!(
                        "{name:?} → {} ({})",
                        e.command,
                        if mounted {
                            "mounted"
                        } else if e.enabled {
                            "on demand"
                        } else {
                            "unmounted"
                        }
                    );
                }
            }
            if args.get(1).is_some_and(|s| s == "--json") {
                println!("{}", serde_json::to_string_pretty(&rows)?);
            }
        }
        "mount" if args.len() == 2 => println!("{}", describe(&r.enable(&args[1])?.row)),
        "unmount" | "uninstall" if args.len() == 2 => {
            let name = &args[1];
            r.disable(name)?;
            if args[0] == "uninstall" {
                vault::clear(&r.home, &r.entries[name].id)?;
                r.entries.remove(name);
                r.commit()?;
                println!("Uninstalled {name:?}");
            } else {
                println!("Unmounted {name:?}")
            }
        }
        "auth" if args.len() >= 3 => {
            let name = &args[2];
            let e = r.entries.get(name).context("unknown installed server")?;
            let id = e.id.clone();
            let action = &args[1];
            ensure!(
                e.spec.bearer_token_env.is_none(),
                "remove bearerTokenEnv before enabling managed credentials"
            );
            let credential = match action.as_str() {
                "status" if args.len() == 3 => {
                    println!("{name:?} · {}", auth::status(&r.home, &id)?);
                    return Ok(0);
                }
                "logout" if args.len() == 3 => None,
                "revoke" if args.len() == 3 => {
                    auth::revoke(&r.home, &id)?;
                    None
                }
                "env" if args.len() == 4 => {
                    ensure!(e.spec.url.is_none(), "use auth token for HTTP");
                    drop(r);
                    let value = auth::variable(&args[3])?;
                    r = Registry::open()?;
                    let mut c = vault::read(&r.home, &id)?.unwrap_or_default();
                    c.env.insert(args[3].clone(), value);
                    Some(c)
                }
                "login" | "token" => {
                    let url = e.spec.url.clone().context("use auth env for stdio")?;
                    drop(r);
                    let result = auth::authorize(&url, action, &args[3..])?;
                    r = Registry::open()?;
                    result
                }
                _ => bail!("{USAGE}"),
            };
            let e = r.entries.get(name).context("server removed during login")?;
            ensure!(e.id == id, "installation changed during login");
            let enabled = e.enabled;
            if let Some(c) = credential {
                vault::write(&r.home, &id, &c)?;
                if enabled {
                    r.disable(name)?;
                    r.enable(name)?;
                }
                println!("{name:?} · {}", auth::status(&r.home, &id)?);
            } else {
                r.disable(name)?;
                vault::clear(&r.home, &id)?;
                if action == "revoke" {
                    println!("Issuer accepted revocation. Unmounted {name:?}");
                } else {
                    println!("Signed out locally and unmounted {name:?}");
                }
            }
        }
        _ => bail!("{USAGE}"),
    }
    Ok(0)
}
pub fn worker() -> Result<i32> {
    let start: Start = serde_json::from_reader(std::io::stdin().lock())?;
    let _lease = locked(&start.dir.join("lease"))?;
    let tree = start.dir.join("tree");
    fs::create_dir(&tree)?;
    let (args, mut roots) =
        config::build(BTreeMap::from([(start.name.clone(), start.spec)]), &tree)?;
    let (_, mut servers) = parse_mount(&args)?;
    if let Some(token) = start.token {
        servers[0].set_bearer(token)?;
    }
    let exe = env::current_exe()?;
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()?
        .block_on(async {
            let (vfs, sessions) = Vfs::connect(servers, &exe, None).await?;
            let result = async {
                #[cfg(windows)]
                let exe = {
                    let copy = start.dir.join("tools-launcher.exe");
                    fs::copy(&exe, &copy)?;
                    copy
                };
                let index = portable::project(&vfs, &mut roots, &exe, start.tools_only).await?;
                let mut tools = index
                    .keys()
                    .map(|(_, tool)| tool.clone())
                    .collect::<Vec<_>>();
                tools.sort();
                let (endpoint, worker) = portable::serve(vfs, index).await?;
                let row = Row {
                    server: start.name,
                    command: start.alias,
                    path: roots.remove(0).1,
                    tools,
                };
                save(
                    &start.dir.join("ready"),
                    &serde_json::to_vec(&Live {
                        row,
                        endpoint,
                        expires: start.expires,
                    })?,
                )?;
                while start.dir.join("run").exists() && !worker.is_finished() {
                    tokio::time::sleep(Duration::from_millis(60)).await;
                }
                worker.abort();
                Ok::<_, anyhow::Error>(())
            }
            .await;
            sessions.shutdown().await?;
            result?;
            Ok(0)
        })
}

pub fn known(name: &str) -> Result<bool> {
    Ok(
        location()?.0.join("registry.json").exists()
            && Registry::open()?.entries.contains_key(name),
    )
}

// Only an explicit setup flag may edit a shell profile or the user's PATH.
#[cfg(unix)]
fn add_to_path(bin: &Path) -> Result<()> {
    let home = env::home_dir().context("missing home")?;
    let shell = env::var("SHELL").unwrap_or_default();
    let profile = match Path::new(&shell).file_name().and_then(OsStr::to_str) {
        Some("zsh") => home.join(".zshrc"),
        Some("bash") => home.join(".bashrc"),
        Some("sh" | "dash") | None => home.join(".profile"),
        _ => bail!("add {} to this shell's PATH manually", bin.display()),
    };
    let path = bin.to_str().context("PATH must be UTF-8")?;
    ensure!(
        !path.contains([':', '\n', '\r']),
        "invalid command directory"
    );
    let value = path.replace('\'', "'\\''");
    let line = format!("export PATH=\"$PATH\":'{value}' # Silicon MCP");
    ensure!(
        !profile.is_symlink(),
        "profile is a link, add {} manually",
        bin.display()
    );
    if !profile.try_exists()? || !fs::read_to_string(&profile)?.lines().any(|s| s == line) {
        writeln!(
            File::options().create(true).append(true).open(&profile)?,
            "\n{line}"
        )?;
    }
    println!("Open a new shell to use {}", profile.display());
    Ok(())
}
#[cfg(windows)]
fn add_to_path(bin: &Path) -> Result<()> {
    ensure!(
        !bin.to_string_lossy().contains(';'),
        "invalid command directory"
    );
    let command = r#"
$ErrorActionPreference = 'Stop'
$current = [Environment]::GetEnvironmentVariable('Path', 'User')
$bin = $env:SILICON_MCP_NEW_BIN
if (($current -split ';') -notcontains $bin) {
    $next = (@($current, $bin) | Where-Object { $_ }) -join ';'
    [Environment]::SetEnvironmentVariable('Path', $next, 'User')
}"#;
    let powershell =
        PathBuf::from(env::var_os("SystemRoot").context("missing Windows system root")?)
            .join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let status = Command::new(powershell)
        .env("SILICON_MCP_NEW_BIN", bin)
        .args(["-NoProfile", "-NonInteractive", "-Command", command])
        .status()?;
    ensure!(status.success(), "could not update user PATH");
    println!("Open a new terminal to use the updated user PATH.");
    Ok(())
}
