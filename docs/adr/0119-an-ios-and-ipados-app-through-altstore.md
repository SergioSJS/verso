# ADR 0119 — An iOS and iPadOS app from the same core and UI, first through AltStore

- Date: 2026-11-10
- Source: the maintainer, in session on 2026-11-10: *"no Brasil foi liberado
  o AltStore, então daria para disponibilizar ali. Só que [isso é] no
  iPhone; para iPad teria que usar o AltStore Classic para poder fazer
  instalações em iPads. Eu acho que é um caminho inicial que a gente pode
  seguir. Qualquer coisa depois a gente vê de conseguir financiamento da
  comunidade pra aparecer na loja oficial. Elabore esse ADR pra versão iOS e
  considere esses dois fluxos. Eu não tenho iPhone pra gente testar, então a
  gente vai ter que testar no iPad. Considere a geração do .ipa. É bem
  provável que a gente tenha que hospedar alguma coisa, um JSON. Pesquise o
  que precisa fazer."* (AltStore was opened up in Brazil, so we could offer
  it there — but on the iPhone; for the iPad we would have to use AltStore
  Classic to install on iPads. I think it is a first path we can take; later
  we may get community funding to appear in the official store. Write this
  ADR for the iOS version and consider both flows. I have no iPhone to test,
  so we will test on the iPad. Consider how the .ipa is made. We will likely
  have to host something, a JSON. Research what has to be done.) The
  external facts are from the pages linked where they are used, read on
  2026-11-10; the build facts from a reading of the code at `c2940cfb6`
  (now on `feat/app-server`).
- Revisions: 2026-11-12 — the maintainer answers part of item 10 (decisions
  doc of 2026-11-12, his recommendations left marked, with his laptop's
  policy pasted for B5); recorded in the table's rows and in Status.
- Revisions: 2026-11-12 — tao patched to the upstream revision with the
  iOS scene fix (*"vamos de recomendado"*), the release `.ipa`.
- Revisions: 2026-11-12 — Phase 0 on his iPad ("Phase 0 on the
  maintainer's iPad"); B12/A2's serving after a lock built; *"bora"*: a
  start soon after iOS ended the app while serving serves again (0117 D12
  amended for iOS).
- Revisions: 2026-11-13 — A5 and B11 decided by the maintainer, in
  session: *"a5 - Sim devem aparecer"* (A5: yes, they must show) and *"só
  brasil por enquanto, a gente documenta isso na landing page"* (Brazil only
  for now; we document it on the landing page). Recorded in their rows and
  in Status.
- Revisions: 2026-11-12 — the maintainer accepts the recommendations of
  Phase 0 in the Simulator: *"sobre ios, aceito as recomendações"* (on
  iOS, I accept the recommendations); A13–A18 decided in their rows, the
  build after them in "Phase 0 as built so far".
- Revisions: 2026-11-12 — Phase 0 begun in the iOS Simulator ("Phase 0 as
  built so far", after §11); A13's row gets a recommendation; the minimum
  iOS 16.0 is recorded as Proposed.
- Revisions: 2026-11-10 — Fable reading
  ([review](../review/2026-11-10-adr-0119-ios.md)): 0 BLOCKING, 10 IMPORTANT,
  10 MINOR, every code claim held; applied the same day: §8's product rows
  carried from 0118 are Proposed and asked in §10 (I1); 2.5.2 quoted whole
  (I2); the privacy manifest moves to Phase 2 (I3); the iOS differences
  cross as capabilities, and `platform.ts` is listed (I4); the source's
  permissions rule (I5); the Phase 0 numbers cite 0118 (I6); the
  user-visible duties in Phase 1 (I7); each acceptance says how it is
  checked (I8); A2 split into three (I9); what he will be asked for (I10);
  M1–M10.
- Related: [0118](0118-a-native-android-app-from-the-same-core-and-ui.md)
  (the Android app: the seam `Host::Mobile`, the `cfg(mobile)` gates, the
  private folder, the phases this ADR copies),
  [0117](0117-this-app-is-a-universo-server.md) (this app is a UniVerso;
  `cloudflared`), [0073](0073-self-hosted-server-first.md) items 8 and 12 and
  0073.ipad, [0022](0022-target-platforms-macos-first.md) (iOS a target),
  [0023](0023-stack-core-and-editor.md) (Tauri v2, desktop and mobile),
  [0026](0026-core-ui-contract-inviolable-rules.md) rule 4,
  [0027](0027-runtime-capabilities.md), [0043](0043-placeholder-guard.md),
  [0044](0044-verso-fs-semantics.md), [0055](0055-in-app-updater.md),
  [0076](0076-the-window-on-every-screen.md) (phone layout), [0104](0104-external-cloud-storage-transports-and-quotas.md)
  (keys in the keyring), [0051](0051-development-flow-and-releases.md),
  [0009](0009-external-constraints.md).
- Status in the briefing: §9 "Target platforms: macOS, Windows, Linux, iOS,
  Android" `DECIDED`; "Initial mobile: web client (PWA)" `DECIDED` — a
  native client beside the PWA, as 0118. §4 lists the iOS constraints
  (document picker and security-scoped bookmarks; no watcher; restricted
  background).

## Context

0118 (2026-11-08) started a native Android app from `app/src-tauri` and
`app/ui`, and said *"the iPad stays in the browser"* (0118 item 1, after
0073.ipad of 2026-10-21: *"it stays in the browser until there is a concrete
complaint"*). The maintainer now asks for the iOS version. He owns an iPad,
no iPhone. 0118's seam serves iOS too: `Host::Mobile` and the off list are
under Tauri's `cfg(mobile)` (`app/src-tauri/src/mobile.rs`), which covers
iOS; Android's own setup is under `cfg(target_os = "android")`
(`src/android.rs`).

Apple's rules in Brazil since 2026-06-18 (CADE settlement):
[Apple Newsroom](https://www.apple.com/newsroom/2026/06/apple-announces-changes-to-ios-in-brazil/),
[App distribution in Brazil](https://developer.apple.com/support/app-distribution-in-brazil),
[Tecnoblog](https://tecnoblog.net/noticias/apple-muda-ios-no-brasil-apos-acordo-com-orgao-regulador/).
Alternative marketplaces for iOS 26.5+; their apps are notarized by Apple
(*"a baseline review that applies to all apps, regardless of their
distribution channel"*); the developer needs the paid Apple Developer Program
and the current agreement accepted by the Account Holder (members of
2026-06-18 had until 2026-07-06; a new member accepts it at enrolment); the
5% Core Technology Commission is on sales only — *"Developers that do not
sell digital goods and services will continue not to pay Apple any
commissions or fees"* (Newsroom). The Brazil pages speak of iOS only; the
[marketplace page](https://developer.apple.com/support/alternative-app-marketplace-br/)
names iPadOS only in an operator's eligibility criterion. Direct
distribution from a developer's own website is **not described** for
Brazil, while the [EU page](https://developer.apple.com/support/dma-and-apps-in-the-eu/)
says *"users in the EU can install notarized iOS and iPadOS apps from
alternative app marketplaces or directly from an authorized developer's
website."*

## Decision

### 1. An iOS and iPadOS app, from 0118's build `[DECIDED 2026-11-10]`

*"Elabore esse ADR pra versão iOS."* Tauri 2 iOS from the same Rust core and
`app/ui` in WKWebView, as 0118 item 2. This moves 0073.ipad and 0118 item
1's *"the iPad stays in the browser"*; the PWA stays beside it.

### 2. Two first flows; the App Store later `[DECIDED 2026-11-10]`

1. **iPhone: AltStore PAL**, in Brazil.
2. **iPad: AltStore Classic**, sideloaded, from a source JSON we host.
3. **The official App Store later**, perhaps with community funding
   (*"financiamento da comunidade"*); how is `[OPEN]` (B9).

### 3. Tested on his iPad `[DECIDED 2026-11-10]`

*"A gente vai ter que testar no iPad."* AltStore PAL needs an iPhone in
Brazil on iOS 26.5+, so the maintainer cannot verify flow 2.1 himself (B4).
How the iPhone's layout is checked without one is A10.

### 4. The two flows, as they are (`Constraint`)

| | AltStore PAL (2.1) | AltStore Classic (2.2) |
|---|---|---|
| Where | EU, Japan, Brazil only ([PAL v. Classic](https://faq.altstore.io/altstore-pal-v.-altstore-classic.md)); in Brazil: physically there, Safari, a Brazilian App Store account, iOS 26.5+ ([9to5Mac, 2026-06-18](https://9to5mac.com/2026/06/18/altstore-pal-now-available-in-brazil-as-apple-flips-the-switch-on-alternative-marketplaces/)) | Worldwide |
| iPad | Not stated for Brazil by Apple or AltStore; PAL fixed iPad icon bugs ([release notes](https://faq.altstore.io/release-notes/altstore-pal.md) 2.2, 2.3.1), the EU covers iPadOS | iPhone or iPad ([install, macOS](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos.md)) |
| Developer account | Paid Apple Developer Program ([Distribute with PAL](https://faq.altstore.io/developers/distribute-with-altstore-pal.md)) | None: *"distribute apps for free without a paid Apple Developer account"* ([Distribute with Classic](https://faq.altstore.io/developers/distribute-with-altstore-classic.md)) |
| Review | Apple notarization | None: *"Installs any .ipa file"* |
| What we ship | Apple's Alternative Distribution Package (ADP), hosted unchanged | An `.ipa` |
| On the device | No expiry, no app limit, no computer | The user's Apple ID signs it: 7-day expiry, 3 apps per device, 3 devices, 10 App IDs ([Apple, personal team](https://developer.apple.com/support/compare-memberships); [App IDs](https://faq.altstore.io/altstore-classic/app-ids.md)); AltServer (macOS 11+ or Windows) on the same Wi-Fi refreshes during the week ([AltServer](https://faq.altstore.io/altstore-classic/altserver.md)); Developer Mode on iOS 16+ |
| Fees | AltStore 0%; Apple 5% on sales only ([Fees](https://faq.altstore.io/developers/fees.md)); Verso sells nothing | AltStore 0%; Apple none |

SideStore ([sidestore.io](https://sidestore.io)) refreshes without a
computer after setup; mentioned only, not weighed.

### 5. What the developer does (facts)

**PAL** ([Distribute with PAL](https://faq.altstore.io/developers/distribute-with-altstore-pal.md),
[REST API](https://faq.altstore.io/developers/rest-api.md),
[App Store Connect](https://developer.apple.com/help/app-store-connect/managing-alternative-distribution/manage-distribution-on-an-alternative-app-marketplace/)):
`POST https://api.altstore.io/register` with the Developer ID → a token;
App Store Connect › Users and Access › Integrations › Marketplace › add the
token, choose the apps, "send notifications"; App Review › Review Type ›
**Notarization**; download the ADP (`GET https://api.altstore.io/adps/<id>`)
and host it **unchanged** (directory tree, hashes, `manifest.json` byte for
byte); the source's `downloadURL` is the ADP's `manifest.json`, and the app
needs `marketplaceID`. AltStore PAL's [app guidelines](https://faq.altstore.io/developers/app-guidelines.md):
Apple's notarization guidelines, honest metadata, legal and IP rights.

**Classic**: host the `.ipa` and a source JSON ([Make a Source](https://faq.altstore.io/developers/make-a-source.md)).
Required: `name`, `apps[]` (`name`, `bundleIdentifier`, `developerName`,
`localizedDescription`, `iconURL`, `versions[]` — `version` =
`CFBundleShortVersionString`, `buildVersion` = `CFBundleVersion`, `date`
ISO 8601, `downloadURL`, `size` in bytes — and `appPermissions` with
`entitlements` and `privacy`); `nsfw` is not marked optional; the format has
**no checksum field**. iPad screenshots need `width`/`height`;
`fediUsername` (source) and `marketplaceID` (app; *"Not required for
non-notarized apps distributed with AltStore Classic"*) are unmarked too.
*"AltStore requires that sources list **all** entitlements and privacy
permissions for every app"* and *"will refuse to install any app whose
permissions do not match"*: the release step reads both lists from the built
`.ipa` (its entitlements and every `…UsageDescription` key of its
`Info.plist`), never typed by hand. Whether one source can carry both the
Classic `.ipa` and the PAL package of the same app is to be observed. The
texts below are English only, for a Brazilian audience: both languages in
one text, or one source per language, is part of Phase 1 (I7). A minimal
source for Verso (Proposed; URLs per B3; the permissions are placeholders
until a build fills them):

```json
{
  "name": "Verso",
  "subtitle": "Markdown notes, boards and the table",
  "website": "https://versomd.com",
  "iconURL": "https://versomd.com/altstore/icon.png",
  "nsfw": false,
  "apps": [{
    "name": "Verso",
    "bundleIdentifier": "com.versomd.app",
    "developerName": "Sérgio J. Sousa",
    "localizedDescription": "Notes in Markdown, compatible with Obsidian.",
    "iconURL": "https://versomd.com/altstore/icon.png",
    "category": "utilities",
    "screenshots": { "ipad": [{ "imageURL": "https://versomd.com/altstore/ipad-1.png", "width": 2064, "height": 2752 }] },
    "versions": [{
      "version": "0.8.5",
      "buildVersion": "1",
      "date": "2026-11-10",
      "downloadURL": "https://<B3>/Verso-0.8.5.ipa",
      "size": 0,
      "minOSVersion": "16.0"
    }],
    "appPermissions": {
      "entitlements": [],
      "privacy": { "NSLocalNetworkUsageDescription": "Verso finds and reaches your Verso servers on this network." }
    }
  }],
  "news": []
}
```

### 6. Hosting (facts; the choice is B3)

- This repository is **private** (`gh repo view`: `PRIVATE`), and the
  updater reads its releases (`UPDATE_REPO = "SergioSJS/verso"`,
  `update.rs` 68): an AltStore on a stranger's iPad cannot download a
  private release's asset.
- `versomd.com` is Cloudflare Pages: *"The maximum file size for a single
  Cloudflare Pages site asset is 25 MiB"* ([limits](https://developers.cloudflare.com/pages/platform/limits/)).
  The source JSON, icon and screenshots fit; an `.ipa` likely does not (the
  Android debug APK was 222 MB: 0118 item 9, Phase 0 measured).
- GitHub release assets: *"under 2 GiB"* each ([about releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)).
- Recommended (not decided): the source JSON on `versomd.com/altstore/`;
  the `.ipa` and the ADP on a public host — a public releases-only GitHub
  repository or Cloudflare R2; the SHA-256 of each `.ipa` published beside
  it, since the source carries none.

### 7. Building the `.ipa` (facts, then Proposed)

- Tauri: *"iOS development requires Xcode and is only available on macOS"*;
  `rustup target add aarch64-apple-ios x86_64-apple-ios aarch64-apple-ios-sim`;
  `brew install cocoapods` ([prerequisites](https://v2.tauri.app/start/prerequisites/)).
  Xcode 27.2 is now installed on this Mac (`xcodebuild -version`); the iOS
  Rust targets are not.
- `crate-type = ["staticlib", "cdylib", "rlib"]` for mobile
  ([migration guide](https://v2.tauri.app/start/migrate/from-tauri-1/));
  0118 added `cdylib` only (`app/src-tauri/Cargo.toml` 15). The
  `#[tauri::mobile_entry_point]` exists (`lib.rs` ~1102).
- `tauri ios build` (the repository pins `@tauri-apps/cli` 2.11.5; read in
  the [2.11.1 source](https://docs.rs/crate/tauri-cli/2.11.1/source/src/mobile/ios/build.rs)):
  `--export-method app-store-connect | release-testing | debugging` (Tauri's
  "ad hoc" is `release-testing`), `--no-sign` (zips the archived `.app` into
  an `.ipa` without Xcode's export), `--archive-only`, `--build-number`; the
  last three are in the source, not in the
  [CLI reference](https://v2.tauri.app/reference/cli/). The IPA lands in
  `src-tauri/gen/apple/build/arm64/<app>.ipa` ([App Store](https://v2.tauri.app/distribute/app-store/)).
  Signing: Xcode's account by default; `IOS_CERTIFICATE`,
  `IOS_CERTIFICATE_PASSWORD`, `IOS_MOBILE_PROVISION` for manual; debugging
  uses an Apple Development certificate, App Store Connect and ad hoc an
  Apple Distribution one ([iOS signing](https://v2.tauri.app/distribute/sign/ios/)).
  Tauri's page says *"Code signing on iOS requires enrolling to the Apple
  Developer program"*; Phase 0's Personal Team route below is Xcode's, not
  documented by Tauri — a failure there is to be expected, not a surprise.
- Per flow (Proposed): **Phase 0** — Xcode's *Personal Team* with his
  personal Apple ID, installed on the iPad over USB (7-day profile, 3 apps);
  **Classic** — an unsigned `.ipa` (`--no-sign`) that AltStore signs with
  the user's Apple ID, or a development-signed one (A9); **PAL** — an Apple
  Distribution build uploaded to App Store Connect for notarization.
- **This Mac** is a Globo work machine whose macOS login uses a work Apple
  ID. Xcode › Settings › Accounts holds its own accounts, separate from the
  login; certificates go to the login keychain. Whether the company's device
  policy (MDM) allows a personal Apple ID in Xcode, a personal device over
  USB and AltServer is `[OPEN]` (B5); none of it is checked here.
- **What he will be asked for**, in the order he meets it (items marked *
  are from knowledge, not a page read on 2026-11-10):
  1. Disk: Xcode's iOS platform (several GB) and iOS artifacts in
     `target/`; `df` before Phase 0, floor 40 GB.
  2. Xcode with his personal Apple ID on this Mac creates a signing
     certificate in the login keychain and registers the iPad to that
     account's Personal Team (B5).
  3. The Personal Team's id lands in the generated Xcode project; with
     `gen/apple` in the repository it must come from the environment, not
     be committed (A11).*
  4. The first build registers `com.versomd.app` to the Personal Team
     (§9).*
  5. On the iPad: Developer Mode (a restart), trusting the developer in
     Settings, and for Classic the Apple ID's password typed into AltServer
     ([install, macOS](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos.md));
     which Apple ID signs is B10.
  6. The Developer Program (B1): US$99 is the US price, the price in reais
     is not given; enrolment asks for identity verification* and two-factor
     authentication; the name shown is his legal name (B2).
  7. Phase 2: an app record in App Store Connect; whether the name "Verso"
     is free there is unknown (A12).*
  8. PAL also serves the EU and Japan; the EU asks a developer for trader
     details* (B11).
- **CI later**: a macOS runner bills 10× a Linux minute on GitHub
  Actions; local builds until a release flow is decided. An `.ipa` is
  not bit-reproducible (signature, timestamps): the release records the
  commit and the SHA-256.

### 8. iOS against 0118 (each checked)

| 0118 | iOS |
|---|---|
| Android System WebView | **WKWebView**, the macOS app's engine (App Review [guidelines](https://developer.apple.com/app-store/review/guidelines/), cited below by number) |
| Memory: 460 MB idle, 670 MB with a board, on the POCO (0118 item 9, Phase 0 measured; target 400) | iOS ends an app past an undocumented per-device limit (jetsam); `os_proc_available_memory` tells it; the [increased-memory-limit](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.kernel.increased-memory-limit) entitlement helps *"on supported devices"*. A risk until Phase 0 measures the iPad (A1) |
| Foreground service keeps the server (3.2) | **None.** In the background the app has *"five seconds"*, more with `beginBackgroundTask`, then is suspended ([UIKit](https://developer.apple.com/documentation/uikit/extending-your-app-s-background-execution-time)); background modes only *"for their intended purposes: VoIP, audio playback, location…"* (2.5.4). An iOS app that serves does so **only while Verso is on screen**. Whether the iPad serves at all is B12 (Proposed: yes, on screen); the screen lock, listening again after a suspension and a sync left mid-way are A2a–c |
| `cloudflared` bundled as an executable (3.3) | Not as an executable: an iOS app does not start other programs (no source read; to be observed in Phase 0). Guideline 2.5.2 forbids apps that *"download, install, or execute code which introduces or changes features or functionality of the app, including other apps"* — code that arrives or changes the app; it would not forbid a linked, signed library (A3's route). Proposed: the internet link off on iOS in v1 (A3) |
| mDNS with a `MulticastLock` (3.1) | Local Network privacy: `NSLocalNetworkUsageDescription`, `NSBonjourServices`; *"Listening for and accepting incoming TCP connections"* needs no access, sending UDP multicast does and needs the [multicast entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.networking.multicast), *"permission from Apple"* ([TN3179](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy)). `mdns-sd` (`crates/verso-server/Cargo.toml` 103) sends raw multicast: without the entitlement (believed unavailable to a free Apple ID; to be observed) pairing is by QR/address only (A4). Registering a named service listed in `NSBonjourServices` through Apple's API needs local-network access but not the entitlement (TN3179) |
| Private folder, POSIX (4.1) | Proposed (B13): the same in the app's container; `UIFileSharingEnabled` + `LSSupportsOpeningDocumentsInPlace` would show its `Documents` in Files (A5). No watcher for outside changes (briefing §4) |
| SAF folder deferred (4.3) | A picked folder or iCloud Drive needs the document picker and security-scoped bookmarks (briefing §4; 0026 rule 4, 0044 still open); the placeholder guard (0043) exists. Proposed (B13): deferred as on Android |
| Keyring's Android store | `keyring` 4.2's `apple-native-keyring-store` has iOS's *"protected data"* store ([docs](https://docs.rs/apple-native-keyring-store/latest/apple_native_keyring_store/)) |
| TLS via the platform verifier with JNI init | `rustls-platform-verifier` uses iOS `Security.framework`; *"no setup"* except on Android ([docs](https://docs.rs/rustls-platform-verifier/latest/rustls_platform_verifier/)); today it is an Android-only dependency |
| Off list (0118 item 5) | Proposed (B14): the same, already by `cfg(mobile)`; the updater stays off (AltStore and the stores update). Android keeps an updater on a sideloaded APK (0118 item 5, decided 2026-11-10); on iOS the AltStore source is that updater |
| Auto Backup off (A9) | iCloud backup of the container: `[OPEN]` (A6) |
| Privacy manifest | `PrivacyInfo.xcprivacy` with required-reason APIs; uploads without one are *"not accepted by App Store Connect"* ([required reason API](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api)). PAL's build goes through that upload (*"You will still submit apps through App Store Connect"*, [Distribute with PAL](https://faq.altstore.io/developers/distribute-with-altstore-pal.md)), so Phase 2 expects it, with an app record and its questions (export compliance, age rating) — to be confirmed at the first upload |
| App Store later | Account deletion in the app when accounts are made in it (5.1.1(v), read through a summary, not verbatim) |

*2026-11-15 — 0118 item 4.2 (a window on a UniVerso folder) holds on iOS
as revised that day (the maintainer's decision, as relayed: *"On ALL apps (desktop, Android, iOS): picking a UniVerso folder downloads the whole folder into a local folder, binds it to the server folder with the existing sync engine (ADR 0079), and opens the local copy. Offline, the local copy opens; sync resumes when the network returns."*):
picking a UniVerso's folder makes a copy in the app's **Documents** — the
one place, so the question only says it and the size — beside
`Documents/Verso`, which Files shows under *On My iPad › Verso*, synced
by 0079 and opening offline; the window on the server stays the second
choice, online only. The host takes `Documents` from Tauri's
`document_dir` as `ios.rs` does for its own folder; a copy there opens as
any folder of the app. Not built in then: following a copy after an
install moves the container (the sync's state and the last folder were kept
by the folder's path, as for `Documents/Verso`). Built 2026-12-23, after it
was seen on the maintainer's iPad: an update left the copy out of the list
and its sync stopped in silence. A folder's key leaves the install's name
out of its path, and a path written down is followed into the container of
now (`crates/verso-core/src/installs.rs`). What an install before this one
kept under the old key is neither carried over nor offered: *Open here*
makes the copy anew beside the old folder, and an edit that never went up
stays in the old one.*

### 9. What the build must change (the code at `c2940cfb6`, facts)

- Android's setup (configuration directory, log, the phone's folder) is
  `cfg(target_os = "android")` (`lib.rs` 44, 1232); iOS needs its own arm.
- The host's gates name `target_os = "macos"`, so iOS (`target_os = "ios"`)
  falls into the "other" arms: ~17 `cfg(not(any(…)))` sites, e.g.
  `remote.rs` 528 (opens a browser with `xdg-open`), `files.rs` 524–624,
  `cli.rs` 154 (the macOS bundled-CLI branch, Android excluded, iOS not),
  `dns.rs` 955, `audio_share/mod.rs`. Phase 0 lists the breaks as 0118 item
  7 did.
- `staticlib` in `crate-type`; the iOS Rust targets; `tauri ios init`
  (generates `gen/apple`, kept in the repository as `gen/android`).
- The bundle id `com.versomd.app` (0004) must be registered by one Apple
  team, and Phase 0's first build already claims it for the Personal Team;
  re-signing tools are reported to suffix it with the team id (no source
  read; to be observed, A9).
- **The iOS differences cross as capabilities.** iOS and Android answer the
  same `Host::Mobile` and the same `Can` list
  (`crates/verso-contract/src/capabilities.rs` 19–80), but differ here: the
  internet link (A3), the announcement on the network (A4), serving only on
  screen (A2). The host tells Android apart with `cfg!(target_os =
  "android")` (`tunnel/mod.rs` 861); the window must learn it from
  capabilities (0026 rule 2, 0027; 0118 A6), never the user agent — a
  contract change (bindings regenerated, the N/N-1 window). Which values is
  A13.
- `app/ui/src/platform.ts` 8: `MAC` is true on an iPhone or iPad, on
  purpose for the keys (⌘ is Mod with a keyboard); every other reader of
  `MAC` is checked for the iPad in Phase 0.
- TLS: `tokio-tungstenite` uses `rustls-tls-native-roots`
  (`app/src-tauri/Cargo.toml` 74) and the platform verifier is wired for
  Android only (`Cargo.toml` 180–190, `android.rs` 85).
- C dependencies cross-compile for iOS: vendored `openssl`
  (`crates/verso-server/Cargo.toml` 106), `opus`
  (`app/src-tauri/Cargo.toml` 128).
- The `std::process::Command` sites (`remote.rs` 522–534, `files.rs`,
  `tunnel/run.rs`) compile on iOS and fail when run: they are not build
  breaks, so Phase 0 lists them by reading.
- `tauri.conf.json` has no iOS section yet.

### 10. Still open `[OPEN]`

Questions for the maintainer (B) and for the build (A):

| # | Question | Recommendation (not decided) |
|---|---|---|
| B1 | Buy the Apple Developer Program (US$99 a year, [programs](https://developer.apple.com/programs/)) — needed for PAL, not for Classic or Phase 0 | **Decided 2026-11-12:** not now; bought when Phase 1 runs on the iPad (with B2) |
| B2 | Individual or organisation enrolment, and the name AltStore and Apple show | **Decided 2026-11-12:** individual, his name |
| B3 | Where the `.ipa`, the ADP and the source live | **Decided 2026-11-12:** the source JSON at `versomd.com/altstore/`; the `.ipa` in the same public place as the Android APKs (0118 item 9; a public releases-only repo or R2, not yet chosen) |
| B4 | Who checks PAL on an iPhone in Brazil on iOS 26.5+ | — |
| B5 | Whether his employer's policy allows Xcode with a personal Apple ID, the iPad over USB and AltServer on this Mac | **Decided 2026-11-12:** this Mac is his employer's (Thoughtworks); its policy, as he pasted it: the personal Apple ID **only in Xcode › Settings › Accounts**, never signed in to macOS, iCloud Drive off; building and testing allowed; no server open to the Internet on it; the Developer Program never expensed; infosec asked before publishing from it. Phase 0 and the AltServer refresh run here |
| B6 | Which iPad: model, RAM, iPadOS version | **Decided 2026-11-12:** iPad Pro 11-inch (4th generation, M2, 8 GB); the iPadOS version still to read on the device |
| B7 | Whether PAL accepts an app that serves on the LAN (notarization) — answered by Apple's review, not by the maintainer | Submit after Phase 1 |
| B8 | Whether iPadOS is reachable through PAL in Brazil — answered by AltStore or a test | Ask AltStore; observe |
| B9 | The App Store: funding, timing | After PAL |
| B10 | Which Apple ID signs the app on the iPad: his personal one, already on it, or one made for this | **Decided 2026-11-12:** his personal Apple ID, already on the iPad |
| B11 | PAL: Verso listed in Brazil only, or the EU and Japan too (the EU asks for trader details) | **Decided 2026-11-13:** Brazil only for now; the landing page says so (*"a gente documenta isso na landing page"*) — in the iOS install page, a vault note in both languages imported into the site's wiki (0058 points 16–18), when the iOS download is published |
| B12 | Whether the iPad is a server at all (0118 item 3 was the phone as a mini server) | **Decided 2026-11-12:** as recommended |
| B13 | Where the iPad's notes live in v1: the app's private folder (as Android, deleted with the app unless synced) or a picked folder / iCloud Drive | **Decided 2026-11-12:** as recommended |
| B14 | The same off list as Android (terminal, CLI, windows, audio capture…); the updater off, the AltStore source updating | **Decided 2026-11-12:** as recommended |
| B15 | A check of the distribution-signed build on his iPad with the paid account: TestFlight (nobody has weighed it yet) | — |
| A1 | Memory on the iPad with a board open; the increased-memory entitlement (a task: Phase 0 measures and records) | Recorded only in Phase 0; a pass number after |
| A2 | Whether serving only on screen is enough, and what the window says when iOS suspends it | Say it in the server's panel |
| A2a | Keep the screen awake while serving (the iPad locks after a few minutes and suspends the app; battery) | — |
| A2b | After a suspension the listening socket may be gone: the server listens again when the app returns, and what the window says | Listen again; say it |
| A2c | A sync in flight when the app leaves the screen (0118 item 6 is Android's): stop and resume, or `beginBackgroundTask` / scheduled background tasks | Stop and resume on return |
| A3 | `cloudflared` as a linked library (gomobile) or the link off on iOS | **Decided 2026-11-12:** as recommended (`cloudflared` off on iOS in v1) |
| A4 | mDNS: request the multicast entitlement (paid account) or announce through Apple's Bonjour API (`NSBonjourServices`) | **Decided 2026-11-12:** as recommended (QR/address in v1) |
| A5 | Show the private folder in Files | **Decided 2026-11-13:** yes (*"Sim devem aparecer"*). To build: the notes move from `<app_data_dir>/Verso` (`ios.rs`, under `Library`, which Files never shows) to `Documents/Verso`, an existing install's folder moved once at start; `UIFileSharingEnabled` + `LSSupportsOpeningDocumentsInPlace` in `Info.plist`; the folder still excluded from iCloud backup (A6); the configuration stays in `Library`. Outside changes made in Files are seen when the app returns, not live (no watcher, row 4.1) **Built 2026-11-13** (not yet run on the iPad): `ios.rs::notes_root` moves `<data>/Verso` into `Documents` once through `verso_fs::server::move_folder` (one rename, never over a folder already there; on failure the notes stay and open from `Library`); `UIFileSharingEnabled` and `LSSupportsOpeningDocumentsInPlace` in `gen/apple` (Info.plist, project.yml). The iCloud-backup exclusion of A6 is not built on iOS yet: `[OPEN]` as a task. |
| A6 | Exclude the folder and `servers.json` from iCloud backup, as Android's A9 | **Decided 2026-11-12:** as recommended (excluded from iCloud backup) |
| A7 | Whether v1 is in V1's scope (Android is, 0118 A7 decided 2026-11-10) | **Decided 2026-11-13:** in V1 (*"ios entra na v1"*) |
| A8 | VoiceOver pass (a task, not a question) | Phase 1's acceptance, as 0118 A5 |
| A9 | Classic: unsigned `.ipa` vs development-signed; the bundle id after re-signing | Phase 1 observes |
| A10 | The iPhone's layout without an iPhone: the harness's 390×844 projects (0076), and/or the iOS Simulator that comes with Xcode (the real WKWebView) | — |
| A11 | The Personal Team's id kept out of the committed `gen/apple` (from the environment) | **Decided 2026-11-12:** as recommended |
| A12 | Whether the name "Verso" is free in App Store Connect | Check at the app record (Phase 2) |
| A13 | How the iOS differences cross the contract: new `Can` values or something else (§9) | **Decided 2026-11-12** (*"aceito as recomendações"*): three additive `Can` values, `Link` (the internet link, A3), `Discover` (mDNS announce and browse, A4), `ServeAway` (serving while the app is off the screen, A2), listed by the desktop and Android and absent on iOS; the window hides the link's box and *Found on this network*, and says the server runs only while Verso is open where `ServeAway` is absent. Additive inside N/N-1 (a server never lists them), bindings regenerated |
| A14 | The minimum iOS | **Decided 2026-11-12:** 16.0 — Xcode 27.2 accepts 15.0–27.2, and iOS 16 brought Developer Mode, which a sideloaded app needs |
| A15 | How a page opens in the browser on iOS (a UniVerso's sign-in opens the server's page) | **Decided 2026-11-12:** Tauri's opener plugin (`tauri-plugin-opener`), not UIKit by hand (`unsafe`) |
| A16 | The bundle's version (Tauri wrote `1.0.0`: `0.8.4-beta.1` is not a number triple) | **Decided 2026-11-12:** the release step sets `CFBundleShortVersionString` to the numeric version and `CFBundleVersion` to a build number |
| A17 | `staticlib` in `crate-type`: every build of `verso-app` (desktop, Android) also writes a static library | **Decided 2026-11-12:** kept; the cost (disk and time of each build) noted |
| A18 | A second window of the app on the iPad (`UIApplicationSupportsMultipleScenes` is true for tao's scene life cycle) | **Decided 2026-11-12:** checked on his iPad first, then decided. **Revised 2026-11-12** by the maintainer, after the build closed it: *"o nova janela no ipad ainda nao está funcionando"* — "Nova janela" opens a real second window, as *New window* on the Mac (ADR 0065: on no folder, the start page) |

### 11. Phases, each with its acceptance

| Phase | What | Accepted when (recommended numbers, not decided) |
|---|---|---|
| 0 — spike | Xcode, iOS targets, `tauri ios init`, `staticlib`, §9's gates; a debug build installed on his iPad with the Personal Team (B5, B6) | On his iPad, measured from a Mac over USB with Safari's Web Inspector (times, frames) and Xcode's gauges (memory): opens a folder in private storage; the demo vault measured as 0118 Phase 0 (opens ≤ 3 s, typing ≤ 50 ms, board ≥ 30 fps with ~60 elements; memory recorded, A1); a TLS handshake to a real UniVerso; serving on the LAN while on screen, and again after a lock and unlock (A2b); the `MAC` readers checked (§9); breaks beyond §9 listed |
| 1 — Classic | A release `.ipa`, the source JSON hosted (B3) with its permissions read from the `.ipa`, installed through AltStore Classic on the iPad; the user-visible duties (CLAUDE.md §5, 0058): a tutorial lesson in both demo vaults on installing through AltStore and the 7-day refresh, the changelog, the walkthrough, rows in `docs/reference/manual-checks.md`; the `Info.plist` usage descriptions in both languages (`InfoPlist.strings`), and the source's texts for a Brazilian audience | Installed from the source URL, the source's permissions matching the `.ipa`; refreshed by AltServer after a day, on the machine named by B5; sync with a UniVerso, WebDAV or S3; both languages, the permission prompts included; VoiceOver; the iPad's sizes and the iPhone's layout (A10) |
| 2 — PAL | Paid account (B1), an app record in App Store Connect (A12) with the privacy manifest (expected, confirmed at the first upload), notarization, the ADP hosted, AltStore PAL registration | Listed in AltStore PAL in Brazil; installed on an iPhone (B4); the maintainer's own check of a distribution-signed build on his iPad is B15 |
| Later | The App Store (B9): account deletion, review | Its own decision |

Phase 0 as built so far (2026-11-12, `feat/app-server` `c6f785fc8` and
`8c1e19ce6`; on the **iOS Simulator only**, not on his iPad; facts and
applied recommendations, nothing here decided). Every number below is
the Simulator's, a debug build on this Mac's Apple silicon: it is not the
iPad's, and Phase 0's acceptance still needs the device.

- The build: the Rust targets `aarch64-apple-ios` and
  `aarch64-apple-ios-sim`; `tauri ios init` installed `xcodegen`,
  `libimobiledevice` and `cocoapods` through Homebrew; `gen/apple` kept in
  the repository without a development team (A11); `staticlib` added to
  `crate-type`; `cargo clippy -D warnings` green for
  `aarch64-apple-ios-sim`, `aarch64-linux-android` and the Mac.
- The minimum iOS is 16.0 (`tauri.ios.conf.json`), decided 2026-11-12 (A14): Xcode 27.2
  refuses Tauri's default 14.0 (its range is 15.0–27.2), and iOS 16 is
  where Developer Mode, which a sideloaded app needs, begins.
- `src/ios.rs`, as `android.rs`: the configuration in
  `<app data>/config` (`Library/Application Support/com.versomd.app`),
  the log there, the notes in `<app data>/Verso` (B13). A cloud's
  secret in iOS's Protected Data keychain (keyring 4's Apple store with
  its `protected` feature, set on keyring-core as Android's is). The
  WebSocket's TLS through the system's verifier (no setup on iOS). The
  arms that were Android's but are a phone's became `cfg(mobile)`.
  `Can::Updates` is off on iOS (B14).
- Breaks beyond §9, found by building and running:
  1. `apple-native-keyring-store` does not build for iOS without its
     `protected` feature; keyring's own `Entry` refuses iOS.
  2. `local_server/owner.rs` had no `full_name` for iOS; `update.rs`
     left three unused names on iOS (clippy). `cli.rs` 154 was §9's.
  3. An app built with the iOS 27 SDK that does not adopt the scene
     life cycle stops at launch (SIGTRAP in UIKit's
     `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`).
     tao 0.35 takes the scene path only with `UIApplicationSceneManifest`
     › `UIApplicationSupportsMultipleScenes` true, now in `project.yml`;
     what a second window of the app on the iPad shows is not checked.
  4. No page opens in the browser on iOS (`open_in_browser` is refused
     in words): signing in to a UniVerso, whose device flow opens the
     server's page, stops there. The refusal shows behind an unrelated
     prefix (*"That path cannot name a file of the folder."*). Phase 1
     needs an opener (a plugin or UIKit's `openURL`; a new dependency or
     `unsafe`, either asked).
  5. The device's name is `ios` (the `hostname` fallback).
  6. The window calls the iPad a phone (*"Verso on this phone"*,
     *"Serving to the phone"*), the dialog before serving describes
     Android's (*"stays awake even with the screen off, and a
     notification says so"*), and Settings offers the internet link and
     *Found on this network* — A13's values would hide or reword them.
  7. Settings › Notifications still lists *Updates*; Settings › General
     names *View › Open Console (⌘⌥I)*.
  8. The bundle's version is `1.0.0` (Tauri does not carry
     `0.8.4-beta.1`, not a number triple); the release must set it.
  9. The C objects of the Rust library (opus) are built for the SDK's
     27.2 and linked for 16.0 (linker warnings): the deployment target
     is to be handed to the C builds.
  10. The CLI's last step (renaming the `.app` into `gen/apple/build`)
      fails when an earlier build is there; the Simulator's `.app` in
      Xcode's DerivedData is whole.
  11. The `.app` carries the Mac's document types (`.md`, `.toml`) from
      `app/src-tauri/Info.plist`; what they do on iOS is not checked.
- The `MAC` readers (§9): the iPad's web view says `MacIntel` and a Mac
  user agent, the iPhone's `iPhone`; `MAC` is true on both, as meant for
  ⌘. The frame is not drawn (`Host::Mobile`), *Reveal* is absent with
  `Can::Reveal`, the terminal with `Can::Terminal`; the keys and the
  board's ⌘⌥[ read `MAC` for the modifier only. The notification hint's
  `mac` wording was not seen on screen.
- Checked in the Simulator (iOS 27.2; iPad Pro 11-inch (M5), 834×1210
  points; iPhone 18 Pro, 402×874): the app opens its own folder, the
  demo vault is imported (78 files in about 2 s) and a note, the Verso
  Tour board (70 cards), Settings and the server's settings show; the
  iPhone draws the phone layout (0076). First contentful paint 3.0–3.8 s
  after launch (6.9 s once); the board opens in 4.5 s on the iPad the
  first time (its code loaded), 1.3 s on the iPhone; panning by wheel
  events 49 fps, median frame 17 ms, 9 of 118 frames over 33 ms; memory
  as the Mac sees the Simulator's processes, 112 MB for the app and
  391 MB for its web content. Typing latency was not measured.
- TLS: the first step of signing in to `universo-test.casa.meioorc.com`
  (an HTTPS request through reqwest and the system's verifier) was
  answered; the `wss://` connection was not reached (item 4).
- Serving: turned on, the server listened on the Mac's own interfaces
  (the Simulator shares the Mac's network) and answered `https://` over
  TLS 1.3 from the Mac; turned off after. The lock and unlock (A2b), the
  screen lock and the device's network are the iPad's to test.
- Disk: the Simulator's debug build left 11 GB in
  `target/aarch64-apple-ios-sim` and 2.8 GB in `gen/apple` (ignored).
- After the answers of 2026-11-12, built (`920afa6e2`, `db8a61255`,
  `b388d704d`) and checked in the Simulator, iPad Pro 11-inch:
  - A13: `Can::Link`, `Can::Discover` and `Can::ServeAway`, with
    `Can::APP_SERVER` naming them. iOS lists none, and Turn into a server
    shows the network's box alone. Its words are *"Verso on this device
    can serve … only while Verso is open on the screen"*, with nothing of
    Android's foreground service. Servers has no *Found on this network*,
    and iOS browses no mDNS. A server never lists the three, so the
    contract stays version 1 (N/N-1); the test server, at contract 1,
    took this app.
  - A15: Connect opens the server's page in Safari through
    `tauri-plugin-opener`. The page names the device (*"Verso · iPad Pro
    11-inch (M5)"*), and after approving there the app signed in and
    opened the server's folder online over `wss://`. That is the TLS of
    Phase 0's acceptance, in the Simulator.
  - The device's name is `UIDevice.name` (breaks 5).
  - Breaks 6–7: the console's line names a computer's developer tools on
    any phone or tablet; Notifications draws Updates only with
    `Can::Updates`.
  - Break 4's prefix: a page the host did not open is a failure in its
    own words.
  - New break, fixed: the sign-in's poll ended at its first request out
    of reach. iOS suspends the app while the person approves in Safari,
    and the poll timed out. It now asks again within the code's ten
    minutes.
  - Still open:
    - break 9 (opus' deployment target: the `cmake` crate does not hand
      it over, so no cheap fix);
    - A16 (the version), for the release step.
  - New, not fixed:
    - The app's container moves when the app is installed again (the
      Simulator's reinstall gave a new path). A folder kept by its
      absolute path, as recents are, then names a place that is gone; the
      own folder is found again at start.
    - A window on a server's folder got the app's abilities from a fixed
      list (`remote_abilities.rs` `APP_ABILITIES`) whatever the platform:
      fixed the same day (`b85bb362e`), filtered by the platform's own.

Phase 0 on the maintainer's iPad (2026-11-12; iPad Pro 11-inch 4th
generation, iPad14,3, iPadOS 26.6.1 (23G83); facts, measured from this Mac
over USB; a **debug** build, its Rust unoptimised, so the numbers are a
floor for a release build, not its measure):

- Signing: his Personal Team (A11: the id from the environment; Tauri
  writes `DEVELOPMENT_TEAM` into `project.pbxproj` at each build, a local
  change restored, never committed). The team had no device: the first
  build was an `xcodebuild -allowProvisioningDeviceRegistration
  -destination id=<UDID>`, which registered the iPad, claimed
  `com.versomd.app` for the team and made the Apple Development
  certificate and profile; `tauri ios build` then built. Its archive step
  fails: the `cdylib` (Android's) cannot link on iOS (the Swift plugins'
  `init_plugin_*` symbols are the Xcode binary's), so the build product in
  Xcode's DerivedData is what was installed (`devicectl device install`).
  The release `.ipa` (Phase 1) needs that link solved. The debug `.app` is
  1.6 GB.
- Measured through Web Inspector's protocol (pymobiledevice3's CDP
  bridge; Safari's Web Inspector reaches the same) and DVT's process
  monitor:
  - Start: first contentful paint 1.0–1.1 s after `devicectl process
    launch` (three cold starts; the Mac's and the iPad's clocks); the
    window at 970×1389 points, `navigator.platform` `MacIntel`.
  - The demo vault imported in 1.2 s (78 files); a long note opened in
    about 0.15 s.
  - Typing: a character inserted (`insertText`) and drawn in 17 ms
    (median and worst 17–18 ms of 40, deletes the same): synthetic input,
    not a finger's.
  - The Verso Tour board (70 cards) opened in 0.4 s; panned by wheel
    events at 50 fps, median frame 17 ms, 4 of 158 frames over 33 ms
    (the first, 272 ms). WebKit drew at 60 Hz, not the screen's 120 Hz.
  - Memory (A1; `physFootprint`): the app 17 MB and its web content
    157 MB with a note open; 20 MB and 538 MB with the board. Not past
    any limit the system enforced; the increased-memory entitlement was
    not needed for this.
- A UniVerso: signed in to `universo-test.casa.meioorc.com` (the page in
  Safari, approved; the poll survived Verso's suspension), and its folder
  opened online over `wss://` in 0.27 s. The device's name is told as
  "iPad" (iOS 16+'s model, as expected).
- Serving on the LAN (B12): on, the Mac reached it over TLS 1.3 at
  `192.168.3.83:57253` in 20 ms. With Verso off the screen (another app)
  nothing answers, from the first second (no grace time); back on the
  screen it answers within 1 s. **After a lock and unlock** the listener
  was gone ("connection refused") while the section still said *Serving
  on …* — fixed (below).
- Pairing's mDNS: during the pairing window the Mac browsed no
  `_verso-local._tcp` from the iPad, as A4 expected without the multicast
  entitlement; pairing is by the QR and the address.
- A18: "Nova janela" on the icon opened a black, empty window (tao made
  the scene, the app no window in it). Fixed (below): it now flashes
  black and closes by itself, Verso's window staying (the maintainer, on
  the iPad).
- The icon was Tauri's template: now Verso's (`193f34900`), seen on the
  Home screen.
- Seen besides: in a window on a server's folder, Turn into a server used
  the desktop's words (the host is the server's): fixed with A2's words.
  The server once stopped by itself saying *the network changed* while
  a developer tunnel came and went (cause not isolated).

After the device (2026-11-12, decided by B12/A2 of the maintainer's answers:
*"Serve na rede local só com o app na tela, e o painel diz isso quando o
iOS suspende"*):

- Back on the screen (the window's scene active again), the app connects to its own
  address; a closed port listens again on the same port
  (`LocalServer::listen_again`), and the section says *"While the device
  was locked, iOS closed the server's port; back on the screen, Verso
  serves again at the same address."*; when it cannot, serving stops and
  says so. `LocalServerStatus.listened_again` is new, additive (`serde`
  default). The words of a device that serves only on screen are chosen
  by `Can::ServeAway`'s absence in any window of the app.
- A second lock (18:16–18:17) went otherwise: iPadOS **ended the app**
  as the device locked (the window destroyed with no request, the app's
  own exit, a new process — pid 735 then 745 — started in the same second,
  no crash report), so no foreground handler had a server to look at; the
  section showed serving off, without a word, and the maintainer turned
  it on by hand. Why iPadOS ended it then and not at the first lock is
  not known (the debug build's memory is a guess, not a measure). Now the
  app keeps the person's wish to serve (`local.wanted`): a start after
  the system ended the app while it served leaves serving off — serving
  at a start is *Keep on*'s alone (ADR 0096 item 1) — and the section
  says *"With Verso off the screen (the device locked, say), iOS closed
  the app, and the server stopped with it. Turn it on again to serve."*
  Whether such a start should serve again by itself was asked the same
  day: **decided 2026-11-12** (*"bora"*): yes, within a few minutes and
  only when the person had turned serving on — ten minutes, chosen in the
  build. The app keeps when it left the screen while serving
  (`local.away`, at the scene's resigning); a start within ten minutes
  serves again once the app is on the screen (the scene active again) and
  says *"While Verso was off the screen, iOS closed its server; back on
  the screen, Verso serves again at the same address."*; later it stays
  off and says *"iOS closed Verso while it was off the screen, more than
  ten minutes ago, and the server stopped with it. Turn it on again to
  serve."* Recorded in 0117 D12 as an iOS amendment of 0096 item 1
  (0096 is archived, superseded by 0117). Tauri's `RunEvent::Resumed` is
  not the app's return (it fires with the event loop's polls); the
  window's `Focused`, from tao's scene callbacks, is.
- Checked on the iPad (2026-11-12), the build `4d247e2cd`:
  - A real lock, 18:59 to 19:00 (UTC-3), Verso serving on screen: no
    answer while locked; on unlock the app found its port closed and
    listened again on 192.168.3.83:57253 within a second of the scene's
    return (the log: *"the server's port was found closed: listening
    again"*), and the section said *"Com o Verso fora da tela, o iOS
    fechou o servidor; de volta à tela, o Verso voltou a servir no mesmo
    endereço."* The app was not ended this time.
  - The app ended off the screen (another app in front, Verso's process
    ended from the Mac, Verso opened again): serving back within a
    second, the same words.
  - After that lock the window turned dark: iPadOS had turned to its dark
    appearance (`prefers-color-scheme: dark`, the system's status bar dark
    too) and the app's theme there is *auto*, which follows the system —
    not a lost setting. A theme the person chose on the iPad is not
    affected.
  - Each install moves the app's container, so the recent folders kept
    by path (four by then) named places that were gone, and *Folders
    served* listed them: fixed (`74fffc8c6`) — the core leaves out the
    folders at an earlier install's path (in memory; their indexes stay
    on the disk, unused, since removing them needs a disk exception in
    verso-core), and the folders ticked to serve follow into this
    install's container.
    Since 2026-12-23 the folders themselves follow (their index, history,
    sync, tabs), under a key that does not name the install; what a build
    before that left under the old kind of key is left out of the list and
    stays on the disk.
- The release `.ipa` (`9131de267`): the `cdylib` now links on iOS
  (`-undefined dynamic_lookup`, iOS only), and the Swift halves of Tauri's
  plugins, which Swift's release configuration made local, are built
  exported (`debug = "line-tables-only"` for tauri and its three plugins
  in the release profile, which turns swift-rs's `DEBUG` on). A release
  `.ipa` archived (421 MB, export method debugging). It **crashes at
  launch** (SIGSEGV in `objc_retain` under UIKit's scene connection): tao
  0.35.3 returns a `UISceneConfiguration` it has just released; debug
  builds survive it by chance. Fixed upstream in tao `f21635081` (#1245),
  which no 0.35 release carries, and Tauri 2.11 pins tao 0.35: a
  dependency decision (a git patch of tao, a vendored copy, or a newer
  Tauri), asked. The debug `.ipa` archives and runs.
  **Decided 2026-11-12** (*"vamos de recomendado"*): a git patch of tao at
  `f2163508104413ef0609178dcebdd5803b496211` (workspace Cargo.toml,
  `[patch.crates-io]`; deny.toml `allow-git` with
  [tauri-apps/tao#1245](https://github.com/tauri-apps/tao/pull/1245), and
  a ban on tao ≥ 0.36 as the tripwire to drop it; expires 2026-12-31), as
  pulldown-cmark's (ADR 0037). It also carries the ten upstream commits
  between 0.35.3 and the fix (Windows input and window subclassing, Linux
  synchronisation and Wayland decorations, iPadOS 26's window controls),
  so the Linux and Windows checks run on it.
- The server once stopped by itself saying *the network changed*
  (22:01:48 UTC, after the last lock): still not isolated; kept here.
- A18, first built as one window (a second scene closed at once), which
  the maintainer refused the same day (*"o nova janela no ipad ainda nao
  está funcionando"*): now a scene iPadOS makes for "Nova janela" gets a
  window of its own (`windows::open_folder_window`, as the Mac's *New
  window*: on no folder, the start page), which tao places in the scene
  that has none yet. tao 0.35 says nothing when a scene goes (its
  `sceneDidDisconnect` is empty; tauri-apps/tao#1261 emits `Destroyed`,
  but only from tao 0.36, which needs a newer Tauri): a two-second check
  of the connected scenes closes the window of one gone, its folder let
  go. The check goes when Tauri moves to tao 0.36. `Can::Windows` stays
  off on iOS (B14): the window's own *New window* is not offered, only
  the system's. The first window's scene is not watched: closing it while
  a second stays leaves its window's state until the app ends.
  **Verified on his iPad (2026-11-12, release build, *"deu certo"*):** the
  window opened (`window-1` in the log), a folder opened in it, the first
  window kept working, and closing it worked for him. After his close the
  app still had two web views and logged no scene gone: iPadOS kept the
  closed window's scene connected, so the two-second check, which acts
  only on a disconnected scene, had nothing to close yet — a stopgap
  until tao 0.36's `Destroyed`.
- **Phase 1's source JSON (B3) built, 2026-11-15** (site repo `7df4595`):
  `https://versomd.com/altstore/source.json` answers 200 as
  `application/json` with `Access-Control-Allow-Origin: *`; the icon is
  `https://versomd.com/altstore/icon.png`. The site makes it at build
  time from the same GitHub releases its download page lists (the fallback
  copy `releases.json` when GitHub is out of reach): the newest release
  with an `-ios.ipa`, giving `downloadURL` (the release asset, public),
  `size`, `date`, and `version`/`buildVersion` by `iosVersion` of
  `scripts/release.mjs` (0.9.0-beta.3 is `0.9.0` / `90003`). Bundle id
  `com.versomd.app`; the permissions are the two `UsageDescription` keys
  of the built `.ipa`'s `Info.plist` and no entitlements. `npm run check`
  in the site validates it against AltStore's "Make a Source" fields.
  No screenshots yet (iPad screenshots with width and height are to come
  from the iPad). It moves with the releases: refresh `releases.json` and
  redeploy the site after each release. **Found while building it:** the
  beta.3 `.ipa`'s `Info.plist` says `CFBundleShortVersionString` and
  `CFBundleVersion` `1.0.0`, not the `0.9.0` / `90003` the sources hold
  (A16); AltStore requires the source's version and build to match the
  `.ipa`, so the install through the source is unproven until the release
  build carries the right numbers. **Fixed 2026-11-15:** `tauri ios build`
  regenerates the plist from Tauri's config, so the release job now passes
  `--config "$(node scripts/release.mjs ios-config)"` (`version` and
  `bundle.iOS.bundleVersion` from the workspace version through the same
  `iosVersion` rule), as Android reads the workspace version in its Gradle
  file; and the job unzips the built `.ipa` and fails when its
  `CFBundleShortVersionString` or `CFBundleVersion` differ (PlistBuddy). What
  only the next release run proves: that Tauri honours the override.

## Consequences

- One code base still: the Rust core, the sync engine and the UI ship to
  iOS as they are; iOS reuses 0118's seam and off list.
- On iOS the app is a server only while on screen and, if A3 is answered
  as recommended, without the internet link in v1: less than Android's 0117
  on a phone.
- Classic installs last 7 days unless AltServer refreshes them, and take one
  of the user's 3 app slots (that AltStore takes another is to be
  observed).
- A private folder is deleted with the app unless it syncs, as on Android.
- Hosting an `.ipa` publicly is new: today's releases are in a private
  repository.
- 0118 gets a dated line pointing here. 0073.ipad's answer is moved by the
  maintainer's request; 0073 gets its dated line when this ADR is read.
  0117 gets one when B12 is answered (an iPad that serves only on screen,
  perhaps without the link).

## Discarded alternatives

None recorded. The App Store first was not discarded: it comes later (item
2.3). SideStore is mentioned, not weighed.

## Status

**iOS in V1 (2026-11-13):** A7 decided by the maintainer, *"ios entra na v1"*.
**A5 and B11 decided (2026-11-13):** the private folder shows in Files (to
build: the move to `Documents`, A5's row); PAL in Brazil only for now, said on
the landing page's iOS install page.

**Phase 0's answers (2026-11-12):** A13–A17 decided as recommended
(*"sobre ios, aceito as recomendações"*); A18 waits for the iPad.

**Item 10 answered in part (2026-11-12):** B1, B2, B3, B5, B6, B10, B12–B14,
A3, A4, A6 and A11 decided (their rows); A5, A7 and B11 still `[OPEN]`; B4,
B7–B9, B15 and the build's rows as they were.

**Accepted (2026-11-10)** for items 1–3 in the maintainer's words (Source):
the iOS app, the two flows (PAL for the iPhone, Classic for the iPad), the
App Store later, testing on his iPad. Items 4–9 are facts (`Constraint`) and
a reading of the code; their recommendations, the product rows of item 8
carried from 0118 (B12–B14), the hosting, the signing per flow, the phases'
numbers and every row of item 10 are Proposed or `[OPEN]`. Written by an
Opus session; Fable reading done 2026-11-10 and applied the same day
(Revisions).
