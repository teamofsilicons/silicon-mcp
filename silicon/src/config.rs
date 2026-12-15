use anyhow::{Context, Result, ensure};
use mcpfs_vfs::server_directory;
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{self, MapAccess, Visitor},
};
use std::{
    collections::BTreeMap,
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Config {
    #[serde(deserialize_with = "unique")]
    mcp_servers: BTreeMap<String, Spec>,
}

#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Spec {
    command: Option<String>,
    #[serde(default)]
    args: Vec<String>,
    pub url: Option<String>,
    pub bearer_token_env: Option<String>,
    #[serde(default)]
    resources: Vec<String>,
}

fn unique<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Spec>, D::Error> {
    struct Servers;
    impl<'de> Visitor<'de> for Servers {
        type Value = BTreeMap<String, Spec>;
        fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
            f.write_str("server map")
        }
        fn visit_map<A: MapAccess<'de>>(self, mut items: A) -> Result<Self::Value, A::Error> {
            let mut map = BTreeMap::new();
            while let Some((name, spec)) = items.next_entry()? {
                if map.insert(name, spec).is_some() {
                    return Err(de::Error::custom("duplicate server name"));
                }
            }
            Ok(map)
        }
    }
    d.deserialize_map(Servers)
}

pub type Roots = Vec<(String, PathBuf)>;

pub fn parse(file: &Path, root: &Path) -> Result<(Vec<OsString>, Roots)> {
    build(load(file)?, root)
}

pub fn load(file: &Path) -> Result<BTreeMap<String, Spec>> {
    let config: Config =
        serde_json::from_slice(&fs::read(file).with_context(|| file.display().to_string())?)?;
    ensure!(!config.mcp_servers.is_empty(), "empty server list");
    Ok(config.mcp_servers)
}

pub fn build(servers: BTreeMap<String, Spec>, root: &Path) -> Result<(Vec<OsString>, Roots)> {
    let mut args = vec![root.as_os_str().to_owned()];
    let mut roots = vec![];
    for (name, spec) in servers {
        ensure!(
            !name.is_empty() && spec.command.is_some() != spec.url.is_some(),
            "set one of command or url per named server"
        );
        if let Some(url) = &spec.url {
            ensure!(
                (url.starts_with("http://") || url.starts_with("https://")) && spec.args.is_empty(),
                "expected HTTP(S) without command arguments"
            );
        }
        let url = spec.url.unwrap_or_else(|| "stdio://".into());
        ensure!(
            spec.bearer_token_env.is_none() || url.starts_with("https://"),
            "use HTTPS with bearerTokenEnv"
        );
        let mut options = vec![name.clone(), url];
        for resource in spec.resources {
            options.extend(["--resource".into(), resource]);
        }
        if let Some(var) = spec.bearer_token_env {
            options.extend(["--bearer-token-env".into(), var]);
        }
        if let Some(cmd) = spec.command {
            options.extend(["--command".into(), cmd]);
            options.extend(spec.args);
        }
        ensure!(
            !options.iter().any(|s| s == "--server" || s.contains('\0')),
            "MCPFS reserves --server and NUL"
        );
        args.push("--server".into());
        args.extend(options.into_iter().map(OsString::from));
        let dir = root.join(server_directory(&name));
        roots.push((name, dir));
    }
    Ok((args, roots))
}

pub fn attached(root: &Path, name: Option<String>) -> Result<Roots> {
    let root = root.canonicalize()?;
    if let Some(name) = name {
        return Ok(vec![(name, root)]);
    }
    let mut roots = vec![];
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        let dir = entry.file_name().to_string_lossy().into_owned();
        if entry.file_type()?.is_dir()
            && !matches!(dir.as_str(), "tools" | "resources" | "skills" | "search")
        {
            let name = percent_encoding::percent_decode_str(dir.trim_start_matches("~server-"))
                .decode_utf8()?
                .into_owned();
            roots.push((name, entry.path()));
        }
    }
    roots.sort();
    ensure!(
        !roots.is_empty(),
        "no named servers found, pass --name NAME for a single unnamed mount"
    );
    Ok(roots)
}
