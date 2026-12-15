// Wrap each server's credentials separately. Large OAuth replies can exceed
// native keyring item limits, so only a random wrapping key lives there.
use crate::{auth::Credential, registry::save};
use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, Payload},
};
use anyhow::{Context, Result, anyhow, bail, ensure};
use base64::{Engine, engine::general_purpose::STANDARD};
use std::{
    env, fs,
    path::{Path, PathBuf},
};

pub const KEY: &str = "SILICON_MCP_VAULT_KEY";
const SERVICE: &str = "Silicon MCP";
fn file(home: &Path, id: &str) -> PathBuf {
    home.join(format!("auth-{id}"))
}

#[cfg(any(windows, target_os = "macos"))]
fn native(id: &str, action: &str, key: &str) -> Result<String> {
    let item = keyring::Entry::new(SERVICE, id)?;
    match action {
        "get" => return Ok(item.get_password()?),
        "set" => item.set_password(key)?,
        _ => match item.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(e) => return Err(e.into()),
        },
    }
    Ok(String::new())
}

#[cfg(target_os = "linux")]
fn native(id: &str, action: &str, key: &str) -> Result<String> {
    use std::{
        io::Write,
        process::{Command, Stdio},
    };
    let mut cmd = Command::new("/usr/bin/secret-tool");
    match action {
        "get" => cmd.arg("lookup"),
        "set" => cmd.args(["store", "--label=Silicon MCP"]),
        _ => cmd.arg("clear"),
    };
    let mut child = cmd
        .args(["service", SERVICE, "installation", id])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .context(
            "install libsecret-tools and unlock Secret Service, or configure SILICON_MCP_VAULT_KEY",
        )?;
    if action == "set" {
        child.stdin.take().unwrap().write_all(key.as_bytes())?;
    }
    let out = child.wait_with_output()?;
    ensure!(out.status.success(), "Secret Service unavailable or locked");
    Ok(String::from_utf8(out.stdout)?.trim().to_string())
}

fn cipher(id: &str, backend: u8, create: bool) -> Result<Aes256Gcm> {
    let encoded = match backend {
        1 if create => {
            let mut bytes = [0; 32];
            getrandom::fill(&mut bytes).map_err(|_| anyhow!("no randomness"))?;
            let key = STANDARD.encode(bytes);
            native(id, "set", &key)?;
            key
        }
        1 => native(id, "get", "")?,
        2 => env::var(KEY).context("set SILICON_MCP_VAULT_KEY to unlock this credential")?,
        _ => bail!("unknown credential format"),
    };
    let raw = STANDARD
        .decode(encoded)
        .context("expected base64 vault key")?;
    Aes256Gcm::new_from_slice(&raw).map_err(|_| anyhow!("expected a 32-byte vault key"))
}

pub fn read(home: &Path, id: &str) -> Result<Option<Credential>> {
    let path = file(home, id);
    if !path.try_exists()? {
        return Ok(None);
    }
    let data = fs::read(path)?;
    ensure!(data.len() > 29, "truncated credential");
    let cipher = cipher(id, data[0], false)?;
    let clear = cipher
        .decrypt(
            Nonce::from_slice(&data[1..13]),
            Payload {
                msg: &data[13..],
                aad: id.as_bytes(),
            },
        )
        .map_err(|_| anyhow!("credential locked or corrupted"))?;
    Ok(Some(
        serde_json::from_slice(&clear).map_err(|_| anyhow!("invalid stored credential"))?,
    ))
}

pub fn write(home: &Path, id: &str, value: &Credential) -> Result<()> {
    let path = file(home, id);
    let new = !path.try_exists()?;
    let backend = if new {
        if env::var_os(KEY).is_some() { 2 } else { 1 }
    } else {
        // Verify the key before replacing an existing credential.
        read(home, id)?;
        fs::read(&path)?[0]
    };
    let cipher = cipher(id, backend, new)?;
    let mut data = vec![backend; 13];
    getrandom::fill(&mut data[1..]).map_err(|_| anyhow!("no randomness"))?;
    let bytes = cipher
        .encrypt(
            Nonce::from_slice(&data[1..]),
            Payload {
                msg: &serde_json::to_vec(value)?,
                aad: id.as_bytes(),
            },
        )
        .map_err(|_| anyhow!("credential encryption failed"))?;
    data.extend(bytes);
    if let Err(e) = save(&path, &data) {
        if new && backend == 1 {
            let _ = native(id, "clear", "");
        }
        return Err(e);
    }
    Ok(())
}
pub fn clear(home: &Path, id: &str) -> Result<()> {
    let path = file(home, id);
    if path.try_exists()? {
        if fs::read(&path)?.first() == Some(&1) {
            native(id, "clear", "")?;
        }
        fs::remove_file(path)?;
    }
    Ok(())
}
