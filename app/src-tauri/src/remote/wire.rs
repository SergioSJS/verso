// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A server's address, the HTTP client that reaches it, and its answers
//! read as the contract says them (split from remote.rs, ADR 0067).

use super::*;

/// The server's address as given: `https://host[:port]` or `http://host
/// [:port]`; no path, no trailing slash. Plain HTTP works from any
/// machine: the server serves it all, and what a secure context is for
/// (offline, notifications) is said off in the window (ADR 0073 item 6,
/// amended 2026-10-16).
pub(crate) fn server_url(url: &str) -> Result<String, ContractError> {
    let parsed = reqwest::Url::parse(url.trim()).map_err(|_| refused("not an address"))?;
    let host = parsed.host_str().ok_or_else(|| refused("not an address"))?;
    match parsed.scheme() {
        "https" | "http" => {}
        _ => return Err(refused("a server is reached over http or https")),
    }
    let port = parsed.port().map(|p| format!(":{p}")).unwrap_or_default();
    Ok(format!("{}://{host}{port}", parsed.scheme()))
}

pub(crate) fn http() -> Result<reqwest::blocking::Client, ContractError> {
    http_within(std::time::Duration::from_secs(20))
}

/// [`http`] with its own total time for a request: a file of an
/// attachment takes longer than a JSON answer.
pub(crate) fn http_within(
    total: std::time::Duration,
) -> Result<reqwest::blocking::Client, ContractError> {
    let builder = builder_within(total);
    #[cfg(test)]
    let builder = lock(&TEST_ROOT).iter().try_fold(builder, |b, pem| {
        reqwest::Certificate::from_pem(pem)
            .map(|c| b.add_root_certificate(c))
            .map_err(|e| failed(e.to_string()))
    })?;
    builder.build().map_err(|e| failed(e.to_string()))
}

/// What every client of the app's starts from: its name, its time, its way
/// of finding a name (dns.rs).
pub(crate) fn builder_within(total: std::time::Duration) -> reqwest::blocking::ClientBuilder {
    reqwest::blocking::Client::builder()
        .user_agent(concat!("Verso/", env!("CARGO_PKG_VERSION")))
        .timeout(total)
        // Several addresses may be tried (dns.rs): the time to connect is
        // shared among them, and the whole request ends within `total`.
        .connect_timeout(total.mul_f32(0.75))
        .dns_resolver(Arc::new(dns::Resolver))
}

/// A certificate the tests' clients trust besides the system's.
#[cfg(test)]
pub(crate) static TEST_ROOT: Mutex<Vec<Vec<u8>>> = Mutex::new(Vec::new());

/// The server's answer as JSON, or its error said.
pub(crate) fn answer(response: reqwest::blocking::Response) -> Result<Value, ContractError> {
    let status = response.status();
    // The address that answered goes first next time (dns.rs) — once the
    // handshake is done and the answer is a success, not at a TCP accept.
    if status.is_success()
        && let (Some(host), Some(from)) = (response.url().host_str(), response.remote_addr())
    {
        dns::worked(host, from.ip());
    }
    let origin = response.url().origin().ascii_serialization();
    let body: Value = response.json().unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(body);
    }
    // A proxy whose server is down: out of reach, by the server's address.
    if reach::proxy_down(status.as_u16(), &body) {
        return Err(reach::unreachable(
            &origin,
            &format!("a proxy answered {status}"),
        ));
    }
    Err(error_of(status.as_u16(), &body))
}

/// A server's refusal as the contract says it: by its status, and, for a
/// sensitive action past the session's ten minutes (ADR 0083 item 6), by
/// its code — the window asks for the password and sends it once more.
pub(crate) fn error_of(status: u16, body: &Value) -> ContractError {
    let message = body["message"]
        .as_str()
        .unwrap_or("the server refused")
        .to_owned();
    match status {
        403 if body["error"] == "prove_first" => ContractError {
            kind: ErrorKind::ProveFirst,
            message,
        },
        401 | 403 => refused(message),
        404 | 410 => ContractError {
            kind: ErrorKind::NotFound,
            message,
        },
        // A proxy's, the server behind it down (`answer` names the address).
        s if crate::reach::proxy_down(s, body) => ContractError {
            kind: ErrorKind::Unreachable,
            message: format!("the server does not answer behind its proxy ({s})"),
        },
        _ => crate::reach::answered(status, message),
    }
}
