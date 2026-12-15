// OAuth for explicitly installed HTTP resources. All network and keychain work
// is done by the foreground CLI, outside the worker's Tokio runtime.
use crate::vault;
use anyhow::{Context, Result, anyhow, bail, ensure};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use reqwest::blocking::{Client, RequestBuilder};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    io::{self, BufRead, Read, Write},
    net::TcpListener,
    path::Path,
    process::Command,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use url::Url;

#[derive(Serialize, Deserialize, Default)]
pub struct Credential {
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    token: String,
    expires: Option<u64>,
    oauth: Option<Grant>,
}
#[derive(Serialize, Deserialize)]
struct Grant {
    client: String,
    resource: String,
    endpoint: String,
    refresh: Option<String>,
    revoke: Option<String>,
}
pub fn random() -> Result<String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| anyhow!("no system randomness"))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
pub fn due(exp: Option<u64>) -> bool {
    exp.is_some_and(|t| t <= now() + 15)
}
fn http() -> Result<Client> {
    Ok(Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(15))
        .build()?)
}
fn endpoint(raw: &str, local: bool) -> Result<Url> {
    let u = Url::parse(raw)?;
    ensure!(
        u.username().is_empty() && u.password().is_none() && u.fragment().is_none(),
        "invalid OAuth URL"
    );
    let loopback = matches!(u.host_str(), Some("127.0.0.1" | "[::1]" | "localhost"));
    ensure!(
        (u.scheme() == "https" && (local || !loopback))
            || (local && loopback && u.scheme() == "http"),
        "credentials require HTTPS (HTTP allowed only on loopback)"
    );
    Ok(u)
}
fn response(request: RequestBuilder) -> Result<Value> {
    let res = request.send().map_err(|e| e.without_url())?;
    ensure!(
        res.status().is_success(),
        "authorization endpoint returned {}",
        res.status()
    );
    let mut bytes = vec![];
    res.take(1_048_577).read_to_end(&mut bytes)?;
    ensure!(bytes.len() <= 1_048_576, "oversize authorization response");
    serde_json::from_slice(&bytes).map_err(|_| anyhow!("invalid authorization response"))
}
fn field<'a>(data: &'a Value, k: &str) -> Result<&'a str> {
    data[k]
        .as_str()
        .filter(|s| !s.is_empty())
        .with_context(|| format!("missing {k}"))
}
fn token(value: &str) -> Result<String> {
    ensure!(
        !value.is_empty() && value.len() <= 65536 && value.bytes().all(|b| b.is_ascii_graphic()),
        "invalid bearer credential"
    );
    Ok(value.into())
}
fn exchange(client: &Client, mut grant: Grant, form: &[(&str, &str)]) -> Result<Credential> {
    let id = grant.client.clone();
    let resource = grant.resource.clone();
    let mut form = form.to_vec();
    form.extend([("client_id", id.as_str()), ("resource", resource.as_str())]);
    let res = response(client.post(&grant.endpoint).form(&form))?;
    ensure!(
        field(&res, "token_type")?.eq_ignore_ascii_case("bearer"),
        "expected a Bearer token"
    );
    if !res["refresh_token"].is_null() {
        grant.refresh = Some(token(field(&res, "refresh_token")?)?);
    }
    let expires = if res["expires_in"].is_null() {
        None
    } else {
        let ttl = res["expires_in"]
            .as_u64()
            .context("invalid token lifetime")?;
        ensure!(ttl > 0, "expired token");
        Some(now().checked_add(ttl).context("invalid token lifetime")?)
    };
    Ok(Credential {
        token: token(field(&res, "access_token")?)?,
        expires,
        oauth: Some(grant),
        env: BTreeMap::new(),
    })
}

pub struct Access {
    pub token: Option<String>,
    pub expires: Option<u64>,
    pub env: BTreeMap<String, String>,
}
pub fn access(home: &Path, id: &str) -> Result<Access> {
    let Some(mut c) = vault::read(home, id)? else {
        return Ok(Access {
            token: None,
            expires: None,
            env: BTreeMap::new(),
        });
    };
    if due(c.expires) {
        let grant = c.oauth.context("expired credential")?;
        let refresh = grant
            .refresh
            .clone()
            .context("token expired, sign in again")?;
        c = exchange(
            &http()?,
            grant,
            &[("grant_type", "refresh_token"), ("refresh_token", &refresh)],
        )
        .context("refresh failed, sign in again")?;
        vault::write(home, id, &c)?;
    }
    Ok(Access {
        token: (!c.token.is_empty()).then_some(c.token),
        expires: c.expires,
        env: c.env,
    })
}
pub fn status(home: &Path, id: &str) -> Result<String> {
    Ok(match vault::read(home, id)? {
        None => "signed out",
        Some(c) if !c.env.is_empty() => {
            return Ok(format!(
                "saved variables · {}",
                c.env.into_keys().collect::<Vec<_>>().join(", ")
            ));
        }
        Some(c) if c.oauth.is_none() => "saved bearer token",
        Some(c) if due(c.expires) => "OAuth · refresh or login required",
        Some(c) if c.oauth.as_ref().is_some_and(|g| g.refresh.is_some()) => {
            "OAuth · refresh available"
        }
        Some(_) => "OAuth · access token only",
    }
    .into())
}

fn metadata(client: &Client, resource: &Url, local: bool) -> Result<(Value, Value)> {
    let origin = resource.origin().ascii_serialization();
    let mut urls = vec![];
    // Prefer a server-provided protected-resource metadata challenge.
    if let Ok(r) = client.get(resource.clone()).send()
        && r.status().as_u16() == 401
        && let Some(s) = r
            .headers()
            .get("www-authenticate")
            .and_then(|s| s.to_str().ok())
        && let Some((_, tail)) = s.split_once("resource_metadata=\"")
        && let Some((url, _)) = tail.split_once('"')
    {
        urls.push(endpoint(url, local)?.to_string());
    }
    urls.push(format!(
        "{origin}/.well-known/oauth-protected-resource{}",
        resource.path()
    ));
    urls.push(format!("{origin}/.well-known/oauth-protected-resource"));
    let protected = urls
        .into_iter()
        .find_map(|url| response(client.get(url)).ok())
        .context("no protected resource metadata for this MCP")?;
    ensure!(
        Url::parse(field(&protected, "resource")?)? == *resource,
        "resource metadata mismatch"
    );
    let issuer = protected["authorization_servers"][0]
        .as_str()
        .context("missing authorization server")?;
    let u = endpoint(issuer, local)?;
    ensure!(u.query().is_none(), "issuer may not include a query");
    let origin = u.origin().ascii_serialization();
    let path = u.path().trim_end_matches('/');
    let meta = [
        format!("{origin}/.well-known/oauth-authorization-server{path}"),
        format!("{origin}/.well-known/openid-configuration{path}"),
        format!("{origin}{path}/.well-known/openid-configuration"),
    ]
    .into_iter()
    .find_map(|url| response(client.get(url)).ok())
    .context("no authorization server metadata")?;
    ensure!(field(&meta, "issuer")? == issuer, "issuer mismatch");
    ensure!(
        meta["code_challenge_methods_supported"]
            .as_array()
            .is_some_and(|a| a.iter().any(|v| v == "S256")),
        "authorization server must support PKCE S256"
    );
    Ok((protected, meta))
}
fn browser(url: &Url) -> Result<()> {
    #[cfg(target_os = "linux")]
    let mut cmd = Command::new("xdg-open");
    #[cfg(target_os = "macos")]
    let mut cmd = Command::new("open");
    #[cfg(windows)]
    let mut cmd = {
        let mut c = Command::new("rundll32.exe");
        c.arg("url.dll,FileProtocolHandler");
        c
    };
    cmd.arg(url.as_str()).spawn()?;
    Ok(())
}

fn callback(listener: TcpListener, state: &str, issuer: &str, require_iss: bool) -> Result<String> {
    let addr = listener.local_addr()?;
    listener.set_nonblocking(true)?;
    let end = Instant::now() + Duration::from_secs(180);
    while Instant::now() < end {
        let mut stream = match listener.accept() {
            Ok((s, _)) => s,
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(40));
                continue;
            }
            Err(e) => return Err(e.into()),
        };
        // Windows inherits the listener's nonblocking mode. The browser can
        // still be sending headers when accept succeeds. Wait for the request
        // using a bounded blocking read on this connection only.
        stream.set_nonblocking(false)?;
        stream.set_read_timeout(Some(Duration::from_secs(3)))?;
        let mut lines = io::BufReader::new((&stream).take(16384)).lines();
        let Some(Ok(line)) = lines.next() else {
            continue;
        };
        let Some(path) = line
            .strip_prefix("GET ")
            .and_then(|s| s.split_whitespace().next())
            .filter(|s| s.starts_with("/callback?"))
        else {
            continue;
        };
        let expected = format!("Host: {addr}");
        let mut host = false;
        let mut complete = false;
        for header in lines.map_while(Result::ok) {
            if header.is_empty() {
                complete = true;
                break;
            }
            if header.eq_ignore_ascii_case(&expected) {
                host = true;
            }
        }
        if !complete || !host {
            continue;
        }
        let u = Url::parse(&format!("http://{addr}{path}"))?;
        let get = |key: &str| {
            let mut values = u.query_pairs().filter(|(k, _)| k == key);
            let first = values.next().map(|(_, v)| v.into_owned());
            ensure!(values.next().is_none(), "duplicate callback parameter");
            Ok::<_, anyhow::Error>(first)
        };
        let result = (|| {
            ensure!(
                get("state")?.as_deref() == Some(state),
                "OAuth state mismatch"
            );
            let iss = get("iss")?;
            ensure!(
                (iss.is_none() && !require_iss) || iss.as_deref() == Some(issuer),
                "OAuth issuer mismatch"
            );
            ensure!(get("error")?.is_none(), "authorization declined");
            get("code")?
                .filter(|s| !s.is_empty())
                .context("missing authorization code")
        })();
        let (status, msg) = if result.is_ok() {
            (
                "200 OK",
                "Code received. Return to Silicon MCP to check sign-in.",
            )
        } else {
            (
                "400 Bad Request",
                "Authorization failed. Return to Silicon MCP.",
            )
        };
        let _ = write!(
            stream,
            "HTTP/1.1 {status}\r\nContent-Type: text/plain\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{msg}"
        );
        return result;
    }
    bail!("authorization timed out")
}
fn input() -> Result<String> {
    use io::IsTerminal;
    ensure!(!io::stdin().is_terminal(), "pipe a secret on stdin");
    let mut s = String::new();
    io::stdin().take(65538).read_to_string(&mut s)?;
    let v = s.trim_end_matches(['\r', '\n']);
    ensure!(
        s.len() < 65538 && !v.is_empty() && !v.contains('\0'),
        "invalid secret"
    );
    Ok(v.into())
}

pub fn variable(name: &str) -> Result<String> {
    let key = name.to_ascii_uppercase();
    ensure!(
        name.len() <= 128
            && name.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_')
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
            && !matches!(
                key.as_str(),
                "PATH" | "HOME" | "SHELL" | "COMSPEC" | "SYSTEMROOT" | "MCPFS_BEARER_TOKEN"
            )
            && !key.starts_with("SILICON_MCP_")
            && !key.starts_with("LD_")
            && !key.starts_with("DYLD_"),
        "expected the name of a server credential variable"
    );
    input()
}

pub fn revoke(home: &Path, id: &str) -> Result<()> {
    let c = vault::read(home, id)?.context("no saved credential")?;
    let g = c.oauth.context("revocation requires OAuth")?;
    let endpoint = g
        .revoke
        .context("issuer does not advertise revocation, use logout for local removal")?;
    let (secret, hint) = match g.refresh {
        Some(t) => (t, "refresh_token"),
        None => (c.token, "access_token"),
    };
    let res = http()?
        .post(endpoint)
        .form(&[
            ("token", secret.as_str()),
            ("token_type_hint", hint),
            ("client_id", g.client.as_str()),
        ])
        .send()
        .map_err(|e| e.without_url())?;
    ensure!(res.status().is_success(), "issuer declined revocation");
    Ok(())
}

pub fn authorize(url: &str, action: &str, args: &[String]) -> Result<Option<Credential>> {
    let resource = endpoint(url, true)?;
    if action == "token" && args.is_empty() {
        return Ok(Some(Credential {
            token: token(&input()?)?,
            ..Default::default()
        }));
    }
    ensure!(action == "login", "expected login, logout, token or status");
    let local = matches!(
        resource.host_str(),
        Some("127.0.0.1" | "localhost" | "[::1]")
    );
    let (mut id, mut scope, mut port, mut open) = (None, None, 0u16, true);
    let mut args = args.iter();
    while let Some(opt) = args.next() {
        match opt.as_str() {
            "--client-id" => id = Some(args.next().context("missing client ID")?.clone()),
            "--scope" => scope = Some(args.next().context("missing scope")?.clone()),
            "--port" => port = args.next().context("missing port")?.parse()?,
            "--no-browser" => open = false,
            _ => bail!("invalid login option"),
        }
    }
    let client = http()?;
    let (_protected, meta) = metadata(&client, &resource, local)?;
    let mut authorize = endpoint(field(&meta, "authorization_endpoint")?, local)?;
    let exchange_url = endpoint(field(&meta, "token_endpoint")?, local)?;
    let listener = TcpListener::bind(("127.0.0.1", port))?;
    let redirect = format!("http://{}/callback", listener.local_addr()?);
    let id = match id {
        Some(id) => id,
        None => {
            let register = endpoint(
                field(&meta, "registration_endpoint")
                    .context("provide --client-id for a registered public client")?,
                local,
            )?;
            let request = json!({
                "client_name":"Silicon MCP",
                "redirect_uris":[redirect],
                "grant_types":["authorization_code","refresh_token"],
                "response_types":["code"],
                "token_endpoint_auth_method":"none"
            });
            let json = response(client.post(register).json(&request))?;
            field(&json, "client_id")?.into()
        }
    };
    let state = random()?;
    let verifier = random()?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    authorize.query_pairs_mut().extend_pairs([
        ("response_type", "code"),
        ("client_id", &id),
        ("redirect_uri", &redirect),
        ("state", &state),
        ("code_challenge", &challenge),
        ("code_challenge_method", "S256"),
        ("resource", resource.as_str()),
    ]);
    if let Some(scope) = scope {
        authorize.query_pairs_mut().append_pair("scope", &scope);
    }
    if !open || browser(&authorize).is_err() {
        println!("{authorize}");
        io::stdout().flush()?;
    }
    let code = callback(
        listener,
        &state,
        field(&meta, "issuer")?,
        meta["authorization_response_iss_parameter_supported"] == true,
    )?;
    let grant = Grant {
        client: id,
        resource: resource.into(),
        endpoint: exchange_url.into(),
        refresh: None,
        revoke: meta["revocation_endpoint"]
            .as_str()
            .map(|s| endpoint(s, local).map(String::from))
            .transpose()?,
    };
    Ok(Some(exchange(
        &client,
        grant,
        &[
            ("grant_type", "authorization_code"),
            ("redirect_uri", &redirect),
            ("code", &code),
            ("code_verifier", &verifier),
        ],
    )?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{net::TcpStream, thread};

    #[test]
    fn loopback_callback_accepts_headers_split_across_packets() -> Result<()> {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        let address = listener.local_addr()?;
        let mut client = TcpStream::connect(address)?;
        client.set_read_timeout(Some(Duration::from_secs(5)))?;
        let login = thread::spawn(move || callback(listener, "check", "test", false));
        write!(client, "GET /callback?state=check&code=result HTTP/1.1\r\n")?;
        thread::sleep(Duration::from_millis(150));
        write!(client, "Host: {address}\r\nConnection: close\r\n\r\n")?;
        let mut reply = String::new();
        client.read_to_string(&mut reply)?;
        assert!(reply.starts_with("HTTP/1.1 200 OK"));
        assert_eq!(login.join().unwrap()?, "result");
        Ok(())
    }
}
