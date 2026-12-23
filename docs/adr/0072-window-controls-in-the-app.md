# ADR 0072 — The window's controls inside the app: no title bar on macOS and Windows

- Date: 2026-10-08
- Source: the maintainer, in session, looking at the Windows machine's HD
  screen: Obsidian has no title bar, its minimize, maximize and close
  buttons sit in the app's own body, "e comparando com verso a gente perde
  vários pixels verticais … a barra de título ela é inútil … para janelas
  menores isso impacta"; and "comparando com a versão do Mac, a gente tem a
  mesma situação. Os botões da janela ficam aqui no canto esquerdo"; "tem que tomar cuidado porque ao chamar a barra lateral
  direita corre o risco de botões ficarem escondidos" — check the right
  side bar on Windows and the left one on the Mac. Then, on the author's
  proposal: "pode escrever o ADR … e talvez já comece a implementar".
- Related: [0065](0065-a-folder-per-window.md) (windows of a folder),
  [0069](0069-windows-port.md) (Windows), [0071](0071-linux-port.md)
  (Linux), [0035](0035-cross-cutting-requirements.md) (accessibility).
- Status in the briefing: not present
- Revisions: 2026-10-20 — the window's zoom. The maintainer: *"por que
  ctrl+scroll ou command + e - não arrumam o zoom?"* (why don't
  ctrl+scroll or command + and - change the zoom?). `[DECIDED 2026-10-20]`:
  Cmd/Ctrl `+` and `-` and Ctrl with the wheel (a trackpad's pinch) zoom
  the whole window, as Obsidian and a browser do; Cmd/Ctrl `0` returns to
  100 %. `[DECIDED 2026-10-21]` (0072.z, option A: approved as built, in
  `zoomCore.ts` and `zoom.ts`): 50 % to 200 % in steps of 10 %; kept per device (it
  depends on the screen), not with the account; over a board, a map, a PDF
  or the graph the pinch and Ctrl with the wheel keep zooming that view;
  in the browser version the browser's own zoom applies and Verso does
  not take the keys.
  2026-12-23 — the phone's and the tablet's app. The maintainer, of his
  iPad: *"ta tudo tao pequenininho no ipad"* (everything is so tiny on the
  iPad), and of a quarter larger, *"agora ficou gigantesco"* (now it is
  gigantic). The webview's zoom is the desktop's alone in Tauri, so the
  settings' row did nothing there. Built: a tablet's letters are 17 px to
  the desktop's 15 and its icons 15 % larger (`screen/size.ts`), and the row
  sets that size in a phone's or a tablet's app, 80 % to 140 %, kept per
  device. The numbers are chosen in the code, on his iPad's screen.

## Context

Every window of Verso has the system's title bar on macOS and Windows
(`app/src-tauri/tauri.conf.json` sets no `titleBarStyle` and keeps
`decorations`): about 28–32 px that show only the app's and the folder's
name, which the app's own top row already shows. On a 1280 × 720 screen
that is 4 % of the height, more in a small window. Obsidian draws no title
bar: on Windows its window buttons sit at the right of its top row, on
macOS the system's buttons float over its top-left corner.

Tauri offers, on macOS, `titleBarStyle: "Overlay"` with `hiddenTitle`: the
title bar is gone and the system's buttons (close, minimize, zoom) float
over the content, where `trafficLightPosition` puts them. On Windows it offers a
window without decorations (`decorations: false`), whose buttons the app
draws and whose top areas the app marks as dragging the window
(`data-tauri-drag-region`; a double click there maximizes). A window
without decorations on Windows 11 loses the Snap Layouts menu shown when
the pointer rests on maximize, unless the window keeps its decorations and
only removes the caption, which `tauri-plugin-decorum` (community, MIT)
does. An undecorated window keeps its resize borders, and with `shadow`
(true by default) the system's border and shadow.

## Decision

Proposed by the author; decided by the maintainer on 2026-10-08 (Status).

1. **macOS: the system's buttons over the app.** `titleBarStyle:
   "Overlay"`, `hiddenTitle: true`, on every window of a folder
   (`main`, `window-*`); a note's popout (whose title is the note's name)
   and a web page's window keep theirs. `main` is set in
   `tauri.conf.json`, the `window-*` windows on their builder
   (`windows.rs`). The app's top row reserves the buttons' width at its left — the
   left ribbon's top, and the tab bar's start when the side bars are
   hidden — so nothing sits under them, and that strip drags the window.
   **The top row's own controls (the maintainer, 2026-12-06, after showing
   two other apps that have them there):** the side bars' toggles left the
   status bar for the top row, not duplicated there: at the left, beside
   the system's buttons (after Windows' and Linux's menu button), the file
   list's toggle with the back and forward arrows (‹ ›), which act on the
   focused pane's history, dimmed (`aria-disabled`) when there is no step,
   their keys in their tips; at the right, the right panel's toggle (left
   of Windows' and Linux's buttons), with the Table's unread count. Each
   stays in its corner whether its panel is open or closed — over the side
   bar's first row when it is open, at the left of the pane's tabs when it
   is closed —, and the corner it takes is reserved as the system's
   buttons' is, in a browser's window too; the folder's picker is a row of
   its own under the top row, above the table's chip, the search and the
   tree. A pane's header row that would wrap again beside that corner, or
   a part of it not fit (a board's bar at its fewest icons), starts below
   the top row instead. One pair of arrows for the window (the maintainer,
   2026-12-06, on seeing two): the panes' own ‹ › left their tools (ADR
   0076 item 4); a split's other pane is walked by focusing it, the
   arrows' tips saying they act on the focused pane, and a phone's pane
   ⋯ still starts with back and forward. The
   finish he chose from three pictures: the arrows one pill, the toggle a
   step apart, the folder's picker a soft card (a border and the page's
   colour), no line under the row. A file opened without its folder
   (ADR 0114) keeps the arrows; a phone keeps its bottom bar (ADR 0076).
   `[PROPOSED]` (chosen in the code, his to confirm): the ribbon has no
   toggle of a side bar any more — its *Arquivos* button, at its foot
   since 2026-11-24, would be a second one —, the top row's is the one,
   over its column.
2. **Windows: the app's own buttons.** `decorations: false` on the same
   windows; minimize, maximize/restore and close at the right end of the
   app's top row, with their labels for assistive technology (ADR 0035)
   and the system's hover colors (close in red). The empty parts of the top
   row drag the window; a double click maximizes or restores. The right
   side bar, open or closed, never sits under the buttons: the top row
   keeps their width at its right end, and the right panel's toggle, in
   that row since 2026-12-06 (item 1), stays left of them. Set on `main` in the configuration and on the `window-*`
   builder, as on macOS; the window permissions these need —
   `start-dragging`, `minimize`, `toggle-maximize`, `close`; `is-maximized`
   and the double click's `internal-toggle-maximize` are in `core:default`
   already — are added to `capabilities/default.json`, and the host test that guards permissions
   covers them.
3. **Linux keeps the system's title bar** until its port (ADR 0071).
4. **Checked in both engines:** the reserved strip with the side bars open
   and closed and in a narrow window (an e2e per platform's layout, run
   with a forced platform class), and by eye on the Mac and on the Windows
   machine — moving, maximizing (the window must not overflow the screen),
   snapping to a screen edge and with Win+arrows, resizing from each
   border; on the Mac, full screen, where the system's buttons hide and the
   reserved strip stays blank.

## Consequences

- **As built (2026-10-08).** macOS: the title bar set in
  `tauri.macos.conf.json` (merged on macOS only), and the `window-*`
  windows built from `main`'s configuration under their own label — a
  webview's own `trafficLightPosition` is ignored where child web views
  are on, as here. Windows: `decorations(false)` on both builders
  (`windows.rs`, `frameless`). The UI (`app/ui/src/frame.ts`) reserves the
  corner — 78 px on macOS; on Windows three buttons of 46 px, the top
  row's height — and pushes any bar of the top row that reaches it: aside
  by a spacer, or below the corner when it is narrower than that, a column
  of vertical tabs, or would no longer fit (the right bar's tabs in a
  narrow bar). Those bars carry `data-tauri-drag-region="deep"`: their
  buttons and tabs still click. The window permissions added are
  `start-dragging`, `minimize`, `toggle-maximize` and `close` (the rest is
  in `core:default`), guarded by a host test.
- **A double click on the tab bar's empty space maximizes the window**,
  as the title bar did; it made a new note before, which the bar's +, ⌘N
  and the bar's menu still do.
- **The top row follows the font size of the settings (2.45rem), the
  system's buttons do not**: they are placed for the default size (a row
  of 37 px) and still fit the smallest (12 px, a row of 29 px); in a
  bigger font they sit high in a taller row. Measured on macOS 26 on
  2026-10-08: the position asked for is not applied there — the buttons
  stay at the system's place, their tops 9 px down, about 3 px above the
  row's centre; the reserved corner covers them either way. Why, read in
  tao 0.35: it places them only when its own view draws, which the web
  view covering it never lets happen; a resize by a pixel at creation does
  not make it draw either (tried). So the top row's left group (the file
  list's toggle and the arrows, 2026-12-06; until then the side bar's head
  with the folder's name) is centred on the buttons, as VS Code's title bar
  is with the system's place; moving the buttons as Obsidian does would take `unsafe`
  code (forbidden, ADR 0029) or a dependency such as the plugin set aside
  above — not taken; **the maintainer, 2026-10-08: "Sem unsafe por
  enquanto"**.
- About 30 px more height on macOS and Windows, in every window of a
  folder.
- The window's name is no longer shown by the system: the folder's name
  stays in the app's top row and in the taskbar or Dock.
- The native menu is macOS's menu bar, untouched by the overlay; on
  Windows the caption's system menu (Alt+Space) goes, while Alt+F4 and
  Win+arrows stay the system's.
- On Windows the app owns behaviour the system gave for free (hover
  states, double click, keyboard focus of the buttons); each gets a test
  or a check by eye.

## Discarded alternatives

- **Keeping the system's title bar**: the cost the maintainer named.
- **A title bar of the app's own on macOS too**: the overlay keeps the
  system's buttons, their behaviour and their accessibility.

## Status

Accepted. **Decided by the maintainer on 2026-10-08** ("bora fazer os
botões internos antes de liberar versão"; on Windows, "Botões próprios"):
the app draws its own buttons on Windows, with no new dependency, "bonito
e consistente". The plugin was weighed and set aside on facts gathered that
day: `tauri-plugin-decorum` 1.1.1 (MIT) has had no release since
September 2024, opens Snap Layouts by synthesizing keystrokes (`enigo`)
and depends on old Objective-C crates on macOS; an in-house
`WM_NCCALCSIZE` handler would need `unsafe`, which the workspace forbids
(ADR 0029). Lost: the Snap Layouts menu on hovering maximize; Win+arrows,
dragging to a screen edge and Win+Z stay the system's.

**Amended on 2026-10-09, by the maintainer's word**, after seeing the
Linux port on GNOME and KDE: "de fato a gente vai precisar ter que remover
essa barra de título. Na versão Linux, essa barra é gigantesca … muito
espaço inútil". Item 3 ("Linux keeps the system's title bar until its
port") is met by the port (ADR 0071): on Linux a folder's window has no
system title bar either, and the app draws minimize, maximize and close at
the top right, as on Windows. The window is built hidden and shown once
built, because KDE's KWin otherwise kept its own bar.

As built 2026-10-22: the top row no longer follows the font size setting
(2.45rem of a root that no longer changes); the font size now sizes the notes'
text only (see ADR 0100, as-built note of the same day). Recorded, not decided.

Decided 2026-10-22 by the maintainer: (1) the font size sizes the notes only
(*"deveria ser"*), so the top row keeps its own size; (2) the macOS menu bar's
tabletop menu is named "RPG" (*"pode ser RPG mesmo"*); (3) Windows and Linux get
a menu like Obsidian's "Obsidian frame" — a menu button in the window's corner
opening the same menus as the Mac bar, Alt and Alt+letter opening them — (*"como
é o Obsidian no Windows e no Linux? Poderíamos seguir similar"*); being built.

As built 2026-10-22 (item 3 above): the menu button (☰, "Menu") sits in the
window's top-left corner on Windows and Linux, over the ribbon's width, which
starts below it as on the Mac. It opens the Mac bar's menus from the same
spec (`menu_spec.rs`, exposed as the `menu_sections` command): File, Edit,
View, Go, RPG, Window, Help, each row with its key (Ctrl for ⌘), the rows of
a feature that is off left out, the rows the palette cannot run grey, and
Settings… and Quit at the end of File (the Mac has them in the app menu).
Items run the palette's command. Alt alone opens it; Alt and the underlined
letter opens one (pt: A E V I R J U; en: F E V G R W H, chosen so that no
letter repeats and none is a key the window binds with Alt alone). Not built:
a menu in the browser window or on a phone. Recorded, not decided.

**The right panel's tab bar, on Windows and Linux (2026-10-23).** The
maintainer, from the Windows app: *"no windows os botões no topo tão bem ruim
e encavalado. deveria ter opção de reordenar com drag and drop como noutras
partes do sistema"*. The bar of the right panel's tabs reached the corner of
the app's own buttons and its tabs shrank one against the other. Decided in
the code, to confirm: a tab keeps its size (2.25rem) and its gap; the room
the bar has is what is left of the row after the corner (`frame.ts` pushes
the bar clear of it sideways, and the right bar is never sent down for want
of room); the tabs that do not fit leave the bar for a **⋯** button ("More
panel tabs") that lists them, and the chosen tab always stays in the bar. The
person reorders the tabs by dragging them along the bar (a pointer drag, as
the ribbon's: HTML5 drag and drop is dead in the WKWebView), by **Alt+←/→**
on a focused tab, or from the tab's menu (**Move left / Move right**); the
order is kept in the window's storage (`verso.rightTabOrder`) and a tab newer
than the saved order goes where it stands among the defaults
(`app/ui/src/panel/tabStrip.ts`; tried in `e2e/right-tabs.spec.mjs` with the
Windows frame and platform emulated).

### Amendment (2026-11-01): the right panel's tabs can be hidden and brought back

The maintainer, in chat, on the right panel having eight tabs (outline, links,
tags, favourites, explore, calendar, Table, Music), the Table and the Music
kept in view and the others folded into the "⋯" on a narrow panel, in pt-BR:
*"bom mas deveria ser possível esconder e reordenar e reaparecer abas"* (good,
but it should be possible to hide, reorder and bring tabs back). His standing
rules apply: every hide has a way back; the phone is first-class (390 × 844);
UX first. Built (`app/ui/src/panel/tabModel.ts` decides, `tabStrip.ts` draws,
`tabsSettings.ts` is the Settings block; tried in `e2e/right-tabs-hide.spec.mjs`
and `test/tabModel.test.mjs`), the choices being the author's, to confirm:

- **Hide**: the tab's menu (right click; a long press on a touch screen, which
  `touch.ts` makes where iOS fires no `contextmenu`; the menu key on a
  focused tab) › **Hide this tab**.
- **Reorder** (kept from 2026-10-23): a pointer drag with the mouse, `Alt+←/→`,
  and **Move left / Move right** in the tab's menu, which is what the phone
  has (a finger scrolls and long-presses, so the drag is the mouse's and the
  pen's). A hidden tab keeps its place in the order among the others.
- **Bring back**: the "⋯" button now also stands whenever a tab is hidden, even
  with everything else fitting, and lists the hidden tabs (**Show "…"**), then
  **Reset tabs** and **Tab settings…**; the bar's empty space and the "⋯"
  have the same menu on a right click. **Settings › Appearance › Right panel
  tabs** lists every tab with a switch and up/down: the sure way back.
- **The chosen tab always shows**, hidden or not. Something that opens a
  hidden tab (the status bar's item and the mini-player's name open Music)
  shows it in the bar for as long as it is chosen, and it goes again when
  another tab is chosen: the person's choice is never undone, and nothing
  opens into a tab that is not on screen (a panel naming no tab would be the
  alternative). A tab hidden while chosen hands the choice to its neighbour on
  the right (else the left).
- **The last tab cannot be hidden** (its switch refuses and the status line
  says why). A tab that is not available (the Table's and the Music's while
  their switches are off) is neither in the bar nor in Settings, and a
  hidden mark kept for it waits.
- **The fold now follows the person's order.** On a narrow panel the tabs that
  do not fit go into the "⋯", the chosen tab kept first, then the Table and
  the Music (ADR 0116 as amended 2026-10-31: the game's two tabs in view, the
  author's choice then *to be confirmed*), then the rest **in the order the
  person set**; hidden tabs are not counted. So on a phone the panel still
  shows the two tabs of the game after the chosen one.
- **Kept per device** in the window's storage, as the order and the ribbon's
  buttons are (`verso.rightTabOrder`, `verso.rightTabsOff`), never in the
  notes; settings do not sync today, so neither does this.
- **On a phone** the tabs, the Settings rows and their buttons are 44 px.

### Amendment (2026-11-01, later): the tabs' choices confirmed, and the phone's size

The maintainer was asked the choices above that were the author's, to
confirm. His words: *"Todas pode seguir sua recomendação com exceção: Abas no
celular vai ser mix de a com b, a) 34×44 px, as 8 cabem e o resto vai para …,
imagino que celular um pouco mais estreito não vai caber tudo"* ("follow your
recommendation on all of them, except: tabs on the phone is a mix of a and b,
a) 34×44 px, the 8 fit and the rest goes to the ⋯; I imagine a somewhat
narrower phone will not fit them all"). So:

- **Confirmed (item 2 = a)**: a hidden tab that something opens (Music from the
  mini-player) shows only while it is open and goes again when another tab is
  chosen.
- **Confirmed (item 3 = a)**: the order and the hidden set stay **per device**
  (`verso.rightTabOrder`, `verso.rightTabsOff`); an account-wide setting only
  later, if the per-device one bothers.
- **Decided (item 4)**: on a phone a tab is **34 px wide by 44 px high**. The
  drawer is `min(85vw, 320px)` and its close button takes 44 of it, so the
  eight tabs (8 × 34 = 272) fit exactly at 390 px with no gap between them
  (`.right-tabs { gap: 0 }` on a coarse pointer); on a narrower phone the
  tabs that do not fit go into the "⋯", the chosen tab first, then the game's
  two, then the person's order. Built in `app/ui/css/panels.css`, tried in
  `e2e/right-tabs-phone.spec.mjs` (the drawer's width at 390, 360 and 320).
  A tab 34 px wide is under the 44 px a finger usually gets: the maintainer
  chose it knowing so (a "mix of a and b": the height keeps 44).

The two choices marked *to confirm* in the amendment of 2026-11-01 above (a
hidden tab that is opened shows only while open; the order and the hidden
set stored per device) are **confirmed**, in the maintainer's answer to the
list of 2026-11-01: *"Todas pode seguir sua recomendação com exceção: Abas no celular vai ser mix de a com b, a) 34×44 px, as 8 cabem e o resto vai para …, imagino que celular um pouco mais estreito não vai caber tudo; 7. Se tiver logado com a conta do dono, deveria sim ser B; 11. deveria ser vc conferindo, B"* (follow your recommendation on all of them, except: tabs on the phone are a mix of a and b; 7: signed in as the owner it should be b; 11: it should be you checking, b).
