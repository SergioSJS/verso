# Manual checks in the app

- Started: 2026-10-07
- Source: the maintainer, in session: "mantenha um documento com toda
  implementação que precisa de um check meu testado local. isso nao deve
  travar nada" (keep a document with every implementation that needs a
  check of mine, tested locally; it must not block anything).

What the automated tests cannot fully reach — the real host, macOS, the
installed app — is listed here, one line per change, for the maintainer
to try in the installed app when they can. **Nothing here blocks a
commit, a merge or a beta; the checks gate only the release of V1**
(the maintainer, 2026-10-14, `docs/roadmap.md`, Phase 4 — V1, row V.15). Each item says what to do, what to see,
and the commit; a checked item says when. A check that finds a problem
becomes a fix, and the item points to it.

The walkthrough of the demo vault (`demo-vault-walkthrough.md`) is the
full tour of the app; this list is only what changed and is not yet seen
in the real app.

## Not yet checked

### The phone's floating bar of verbs (variant B, 2026-12-07)

- [ ] **The iPhone's safe area** (I, the iPhone app or the server's window in Safari, Face ID model): the pill stands clear of the home indicator (its foot about 22 px up, the indicator under it with room), 14 px from each side, the text passing under it blurred; upright and sideways (sideways the left and right safe areas keep it off the notch); in dark mode too.
- [ ] **Android's gesture handle** (A, the installed beta with gesture navigation): the pill's foot about 24 px up, the handle well under it, a swipe up from the handle still goes home and never presses a mark. With three-button navigation: the pill stands right above the buttons' bar, never over it.
- [ ] **The keyboard** (A and I): tap into a note in Editar: the pill goes as the keyboard comes and the keyboard's own bar takes the foot (on Android the pill never rides up on the keys); the same in the Table's message field, in a property's field and in the search; dismiss the keyboard: the pill comes back.
- [ ] **Back on Android** (A): open three notes in a row in one pane, open the file list: Back closes the list, then steps back to the second note, then the first, and only then leaves the app; with a menu or Settings open, Back closes that first. ⋯ › Voltar / Avançar walk the pane on both phones; on the iPhone that menu (or the palette) is the only way back.
- [ ] **Reduce transparency** (I: Settings › Accessibility › Display & Text Size › Reduce Transparency; A where the system offers it): the pill is solid paper, no blur.
- [ ] **Speed** (A, the maintainer's phone): scrolling a long note and panning a reader's board under the pill stays smooth; no lag from the blur.

### A refused token move and the window's buttons on Android (feat/after-beta3, 2026-11-22)

- [ ] **A refused move draws the token back** (A, the Android phone, a player who only reads the folder and edits her character's sheet, on a board the game master's window is not on): drag one of her tokens (one with an aura, among several of the same note): if the table says *A mesa recusou o movimento do token.*, the token is drawn back at once where it stood, its aura and label with it, and the other tokens keep their numbers; nothing needs a reload.
- [ ] **No window buttons on the phone** (A, the Android phone): open a folder, then reload the page (or let Android bring the app back after it was put away): no minimise, maximise or close at the top right, at first paint or later; the desktop app still shows them on Windows and Linux.
- [ ] **The Menu button on Windows and Linux** (A, `verso-win` and the Linux VM): the button at the top-left corner opens the menus (File, Edit, …), and Alt opens the menu bar.

### The Mac beta signed with a fixed identity, and the macOS permission line (ADR 0051 as built 2026-11-20, feat/beta-signing)

- [ ] **Permissions kept across installs** (A, this Mac, the installed beta): open a folder under ~/Documents in *Verso Beta*, allow it; run `scripts/install-beta.sh` again (it says *signed with "Apple Development: …"*) and open the beta: macOS does not ask for Documents (or Downloads, or the Keychain item) again.
- [ ] **The waiting line** (A): with the beta's Files and Folders permission reset (`tccutil reset SystemPolicyDocumentsFolder com.versomd.app.beta`), open a folder under ~/Documents: while macOS's prompt is up, the window says *Esperando a permissão do macOS para abrir esta pasta…* where the folder would be, not a blank window; *Permitir* opens the folder and the line goes.
- [ ] **The refused line** (A): reset again and answer *Não permitir*: the window says *O macOS não deixou o Verso ler esta pasta.* with the way to *Ajustes do Sistema › Privacidade e Segurança › Arquivos e Pastas*; allowing it there and opening the folder again works.

### Scenes and their grid (ADR 0121 T1, V.55, feat/after-beta3, 2026-11-15)

- [ ] **The grid on the phone** (A, the maintainer's phone, the installed beta): a board with a big map made a hex scene (a 4000 px map, cells of 40): pan and zoom smoothly at 390 × 844 and sideways; the grid follows the map without lag; the dialog fits, scrolls, every field reachable, Cancel always visible.
- [ ] **Contrast** (A): the automatic two-tone lines seen over a light parchment map and a dark cave map; *Escura*, *Clara* and a colour with low opacity.
- [ ] **Obsidian** (O, the Mac with Obsidian on the same folder): a scene shows as a group with its picture; move the group in Obsidian, reopen in Verso: the grid is still right; resize the group, or move the picture inside it, in Obsidian: Verso shows *A grade precisa ser alinhada de novo*; Obsidian kept every `verso` key.
- [ ] **The grid aligner by touch** (A, the phone): *Grade* opens the bottom sheet (at most a third of the screen, the map's middle above it); a finger on the ◯ handle moves the grid, on the ◇ handle sizes its cell, elsewhere moves the view; two fingers zoom; the ×4 loupe sits above the finger; *Medir N casas* by two taps; *Pronto* and *Cancelar* work. (Replaces the two clicks on one cell, decided 2026-11-19.)
- [ ] **A player at the table** (A, two accounts on a UniVerso): the player sees the grid; a drag of a card inside the scene snaps back (refused), outside it works.

### The ruler (ADR 0121 T3, V.55, feat/after-beta3, 2026-11-16)

- [ ] **A finger on the phone** (A, the maintainer's phone, the installed beta at 390 × 844 and sideways): *Régua* in the ⋯ sheet's Board section; drag with a finger from one cell to another and the label follows without lag; while the finger drags, a quick tap of a second finger adds a corner, and lifting the finger ends the measure, which stays; two fingers that move pan and zoom the board without moving the ruler; the bar's four buttons are all reachable, *Pronto* always.
- [ ] **Two real devices** (A, the Mac and the phone on one synced folder's board, or two accounts on a UniVerso table): the other device sees your ruler as you drag it, in your colour, with its label, and it goes when you press *Pronto*; a player's device draws the game master's ruler on a scene it is served and nothing on one it is not.
- [ ] **VoiceOver** (A, the Mac): Tab to the ruler; the arrows, Enter, Backspace and Esc are said as the status line reads them; the other person's reading is said a moment after they stop.

### Tokens (ADR 0121 T4, V.55, feat/after-beta3, 2026-11-16)

- [ ] **Two real devices** (A, the Mac as the game master and the phone as a player on a UniVerso table, the installed beta): a token of a note the player does not see, with a face name and picture: the phone shows only the face (long-press, search and the outline never name the note); a token with no face is not on the phone; release the note on the Mac: the phone shows the token whole.
- [ ] **The bar** (A, the Mac): enter a token whose note has a tracker and press − and +; the note's value changes alone and the note tab open beside it shows it; with the players' bar on, the phone shows the state's word change (*ferido* → *muito ferido*) while the board is open on the Mac.
- [ ] **A finger on the phone** (A, the maintainer's phone at 390 × 844 and sideways, as the game master): *Tornar token* in the selection's bar; the *Token* dialog's fields and buttons are easy to touch; a token is easy to pick at a low zoom (Not built: a larger touch target than its cells).
- [ ] **VoiceOver** (A, the Mac): a token is read as *Token Goblin 1, jogadores: Vulto, Current HP: 7 de 12*; the − and + buttons say what they do.

- [ ] **The token maker on the real phone** (A, the maintainer's phone, 390 × 844 and sideways, the installed beta): *Criar imagem do token…* in the *Token* dialog; drag the picture inside the circle with a finger and zoom with the slider and the − and + buttons; the dialog's *Criar e usar no token* is reachable (not under the board's toolbar); the new picture appears beside the note and the token shows it.
- [ ] **A large photo** (A, the Mac and the phone): a 12-megapixel photo as the source: the maker opens it without freezing the window, the preview follows the crop, the written file is at most 512 × 512 and small; on the Mac's WKWebView and the phone's browser say whether the file came out as WebP or PNG (a browser that cannot encode WebP writes PNG).
- [ ] **A picture dropped from the computer** (A, the Mac app): the system's file chooser (*Do computador…*) works in the real window; and so does a picture dropped from the Finder onto the dialog, which the host hands to the page (2026-12-10).
- [ ] **A large file dropped from the file manager** (A, macOS, Windows, Linux; 2026-12-10): with *Largest imported file* at 300, a PDF of 160 MB dragged from the Finder (or Explorer, or Files) onto a folder of the tree is copied into it; while it is dragged the folder under the pointer is marked — on a Retina or scaled screen, and again with the window zoomed to 150 % — and no mark is left once it is let go, nor after a drag that leaves the window or is cancelled with Esc. A picture dropped into a note, a board and the table's chat is taken in as before. Text selected in a note in Edit and dragged to another line moves there, and is copied with Option (Alt) held.

### Hiding from the players (ADR 0121 T5, V.55, feat/after-beta3, 2026-11-16)

- [ ] **Two real devices** (A, the Mac as the game master and the phone as a player on a UniVerso table, the installed beta): with *Novos itens escondidos* on, draw a long stroke on the Mac while the phone's board is open and watched: nothing of it ever appears on the phone; show it from the right-click menu and it appears; hide it and it goes.
- [ ] **A finger on the phone** (A, the maintainer's phone at 390 × 844 and sideways, as the game master): the ⋯ sheet's *Novos itens escondidos* and *Mostrar tudo que está escondido*; the toggle's pressed button stays on the canvas while on; the confirmation's buttons are easy to touch; a selection's *Escondido dos jogadores* button.
- [ ] **VoiceOver** (A, the Mac): the buttons say their pressed state; the lock on a hidden drawing is read as *Escondido dos jogadores: desenho*; the confirmation is announced and Esc leaves it.

### Initiative (ADR 0121 T6, V.55, feat/after-beta3, 2026-11-16)

- [ ] **Two real devices** (A, the Mac as the game master and the phone as a player on a UniVerso table, the installed beta): add two tokens to the initiative, show one: the phone's Table panel lists only that one, by its public face, and updates at once when the Mac ticks it; hiding or ticking the other pings nothing on the phone.
- [ ] **A finger on the phone** (A, the maintainer's phone at 390 × 844 and sideways, as the game master): the checkboxes, the eye, the arrows and *Limpar os checks* are easy to touch; the section is not squeezed out by the log.
- [ ] **VoiceOver** (A, the Mac): each row is read as a checkbox named after the character; Alt with the arrow keys moves it and says its place; the eye says whether players see the entry; a player's list is read as read-only checks.
- [ ] **The server before the apps** (A, at the next release): the server's schema moved to 27 (`table_initiative`); update servers first, then apps.

### Manual fog (ADR 0121 T11a, V.55, feat/after-beta3, 2026-11-17)

- [ ] **Two real devices** (A, the Mac as the game master and the phone as a player on a UniVerso table, server updated first: schema 31): paint fog over a room with a card, a token and a drawing in it; the phone loses them at once, with no reload, and draws the covered squares solid; reveal the room: they come back. The player's own token stays drawn inside the fog and moves there.
- [ ] **The measurement on VM 107** (A, a 4,000-wall scene with a dungeon's fog): a stroke and a reveal; the server's log shows no slow update, the game master's stroke is one item of under 1 KB (T11a′: 555–848 bytes measured on the Mac, where the scene's node was 206 KB), and a player's update for a reveal stays near the 1.8 KB measured on the Mac (plus the cards it shows).
- [ ] **A finger on the phone** (A, 390 × 844 and sideways, as the game master): *Névoa* from the ⋯ sheet; a rectangle by dragging, the brush, a polygon by taps and *Fechar o polígono*; the bar does not cover the map's controls.
- [ ] **VoiceOver** (A, the Mac): the tool is read as a group named *Névoa da cena*; *Coberto.* / *Revelado.* are announced politely; the bar's summary is read; with *Células*, the arrows move the cell and Enter paints it without a pointer.
- [ ] **The map picture** (A, a table): the first stroke on a scene asks to hide the picture; *Esconder a figura* sets it to *Não vê* in the Access dialog; a player's tree no longer lists it.
- [ ] **The server before the apps** (A, at the next release): the server's schema moved to 31 (`table_explored`), and a player's board now carries the fog's squares; update servers first, then apps.

### Token vision (ADR 0121 T12, V.55, feat/after-beta3, 2026-11-17)

- [ ] **The server before the apps** (A, at the next release): the server's schema moved to 32 (`table_ghosts`), and a player's board now carries her sight and ghosts in the scene's fog; update servers first, then apps.
- [ ] **Two real devices** (A, the Mac as the game master, the phone as a player on a UniVerso table): turn *Token vision* on in a scene with walls and a shut door, the player's token on one side, a monster on the other; the phone sees only her room; the game master opens the door: the monster comes into her board at once, with no reload; he shuts it: the monster goes and a faded ghost with *Last seen* stays where it stood; he moves the monster and renames it: her ghost does not change.
- [ ] **The measurement on VM 107** (A, 1 core, 1 GB; a 4,000-wall scene, 6, 12 and 24 cells and unlimited): a player's one-cell move and a door toggle with several players; the server's log shows no slow update. The Mac measured a sight in 17–72 µs at 6–24 cells and 0.66 ms unlimited in a dungeon, 1.2 ms unlimited outdoors; 20 tokens' sights cold 0.66 ms (12 cells) and 12.5 ms (unlimited); a door toggle recomputing 2 of 20 sights in 61 µs (12 cells) and 1.3 ms (unlimited). Record VM 107's figures in ADR 0121 item 10's "As built (T12)"; if unlimited sight is heavy there, the game master is warned (decided 2026-11-17).
- [ ] **Live sight on the phone** (A, a scene with *Sight follows the drag*): drag the player's token along a corridor; her sight follows a few times a second; dragged through a wall or a shut door, nothing beyond it shows while dragging.
- [ ] **The phone drawing it** (A, 390 × 844): pan and zoom a scene with a large explored area and several ghosts; nothing stutters (one small picture drawn per frame of view), the dimmed explored area and the ghosts' clock are readable.
- [ ] **The game master's token view** (A, the Mac and the phone): click a player's token: only its sight, explored and ghosts show; *See all*, Esc or the ground bring the whole scene back; *Remove ghost* removes it from the players' boards too.
- [ ] **VoiceOver** (A, the Mac, as a player): the scene's sentence says what is in sight and what was last seen, made only of what was served.

### A drawn frame made a scene, with fog and vision (ADR 0121, feat/frame-scene, 2026-11-20)

- [ ] **The server before the apps** (A, at the next release): `table_fog_map` gained `drawn` and the server serves a drawn scene's tiles; update servers first, then apps.
- [ ] **Two real devices** (A, the Mac as the game master, the phone as a player): a frame with a dungeon drawn in it (no picture) made a scene, fog painted over half; the Mac's fog bar counts the drawing's tiles up and says ready; on the phone the drawing shows only where no fog lies, on the board, light and dark theme; a wall moved on the Mac shows on the phone a moment after it is let go, never the old wall where it was.
- [ ] **The cut's cost on the Mac app** (A, WebKit): a 2,000 × 1,500-unit dungeon (4,000 × 3,000 pixels): note `__VERSO_TEST__.fogCuts`' time and tiles; and a 4,000-wall frame's re-cut after a small edit.
- [ ] **Obsidian** (A): the board opens and shows the frame as a group; nothing rewritten.

### The map under fog as tiles (ADR 0121 T11b, V.55, feat/after-beta3, 2026-11-17)

- [ ] **Two real devices** (A, the Mac as the game master, the phone as a player, server updated first): a painted JPEG map and a drawn PNG map under fog; the Mac's fog bar counts the tiles up and says ready; on the phone the map shows only where no fog lies, on the board and in the play view, at several zooms; the picture does not open from her tree.
- [ ] **The game master's phone decoding an 8,192-pixel picture once** (A, item 9's "to measure"): open a fogged scene with such a map on the phone as the game master; note the time to cut and whether the tab survives (the upload itself is refused from a phone, item 22: the tiles must come from his computer).
- [ ] **The measurement on VM 107** (A, 1 core): a player panning a fogged 8,192-pixel map at a frontier; the server's log shows no slow command; the maskings stay under 120 a second per account (measured on the Mac: a painted tile masked in 1.2 ms, a drawn one in 0.5 ms).
- [ ] **A 16,384-pixel map cut on the game master's computer** (A, the Mac app's WKWebView and the Windows app's WebView2; the limit raised 2026-12-06): a fogged scene of a 16,384 × 16,384 JPEG and of a 12,288 PNG; note `__VERSO_TEST__.fogCuts`' time, the app's peak memory (Activity Monitor / Task Manager) and that the fog bar ends on *Mapa pronto para os jogadores*; a player sees the revealed squares sharp at full zoom, never a blank map. On the Mac app also a 12,000² picture: either it is cut, or the bar says it is more than this device opens at once (WebKit on Linux decodes 134 megapixels and more blank; the Mac's threshold is not measured) — note which, and the peak memory (WebKit on Linux: +3.3 GB for 11,000²). Measured only headless in Docker (Chromium: 26–43 s and +1.2–1.4 GB for the 16,384² JPEG); a GPU-backed webview may differ.
- [ ] **WebKit's WebP** (A, the Mac app): a painted (JPEG) map's tiles go up as PNG kept as lossless WebP when the webview encodes no WebP — note which the server log or the tiles' sizes show.
- [ ] **Watabou's two pictures** (A): the players' picture chosen in the fog bar; the player never sees a secret room, with fog or after *Revelar tudo*.
- [ ] **Shared device** (A): sign out as a player, sign in as another; no tile of the first account shows.

### Walls and doors (ADR 0121 T8, V.55, feat/after-beta3, 2026-11-17)

- [ ] **The measurement on VM 107** (A, a table on the UniVerso of VM 107 with a 4,000-segment scene, the game master's installed beta): toggle a door ten times; the server's log or a proxy shows one message of about 150 bytes each (the harness measured 149 bytes and 0.43 ms in a debug build on the Mac), and no `collab_update` of the scene. Record the bytes and the time in ADR 0121 item 7, *Measured*.
- [ ] **The measurement on the phone** (A, 390 × 844, the game master's phone on the same table): draw twenty walls and toggle ten doors; nothing stutters (the editor draws only what is in view), and a toggle shows on the Mac's window at once.
- [ ] **A real second game-master window** (A, the Mac and the phone, both the game master): a door opened on one is shown opened on the other without a reload; a player's phone is told nothing (no event, no wall).
- [ ] **A finger on the phone** (A, 390 × 844 and sideways): *Paredes e portas* from the ⋯ sheet; tap draws and places; dragging an end or the middle of a wall moves it and writes once on release; the editor's bar (at the top on a phone) does not cover the map's controls and every button is easy to touch.
- [ ] **VoiceOver** (A, the Mac): the editor is read as a group named *Editor de paredes e portas da cena*; each action is announced politely (*Parede acrescentada*, *Porta aberta*); the picked wall is read with its kind and place.
- [ ] **The server before the apps** (A, at the next release): the server's schema moved to 28 (`table_doors`); update servers first, then apps.

### The play view and "Bring everyone here" (ADR 0121 T7a and T7b, V.55, feat/after-beta3, 2026-11-16)

- [ ] **Two real devices** (A, the Mac as the game master and the phone as a player on a UniVerso table, the installed beta): *Trazer todos para cá* on the Mac moves the phone's camera to the same place; the phone says *O mestre moveu a sua visão* and *Voltar para onde eu estava* returns it; a hidden card of the Mac's is nowhere on the phone, at the place or in the play view.
- [ ] **A finger on the phone** (A, 390 × 844 and sideways): *Abrir a cena* from the ⋯ sheet; drag and pinch move and zoom the map; every button in the bar is easy to touch; *Fechar* closes it; the bring note's buttons are easy to touch and do not cover the map's controls.
- [ ] **A TV-sized window** (A, the Mac, a window or an external screen at 1920 × 1080 or larger): the play view fills it, the map and tokens stay sharp at the fitted zoom and at 4×, the bar is readable from a distance.
- [ ] **Reduced motion** (A, the Mac's *Reduce motion* setting): the camera jumps instead of gliding when brought.
- [ ] **VoiceOver** (A, the Mac): the play view is read as a dialog named after the scene; the stage's instructions are read; the token count is read; the bring note is announced once, politely, without naming a place.

### The player window (ADR 0121 T7b', V.55, feat/after-beta3, 2026-11-16)

- [ ] **A real TV or second screen** (A, the Mac as the game master, a TV or an external screen on the same UniVerso table, the installed beta): *Janela dos jogadores* opens the scene as a chosen player; drag the window to the screen and use *Tela cheia*: the map and tokens stay sharp, the bar is readable from the couch, the cursor can be left alone.
- [ ] **Fullscreen in each browser** (A, Safari, Chrome and Firefox on the Mac; the TV's own browser if it has one): the button and F enter and leave full screen; Esc leaves full screen only and does not close the window.
- [ ] **Opened from the desktop app** (A, the installed beta connected to a server): the window opens in the system's browser; where a pop-up blocker stops the web version's new tab, the app says to allow windows from the address.
- [ ] **Bring everyone here on the TV** (A, two real devices): the screen moves to the game master's place and the table sees it go; a hidden card is nowhere on the TV.
- [ ] **VoiceOver** (A, the Mac): the window is read as a dialog named after the scene, with *Vendo como …* and the token count; the bring line is announced once, politely.

### A note edited offline on two devices, merged by block (ADR 0122, V.50, feat/after-beta3, 2026-11-15)

- [ ] **Two devices offline, different paragraphs** (A, the installed beta on the Mac and the phone, both syncing one folder): sync both, then turn the network off on both (airplane mode on the phone, Wi-Fi off on the Mac); on the Mac change the first paragraph of a note, on the phone the last; network back on both: one note with both changes on both devices, no conflict copy; *Ajustes › Sincronizar › Atividade recente* says *juntado — por bloco: …* on the second device to sync.
- [ ] **The same paragraph** (A): the same, both changing one paragraph: the note has a `> [!conflict]` box with both versions, named *No servidor — …* and *Neste aparelho — …* with the time; it reads well in Verso's reading view and, on the Mac, in Obsidian (an ordinary box); delete the box and the edit syncs.
- [ ] **A property on each side** (A): on the Mac change `status` in the properties panel, on the phone add a tag, both offline: both in the note; the frontmatter's text otherwise as it was.
- [ ] **See and undo** (A, then H on the phone at 390×844 and sideways): *Juntadas por bloco* lists the merge; *Ver o que foi juntado* shows the pieces with their side; *Desfazer a junção* asks, the note goes back to the server's version and a `(conflito, …)` copy appears on both devices. Edit the note after a merge: undo is refused, said. With VoiceOver: the buttons say their names, the pieces' sides are read.
- [ ] **A browser offline** (A, the phone's browser with the folder kept offline): the same two cases between the browser's copy and the Mac: merged alike.
- [ ] **Obsidian edits a note live in a room** (A, the Mac with Obsidian on the same folder): with the note open in Verso in its room and someone typing in the browser, change another paragraph in Obsidian: both changes end in the note, no copy.
- [ ] **A board on each side** (A, the Mac and the phone offline, B7): on the Mac move one card of a board, on the phone edit another card's text and add a card; network back: one board with all three on both devices, no copy, and it opens in Obsidian as before. Also draw a stroke on each side (or recolour a different stroke on each): both strokes on both devices, no copy. Then move the same card, or recolour the same stroke, on both, offline: the board's conflict copy, and *Atividade recente* says why.

### Confirming it is you with Touch ID or Windows Hello (ADR 0112, V.44, feat/after-beta3, 2026-11-15)

- [ ] **Mac, Touch ID** (A, the installed beta, a Mac with Touch ID): in *Ajustes › Servidores*, sign out of the server and connect again (a computer connected before this has no key); after ten minutes, *Convidar* at the table of a synced folder: the dialog *Confirme que é você* offers *Confirmar com o Touch ID ou a senha do Mac*, focused; press it: macOS's own dialog says *"Verso" is trying to confirmar que é você no servidor*; touch the sensor: the invitation is made, no password typed. The app's log says `proved to … with this device's key`; the console's log says *confirmou que é ela mesma neste aparelho*.
- [ ] **Mac, no Touch ID or a lid closed** (A): the same, the system's dialog asks for the Mac's password instead; typed, the action goes through.
- [ ] **Mac, cancelled** (A): *Cancel* in the system's dialog: the window says *A confirmação do sistema foi cancelada. Tente de novo, ou use a senha da sua conta.*, the focus is in the password field, and the account's password still proves. With VoiceOver on: the button's name says the method, the system's dialog is read by VoiceOver, the message is announced.
- [ ] **Keychain prompt after an update** (A): after installing a new beta, the first proof may show macOS's *Verso wants to use your confidential information stored in "com.versomd.app"* (the beta's signature changed): *Always Allow*; the proof then goes on. With `scripts/mac/local-signing-cert.sh` set up, no prompt.
- [ ] **Windows Hello** (A, the Windows VM or a Windows computer with a PIN set): connect again in *Ajustes › Servidores*; after ten minutes a share or *Convidar*: *Confirmar com o Windows Hello*; Windows's own dialog asks for the PIN (or face, fingerprint); the action goes through. Cancelled: said in words, the password works. Without Hello set up: Windows asks for the sign-in's user name and password instead.
- [ ] **Linux** (A, the VM 104 .deb): the dialog asks for the password only, as before.
- [ ] **The session ended** (A): end this device's session from the server's *Sessões* in the browser: the app's sync says it was signed out; connecting again makes a new key, and the old one is gone (Keychain Access: no `device-key:` entry for that server before the new sign-in).

### A board on a phone: the tools' bar upright, one column sideways (feat/phone-home-and-board, 2026-11-15)

- [ ] **Android, upright** (A, the installed beta on the maintainer's phone): open a board (*Panorama - Série Ironsworn.canvas*): nothing over the canvas but the drawing tools at the foot, in the bottom bar's place, above Android's navigation bar; draw, undo and redo from the top bar; select a card or a shape: its tools show, then go. ⋯ › Board: each verb works — a text card asks its text, *Imagem ou PDF…* opens the system's picker, *Buscar no board* raises the keyboard with the field visible above it, *Sumário* covers the board and its × closes it, *Exportar, fundo e ajuda* opens Excalidraw's menu on the board, *Texto* and back.
- [ ] **Android, sideways, both rotations** (A): the eight tools in one column at the right edge; with the camera cut-out on the right (turned the other way), the column clears it; every tool takes a tap; the extra tools' ⋮ menu opens whole on the screen.
- [ ] **A reader's board and a table's board** (A, a player of the maintainer's table): the bottom bar stays; ⋯ › Board has Buscar, Sumário and the menu; at a table, *who sees* is in the Board part for the game master.
- [ ] **iPhone sideways** (A, the AltStore build): the column clears the notch and the home indicator; each tool still takes a tap (about 40 px tall there).
- [ ] **The same order as the desktop** (A): the phone's bar and column read hand, selection, rectangle, arrow, pencil, text, eraser, ⋮ — as the Mac's toolbar from the hand on — and ⋯ › Board starts with *Exportar, fundo e ajuda*, as the ☰ is at the left on the Mac.
- [ ] **The tabs on the edges** (A, the maintainer's Android phone, gesture navigation on): on a board, a drawing, the graph and a map, a tap on the left tab opens the files and on the right one the panel; a swipe starting on a tab a finger's width in from the edge drags the drawer, one from the very edge is still Android's Back; sideways, the right tab sits left of the tools' column and clear of the camera cut-out; neither covers a tool, the selection's island or a card's buttons where it matters.

### The sideways swipe for the side panels on a phone (feat/phone-home-and-board, 2026-11-15)

- [ ] **Android gesture navigation** (A, the installed beta on the maintainer's phone, gesture navigation on): a swipe from the very left or right edge is still Android's Back (it closes a sheet, a drawer, then leaves the app) and never opens a panel; a swipe that starts a finger's width inside the screen, across a note, brings the right panel (right to left) or the files (left to right), following the finger, and the other way closes it. Try it in portrait and landscape, in Reading and in Edit (with the keyboard up and down), with the bottom bar hidden. Then raise the Back sensitivity to its highest (Android Settings › System › Gestures › System navigation › ⚙): a swipe starting inside the wider band is still Back, never a panel. With three-button navigation, a swipe that starts close to the edge opens the panel. Turning **Swipe sideways to open the panels** off in Settings › Appearance › Phone stops it, and the ⋯ sheet's switch shows the same state.
- [ ] **What keeps the finger** (A, the same phone): selecting text in Edit and dragging its handles sideways opens nothing; a wide table and a code block scroll sideways; the kanban scrolls column by column; a board, a drawing, a map, the graph and the data graph pan and draw; a PDF zoomed in pans; the keyboard's bar scrolls. A vertical scroll of a long note never opens a panel.
- [ ] **iPhone or iPad app and Safari** (A): the same swipes work with no edge behaviour of their own (the WebView has no back-swipe), and a vertical scroll that drifts sideways still scrolls.
- [ ] **TalkBack and VoiceOver** (A): with the reader on, the panels open from *Arquivos* and *Painel* as before; the swipe is not needed for anything.

### The updater's channel and words, Android's allow-installs step, ⌘O (fix/beta-0.9-feedback, 2026-11-15)

`cargo test -p verso-app update` covers the release picked (`update::pick`) and that nothing downloads while a phone does not allow installs; `app/ui/test/updateWords.test.mjs` the words of every code. What the tests do not see is the real update.

- [ ] **macOS beta** (A, macOS): with a newer final and a newer beta published, **Baixar e atualizar** installs the beta, never the final. The success line reads in the window's language. File › Open Folder shows ⌘O and opens the folder dialog.
- [ ] **Android** (A, phone): on a phone that never allowed installs from Verso, **Baixar e atualizar** opens Android's *Install unknown apps* page at once, before any download, and the card says to allow and tap again (*Nada foi baixado ainda*). Allowed, the next tap downloads and Android's install prompt opens; dismiss it and tap again: the prompt comes back without a second download.
- [ ] **After an update** (A, any desktop): the "Nova versão" notification of the version now running is gone from the bell's list.

### A UniVerso's own Cloudflare link (ADR 0117 D4 item 2, R5, feat/r5-universo-link, 2026-11-14)

The Rust tests run a stand-in `cloudflared`; the spike
(`~/.cache/verso-kit/tunnel-spike/RESULTS-R5.md`) ran the real one on VM
107 with a quick link and a token of no tunnel: a quick link from
`VERSO_TUNNEL`, the console's off/on/extend with no restart, `Host`,
`Origin` and a forged `X-Forwarded-For` through Cloudflare, the stops on
SIGTERM and `kill -9`. What it could not reach:

- [ ] **An own address by a real token** `[OPEN]` (no Cloudflare account was
  used): in Cloudflare's dashboard make a tunnel, copy its token, route a
  Public Hostname to `http://localhost:7341`; set `VERSO_TUNNEL=own`,
  `VERSO_TUNNEL_HOSTNAME`, `VERSO_TUNNEL_TOKEN_FILE` (or `sh universo.sh
  link own`); the log says `the internet link is on (own address, …)`, the
  console shows `https://<hostname>`, a browser opens it and signs in.
  Then once more pasting the token in the console instead (*Turn on my own
  address*), and with a wrong token: the console says Cloudflare refused it.
  Say whether the dashboard's service or the port the server listens on
  decided where the requests went (change `VERSO_TUNNEL_PORT` to try).
- [ ] **The Docker image** as the compose file runs it (`read_only`,
  `cap_drop: ALL`, `mem_limit: 768m`): `VERSO_TUNNEL=quick` downloads into
  `/data/tunnel` and comes up; the address in the console opens from a
  phone on mobile data.
- [ ] **The `.deb`** under `universo.service`'s hardening
  (`MemoryDenyWriteExecute`, `SystemCallFilter=@system-service`,
  `ProtectSystem=strict`): `sh universo.sh link quick` restarts the service
  and says the link is on; `journalctl -u universo` holds no address.
- [ ] **The console's Server page**, desktop and 390×844: *Turn on a quick
  link* asks to prove it is you when the session is older than ten
  minutes, then says *Turning on…*, the download's progress the first
  time, then the address with *Copy* and the time left; *Extend 12 hours*
  moves it; *Turn off* ends it; a screen reader reads each state.
- [ ] **ZimaOS / CasaOS**: the variable set in the app's settings reaches
  the container and the link comes up.

### A web page behind an overlay is a picture of itself (feat/web-snapshot, ADR 0056 revision of 2026-11-12)

The harness draws its own picture (two blue pixels) and the host tests run
without a web engine: no test has seen WebKit, WebView2 or WebKitGTK draw a
page's picture. Do each item on **macOS**, on **Windows** and on **Linux**
(X11 and Wayland), with a web note on *Show page* (`Web/jsoncanvas.org.md`)
and a note embedding a site that refuses frames (olddragon.com.br,
rolai.app), half scrolled out of its pane. Keep the log open: a line *no
picture of the page* means that system fell back to hiding the page.

- [ ] **The page stays behind the overlay**: open the quick switcher (⌘P /
  Ctrl+P), the palette, a menu of the tree, a confirmation and the folder
  switcher, one after the other: the page stays in sight behind each,
  exactly where it was and as sharp (a Retina screen; Windows at 150 %),
  and the overlay is drawn over it. A click on the picture does nothing.
- [ ] **No flash**: open and close the quick switcher ten times quickly:
  the page never goes blank, never jumps, and never shows a stale picture
  after the overlay closed; the live page is back (scroll it, click a
  link).
- [ ] **The embedded page, cut by its pane**: with the embed half above
  the pane, open the quick switcher: the picture is cut where the page
  was cut, the tab bar and the status bar not covered; close it: the
  live page is back at the same place.
- [ ] **A video playing**: a page playing a video (YouTube), then an
  overlay: the picture holds the frame of that moment; the sound goes on;
  closed, the video plays where it is.
- [ ] **Slow or no picture**: on a slow machine (the Windows VM), open an
  overlay: if the picture takes longer than about 150 ms the page hides as
  before and the picture appears when it comes. Say on which system the
  page only hides (a *no picture of the page* line in the log).
- [ ] **Memory**: open and close an overlay fifty times over a page:
  the app's memory (Activity Monitor, Task Manager) does not keep
  growing.

### iOS: the notes in the Files app (ADR 0119 A5, 2026-11-13)

- [ ] **On the iPad, an install from before** (A): install the new build over the old one; at the first start the log says *the notes moved to Documents/Verso*; **Files › On My iPad › Verso** lists the notes; the folder opens in Verso with every note; a note edited in another app through Files shows the change when Verso comes back to the screen. The folder switcher's old entry (if any) is said as gone, not opened empty.
- [ ] **A fresh install** (A): Files shows *Verso* at once, with the welcome lesson.

### This app is a server: the internet link, invitations and the table (ADR 0117, note 30, 2026-11-04)

The harness answers the link, the own address, the invitations and the seat in memory, and the Rust tests run the real server on a loopback listener; nothing downloaded, ran or talked to `cloudflared` or Cloudflare. Per system, then one line per row of ADR 0117 D9. Follow note 30 as a layperson would.

- [ ] **The download of `cloudflared` on each system** (A, macOS, Windows, Linux): with the link box ticked the first time, the panel says it is downloading (about 40 MB), the checksum passes and **Link no ar.** shows. On macOS the downloaded binary runs with no Gatekeeper prompt; on Windows no SmartScreen or firewall prompt blocks it; on Linux it runs from the data directory. Turn the link off and on again: no second download.
- [ ] **The child dies with the app** (A, each system): with the link on, quit Verso; no `cloudflared` stays in `ps` / Activity Monitor / Task Manager. On Windows also end the app from Task Manager: the Job Object takes `cloudflared` with it. On macOS/Linux kill the app with `kill -9`: the child exits by itself once it sees the app gone.
- [ ] **A real phone on mobile data** (A, iPhone Safari and Android Chrome, Wi-Fi off): open the quick link: the sign-in; open an invitation link made on it, make the account, sign in, and play at the Table (see the rows below).
- [ ] **A second Verso app through the link** (A, a second computer): **Ajustes › Servidores** with the quick link's address and an invited account; it signs in through the browser, syncs the shared folder both ways, appears in **Apps Verso de outras pessoas** and **Encerrar** drops it. With the network's address instead it does not connect.
- [ ] **Own address with `mesa.versomd.com`** (A, the maintainer's Cloudflare account): **Entrar na Cloudflare** opens the browser and finishes; **Configurar** makes the tunnel and the DNS record; the link comes up on the name with no countdown; quit and open with **Manter ligado ao abrir o app**: it comes back on the same address; a passkey made on it still works after a restart; **Remover meu endereço** deletes the tunnel at Cloudflare.
- [ ] **The 12 hours and a lost link** (A): with the link on, the countdown ticks and **Prorrogar por 12 horas** keeps the same address; let the computer sleep a few minutes, wake it: the window and a player's page both say the table is offline, and **Tentar de novo** works once it is back. A player's page for a link that ended shows **A mesa está offline**, not Cloudflare's page.
- [ ] **The tray and the status mark** (A, macOS and Windows): with the link on the tray shows **Link pela internet ligado** and **Parar**, in the window's language; Linux shows only the status bar's **Servindo · link na internet**.

D9, one line per row (A, with the link on and a real player in a browser, unless said):

- [ ] **Live co-editing in the browser**: two people in the same note see each other's cursors and names through the link; type for ten minutes, reload one side: nothing lost (WebSocket through the tunnel).
- [ ] **Sync from another person's desktop app**: the row above; also edit the same note on both and see it live. A phone is offered no sync.
- [ ] **Accounts, roles, invitations, shares**: an invited reader cannot edit; an editor can; an account creates no folder on the computer; ending an invitation before it is used makes its link open nothing.
- [ ] **One access model and the hides**: a folder served in part is invisible to an invited account given nothing of it, by name and by id; a note hidden from a player stays hidden after a reload.
- [ ] **Where the table is hosted** (2026-11-05): in the installed app, a table made in the served folder's window says *Hospedada em: este computador (https://mesa.versomd.com)* with the own address on; a table of a folder on the UniVerso at 192.168.3.150 says *Hospedada em: UniVerso 192.168.3.150:…*; the invitation link starts with the address said.
- [ ] **The master's Account** (2026-11-05): with the server on, **Ajustes › Conta** shows the name, the language and the paired phones; a new name reaches a player's chat at the next line; with the server off *Conta* is gone.
- [ ] **A table in a subfolder** (R1, 2026-11-05): tick the vault (e.g. *verso-rpg-test*) and choose only *Campanha Fractal* inside it; the window makes *Campanha Fractal* a table; a player invited to it sees *Campanha Fractal* alone (list, search, a note of another folder typed in the address), and the paired phone lists only the chosen folder.
- [ ] **A synced folder at its own table keeps syncing** (2026-11-06): a folder synced with the UniVerso at 192.168.3.150, served, made a table; with the window seated, a player edits a note through the link and it reaches the UniVerso (another device or the UniVerso's window); a note edited on the UniVerso reaches the player; the seated window's status bar shows the sync's mark and a conflict made on purpose; turning sync off and on in the seated window's **Ajustes › Sincronizar** works with no other window on the folder; the log shows no sync stop while seated, and after turning the server off in **Transformar em servidor** the window comes back to the folder with its sync still on.
- [ ] **Your phone through the link** (R3, 2026-11-13; A, a phone on mobile data, Wi-Fi off): with a quick link on, **Parear um celular**, read the link's QR; the computer asks **Foi você?** saying *pelo link*; allow; the phone opens the folders. Turn the link off and on (a new quick address): the phone's session is gone and it pairs again. With the own address, the paired phone keeps working after the link restarts.
- [ ] **Serve from the folder's page, with a player at another table** (R4, 2026-11-13): with the link on and a player at table A (folder A served), open folder B's page, **Servir deste computador**: the player at A stays connected and the quick link keeps its address. **Parar de servir** B with a window seated at it: the window comes back to the computer's folder; serve B again: its table, chat and players come back. Unticking A in Settings tells A's player the folder is gone.
- [ ] **Campaign folder**: with the folder served, right-click it and **Tornar esta pasta uma mesa** (no seat step), invite, release a note: the player sees it only once released. A phone is offered none of this.
- [ ] **Chat, rolls, secret rolls, 3D dice**: a player rolls and chats; a secret roll reaches only the game master; the dice fall on both screens.
- [ ] **Images at the table**: a player's image reaches the table through the link; an image over the tunnel's upload bound is refused in words (the measured numbers belong in the ADR's "As built").
- [ ] **Music and shared audio**: the game master's music is heard by a player through the link; a ten-minute **Compartilhar áudio** stays in sync (binary WebSocket, no UDP).
- [ ] **Notifications**: a system notification reaches a player through the link; on the network's certificate none is offered.
- [ ] **The phone offline**: a player through the link can make a folder available offline; at the next quick link that copy belongs to the old origin.
- [ ] **Trash and version history**: delete a note as an editor and restore it; the history lists the player's edit with their name.
- [ ] **The web window on a phone**: cold load through the link on mobile data, at 390 x 844: every panel reachable, no sideways scroll, within Cloudflare's 200 requests at once.
- [ ] **One top bar in the Android app** (2026-11-14; A, the installed beta on a phone): a note opens under one row (name over folder, mode, ⋯, tabs count at the right, bell) with the bottom bar shown (the default); the tabs button's sheet works by finger, closes with Android's Back, and with its switch off the bottom bar goes as a long note is scrolled down with the thumb, glide included, and comes back as it is scrolled up a little or tapped, above the gesture bar (nothing under it), on a Samsung phone too (2026-12-26); the drawers and the toasts stay clear of the gesture bar.
- [ ] **Read links**: turn **Ligar os links de leitura** on, make a link from the seated window, open it in a private window through the link with no account; turn it off and reload: it closes. A link to a folder inside the vault opens that folder alone, whole or in part.
- [ ] **Passkeys and tokens**: on the network the password only and no passkey button; through the quick link a passkey is made and signs in, and is gone at the next link; a personal token made in the browser lists a folder and writes nothing when it reads only.
- [ ] **Sign-in by mail and "forgot the password"**: no mail is sent; in **Pessoas convidadas**, **Nova senha** for a real player gives a link; sent by hand and opened on their phone through the link, it sets the new password once (a second open says it is used), the old password is refused after, and their open window was signed out when the link was made. **Encerrar sessões** drops their open browser and their desktop app at once; **Remover** (after the question) leaves them unable to sign in, and their desktop app and token open nothing.
- [ ] **Out on purpose**: there is no admin console and no sign-in by mail on this server (nothing to look for; the lesson does not promise either).

### Keys written the platform's way (fix/release-0.8.5, 2026-11-06)

Every chord the window writes comes from `app/ui/src/keyNames.ts`; `app/ui/test/keyNames.test.mjs` builds the catalogs as a Windows and a Linux window and finds no Mac glyph. What the test does not see is the real window.

- [ ] **Windows** (A, Windows): Settings › General › Developer console reads *View › Open Console (Ctrl+Alt+I)*; Settings › Appearance › Window zoom reads *Ctrl with + − 0, or Ctrl with the wheel*; a board's ☰ menu shows *Export… Ctrl+Shift+E*, its search's tooltip *(Ctrl+F)*.
- [ ] **macOS** (A, macOS): the same rows read *(⌘⌥I)*, *⌘ with + − 0, or ⌃ with the wheel*, *⌘⇧E*, *(⌘F)*.

### Sound files in the Linux app (fix/linux-audio, 2026-11-04)

On Linux the table's music and a note's audio player now get their file as a blob (`app/ui/src/audio/source.ts`). VM 104 has no sound card (only PipeWire's Dummy Output): there it was seen playing (`currentTime` advancing, no error), not heard.

- [ ] **Heard on a Linux machine with speakers** (A, Linux): in the installed .deb, a note with `![[Musica/taverna.mp3]]` plays when ▶ is pressed, its time runs and the length appears; seeking on the bar jumps there; the table's music (**Tocar para a mesa**) is heard, and its volume slider changes it.
- [ ] **Nothing changed on the Mac and Windows** (A, macOS and Windows): the same note's player shows the file's length before it is played (the file's own address, no blob), and the table's music plays as before.

### The embedded terminal (ADR 0115, 2026-10-31)

The harness has no pseudo-terminal (its shell is scripted); the host tests run a real shell on macOS, Linux (the container) and Windows (VM 103). What a real app, a real person's startup files, a screen reader and the AI tools themselves do is listed here, per system — macOS, Windows (VM 103), Linux (VM 104) — with Ajustes › Recursos › Terminal on:

- [ ] **The PATH of the person's own terminal** (A, each system): in a terminal tab, `claude --version`, `gemini --version`, `npx --version` answer as in Terminal.app / Windows Terminal / GNOME Terminal (Homebrew's, `~/.local/bin` and npm's global bin found); **Ferramentas de IA** lists as installed exactly the tools that answer there.
- [ ] **Accents at the prompt and inside a TUI** (A, each system): `ç`, `ã`, `é`, `õ`, `“ ”` typed at the prompt (on the Mac with Option dead keys, *Option como Meta* off) and inside Claude Code's prompt come out whole; emoji and box-drawing characters line up.
- [ ] **Claude Code's full-screen UI** (A): it draws, resizes with the pane (split, drag the divider), takes the mouse, and pastes several lines at once as one paste; `vim` and `htop` (Linux/macOS) leave the screen as it was.
- [ ] **Ctrl+C and closing** (A, each system): Ctrl+C stops `sleep 100` (`Start-Sleep 100` on Windows); a tab closed with `sleep 1000 &` running leaves no `sleep` in `ps` / Task Manager; quitting the app with a program running asks first. On Windows: close the app from Task Manager with `ping -t localhost` running — no `ping.exe` or `pwsh.exe` is left (the Job Object).
- [ ] **A reload keeps the agent** (A): start `claude` in a terminal, ⌘R / Ctrl+R the window: the tab comes back on the same running session.
- [ ] **The renderer** (A): the terminal draws with WebGL on each engine (WKWebView, WebView2, WebKitGTK); with WebGL refused (a VM without GPU), the DOM renderer still draws and scrolls.
- [ ] **Screen readers** (A): with *Modo leitor de tela no terminal* on, VoiceOver (macOS), NVDA (Windows) and Orca (Linux) read new output; the tab's name and the keys that leave the terminal are announced; the focus ring shows.
- [ ] **macOS privacy prompt** (A, macOS): the first `ls ~/Documents` in a terminal shows the system's prompt naming **Verso**; refusing it gives the shell's own "Operation not permitted", nothing of Verso's breaks.
- [ ] **Windows shells** (A, Windows): with PowerShell 7 installed, the line says `pwsh`; without it, `powershell`; Ajustes › Terminal e agentes › Shell do terminal › Prompt de Comando starts `cmd`; no console window flashes on open or on **Ferramentas de IA**.
- [ ] **Linux AppImage** (A, VM 104): in the AppImage build, `echo $LD_LIBRARY_PATH $APPDIR` in a terminal prints nothing of the AppImage, and `git`, `python3` run as from the desktop's terminal; with `$SHELL` unset by the display manager the shell is the account's own (or `bash`).
- [ ] **The native confirmation** (A, each system): with the switch on, the first new terminal (or **Ferramentas de IA**) of a run shows the system's own dialog "Permitir um terminal nesta sessão?"; Cancelar leaves the tab with a refusal and no shell; Permitir starts it, and later terminals in the run ask nothing; turning the switch off and on again asks once more.
- [ ] **A server's folder** (A): a desktop window on a server's folder not synced here opens the terminal in the home folder with its line; a synced one opens at the folder's root.
- [ ] **Cancelar, then Permitir** (A, each system; the Windows round of 2026-11-19): Cancelar on the native dialog leaves the tab saying *O terminal não foi permitido nesta sessão.* (no path's sentence, no English) with a **Permitir** button; the button shows the system's dialog again, and Permitir there starts the shell in that tab.
- [ ] **AI tools through `.cmd` on Windows PowerShell 5.1** (A, Windows: VM 103 has no PowerShell 7): install Claude Code or Gemini CLI with `npm i -g`; **Ferramentas de IA** › **Abrir …** types `claude.cmd` (`gemini.cmd`) and the tool starts, with no "running scripts is disabled"; `Get-ExecutionPolicy -List` is unchanged. With PowerShell 7 installed, the same button still starts it. Typed by hand in 5.1, `npx --version` is refused and `npx.cmd --version` answers, as lesson 36 says.
- [ ] **Ctrl+Shift+C** (A, Windows and Linux): with a selection it copies (Ctrl+V pastes it back), the shell sees nothing; without one it goes to the shell; Ctrl+C keeps both of its meanings. On the Mac, ⌘⇧C does nothing in the terminal.
- [ ] **The exit line in a narrow pane** (A, any system): with the window narrow and both side bars open, `exit 3` leaves *O terminal terminou (código 3).* whole in the status bar (wrapped, not cut).

### A Markdown file opened without its folder (ADR 0114, feat/single-file, 2026-10-30)

Per system — the double-click itself cannot run in the browser harness; each line on macOS, Windows (VM 103) and Linux (VM 104):

- [ ] **Open with** (A): right-click a `.md` in Finder / Explorer / Nautilus: Verso is offered under "Open with" (not as the default); choosing it opens the file in the loose-files window with no tree, the bar naming the file and its folder.
- [ ] **Double-click, app not running and running** (A): with Verso chosen as the app for `.md`, a double-click launches the app on the file alone (no empty window beside it); with the app running, the file is a new tab of the loose window, brought forward; a file inside a folder a window shows opens in that window instead.
- [ ] **Dock, Finder's "Open with" and `open -a`** (A, macOS): drag a `.md` onto the Dock icon; `open -a "Verso Beta" nota.md`; `verso nota.md` in a terminal — all three the same window; several files dropped at once each get a tab.
- [ ] **Names with spaces and accents** (A): `Minha nota ção.md` in a folder `Pasta com espaço`: opens, is saved, the bar shows the names right; on Windows also a path with `%20` from "Open with".
- [ ] **A file only in iCloud / OneDrive** (A): an evicted `.md` opens (brought down first); the older `.Name.md.icloud` marker is refused in words; a `.txt` says it is not Markdown and nothing opens.
- [ ] **Nothing beside the file** (A): after editing, `ls -la ~/Downloads` shows no `.verso`, `.trash` or temporary; the configuration directory gains no index for Downloads; `recent-files.json` lists the file.
- [ ] **Make Verso the default** (A): Get Info › Change All (macOS); Settings › Default apps with the Settings button (Windows); `xdg-mime default verso-app.desktop text/markdown` (Linux, after a `.deb`/`.rpm` install; the AppImage only once integrated) — then a double-click opens Verso. The installer never made it the default by itself. Uninstalling on Windows removes `Verso.Markdown.1` and the registration (`check-windows.sh`).
- [ ] **Open the whole folder** (A): the bar's button, the confirmation, the folder opened as a normal window; the loose window keeps its file.
- [ ] **The bar and the window's buttons** (A, 2026-10-31): macOS — the bar's file icon and name start right of the three real window buttons and sit on their line; dragging the bar's empty part moves the window, a double click zooms it, its buttons still click; full screen leaves no gap. Windows / Linux — the bar ends left of minimise/maximise/close and right of the menu button. Shrink the window to its minimum: one line, nothing under the buttons. A file in a folder opened before (`~/Downloads/verso-vault-test/projetos/projetos.md`) shows **Abrir “verso-vault-test”** beside **Abrir a pasta inteira**. The harness only simulates the frame (`&frame=mac|windows`).
- [ ] **Deleted while open** (A): remove the file in the file manager: "Gravar aqui de novo" makes it again; "Salvar uma cópia…" opens the system's save dialog and writes there.

### A data file opened without its folder (ADR 0114 items 31–33, 2026-10-31)

Per system — macOS, Windows (VM 103) and Linux (VM 104), on the installed package (the harness cannot reach the system's "Open with"):

- [ ] **Open with, for each type** (A): right-click a `.json`, a `.yaml` (and a `.yml`), a `.toml`, an `.xml` and a `.csv` in Finder / Explorer / Nautilus: Verso is offered under "Open with", never as the default; choosing it opens the file in the loose window, in the diagram. On macOS `scripts/install-beta.sh` asks Launch Services the same for each kind and fails if Verso is not offered; on an older macOS (before 27) the `.toml` is the one that needs the imported `io.toml` type.
- [ ] **The command line and the picker** (A, item 34): `verso data.json` (and a `.csv`, `.toml`) opens the loose window on the diagram; `verso nao-existe.json` says "no folder, Markdown file or data file by that name"; File › Open File… lists the eight extensions in the system's dialog (macOS, Windows, Linux's GTK picker) and a `.txt` is not selectable.
- [ ] **Text and save** (A): **Text** shows the file; an edit is saved in place (atomic; nothing beside it); a change made in another editor is read in, or shows the conflict banner if something was typed; deleting the file while it has unsaved text offers "Save here again" and "Save a copy…" (the save dialog offers the file's own kind, not Markdown).
- [ ] **A file the diagram cannot read** (A): an invalid `.json` opens as its text with the diagram's line saying why.
- [ ] **Windows registry** (A): after the install, `HKCU\Software\Classes\.json\OpenWithProgids` (and `.yaml`, `.yml`, `.toml`, `.xml`, `.csv`) list `Verso.Json.1`… (`Verso.Json.Beta.1`… for the beta), the extensions' default values are unchanged, Settings › Default apps lists Verso for each; the uninstaller removes them all (`check-windows.sh`).
- [ ] **Linux MIME types** (A): the installed `.desktop` says `MimeType=text/markdown;application/json;application/yaml;application/x-yaml;application/toml;application/xml;text/xml;text/csv;` and `Exec=… %F`; `xdg-mime query default application/json` is unchanged by the install.

- **Focuses file only in iCloud (macOS)**: with `.space/waypoints.json` evicted, the Focuses tab shows the notice with "Download now"; the click downloads it and re-reads the focuses; offline, the failure is said in the status line.

- [ ] **A folder opened from Finder with another window open: both stay** (A): with a window showing a folder, run `open -a "Verso Beta" <another folder>` (or drop a folder on the app's icon); the folder opens in a window of its own and the first window stays open with its folder. Do it again with a folder already open: that window comes forward, no third window. Repeat with the first window on a server's folder.
### The tree's folder row with a mouse, and a note above 16 MiB (B15, B7, 2026-10-31)

- [ ] **Mouse, then Tab, on the folder button** (A, macOS app): click the small folder button at a folder row's end (the page opens), then press Tab and Shift+Tab: the focus goes to the neighbours of the button, not nowhere, and the button shows its ring on keyboard focus.
- [ ] **The folder button, by hand** (A): on the installed app with a mouse, a click on a folder's name opens/closes it; the small folder button at the row's end appears on hover, opens the folder's page, and appears when reached with Tab; it looks right on every theme (contrast of the faint icon).
- [ ] **A real 17 MiB note** (A): in an opened folder, the notice shows above the text; search does not find a word inside it; the app stays responsive while it opens.

### Both folder windows come back (ADR 0065 item 7, fix/reopen-windows, 2026-10-23)

- [ ] **Two windows, quit, start: both back** (A): open two folders, each in its own window (File › New Window, open a folder); quit with ⌘Q; start the app. Both windows come back, each with its folder (a synced one syncs again; the log says "reopening 2 window(s) of the last session"). Repeat after an update by `scripts/install-beta.sh`.
- [ ] **A window closed before quitting stays closed** (A): with the two windows, close one by hand, then ⌘Q and start: only the other one comes back. Closing the last window (which quits on Windows and Linux) brings that one back next time. Repeat on Windows.
- [ ] **A folder that is gone** (A): rename one of the two folders while the app is closed; the start opens the other window and the log says the first is not reopened; no dialog.

### Sync with a cloud provider (ADR 0104, accepted 2026-10-21; WebDAV and S3 built)

Written ahead of the code. Since 2026-10-21 the WebDAV (Nextcloud) and S3 (AWS, R2, MinIO) checks can be run; the OAuth ones (Dropbox, OneDrive, Google Drive) still cannot. Each needs the installed desktop app and a real account at that provider; nothing here blocks a commit, a merge or a beta. The OAuth providers also wait for the developer accounts the maintainer creates (C.1); WebDAV and S3 come first (C.16). Repeat the list per provider.

- [ ] **Sign-in through the browser** (A): "Sync with…" a Dropbox, OneDrive or Google Drive; the system's browser opens (no embedded view), the consent names only the narrow scope (app folder, `drive.file`), the app comes back signed in, and the listener closes (a second visit to the loopback address gets nothing). Closing the browser tab without consenting leaves the folder unconnected, with a message.
- [ ] **First sync** (A): with notes on both sides, it shows what it will do (0079 item 11) and what does not apply to a cloud folder; nothing is deleted on either side; the folder appears under `Apps/Verso/<folder>` (or the WebDAV folder, or the bucket prefix).
- [ ] **A race between two computers** (A): edit the same note on two computers, offline, then reconnect both; no edit is lost: one version keeps the name and the other is a conflict copy named with the device's name. On Google Drive, check the overwritten revision is still in Drive's version history.
- [ ] **Deletion into the provider's trash** (A): delete a note here; it reaches the provider's trash (Dropbox, OneDrive, Drive), not a permanent deletion; on WebDAV and S3 the window says before connecting that a deletion is final unless the bucket has versioning.
- [ ] **Disconnect revokes** (A): Disconnect removes the secrets from the system's keychain and the app disappears from the provider's list of connected apps (or the token stops working); the local folder is untouched.
- [ ] **A Linux without Secret Service** (A): the cloud sync is refused with the reason and how to install a keyring.
- [ ] **WebDAV and S3** (A): a server without strong ETags or an S3-compatible service without conditional writes is refused at connect with the reason; plain-HTTP WebDAV needs the local-network confirmation.
- [ ] **WebDAV on Nextcloud** (A): connect, first sync, an edit on each side, a delete; the folder appears where chosen and a deletion is final (said before connecting).
- [ ] **S3 on AWS, R2 and MinIO** (A): repeat the same list on each; the bucket prefix holds the folder, the probe leaves no `.verso-probe` or `.verso-tmp` object behind, and the HEAD-then-DELETE notice appears on a service that ignores a conditional DELETE.
- [ ] **A refused service** (A): a WebDAV server without strong ETags, and Backblaze B2 (no conditional writes), are refused at connect with the reason, and nothing is written to the person's storage.
- [ ] **The keychain, per OS** (A): on macOS the secret is in Keychain Access; on Windows in the Credential Manager; on Linux in the Secret Service (a keyring such as GNOME Keyring). Disconnect removes it; a secret over 2000 bytes is refused with a message; a Linux without a Secret Service is refused with how to install one.

### The data diagram (ADR 0106, feat/datagraph, 2026-10-21)

Needs the installed desktop app on a Mac (and a screen with fingers for the first item); the end-to-end tests are in `app/ui/e2e/datagraph.spec.mjs`, and the harness is not the real web view.

- [ ] **Pinch and wheel in the real web view** (A): over a diagram (the demo's `Dados de Exemplo/npcs-da-campanha.json`), a trackpad's pinch and Ctrl/Cmd with the wheel zoom the diagram and not the window; two fingers on the trackpad move it; on a touch screen two fingers pinch and move it and one finger on a box's title drags the box.
- [ ] **Drag in WKWebView** (A): a box dragged by its title carries what hangs under it and drops where the pointer is; Alt held while dragging moves the box alone; the pointer leaving the window mid-drag ends the drag cleanly.
- [ ] **VoiceOver on the tree** (A): Tab into the diagram: it reads a tree, each box with its level and *expandido*/*recolhido*; the arrows walk parent, child and siblings, Enter folds; Alt+Shift+arrows and Alt+arrows move a box and the move is announced on the status line.
- [ ] **A big file** (A): a JSON of 5 to 20 MB opens as a diagram without freezing the window; fold all, unfold all, search and a drag stay smooth enough to use.
- [ ] **Save as board in the app** (A): *Salvar como board…* creates the `.canvas` in the chosen folder, opens it, and the cards and lines are where the diagram had them.
- [ ] **Windows and Linux** (A): the same on the Windows and Linux builds (WebView2, WebKitGTK).

### The RPG round: oracle, statblocks, layout editor, wizard, Credits (ADRs 0098, 0099, 0102, 0103, feat/rpg-tutorial, 2026-10-20)

Needs the installed desktop app on a Mac (and, for the last items, a UniVerso with two windows); the end-to-end tests of this round were written without being run (`oracle`, `statblock`, `layout-editor` and `world-wizard` specs in `app/ui/e2e/`) and the harness is not the real web view.

- [ ] **The window's zoom** (A, ADR 0072 revised 2026-10-20): Cmd/Ctrl `+`, `-` and `0` and a trackpad pinch zoom the whole window from 50 % to 200 % and say "Zoom 120 %"; quit and reopen, and open a second window: the zoom is kept; a pinch over a board, a map, a PDF and the graph still zooms that view, not the window. The webview's zoom cannot be reached by the browser harness.
- [ ] **The layout editor's drag in WKWebView** (A): in *Settings › RPG & Mesa Solo › Fichas e Templates › Edit* on a layout, drag a block by its handle in the tree: a line shows where it lands, the card on the right does not jitter, the drop moves it; ⌘Z undoes it. Alt+arrows do the same from the keyboard (HTML5 drag is dead in this web view, so this one is a pointer drag: say if it fails).
- [ ] **The colour pickers and the datalist** (A): in the editor's *Layout* section the colour fields of the appearance open the system's picker and the chosen colour draws the card; the key fields of a block suggest the keys of the layout and of the drawn sheet as you type (the datalist of the web view).
- [ ] **A tracker's click in Live Preview and in reading** (A): in *Yara do Farol* (`Campanha Fractal/`), a box of *Fôlego* clicked in Editar and in Leitura changes `reserva_2_atual` in Fonte and keeps the keyboard where it was (Tab, the arrows, Home, End); *Quebrado* on a fact strikes it and writes `quebrado: true`; ⌘Z in Editar undoes the write.
- [ ] **The oracle in a real room, two windows** (A): in a note shared through a UniVerso, opened in two windows (two accounts), *Consultar Oráculo* in one: the other shows a notice with the asker's name and the answer, and the answer line lands once in the note; an oracle question with the server stopped says it was drawn only in this window. Turn *Oráculos* off in one window only: its button goes, the other's stays.
- [ ] **The right callout and the right die, on the updated server** (A; ADRs 0102 and 0088, amendments of 2026-10-31): with the server deployed first, in a shared note with two `[!oracle]` callouts open in Leitura in two windows, the other window edits the second callout's text; then *Consultar Oráculo* on that second callout here opens with its own question and writes into it (not "the callout moved", not the first one). In a note with `dice: 1d20` twice and a fenced example holding `` `dice: 1d20` ``, one window in Editar and the other in Leitura: a roll of the second die shows on the second die in both. With a reader account on a note holding `dice: 1d20` inside a `[!secret]` block and in the open, the reader's window shows neither roll of the owner (nor in the Table), and does show a roll of a code written only in the open. Then an app not yet updated against the updated server: the oracle and the dice work as before.
- [ ] **The server-drawn toast** (A): the notice of a question, a spark and a table draw reads *<name> consultou o oráculo: …* / *sorteou uma faísca* / *sorteou numa tabela*. Say whether it also shows as the system's notification when the window is in the background (ADR 0084).
- [ ] **Credits' links** (A): *Settings › Application › Credits*: *Abrir* on a work and on the software opens the page in the system's browser, not in a window of the app; no link opens inside the app.
- [ ] **The tabs' right edge back to normal** (A): with both side bars open and many tabs, the strip's right end shows the last tab whole and the new-tab button, as before the round's CSS changes (`panes.css`, `chrome.css`); a narrow window too.
- [ ] **Selecting in Editar moves nothing** (A; ADR 0061 item 9, revised 2026-11-07): in the app on the Mac and on Windows, dark theme, a note with a quote, an H1, a paragraph with **bold** and a `[[link]]`, two H2 and a list, in Editar: ⌘A (Ctrl+A), then a drag from the top to the end — the Markdown shows on every line and the headings, paragraphs and list stay where they were; no box round the paragraph under the pointer. The caret clicked into a heading moves nothing. The selection is one even shade (no darker strips at the blank lines, between words or at line ends), in light and dark, and inside a code block it still shows; on an iPhone the selection's handles still appear.
- [ ] **"Adicionar propriedade" on a note without frontmatter** (A): open a note that has no frontmatter in Leitura and Editar: the tag icon beside the title is *Adicionar propriedade*; click it: a `---` block with the property is written at the top, the rest of the note untouched; ⌘Z takes it back.
- [ ] **The wizard on a real folder** (A): *Novo projeto a partir de modelo…* with the *Campanha de RPG (Dados Críticos)* bundle on a folder in iCloud/OneDrive: the tree is shown before anything is written; a folder unticked is not on disk afterwards; an existing name is kept, not overwritten, and the report says so.

### UniVerso found on the network, and a bad DNS survived (ADR 0097, feat/universo-discovery, 2026-10-16)

Needs the installed desktop app and a UniVerso on the home network (the maintainer's ZimaOS); nothing here was run on a real network when it was built.

- [ ] **Discovery on the home LAN** (A): on the machine running UniVerso with the port published beyond loopback and host networking (`network_mode: host`), open *Settings › Servers* in the desktop app: within a few seconds *Found on this network* lists `UniVerso-xxxxxx` with the address (`http://<ip>:7340`) and *no HTTPS*. Click *Connect*: the address fills in and the browser opens the device-approval page of that address. Nothing happened before the click (the server's log shows no request from this Mac until then). Close the section: the list is gone, and the app's log shows no further browsing. With the compose file as it is (bridge network) the list stays empty and says what to do. On the server `VERSO_ANNOUNCE=off`, restart: nothing is listed.
- [ ] **The macOS prompt** (A): the first time on macOS 15 or later, the system asks for the **Local Network** permission with the words of the Info.plist (which now also say the app looks for servers). Deny it: say whether the list stays empty silently or the app says something — and whether the **bad-DNS fallback** (below) also finds nothing, since the permission is said to gate the app's unicast DNS queries to the local network too; allow it in System Settings › Privacy & Security › Local Network and both work.
- [ ] **Windows adapters** (A): the DNS fallback asks only physical adapters that are up (`Get-NetAdapter -Physical`). On a Hyper-V host with an external vSwitch (`vEthernet`), with a phone tethered by RNDIS, and in a VM with a virtio NIC, say what `Get-DnsClientServerAddress` lists for them and whether a bad system DNS is then survived or the app says the server is unreachable (it must fail safe, never ask a VPN's resolver).
- [ ] **Windows and Linux** (A): on Windows, whether Windows Defender Firewall asks about the app on the first browse (UDP 5353), *Private* only; whether the desktop finds a server on the same Wi-Fi. On Linux with Avahi running, whether the browse and the server's announcement coexist with it.
- [ ] **A server with its public address** (A): with `VERSO_PUBLIC_URL=https://<name>` set on the server, the row lists exactly that address and a click starts the sign-in at it; with the server's own TLS (`VERSO_TLS_CERT_FILE`) and no `VERSO_PUBLIC_URL`, the row says to set it and has no button.
- [ ] **A bad DNS** (A): point a name at a wrong address in the system's first DNS server (or the router's, as on the maintainer's network) while another server of the list has the right one; in the desktop app connect to `https://<that name>`. It connects, within about a connect timeout the first time and at once after; the log has no WARN. Make no server answer: the notice reads *Não foi possível alcançar o servidor <name> — … <name> → <ip>: sem resposta. Confira o DNS desta rede…* and the WARN line in the log names each IP with where it came from (`system`, `dns <server>`). With a name whose certificate is for another name nothing connects (the name is verified, not the IP).

### Insert image in the editor's toolbar (feat/insert-image, 2026-10-15)

Needs the installed app on a Mac, a Linux and a Windows computer, an iPhone (Safari) and an Android (Chrome), through a UniVerso and through *This app is a server*; the picker and the camera are the system's and no test reaches them (the end-to-end tests stub the file chooser).

- [ ] **The desktop's file picker** (A): in a note in Edit mode, the toolbar's last button opens a menu with *From this computer…* and *From the folder…* (no *Take a photo*). *From this computer…* opens the system's panel (the Finder's on macOS, the Explorer's on Windows, GTK's on Linux), filtered to images; choose one: it appears in `assets/` (or the *Attachments* setting's folder) with its name, `![[name.png]]` is at the caret, the status line says so, ⌘Z takes the embed back (the file stays). On Windows and Linux too: the panel opens, and a file with a space or an accent in its name is embedded and shown. Choose the same file again: `name (2).png`.
- [ ] **A big picture and a HEIC** (A): a 20 MB photo on the desktop is copied and shown; on macOS a `.heic` is copied as it is (the editor shows it only where the web view can).
- [ ] **The phone's gallery and camera, iPhone Safari** (A, through a UniVerso over HTTPS and through *This app is a server*): the menu has *Photos and files…*, *Take a photo* and *From the folder…*. *Photos and files…* offers the photo library, *Take Photo or Video* and *Choose File*; the photo chosen is copied (`IMG_1234.jpeg` or `image.jpeg`, as Safari names it) and embedded. *Take a photo* opens the camera straight away; the shot is saved as `Foto AAAA-MM-DD HHMMSS.jpg` and embedded. Denying the camera permission leaves the note unchanged and the gallery still works.
- [ ] **The phone's gallery and camera, Android Chrome** (A): the same two choices; *Photos and files…* offers the camera and the gallery; *Take a photo* opens the camera.
- [ ] **Over 32 MB on a server** (A): a picture over 32 MB through a UniVerso or *This app is a server* is refused in the status line (at the top of the pane on a phone) with nothing copied.
- [ ] **A reader** (A): as a reader of a shared folder, the button says *You can only read this folder* and copies nothing.
- [ ] **The server out of reach** (A): stop the server while a note is open and insert an image: the status line says the server could not be reached, and no embed is written. With the folder kept offline on the phone, the image is kept with the other changes and goes up when the network returns.
- [ ] **The screen reader** (A): the button is announced as *Insert image*, a menu; the items are read; the result is read from the status line.

### Syncing into a brand-new server (ADR 0079 item 1, 2026-10-16)

- [ ] **Just sync, on a fresh UniVerso** (A, the desktop app): install a UniVerso with no folders, sign the app in as its admin (*Settings › Servers*), with a folder of notes open. The block says *No folder on this server yet.* and one button, **Sync ‘<folder>’**, with a line under it; no invitation text. One click: the button is busy, the server's folder appears under the same name, the status bar goes to *Syncing* and then *Synced*, and the heading of the server takes the focus. Every note of the folder is still on this computer, unchanged (look at the files), and open in the browser at the server. The server's log has no ERROR and the app's log has none. Then turn the sync off, open another local folder named like the first one: *Sync* makes `name (2)` and does not touch the first. With an account that may not make folders (the admin turns it off), the old invitation text shows and no button. *Make an empty folder…* asks a name, makes it, says so and puts the focus on its row. With the server stopped, the click says it could not reach it, with *Try again*.

### A rename on the server arrives as a rename (ADR 0079, B12, 2026-10-31)

- [ ] **Renamed in the browser, on the Mac** (A, the installed app and a real UniVerso): a folder of the Mac synced with the server, a note of it open in a tab on the Mac. In the browser, open the same note, type a line, and rename it from the tree (or its title) right away. On the Mac, within a few seconds: the file has the new name with the browser's line, no file of the old name, nothing new in the folder's `.trash/` (look in Finder with ⇧⌘. or `ls -a`), and the tab is on the new name, the status line saying *Renamed or moved on another device: … Its tab followed it.* *Settings › Sync › Recent activity* says *renamed here*, never *deleted here*. The Mac's log (`~/Library/Application Support/verso/logs/verso.log`) has `renamed_here: <new> (<old>)` and no `deleted_here` for it, and no ERROR.
- [ ] **A folder and a selection** (A): rename a folder holding three notes in the browser, then drag two notes into another folder at once: on the Mac each file arrives moved, none in `.trash/`, the old folder gone.
- [ ] **Edited on the Mac meanwhile** (A): pause the Mac's sync (*Pause*), edit the note on the Mac, rename it in the browser, resume: the Mac's file is renamed, its edit is on the server under the new name (the browser shows it), and no old name comes back. Edited in the browser too: one conflict copy beside the new name.
- [ ] **A name taken on the Mac** (A): with sync paused, make `Nova.md` on the Mac; in the browser rename another note to `Nova`; resume: both texts are kept (the server's under `Nova.md`, the Mac's as its conflict copy), nothing lost.
- [ ] **Windows and Linux** (A): the first check on the Windows and the Linux app, a name with an accent among them (`Sessão`).

### This app is a server (ADR 0096, feat/local-server-build, 2026-10-15)

Needs the installed app on a Mac, a Linux or a Windows computer, a real phone (an iPhone and an Android), an iPad, and a home network; nothing here was run on a phone or in the installed app when it was built.

- [ ] **The folder list with many folders** (A; ADR 0096, 2026-10-16): with a dozen or more recent folders, *Settings › This app is a server › Folders served* lists them as the folder switcher does — freshest first, one row each, no groups — with a filter box above and *N ticked of M* in the heading. Two folders of the same name (say two `Caderno`) read `in <directory>` beside their names, and only those. Tick one: the count moves. With VoiceOver/Narrator each box is read with its name (and directory when shown). In a narrow window nothing scrolls sideways.
- [ ] **The folders to serve: this vault first, the recent ones grouped** (A; ADR 0096 item 2, 2026-10-16): with 40 recent folders, *Folders served* starts with *This vault · <name>* (the one open in the window) alone, its tree of folders open under its box once ticked; *Recent · N folders* is shut and opens with Enter or a click, and stays as left after closing Settings and reopening the app. The filter is inside it and leaves the open vault alone. In a row, the name and the directory (`, in <dir>`) or the sync note are apart, not glued; with VoiceOver/Narrator the box reads its name and then its hints.
- [ ] **Serving only some folders of a folder** (A, a real phone; ADR 0096 item 2, amended 2026-10-16): on a vault with, say, `Projetos`, `Diário`, `Segredo` and a note at its root, tick it and open *Choose folders* on its row: the tree lists its folders (none hidden, like `.obsidian`), the vault's box reads *partly* once a folder is ticked. Tick `Projetos` and `Diário` and turn the server on (the tree is locked while it serves). Pair the phone: its folder switcher lists *Projetos* and *Diário* as two folders and **no vault**; open each, and search a word that is only in `Segredo` or in the root note: nothing. With the vault's attachments folder set to `Anexos` (Obsidian: Files and links), a picture of `Anexos` shows in a `Projetos` note and the phone cannot add or change anything there, and no note kept in `Anexos` is listed, searched or opened; the tree says which folder goes along. A symbolic link in `Projetos` to `Segredo` shows nothing of `Segredo`. In a `Projetos` note, a link to a note in `Segredo` shows as *not in what was shared with you*. Make the phone an editor (*Can edit*): it writes inside `Projetos`; the vault's other folders are unchanged on the disk, except links rewritten by a rename of a `Projetos` note (the phone is never told which notes). Two chosen folders of one name (`A/Notas`, `B/Notas`) read *Notas* and *Notas (2)*. Turn it off, untick every folder in the tree: the vault is not served at all any more (the maintainer, 2026-10-16: unticking the last one stops serving it); *Serve the whole folder* (or ticking the vault again) serves every note. Close the window's folder in the case the file system folds (`DIR` for `dir`) and move a folder with a link inside it into the chosen folder's parent: still nothing of the vault outside shows or changes. Rename a chosen folder on the disk, turn it on: that folder is left out; delete every chosen folder: it refuses to start.
- [ ] **Turning it on** (A): *Settings › This app is a server*. Nothing is ticked. Tick the demo vault, *Turn the server on*: the explanation of what the system will ask comes first (once); then it serves, the status bar shows *Serving* with *Stop*, and Settings shows `address:port`. Quit the app and open it again: it is off (and on again at start only if *Keep on when the app starts* was ticked). *Stop* in the status bar closes it.
- [ ] **The macOS prompts** (A): the first time, the system asks about the **Local Network** and, with the firewall on, *Allow incoming connections?* for Verso (an app not notarized asks; a notarized one may not). *Allow*: the phone connects. *Deny* (System Settings › Network › Firewall, remove Verso): turn it on again — the section says the computer could not reach its own address, with the macOS steps; allow it and turn it on again. Say whether the self-test (this computer connecting to its own address) really fails when the firewall refuses, or passes while a phone still cannot: that decides whether the warning is enough.
- [ ] **The Linux firewall** (A): with `ufw` on and the port closed, the same warning with the Linux line; `ufw allow from 192.168.0.0/16 to any port <port> proto tcp` and a phone connects.
- [ ] **The Windows firewall prompt** (A): on Windows, the first time it listens, the explanation says what Windows Defender Firewall will ask (for which networks; leave *Public* unticked) and Windows asks *Allow Verso to communicate on these networks?*; with only *Private* ticked, a phone on the same Wi-Fi connects, if the Wi-Fi is set to Private. Refuse it (or set the Wi-Fi to Public): the section says the computer could not reach its own address, with the Windows steps; allow it, turn the server off and on again, and it works. Say whether the self-test really fails when the firewall refuses.
- [ ] **Pairing a phone with a Windows laptop** (A): the whole pairing — QR, code, *Was it you who scanned this QR?*, *Allow* — from a Windows laptop to an iPhone and to an Android; a note read and edited from the phone; *Revoke*; and the server stopping by itself when the laptop changes network (Wi-Fi to a hotspot). The app's log shows no ERROR. Also `verso serve` in a terminal on Windows (`$env:VERSO_DATA_DIR`, `$env:VERSO_FOLDERS_DIR`), Ctrl-C stops it.
- [ ] **Pairing a real phone by QR** (A): *Pair a phone* shows a QR, the address and a code, and a countdown from 2:00. The iPhone's camera reads the QR and opens the page; the page asks for no password. On the computer *Was it you who scanned this QR?* shows the phone's name, its address and the time; *Allow* with *Can edit* off: the phone opens the window with the ticked folder, read-only (*Você só lê esta pasta*). Open the dialog again, pair as an editor, and edit a note on the phone: the note changes on the computer's disk and in its window.
- [ ] **The code typed by hand** (A): on the phone, open `https://<address>:<port>/pair` by hand and type the code: the same question on the computer. A wrong code three times closes the window and the computer says so; the right code afterwards is refused.
- [ ] **Expiry and closing** (A): leave the dialog open for 2 minutes: it says it expired and the QR no longer pairs; close the dialog while a phone waits: the phone's page says it was refused. Scan the same QR twice: the second is refused.
- [ ] **The certificate warning, iPhone Safari** (A): *This Connection Is Not Private* → *Show Details* → *visit this website*: the page loads; a second visit does not warn again. Say whether the session cookie (`__Host-…`, Secure) survives a closed Safari. The fingerprint in the dialog is the one *View Certificate* shows.
- [ ] **The certificate warning, Android Chrome** (A): *Your connection is not private* → *Advanced* → *Proceed*: the same pass. A WebSocket over the accepted certificate works (the notes load).
- [ ] **What the phone cannot do** (A): offline for the folder is declared unavailable (a service worker does not run on an untrusted certificate); passkeys are not offered; Settings on the phone has no *Servers* or account page.
- [ ] **Sleep and wake** (A): with a phone connected, close the lid and open it on the same network: the server serves again (the phone reconnects on its own); the status bar still says *Serving*. Close it, change network (another Wi-Fi), open it: serving has stopped by itself and a notification says why; turning it on again needs the phones to pair again (the address is a new origin).
- [ ] **A café-like network** (A): on a Wi-Fi with client isolation (a phone hotspot with isolation, or a guest network) the phone cannot reach the computer; the app, which can reach itself, does not claim otherwise — say what the phone's browser shows and whether the pairing dialog's wording helps. On a VPN turning on while serving: serving stops (a new address).
- [ ] **Revoke and forget** (A): *Revoke* on a connected phone: its page loses the window at once and a reload asks to pair; *Forget all phones*; *Replace this computer's identity* (the fingerprint changes; every phone must pair again, and its browser warns again).
- [ ] **The notification** (A): the first connection of a paired phone raises *Phone connected* in the window (a toast and a line in the list), not a system notification; the second connection raises nothing.
- [ ] **mDNS** (A; revised 2026-11-15, ADR 0117 D19 item 5): while the computer serves **on the network**, `dns-sd -B _verso-local._tcp` then `dns-sd -L Verso-xxxx _verso-local._tcp` (macOS) or `avahi-browse -rt _verso-local._tcp` (Linux) on another machine lists `Verso-xxxx` at host `verso-<20 hex digits>.local` with a TXT of `v=2`, `port` and `pin` (the key's SHA-256, the same as the end of the fingerprint's hash) and nothing else; opening and closing the pairing dialog changes nothing; **Parar** makes it disappear within seconds (the goodbye); with only *Por um link na internet* ticked nothing is announced.
- [ ] **The updater** (A): with a phone connected, *Check for updates* › a version with *Restart now*: the card says how many phones are connected and will be disconnected; after the restart the phone's page reloads when the contract changed.
- [ ] **The installed bundle** (A): the app carries `ui-web` (the window's files for the phone): with it missing the server refuses to start and says so. `ui-web` has no `*.map` file (49 MB in 1 022 files, measured 2026-10-15; it was 103 MB with them): the phone's window still opens and works. Say the size the installed app gained.
- [ ] **The menu-bar mark** (A, macOS and Windows; ADR 0096 item 1, built 2026-10-15): while serving, an icon of the book appears in the menu bar (macOS: black on a light bar, white on a dark one, as the system tints it) or the notification area (Windows). Its menu reads *Serving N folders…* (grey), *Stop*, *Open Settings*, in the window's language (change it in Settings: the words follow). A phone connecting changes the tooltip's count. *Stop* turns the server off: the icon goes, and the window's status bar mark goes with it. *Open Settings* brings a window forward on *This app is a server*. Stopping from Settings, or the network changing, also removes the icon; quitting the app removes it. With VoiceOver (macOS) or Narrator (Windows) the icon is announced with its tooltip and each menu line is read. On Linux there is no icon, by design.
- [ ] **The screen reader** (A): VoiceOver reads the pairing dialog (the QR has a name; the address and the code are text), the countdown as it changes, the *Was it you?* question when it appears, and the phones' *Revoke* buttons by name.
- [ ] **An unusual network** (A): a computer with Tailscale running: Settings shows the `tailscale serve` hint; with the certificate and key of `tailscale cert` filled in (*Use my own certificate*), the phone connects with no warning, over the name given.
- [ ] **The address in the pairing dialog** (2026-10-15): on a Mac with ZeroTier or a VPN, the dialog names the Wi-Fi or cable address and its interface (for example `192.168.3.122 — en7 (local network)`), not the virtual one; the list offers the others, and picking one makes a new QR and code that the phone can still pair with when it is on that network.
- [ ] **Typing `[[` on a phone keyboard** (2026-10-15): in a note opened on the phone, type `[[` with Gboard (Android), with the Samsung keyboard and with the iOS keyboard, once with word suggestions on and once off: the list of notes appears above the keyboard, inside the screen, and a name picked is written. Then keep typing a word, `[[por`: with Gboard the word stays underlined until the space, and the list must follow every letter (the best match first), also when the brackets and the word are one composition and with the key row's `[[` button; picking one writes it. Press Esc: the list stays closed until you type again. The browser harness covers the Android agent's composition paths (EditContext, the word composing, a stand-in keyboard) in Chromium only; the real keyboards are this check's. Type `/`, `#` and `![[` too.
- [ ] **A phone's role** (2026-10-15): pair a phone as a reader (untick *Can edit*, which comes ticked since 2026-11-13), open a note on it; in *Paired phones* tick *Can edit* for it — without reloading, the phone can type; untick it — the phone cannot, and a note it was editing live reads again; both show in *What happened* and in `verso.log`.
- [ ] **The log** (2026-10-15): after turning the server on, pairing, connecting, revoking and turning it off, `~/Library/Application Support/verso/logs/verso.log` has a line for each (source `local`) and no token, code, QR text or note text.

- [ ] **A third device while the connected ones are at the most** (A, a real Android phone or iPhone; fix/phone-refused-said, 2026-10-16): in *Settings › This app is a server* set *Devices connected at once* to 2, pair three phones (or two phones and a desktop browser paired as a phone) and open Verso on two of them. Open it on the third: it must say, in its language, that the computer already serves 2 connected devices, the most, and what to do — not "the file is in the cloud" — and keep trying every ~15 seconds without a flood. Close Verso on one of the two (a tab counts): the third connects by itself within ~15 seconds. Raise the number to 3 with the third waiting: it connects on its next try, and nobody was disconnected. Lower it under the count: nobody is cut off, a new connection is refused. The computer's log has the refusal once a minute, and the log in Settings says *Phone refused*, naming the phone.

### The phone offline (ADR 0092, feat/phone-offline, 2026-10-15)

Needs a UniVerso over **HTTPS** (a service worker does not run over plain
HTTP, except on `localhost`) and a real phone; the e2e tests stand in for
the network with the browser's offline mode and a WebSocket route.

- [ ] **Installed on an iPhone** (A): in Safari, open the server, sign in,
  Share › Add to Home Screen, open it from the icon. Settings › Offline in a
  folder: the space is said, *Keep on this device* works, and the page says
  whether the system promised to keep the copy (*persisted*). Airplane mode,
  quit the app, open it from the icon: the window opens and lists the
  folder; a note opens and is edited; the status bar says *Sem conexão* and
  *1 mudança esperando*. Airplane mode off: *Voltou a rede: 1 mudança
  enviada*, and the note on the server has the text.
- [ ] **iPhone's eviction** (A): with the copy kept and the phone's storage
  nearly full (or after seven days without opening the page in Safari, not
  installed), open the page offline: either the copy is there or it is gone —
  say which, and whether the page told you (*persistDenied*). Writes that
  had not gone up are what is lost; nothing on the server is.
- [ ] **Android** (A): Chrome, *Install app* (or Add to Home screen); the
  same passes; the *Persistent storage* of Chrome's site settings says the
  copy is not cleared when space runs short.
- [ ] **A conflict on a phone** (A): a note edited on the phone offline and
  on a computer meanwhile; back online: the server's version has the name,
  the phone's is `… (conflito, iPhone · Safari, …).md`, listed in Settings ›
  Offline with its difference; a notification says it.
- [ ] **Sign-out and a lost phone** (A): *Sair* says how many writes have
  not gone up; after it, Safari's Settings › Advanced › Website Data shows
  nothing for the server beyond the page's code. The console's *End sessions
  and tokens* on a phone that is offline: at its next connection the copy is
  deleted and the page says so — but for the writes not sent, which it says
  are kept (revised 2026-11-15).
- [ ] **Kept changes on a real phone** (A): the phone offline with an edit
  in a kept folder; on a computer, *End my other sessions*; the phone back on
  the network: it goes to *Entrar* and says *1 mudança … ficou guardada
  neste navegador*. Sign in with the same account: *1 mudança guardada
  quando a sessão terminou está sendo enviada*, and the note on the server
  has the edit. Again, but sign in as another account: the dialog *Mudanças
  de outra conta* offers only *Descartar* and *Agora não* (no download of the
  other account's content); its buttons are reachable at
  390×844 and sideways, and the screen reader names them.
- [ ] **A reader's phone** (A): a reader keeps a folder with a secret
  block; offline, the note has no block, and *View as a reader* on the
  owner's side shows the same text.
- [ ] **The screen reader** (A): VoiceOver/TalkBack read the offline state
  when it changes (*Sem rede: você edita as notas guardadas…*) and the
  section's controls by name, in both languages.
- [ ] **The Mac, WebKit** (A): Safari on the Mac, the same first pass; the
  WebKit of the e2e image is not Safari.

### An embedded page as a real frame (fix/web-embed-clip, 2026-10-15)

Needs the installed app: the check, the frame's policy and the navigation
guard live in the host, which the browser harness does not have. Do each
on macOS and on Windows. Headers read with `curl -sI` on 2026-10-15:
`https://example.com/` and `https://en.wikipedia.org/` send no
`X-Frame-Options` and no `frame-ancestors` (frameable); `https://rolai.app/`
and `https://huggingface.co/` send `X-Frame-Options: DENY` (not frameable,
so they take the native view, as rolai.app did before). Use a long note
with an approved embed of each, tall enough to scroll.

- [ ] **A frameable site** (example.com, or a Wikipedia article): it shows
  in the note as a frame; its size is the box's, with no gap and no bar of
  its own beyond the page's. Scrolling the note moves it like any block of
  the note.
- [ ] **A refusing site** (rolai.app): it shows, in the native view, as
  before this change. Say whether it is cut right at the pane's edges.
- [ ] **Half above, half below, at the status bar**: scroll the note until
  a frameable embed is half above the pane, half below it, and just over
  the status bar: the page is cut at the pane's edges and the status bar,
  the tab bar and the bell stay uncovered; no flicker, no lag (it is a
  frame, nothing follows it).
- [ ] **Scrolling the note never scrolls the page**: with the pointer over
  the embed, scroll with the wheel and the trackpad: the note and the page
  scroll as in a browser (the page first while it can, then the note); the
  page is never moved when the pointer is over the note's text.
- [ ] **The page's own scroll**: scroll inside the page, then scroll the
  note: the page keeps its position.
- [ ] **A split pane, Settings open**: split the window and put the embed
  near the divider: nothing crosses it; open Settings or the palette: the
  page does not show through (a frame is under the overlay as the rest of
  the note is).
- [ ] **A link and a video inside the page**: click a link to another site
  inside the framed page, and play a video that the page itself embeds. Both
  are expected to stay blank for now (the navigation guard does not know
  frames; ADR 0056 `[OPEN]`). Say what happens, and whether the window or
  the page stayed usable.
- [ ] **Redirect**: embed `http://example.com/` (it redirects to https)
  and a `www.` form of a site that redirects to its bare name: the page
  loads, or takes the native view; it is never blank.
- [ ] **An address on the network** (a Calibre-Web, a dashboard on
  `192.168.x.x`): it shows, in a frame or in the native view; say which.
- [ ] **Offline**: with no network, a new embed takes the native view's
  path (the check answers no) and says nothing wrong; coming back online,
  restart the app and the page frames.
- [ ] **A page as a tab** (a note with only a `url`): unchanged, a native
  view filling the pane.
- [ ] **The log** (`~/Library/Application Support/verso/logs/verso.log`):
  no `ERROR` while doing the above, and no "not allowed" for `embed_frameable`.

### An embedded page clipped as a frame (feat/web-embed-native-clip, 2026-10-15)

Needs the installed app: the page is a native child web view clipped by
a native container (`app/src-tauri/src/web_clip`; ADR 0056 and ADR 0029,
revised 2026-10-15), which neither the browser harness nor any test
reaches. Do every item on **macOS**, on **Windows** and on **Linux**
(X11 and Wayland; Linux had never shown a child web view, so start
there by opening one). Use an approved embedded page from a site that
refuses frames (olddragon.com.br, rolai.app, the Calibre-Web), tall
enough to scroll inside, in a note long enough to scroll. Keep the log
open (*Report a problem*, or `verso.log`): no line *cannot be clipped
like a frame* should appear — one means that view fell back to the old
cut, which says the page's top.

- [ ] **Half above the pane**: scroll the note until the embed's top is
  about half above the pane's top. The page's *middle* shows (not its
  top again), cut at the pane's top edge; the tab bar and the toolbar
  uncovered. Scroll on and back: the page moves with the note, line for
  line, no jump, no flicker, and its first line comes back into view
  when the box does.
- [ ] **Under the note's header** (2026-12-10): scroll a note with an
  embedded page that refuses framing (olddragon.com.br) until the page
  reaches the header at the top: the title and **Leitura · Editar ·
  Fonte** stay uncovered and answer a click, with the page cut under them.
- [ ] **Half below the pane**: the embed's bottom below the pane: the
  page's top shows, cut at the pane's bottom; the **status bar** (and
  the bell in it) is not covered.
- [ ] **At the status bar**: scroll so that the embed's bottom edge sits
  just under the status bar's top: not a pixel of the page over the
  status bar.
- [ ] **Laid out for the whole box**: a page that sizes itself to its
  window's height (a video player, a full-height app): at the half-way
  case it is laid out for the whole box and shows its lower half — not
  squeezed into the visible part.
- [ ] **The page's own scroll and clicks**: with the embed half above the
  pane, scroll inside the page with the wheel or the trackpad over its
  visible part, click a link and a button there, type in a field: all
  work. Then scroll the note (over the note, outside the page): the page
  does not scroll inside, it only moves.
- [ ] **A split pane**: split the window; the note in the right pane,
  the embed cut by the divider: the page never over the other pane, the
  divider or the side panels; open and close the left and right panels
  with the page in view.
- [ ] **Settings over it**: at the half-way case, open Settings (and the
  palette): the page disappears; closed, it comes back at the same
  place, still cut at the pane.
- [ ] **Resizing the window**: drag a corner while the embed is half
  above the pane: the page follows, cut where the pane ends, and never
  drawn outside the window during the drag.
- [ ] **Two screens of different scales** (a Retina screen and a 1×
  monitor; on Windows 100 % and 150 %): move the window from one to the
  other with the embed half-way: the page keeps its place and size, sharp
  on each, with no strip of it outside the pane.
- [ ] **Two embeds in one note**: both half visible at once (one cut at
  the top, one at the bottom): each shows its own part, neither over the
  other's slot nor the chrome; close the tab: both go, nothing left over
  the window.
- [ ] **A web note** (a note with a `url`, *Show page*): its page fills
  its area as before, follows splits and resizes, hides under Settings.

### An embedded page cut by its pane (fix/web-embed-clip, 2026-10-15)

*(The checks of the cut that came before the native clipping. Where the
native clipping is built, its checks above replace these; an item here
that says the page is laid out for the visible height no longer holds.)*

Needs the installed app: the page is a native child web view, which the
browser harness does not have. Do each on macOS and on Windows. Use a note
with an approved embedded page tall enough to need scrolling (a long
article, with numbered lines or headings so the part shown is obvious),
in a note long enough to scroll.

- [ ] **Half above the pane**: scroll the note until the embed's top edge
  is about half-way above the pane's top. See the page's *middle* (its
  lines 3, 4… and not 1, 2, 3), the page cut at the pane's top edge, the
  tab bar and the toolbar uncovered. Scroll on: the page moves up with
  the note, no jump, no flicker; scroll back: the page goes back down to
  its beginning.
- [ ] **Half below the pane**: scroll the other way until the embed's
  bottom is below the pane. The page's beginning shows, cut at the pane's
  bottom; the **status bar** is not covered, nor the bell in it.
- [ ] **Taller than the pane**: an embed taller than the pane, its top
  and bottom both out of view: the page shows its middle, with neither
  chrome covered.
- [ ] **The page's own scrolling**: with the embed fully in view, scroll
  inside the page with the wheel; then scroll the note a little: the page
  keeps its own position plus the note's, and still scrolls inside.
- [ ] **In a split pane**: split the window in two; the note in the right
  pane, the embed near the dividing line, and the left pane's edge: the
  page never goes over the other pane, the divider or the side panels
  (open and close the left and right panels with the page in view).
- [ ] **With Settings (or the palette) open**: scroll to the half-way
  case, open Settings: the page disappears, and it comes back at the
  same part when it closes.
- [ ] **Opening already scrolled**: scroll the note first so that the
  embed's top is half out of view, then open the tab (or switch to it):
  the page appears already showing its lower part.
- [ ] **A full-height page** (one that sizes itself to the window's
  height, such as a video player): at the half-way case it shows laid out
  for the visible height; say whether that looks acceptable (an iframe
  would lay it out for the full box).
- [ ] **Windows**: all of the above, plus the window dragged to another
  monitor and resized while the page is half-way: the page follows
  without drifting.

### Notifications in the window (ADR 0084, feat/notify-ui, 2026-10-14)

- [ ] **The server stopped and started again**: a folder of this computer
  that syncs with a UniVerso, then stop the server. Within seconds a
  toast at the bottom right, *Sincronização sem conexão*, which stays;
  the bell in the status bar says *1 notificação não lida*. Start the
  server: the toast becomes *A sincronização voltou* and leaves after
  6 s; the bell's list has one line, the newer. The same with a folder of
  the server open in the window: *Conexão com o servidor perdida*, then
  *Servidor de volta* — once each, however many tries the host makes.
- [ ] **A share revoked, on a window on the server's folder**: open, in
  the desktop app, a folder another account shares with you; that
  account revokes it. The status line and a toast say *Quem compartilhou
  esta pasta, em …, revogou o seu acesso*, never *A conexão com o
  servidor caiu; tentando de novo…*.
- [ ] **A share given from another account**: signed in to a UniVerso in
  *Ajustes › Servidores* (or in the browser), another account shares a
  folder with you: a toast *Uma pasta foi compartilhada com você* — who,
  which, the role — with *Ver as pastas*, which opens *Ajustes ›
  Servidores* (in the browser, the folder switcher). Once per share.
- [ ] **An update found**: an installed version older than the newest
  release: a toast *Nova versão disponível* a few seconds after the
  start, with *Baixar e atualizar* and *Ver nos Ajustes*; quit and start
  again: no second toast for the same version (the bell's list still has
  it). Left open for a day, a release published meanwhile is said.
- [ ] **The quota on a synced folder**: a synced folder of this computer
  past 90 % of its quota on the server, after a save: *Pasta quase
  cheia*, once; delete files under 90 %, reopen the folder (or wait a
  day), pass it again: said again.
- [ ] **The system's notifications, asked and refused, on each OS**
  (macOS, Windows, Linux, and a browser over HTTPS): *Ajustes ›
  Notificações › Também nas notificações do sistema* off at first. On
  the desktop Tauri's plugin 2.4 asks nothing and answers "allowed"; the
  system's own settings decide in silence, and the row says where they
  are (macOS: *Ajustes do Sistema › Notificações › Verso*; Windows:
  *Configurações › Sistema › Notificações*) — block Verso there and see
  that nothing shows. In a browser: its prompt; allowed, *Ligado.*;
  refused (or blocked later in the site's settings, then the page
  reloaded), the row back to off with why. In a browser over plain HTTP
  the row says it needs HTTPS and cannot be turned on; on an iPhone's
  Safari outside the home screen, that it needs the installed app.
- [ ] **UniVerso over plain HTTP from another device** (ADR 0073 item 6
  amended 2026-10-16; a ZimaOS or CasaOS box, a phone, an iPad): paste the
  shipped compose file with no variable filled, open
  `http://<the box's address>:7340` on the phone, make the admin from the
  log's setup link, sign in. The sign-in page carries *Conexão sem HTTPS…*
  with *Como ligar o HTTPS*; the window shows the closable notice once;
  *Settings › Offline* and *Notifications* say they need HTTPS with the
  same link; copying a link from the menu works; the desktop app connects
  to the same `http://` address and syncs. Put Tailscale or Caddy in front,
  set only `VERSO_PUBLIC_URL`: offline and notifications turn on, the notice
  is gone.
- [ ] **A notification while the window is in the background**: the
  system's notifications on, the window behind another app (or
  minimised, or another browser tab), then stop the server: a system
  notification *Sincronização sem conexão*. With the window in front:
  the toast only. A click on the system's notification: in a browser the
  window comes to the front and the centre opens on it. On the desktop
  the plugin 2.4 tells the page of no click — a click only brings the app
  forward on macOS and Windows, and the centre does not open by itself
  (the bell has the count); opening it on the click comes with the plugin
  2.6 and Tauri 2.12, in a later 0.8.x (decided 2026-10-14).
- [ ] **VoiceOver and the keyboard**: a toast is read once as it comes
  (an error at once), the focus staying where it was; Tab reaches the
  toast's buttons, Escape closes it and the focus goes back; the bell is
  read with its count; the centre is a dialog, Escape closes it.

### The signed checksums list (ADR 0055, revised 2026-10-14; feat/release-checksums)

- [ ] **0.8.3 is the bridge** (once 0.8.3-beta.1 is published): its
  release page has 30 files, `verso-0.8.3-beta.1-SHA256SUMS` and its
  `.sig` among them, and says they can be ignored; an installed
  0.8.2-beta.1 updates to it from *Ajustes › Atualizações* as before (it
  reads the file's own `.sig`), with no ERROR in `verso.log`.
- [ ] **From 0.8.3 the app updates through the list** (once the version
  after the bridge is published, with `PER_FILE_SIGNATURES` set to
  `false` in `scripts/release-page.mjs`): its page has 16 files; the
  installed 0.8.3-beta.1 updates to it, with no ERROR in `verso.log`. On
  a server, `sh universo.sh update` says *Signature and checksum good:
  universo-…deb is in verso-…-SHA256SUMS*. Before that release, the copy
  at `https://versomd.com/universo.sh` (versomd-site, `public/universo.sh`)
  is copied again from `packaging/server/universo.sh`, or the site's
  script finds no signature in it.

### The hover preview (ADR 0085, feat/hover-preview, 2026-10-14)

- [ ] **A link's note where the pointer rests, in the app** (A): note 02,
  *Prévia ao Passar o Mouse*, in Leitura: the pointer on "as fórmulas do
  Guia de Sintaxe" for half a second shows the card, its heading marked
  at the top; the pointer into the card scrolls it; away, it goes; in the
  dark theme the card reads as the note does. A note with a picture of the
  folder in it (note 18): the picture shows in the card (the `verso:`
  protocol, which the harness stands in for). `verso.log`: no ERROR.
- [ ] **⌘ in Edit mode on the Mac, Ctrl on Windows** (A): note 02 in
  Editar, the pointer resting on a link: nothing; ⌘ pressed (Ctrl in
  WebView2 on Windows): the card; ⌘-click still follows the link and no
  card is left behind.
- [ ] **A cloud file that reading does not bring down** (A, macOS, ADR 0043,
  amended 2026-12-10): `VERSO_CLOUD_FILE=<an evicted file> cargo test -p
  verso-fs -- --ignored icloud_brings` brings it down by name.
- [ ] **A note only in iCloud** (A, ADR 0043, revised 2026-11-11): a link
  to a note made dataless by macOS (*Remove Download* in Finder): hovering
  brings it down and the card shows it (`ls -lO` no longer shows
  `dataless`); with the Mac offline, the card says *A nota só está no
  iCloud e não deu para baixá-la…*.
- [ ] **Moving files only in iCloud** (A, ADR 0043, decided 2026-11-11): in
  an iCloud folder, *Remove Download* on two `.canvas` files and a note;
  select the three and drag them onto another folder: the status says
  *Baixando 3 arquivos do iCloud…* and all three move; one alone renamed
  and one sent to the bin come down first too. Offline: nothing moves and
  the status names the file A note in iCloud that links to a moved note comes
  down too and appears in the link plan, not in its skipped list.
- [ ] **A note opened with Verso closed** (A, ADR 0114 + 0065, fixed
  2026-11-12): with a folder open, quit Verso (⌘Q); in Finder, double-click a
  `.md` outside that folder (or `open -a "Verso Beta" nota.md`): the folder
  of the last session comes back in its window and the note opens in a
  window of its own; the log shows *a file handed at launch* then
  *reopening 1 window(s)*.
- [ ] **Download from the sync card, on real evicted files** (A, ADR 0043,
  2026-10-27): on the Mac, a folder in iCloud Drive that syncs with a server,
  some files sent back to the cloud (*Remove Download* in Finder) that sync
  never sent. *Settings › Sync* lists them under "files not on this computer
  yet" with **Download N files (X MB)** and the total is about what Finder
  shows. Click it: "Downloading 1 of N…" advances, **Stop** ends the run after
  the file in hand, VoiceOver reads the progress; the files that came down
  are no longer `dataless` in `ls -lO` and cross on the next pass, and the card
  says how many came down. With the Wi-Fi off, the files stay in the card with
  "iCloud or OneDrive did not give the content" and none is a zero-byte file.
  A file already synced and sent back to the cloud is not in the card: the quiet
  line "N arquivos estão só na nuvem; o servidor tem a cópia." says so, and the
  server still has it. `.Name.ext.icloud` stays listed with its reason.
- [ ] **The PDF reader in the real app** (A), what the harness cannot
  reach: a pinch on the trackpad zooms where the pointer is, smoothly; a PDF
  over 100 MB shows its first page at once and scrolls to its end (the file
  comes by pieces over `verso://`, ADR 0125 item 6); a web link in a PDF
  opens in the browser. On an iPhone and an Android phone: a passage
  selected by a long press brings the colours under it, clear of the
  system's own menu.
- [ ] **A PDF and a picture linked** (A): `[[file.pdf]]` and
  `[[picture.png]]` rested on show the PDF (pdf.js in the app's web view)
  and the picture in the card; the console stays clean as the card opens
  and closes.
- [ ] **The board by touch, on an iPad** (A): a board's card, a finger
  held still on its name: the card of its note; lifted, the board selects
  nothing new and opens nothing. (The graph's long press runs by machine;
  the board's does not.)
- [ ] **VoiceOver** (B): bind *Ver a prévia do link sob o cursor* in
  *Ajustes › Atalhos*, a link in Leitura focused with Tab, the key: the
  card is read as the dialog *Prévia de …* and its text can be read; Esc
  closes it and the focus is back on the link. A hover's card is not
  announced and takes no focus.

### Linking unlinked mentions (ADR 0089, feat/link-mentions, 2026-10-14)

- [ ] **Link and Link all in the app** (A): in the demo vault, open "Lia
  Torres", right panel › *Links* › *Menções sem link*: the row of note 02,
  *Linkar* — note 02's callout now reads `[[Lia Torres]]`, the row goes,
  note 02 is among the backlinks. In a folder of your own, a note named
  after a common word (say "Mesa") mentioned in several notes, one of them
  in a table and one in a code block: the code block's is not listed; *Linkar
  todas* shows each note's diff, *Linkar todas* in the plan writes them, and
  the table's link is `[[Mesa\|mesa]]` with the table still whole. Change
  one of the notes in another editor while the plan is open: it is named as
  not written. With a mentioning note open in a tab, *Linkar*, then ⌘Z in
  that tab: the link is undone and saved. `verso.log`: no ERROR, and no
  "not allowed" for `unlinked_mentions`.
- [ ] **On a UniVerso** (A): an owner and a reader in one folder; a note
  with a mention inside `> [!secret]` and one outside. The owner sees both
  rows with *Linkar*; the reader sees only the one outside, and no button.
  The owner links a mention in a note another member has open: the link
  appears in that member's editor beside what they type, and no conflict
  copy appears.
- [ ] **With VoiceOver** (A): each row's button is read as *Linkar “texto”
  em Nota*; *Linkar todas* names how many; in the plan, Tab reaches each
  note's diff and it is read as a list of changes.

### Link suggestions while typing (ADR 0089 item 5, feat/typing-links, 2026-10-15)

- [ ] **In the app, on a folder of your own** (A): Settings › Editor shows
  "Sugerir links enquanto escrevo" off, with "Pastas ignoradas" and
  "Nomes ignorados" under it. Typing a note's name in a note shows nothing.
  Turn it on, with no restart: type the whole name of a note, then an
  alias, then the name in another case: "Ligar a [[Nome]]" at the cursor
  each time, the text untouched; Tab writes `[[Nome]]` or `[[Nome|texto]]`
  with the cursor after it and ⌘Z takes the link back to the typed words;
  Enter does the same; Esc and typing on dismiss it, and the same name
  typed again in the paragraph shows nothing, in the next paragraph shows
  it. Nothing inside `` `code` ``, a fenced block, `[[…`, a `$…$` formula,
  or the note's own name. A name in "Nomes ignorados" and a note in an
  ignored folder are not offered. `verso.log`: no ERROR.
- [ ] **On a UniVerso** (A): in a live note with another person in it,
  accept a suggestion: the link appears in the other person's editor and no
  conflict copy comes. A reader of the folder, typing is impossible and no
  chip shows.
- [ ] **On a phone** (A): the chip appears above the cursor, big enough for
  a finger, with no "Tab"; a tap writes the link and the keyboard stays up.
- [ ] **With VoiceOver** (A): when the chip appears it is read once,
  politely, "Sugestão de link: Nome, Tab para aceitar" (on a phone "toque
  para aceitar"); after Tab, "Link criado para Nome."; it never takes the
  focus from the text.

### The infobox (ADR 0086, feat/infobox, 2026-10-14)

- [ ] **A typed note as a card beside its text** (A): open
  `Lugares/Porto Cinzento` in the demo vault. The card is at the right of
  the text, the harbour's picture at its head, in Reading and in Edit;
  VoiceOver (⌃⌥U, Landmarks) lists a complementary region "Porto
  Cinzento" and reads the picture as "O Porto Cinzento visto do farol".
  Tab goes "Abrir o schema" → each property in order →
  "Outras propriedades" → "Adicionar propriedade". Opening it writes
  nothing (`git status` in the vault, or the file's date).
- [ ] **An edit in the card reaches the file, in both modes** (A): in
  Edit mode, add a habitant with "Adicionar link…" (the list offers the
  folder's notes), change "Perigo"; the file has `- "[[…]]"` and the new
  number, nothing else changed; ⌘Z takes it back. The same in Reading.
  Also a sticker or a cover set in Edit mode now reaches the file (the
  fix of this branch).
- [ ] **A narrow pane** (A): split the pane (⌘\) until the card goes
  above the text, folded to the picture and three properties; "Mostrar
  todas as propriedades" opens the rest and says it is expanded.
- [ ] **A web picture** (A): set `mapa:` to an `https://` picture of an
  origin not approved: the card shows the address as text, why, and
  "Aprovar <origin>"; nothing is fetched (`verso.log`, no request).
  Approve: the picture shows, and the origin is in *Ajustes*' approved
  origins. With "load remote content" off, an approved origin shows
  "Carregar" instead. In the web window (UniVerso) an `https:` picture
  of an approved origin shows; the page's CSP is unchanged.
- [ ] **Obsidian** (A): open the same vault in Obsidian: `Porto
  Cinzento`'s properties show as Obsidian shows them, the habitants as
  links, the schema's note as a code block.

### Secret blocks (ADR 0087, feat/secret-blocks, 2026-10-14)

- [ ] **A reader never sees a secret block** (A): a UniVerso, two
  browsers, the owner and an account given *leitor*. A note with a
  `> [!secret]` block, a link, a tag and a heading inside it. The reader:
  Leitura, the hover preview of a link to it, an embed of it in another
  note, an embed of the heading inside the block (*not found*, never
  *secret*), the search for a word of the block, the backlinks of the note
  the block links to, the tags pane, the graph, a base listing
  `file.tags`: nothing of the block anywhere. The owner sees all of it,
  the block with a lock and *Oculto para leitores*.
- [ ] **A live note** (A): both in the note. The owner types inside the
  block: nothing reaches the reader; outside it: the reader's note follows
  a moment after the owner stops (the room's save), and the reader sees
  the owner's name among those present but no cursor. The owner pastes a
  new secret block into a note the reader has open without one: the
  reader's tab reads the note again, without it. The server's log has no
  ERROR.
- [ ] **A reader's device** (A): the desktop app of the reader's account
  syncing the folder: the file on its disk has no block (`grep` for a
  word of it); the owner changes only the inside of the block: the
  reader's device shows no new change; the owner changes a line outside
  it: the device brings it.
- [ ] **A read-only token** (A): `verso mcp` or a program with a token that
  only reads the folder: `read_note` and `search` give the note without
  the block.
- [ ] **An editor made a reader while in the note** (A): the owner turns an
  editor into a reader in the folder's members while the editor's window
  is in a note with a secret block: its tab reads the note again, without
  the block.
- [ ] **An upgraded server** (A): a server of an earlier version with a
  note that already holds a secret block, updated: after the first sync
  question of a device (the folder walked again), a reader's device holds
  the note without the block.
- [ ] **View as a reader** (A): in the installed app, a folder of this
  computer: the block says *Visível para quem tiver o arquivo*; *Ver como
  leitor* and *Ver a nota inteira*, by the pointer and by Tab and Enter,
  VoiceOver saying the strip.

### Version history (ADR 0091, feat/version-history, 2026-10-14)

- [ ] **A note's history and a restore, in the app** (A): in the installed
  app, a folder of this computer: open a note, type two paragraphs, wait,
  then *⌘⇧P › Histórico de versões* (also the tab's menu, the file tree's
  menu, and the clock in the status bar). The list says *como estava
  quando o histórico começou* for the note as it was, and *<computer's
  name> (este computador)* for the edits, at the time this Mac's clock
  shows. Choose the first: the diff shows the two paragraphs as `- `
  lines. *Restaurar esta versão* asks, restores, says *Versão de …
  restaurada.*, and the editor shows the old text; the history now has a
  *restauração* on top. VoiceOver reads the table's header row, each
  version's button, and the change as *N linhas adicionadas, M
  removidas*. The history file is under the configuration directory
  (`~/Library/Application Support/verso/history/<key>.sqlite`), never in
  the folder: `ls -a` the folder before and after. `verso.log` has no
  ERROR.
- [ ] **A file changed by another program while the diff is open** (A):
  open a note's history, choose a version, then change the note in
  another editor and save; *Restaurar esta versão*: the window says the
  file changed and nothing was written, the diff is made again, and the
  other editor's text is on disk.
- [ ] **A restore in a note edited together** (A): two browsers on a
  UniVerso, two accounts in the same note, both typing for a while. The
  history names both accounts on one version (ten minutes of the room in
  one). One restores an older version: the other sees the text change at
  once, with no conflict banner; the restore is on top of the history,
  named by who restored. The server's audit log (console › Registro) has
  *restaurou uma versão*.
- [ ] **A reader has no history** (A): the reader of a UniVerso folder has
  no *Histórico de versões* in the palette, the menus or the status bar.
- [ ] **A synced folder on the desktop** (A): a folder of this computer
  synced with a UniVerso; open a note's history: the versions are the
  server's (other devices and accounts named) plus, marked *só neste
  computador*, an edit made while the server was off. Stop the server and
  open it again: the window says it shows this computer's versions only.
  Restore a server's version: the window says it was restored on the
  server and sync brings it.
- [ ] **The console** (A): `/admin` › a folder: *Histórico de versões*
  with its versions and size *fora da cota*; set *Dias no histórico* to 1
  and apply: the older versions go (the server's log says how many);
  *Usar o padrão* goes back to `VERSO_HISTORY_DAYS`. Overview shows the
  histories' total.
- [ ] **A large folder's growth** (B): on the maintainer's real vault
  synced to a UniVerso for a week, `du -h $VERSO_DATA_DIR/history.sqlite`
  against the folder's text size, and the console's figure.

### Dice and random tables (ADR 0088, feat/dice, 2026-10-14)

- [ ] **Each dice hit is heard as the die hits** (A, the Mac app, ADR 0101): sound on, the Mac idle for a few minutes (headphones on, Bluetooth too), roll 4d6 from the Table's box with Enter: each hit sounds as its die touches the felt or another die, and nothing sounds after the dice rest. The log's `dice sound:` line says `late=` and `clockRate=` if it did not.
- [ ] **A die in a note rolls and writes nothing** (A): in the installed
  app, note 22 of the demo vault in Leitura, then in Editar: each `dice:`
  code is a die; a click and Enter roll it, the card shows the total and
  each die, VoiceOver says *1d20+5: …* once per roll. The table's roll
  gives a row whose link opens Capitão Ruy. Close the note and look at the
  file on disk: the same bytes (`shasum` before and after), and no `write`
  line for it in `verso.log`.
- [ ] **In a room the server rolls** (A): two browsers on a UniVerso, two
  accounts in the same note with `` `dice: 1d20+3` ``. One rolls: the
  other sees the same total with *X rolou* beside the die, and VoiceOver
  says the name; a third window that opens the note then shows that roll.
  A reader rolls too. The server's log has no ERROR. Stop the server and
  roll: the card says it rolled in this window only.
- [ ] **A synced folder's note on the desktop** (A): a folder of this
  computer that syncs, its note open in two windows of the app and in a
  browser: a roll in one window shows in the other window and in the
  browser.
- [ ] **⌘⇧P › Rolar dados…** (A): rolls a typed notation; nothing written.

### The rest of bases (ADR 0094, feat/bases-rest, 2026-10-14)

- [ ] **The map draws in the real web views** (A): in the installed app on
  macOS (WKWebView), Windows (WebView2) and Linux (WebKitGTK), note 14 of
  the demo vault, *Projetos.base › Mapa*: the world outline in the
  window's colours, three pins (São Paulo, Lisbon, Recife); a click on a
  pin opens its project; resting on it shows the note; the list below
  names the three. No line `maplibre` or `Failed` in `verso.log`, and the
  app made no request outside it (Little Snitch or the firewall's log, if
  at hand). A machine without WebGL says *Esta tela não consegue desenhar
  mapas* and keeps the list. Dark theme: the outline follows it.
- [ ] **Tiles only by your choice** (A): *Ajustes › Fundo dos mapas ›
  OpenFreeMap*: the map now shows OpenFreeMap's streets; back to *Contorno
  do mundo*: the outline again, and no request to `tiles.openfreemap.org`.
  A base with `mapTiles: https://tile.openstreetmap.org/{z}/{x}/{y}.png`
  asks *Esta base pede o fundo do mapa a …* before anything is fetched;
  *Aprovar* loads it. *Carregar conteúdo remoto* off: the outline only,
  said above the map.
- [ ] **On a UniVerso** (A): the same approval in a browser on the server:
  *Recarregar* after approving, and the tiles load; the response headers
  of `/` and of `/maplibre-worker.mjs` (the browser's network panel) name
  the approved origin in `connect-src`, and no other; another account in
  the same browser approves nothing and its page names none.
- [ ] **A base made by Obsidian's Maps plugin opens as a map** (A): in
  Obsidian with the Maps plugin, make a map view (it writes `coordinates`,
  `markerIcon`, `markerColor`, `center`, `defaultZoom`); the same folder
  in Verso shows the markers, icons and colours; set the centre from
  Verso's right-click menu and Obsidian opens there. The keys were taken
  from the plugin's public source (`obsidianmd/obsidian-maps` at
  `a5bf456`, `src/map-view.ts`), not yet seen on a base the plugin wrote.
- [ ] **A regular expression in the real core** (A): note 14, the
  *Mês* column of *Todos os Projetos* shows `09/2026`; a formula
  `/(?<=a)b/.matches(file.name)` says *A expressão regular usa
  lookbehind…* in its cells and above the view.
- [ ] **An embedded base edited in place** (A): note 14 in Leitura, the
  embedded *Todos os Projetos*: add a sort from its toolbar; *Projetos.base*
  on disk gains the sort and nothing else changes (`git diff`). With
  *Projetos.base* open in another tab and edited unsaved, the embed's
  change waits for that tab or says it was not written. A reader on a
  server sees no toolbar.

### Periodic notes (ADR 0093, feat/periodic-notes, 2026-10-14)

- [ ] **The week and the month in the app** (A): in the installed app, on
  the demo vault, ⌘⇧P › Nota desta semana and Nota deste mês make
  `Diário/2026-W42.md` (from `Templates/Semanal.md`) and `Diário/2026-10.md`
  on disk; `verso.log` has their `create` lines and no ERROR; ⌘⇧D still
  makes today's. The right panel's Calendário: VoiceOver reads a week's
  number as *Semana 42 de 2026*, ← from a Sunday reaches it, → comes back.
- [ ] **Settings are the folder's** (A): Ajustes › Notas periódicas says
  *Desta máquina*; change the week's start: `.verso/settings.json` on disk
  gains `periodic` with the daily folder, the language and `weekStart`; the
  row says *Da pasta*. Open the same folder on a second computer (or a
  synced copy): the same notes are found. A format with `HH` is refused,
  naming it, and the file is unchanged (`shasum`).
- [ ] **Obsidian's settings, offered and never written** (A): in a copy of
  a vault where Obsidian's Daily notes have a folder and a format set (and,
  if at hand, one with the Periodic Notes plugin), Ajustes › Notas
  periódicas offers *Usar os ajustes do Obsidian* with those values;
  accepting writes them into `.verso/settings.json`. `shasum` of
  `.obsidian/daily-notes.json` and `.obsidian/plugins/periodic-notes/data.json`
  before and after: the same. With `.obsidian/` evicted to iCloud (a
  placeholder), the offer says the settings are only in the cloud and
  nothing is downloaded.
- [ ] **Two devices make the same week offline** (A): a folder synced with
  a UniVerso on two computers; both offline, each makes this week's note
  (template without `{{time}}`) and writes a line under it; back online,
  both have one note with the template once and both lines, the server's
  first — no conflict copy, *merged* in the sync's activity. With a
  template holding `{{time}}` made at different minutes: a conflict copy,
  as before.
- [ ] **A reader** (A): a reader's window on a UniVerso: no "Nota desta
  semana" in the palette while the week has no note; the Calendário's week
  says it does not exist yet; an existing week's note opens.
- [ ] **Windows** (A, `scripts/check-windows.sh` was not run — no platform
  code changed): on the Windows VM, the week note's path with a `/` in the
  format (`gggg/[Semana] ww`) is made as folders, and a vault's
  `.obsidian\daily-notes.json` is offered.

### The window's feedback (fix/ui-feedback, 2026-10-14)

- [ ] **A server out of reach is said where you acted** (A): a folder of
  this computer open, signed in to a UniVerso, then stop the server. In
  *Ajustes › Sincronizar*, above the button: *Não foi possível alcançar o
  servidor localhost:7351 — ele está fora do ar ou sem rede.* and *Tentar
  de novo*; press *Sincronizar esta pasta*: it turns busy for a moment and
  the message stays. Start the server, *Tentar de novo*: the folder syncs.
  The same in *Ajustes › Servidores* (in place of the server's folders,
  and under *Abrir aqui*) and in the folder switcher. A folder that syncs,
  its server stopped: the status bar says *Servidor fora de alcance:
  localhost:7351* within seconds, and its section says why with
  *Sincronizar agora*. `verso.log`: one `WARN host unreachable: the
  server at http://localhost:7351: … Connection refused …` a minute, no
  ERROR a click. Not verified by a test: the system's own failures for a
  name that does not exist and a TLS certificate refused — try
  `https://naoexiste.invalid` in *Servidores › Conectar*.
- [ ] **A window on a server's folder, its server stopped** (A): open a
  folder of the UniVerso in the window, stop the server: the status bar
  says *A conexão com o servidor caiu; tentando de novo…*, then, within
  5 s, *Servidor fora de alcance: localhost:7351* and *Tentar de novo*.
  `verso.log`: the tries at 5, 10, 20, 40 s… (one WARN line a minute,
  not one a try). Start the server, *Tentar de novo*: within a second,
  *Conectado ao servidor de novo.*, the folder as it is on the server.
- [ ] **The palette over the settings** (B): *Ajustes* open, a click on
  a section, then ⌘⇧P: the palette is on top with the cursor in it;
  Escape closes the palette alone, the focus back in *Ajustes*; Escape
  again closes *Ajustes*. The same with ⌘P and with *Ajuda › Relatar
  problema* over *Ajustes*. VoiceOver, the palette open: nothing of
  *Ajustes* is read behind it.
- [ ] **The palette over the share dialog** (B): on a UniVerso folder you
  own, a folder's menu › *Compartilhar…*, type an e-mail, then ⌘⇧P: the
  palette is on top with the cursor in it; Escape closes the palette
  alone, the e-mail still typed and the cursor back in its field; Escape
  again closes the dialog. VoiceOver: the dialog is not read behind the
  palette.
- [ ] **DevTools' console says a failure** (C): the console open (⌥⌘I),
  the server stopped, *Sincronizar esta pasta*: one warning, `Verso:
  unreachable: localhost:7351`, and no token or password in any line.
- [ ] **The report's time is the computer's** (D): *Relatar problema*:
  the line *Hora deste computador: 2026-10-14 10:25:24 (UTC−03:00)* is the
  Mac's clock and zone; the log's lines under it are in UTC (`Z`), three
  hours ahead in São Paulo.

### Security hardening (ADR 0083, 2026-10-13)

- [ ] **A shared note and a shared board edited from the desktop app while
  another window edits them** (947814c, 6c4327e, d140c24): in the
  installed app on a UniVerso folder, the same note open in the browser;
  type quickly in both at once, then paste a long paragraph in the app
  while the browser types: every letter arrives in both, in the order
  typed, nothing lost or doubled, the tab still *ao vivo* and never told
  an edit did not go, no conflict banner, the file on the server's disk
  the same text; then a
  board, dragging and drawing in both at once: both see both, nothing
  jumps back. The app's log (`verso.log`) and the server's journal hold
  no refused update. Not verified by a test: that the app hands a
  window's calls on in order (6c4327e).
- [ ] **"Confirme que é você" before a token and before approving a
  device** (ADR 0083 item 6; 068e63b, 8a9c842): signed in more than ten
  minutes ago, in the server's *Ajustes*, *Tokens de acesso*, *Criar
  token*: the dialog *Confirme que é você* opens, the password field has
  the focus; a wrong password says *Senha errada.*; the right one makes
  the token without asking again. Again past ten minutes, with *Usar uma
  passkey* instead (Touch ID on the Mac, the phone's passkey): the token
  is made. The same on the device page's *Aprovar este aparelho*. Escape
  closes the dialog and nothing is made; the dialog reads its title and
  line in VoiceOver.
- [ ] **Connecting the app copies the code, and the page asks for it**
  (decided 2026-10-14, ADR 0083 As built): in the installed app,
  *Ajustes › Servidores*, the server's address, *Conectar*: the line says
  *Código copiado — cole na página que abriu:* with the code, and the
  browser opens the server's `/device` with the field *Código do
  aplicativo* empty; ⌘V (Ctrl+V on Windows and Linux) pastes the code,
  *Continuar* shows who asked, *Aprovar este aparelho* signs the app in.
  On Windows (WebView2) and Linux (WebKitGTK) as on the Mac; where the
  system refuses the copy, the line says *Digite este código na página
  que abriu:* instead and the code is typed. A link `/device?code=…`
  opened by hand shows the same empty field and sends nothing.
- [ ] **The device page with a typed code** (ADR 0083 item 17, 9248705):
  `/device` opened by hand asks *Cole o código que o aplicativo copiou,
  ou digite o que ele mostra na tela dele.*; the code the
  app shows typed in lower case and without the dash is taken, and the
  page shows *Código que você informou* beside who asked before *Aprovar*
  or *Não fui eu: recusar*; a mistyped code says *Um código tem oito
  letras…* or answers as unknown, and a few wrong ones in a row make the
  page wait before the next; the app then signs in once approved.
- [ ] **Sharing a server folder from the desktop app asks "Confirme que
  é você"** (ADR 0083 item 6): in the installed app signed in to a
  UniVerso, on a folder the account owns, *Compartilhar…* on a folder of
  the tree, an e-mail of another account and *Compartilhar*: the dialog
  *Confirme que é você* opens over the share dialog, with the password
  alone (no *Usar uma passkey*: the app's window cannot answer for the
  server's passkeys) and the focus in its field; a wrong password says
  *Senha errada.*; the right one adds the person without asking again,
  and changing their role within ten minutes asks nothing. Cancel leaves
  them out and the share dialog says *Dar ou mudar um papel pede que você
  confirme que é você; nada mudou.* VoiceOver reads the dialog's title
  and line; the focus goes back to the share dialog when it closes.
- [ ] **Mermaid diagrams after 12.2.0** (ADR 0083 item 13, 5225d6c): the
  demo vault's "17 - Diagramas Mermaid" in the installed app and in the
  browser: every diagram draws, in light and dark; a diagram with a
  syntax error shows the parser's own message under "Syntax error in
  text"; circle nodes fit their label, a mindmap's labels are centred and
  readable, a class diagram's cardinalities sit by their relation ends.
- [ ] **universo.sh's printed Caddy steps on a host that already serves
  another site** (5da3013): on a Linux host whose Caddy already serves a
  site, install with `universo.sh` and follow the printed steps: the
  other site still answers, UniVerso's site is in
  `/etc/caddy/Caddyfile.d/universo.caddyfile`, the Caddyfile has one
  `import Caddyfile.d/*.caddyfile` (none added on Fedora or EPEL, whose
  package already has it), `caddy validate` passes and both sites answer
  over HTTPS.

### Everything edited together (ADR 0082 item 12, feat/coedit-everything, 2026-10-12)

- [ ] **A board in two places at once** (b70e33a, c535f0f): on a UniVerso,
  one board open in the browser and in the installed app on the server's
  folder; drag a card in one while drawing a shape and writing a text in
  the other: both see both within a moment, the other's pointer moves
  with its name, the file on the server's disk holds both, no conflict
  banner, no copy; delete a shape in one while dragging it in the other:
  it stays deleted, and ⌘Z where it was deleted brings it back in both.
- [ ] **A synced folder's board between two computers**: the folder synced
  on two Macs (or a Mac and the Windows VM), the same board open on both
  while online: the same as above, and each computer's local file follows
  the room's saves; pull the network on one, draw, the tab says *local —
  sem conexão* and the local file has the drawing; back online, *O board
  está ao vivo de novo* and the other computer gets what was drawn, no
  copy.
- [ ] **A `.txt` and a base in two places**: a text file typed in from the
  browser and the app at once, letters merged; a base's *Ordenar* and
  *Filtros* changed in one, the other's base view redraws with them, and
  the `.base` on disk has them.
- [ ] **A note in a board's card and in a tab of the same window**: the
  note edited in its card while its tab is open beside it, and from a
  browser at the same time: all three show the same text, nothing is
  pushed out of the room, the file follows.
- [ ] **Opening writes nothing**: a board opened in two places, looked at,
  panned and zoomed, closed: the file's modification time is unchanged.

### The decisions of 2026-10-12 (feat/decisions-2026-10-12)

- [ ] **A name differing only in case is refused** (spec Q8, ADR 0070
  item 3): in the installed app, beside a note `Nota`, a new note `nota`
  is not made and the status bar says a Mac or Windows would keep only
  one of the two; renaming `Nota` to `nota` works; a folder synced to a
  UniVerso on Linux with a note `nota.md` made there beside `Nota.md`
  (by hand on the server's disk) is listed in the sync's "Não
  sincronizados" as a name taken.
- [ ] **A reader's bookmarks stay on this computer** (ADR 0070 items
  1–2): signed in as a reader of a UniVerso folder that has
  `.verso/settings.json`, a star on a note shows at once, stays after
  reopening the folder, and *Ajustes › Organização › Favoritos* says
  *Desta máquina*; the server's `settings.json` is unchanged and no error
  is said; the same folder synced to the desktop as a reader behaves the
  same.

### Sync and UniVerso (feat/universo, 2026-10-11)

- [ ] **Two people share folders on one UniVerso** (ADR 0081, 2026-10-11):
  two accounts, two browsers (and the desktop app). Sérgio right-clicks a
  folder of his vault, *Compartilhar…*, Ana's e-mail, *edita*; Ana's
  folder button lists it under *Compartilhados comigo* as "Pasta
  (Sérgio)", it opens in a window of its own, a note made there appears in
  Sérgio's folder, a link to a note of his outside reads *Não está no que
  foi compartilhado com você.*; Ana shares one back with Sérgio, *lê*. In
  the desktop app Ana syncs the share with an empty folder of her computer
  (Ajustes › Servidores › *Sincronizar*), never inside her vault. Sérgio
  renames the shared folder in his window: Ana's window and sync go on.
  Notes that embed pictures from the vault's attachments folder: the
  dialog offers *Incluir “…”, só leitura*, and Ana then sees the pictures
  and cannot change them. Sérgio removes Ana: her window closes the
  folder at once, her synced copy stays and its sync turns off, saying
  the share was revoked and when (`873921a`). Both at a phone's width too. The console's folder page lists the
  share with its people; the audit log has each step with its path.

- [ ] **A shared board on two devices, cut to the share** (V.49, ADR 0081
  item 11): Sérgio shares *Sub* with Ana, *edita*; a board in *Sub* has a
  card of a note in *Sub* and one of a note outside it. On Ana's computer
  (the installed app, the share synced to a folder of hers) open the
  synced `.canvas` in a text editor: the first card names the note by its
  path inside the share, the other is a locked text card, and nothing names
  a folder of Sérgio's beside *Sub*. Ana moves the first card in her app:
  Sérgio's board has it moved and the outside card untouched, and Ana's
  status bar does not fetch the board back. Sérgio moves only the outside
  card: Ana's synced copy does not change. Then both open the board at once
  (Ana in her app, Sérgio in his window): each sees the other's moves live,
  Ana's presence shows, and the outside card stays locked for her. In the
  server's log, no `ERROR`.

- [ ] **A table made while a share's window is live on a board** (ADR 0081
  item 11, 2026-11-15): Ana has a share of *Sub* (edits) and has a board of
  it open and live next to Sérgio's window. Sérgio makes *Sub* a table:
  his table dialog says "1 pessoa estava num board desta pasta por um
  compartilhamento…"; Ana's status bar says "A mesa foi criada nesta pasta:
  você agora está no board como jogador." and her board opens again as a
  player's (its secret pins and hidden files cut by the table).

- [ ] **A revoked share's sync turns off with a notice** (ADR 0081 item 8,
  `873921a`): in the installed app, Ana syncs a share of Sérgio's; Sérgio
  removes her in *Compartilhar…*. Within seconds Ana's app shows a notice
  "Quem compartilhou … revogou o seu acesso em …", the status bar reads
  "Desligada: quem compartilhou revogou o acesso em …" (amber), and
  *Ajustes › Sincronizar* opens on "Compartilhamento revogado" above the
  form; her files are as they were; the app's log has a `WARN sync
  turned off: … its owner revoked the share` line and no `ERROR`. Quit and
  reopen the folder: the notice is still there and sync does not start.
  Turn sync on again with another folder: the notice is gone.
- [ ] **The device approval page says who asked** (threat model gap 12,
  `8871f4e`): *Ajustes › Servidores*, connect to the UniVerso; the page in
  the browser shows *Quem pediu* — this computer's name, the address the
  server sees for it, the time — then *Foi você quem pediu, neste
  aparelho?*, *Aprovar este aparelho: <nome>* and *Não fui eu: recusar*.
  Refuse: the app stops asking and is not signed in; connect again and
  approve: signed in. With VoiceOver, the facts and the question
  are read before the buttons. At a phone's width too.
- [ ] **A cursor wears its writer's name** (threat model gap 11,
  `8259d01`): two accounts in one note, in two browsers: each sees the
  other's cursor under the other's account name and colour, as before.

- [ ] **"Guardar os dois" in the editor's conflict** (`9262892`): with a
  synced folder, keep a note open in Editar with unsaved text while another
  device changes it; the view "O arquivo mudou em disco…" offers a third
  button, "Guardar os dois" — the disk's version keeps the name, your text
  goes to `<nota> (conflito, <este computador>, <data>).md`, the tab shows
  the copy.
- [ ] **A note deleted outside while its tab is dirty** (`06291a6`): delete
  the file in the Finder while typing in it; the tab says "Esta nota foi
  apagada ou movida fora do Verso. O seu texto continua aqui." with "Salvar
  de novo" and "Fechar sem salvar"; no ERROR in the app's log.
- [ ] **Links a rename could not update** (`a453a36`): rename a note while
  another program edits a note that links to it; the notice names the note
  skipped, and "Tentar de novo" applies the change over the new text.
- [ ] **One name in two accent forms** (spec Q7, `bc9b3ae`): on a Linux or
  Windows device create `Café.md` beside a `Café.md` the server already has
  in the other Unicode form; the second is listed under "nome de outro, só
  mudando…" and never sent; the first keeps syncing.
- [ ] **Window on a small screen** (`d38be85`): on a 1280×800 display the
  first window opens inside the screen, status bar visible.
- [ ] **This device's name** (ADR 0079 item 8, 2026-10-11): in the
  installed app, Ajustes › Servidores › "Nome deste aparelho" — empty, the
  system's name as its placeholder; set "Estúdio", "Salvar nome": signed in
  to a server, it says "os servidores já mostram o nome novo", and the
  server's Ajustes › Conta lists the session as "Verso · Estúdio"; a
  conflict made afterwards is `<nota> (conflito, Estúdio, <data>).md`;
  emptied and saved, the system's name is back on both.
- [ ] **An admin ends another account's sessions** (ADR 0077 item 3,
  2026-10-11): in the console, the page of an account with a device
  signed in and syncing and a token — "Encerrar sessões e tokens", confirm;
  the page says how many went; the device's sync says it was signed out at
  once (not at its next scan), that account's browser lands on the sign-in
  page, its token stops answering, and the log lists "encerrou as sessões e
  os tokens da conta" about that account.

### The trash (ADR 0080, feat/universo, 2026-10-11)

- [ ] **The trash of a folder of this computer** (`03c21bf`, `08f4032`):
  in the installed app, delete a note, then *Ajustes › Lixeira* (or the
  palette's "Abrir a lixeira", or the tree's right-click on empty space):
  the note is listed with today's date; "Restaurar" puts the file back on
  disk (the Finder shows it) and the log has a `trash` "restored" line.
- [ ] **What an older trash held** (`db609b1`): open a folder whose `.trash`
  Obsidian or an older Verso filled; its items are listed "antes de …
  (data desconhecida)", nothing is deleted at once; *Manter arquivos
  apagados por* "1 dia" a day later removes them, each an "expired" line of
  the log; the sweep also runs a day after the folder was opened, while it
  stays open.
- [ ] **A deletion sync carried out here** (`03c21bf`): with two computers
  syncing one folder, delete a note on one; on the other, the trash lists it
  "pela sincronização com <servidor>".
- [ ] **The test server's trash** (`a9a9bb5`): after the upgrade the 306 MB
  already in a folder's `.trash` are listed with an unknown date and
  nothing goes before 30 days from the first walk; the console's folder page
  shows *Lixeira* (count, size, "fora da cota") and *Dias na lixeira*; the
  Overview's totals add the trashes; an editor restores but sees no
  "Apagar agora"; the owner shortens the days from the window and cannot
  pass the admin's.
- [ ] **A version a device's write replaced** (`a9a9bb5`, F18): on a synced
  computer, let another program save an old buffer over a note sync just
  updated; on the server, *Lixeira* lists "substituído por <aparelho>", and
  "Restaurar" puts it beside the note as `<nota> (restaurado <data>).md`.
- [ ] **The desktop window on a server's folder** (`03c21bf`): *Ajustes ›
  Lixeira* shows the server's trash, with the role's limits.

### Version 0.5 (feat/windows-fs, feat/signed-updates)

- [ ] **Verso for Linux** (ADR 0071, 2026-10-09), on the machines of
  `verso-linux-vm`: the `.deb` on Ubuntu and Debian (GNOME), the `.rpm` on
  Fedora (KDE), the AppImage on any of them — each opens a folder, edits a
  note, opens a board; "Mostrar no gerenciador de arquivos" selects the
  file; on the AppImage, Ajustes › Terminal e agentes › Instalar puts
  `verso` in `~/.local/bin`. On the maintainer's desktop with NVIDIA on
  Wayland: the window draws (no blank pane).
- [ ] **A board opened and touched at once** (2026-10-09): open Tour do
  Verso, click on it, pan with Space and zoom right away; after a few
  seconds the file is unchanged (`git status` in the demo folder, or the
  file's date), on the Mac and on Linux.
- [ ] **The first signed update** (ADR 0055, 2026-10-09): from the
  version before the first signed release, "Baixar e atualizar" installs
  it on macOS and on Windows; the release page lists a `.sig` beside each
  file.
- [ ] **No title bar** (ADR 0072, 2026-10-08): on the Mac, full screen
  (the buttons hide, the ribbon goes back up), a second window, dragging by
  the window's top row, the tab bar and the side bar's head; on Windows, snapping to a screen
  edge and Win+arrows, resizing from each border, a double click on the
  tab bar's empty space; on Linux (GNOME, KDE), the same: dragging,
  resizing from each border, Super+arrows, a double click.
- [ ] **One agent server for all of Verso** (ADR 0054, 2026-10-08): in
  Settings › Terminal e agentes choose "Um servidor para todo o Verso",
  mark two folders visible, "Adicionar ao Claude Desktop", quit Verso,
  restart Claude Desktop; in a chat ask which folders it sees and to search
  one — it names the two, reads them, and `agents.log` in Verso's
  configuration folder lists each call. On the Mac, with a folder in
  Documents or iCloud: does macOS ask, and naming which app?
- [ ] **Claude Desktop starts Verso's server on Windows** (2026-10-08): it
  did on the Mac; on Windows the log said "no stdio servers connected".
  Settings › Developer in Claude Desktop shows the server's state.
- [ ] **The in-app update on Windows** (ADR 0055, 2026-10-08): from one
  Windows beta to the next, "Atualizar" downloads the installer, runs it,
  and the new version opens with the notes and settings as they were.
  Never run yet: the first Windows release is the first chance.
- [ ] **A note in OneDrive's Files On-Demand** (ADR 0043, 2026-10-08): on a
  Windows machine with OneDrive, put a folder of notes in OneDrive, right
  click it, "Free up space"; open it in Verso — the notes are listed, the
  first index downloads nothing (the cloud icons stay), and opening one
  note downloads that one alone and shows its text — no "the cloud did
  not give the file's content" in the log. Only `attrib +O` was tested.
- [ ] **A folder inside a third-party sync client** (ADR 0029, feature 2's
  atomic write; a manual check since 2026-10-12, gating nothing): put a
  folder of notes inside iCloud Drive, Dropbox, OneDrive or Syncthing, open
  it in Verso and save a note a few times; on another machine, or on the
  client's own web page, the note arrives as the same file edited — not
  deleted and created again, no conflicted copy, its version history kept
  where the client keeps one.

### 0.4.0-beta.1

- [ ] **Several entries in the tree** (`0ed3f51`): ⌘-click two notes and
  ⇧-click a third — the rows between are selected; Esc clears. Drag them
  onto a folder: they move; a note that linked to them by path shows one
  plan. Right click the selection: Mover para…, Copiar caminhos
  relativos, Mover para a lixeira (asked once).
- [ ] **A column's width** (`bdc7014`): in note 01's table, drag a header
  cell's right edge in Editar; switch to Leitura and back, reopen the
  note — the width stays; the `.md` does not change.
- [ ] **A folder page's right click** (`0e89a4c`): on a folder page's
  empty space, the tree's menu with icons.
- [ ] **The code copy button in English** (`0e89a4c`): Settings ›
  Language › English, then hover a code block's copy button: "Copy code".
- [ ] **`type:` in the search** (`0ed3f51`, the permission): search
  `type:personagem` — the two characters are listed (it answered "not
  allowed" in the app before).

### Next version

- [ ] **Only the folder's owner deletes, outside a table** (ADR 0113 B, amended 2026-10-31): on the real UniVerso and the installed desktop app, the walkthrough's "Only the folder's owner deletes" steps 1–7 — especially step 6, a synced editor's Finder deletion and Finder move out of a shared folder coming back (the host test runs a real server, not Finder nor the watcher), and a paired phone of "This app is a server" on a folder served in part: it is offered no delete (provisional, see the ADR).
- [ ] **An embed of a block** (spec Q3, Q21): note 02, "Incorporar só um bloco" — the embed shows the third finding alone; a link `[[Projetos/Pesquisa e Descobertas#^atomica]]` opens the note at that item. In Leitura no `^atomica` shows, in the embed or in the note; in Editar it shows quiet.
- [ ] **Templates in a new note** (ADR 0068): ⌘N — "Começar com" under the title; choose "Nota de Reunião": the note is the template with today's date; ⌘Z takes it back; a new note with Em branco stays as it was.
- [ ] **The new identifier keeps the window's settings**: after updating from 0.4.0-beta.1, the theme, the keys and a table's column width are as they were; the log says "window data carried over to com.versomd.app.beta" once.
- [ ] **A PDF's cover in a folder's view**: open `assets` of the demo vault, Thumbnails — the PDF shows its first page; switch to List and back to the table — the items stay.
- [ ] **⌘Z from the menu with the focus off the text**: in a note in
  Editar, type two words a second apart, click Editar's button, press
  ⌘Z twice — each word goes in turn; ⌘⇧Z brings the last back.
- [ ] **⌘Z takes back a move in the tree** (A): drag a note into another
  folder and press ⌘Z at once (the Mac's Edit menu; Ctrl+Z on Windows and
  Linux, with the focus still in the tree): the note goes back, the status
  bar says *Movimento desfeito*; ⌘⇧Z (Ctrl+Shift+Z / Ctrl+Y) moves it
  again. Then click into a note's text and ⌘Z: only the text is undone.
- [ ] **An SVG in Editar**: note 18 of the demo vault, Editar — the
  diagram shows, and stays when selected with the text around it. Left
  of a note's title with no sticker, a faint sparkle, not a star.
- [ ] **The version in the files' addresses** (cache after an update):
  after updating, the window shows the new version's interface at once,
  with no stale screen; the PDF reader and a board still open.

### The server (ADR 0073, 0074, 0075)

On the maintainer's machines, with the server reached over HTTPS
(`tailscale serve` or a proxy); `scripts/check-server-image.sh` and the
end-to-end tests cover the rest.

- [ ] **Passkeys** on a real device: added from *Conta* on the Mac
  (Touch ID) and on the iPhone; *Entrar com passkey* after the e-mail, in
  Safari and Chrome.
- [ ] **The phone and the iPad** in the browser, through `tailscale serve`:
  sign in, open a folder, edit a note, see the other device's edits arrive.
- [ ] **The desktop app on a server's folder** (the installed app):
  *Ajustes* › *Servidores*, *Conectar*, *Permitir* in the browser, open a
  folder, edit, a picture of the folder shows; quit and open the app again:
  the server's folder comes back.
- [ ] **CasaOS or ZimaOS**: the compose file installed from its app store
  screen, the admin's variables filled, the folders on the NAS.
- [ ] **A `.deb` on a small machine without Docker**: installed, the
  environment file edited, `systemctl enable --now universo`.
- [ ] **The account in Settings and the administration console**, in the
  browser on the Mac and on the iPhone: the person's button beside the gear
  opens *Ajustes* › *Conta*, which leads an admin to `/admin`; the console's
  sections, a folder's quota, the menu on the phone; on the phone, *Ajustes*
  and *Conta* at the foot of the side drawer; the sign-in card in both
  themes.
- [ ] **A folder near its quota**: a note added past 90 % shows the warning
  in the window; a file past the quota is refused with the sentence, and
  deleting a file is allowed.
- [ ] **Sync between two computers** (ADR 0079), with the installed app
  on the Mac and on another computer (the Windows VM), both signed in to
  the same UniVerso: a folder synced from the Mac to a new folder there,
  then the same server folder synced into an empty folder on the other
  computer; an edit on one arrives on the other within seconds; a note
  edited on both while one is offline comes back as the server's version
  and a copy *(conflito, …)*, its difference in *Ajustes* › *Sincronizar*;
  a large video crosses whole; Obsidian, on the Mac's folder, sees the
  changes; the log says what crossed and has no `ERROR`.
- [ ] **A folder's settings on two computers** (ADR 0070 items 1–2),
  beside the check above: on the Mac, a note starred and *Ignorar pastas
  de build* turned off in the synced folder; on the other computer, after
  the sync, the star and the switch are there, each marked *Da pasta*, and
  `.verso/settings.json` holds them; changed on both while one is offline,
  the server's version keeps the name and `.verso/settings (conflito, …).json`
  sits beside it; a folder never starred or changed has no `.verso/`; a
  folder whose bookmarks the installed app kept before this version opens
  with them, moved into `.verso/settings.json` once.
- [ ] **A note live on two computers** (ADR 0082), beside the check
  above: the same note open in Editar on the Mac's synced folder, on the
  other computer's and in a browser; each sees the others' text as they
  type, with their names beside the title (*ao vivo, com …*); the files on
  both computers follow the room within seconds and no copy *(conflito,
  …)* appears. Wi-Fi off on the Mac while typing: *local — sem conexão*,
  the text stays and is in the Mac's file; back on, the note is *ao vivo*
  again and the text typed offline is in the others' windows, once. With
  two windows of the Mac on two synced folders that both hold a note of
  the same name, typing in one never shows in the other (a window hears
  its own room's events only). VoiceOver says who joins and leaves, and
  the note going local and live. The log has no `ERROR`.
- [ ] **A write to a note live only elsewhere** (ADR 0082, the writes
  that are not keystrokes): the note open in Editar in the browser only;
  on the Mac's synced folder, with the note in no tab, quote a PDF's
  passage into it (its companion note), set a base's cell of it, and give
  it a sticker in the tree. Each arrives in the browser's text as an edit
  while it types there, the file follows within seconds, and no copy
  *(conflito, …)* appears on either computer. Closed in the browser, the
  same writes go to the file as before.
- [ ] **A ribbon button hidden and brought back** in the installed app:
  right click › *Ocultar este botão*, the status bar says where; *Ajustes* ›
  *Aparência* › its switch brings it back; the gear has no *Ocultar*.
- [ ] **The ribbon's top under the traffic lights** in the installed Mac app
  (2026-11-24; the file-list button moved to the window's top row on
  2026-12-06): the column's top holds only the first verb (no empty hit
  area, the title row still drags the window); the ribbon has no *Arquivos*
  button, the top row's one hides and shows the tree.

### The window on every screen (ADR 0076)

On the maintainer's phone and iPad, the server's window in the browser
(feat/web). Playwright moves no finger in WebKit and opens no system
keyboard, and a page cannot tell that a screen reader is on: these are
seen only here. Before the server is announced (ADR 0073 item 6).

- [ ] **VoiceOver on the iPhone** (ADR 0076 item 9; ADR 0035 item 2):
  swipe through the bottom bar — five buttons, each named (Arquivos,
  Buscar, Nova nota, Voltar, Comandos); open the drawer and reach a row,
  then its "…" ("Mais ações: …"); a double-tap-and-hold on a row opens its
  menu; in Editar, a double tap on a link and the card after the text
  ("Link: …") with Abrir and Editar link; the keyboard's bar named
  "Ferramentas de escrita"; on a reader's folder, the lock beside the name read out as
  "Você só lê esta pasta".
- [ ] **VoiceOver on the iPad**, portrait and landscape: the same; over
  760 px the ribbon and the split panes stay; the graph's controls beside
  it in landscape, behind "Ajustes do grafo" in a pane under 520 px.
- [ ] **TalkBack on Android** (Chrome): the same steps; TalkBack's
  double-tap-and-hold opens a row's menu (Android's own `contextmenu`).
- [ ] **A long press on iOS**: a row held and lifted opens its menu; held
  and moved, it drags into a folder; a swipe scrolls the tree and moves
  nothing. A kanban card held: its menu, with "Mover para a coluna…"; a
  swipe on the board goes a column at a time.
- [ ] **The on-screen keyboard** on the iPhone and Android: in Editar, the
  `/` menu, the link suggestions after `[[`, the sticker picker and a
  tab's menu open above the keyboard; the cursor stays above it, also on
  the note's last line; the keyboard's bar sits on the keyboard, and its
  buttons leave the keyboard up (but "Esconder o teclado").
- [ ] **The notch and the corners**: an iPhone with a notch, in portrait
  and landscape — nothing under the notch or the rounded corners; the
  bottom bar above the home indicator.
- [ ] **The pinch**: over text the whole page zooms (and back); over the
  graph, a board and a PDF, only they zoom.
- [ ] **Line numbers**: on the phone, a note in Fonte has none; turned on in
  Ajustes › Editor, they show.

### Maps on the board (feat/board-maps, 2026-10-15)

Needs the installed app, a server, a phone and a second account: the tiles'
cutting runs in the host, the reader's board is the server's, and what a
finger and a real map feel like is not in the browser harness (ADR 0090).
Make the map first: a PNG of about 16,000 pixels a side (a continent, or any
large picture saved as PNG; a JPEG of the same size for the last check), put
in a folder; a board with it, and two notes.

- [ ] **A real big map, on the desktop app**: drop the PNG on a board, select
  it, "Usar como mapa". The card says "Preparando o mapa…" with a percentage
  that grows, then the picture appears; zoom to 100 % and pan: sharp tiles
  come in as you go, without a pause, and the window's memory stays small
  (Activity Monitor: a few hundred MB, not a gigabyte). Close the app, open
  it again: the map is drawn at once, nothing is cut again. Say how long the
  cutting took and how big `~/Library/Application Support/verso/index/*.tiles`
  grew.
- [ ] **A big map on the server**, the 1 GB host: the same map in a folder of
  the server, opened in a browser; "Preparando o mapa…", then tiles. The
  server's memory (`docker stats` or `free`) stays under the limit while it
  cuts; `VERSO_DATA_DIR` holds the `.tiles` file and the folder holds no
  tile. Another person opening the same board while it cuts sees the same
  card.
- [ ] **A JPEG of that size** is drawn whole, with the note "Imagem grande
  demais…" asking for a PNG; on a phone the page may reload — say what
  happened.
- [ ] **Pins**: drag a note from the tree onto the map (a pin, not a card);
  "Fixar uma nota aqui…"; zoom in and out: the pin keeps its size and stays on
  its point; a click opens the note; the pointer rested on it shows the
  note (hover preview); a drag moves it; "Deixar de usar como mapa" (outline,
  Mapas) frees the picture.
- [ ] **On a phone** (iPhone and Android): pinch the map — the pins do not
  grow; a tap on a pin opens its note; a finger held still on a pin shows
  the note and the lift opens nothing; the tiles come in while panning with
  no stutter; Tab-like reading: VoiceOver or TalkBack reads each pin as
  "Abrir <nota>" in reading order, and the outline lists them as links.
- [ ] **A reader account**: on a server, mark a pin "Oculto dos leitores".
  Sign in as a reader in another browser: the board has no secret pin; the
  search does not find its note by the pin's text, the note's backlinks do not
  list the board, and the folder synced to a desktop app as that reader (a
  read share) holds a board file without the pin (open it in a text
  editor). The writer's "Ver como leitor" shows the same board. A reader
  that has the board open when it is marked sees it change without the pin
  (it is not in the room).
- [ ] **Obsidian opens the map**: the board in Obsidian shows the picture and
  the pins as file cards (the secret one too); edit and save there, then
  open it in Verso: `map`, `pin`, `secret`, `locked` and the groups are still
  under each node's `verso` (the re-observation of O4 on the version of the
  day, ADR 0090 Consequences).

### Read links (ADR 0105, feat/read-links, 2026-10-21)

Needs a real UniVerso on a public address behind a proxy (or Tailscale), a
phone, a second browser that has never signed in to it, and the host's
shell for the fail2ban and mail lines. The paces, the paths and the
secrets are in the Rust tests and the server's end-to-end tests; what a
proxy, a mail server, fail2ban and a thumb do with a link is not.

- [ ] **A link through the proxy**: turn the links on in the console
  (Server). Make a link to a note that has a secret block, open it on the
  phone and in the second browser. The page is the reader's view: no
  secret block, a link to a note outside it as plain text "não
  compartilhado", the dice roll, nothing can be edited. The address bar
  shows only `/r/<43 characters>`; the proxy's log shows no query and no
  note name in the address of the page.
- [ ] **The address kept private**: follow a web link out of the shared
  note (a note with `https://` in it); the other site's log, or the
  browser's developer tools, show no `Referer`. Search the address in a
  search engine you can query (`site:` of the public host): nothing.
- [ ] **The passphrase and the host's tools**: make a link with a
  passphrase; try wrong ones from the phone off the Wi-Fi. `journalctl -u
  universo` (or `docker logs`) shows one `WARN sign-in failed from
  <address> for <the owner's masked e-mail>` line each; with fail2ban
  installed from the package, `fail2ban-client status universo` counts
  that address and bans it at the jail's limit. The 20th wrong one in an
  hour mails the owner (needs `VERSO_SMTP_URL`); the 21st does not.
- [ ] **Revoking, with a real page open**: read a link on the phone, and
  revoke it from the panel on the computer. The phone's page changes to
  "O acesso a esta página acabou" within a second, without a reload.
  Expire one (a date for tomorrow, then move the server's clock, or wait)
  and see an open page end when it comes.
- [ ] **Turning the feature off**: with two links open in two browsers,
  turn the links off in the console; both pages end at once, every
  address answers "Este link não abre", and turning them on again opens
  the same addresses.
- [ ] **A reader's screen reader and keyboard**: on a link's page, move
  with Tab and the arrows through the tree, open a note, follow a link
  inside the shared part, reach the plain "(não compartilhado)" text, and
  hear the page's language (pt-BR and English browsers); the passphrase
  page announces its error.
- [ ] **A table of players**: six phones open one link together, each
  with a dozen pictures. If the pictures fail with 429, the per-link pace
  (20 a second, 100 at once, ADR 0083 item 7) is too tight for a table:
  say so, the number is the maintainer's to change.

### One chat per table (feat/table-per-table, 2026-10-23)

Needs a real UniVerso with a folder that has two tables (two subfolders made
tables), the desktop app on a folder synced with it, and a browser signed in
as a player. The routing, the migration and the confinement are in the Rust
tests, the window's unit tests and the end-to-end run; what a long session on
real devices does is not.

- [ ] **Two tables, two chats**: open the whole folder (two tables
  *Cripta* and *Sala* in subfolders). Open a note in Cripta: the Table
  panel's top says *Table: Cripta*. Write a message and roll `/r 1d20`.
  Open a note in Sala: the top says *Table: Sala* and the message and the
  roll are not there. Write one there; go back to the Cripta note: only
  the Cripta's two lines. On the browser (signed in as a second person at
  the whole folder, in a Sala note), only Sala's line arrives; the other
  person never hears the Cripta's.
- [ ] **Who is at each table**: the people icon counts only the people
  at the table the panel is at. Switch notes between the two tables a few
  times: the other person's list loses you at one and gains you at the
  other, with no ghost left behind.
- [ ] **A note in no table**: open a note outside both tables. The panel
  lists the two tables (or stays at the last one you chose, with
  *Switch table* beside the name); choosing one remembers it for the
  folder after a restart of the app.
- [ ] **Dice from a note**: roll a `dice:` code inside a Sala note and, in
  the Cripta note, one more. Each roll lands in its own table's log.
- [ ] **The synced desktop folder**: on the desktop with the folder synced,
  repeat the first check. Pause the sync: the panel says the table is
  unavailable; resume it: the panel joins the table of the open note.
- [ ] **A player of one table**: invite a player to the Cripta subfolder
  and open it as that player. The Table panel is the Cripta's chat: the
  player writes and rolls there, and the game master, from the whole
  folder, sees the same lines in Cripta. The player never sees Sala's chat.
  A player invited to a subfolder that is not a table has no Table chat.
- [ ] **The old log**: on a server that had a shared log before the
  update, open the folder after it: the old entries are in the folder's
  first (shortest-named) table, and none is lost.

- [ ] **A synced board while the link drops (fix/board-local-overwrite)**: on
  the desktop with a synced folder, open a board; stop the server (or turn
  the network off) until the status says offline; while it is down, have a
  player draw on the same board through the server's web page, and bring
  the link back only for sync to write the file (or wait for the next
  tick), then edit a text on the board in the desktop window: every
  drawing of the player is still there, and your edit too. With the link
  back, the tab says "ao vivo" again within a minute and a probe joined to
  the room hears the desktop's cursor.

## To reproduce

Reported in the backlog, changed since, but with no test that covers
them; if they still happen, a step that makes them happen is enough.

- [ ] App Exposé (⌃↓) lists every Verso window (Backlog, 2026-09-24):
  a window of the system, which the browser harness cannot show.

## Checked

- [x] The notes search finds a note by its exact file name when its first
  heading names it otherwise, first in the list; the × clears the search
  (feat/web-groundwork, the installed beta at 1331959, checked by the
  maintainer on 2026-10-09).

- [x] The picture menu's Download image, Open in new window; Open Folder in
  a second window; a popped-out note returned to the main window
  (0.4.0-beta.1, checked by the maintainer on 2026-10-07).
- [x] The typed note's panel and the MCP's nine tools (0.4.0-beta.1,
  2026-10-07).
- [x] Covered by `app/ui/e2e/backlog-repro.spec.mjs` on 2026-10-07, so
  out of this list: the arrow keys and the caret on bullets and
  checkboxes in Editar (no fault found); a tab dragged to the right edge
  with both bars open (no fault found); a narrow window (the closed right
  bar stood 4px past the edge — fixed); ⌘Z with the focus off the text
  (undid nothing — fixed); and the unfinished sentence on selecting text
  with images (an SVG with no size of its own was an empty line in
  Editar — fixed).
- [ ] Two windows on two folders (one synced, with a person in the browser):
  working in the second, no "joined" notice, toast or system notification
  appears for the first folder's note, and none covers the table's chat in
  the first (macOS, Windows, Linux; the web has one folder per page).
- [ ] Shared table, player in the browser, game master on the desktop app: the player's pasted, dropped and chosen images on the board reach the desktop without a reload, an animated GIF keeps animating on both, and a player who does not edit the board gets the notice (macOS, Windows, Linux).
- [ ] The guided installer on a real Oracle Cloud Always Free machine (E2.1.Micro 1 GB, and an A1 ARM64), following note 34 of the demo vault: the menu, the swap offer, the VCN security-list steps it prints, `sh universo.sh firewall`, HTTPS with an sslip.io name (Let's Encrypt itself; the automated check only uses Caddy's internal CA), the first admin, and the address opened on a phone. Also DuckDNS with a real token and a rate-limited sslip.io (nip.io offered).

- [ ] The container's memory limit (B9) on a real 1 GB server: `docker stats universo` shows a limit of 768 MiB; send a note far bigger than that and see the container restart by itself while the machine and its SSH session stay up.
- [ ] The trash's size cap (B11) on a real server: with `VERSO_TRASH_MAX=50MB`, delete a few large files from a desktop folder synced to it; the oldest leave the server's trash first, the folder's own files stay, and the console's folder page shows the trash under 50 MB.
- [ ] The old-address page (B13) on a real server behind HTTPS: open its IP address from a phone and a computer, with the browser in Portuguese and in English; the right language is first, the link opens the HTTPS address, and the page reads well in dark mode and at 390 px. Say whether a screen reader reads the link.

## Share audio, the window (ADR 0116 section B, task S6)

1. **The real count and rate** (A, the desktop app on a server's table with a second device): while the debug build's test tone is shared, the card's listeners and rate match the server's (`table-share-state`), and the meter moves with the tone (the harness fakes both).
2. **Silence** (A, each system): a source that is muted or DRM-blocked says *Silêncio…* within 3 seconds; then plays and the card says *Som chegando*.
3. **VoiceOver / NVDA** (A): the picker reads its options with their kinds; the meter reads *Nível do som* with its words; *Compartilhando …* / *Compartilhamento encerrado* are announced; Stop sharing has a name in the tab, the row and the status bar.
4. **The macOS permission** (A, the Mac): the *System Audio Recording* prompt at the first capture; refused, the share says why and leaves nothing at the table.

## Share audio on Windows (ADR 0116 section B, as narrowed on 2026-11-01, task S8)

On the installed beta, as the game master of a UniVerso table, with a browser listener, on **Windows 11** and then on **Windows 10**. None of this is reachable from the harness (the `#[ignore]`d `win_real_capture` test checks the loopback, the format and the stop with a tone; `scripts/check-windows.sh` runs the rest):

1. **A page** (A, Win 11): open a page as a page (not inside a note), e.g. a YouTube video, and play it. **Compartilhar áudio…** lists **Páginas abertas no Verso: youtube.com**, with the hint; share it; the listener hears the video within a second or two and the meter says *Som chegando*. Pause the video: *Silêncio* within 3 seconds.
2. **Verso's own sounds not sent** (A, the point of the profile split): while sharing, roll dice and trigger a table chime in the sharer's window, and play the table's music: the listener hears none of them (they hear the table's music through their own player, as always). If they do, the pages' environment is not apart: report it (check Task Manager: a second group of `msedgewebview2.exe` under Verso when a page is open).
3. **Two pages, the list names the playing one** (S10, A): with two pages open and one playing, the list names only that site; both playing, both are named and carried together.
4. **Login across pages** (A): sign in to a site in one page; open another page of the same site: signed in. The first time after this update the pages ask for the sign-in again.
5. **A page inside a note** (A): a site shown inside a note (it allows framing) is not shared; its sound is not in the share. The hint says to open it as a page.
6. **No page** (A): with no page open the picker says *Abra uma página no Verso…*.
7. **Windows 10** (A, a machine or VM): the picker says it needs Windows 11, with Start off.
8. **Stop, window close, quit** (A): each ends the share; the listener sees it end; no `Verso` audio session stays in the volume mixer's list after the page closes.
9. **Linux and macOS 14+** (A, only that the pages still open and play: the capture is not built there): a page opens and plays in its own profile; a login holds across pages.

## Share audio on Linux (ADR 0116 section B, as narrowed on 2026-11-01, task S9)

On the installed app (.deb or .rpm, or the AppImage with `pulseaudio-utils` installed by hand; a desktop session with PipeWire or PulseAudio), as the game master of a UniVerso table, with a browser listener. None of this is reachable from the harness (the `#[ignore]`d `linux_real_capture_of_pages_delivers_audio_and_stops` needs a page of Verso playing).

1. **Which process is the pages'** (A, the point the design rests on and the first thing to check): open a page as a page and play it; in a terminal, `pactl list sink-inputs` shows a stream whose `application.process.id` is a `WebKitWebProcess`; `ls -l /proc/<that pid>/fd | grep pages-profile` (or its `maps`) shows a path under the pages' profile folder. If it does not, the share refuses with the no-pages message and `verso.log` says so: tell the maintainer, the identification needs another marker.
2. **Pages** (A): **Compartilhar áudio…** lists **Páginas abertas no Verso**; share it; the browser listener hears the page within a second or two and the meter says *Som chegando*. Pause the page: *Silêncio*. Stop ends it for the listener.
3. **The list names the pages playing** (S10, A): with two pages open and one playing, the list names only that one; both playing, both are named. Built on Linux with webkit2gtk `is_playing_audio`; a paused page is not named.
4. **Nothing outside Verso** (A): play something in a browser or a music player at the same time: the listener never hears it.
5. **Verso's own sounds not sent** (A): while sharing, roll dice, trigger a chime, play the table's music and an audio player in a note: the listener hears none of it through the share; they come out of the sharer's speakers a few hundredths of a second late, from a stream named *Verso (own sounds while sharing)*; after Stop they come back as before.
6. **A page inside a note** (A): a site shown inside a note is NOT in the share (it plays in the window's own process on Linux); the hint says to open it as a page.
7. **No page / no tools** (A): with no page open the picker says *Abra uma página no Verso…*; on a machine without `pactl`/`parec` it says to install `pulseaudio-utils`.
8. **Stop, window close, quit** (A): each ends the share; no `parec` or `pacat` process is left (`pgrep -a 'parec|pacat'`).
9. **PulseAudio-only and PipeWire** (A, one machine each): both list and share the same way; there is no whole-output-device recording on either.

## Share audio on the Mac (ADR 0116 section B, as narrowed on 2026-11-01, tasks S7 and S7b)

On the installed beta, macOS 14.4 or later, as the game master of a UniVerso table, with a browser listener (a second device). None of this is reachable from the harness or from `cargo test` (the real-capture test, `cargo test -p verso-app --lib mac_real_capture -- --ignored --nocapture`, checks the tap, the format and the stop with something playing, and asks the permission for the terminal):

1. **Pages** (A): open a page in Verso (a child web view) and play something in it; open **Share audio…**: the one source is **Pages open in Verso**, and no application is listed; share it; the browser listener hears the page within a second or two, and the meter says *Som chegando*. Pause the page: the meter says *Silêncio* within 3 seconds. **Parar de compartilhar** ends it for the listener; Activity Monitor / Sound settings show no leftover "Verso" aggregate device. With no page that ever made sound, the picker says to open one (no-pages message). Another app (Spotify, a browser) playing at the same time must NOT reach the listener.
2. **The list names the pages playing** (S10, A): with two pages open and one playing, the list names only that one. Built on the Mac with `WKWebView.requestMediaPlaybackState`; a paused page is not named.
3. **The prompt** (A): on a Mac that never allowed it (reset with `tccutil reset AudioCapture com.versomd.app`), the first share shows the system prompt naming Verso, with the text of `NSAudioCaptureUsageDescription` (both languages). **Don't Allow**: the status bar says macOS did not let Verso record and where to allow it; nothing is left at the table; allowing it in System Settings and sharing again works.
4. **Verso's own sounds not sent** (A, decision A2 of the 2026-11-02 note in ADR 0116): share a page that plays while you roll dice and trigger a table chime in the sharer's window: the listener must not hear the dice or the chime, and the sharer still hears them (a few hundredths of a second late). Stop the share: they are back at once, with no change. The table's music and an audio player in a note (play a vault file in each, also in a folder on a server) must not reach the listener either, and must still sound, with their volume and mute working, in the sharer's window; they must play before and after the share, and after a first play with the audio switched off.
5. **A page or video inside a note** (A): it IS shared on the Mac, and the first-share notice says so (a known leak, not a bug to fix here): the listener hears it, and the notice is the check.
6. **Window close and quit** (A): close the sharer's window, then quit the app, while sharing: the listener sees the share end; no aggregate device stays.
7. **A page that starts later** (A): before any page made sound the picker says to open one; start playing in a page and reopen the picker: the source is there. A share of a page that pauses and resumes keeps going.
8. **An older macOS** (A, a Mac or VM below 14.4, if one exists): the picker says it needs a newer macOS, with Start off.

## Music at the table (ADR 0116 phase 1## Music at the table (ADR 0116 phase 1, 2026-10-31)

On the real engines, which the harness's stubbed `play()` does not reach; a UniVerso table with the master in the desktop app and players in browsers and phones (note 27):

1. **iOS volume** (A, iPhone Safari): the player's **Seu volume** and the master's **Volume da mesa** change the loudness (the GainNode path; `HTMLMediaElement.volume` is read-only on iOS). **Silenciar** silences; the side buttons still set the phone's own volume.
2. **Autoplay** (A, each engine: WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux, Safari iOS, Chrome Android): a window that joins while a track plays either plays at once or shows **Ouvir a mesa** focused; one tap anywhere starts it at the others' point.
3. **Formats** (A, the table of item 13): MP3, M4A (AAC), WAV, FLAC, OGG on each engine; one that refuses says *Esta janela não toca este formato…* and the master's Music tab names the person. On Linux, AAC in `.m4a` needs `gst-plugins-bad` or `gst-libav`: note what a plain Ubuntu desktop does.
4. **Drift** (A): a 60-minute loop of a 3-minute track on two windows stays within a beat of each other (a clap test at the start and at the end); a reconnect of the player (Wi-Fi off and on) lands back in step.
5. **The desktop's own files** (A, macOS / Windows): in a folder of this computer alone, a track plays from `verso://` (the element's volume, not the gain); in a synced folder at the server's table, the master's desktop plays the local copy.
6. **The master's window closes** (A): the music goes on in the players' windows; the last window leaving ends it (a new join shows nothing playing).
7. **The Music tab on a phone** (A, iPhone Safari and Android Chrome, 390 × 844 class): Painel › Música opens the sheet; every button is reachable with a thumb; the filter's keyboard does not cover the now-playing card; back to Mesa, the mini-player is one row and the chat input stays where it was.

## Audio embeds with a player (ADR 0116 amendment, 2026-11-01)

On the real engines, which the harness's stubbed `play()` does not reach (notes 18 and 27, lesson 16 of the training board):

1. **iOS** (A, iPhone and iPad Safari, a UniVerso folder): an embed plays from a tap (no "not allowed" in the console), the player shows *Pausar* and the time moves; the phone's buttons change the loudness and **Silenciar** silences it; the screen locked, the sound stops or goes on as Safari decides — note which. The `/f/` address seeks (drag the bar to the middle: it plays from there).
2. **Codecs on Windows and Linux** (A, WebView2 and WebKitGTK): MP3, M4A (AAC), WAV, FLAC and OGG embeds each play or say *Esta janela não toca este formato…*; on Linux note what a plain Ubuntu desktop does for `.m4a` without `gst-plugins-bad` / `gst-libav`. An OGG on macOS and iOS says it cannot play.
3. **The desktop's own files** (A, macOS / Windows / Linux): an embed in a folder of this computer plays from `verso://`, seeks (the protocol answers ranges), and the volume slider changes the loudness.
4. **Drawn again while playing** (A): in a synced folder, someone else edits the paragraph holding the playing embed: the sound goes on without a gap; close the note's tab: it stops within two seconds.
5. **Ducking by ear** (A, at a table): with the table's music playing, an embed started makes the table's music clearly lower but still heard, and it comes back when the embed pauses.

## The right panel's tabs hidden, reordered, brought back (ADR 0072 amendment, 2026-11-01)

1. **The long press on a real phone** (A, iPhone Safari and Android Chrome): a held finger on a panel tab opens its menu (touch.ts makes it where iOS fires no `contextmenu`); **Ocultar esta aba** hides it; the tab bar's tabs are 44 px and reachable with a thumb; **⋯** brings it back.
2. **VoiceOver / TalkBack** (A): the tab list is read as a list of tabs; the **⋯** menu names the hidden tabs (**Mostrar “…”**); in Settings each row's switch is named *Mostrar a aba …* and the arrows *Mover … para cima/baixo*.
3. **The mouse drag in the real WKWebView** (A, macOS) and WebView2 (A, Windows): a tab drag lifts and reorders; the order survives closing the app.

## The trash's size cap (ADR 0080 amendment, 2026-11-01)

1. **A real server** (A, a UniVerso with `VERSO_TRASH_MAX=50MB`): in a browser delete a folder holding 60 MB: the question warns *Atenção: isto tem … sem poder ser restaurado*; confirm; wait a minute: the folder is still in *Lixeira* (it is younger than a day); the next day's sweep removes it.

## The owner's phone deletes on a folder served in part (ADR 0113 amendment, 2026-11-01)

1. **A real phone** (A, iPhone Safari or Android Chrome, a Mac serving one chosen folder): pair with *Pode editar as notas*, delete a note from the tree's menu: it goes, shows in the Mac's *Lixeira*, and a table's notes (if the folder has one) behave as before. A second phone paired as reader is not offered the menu item.
2. **A synced editor's window** (A, the installed Mac app and a real UniVerso, an account that is an editor of the folder): the tree's menu, the selection bar, the palette and `Delete` offer no delete and say who may; the owner's account on the same folder is offered it.

## The app on an Android phone: safe areas, Back, keyboard, icon (ADR 0118, 2026-11-08)

Seen on the maintainer's POCO X3 Pro (Android 16) with the debug APK; the browser harness has no status bar, no system Back and no launcher.

1. **Safe areas** (A, the app on an Android phone, edge to edge): open Settings: its search and its × sit below the status bar and the camera cut-out; tap the × once: Settings closes. Open the palette, the switcher, a sheet (a note's access, the table's): nothing under the status bar or the gesture bar.
2. **Back** (A): with Settings open, Back closes it; with a menu, a dialog or a sheet open, Back closes that one only; with the drawer open, Back closes it; with nothing open, Back leaves the app.
3. **No keyboard by itself** (A, the app on an Android phone and Chrome on a phone): open Settings, the palette, the switcher, a note from the tree, the demo import's first note: the on-screen keyboard stays down until you tap a field; on a desktop the field of Settings and the switcher still has the focus.
4. **The launcher icon** (A): the app's icon in the launcher and in the recent apps is Verso's mark on its dark paper; with themed icons on (Android 13+, Wallpaper & style › Themed icons, where the launcher has it), it is the mark in the theme's colour.

## The Android app, Phase 1 (ADR 0118, 2026-11-10)

Built on `feat/app-server` (commits e5d74d287 to the round's last); seen over `adb` on the maintainer's POCO X3 Pro (Android 16) with the debug APK, much of it through the WebView's DevTools because the phone was locked. What only a person with the phone in hand, a real certificate or a release can try:

1. **A UniVerso over https** (A, the app on the phone, a UniVerso with a real certificate such as the Zima one): **Settings › Servers**, sign in: the phone's browser opens the server's page; approve; open a folder of that server from the switcher: the notes load (this is the `wss://` the Android build could not open before), an edit made on the phone shows on another device. Over `adb` on 2026-11-12 the device sign-in and a folder synced both ways with the Zima test UniVerso (public certificate) worked; this row stays for the person's own sign-in through the browser.
2. **The serving notification** (A): turn the server on in **Settings › Turn into a server**: the first time Android asks to allow notifications; the notification says *O Verso está servindo 1 pasta*, how many devices are connected and that it drains the battery; tapping it opens Verso; turning the server off removes it. In English with the window in English.
3. **Serving with the screen off, for real** (A, a second device on the same Wi-Fi): pair it, lock the phone, leave it 15 minutes off the charger: the other device still reads and edits; the phone gets warm and the battery drops (say how much). The forced Doze test passed over `adb`.
4. **Another phone or browser pairs to this phone** (A): the QR and the code from **Pair a phone**, scanned by another phone's camera: *Was it you who scanned this QR?* on this phone, *Allow*, the other phone opens the folder (the UI the phone serves comes from inside the APK).
5. **The internet link on the phone** (A, his own phone, not the Thoughtworks laptop): **Turn into a server › By an internet link** starts; the address it gives opens the phone's folder from a computer on another network, and from the phone on mobile data. `cloudflared` is now built for Android from its pinned source (2026-11-12): over `adb` it answered its version and resolved names; the link itself was not started from here (no public tunnel opened by the agent).
6. **A cloud's password in Android's store** (A, a Nextcloud or another WebDAV that the check accepts, or an S3 bucket): **Settings › Sync › WebDAV**, the address, the user and the password: accepted, the folder syncs; quit and reopen the app: it syncs again without asking for the password.
7. **The update offer** (A; while the repository is private, a phone cannot download it — *Sem acesso ao repositório* — until the code is opened, ADR 0118 10.3; once a release carries `Verso-<version>-android-arm64.apk` and its line in the signed checksums list, in a place the app reaches — ADR 0118 item 10.3, the place not chosen yet): **Settings › General › Check for updates** finds it; **Download and update**: the first time Android opens *Install unknown apps* for Verso — allow it and press again —, then Android's own install prompt; after it, the app is the new version with its notes and settings.
8. **The phone's own folder** (A): **Settings › Sync** on the phone says the folder lives inside the app and is deleted with it unless it syncs; uninstalling Verso without a sync deletes it (try with a copy synced first).
9. **TalkBack** (A, TalkBack on): the bottom bar's six items are read by name and in order; Settings' sections, the serve section's switch and checkboxes, the pairing dialog's *Allow*/*Refuse*, the Sync section and the serving notification are reached by swiping and read; Back closes the top sheet with TalkBack on too. (2026-11-12: Chromium's accessibility tree, read over DevTools on the POCO, names every control of the main screen, the storage dialog and Settings › Sync; TalkBack itself is not installed on that phone, so its speech is this row's.)
10. **The release APK and its key** (A): on a computer of his own (not the Thoughtworks laptop), `scripts/android/release-key.sh` makes the key and prints what goes to the password manager and the four `gh secret set` lines. A release built with the four `VERSO_ANDROID_*` variables set is signed with it (`apksigner verify --print-certs` shows his name, not *Android Debug*); without them it is signed with the debug key and the build says so. An APK signed with the release key does not install over one signed with the debug key: sync the folder, uninstall, install. The release APK is about 72 MB (152, then 100, then 72 once the window's files were in it once, 2026-11-12). A beta (`VERSO_ANDROID_BETA=1`, as the workflow builds a test release) installs beside the release as *Verso Beta*, with its own folder and settings; the release is untouched.
11. **Share and Open with** (A, 2026-11-12): in Chrome, **Share › Verso** on a page: a note named by the page's title with its address opens in Verso; in Files (or another file manager), a `.md` → **Share › Verso**, and a `.md` → **Open with › Verso**: a note with the file's name and text, the file itself unchanged; the same file again: a note "… 2" beside the first. A photo is not offered Verso (texts only); a `.md` over 8 MiB is refused in words. With Verso closed (swiped away), the share opens it and the note is made once its folder is shown.
12. **A folder of the shared storage** (A, 2026-11-12): **Open another folder…** in the folder switcher: Verso asks for *All files access*, **Allow access** opens Android's page, turn it on, Back: the phone's folders are listed. Open *Documents*, **New folder…** "Verso teste": it opens empty; make a note; in the Files app the note is in *Documents/Verso teste*; edit it in another editor (or Obsidian, opening that folder): Verso shows the change. Quit and reopen Verso: it opens *Verso teste*; the switcher lists it as *Celular/Documents* and the app's own folder as *dentro do app*. With the access turned off again, **Open another folder…** asks for it again. On an Android 10 phone, the storage permission's prompt instead of the page.
13. **Background sync** (A, a folder synced with a UniVerso or a cloud): **Settings › Sync › Sync in the background** on: a notification *O Verso sincroniza em segundo plano* (1 folder); go to the home screen, edit the folder from another device: the phone has the change a few seconds later without opening Verso (check in the Files app for a shared-storage folder, or open Verso with the network off). **Wi-Fi only** on, Wi-Fi off (mobile data): the notification says *esperando o Wi-Fi* and nothing crosses until Wi-Fi is back; **Only while charging** likewise with the charger. Turned off: the notification goes (unless the phone serves). Leave it on overnight off the charger and say how much battery it took.
14. **The phone's sound at the table** (A, the phone as game master of a table on a UniVerso or synced folder, a second device as player): **Share audio** lists *Som dos apps do celular*; the first time Android asks for the microphone (allow), then its screen-capture prompt (on Android 16, **Avançar**; the whole screen is asked, not one app); a notification *O Verso compartilha o som do celular* appears; play music in Spotify or YouTube Music: the player hears it, with the level meter moving. Decline the prompt once: the window says to allow it there. A call, or an app that forbids capture, is silent. Stop: the notification goes.

## Maps from Watabou's generators (ADR 0120, 2026-11-12)

Built on `feat/watabou-import`. The import, the drawing, the region and the generated note run in the browser harness (`watabou-import.spec.mjs`); the download from an embedded page reaches a real web engine only in the app, and was not seen there.

1. **The generator's Export saves into the folder** (A, macOS, then Windows and Linux): **Novo mapa gerado…**, One Page Dungeon; allow `watabou.github.io` when asked; in the embedded generator, **Export as › JSON**: the file appears in the tree beside the note (not in Downloads), the status line says it was imported, and **Importar mapa do Watabou** opens with it; **Importar** makes the folder, the note and the board. Then **Save as PNG**: the picture lands beside the note too. A picture's **Baixar imagem** and the board's **Baixar** still go to Downloads.
2. **A page's file name taken** (A): export the same JSON twice: the second is `name (2).json`, the first untouched.
3. **In a browser** (A, a UniVerso's window): the generator's Export goes to the browser's Downloads, and nothing is written to the folder.
4. **The drawing in the app** (A): the imported board in light and dark themes: the floor, walls and numbers readable in both; double-click the drawing, move a room: it moves; the board's outline (accessible view) lists the note card.
5. **A house of Dwellings in the app** (A, `feat/watabou-dwellings`; the browser harness runs the import, `watabou-import.spec.mjs`): export a house with a basement and a spiral stair (Dwellings, tags `tall,spiral,basement`) as JSON and import it: one frame per floor, named *Porão (B)*, *Térreo (GF)*…; in light and dark themes the walls, windows and room names readable; drag a floor's frame: its drawing moves with it; the board's outline lists the floors' frames and the note card; on a phone (390 × 844) the board opens and the note's room list reads in full.
6. **A town's note embeds its generator** (A): in an imported region's note, click a town: the new note shows the city or village generator inside it, after asking once for `watabou.github.io`, at the town's seed.
7. **A player is not shown the walls nor the secret doors** (A, a UniVerso table, fix of 2026-11-15; the server's tests run every path, `tests_board_walls.rs`): as the game master, import a One Page Dungeon that has a secret door (a dashed line across a way; regenerate until one shows) into the table's folder and release its board. On a player's phone and in a player's browser, open the board: no dashed line where the game master sees one, the rest of the dungeon whole; the player's synced copy of the `.canvas` (desktop app, the folder on disk) holds no `"walls"`. Then a board imported **before** this build (already in the folder, door unmarked): the same.
8. **A board through a share, in a folder with no table, has no live room** (A, a UniVerso, fix of 2026-11-15; the server's tests run every path, `tests_board_shares.rs`, `tests_board_leaks.rs`): share a sub-folder holding a board, whose cards name a note inside the share and one beside it, to a second account as *edits*. With the owner's window on the board, open it in the second account's browser: it opens, the card beside the share locked, no presence of the owner in it; move a card and wait for the save: no error, and the owner's window shows the move once the file is saved (not live); the locked card is still the owner's on disk. Its history (⋯ › History) shows past versions with the card beside the share locked.

9. **Watabou's own drawing in the app** (A, item 2 revised 2026-11-15; the browser harness runs the import with a cut-down SVG, `watabou-import.spec.mjs`, and the alignment was seen in screenshots of the harness in Docker): from the generators' real pages, export a One Page Dungeon with *Export as › PNG…* (Shift+E, 70) and JSON and import it: the map square at the origin, transparent round it, the pins in their rooms; then the whole page (JSON, SVG, *Save as PNG*, Markdown) and import it: the PNG drawn from tiles, sharp when zoomed in, its own fonts; the numbered pins on the picture's numbers at every zoom; *Mostrar o traçado* shows the walls on the picture's walls, in light and dark themes; hide it, quit and reopen: still hidden; shown, quit and reopen: shown again (kept for this window), and the .canvas file never changes. A dungeon with only its SVG: the picture shown (its text in the system's fonts). A Dwellings house with a basement, each floor exported as SVG and PNG: each floor's picture in its frame. A village with JSON and PNG (a large PNG, ~20 MB): cut into tiles, the board opens without a stall. On the phone (Android app): the same dungeon, pins tappable, ⋯ › Board › *Mostrar o traçado*.

10. **A Watabou map into an open board at a table** (A, the Mac as the game master and a player's device on a UniVerso table; the browser harness runs the import into a board, `watabou-into-board.spec.mjs`): with the player on the board, import a dungeon through *Inserir › Importar mapa do Watabou…*: the player sees nothing of the new scene (covered whole) until the game master reveals part of it; the board's other scenes as they were for her.

## Universal VTT import (ADR 0121 item 7, T9, 2026-11-17)

The browser harness runs the import with files the tests make (`e2e/uvtt-import.spec.mjs`); the reading, the bound and the order of the writes are tested in `test/uvtt.test.mjs`, and the server's side in `tests_import_hidden.rs`. What only a real program and a real phone can say:

1. **A real Dungeondraft export** (A, macOS, then Windows and Linux; and one from DungeonFog or Dungeon Alchemist if at hand): export a map as Universal VTT, import it, open the board: the picture lies exactly on the scene's grid (the squares of the file are the grid's cells), the walls and doors in **Paredes e portas** are on the picture's walls and doors, a door the program drew closed starts shut. Compare a door's position with the program's: the importer reads each portal's `bounds`, not its `position` and `rotation`. If the file's map origin is not 0, 0 the dialog says so: check whether the walls are shifted (ADR 0121 item 7, `[OPEN]`).
2. **Memory on the phone** (Android app, and iOS Safari): import a map near the bound (a file of about 35 MB, its picture about 26 MB) from the folder's **Novo** menu; the dialog reads it without the page reloading, **Importar** writes it, the board opens without a stall, and the app is still responsive after closing the dialog. A phone that fails lowers `MAX_UVTT_BYTES` (`app/ui/src/uvtt/read.ts`); say the model and the number (ADR 0121 item 7, "Measured (T9)"). Not measured on VM 107 either: a table's server given the picture (writing 30 MB through the socket) on the 1 GB machine.
3. **A table's players**: as the game master at a table with two devices of a player, import with the box ticked: the player's devices are sent nothing (watch their folder; the picture's name never appears), then show the folder in **Acesso** and the picture reaches them. Level: A, S.
3a. **The app on a synced folder** (A, the Mac app and the phone, a UniVerso; the maintainer's report of 2026-11-26): the game master's folder syncs with the server; import with the box ticked: no *Não foi possível esconder a pasta dos jogadores*, no `window refused: not a path of this folder` in the log; the picture syncs up and the players' devices still get nothing until the folder is shown. Needs the server deployed with the fix (the apps alone still meet the old refusal).
4. **Terms**: the format has no published terms (ADR 0121 Status item 20, `[OPEN]`); nothing to check on a device, listed here so it is not forgotten when the app is announced.

## The co-game-master (ADR 0121 item 22, T9c, 2026-11-17)

The game master marks a player a co-game-master of one table (lesson 26); the server's rules, the vectors and the live unmarking are automated (`tests_co_master.rs`, `access::vectors`, `e2e-server/table-co-master.spec.mjs`). What needs the real devices:

1. **Two real devices** (A, the Mac as the game master and the phone as the player on a UniVerso table, the installed beta, server updated first: schema 29): mark the player **Co-mestre** in the players list; on the phone the Table dashboard says so, the hidden notes appear in the tree, the board shows the hidden elements, **Paredes e portas** and the doors work, a token of another player moves. Unmark: the phone's open board falls back to what a player sees, with no reload.
2. **VoiceOver** (A, the Mac): the switch is read as "Ana is a co-game master of the table"; Space toggles it; the *Co-mestre* badge beside the name is read once.
3. **A real fog or a pause** (A, after T10 and T11 are built): the co-game-master's tiles upload and the scene's pause are refused (the vectors already say so; check the buttons are not offered).

## Players move their tokens; the pause (ADR 0121 items 5 and 20, T10, 2026-11-17)

The judge, every write path, the pause's commands and the window's keys are automated (`tests_board_moves.rs`, `board_moves_tests.rs`, `crates/verso-core/tests/board_move.rs`, `test/tokenMove.test.mjs`, `e2e/board-token-moves.spec.mjs`). What needs the real devices:

1. **Two real devices** (A, the Mac as the game master and the phone as a player on a UniVerso table, the installed beta, **server updated first: schema 30**): the player moves her sheet's token by touch in the scene's screen and by a keyboard on the Mac; a move through a wall is refused and said; the game master opens a door and the move goes; the game master's board shows the move only on the drop.
2. **The pause on both** (A): the game master pauses on the Mac; the phone shows the line with the two bars at once, her drag and keys are refused, dice and chat still work; going on gives the moves back.
3. **VoiceOver** (A, the Mac): the token is read as *Mover …* with its help; a refused move and a pause are announced politely; the pause switch is read with its state.
4. **VM 107 and the phone, measured** (A): a one-cell move on a scene of about 4,000 walls (an imported dungeon), the round trip and the server's time; the Mac's figures are in ADR 0121 item 5's "Measured".
5. **A player who only sees the board** (A): her token moves in the scene's screen; on the board itself (view mode) she moves nothing.

## A server's folder picked in the app: its copy on the device (2026-11-15)

The maintainer's decision of 2026-11-15 (ADR 0079 item 14, revised): picking a UniVerso's folder in the app makes a copy on the device, synced, that opens offline. The question, the size, the progress, the second pick and the server down run in the browser harness (`e2e/server-copy.spec.mjs`); the copy's download and its first sync run against a real server in the host's tests (`app/src-tauri/src/server_copy/tests.rs`). What only a device in hand can try:

1. **Android, airplane mode** (A, the app on the phone signed in to a UniVerso with a folder of some notes and a picture, such as the maintainer's *RPG*): in the folder switcher tap the folder: the question says *n arquivos · x MB*, **Dentro do app** checked; **Baixar e abrir**: *Baixando: k de n arquivos…*, then *Pronto*; the notes and the picture open. Turn airplane mode on, close Verso (swipe it away), open it again: the copy opens with its notes; edit one. Pick the folder in the switcher again: it opens at once, no question. Airplane mode off: the edit reaches the server (seen from a browser) within a few seconds; an edit made in the browser comes down.
2. **Android, Phone/Documents** (A): pick another server folder, choose **Celular/Documents**: without *All files access*, the question asks for it — **Permitir acesso**, turn it on, Back, **Baixar e abrir**; the copy is in *Documents/<name>* in the Files app and opens in Obsidian; the switcher lists it as *Celular/Documents*. Uninstall Verso: the Phone/Documents copy stays; the inside-the-app one goes (said in the question).
3. **iPad or iPhone, offline** (A, the AltStore build): pick a server folder: the question names Verso's Documents, **Baixar e abrir** downloads it; in Files it is under *On My iPad › Verso › <name>* beside *Verso*. Airplane mode, quit the app from the switcher, open it: the copy opens; an edit there syncs when the network is back. Then reinstall or refresh through AltStore (an update moves the app's container): the folder is still in the list under *Neste aparelho*, opens with its tabs, and a note changed on the server arrives (`installs.rs`; until 2026-12-23 it left the list and its sync stopped). **Then leave the app and come back** (a board of a scene open; another app from the dock for five seconds, then Verso): the tabs, the scene's buttons, the rail and the bar at the foot are all there, upright and sideways, and after turning the iPad each way (`heldZoom`; until 2026-12-23 they were not drawn, though they answered a finger).
4. **Desktop, offline** (A, macOS, then Windows and Linux): pick a server folder in the switcher: **Escolher onde e baixar…** opens the system's folder dialog; choose a parent: a folder named after the server's is made inside it (`name (2)` when one stands there already — an Obsidian vault of the same name is untouched); the window opens it and the dialog says the progress. Turn the network off, quit Verso and open it again: the copy opens; Settings › Sync says it syncs and is offline. Network back: changes cross both ways.
5. **A reader's copy** (A, an account that only reads a table with a hidden note): pick the table's folder on any app: the size counts only what the reader sees, and the copy holds no hidden note, in the app nor on the disk.
6. **The window on the server alone** (A): in the question, **Abrir só no servidor, sem cópia**: the folder opens online, nothing is made on the device; offline it does not open, as before.

## Sync held off Wi-Fi mid-pass, and the iOS folder switcher (2026-11-15)

Review findings I6 and #4 of 2026-11-15. The hold between two files runs in the host's tests (`sync::task::tests::a_hold_met_during_a_pass_stops_it_before_the_next_file`), with the phone's conditions stood in; only a phone in hand tells them for real:

1. **Android, Wi-Fi only** (A): Settings › Sincronizar › background sync on, *só no Wi-Fi*; start the first sync of a big server folder on Wi-Fi, leave Verso off the screen, turn Wi-Fi off: the download stops before its next file (the server's log, or the phone's data counter, shows nothing more crosses), and the sync says *pausada*; Wi-Fi back: it goes on from where it stopped.
2. **Android, charging only** (A): the same with *só carregando*, unplugging the charger.
3. **iPad or iPhone** (A): the folder switcher has no *Abrir outra pasta…*; the palette's *Abrir pasta* says, in a notice, that the app opens only the folders in its Documents.

## The Mac beta signed with a fixed local certificate (ADR 0051 amendment, N2, 2026-11-15)

1. **Create the identity once** (A, the Mac): `scripts/mac/local-signing-cert.sh` (type the login keychain password, and again when macOS asks to trust the certificate); `security find-identity -p codesigning` lists "Verso Local Signing". `--remove` takes it away.
2. **Two installs in a row** (A): `scripts/install-beta.sh` twice (the first says *signed with "Verso Local Signing"*); open a folder under Downloads or Documents after the first install and allow it: after the second install the app opens it with no new question, and Keychain items it saved are read without a prompt. Without the identity the script says *signed AD HOC* and macOS asks again. `codesign -d -r- "/Applications/Verso Beta.app"` shows the same `certificate leaf = H"…"` both times.

## The Verso app paired with a computer at home (ADR 0117, 2026-11-15)

The pairing's proofs, the pin, a copy synced both ways and a replaced identity run against a real local server on loopback in the host's tests (`app/src-tauri/src/paired/tests.rs`) and the server's (`crates/verso-server/src/local/tests_pair_app.rs`); the form in the harness (`e2e/pair-computer.spec.mjs`). What only devices on a real home network can try:

1. **Android, paired at home** (A, the Mac serving a folder on its Wi-Fi, the phone on the same Wi-Fi): on the Mac, **Parear um celular**; on the phone, **Ajustes › Servidores › Parear com um computador de casa**, the address and the code as shown: the Mac asks *Foi você quem digitou este código no app Verso?*; **Permitir** (editor): the phone lists **Computador de casa · <name>**; **Abrir aqui** on the folder, **Dentro do app**, **Baixar e abrir**: the notes open. No certificate warning anywhere.
2. **Away and back** (A): airplane mode on the phone, close Verso, open it: the copy opens, the status says *Longe do computador de casa…*; edit a note. Airplane mode off at home with the Mac serving: within the sync's wait (or **Sincronizar agora**) the edit is on the Mac's disk; an edit on the Mac comes to the phone. With the Mac not serving: the same calm status, no error notices piling up.
3. **The Mac on its other network** (A, a laptop with cable and Wi-Fi): pair on the Wi-Fi; plug the cable, turn the Wi-Fi off, turn serving on again: the phone finds the Mac at the cable's address (both were served on, so both are tried). Then **a new address from the router** (2026-11-15: in the router's DHCP page give the Mac another reservation, or forget its lease, and renew it on the Mac — *System Settings › Network › Wi-Fi › Details › TCP/IP › Renew DHCP Lease*; turn serving on again): within the sync's wait (or **Sincronizar agora**) the phone syncs again **without pairing** — its `verso.log` says *the computer at home was found on the network at a new address*. With *Na minha rede* unticked (the link alone) the phone does not find it. Then pair again anyway: the same copy stays bound, nothing downloaded again, and the Mac's phone list shows one phone, not two.
8. **Found on each platform** (A): repeat item 3's new address with the Android app (it asks for the multicast lock only while it looks), the iPhone or iPad app (iOS asks *Verso would like to find devices on your local network* the first time; it finds the Mac through the system's `verso-….local` name, not a browse) and the Windows or Linux app. On a lab network, a second machine running `dns-sd -R Verso-ffff _verso-local._tcp local <port> v=2 port=<port> pin=<the Mac's pin>` with the Mac off the network: the phone tries it, keeps nothing, says the computer does not answer — never *a identidade do computador de casa mudou*.
9. **The idle limit** (A): on the Mac set *Um app pareado sai depois de…* to *7 dias*; leave the phone away (airplane mode) past the limit, or set the Mac's clock forward 8 days with serving off: back home the phone's sync says to sign in or pair again, and pairing again keeps the copy. Set *Nunca*: it stays paired. A phone paired through its browser still leaves after 14 days.
4. **Replace this computer's identity** (A): on the Mac; the phone's next sync says *a identidade do computador de casa mudou… Pareie de novo* and sends nothing; pairing again works.
5. **iPad or iPhone** (A, the AltStore build): the same pairing and copy; the copy is in Verso's Documents in Files; iOS lets the app sync only while it is on the screen.
6. **Another computer as the app** (A): the Windows or Linux app pairs with the Mac the same way, **Escolher onde e baixar…** making its copy.
7. **Someone in the middle** (A, optional, a lab network): a TLS-intercepting proxy between the phone and the Mac: nothing is paired — *O código não confere…* when the proxy passes the request on (the Mac counts one of the window's three tries and shows no *Foi você?*), *a resposta não veio do computador que mostra este código…* when it answers in the Mac's place.

## Intel Mac and Linux ARM64 app packages (V.21, V.22)

1. **A real Intel Mac** (A, if one is ever at hand): unzip `Verso-…-macos-x64.zip`, allow it once, open a folder; Settings › Check for updates offers the `-macos-x64.zip`, never the `-arm64` one. Until then it is only run under Rosetta on the Apple-silicon Mac.
2. **A real ARM64 Linux** (A, a Raspberry Pi 4/5 with a 64-bit desktop): install the `-linux-arm64.deb` (or the `.AppImage`), open a folder; Check for updates offers the `arm64`/`aarch64` file.

## A table's player who only sees a board follows it live (ADR 0121 T2, 2026-11-15)

The room, the refusals and the projection run against a real server in `crates/verso-server/src/tests_board_readers.rs`; the browsers in `e2e-server/board-players.spec.mjs`. What only two real devices can try:

1. **Two devices, live** (A, the Mac as game master and the phone as a player with **Vê** on a board): the game master drags a card and draws: the phone's board follows within a second, with no edit tools (390 × 844 and landscape), the status line *só lendo*; a pinch and a pan still move the phone's view.
2. **The phone cannot change it** (A): on the phone, try to draw, type a text, drag a card: nothing changes on the Mac nor in the file (`read_text` on the Mac, or the board's history).
3. **A link that drops** (A): airplane mode on the phone for a minute while the game master moves things, then back: the phone's board catches up with the room as it is, without reloading the page.
4. **What the game master prepares in front of them** (A): place a pin and only then mark it secret: the phone sees it until it is marked (the reason the lesson says to hide first); edit only a secret block of a text card: the phone shows nothing changing.

## Deleting a folder from the server (ADR 0123, V.57, 2026-11-15)

The rule, the routes, the folder trash, the sweep, the purge and the account removal with folders run against a real server in `tests_folder_bin.rs` and `tests_folder_bin_leaks.rs`; the dialogs against a real server in `e2e-server/zz-folder-delete.spec.mjs` (Docker). What only the real apps show:

1. **The real app's Settings › Servers** (A, the Mac against a UniVerso): *Apagar do servidor…* on a folder you own opens the dialog; with the proof older than ten minutes the proof dialog appears (the system's Touch ID / password on a device-key connection), then the folder moves to *Lixeira de pastas* and can be restored from there.
2. **A second device's sync turns off and keeps its files** (A, a second computer syncing the folder): after the deletion its sync shows *Desligada: a pasta foi apagada do servidor em …*, every file is still on its disk, and nothing is written to or deleted from it; after the restore its sync stays off until it is turned on again in *Ajustes › Sincronizar*, and then it compares and syncs without deleting anything.
3. **The phone at 390 × 844** (A): long-press the top of the file tree: *Apagar esta pasta do servidor…* is reachable and the dialog fits the screen with its button above the keyboard; the *Open another folder* dialog in the phone's browser shows the folder trash with its restore.
4. **Windows** (A, the Windows device): the same sync shutdown and restore; the folder's directory on the server removed by *Delete now* leaves nothing of it.

## Playing at a table: dashboard, sessions, show, notices, see as player, pins (ADR 0110 phase 2, V.43, 2026-11-15)

The commands, their cut per player and the canaries run against a real server in `crates/verso-server/src/tests_table_play.rs` and `tests_table_play_leaks.rs`; the window in the harness (`e2e/table-play.spec.mjs`, Docker). What only real devices can try:

1. **The card on a real phone** (A, the Mac as game master, the phone as a player): *Mostrar à mesa* on a note and a picture: the card rises from the bottom at 390 × 844 and in landscape, scrolls inside itself, *Fechar* and *Abrir* are reachable above the home bar; two shows stack.
2. **One notice for *Liberar tudo*** (A, the phone): release a folder of ten notes: one toast, *10 notas reveladas*, and the system notification (when on) says the same once; *Ver no painel* opens the table's page.
3. **See as player from the desktop** (A, the Mac against a UniVerso with `--web`): *Ver como jogador* › a player opens the system's browser on the server's page as that player, the banner shown, nothing editable; after taking that player out of the table the page says the view ended.
4. **A session over a real evening** (A): open a session, play for a while (rolls, messages, an image), end it: the recap holds what happened since the opening, in order, and the note gets it under *Resumo* only after *Escrever na nota*.
5. **A pin revealed to one player on the phone** (A): reveal a secret pin to the phone's player: it appears on the phone's board without a reload; untick: it goes.

## Players annotate inside a scene (ADR 0121 item 5, T10b and T10c, 2026-11-17)

The room's judge, the author the server stamps, every write path, the card per viewer and the game master's switch and clearing are automated (`tests_board_annotations.rs`, `board_annotate_tests.rs`, `test/annotations.test.mjs`, `e2e/board-annotations.spec.mjs`). What needs the real devices:

1. **Two real devices** (A, the Mac as the game master and the phone as a player who edits the board, on a UniVerso table, the installed beta, **server updated first**): the player draws with a finger and drops a note's card inside a scene; the game master sees them; she cannot move his map or his drawing (the line says so); she moves and deletes her own and another player's.
2. **An arrow on another's drawing** (A): drawn ending on the game master's rectangle it is refused whole; drawn holding Ctrl (⌘ on the Mac) it is taken (Excalidraw does not bind it).
3. **The switch and the clearing** (A): off on the Mac, her next stroke on the phone is refused and said; **Limpar as anotações dos jogadores** on the Mac takes her strokes off the phone's screen.
4. **VoiceOver** (A, the Mac): the switch is read with its hint; the clearing's question and its two buttons are read; a refusal is announced.
5. **VM 107, measured** (A): a player's stroke on a scene of about 4,000 walls (an imported dungeon), the server's time per edit; the Mac's figures are in ADR 0121 item 5's "As built (T10b)".
6. **A player who only sees the board** (A, T10c; the phone or the Windows app as a reader of the board): with a scene that lets players annotate her board draws there with a finger or the mouse; a stroke outside the scene goes at once and the line says so; switched off by the game master, her board is read-only again; she still moves her token in the play view.

## Prepare and Play (ADR 0121 item 13, the redesign's P0, 2026-11-17)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

The harness specs (~~`e2e/board-play-mode.spec.mjs`~~ (deleted with Jogar, 2026-11-20) — since 2026-11-20 `e2e/board-token-guard.spec.mjs` —, `e2e/board-play.spec.mjs`, `e2e/board-token-moves.spec.mjs`, Docker) and a real `verso serve` driven from a Linux browser (VM 104) cover the web. What only real devices and the installed app can show:

1. **The installed beta as game master against a UniVerso over plain HTTP** (A, the Mac): the scene's bar with words and icons; ten clicks on tokens at 50 % zoom, no handles and no Excalidraw panel, the grid, fog and walls never hidden; ▶ Jogar at the same place; Preparar back at the same place.
2. **A player's phone** (A, a real phone at 390 × 844 and landscape): the board opens in Jogar; her token dragged with one finger five times out of five; a pinch zooms; a tap on her token gives the sheet with HP and *Ficha*; the pause banner above the bottom bar.
3. **The game master's phone** (A): Jogar's bar with Preparar, Paredes, Névoa, Grade, Pausar as icons and the rest behind *Mais*; a door opened with a finger; *Revelar tudo* from the fog menu reaches the player.
4. **WebKit (Safari, the Mac app's WKWebView)** (A): the token guard (no handles, never entered) holds there as in Chromium.
5. **VoiceOver** (A, the Mac): Play's bar buttons read their words; a token is read with its name and *escondido dos jogadores*; the panel's buttons are read; Esc only lets the selection go.

## The table after the acceptance gate (ADR 0121 item 13, the gate's D1–D19, 2026-11-17)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Run on a real `verso serve` over HTTP from Chromium on VM 104 (game master and player, desktop and 390 × 844, light and dark); ~~`e2e/board-play-mode.spec.mjs`~~ (deleted with Jogar, 2026-11-20) (since 2026-11-20 `e2e/board-token-guard.spec.mjs`) and `e2e/board-fog.spec.mjs` hold the rest. What only a device shows:

1. **The installed beta on the Mac as game master** (A): the bar in the tab's header row at 1500 px, a split and a narrow window; the token panel beside a token on the board; a locked door unlocked, then opened.
2. **A real phone, WebKit** (A): the game master's Jogar opens with 32 px cells; taps on monsters near doors never toggle a door; the player's floating bar (*Ver o board · Meu token · Mais*) under the notch, and her camera following her token near the edge.

## Solo play, the token view in Jogar, the token's buttons (ADR 0121 items 10 and 13, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Built and tested with the host's Rust tests (`cargo test -p verso-app`: solo sight through the real capability on a local folder, the memory kept outside the folder across a new app, refused on a server's folder), the browser harness (`e2e/board-solo.spec.mjs`, `board-vision.spec.mjs`, `board-token.spec.mjs`, `tree-move-undo.spec.mjs`) and a real `verso serve` from Chromium on VM 104. Not run here, the maintainer's:

1. **The installed beta on the Mac, a local folder** (A): steps 1–8 of the walkthrough's section of the same name; the explored squares survive quitting the app.
2. **The Mac app as game master on a folder synced with a UniVerso, players in browsers** (A): Jogar's token view, *Modo névoa* (the players' fog put together from every player's token), doors, pause and fog from the desktop app, the server judging.
3. **⌘Z after a tree move in the Mac app** (native Edit menu) and **Ctrl+Z on Windows (WebView2)** (A).
4. **VM 107 and a phone**: solo sight's time per move on a 1-core machine (measured on the Mac: 0.12 ms a call on the test world, 1.3–1.6 ms on a 4,000-wall dungeon); the token's buttons at 44 px on a real phone (A).

## The night's table work: pinch, where everyone is, Call, teleports (ADR 0121 items 10, 13 and 21, T14, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Built and tested with the browser harness, the host's tests and the server suite; what only a device shows:

1. **A trackpad pinch in the installed Mac app** (A): in Jogar and with each tool on (Régua, Paredes, Névoa, Grade, Teleporte), a pinch zooms the board in Safari's WKWebView as it does in Chromium.
2. **The desktop app as game master at a server's table** (A): its Table panel and Jogar's bar receive where each player is playing live; **Chamar**, **Chamar todos** and **Chamar para cá** reach players on a browser and on a phone.
3. **A phone player receiving a call** (A, a real phone): her window opens the scene on her token with *O mestre te chamou para …* and **Voltar**.
4. **Teleport with the real Mac app, solo** (A): the Teleporte tool on a folder of this computer, a token ending its move on a shown point arrives at its pair in the other scene and the view glides to it; the glide with *Reduce motion* on.

## The fix wave: the map's first open, teleport view (ADR 0121 items 9 and 21, 2026-11-18)

Built and tested with the browser harness, the server suite and a real `verso serve` from Chromium; what only a device shows:

1. **The map's first open time on the Mac app** (A, unticked): the installed beta as game master on a scene with a large map and token vision never painted, over the network to a UniVerso: the time from opening the board to the player seeing her map, and the bytes downloaded for the picture (measured in Chromium: 22.83 MB in 6 downloads before, 7.61 MB in 2 after).
2. **The same on a phone** (A, a real phone as game master, unticked): the picture downloaded once and the tiles cut without the page stalling or the system reclaiming it.
3. **A teleport on the Mac app and on a phone** (A, unticked): the player's token drawn at the landing and the view centred on it in the WKWebView.

## The board's first open (ADR 0121 item 9, 2026-11-18)

Built and measured from Chromium on a real `verso serve` (VM 104, a link of about 5 MB/s); what only a device shows:

1. **The first open on the Mac app** (A, unticked): the installed beta as game master over the network to a UniVerso, a board with two large maps: the time from Enter in the quick open to the grid and to each map, on a first visit and with the module cached; about 3 s to the maps is the figure to expect (the remaining 1.9–2.5 s to the elements is the module and the mount).
2. **The same on a phone over the LAN** (A, a real phone, unticked): the board opens, each map appears as its picture comes, the page is not reclaimed by the system, and a player's fogged maps fill in.

## The table's camera and the edge of sight on the Mac (lesson 20, ADR 0121 items 9, 10 and 13, 2026-11-18)

Built and tested in Docker (WebKit and Chromium); what only a device shows:

1. **A trackpad and a mouse on the Mac app** (A, unticked): on a board with a scene, in Tokens and in Paredes, two fingers pan with their inertia, a pinch zooms about the pointer, a mouse's wheel zooms; Safari's own pinch (gesture events) still zooms the board. In the app the Mac's system says which device turned the wheel (`NSEvent.hasPreciseScrollingDeltas`, app/src-tauri/src/wheel.rs, 2026-11-19): a mouse's notch zooms, slow or fast, even right after the trackpad; a Magic Mouse pans as a trackpad does. `~/Library/Application Support/verso/logs/verso.log` says "wheel: the system says a mouse's notched wheel (it zooms)" when the mouse is first turned and the trackpad's line when it is; "asked off the main thread" there is a failure. In a browser (Safari) the device is told by the event's fields: a slow notch of a mouse looks like a trackpad there and still pans.
2. **800 % by a door on the Mac app** (A, unticked): the map stays under the walls while zooming and after, and is sharp (WKWebView's layers, which the Docker WebKit does not share).
3. **The sight with the token at a server's table** (A, unticked): a player's own key step, and the game master watching another player's step: the sight lands with the token.

## The map at a high zoom and the token's face on the Mac (lesson 20, ADR 0121 items 4 and 10, the triage of 2026-11-19)

Built and tested in Docker (WebKit and Chromium), where the fault never showed; what only the Mac app shows:

1. **The map at 1400 % and past on the Mac app** (A, unticked): with `~/.cache/verso-kit/zoom-check/zoom-check.sh` (its head says how), on a copy of *Mesa Teste Noite*: the board at 300, 800, 1300, 1400, 1600 and 1800 %, each PASS (the map within 2 px of its place, its pixels from the right part of the map); a pan at 1600 % never shows an empty edge.
2. **The token's face at the page's 0.9 zoom on the Mac app** (A, unticked): the *pantano* scene's Ana at 1600 %: no letter or figures over her portrait, the plate's name about 11 px at every zoom, one thin ring.

The grid aligner and the map that moves with its scene (ADR 0121 item 2, 2026-11-19/20), built and tested in Docker (WebKit, Chromium, a phone's and a tablet's size); what only the real app and devices show:

1. **Detection on real maps in the Mac app** (A, unticked): drop a few real gridded maps (a Dungeondraft export at 256, a Czepeku or Forgotten Adventures map, a scan): the guess and its reason, the time it takes (the strip says *Procurando…* at most 3 s), the window never held still meanwhile; the loupe and *Cantos* over the real pixels.
2. **The map resized on the Mac app with a table on the server** (A, S, unticked): the game master pulls a fogged scene's map corner while a player watches on the phone: no uncovered tile at any moment; after it, the fog and the tokens where they belong on the map.
3. **Detection on a phone** (A, unticked): Settings › Board › *Detectar a grade dos mapas* is *Só quando eu pedir* by default; *Detectar* on a 4000 px map finishes and the page stays responsive.

## The mode rail, Tokens mode and the ping (lesson 20, ADR 0124 R1, R2 and the ping, 2026-11-19)

Built and tested in Docker (WebKit and Chromium) and against a real `verso serve`; what only a device shows:

1. **The right button on the Mac app** (A, unticked): with the rail on, a two-finger click on the trackpad and a mouse's right button on a token open its round buttons; no system menu shows.
2. **Alt + a letter in Desenho on the Mac app** (A, unticked): ⌥T, ⌥P… change the mode (the keys are read by their place: ⌥T types †), and Excalidraw's own ⌥ keys (⌥R, ⌥/…) still work.
3. **A finger's hold on a phone** (A, unticked): a finger held still on the map in Tokens mode pings, with no text selection, magnifier or callout from the system; a finger's drag on her token moves it with the path shown; two fingers pinch.
4. **The ping between devices** (A, unticked): the game master's desktop app and a player's phone at a server's table, the server deployed first: his ping shows on her phone in her scene, never in a scene she does not see.

## The sub-rail: a mode's tools beside the rail (lesson 20, ADR 0124 item 4, 2026-11-19)

Built and tested in Docker (chromium, webkit, phone-webkit, tablet-webkit); what only a device shows:

1. **The sub-rail on the maintainer's phone and on an iPad** (A, unticked): with the rail on, Paredes, Névoa, Teleporte and Medir show their tools as a row above the bottom bar (phone) or a column beside the rail (iPad); every icon takes a tap; the brush's size and ⋯ open whole on the screen, above or beside their icon; nothing covers the map's middle.
2. **VoiceOver on the Mac app** (A, unticked): from the rail, → reaches the sub-rail, *Ferramentas: …* or the tool's name is read with its count, a tool chosen is said, ← goes back.

## Pausar in solo play (the maintainer's answer B2, ADR 0124 item 8, 2026-11-20)

Built and tested in Docker (chromium, webkit, phone-webkit, tablet-webkit); what only a device shows:

1. **Two windows of the Mac app on one folder** (A, unticked): a folder of the Mac with no table, the same board open in two windows (one on a TV or a second screen): pausing in one shows *Cena pausada* in the other at once; going on removes it in both; the board's file is unchanged.
2. **Space on the Mac app** (A, unticked): with the rail on, in Tokens mode after a click on the map, a tap of Space pauses and goes on; Space held with a trackpad drag pans and pauses nothing.

## The rail's top bar (ADR 0124 step R3, 2026-11-20)

Built and tested in Docker (chromium, webkit, phone and tablet sizes); what only a device shows:

1. **The chip's sheet on the maintainer's phone** (A, unticked): with the rail on, the chip's menu opens as a sheet over the rail's bottom bar; *Ajustes da cena…*, the last item, takes a tap; the sheet closes with a tap on the veil.
2. **VoiceOver on the Mac app** (A, unticked): the chip reads *Cena: Cripta, menu*; in its menu the scenes are choices (one checked) and *Pausar esta cena* says pressed or not.

## Jogar's pieces on the board (ADR 0124 step R4, 2026-11-20)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Built and tested in Docker (harness and a real `verso serve`); what only devices show:

1. **A call between devices** (A, unticked): the game master's Mac app and the maintainer's phone at a server's table, both with the rail on, the phone on another board: his **Trazer todos aqui** asks the phone (*O mestre está chamando você para uma cena*, Não and the seconds); no answer opens the scene's board centred where he called her (his view or selection), not on her token.
2. **Her landing on the phone** (A, unticked): the phone's player opens the board: her token in view at a comfortable size, the help line with the touch words, **Meu token** at the end of the bottom bar.

## Notas mode's tools (ADR 0124 step R8, 2026-11-20)

Built and tested in Docker; what only a device shows:

1. **Nova nota aqui on the Mac app** (A, unticked): the name asked, the note made in the board's folder (Finder shows it), pinned on the scene's map at the view's middle; one ⌘Z takes the pin back (the note stays).

## The rail on a phone and the QA round's fixes (ADR 0124 step R5, 2026-11-20)

Built and tested in Docker (chromium, webkit, five phone widths, light and dark); what only devices show:

1. **The bottom bar on the maintainer's phone** (A, unticked): as the game master at a server's table, the bar shows seven modes and ⋯ with nothing cut at either edge; ⋯ holds Som and Trazer todos aqui; the line at the foot speaks of taps.
2. **The synced table's Pausar on the Mac app** (A, unticked): a table folder of a server synced to the Mac, opened by its owner: once synced, Pausar, Janela do jogador and the where line are on the bar; pausing reaches a player's window on the server.
3. **The rail's switch across two Mac windows** (A, unticked): turned in one window, the other shows or hides the rail at once. *(Gone with R7 on 2026-11-20: the rail is always on; nothing to check.)*
4. **The foot's line at 1180 px on the Mac app** (A, unticked): with the files panel open, the line clears the zoom and undo buttons.

## Jogar removed, the player window on the board, one header line (ADR 0124 steps R6 and R7, 2026-11-20)

Built and tested in Docker (the harness in chromium, webkit, tablet and phone sizes, light and dark; a real `verso serve` for the player window). The earlier sections' steps that open **Jogar** (▶ Jogar, Preparar, *Ver o board*, Jogar's bar) are done on the board now: the same act in Tokens mode, the bar in the tab's header row. What only devices show:

1. **The player window on a TV** (A, unticked): the Mac app as game master at a server's table opens **Janela do jogador** for a player on a second screen: the board as she is served it, no rail, no bar, only the corner with her name and full screen; **F** fills the screen; his **Trazer todos aqui** moves it at once with no question; nothing hidden (a wall, a door, a hidden token or card, the covered map) shows.
2. **One header line on the Mac app** (A, unticked): a board with a scene at 1440, 1180 and 900 px and in a split: one row above the board (the path, the scene chip, the where line, the switches, Desfazer · Trazer todos aqui · Janela do jogador · ⋯, Board | Texto, who is here), nothing cut, the menus over the board; a board with no scene keeps its row.

## The status bar is one line (2026-11-20)

Tested in Docker (`e2e/status-bar-line.spec.mjs`, chromium and webkit, 900 px, 1100 to 1320 px every 20 px, 1440 px). What only the app shows:

1. **The status bar between 1100 and 1320 px on the Mac app** (A, unticked): with the files panel open, the bar stays one line whatever its message; nothing breaks letter by letter; the bar's buttons are whole.

## Area templates, *Área* (lesson 20, ADR 0121 item 3's amendment, 2026-11-20)

Built and tested in Docker (chromium and webkit at the desktop and at 390 × 844, light and dark; a real `verso serve` with two players); what only a device or a person shows:

1. **On the maintainer's phone and on an iPad** (A, unticked): Medir · Área from the bottom bar; a tap places an area, a drag with one finger aims a cone, two fingers still pinch; the settings' pop-out opens whole above its icon; nothing covers the map's middle.
2. **Alt's free angle and point on the Mac** (A, unticked): with Alt held, the cone aims to any degree and its origin is the point pressed.
3. **The server first** (A, unticked): with an old server a player's area is refused as a key only the game master writes, and players are served none; update the server before the apps.
4. **VoiceOver** (A, unticked): Tab to the area's layer, Enter places one at the view's middle, 1–4 choose the shape, the placed area is said (*Redonda de 20 ft*), R, + and − are said with the new reading.

## Teleport to another board (lesson 20, ADR 0121 item 21, 2026-11-20)

Built and tested in Docker (the harness in chromium at the desktop and at 390 × 844; a real `verso serve` with a player); what only a device or a person shows:

1. **The installed Mac app, solo** (A, unticked): a step onto a point to another board opens that board's tab on the token; the board it left is saved without the token (its file in Obsidian).
2. **A table across devices, the server deployed first** (A, unticked): a player's phone steps onto a point to another board; her phone and her TV (the player window) open that board on her token; the game master's desktop sees the token leave.
3. **The picker on a phone** (A, unticked): *Outro board…* opens whole on the maintainer's phone; the three lists take a tap.
4. **VoiceOver** (A, unticked): the picker's three lists are read with their labels; *Agora leva a Torre, só ida.* is said.


## Dynamic lighting (lesson 20, ADR 0121 item 11, T13, 2026-11-20)

Built and tested in Docker (the harness in chromium and WebKit at the desktop and at 390 × 844, light and dark; a real `verso serve` with a player); what only a device or a person shows:

1. **The cost on the 1-core VM 107 and the maintainer's phone** (A, unticked): a dark scene of the size of a real map (a Dungeondraft export, 20–40 lights) with four players moving: no lag felt on a move or a door. The core measures under 0.1 ms a move on the Mac (ADR 0121 T13 *Measured*); the VM and the phone are the budget the ADR names.
2. **A table across devices, the server deployed first** (A, unticked): the game master makes a scene dark and moves a torch; a player's phone and her TV show only what her token sees lit, the floor going dark as the torch leaves it.
3. **The rail's Iluminação on the phone** (A, unticked): behind the bar's ⋯ (seven modes and ⋯ at 390 px); the balloon's number fields take the phone's decimal keyboard.
4. **VoiceOver** (A, unticked): the level's three buttons are read with their names and pressed state; *Luz posta em Cripta.* and *Cripta: escuro.* are said.
5. **How the light looks on real maps** (A, unticked): a dark scene of a Dungeondraft map with 20–40 lights, on the Mac's light and dark themes and on the phone: the darkness reads as night, the torches' glow warm and stopped by walls, the map clear inside it; the flicker subtle, not distracting, still with *Reduce motion* on.
6. **The flicker's cost on the phone** (A, unticked): a dark scene with 30 flickering torches in view: no heat, no lag on a pan; a hidden tab stops it. The harness measures the frame's compositing (ADR 0121 item 11, *As built (B–E)*); the phone's GPU is the budget.
7. **Escuro for everyone** (A, unticked, the server deployed first): the game master picks *Escuro* in the scene chip's *Dia · Penumbra · Escuro*; every player's window darkens over about a second; *Dia* brings the day back.

## The map lock, no fade with W A S D, a reader's Desenho, no cap on walls (ADR 0124's forks, 0121 Q19, 2026-11-20)

Built and tested in Docker (the harness in chromium and WebKit at the desktop and at 390 × 844; a real `verso serve` with a reader); what only a device or a person shows:

1. **The server first** (A, unticked): `board-teleport`'s place is now `[x, y, width, height]`; deploy the server before the apps, then a far teleport lands a player's window on her token.
2. **Two devices, two modes** (A, unticked): the game master in Desenho on the Mac while a player moves her token on the phone; nothing is locked for her. He unlocks a map, drags it, and the player's phone shows the scene moved with it.
3. **A reader's Desenho on the phone** (A, unticked): the pen, the marker and the eraser in the row above the bar; her strokes with a finger; a stroke of another player stays under her eraser.
4. **A step's sight on the phone and VM 107** (A, unticked): W A S D and the arrows at a table; the sight lands with the server's answer, never a fade behind the token.
5. **A map of more than 10,000 walls on the phone** (A, unticked): how slow it is, to tell whether the warning's figure is right.

## Som, sound per scene (lesson 20, ADR 0124 item 11, R9, 2026-11-20)

Built and tested in Docker (the harness in chromium and WebKit at the desktop and at 390 × 844; a real `verso serve` with players in two scenes); what only a device or a person shows, since no test hears a sound:

1. **The server first** (A, unticked): the contract changed; deploy the server before the apps, then a scene's sound set by the game master reaches a player's window.
2. **Hearing the scene's sound and a source on each platform** (A, unticked): macOS (WKWebView), Windows (WebView2), Linux (WebKitGTK), and a browser on an iPhone and on an Android phone (the gain path on iOS): the scene's sound plays with **Tocar**, **Parar** stops it, a source put next to a token is heard and fades as the token walks away; behind a shut door it is quieter.
3. **The ambience and the music together** (A, unticked): the table's music plays while a scene's sound and a source are heard; **Volume da mesa**, **Seu volume** and **Ambiente** each change only their own; **Silenciar** and **Seguir a mesa** silence the ambience too.
4. **Autoplay on a phone** (A, unticked): a phone's browser opening the table with a scene's sound already playing stays silent until a first touch, then the sound comes in at its place.
5. **Two devices, two scenes** (A, unticked): the game master's Mac in one scene, a player's phone in another; each hears its own scene's sound; **Trazer todos aqui** moves the phone to the Mac's scene and its sound with it.

### Verso's own sounds (2026-11-21)

The 58 built-in sounds (`app/ui/sounds/`, `docs/reference/built-in-sounds.md`). Tested: the list, the files, the credits' hashes (`test/builtinSounds.test.mjs`), the server's ids and what it tells (`table_sound_builtin.rs`, `tests_table_ambience.rs`); the harness's e2e written, not run on the Mac. No test hears a sound:

1. **The server first** (A, unticked): an older server refuses `verso:sound/<id>` as a scene's sound (*a sound file inside the folder*); deploy it before the apps.
2. **Listening on each platform** (A, unticked): the macOS app (WKWebView), Windows (WebView2), Linux (WebKitGTK), a browser on an iPhone and on an Android phone, and a browser at a UniVerso: **Escolher som…** lists *Sons do Verso · Ambientes* and *· Efeitos* before the folder's files; an ambience (Fogueira, Chuva forte, Masmorra) plays and loops with no gap you notice at the turn; an effect (Porta abrindo, Bola de fogo) plays once, and again on **Tocar**; **Repetir** loops it. A source of Chuva leve beside a token is heard and fades as it walks away. Note any sound that clicks at its loop's turn (an MP3's padding).
3. **Loaded on demand** (A, unticked): on a phone, open the board before any sound plays: no request for `/sounds/` in the network panel, and the offline size the page tells before keeping does not count them; play one: only that file is fetched.
4. **The desktop app offline** (A, unticked): the Mac app with the network off, a folder of this computer, solo: a built-in sound plays (it is inside the app).
5. **Credits** (A, unticked): Ajustes › Créditos names the sounds' authors, CC0, linking to OpenGameArt and Freesound.
6. **The sound picker by assistive clicks** (A, unticked): on the Mac with VoiceOver (VO-Space), with Switch Control, and on an iPhone with VoiceOver (a double tap): **Escolher som…** › a sound is chosen and **Cancelar** cancels. Half a second after the dialog opens any click counts (`test/soundAsk.test.mjs`); before that only a press begun in it or the keyboard's (review of 2026-11-22, M10). A finger's tap that put a sound source on a phone's board still chooses nothing by itself.
7. **The four added on 2026-11-22** (A, unticked): **Taverna (gente conversando)**, **Mercado / cidade (multidão)** and **Mar (ondas contínuas)** play and loop with no click or jump you notice at the turn (each is about a minute, 56 to 60 s, the end cross-faded into the start), and sound like what they are named; **Sino de torre** plays once to the end of its ring. The three ambiences appear in a sound source's picker (they loop); **Mar (uma onda)** still does not.

## The chrome gives the room back (ADR 0076's amendment, 2026-11-20)

Built and tested in Docker (the harness in chromium and WebKit at 1920 to 390 px, light and dark, a split view; `chrome-space.spec.mjs`, `chrome-polish.spec.mjs`). What only the app or a device shows:

1. **The Mac app without its title bar, one tab, the tree closed** (A, unticked): the note's title row is the top row; nothing of it lies under the system's three buttons, and the row's empty part drags the window.
2. **Windows and Linux** (A, unticked): the same with the app's own buttons at the right end and the menu button at the left; at 1000 px the tree's drawer opens over the work with the ribbon at its top.
3. **An iPad held upright** (A, looked at on the maintainer's iPad over the cable, 2026-12-23; the finger itself is still unticked): the top row's buttons are whole under the clock; the tree is a drawer opened from the top-left button, its icons under that row in as few lines as they need, the settings at the end of the last; the right panel stays a column. `safe-area.spec.mjs` holds the places.
4. **Focus mode on the Mac app** (A, unticked): ⌘⇧F is not taken by a menu of the host; the corner button stays above the board's rail and the toasts.
5. **A UniVerso over plain HTTP in a new browser** (A, unticked): the toast *Conexão sem HTTPS* once, then only the status bar's mark.
6. **VoiceOver** (A, unticked): the pane's **+** and **⋯** in the title row and the top row's buttons are read with their names; the focus mode's corner button is *Sair do modo foco (⇧⌘F)*.

## Targets and auras (lesson 20, ADR 0124's T and ADR 0121's auras, 2026-11-21)

Built and tested on the server (Rust, the leak canaries) and in the harness (unit tests; the e2e specs are written for the battery). What only the app or a device shows:

1. **Two real devices at a table** (A, unticked): the Mac's game master and the phone's player each target a token; each sees the other's mark in the other's colour, at once. The game master targets a token under the fog: nothing on the phone.
2. **A phone** (A, unticked): with no keyboard, the token's buttons' **Marcar como alvo** targets; the marks stay readable at 390 × 844 and do not cover the token's name plate.
3. **VoiceOver** (A, unticked): *Alvo: Heroína* said politely on T; each mark read with whose it is; the auras' dialog's colours read as a radio group with their names.
4. **50 tokens with two auras each on an older phone** (A, unticked): panning and zooming stay smooth.

## Animated maps: a video map and a scene's weather (lesson 20, ADR 0121 items 9 and 11, 2026-11-21)

Built with unit tests (the window's models and drawing, the core's withheld files and the weather's allowlist, the server's leak canary); the end-to-end `e2e/board-ambience.spec.mjs` is written, not run on the Mac. What only a device or a person shows:

1. **Formats on each platform** (A, unticked): the same short map as MP4 (H.264) and WebM (VP9) on a board — the Mac app (WebKit), an iPhone and an iPad (Safari and the web app), the Windows app (WebView2), the Linux app (WebKitGTK, with and without `gst-plugins-good` and `gst-libav`), Chrome and Firefox: which plays; MP4 should play on all.
2. **The desktop plays by byte ranges** (A, unticked; the real-app test of 2026-11-21, I3): on the Mac and Windows apps, a local folder's video map and a server folder's (the game master's own window) play and loop without a gap, never stopped on the first frame; a 400 MB video too (no copy in memory any more); the Web Inspector's network shows `206` answers of at most 4 MB.
3. **The poster across devices, the server deployed first** (A, unticked): the Mac as the game master paints fog on a video scene; the poster appears beside the video and the fog bar says ready; a player's phone shows the still frame under the fog, never the video; with the fog revealed whole and vision off, the phone plays the video at once, with no reload, and the phone's tree never lists the video (the real-app test of 2026-11-21, B1 and I1).
4. **The weather's cost on the phone and VM 107's players** (A, unticked): strong rain, snow and mist on a scene filling the phone's screen: no lag in a pan or a token move; the battery's use over ten minutes not far from the board without weather. The board keeps a frame's cost in the weather canvas's `data-draw-ms`.
5. **Reduce motion** (A, unticked): macOS, iOS and Windows' own setting stops the video on its first frame and the weather on its still tint, at once.
6. **VoiceOver** (A, unticked): the scene's settings read *Clima*, *Efeito* and *Intensidade* with their choices; the scene says *Clima de “Cripta”: chuva, forte.*; the video card is read by its name.

## The real-app test's fixes (2026-11-21)

Built with unit tests and the server's canaries; the end-to-end specs are written, not run on the Mac. What only a device or a person shows (each A, unticked):

1. **The video by the scene's address, the server deployed first**: the Mac app as the game master, a phone and the Windows app as players. A new video scene starts covered; *Revelar tudo*: the phone plays it at once, no reload; the phone's tree and its offline copy never list the video. The Windows app (a server's folder) plays it too.
2. **The Mac app plays a video map** (I3): local and a server's folder, loops without a gap, never stuck on its first frame; a 400 MB video too.
3. **The player's map after Trazer todos** (I2): on the phone and the browser, *Carregando o mapa…* shows a moment and the map fills without a reload.
4. **A reader's strokes and the game master's** (I4, M4): the reader's first quick stroke saved; the game master's strokes in a fogged scene reach her live, covered and revealed.
5. **Cursors and marks** (UX 7, UX 8): a still cursor's name fades after 2 s; one's own second device's cursor is not drawn; the target marks' initials read in the light and the dark theme, on a light and a dark map.
6. **The empty board's menu in Tokens** (UX 6): *Colar* on the Mac app (WKWebView's clipboard), the Windows app and Chrome: what was copied in Desenho pasted where the click was, and not left selected; refused, the line says to use the keys; with a picture or nothing copied, *Nada para colar…*. On the Mac app, note whether WebKit shows its own small *Paste* bubble first (reading the clipboard asks for it there; review of 2026-11-22, M8).

## The real-app retest's fixes (2026-11-22)

Built with unit tests and the harness's end-to-end specs (run in Docker); what only a device or a person shows (each A, unticked):

1. **A revealed video map at the players** (N1): the Mac app as the game master reveals a video scene whole; the browser and the phone as players see the video moving over the whole map, not the grid on paper.
2. **A change of scene by the chip** (N2), the server as it is deployed: a player picks another scene on her chip; *Carregando o mapa…* shows a moment, then the map fills without a reload.
3. **The mode rail after the grid aligner, in the Mac app** (N3): **Grade…** on a scene, then **Cancelar**; again, then **Pronto**; again, then **Esc**: the rail is back each time at once, without showing another tab.
4. **A right click on a video card in the Mac app** (N4): a video card selected in Desenho, playing; a right click opens Verso's board menu with **Fazer uma cena**, never *Reload / Inspect Element / AutoFill*.
5. **The Mac's synced copy of a table** (N5): quit the app with a synced folder that is a server's table open; start it again: the **Mesa** panel shows the table (messages, rolls), never *Tornar esta pasta uma mesa*, also when the server is reached a few seconds after the window opens.
6. **Escape in the settings' empty search, in the Mac app** (the retest's minor): Settings opened over a board, the search field focused and empty; **Esc** closes them. Not reproduced in the harness (WebKit and Chromium close them, `e2e/settings.spec.mjs`), so only the Mac app can show it; the scene chip no longer lies over the settings. Read again on 2026-11-22: the search field's Escape closes them itself (its own `keydown`, `dialogs/settings.ts`), with nothing WebKit-only found in the path; during that retest macOS's Downloads prompt (fixed above, item 7) stood on screen from the start and took clicks and keys meant for Verso, so try it with no system prompt up, the window clicked once first.
7. **No privacy prompt at a start, in the Mac app** (the retest's minor): a folder in `~/Downloads` opened once and served in part (Settings › Serve, some of its folders ticked), Downloads' permission for Verso reset (`tccutil reset SystemPolicyDownloadsFolder com.versomd.app.beta`); quit, start the app with a folder in Documents restored: no *would like to access files in your Downloads folder* until that folder is opened (or Settings › Serve is shown, which reads it). Then open a note of Documents by a double-click in Finder: still no prompt.
8. **A video map with the window behind another app, in the Mac app** (the retest's minor, shots 52–53): a board with a video map playing; bring another app (Calendar) to the front over part of Verso's window, then over all of it, and look at Verso (Mission Control or a window-only screenshot): the video map stays drawn (paused is fine, its last frame); back in front, it plays again.
9. **The rail as one tab, in the Mac app** (the maintainer's request of 2026-11-22): a board with a scene, light and dark theme, each mode with tools chosen (the last, Som, too): the chosen button and its column read as one tab, no line between, nothing left unjoined at the rail's top corner, and with Som one straight line along the rail's bottom, no step; Tab shows the focus ring. On the phone, the row of tools on the bar.
10. **The 3D dice lit as Rolai's, on a real GPU** (the maintainer's request of 2026-11-22, ADR 0101): the same style (yellow `#f2d544` on plastic, then the Obsidiana preset in metal) rolled in the Mac app and in Rolai's full quality, side by side, light and dark theme: the bodies, the shading of the flanks and the shadows look alike, and the face turned up reads, never washed out. The harness measured it on CPU renderers only.
11. **Many 3D rolls in one window, in the Mac app** (2026-11-22): 3D dice on, about thirty rolls in one window (some from another person at the table, the theme changed in between): every throw draws its dice, and the log and Safari's Web Inspector console say nothing of WebGL contexts.
12. **A player on a dark board before the game master, on the Android phone** (the real-phone test of 2026-11-22): the game master off the board; a player who only reads the folder opens a dark scene with token vision, her token carrying a torch: the torch's light around her token, the map it shows. She moves her token a cell by a drag: the board stays whole and her light follows. Then the game master opens the board on the Mac: her token where she put it; he moves a card and the board's file still has every card. Level: A.
13. **Token plates on a real phone at a UniVerso table** (the maintainer's Android, 2026-11-22): as player Ana with Bia one cell above her, then beside and diagonal: nothing of Bia (her name, any bar) is drawn over Ana's token, Ana's own plate stays under her with her *PV*, and Bia shows her name alone. The server that stops serving other players' hit points is another change; this one is the window's.

## Tokens smaller than one cell (lesson 20, ADR 0121, the decision of 2026-11-26)

Built with unit tests, the server's tests and the harness's end-to-end specs (run in Docker); what only a device or a person shows (each A, unticked):

1. **Four ½ tokens in one cell on a real phone** (the Android app and the Mac app at a UniVerso table): drag four tokens of ½ into one square with a finger; each sits in its own quarter, and the HUD's − and + reach ¼ and 8.
2. **An older build reads a ½ token** (the last released beta, or Obsidian): open a board whose token says `"size": 0.5`; it shows at one cell and the file is not rewritten on opening (its bytes unchanged).
3. **A ¼ token's face at 50 %, 100 % and 400 % in the Mac app**: its ring, initials or picture and its selected square legible; no name strip at any zoom.

## The fixes of the bug hunt over Atlas VTT's fixed bugs (2026-12-03)

Built with unit tests, the server's tests and the harness's end-to-end specs (run in Docker); what only a device or a person shows (each A, unticked):

1. **Table sound after an iPhone's lock screen** (Safari, web): join a table as a player with the dice's sound and the chime off; while the game master plays music, lock the phone for 30 s, unlock: *Hear the table* shows, or a tap anywhere brings the music back.
2. **The board after a GPU reset, in the Windows app (WebView2) and on the Android phone**: a scene open and zoomed out, its map, painted fog and lights showing; on Windows open DevTools and visit `chrome://gpucrash` (on Android, force a GPU process crash): the map, the fog and the light come back by themselves, without reopening the board.
3. **A big map on the phone** (the Android app at a UniVerso table, as a player): a scene whose map is a JPEG of about 16000 × 9000 px: the map shows, whole and in its place, and the app does not close; the board stays responsive while panning.
4. **A quick flick of a token on a real touch screen** (the Android app, Jogar): flick a token two cells and let go mid-motion: it lands on the cell where the finger left the glass, not one short.
5. **The board's weight over a session, in the Mac app**: open three scenes with large maps one after another, then close the board: Activity Monitor's memory for Verso's web content falls back near where it was before the board opened.

## The fixes of the review of 2026-12-06 (2026-12-06)

Built with unit tests, the server's tests and the harness's end-to-end specs (run in Docker); what only a device or a person shows (each A, unticked):

1. **Positional sound after an iPhone's first tap** (Safari, web): join a table as a player with her token about 25 ft from a scene's waterfall source, the page not touched yet; tap once: the waterfall is faint, not at full volume, and the *Ambiente* slider changes it.
2. **The fog and the vision after a GPU reset, in the Windows app (WebView2) and on the Android phone**: open a scene with fog as a player (and, as GM, one with vision); on Windows open DevTools and visit `chrome://gpucrash` (or `edge://gpucrash` beside WebView2; on Android force a GPU process crash from Chromium): the fog, the explored shading, the sight outline and the token view come back by themselves within a moment, and meanwhile the player's scene is drawn covered, never bare.
3. **The sound handed over between the app's windows, on macOS (WKWebView), Windows (WebView2) and Linux (WebKitGTK)**: open the same folder in two windows at one table, play a track: only the first window plays; *Som aqui* in the second moves the sound there; close the window that sounds: the other plays on by itself within a moment. Roll a die in the window that does not sound: its dice sound there, once. The unit tests cover the rule and a real BroadcastChannel in Node, not the hosts' windows.
4. **A playlist's track length on an iPad and an iPhone without a tap** (Safari, web, as GM): play a two-track playlist as a scene's ambience, without tapping the page after it loaded and then looking at another scene before the first track ends: the second track follows and the list ends at its end, as on a computer. A broken or OGG file (Safari does not play OGG) is skipped with its name in the status line.
5. **A scene's sound waiting for a tap, on an iPhone** (Safari, web): a player opens the table in a fresh tab, or comes back from the lock screen, while the GM plays only a scene's ambience: the table's strip shows *Ouvir a mesa*; a tap starts the sound.
6. **A big map and the window's width on an iPad** (Safari, web, as a player at a table with four large maps): the board gets the phone's memory limits (the map canvas's `data-map-mb` stays at or under 192) and the page does not reload; rotating the iPad and a split screen never blank the board.
7. **A held arrow key over a real connection** (the Android app on a phone's hotspot, or the web through the internet link, as a player): hold → to walk the token down a corridor and let go beside a door: it stops on that cell or the next, never several cells later.
8. **A 12,000 × 12,000 fogged map in the Mac app, and in the Linux app** (as GM of a server table, fog painted over part of it): the picture is either cut into tiles and ends on *Mapa pronto para os jogadores*, or the Névoa bar says it is more than this device opens at once, naming its size; the player is never served a blank map. WebKit decodes 134 megapixels and more blank, so the Linux app (WebKitGTK) is the one expected to refuse; the Mac app's WKWebView must be seen, not assumed. On the Windows app, or in Chrome or Edge, a picture up to 16,384 px on a side is cut.
9. **The 8,192 px limit on a phone or tablet** (the Android app or Safari on an iPad, as GM): a fogged map of 9,000 × 6,000 px is refused once, with its size and 8,192 named in the fog's bar and the status line, and no stroke downloads it again; a picture of 8,192 px or less is cut as before.
10. **The board's read-only banner when the server restarts, in a browser and on the phone** (as GM on a server folder, a board with a scene and a token open): restart the server (or cut the network for more than two minutes): the banner appears over the board, drawing, moving, deleting, pasting and ⌘Z change nothing and make the banner pulse; when the server is back the banner goes by itself and the board is editable. No automated end-to-end test covers it yet (no e2e-server spec drops a board's link); only the unit tests `test/boardDown.test.mjs` and `test/lostCopy.test.mjs` do.
11. **The window's top row in the real Mac app** (the maintainer's decision of 2026-12-06): the left group (the files button and the ‹ › pill) sits on the line of the system's three buttons (their centre 15.5 px down), the pill 4 px or more from the window's top edge (2026-12-23), and is never overlapped by them, nor are they by the toggle or the arrows, with the tree open or closed; the empty parts of the top row still drag the window and a double click on them maximizes it; in full screen the group moves to the corner the buttons left. The right panel's button at the top-right is whole, with the Table's count on it.
12. **The same top row on Windows and Linux** (the app's own frame): the files button and the arrows after the left edge, the right panel's button left of minimize, maximize and close, never under them; dragging by the row's empty parts, a double click maximizing, snapping to an edge and Win+arrows (Super+arrows on GNOME and KDE) work as before.
13. **The top row on an iPad** (coarse pointer): its buttons, the arrows in their pill too, are 44 px and a finger reaches each.
14. **A cropped map with no fog reaching a player only as its crop** (the Mac app as GM of a server table, a phone as the player): a scene whose map is a large picture (12,000 × 9,000) cropped to a quarter: the GM's computer prepares the crop's tiles (the limit is the whole picture's: it decodes it whole), and the player's phone shows only the quarter, its file neither among her files nor opened by its address; a turned cropped map shows nothing and says so in the fog's bar.
15. **Back in a real phone's browser** (Chrome on Android, Safari on an iPhone, the edge swipe included), as a player at a table: with a sheet over the map, Back closes and returns inside Verso and never lands on the used invitation. The harness only calls `history.back()`.
16. **A connection that dies without closing** (airplane mode, or a firewall rule, on one player's device): the board says it has no connection within seconds, the others' list drops the person in about a minute, and the device comes back by itself.
17. **Quotes and hyphens as typed, on a Mac** (System Settings › Keyboard › Input Sources › *Use smart quotes and dashes* on; the Mac app, then Safari on a server): in a note, select a word, type `"` and go on writing: `"word"` stays straight; `---` stays three hyphens; the same in the table's chat (the app). In the app, right click over the text › *Substitutions* › *Smart Quotes* turns the change on, and it is still on after the app starts again.
18. **The calendar on a real phone** (the Android app, then Safari on an iPhone; lesson 12, ADR 0127): the form's day and hour open the system's own pickers; an empty one says *dia* or *hora* inside the box, and nothing of the system's is written over it; holding an event and dragging it to another day works, and a quick swipe still scrolls.
19. **The calendar with VoiceOver** (the Mac app): the grid says the month and how its keys work, each day says its date and how many events it has, and the list under the picked day reads each event with its hour.
20. **A private calendar of Google's and of Outlook's** (the Mac app, then Windows, Linux with a keyring and the Android app; lesson 12, ADR 0127 item 8): paste the secret address, see the events at their local hours, close the app and open it: they are read again with nothing asked. *Parar de ler…*: the address is gone from the system's keychain (*Acesso às Chaves* on the Mac, *Credential Manager* on Windows). On a Linux with no keyring, the box says the address could not be kept.
