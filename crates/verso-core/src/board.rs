// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board (`.canvas`) read for an agent (ADR 0066 point 2): its cards, its
//! edges and the texts of its drawing, out of the JSON Canvas file and
//! Verso's `verso` key (ADR 0057) — a scene of the virtual tabletop and its
//! tokens among them (ADR 0121; ADR 0066, 2026-12-23) — and what of it the
//! players are not served. Pure: the caller reads the file, which is the
//! game master's own folder or a player's projected copy.

use std::collections::{BTreeSet, HashMap};

use serde_json::Value;

use crate::canvas::{Canvas, Json, JsonError};
use crate::canvas_secret::{Hidden, drawn_is_secret, hidden_of};

/// A card of a board: a node of the canvas.
#[derive(Debug, Clone, PartialEq)]
pub struct BoardCard {
    pub id: String,
    /// `text`, `file`, `link` or `group`, as the canvas names it.
    pub kind: String,
    /// A text card's Markdown.
    pub text: Option<String>,
    /// A file card's path from the folder's root.
    pub file: Option<String>,
    /// A link card's address.
    pub url: Option<String>,
    /// A group's label.
    pub label: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// The smallest group whose box holds this card's, if any.
    pub group: Option<String>,
    /// The colour the canvas gives it: `1` to `6`, or `#rrggbb`.
    pub color: Option<String>,
    /// The part of the file a file card shows (`#Heading`, `#^id`,
    /// `#page=3`), as written.
    pub subpath: Option<String>,
    /// Kept from the players: marked so, or standing in a hidden scene
    /// (ADR 0087, ADR 0121).
    pub hidden: bool,
    /// What a group is when it is a scene of the virtual tabletop.
    pub scene: Option<BoardScene>,
    /// What a card is when it is a token.
    pub token: Option<BoardToken>,
}

/// A scene of the virtual tabletop (`verso.scene`, ADR 0121), as its file
/// starts it: what the table keeps while it is played (a door opened, the
/// fog a player explored) is not in the file.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct BoardScene {
    /// The card of its map, by id.
    pub map: Option<String>,
    /// `square`, `hex-pointy` or `hex-flat`; `None` without a grid.
    pub grid: Option<String>,
    /// The side of a cell, in the board's units.
    pub cell: Option<f64>,
    /// What a cell measures, and in what: 1.5 and `m`, 5 and `ft`.
    pub distance: Option<f64>,
    pub unit: Option<String>,
    /// `daylight`, `dim` or `dark`.
    pub light: String,
    /// `rain`, `snow` or `mist`.
    pub weather: Option<String>,
    /// The walls that are not doors.
    pub walls: usize,
    pub doors: Vec<BoardDoor>,
    /// The lights placed in it (a token's own is the token's).
    pub lights: usize,
    pub teleports: Vec<BoardTeleport>,
    /// The files it plays: its ambience, then the sounds placed in it.
    pub sounds: Vec<String>,
}

/// A door of a scene, by its middle on the board.
#[derive(Debug, Clone, PartialEq)]
pub struct BoardDoor {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub open: bool,
    pub locked: bool,
    /// Known to the game master alone.
    pub secret: bool,
}

/// A teleport point of a scene.
#[derive(Debug, Clone, PartialEq)]
pub struct BoardTeleport {
    pub id: String,
    pub x: f64,
    pub y: f64,
    /// The point it leads to, by id; `None` for an arrival only.
    pub to: Option<String>,
    /// The board that point is on, when it is another.
    pub board: Option<String>,
    /// Whether the players are shown the point.
    pub shown: bool,
}

/// A token (`verso.token`): the card's note is the creature's.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct BoardToken {
    /// The name the players read, when one was given.
    pub name: Option<String>,
    /// Which one it is, where several share a name.
    pub number: Option<u32>,
    /// Its side, in cells.
    pub size: f64,
    /// `dead`, `prone`, `poisoned`…, as marked by hand.
    pub marks: Vec<String>,
    /// The hit points this token holds for itself, when they are not its
    /// note's: `Some(None)`, its own and still full.
    pub hp: Option<Option<f64>>,
    /// Whether it carries a light, and whether that is lit.
    pub light: Option<bool>,
}

/// An edge of a board: an arrow from a card to a card.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BoardEdge {
    pub id: String,
    pub from: String,
    pub to: String,
    pub from_side: Option<String>,
    pub to_side: Option<String>,
    pub label: Option<String>,
    /// The typed relation the edge stands for (`verso.relation`, ADR 0057
    /// point 4), if it was promoted to one.
    pub relation: Option<String>,
}

/// A board as an agent reads it.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct BoardRead {
    /// The cards in the file's order, which is the stacking order.
    pub cards: Vec<BoardCard>,
    pub edges: Vec<BoardEdge>,
    /// The texts written in the board's drawing (`verso.drawing`), in its
    /// order: notes of the hand, never cards.
    pub annotations: Vec<String>,
    /// Those of them kept from the players.
    pub hidden_annotations: Vec<String>,
}

fn text_of(node: &Json, key: &str) -> Option<String> {
    node.get(key).and_then(Json::as_str).map(str::to_owned)
}

fn number_of(node: &Json, key: &str) -> f64 {
    match node.get(key) {
        Some(Json::Number(n)) => n.parse().unwrap_or(0.0),
        _ => 0.0,
    }
}

/// A node's `verso` as serde reads it, for the readings of a scene and of a
/// token the core has already; `None` without one (most cards).
fn verso_of(node: &Json) -> Option<Value> {
    let verso = node.get("verso")?;
    (verso.get("scene").is_some() || verso.get("token").is_some())
        .then(|| serde_json::from_str(&crate::canvas::write_value(verso, 0)).ok())
        .flatten()
}

fn word(v: &Value, at: &str) -> Option<String> {
    v.pointer(at)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

/// The scene a group is, its corner at `(x, y)`.
fn scene_of(verso: &Value, x: f64, y: f64) -> Option<BoardScene> {
    let scene = verso.get("scene").filter(|s| s.is_object())?;
    let list = |at: &str| {
        scene
            .pointer(at)
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice)
    };
    let mut out = BoardScene {
        map: word(scene, "/map"),
        light: crate::board_light::level_of(scene).word().to_owned(),
        weather: word(scene, "/weather/kind"),
        lights: list("/lights").len(),
        ..BoardScene::default()
    };
    if let Some(grid) = scene.get("grid").filter(|g| g.is_object()) {
        out.grid = Some(word(grid, "/type").unwrap_or_else(|| "square".to_owned()));
        out.cell = grid.get("size").and_then(Value::as_f64);
        out.distance = grid.get("distance").and_then(Value::as_f64);
        out.unit = word(grid, "/unit");
    }
    for wall in list("/walls/segments") {
        let Some(door) = wall.get("door").filter(|d| d.is_object()) else {
            out.walls += 1;
            continue;
        };
        let line: Vec<f64> = wall
            .get("line")
            .and_then(Value::as_array)
            .map_or_else(Vec::new, |l| l.iter().filter_map(Value::as_f64).collect());
        let (Some(id), [x1, y1, x2, y2]) = (word(wall, "/id"), line.as_slice()) else {
            continue;
        };
        let is = |key: &str| door.get(key) == Some(&Value::Bool(true));
        out.doors.push(BoardDoor {
            id,
            x: x + f64::midpoint(*x1, *x2),
            y: y + f64::midpoint(*y1, *y2),
            open: is("open"),
            locked: is("locked"),
            secret: is("secret"),
        });
    }
    out.teleports = crate::board_teleport::points_of(Some(scene), x, y)
        .into_iter()
        .map(|p| BoardTeleport {
            id: p.id,
            x: p.at[0],
            y: p.at[1],
            to: p.to,
            board: p.board,
            shown: p.shown,
        })
        .collect();
    out.sounds = word(scene, "/sound/src")
        .into_iter()
        .chain(list("/sounds").iter().filter_map(|s| word(s, "/src")))
        .collect();
    Some(out)
}

/// The token a card is.
fn token_of(verso: &Value, number: Option<u32>) -> Option<BoardToken> {
    let token = verso.get("token").filter(|t| t.is_object())?;
    let carries = token.get("light").filter(|l| l.is_object());
    Some(BoardToken {
        name: word(token, "/name"),
        number,
        size: token.get("size").and_then(Value::as_f64).unwrap_or(1.0),
        marks: token
            .get("marks")
            .and_then(Value::as_array)
            .map_or_else(Vec::new, |m| {
                m.iter()
                    .filter_map(|w| w.as_str().map(str::to_owned))
                    .collect()
            }),
        hp: token
            .get("hp")
            .filter(|h| h.is_object())
            .map(|h| h.get("current").and_then(Value::as_f64)),
        light: carries.map(|l| l.get("off") != Some(&Value::Bool(true))),
    })
}

/// Whether the drawn text `d` is kept from the players: marked so, or
/// written in a hidden scene.
fn drawn_hidden(d: &Json, hidden: &Hidden) -> bool {
    drawn_is_secret(d)
        || hidden.boxes.hold(
            [
                number_of(d, "x"),
                number_of(d, "y"),
                number_of(d, "width"),
                number_of(d, "height"),
            ],
            false,
        )
}

/// Read a board's text. A text that is not a canvas this module can read is
/// an error; an object with no `nodes` or `edges` is an empty board.
pub fn read_board(text: &str) -> Result<BoardRead, JsonError> {
    let canvas = Canvas::parse(text)?;
    let hidden = hidden_of(&canvas.root);
    let gone: &BTreeSet<String> = &hidden.nodes;
    let numbers: HashMap<String, u32> = crate::token_number::json_numbers(canvas.nodes());
    let mut cards: Vec<BoardCard> = canvas
        .nodes()
        .iter()
        .filter_map(|n| {
            let id = text_of(n, "id")?;
            let kind = text_of(n, "type")?;
            let (x, y) = (number_of(n, "x"), number_of(n, "y"));
            let verso = verso_of(n);
            Some(BoardCard {
                hidden: gone.contains(&id),
                scene: verso
                    .as_ref()
                    .filter(|_| kind == "group")
                    .and_then(|v| scene_of(v, x, y)),
                token: verso
                    .as_ref()
                    .and_then(|v| token_of(v, numbers.get(&id).copied())),
                color: text_of(n, "color"),
                subpath: text_of(n, "subpath"),
                id,
                text: text_of(n, "text"),
                file: text_of(n, "file"),
                url: text_of(n, "url"),
                label: text_of(n, "label"),
                x,
                y,
                width: number_of(n, "width"),
                height: number_of(n, "height"),
                group: None,
                kind,
            })
        })
        .collect();
    // A card's group: the smallest group whose box holds the card's box,
    // as the board draws it (`board/model.ts`, `toElements`).
    let groups: Vec<(String, f64, f64, f64, f64)> = cards
        .iter()
        .filter(|c| c.kind == "group")
        .map(|c| (c.id.clone(), c.x, c.y, c.width, c.height))
        .collect();
    for card in &mut cards {
        let holds = |g: &&(String, f64, f64, f64, f64)| {
            g.0 != card.id
                && card.x >= g.1
                && card.y >= g.2
                && card.x + card.width <= g.1 + g.3
                && card.y + card.height <= g.2 + g.4
        };
        card.group = groups
            .iter()
            .filter(holds)
            .min_by(|a, b| (a.3 * a.4).total_cmp(&(b.3 * b.4)))
            .map(|g| g.0.clone());
    }
    let edges = match canvas.root.get("edges") {
        Some(Json::Array(edges)) => edges
            .iter()
            .filter_map(|e| {
                Some(BoardEdge {
                    id: text_of(e, "id")?,
                    from: text_of(e, "fromNode")?,
                    to: text_of(e, "toNode")?,
                    from_side: text_of(e, "fromSide"),
                    to_side: text_of(e, "toSide"),
                    label: text_of(e, "label"),
                    relation: e.get("verso").and_then(|v| text_of(v, "relation")),
                })
            })
            .collect(),
        _ => Vec::new(),
    };
    let mut annotations = Vec::new();
    let mut hidden_annotations = Vec::new();
    if let Some(Json::Array(drawing)) = canvas.root.get("verso").and_then(|v| v.get("drawing")) {
        for d in drawing {
            if d.get("type").and_then(Json::as_str) != Some("text")
                || matches!(d.get("isDeleted"), Some(Json::Bool(true)))
            {
                continue;
            }
            let written = text_of(d, "originalText").or_else(|| text_of(d, "text"));
            let Some(t) = written.filter(|t| !t.trim().is_empty()) else {
                continue;
            };
            if drawn_hidden(d, &hidden) {
                hidden_annotations.push(t);
            } else {
                annotations.push(t);
            }
        }
    }
    Ok(BoardRead {
        cards,
        edges,
        annotations,
        hidden_annotations,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_board_reads_its_cards_groups_edges_relations_and_drawn_texts() {
        let text = r#"{
	"nodes":[
		{"id":"g","type":"group","x":0,"y":0,"width":1000,"height":600,"label":"Mesa"},
		{"id":"a","type":"file","file":"npcs/Barão.md","x":20,"y":40,"width":300,"height":200},
		{"id":"t","type":"text","text":"ver [[Barão]]","x":1200,"y":0,"width":250,"height":60},
		{"id":"l","type":"link","url":"https://jsoncanvas.org","x":40,"y":300,"width":200,"height":100}
	],
	"edges":[
		{"id":"e","fromNode":"a","fromSide":"right","toNode":"t","toSide":"left","label":"liga","verso":{"relation":"aliado"}},
		{"id":"f","fromNode":"l","toNode":"a"}
	],
	"verso":{"version":1,"drawing":[
		{"id":"d1","type":"text","text":"lembrar","originalText":"lembrar"},
		{"id":"d2","type":"rectangle"},
		{"id":"d3","type":"text","text":"apagado","isDeleted":true}
	]}
}"#;
        let b = read_board(text).unwrap();
        assert_eq!(b.cards.len(), 4);
        assert_eq!(b.cards[0].label.as_deref(), Some("Mesa"));
        assert_eq!(b.cards[1].file.as_deref(), Some("npcs/Barão.md"));
        assert_eq!(b.cards[1].group.as_deref(), Some("g"));
        assert_eq!(b.cards[2].group, None);
        assert_eq!(b.cards[3].url.as_deref(), Some("https://jsoncanvas.org"));
        assert_eq!(b.cards[3].group.as_deref(), Some("g"));
        assert_eq!(b.edges[0].relation.as_deref(), Some("aliado"));
        assert_eq!(b.edges[0].label.as_deref(), Some("liga"));
        assert_eq!(b.edges[0].from_side.as_deref(), Some("right"));
        assert_eq!(b.edges[1].relation, None);
        assert_eq!(b.annotations, ["lembrar"]);
    }

    #[test]
    fn a_scene_its_tokens_and_what_the_players_do_not_see_are_said() {
        let text = r##"{
	"nodes":[
		{"id":"s","type":"group","x":1000,"y":0,"width":700,"height":700,"label":"Cripta","verso":{"scene":{"version":1,
			"map":"m","grid":{"type":"square","size":70,"unit":"m","distance":1.5},"light":"dark","weather":{"kind":"mist","strength":"light"},
			"walls":{"version":1,"segments":[
				{"id":"w1","line":[0,0,70,0]},
				{"id":"d1","line":[70,0,140,0],"door":{"locked":true}},
				{"id":"d2","line":[0,70,0,140],"door":{"secret":true,"open":true}}]},
			"lights":[{"id":"l","x":10,"y":10,"bright":3,"dim":6}],
			"teleports":[{"id":"t1","at":[35,35],"to":"t9","board":"Torre.canvas"}],
			"sound":{"src":"Sons/vento.ogg"},"sounds":[{"id":"q","x":1,"y":1,"src":"Sons/gota.ogg"}]}}},
		{"id":"m","type":"file","file":"Mapas/cripta.png","x":1000,"y":0,"width":700,"height":700},
		{"id":"g1","type":"file","file":"Goblin.md","x":1070,"y":70,"width":70,"height":70,"verso":{"token":{"size":1,"marks":["prone"]}}},
		{"id":"g2","type":"file","file":"Goblin.md","x":1140,"y":70,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Vulto","hp":{"current":3},"light":{"bright":6,"dim":12,"off":true}},"secret":true}},
		{"id":"h","type":"group","x":3000,"y":0,"width":500,"height":500,"label":"Emboscada","verso":{"secret":true,"scene":{"version":1}}},
		{"id":"o","type":"file","file":"Ogro.md","x":3100,"y":100,"width":70,"height":70,"color":"1","verso":{"token":{"size":2,"hp":{}}}},
		{"id":"p","type":"file","file":"Livro.pdf","subpath":"#page=3","x":0,"y":0,"width":70,"height":70}
	],
	"verso":{"version":1,"drawing":[
		{"id":"d1","type":"text","x":10,"y":10,"width":20,"height":10,"text":"mercado"},
		{"id":"d2","type":"text","x":3050,"y":50,"width":20,"height":10,"text":"o ogro ataca aqui"},
		{"id":"d3","type":"text","x":20,"y":10,"width":20,"height":10,"text":"traidor","customData":{"verso":{"secret":true}}}
	]}
}"##;
        let b = read_board(text).unwrap();
        let card = |id: &str| b.cards.iter().find(|c| c.id == id).unwrap();
        let s = card("s").scene.clone().unwrap();
        assert_eq!(s.map.as_deref(), Some("m"));
        assert_eq!(
            (s.grid.as_deref(), s.cell, s.distance, s.unit.as_deref()),
            (Some("square"), Some(70.0), Some(1.5), Some("m"))
        );
        assert_eq!(
            (s.light.as_str(), s.weather.as_deref()),
            ("dark", Some("mist"))
        );
        assert_eq!((s.walls, s.doors.len(), s.lights), (1, 2, 1));
        assert_eq!((s.doors[0].x, s.doors[0].y), (1105.0, 0.0));
        assert!(s.doors[0].locked && !s.doors[0].open && !s.doors[0].secret);
        assert!(s.doors[1].secret && s.doors[1].open);
        assert_eq!((s.teleports[0].x, s.teleports[0].y), (1035.0, 35.0));
        assert_eq!(s.teleports[0].board.as_deref(), Some("Torre.canvas"));
        assert_eq!(s.sounds, ["Sons/vento.ogg", "Sons/gota.ogg"]);
        assert!(!card("s").hidden && !card("g1").hidden && !card("m").hidden);

        let one = card("g1").token.clone().unwrap();
        assert_eq!(one.marks, ["prone"]);
        assert_eq!((one.number, one.hp, one.light), (Some(1), None, None));
        // Two of one note are told apart by their numbers.
        let two = card("g2").token.clone().unwrap();
        assert_eq!(
            (two.number, two.hp, two.light),
            (Some(2), Some(Some(3.0)), Some(false))
        );
        assert_eq!(two.name.as_deref(), Some("Vulto"));
        assert!(card("g2").hidden, "marked hidden itself");

        // Hidden for standing in a hidden scene, though nothing on it says so.
        assert!(card("h").hidden && card("o").hidden);
        assert_eq!(card("o").token.clone().unwrap().hp, Some(None));
        assert_eq!(card("o").color.as_deref(), Some("1"));
        assert_eq!(card("p").subpath.as_deref(), Some("#page=3"));
        assert_eq!(card("p").scene, None);
        assert_eq!(b.annotations, ["mercado"]);
        assert_eq!(b.hidden_annotations, ["o ogro ataca aqui", "traidor"]);
    }

    #[test]
    fn a_text_that_is_not_json_is_an_error_and_an_empty_object_an_empty_board() {
        assert!(read_board("not json").is_err());
        assert_eq!(read_board("{}").unwrap(), BoardRead::default());
    }
}
