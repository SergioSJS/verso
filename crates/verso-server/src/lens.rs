// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! *See as player* (ADR 0110 item 13, V1 = a): the game master asks the
//! server for a page that shows the table **exactly as one chosen player
//! sees it**, view-only. The page is a window of its own, at `/v/<token>`,
//! that speaks the contract over `/v/<token>/ws` and fetches files under
//! `/v/<token>/f/`, as a read link's does (`visit.rs`, ADR 0105) — the
//! same allowlist of commands that read, never one that writes, rolls or
//! joins the table's roster. It joins the rooms of **boards**, read-only
//! (see [`follows`]): what a player sees in a scene with vision — her sight,
//! what she explored, the tokens in it — is the room's to say, and read from
//! the file alone the page said that she sees nothing (the play test of
//! 2026-12-22). The player window (ADR 0121 T7b') is this page on a screen
//! of its own.
//!
//! What it is served is never computed by the window: the connection is
//! the **player's account through a credential that only reads**, so every
//! door of the server answers it with the player's own projection — the
//! veil of ADR 0113 for that account, the locks of its links, the board
//! without its secret pins, the pins revealed to it (`table_pins`), its
//! dashboard. Nothing it does is in the player's name: it cannot write, it
//! is not counted at the table (no `table_join`) and says nothing in a room
//! (no presence). It is the piece the player window of ADR 0121 T7b' is
//! built on: any window that opens the page sees as the player sees.
//!
//! A lens is the game master's: made by him only (the folder's owner on the
//! folder itself), for a player of that table, for an hour, kept in memory.
//! Every command asks it again — expired, the game master no longer the
//! owner, the account no longer a player: the page is told it ended.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket};
use axum::extract::{Path, WebSocketUpgrade};
use axum::http::StatusCode;
use axum::response::Response;
use serde_json::{Value, json};
use tokio::sync::Semaphore;
use verso_contract::{Can, Capabilities, ContractError, Host, TableLens};
use verso_service::lock;

use crate::auth::{Via, Who};
use crate::http::{ApiError, ApiResult, Ctx, ok};
use crate::rpc::{Request, blocking, to_value};
use crate::state::{Client, Outbox, QUEUE, Server};
use crate::table_play::{At, failed, refused};

/// How long a lens opens.
pub const LIFE: i64 = 3600;
/// The most lenses open at once on a server.
const MOST: usize = 256;
/// Requests a lens's connection may have under way at once.
const REQUESTS: usize = 8;
const PING_EVERY: Duration = Duration::from_secs(30);
const MISSED: u8 = 2;
/// What a command is answered when the lens no longer opens.
const ENDED: &str = "this view no longer opens";

/// A lens: whose eyes, at which table, for whom.
#[derive(Debug, Clone)]
pub struct Lens {
    pub folder: String,
    pub root: String,
    /// The player.
    pub account: String,
    /// The game master who made it.
    pub master: String,
    /// What the player opens: the folder's id, or its share's.
    pub opens: String,
    pub expires: i64,
}

/// The lenses open, by token.
#[derive(Default)]
pub struct Lenses {
    map: Mutex<HashMap<String, Lens>>,
}

impl Lenses {
    /// The lens of `token`, while it has not expired.
    #[must_use]
    pub fn get(&self, token: &str) -> Option<Lens> {
        let now = crate::db::now();
        let mut map = lock(&self.map);
        map.retain(|_, l| l.expires > now);
        map.get(token).cloned()
    }

    fn put(&self, token: String, lens: Lens) -> Result<(), ContractError> {
        let now = crate::db::now();
        let mut map = lock(&self.map);
        map.retain(|_, l| l.expires > now);
        if map.len() >= MOST {
            return Err(refused("too many views open; try again later"));
        }
        map.insert(token, lens);
        Ok(())
    }
}

/// What the player opens of `folder`: the folder itself when it holds a
/// role there, else its share that reaches the table (the table's own
/// first).
fn opens_of(server: &Server, folder: &str, root: &str, account: &str) -> Option<String> {
    if server.db.role(folder, account).ok().flatten().is_some() {
        return Some(folder.to_owned());
    }
    let shares = server.db.shares_with(account).ok()?;
    let mut here: Vec<_> = shares
        .into_iter()
        .filter(|(s, _, _)| s.folder == folder)
        .filter(|(s, _, _)| {
            crate::campaign::covers(&s.path, root) || crate::campaign::covers(root, &s.path)
        })
        .collect();
    here.sort_by_key(|(s, _, _)| crate::campaign::key(&s.path) != crate::campaign::key(root));
    here.first().map(|(s, _, _)| s.id.clone())
}

/// `table_lens`: the game master's page of the table as `account` sees it.
pub(crate) async fn make(
    server: &Arc<Server>,
    place: &At,
    account: &str,
) -> Result<Value, ContractError> {
    let (s, f, r, a, m) = (
        Arc::clone(server),
        place.folder.clone(),
        place.root.clone(),
        account.to_owned(),
        place.account.clone(),
    );
    let lens = blocking(move || {
        let players = crate::campaign_cmds::players_in(&s, &f, &r)?;
        let Some(player) = players.into_iter().find(|p| p.id == a) else {
            return Err(refused("not a player of this table"));
        };
        let opens =
            opens_of(&s, &f, &r, &a).ok_or_else(|| refused("not a player of this table"))?;
        let token = crate::crypto::token().map_err(failed)?;
        let expires = crate::db::now() + LIFE;
        s.lenses.put(
            token.clone(),
            Lens {
                folder: f.clone(),
                root: r,
                account: a,
                master: m.clone(),
                opens,
                expires,
            },
        )?;
        let _ = s.db.audit(&crate::db::Audit {
            actor: Some(&m),
            action: "table_lens",
            subject: Some(&player.id),
            folder: Some(&f),
            address: None,
            ok: true,
        });
        Ok(TableLens {
            link: format!("/v/{token}"),
            expires: u32::try_from(expires).unwrap_or(u32::MAX),
            name: player.name,
        })
    })
    .await?;
    to_value(lens)
}

/// The lens of `token`, judged now: open, its game master still the
/// folder's owner, its account still a player of its table.
fn judged(server: &Server, token: &str) -> Option<(Lens, Who)> {
    let lens = server.lenses.get(token)?;
    if !crate::campaign::is_master(server, &lens.folder, &lens.master) {
        return None;
    }
    let players = crate::campaign_cmds::players_in(server, &lens.folder, &lens.root).ok()?;
    if !players.iter().any(|p| p.id == lens.account) {
        return None;
    }
    let account = server.db.account(&lens.account).ok().flatten()?;
    let who = Who {
        account,
        via: Via::Token {
            id: format!("lens:{token}"),
            write: false,
            folders: vec![lens.opens.clone()],
        },
        phone: None,
    };
    Some((lens, who))
}

fn gone() -> ApiError {
    ApiError::not_found()
}

/// What the page learns before it opens its socket: whose eyes, and the
/// table. The account is the player's own, as her window is told it: the
/// page finds her sheets by it (`TableDashboard::sheets`), so her tokens.
/// The same 404 for every lens that does not open.
pub async fn state(ctx: Ctx, Path(token): Path<String>) -> ApiResult<Response> {
    let s = Arc::clone(&ctx.server);
    let t = token.clone();
    let found = tokio::task::spawn_blocking(move || judged(&s, &t))
        .await
        .map_err(|e| e.to_string())?;
    let Some((lens, who)) = found else {
        return Err(gone());
    };
    Ok(ok(json!({
        "name": who.account.name,
        "account": lens.account,
        "table": lens.root,
        "expires": lens.expires,
    })))
}

/// A file as the player is sent it: through the player's door, as `/f/`.
pub async fn file(ctx: Ctx, Path((token, path)): Path<(String, String)>) -> ApiResult<Response> {
    let s = Arc::clone(&ctx.server);
    let t = token.clone();
    let found = tokio::task::spawn_blocking(move || judged(&s, &t))
        .await
        .map_err(|e| e.to_string())?;
    let Some((lens, who)) = found else {
        return Err(gone());
    };
    let (found, path, role, scope) = match crate::shares::opening(&ctx.server, &who, &lens.opens)? {
        crate::shares::Opening::Folder(found, role) => (found, path, role, None),
        crate::shares::Opening::Share(found, scope, role) => {
            // The name a token's picture is told by is of no share (`faces`).
            let full = if path.starts_with(crate::faces::PREFIX) {
                path
            } else {
                scope.to_full(&path).map_err(|_| ApiError::not_found())?
            };
            (found, full, role, Some(scope))
        }
    };
    let share = scope.clone();
    let door = crate::access::Door::build(
        &ctx.server,
        &who,
        (found.id.clone(), role, false),
        false,
        scope,
    );
    let reads_only = door.projects() || door.veiled();
    // The picture a token wears, by the name a player was told it by.
    if door.veiled() && path.starts_with(crate::faces::PREFIX) {
        let path =
            crate::faces::real(&ctx.server, &found, &who.account.id, share.as_ref(), path).await?;
        return crate::files::send(&ctx.server, &ctx.headers, found, path, reads_only).await;
    }
    if door.veiled() {
        let key = crate::access::key(&ctx.server, &found)?;
        let (s, p, a) = (
            Arc::clone(&ctx.server),
            path.clone(),
            who.account.id.clone(),
        );
        let hidden = tokio::task::spawn_blocking(move || {
            crate::campaign_serve::is_hidden(&s, &key, Some(&a), &p)
        })
        .await
        .map_err(|e| e.to_string())?;
        if hidden {
            return Err(ApiError::not_found());
        }
    }
    crate::files::send(&ctx.server, &ctx.headers, found, path, reads_only).await
}

/// The socket the page speaks the contract's read commands over.
pub async fn ws(
    ctx: Ctx,
    Path(token): Path<String>,
    upgrade: WebSocketUpgrade,
) -> ApiResult<Response> {
    if !crate::auth::origin_ok(&ctx.server, &ctx.headers, &ctx.peer) {
        return Err(ApiError::forbidden("not from a page of this server"));
    }
    if !ctx.server.config.web {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "no_web",
            "this server serves no window in a browser (verso serve --web)",
        ));
    }
    // A bearer link, as a read link is (ADR 0105): whoever opens it sees
    // what that player sees, for the hour it lasts — the game master's own
    // window, or a screen of his (ADR 0121 T7b').
    let s = Arc::clone(&ctx.server);
    let t = token.clone();
    let found = tokio::task::spawn_blocking(move || judged(&s, &t))
        .await
        .map_err(|e| e.to_string())?;
    let Some((lens, who)) = found else {
        return Err(gone());
    };
    let server = Arc::clone(&ctx.server);
    Ok(upgrade
        .max_message_size(crate::inflight::TEXT)
        .max_frame_size(crate::inflight::TEXT)
        .on_upgrade(move |socket| async move {
            run(server, token, lens, who, socket).await;
        }))
}

/// Whether the page may call `cmd`: what a read link's page may, and the
/// table's own reads, which answer the player as the player.
///
/// The board draws from these too: a scene's map under
/// fog as tiles (`table_fog_map`, `table_fog_tiles_get`, masked by what the
/// chosen player is served, byte for byte as she is), whether a scene is
/// paused (`table_pauses`), the initiative list as she is told it
/// (`table_initiative`) and the doors she sees now (`table_doors_seen`;
/// never `table_door_turn`). Left out on purpose: `table_fog_tiles` and
/// `table_fog_tiles_put` (the game master's cutting and upload), `table_here`
/// (the window is no one at the table), `table_sight_view` and `table_doors`
/// (the game master's and a co-game-master's), `table_join` and
/// `table_history` (the table's log, which a lens does not follow), and every
/// write.
#[must_use]
pub fn allowed(cmd: &str) -> bool {
    crate::visit::allowed(cmd)
        || matches!(
            cmd,
            "campaign_status"
                | "campaign_access"
                | "table_dashboard"
                | "table_pins"
                | "table_initiative"
                | "table_pauses"
                | "table_fog_map"
                | "table_fog_tiles_get"
                | "table_doors_seen"
        )
}

/// What the page may do besides: join the room of a **board** and leave it,
/// to follow it live as the player is served it (the read-only shadow of
/// `players::join_shadow`, ADR 0121 item 6, Q8), and the game master's
/// "Bring everyone here" with it. Never `collab_update`, `collab_awareness`
/// (it sends no cursor and is no one at the board), a roll, a save, nor any
/// note's room.
fn follows(r: &Request) -> bool {
    matches!(r.cmd.as_str(), "collab_join" | "collab_leave")
        && r.args
            .get("path")
            .and_then(Value::as_str)
            .is_some_and(|p| crate::access::Kind::of_path(p) == crate::access::Kind::Board)
}

async fn run(server: Arc<Server>, token: String, lens: Lens, who: Who, mut socket: WebSocket) {
    let client = server.client_id();
    let (tx, mut rx, slow) = Outbox::new(QUEUE);
    let tx = tx.counted_by(server.inflight.budget());
    tx.send(&json!({ "hello": {
        "version": env!("CARGO_PKG_VERSION"),
        "commit": server.commit,
        "contract": server.contract,
        "contractVersion": verso_contract::compat::VERSION,
        "sync": server.sync(),
        "account": Value::Null,
        "link": true,
        "lens": true,
    }}));
    lock(&server.clients).insert(
        client.clone(),
        Client {
            account: who.account.id.clone(),
            session: None,
            folder: None,
            scope: None,
            token_write: false,
            owner: false,
            owns: false,
            phone: false,
            tx: tx.clone(),
        },
    );
    let who = Arc::new(who);
    let requests = Arc::new(Semaphore::new(REQUESTS));
    let mut ping = tokio::time::interval_at(tokio::time::Instant::now() + PING_EVERY, PING_EVERY);
    ping.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let mut unanswered: u8 = 0;
    let until = Duration::from_secs(u64::try_from(lens.expires - crate::db::now()).unwrap_or(0));
    let expiry = tokio::time::sleep(until);
    tokio::pin!(expiry);
    let mut expired = false;
    let pace = format!("lens:{}", lens.master);
    loop {
        tokio::select! {
            pushed = rx.recv() => {
                let Some(out) = pushed else { break };
                let message = match out.binary {
                    Some(bytes) => Message::Binary(bytes),
                    None => Message::Text(out.text),
                };
                let bytes = match &message {
                    Message::Text(t) => t.len(),
                    Message::Binary(b) => b.len(),
                    _ => 0,
                };
                if !matches!(tokio::time::timeout(crate::rpc::send_within(bytes), socket.send(message)).await, Ok(Ok(()))) {
                    break;
                }
                drop(out.permit);
                if out.close {
                    let _ = socket.send(Message::Close(None)).await;
                    break;
                }
            }
            () = slow.notified() => break,
            () = &mut expiry, if !expired => {
                expired = true;
                tx.send(&json!({ "gone": "link" }));
            }
            _ = ping.tick() => {
                if requests.available_permits() == 0 {
                    unanswered = 0;
                    continue;
                }
                if unanswered >= MISSED {
                    break;
                }
                if !matches!(tokio::time::timeout(crate::rpc::send_within(0), socket.send(Message::Ping(Default::default()))).await, Ok(Ok(()))) {
                    break;
                }
                unanswered += 1;
            }
            incoming = socket.recv(), if requests.available_permits() > 0 => {
                let Some(Ok(message)) = incoming else { break };
                unanswered = 0;
                let Message::Text(text) = message else {
                    if matches!(message, Message::Close(_)) { break }
                    continue;
                };
                let bytes = match crate::inflight::admit_text(&server, &client, text.as_str()) {
                    Ok(bytes) => bytes,
                    Err(refusal) => {
                        tx.send(&match refusal.id {
                            Some(id) => json!({ "id": id, "err": refusal.error }),
                            None => json!({ "err": refusal.error }),
                        });
                        continue;
                    }
                };
                let Some(request) = crate::rpc::text_request(text.as_str()) else {
                    tx.send(&json!({ "err": refused("not a request") }));
                    continue;
                };
                drop(text);
                let Ok(permit) = Arc::clone(&requests).try_acquire_owned() else {
                    tx.send(&json!({ "id": request.id, "err": refused("too many requests at once") }));
                    continue;
                };
                let turn = server.fair.command(&pace, &request.cmd);
                let (server, who, client, tx, token) = (
                    Arc::clone(&server),
                    Arc::clone(&who),
                    client.clone(),
                    tx.clone(),
                    token.clone(),
                );
                tokio::spawn(async move {
                    if !turn.is_zero() {
                        tokio::time::sleep(turn).await;
                    }
                    let id = request.id;
                    let answer = handle(&server, &who, &token, &client, request).await;
                    drop(bytes);
                    match answer {
                        Ok(value) => tx.answer(json!({ "id": id, "ok": value }), permit).await,
                        Err(e) => {
                            let ended = e.message == ENDED;
                            tx.answer(json!({ "id": id, "err": e }), permit).await;
                            if ended {
                                tx.send(&json!({ "gone": "link" }));
                            }
                        }
                    }
                });
            }
        }
    }
    lock(&server.clients).remove(&client);
    server.transfers.forget(&client);
    let s = Arc::clone(&server);
    let _ = tokio::task::spawn_blocking(move || s.service.release(&client)).await;
}

async fn handle(
    server: &Arc<Server>,
    who: &Arc<Who>,
    token: &str,
    client: &str,
    r: Request,
) -> Result<Value, ContractError> {
    let (s, t) = (Arc::clone(server), token.to_owned());
    let Some((lens, _)) = blocking(move || Ok(judged(&s, &t))).await? else {
        return Err(refused(ENDED));
    };
    if !allowed(&r.cmd) && !follows(&r) {
        return Err(refused("view only: seeing as a player"));
    }
    match r.cmd.as_str() {
        // The page opens what the player opens, whatever id it names.
        "open_server_folder" | "reopen_folder" => {
            let ask = Request {
                id: r.id,
                cmd: "open_server_folder".to_owned(),
                args: json!({ "id": lens.opens }),
            };
            crate::rpc::command(server, who, client, ask).await
        }
        // The player's seat, with no writing and no table; the rooms are the
        // boards' alone, read-only (`follows`).
        "capabilities" => {
            let access = crate::access::Door::of(server, who, client)
                .ok()
                .map(|d| d.folder_access());
            to_value(Capabilities {
                host: Host::Server,
                can: [Can::FOLDER, &[Can::Collab]].concat(),
                latency_ms: None,
                access,
                trash_cap: None,
            })
        }
        "reindex" => {
            let ask = Request {
                id: r.id,
                cmd: "current_folder".to_owned(),
                args: Value::Null,
            };
            let info = crate::rpc::command(server, who, client, ask).await?;
            Ok(info.get("index").cloned().unwrap_or(Value::Null))
        }
        "fetch_file" | "fetch_focuses_file" | "embed_frameable" => Ok(Value::Bool(false)),
        c if crate::visit::quiet(c) => Ok(Value::Null),
        _ => crate::rpc::command(server, who, client, r).await,
    }
}
