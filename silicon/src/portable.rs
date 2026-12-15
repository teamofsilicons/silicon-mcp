// Portable adapter. The parent owns all MCP sessions and accepts requests only
// from clients holding this session's random capability. No remote shell input.
use anyhow::{Context, Result, anyhow, ensure};
use mcpfs_vfs::{FileKind, MAX_TOOL_INPUT, ROOT, ToolStatus, Vfs, native_input};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    ffi::OsStr,
    fs,
    io::{self, IsTerminal, Read, Write},
    net::TcpStream,
    path::Path,
    sync::Arc,
    time::Duration,
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

use super::{config::Roots, link, program_name, show_help};

type Index = HashMap<(String, String), u64>;
const LIMIT: usize = 64 * 1024 * 1024;
const WIRE: u64 = (MAX_TOOL_INPUT * 6 + 65536) as u64;

fn fs_error(err: mcpfs_vfs::FsError) -> anyhow::Error {
    anyhow!("MCPFS: {err:?}")
}

async fn read(vfs: &Vfs, ino: u64, budget: usize) -> Result<Vec<u8>> {
    let fh = vfs.open(ino).await.map_err(fs_error)?.fh;
    let result = vfs.read(ino, fh, 0, (budget + 1) as u32);
    vfs.release(ino, fh);
    let bytes = result.map_err(fs_error)?;
    ensure!(
        bytes.as_ref().len() <= budget,
        "snapshot exceeds 64 MiB, try --tools-only"
    );
    Ok(bytes.as_ref().to_vec())
}

// Avoid device names and trailing dots on Windows even on a non-Windows host.
pub fn device(name: &str) -> bool {
    let base = name.split('.').next().unwrap_or("").to_ascii_lowercase();
    matches!(base.as_str(), "con" | "prn" | "aux" | "nul")
        || (base.len() == 4
            && (base.starts_with("com") || base.starts_with("lpt"))
            && base.as_bytes()[3].is_ascii_digit())
}

fn safe(name: &str) -> String {
    if device(name) || name.ends_with('.') {
        format!("~file-{name}~")
    } else {
        name.into()
    }
}

pub async fn project(vfs: &Vfs, roots: &mut Roots, exe: &Path, tools_only: bool) -> Result<Index> {
    let mut index = HashMap::new();
    let mut budget = LIMIT;
    for (server, path) in roots {
        let ino = vfs
            .lookup(ROOT, path.file_name().context("missing name")?)
            .map_err(fs_error)?
            .ino;
        path.set_file_name(safe(&path.file_name().unwrap().to_string_lossy()));
        if path.exists() {
            path.set_file_name(format!("~server-{}", index.len()));
            while path.exists() {
                let mut next = path.as_os_str().to_owned();
                next.push("_");
                *path = next.into();
            }
        }
        fs::create_dir(&*path)?;
        let mut stack = vec![(ino, path.clone())];
        while let Some((dir, folder)) = stack.pop() {
            for item in vfs.readdir(dir, 2).map_err(fs_error)? {
                let name = safe(item.name);
                let dest = folder.join(&name);
                if item.kind == FileKind::Directory {
                    if tools_only && folder == *path && name != "tools" {
                        continue;
                    }
                    fs::create_dir(&dest)?;
                    stack.push((item.ino, dest));
                } else if folder == path.join("tools") {
                    link(exe, &folder.join(program_name(&name)))?;
                    index.insert((server.clone(), name), item.ino);
                } else {
                    let bytes = match read(vfs, item.ino, budget).await {
                        Ok(bytes) => bytes,
                        Err(err) => {
                            eprintln!("Skipped {}: {err}", dest.display());
                            continue;
                        }
                    };
                    budget -= bytes.len();
                    fs::File::create_new(&dest)?.write_all(&bytes)?;
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::PermissionsExt;
                        fs::set_permissions(&dest, fs::Permissions::from_mode(0o400))?;
                    }
                }
            }
        }
    }
    Ok(index)
}

async fn invoke(vfs: &Vfs, index: &Index, data: &[u8]) -> Result<(bool, Vec<u8>)> {
    let (server, command, tool, args, stdin): (String, String, String, Vec<String>, String) =
        serde_json::from_slice(data)?;
    let ino = *index.get(&(server, tool.clone())).context("unknown tool")?;
    if super::help_requested(&args) {
        let script = read(vfs, ino, LIMIT).await?;
        return Ok((true, show_help(&script, &command, &tool).into_bytes()));
    }
    let schema: Value = serde_json::from_slice(
        &vfs.getxattr(ino, OsStr::new("user.mcp.input_schema"))
            .map_err(fs_error)?,
    )?;
    let (input, pretty) = native_input(&schema, &args, stdin.as_bytes())?;
    let fh = vfs.open(ino).await.map_err(fs_error)?.fh;
    let result = vfs.invoke(ino, fh, input).await;
    vfs.release(ino, fh);
    let out = result.map_err(fs_error)?;
    if out.status == ToolStatus::Text {
        return Ok((
            true,
            serde_json::from_slice::<String>(&out.bytes)?.into_bytes(),
        ));
    }
    let mut bytes = if pretty {
        serde_json::to_vec_pretty(&serde_json::from_slice::<Value>(&out.bytes)?)?
    } else {
        out.bytes
    };
    bytes.push(b'\n');
    Ok((out.status != ToolStatus::Error, bytes))
}

pub async fn serve(vfs: Arc<Vfs>, index: Index) -> Result<(String, tokio::task::JoinHandle<()>)> {
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let mut secret = [0u8; 32];
    getrandom::fill(&mut secret).map_err(|e| anyhow!("{e}"))?;
    let key = secret
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    let endpoint = format!("{}:{key}", listener.local_addr()?.port());
    let index = Arc::new(index);
    let workers = Arc::new(tokio::sync::Semaphore::new(16));
    let task = tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let Ok(permit) = workers.clone().try_acquire_owned() else {
                continue;
            };
            let (index, vfs, key) = (index.clone(), vfs.clone(), key.clone());
            tokio::spawn(async move {
                let _permit = permit;
                let _ = tokio::time::timeout(Duration::from_secs(20), async {
                    let mut auth = [0; 64];
                    stream.read_exact(&mut auth).await?;
                    if key.as_bytes() != auth {
                        return Ok::<_, io::Error>(());
                    }
                    let mut request = vec![];
                    (&mut stream).take(WIRE).read_to_end(&mut request).await?;
                    let (ok, body) = invoke(&vfs, &index, &request)
                        .await
                        .unwrap_or_else(|e| (false, format!("{e:#}\n").into_bytes()));
                    stream.write_u8(u8::from(ok)).await?;
                    stream.write_u64(body.len() as u64).await?;
                    stream.write_all(&body).await
                })
                .await;
            });
        }
    });
    Ok((endpoint, task))
}

pub fn client(endpoint: &str, row: &super::Row, tool: &str, args: &[String]) -> Result<i32> {
    let mut stdin = String::new();
    if (args
        .iter()
        .all(|s| s == "--pretty" || s.starts_with("--pretty="))
        && !io::stdin().is_terminal())
        || args.last().is_some_and(|a| a == "-")
    {
        io::stdin()
            .take(MAX_TOOL_INPUT as u64 + 1)
            .read_to_string(&mut stdin)?;
        ensure!(stdin.len() <= MAX_TOOL_INPUT, "input exceeds 8 MiB");
    }

    let (port, key) = endpoint.split_once(':').context("invalid endpoint")?;
    let mut socket = TcpStream::connect(std::net::SocketAddr::from((
        [127, 0, 0, 1],
        port.parse::<u16>()?,
    )))?;
    socket.set_read_timeout(Some(Duration::from_secs(25)))?;
    socket.write_all(key.as_bytes())?;
    let payload = serde_json::to_vec(&json!([row.server, row.command, tool, args, stdin]))?;
    ensure!((payload.len() as u64) < WIRE, "request too large");
    socket.write_all(&payload)?;
    socket.shutdown(std::net::Shutdown::Write)?;
    let mut header = [0; 9];
    socket.read_exact(&mut header)?;
    let size = u64::from_be_bytes(header[1..].try_into()?);
    let ok = header[0] == 1;
    let mut out: Box<dyn Write> = if ok {
        Box::new(io::stdout().lock())
    } else {
        Box::new(io::stderr().lock())
    };
    ensure!(
        io::copy(&mut socket.take(size), &mut out)? == size,
        "truncated response"
    );
    Ok(i32::from(!ok))
}
