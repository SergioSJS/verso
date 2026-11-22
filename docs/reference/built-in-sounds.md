# Built-in sounds — the recordings, their source and licence

- Date: 2026-11-21
- Source: the research of 2026-11-20 (the coordinator's survey of free
  sound sources: OpenGameArt filtered to CC0, Kenney, Freesound CC0 only;
  Sonniss, Pixabay, Zapsplat, Mixkit, BBC and Tabletop Audio set aside for
  their terms), and the maintainer's listening on 2026-11-21, which
  approved the 54 below.
- Status: a reference. ADR 0124 item 11 (*As built: Verso's own sounds*).

## Licence

Every file is **CC0 1.0** (public-domain dedication,
<https://creativecommons.org/publicdomain/zero/1.0/>), as the page of its
pack states. CC0 asks for no credit; each author is listed here and in
Settings › Credits anyway, which also says where a file came from if anyone
asks. Two packs on OpenGameArt are adaptations of Freesound recordings:
the fireball (Julien Matthey's `JM_FX_Fireball 01.wav`) and the sea wave
(jasinski's `alkaibeach.aif`); both originals' Freesound pages state
"Creative Commons 0" (read 2026-11-21). The Freesound pages were read
directly on 2026-11-21. Every one of the 24 OpenGameArt pack pages was
also read on 2026-11-21, by a check of each page (the reviewer of the sound
slice), and each states CC0 only.

The recordings are audio, not code: Verso's MPL-2.0 does not apply to them;
each keeps its own licence. They are files, not packages, so `deny.toml`
and `scripts/check-npm-licenses.mjs` do not list them (as with the dice
sounds, [dice-sounds.md](dice-sounds.md)).

Changed from the originals: converted to mono MP3 (64 kbit/s for the
ambiences, 96 kbit/s for the effects).

## Added on 2026-11-22: four more (the maintainer's request)

A tavern with people, the sea, a city market (all ambiences that loop) and a
tower bell (an effect, plays once) were missing. All four are from Freesound,
and on each sound's own page (read 2026-11-22) the licence reads *Creative
Commons 0* (<https://creativecommons.org/publicdomain/zero/1.0/>); the
author and page are in the table. A search of OpenGameArt's CC0 sounds
found no tavern, market or continuous-sea recording that fit. Freesound lets
only a logged-in account download the original, so each was made from the
**public high-quality preview** (an MP3 of about 180 kbit/s of the same
recording, served without an account); the author's CC0 covers a derivative
as it covers the original. The three ambiences are each a
stretch of the recording of 60 s (the tavern, the market) or 56 s (the sea,
whose recording is 60 s in all, so that is the longest clean stretch it
allows) (the *File in the pack* column says which), with its last 2 s
cross-faded (equal power) into the 2 s of the recording that precede it, so
the loop has no click or jump (checked on each file: the largest sample-to-
sample step across the turn is a small fraction of the largest in the file,
and the level on either side of it is the same within 1 dB); the bell is the
whole recording with a 1 s fade-out at its end. Mono, the three ambiences set
to about −28 LUFS, the bell to about −21 LUFS (peak −4 dBFS).

The ambiences were first cut to 24 s only because the test held the whole
pack under 6 MiB; the maintainer raised that to 12 MiB on 2026-11-22 (*"aumenta
esse limite, a gente cresceu o app em funcionalidades"*) and they were made
again from the same previews, by the same method, at the lengths above (the
first cut's hashes are in the history of this file).

## What ships

Fifty-eight files, 7 045 863 bytes in all (≈ 7.0 MB; the test's cap is 12 MiB), in `app/ui/sounds/`,
copied to `dist/sounds/` by the build and served as the window's own files
by the desktop app and the web server. Each is fetched only when a scene
plays it; the service worker does not keep them (`build-sw.mjs`). The
window's list — ids, names in both languages, ambience or effect, whether
it loops, author, page — is `app/ui/src/table/sound/builtinSounds.json`; the
server's (`crates/verso-server/src/table_sound_builtin.rs`) mirrors its ids.
An ambience loops; an effect plays once (*Repetir* turns it into a loop).
Some ambiences the maintainer kept although they do not close as loops: the
storm, the sea's single wave (they play once) and the wind's gusts.

| File | Name (EN) | Name (pt-BR) | Kind | Loops | Author | Source | File in the pack | Licence | SHA-256 |
|---|---|---|---|---|---|---|---|---|---|
| `fogueira.mp3` | Campfire / hearth | Fogueira / lareira | ambience | yes | PagDev | <https://opengameart.org/content/fireplace-sound-loop> | `fireplace-sound-loop/fire.wav` | CC0 1.0 | `dbdb10a8c6a7df863482e311f085a8a3600a5384415b0847cf420c774e54a675` |
| `chuva-leve.mp3` | Light rain | Chuva leve | ambience | yes | Ylmir | <https://opengameart.org/content/rain-loopable> | `rain-loopable/x/4.ogg` | CC0 1.0 | `d3c1b427b334cf2e5d5e1888b91e415bfb2717c77bcba6afda19d030c186c1b7` |
| `chuva-forte.mp3` | Heavy rain | Chuva forte | ambience | yes | Ylmir | <https://opengameart.org/content/rain-loopable> | `rain-loopable/x/2.ogg` | CC0 1.0 | `eedb7a7b48af72addb02adc0d1e0596dd80180999e5dea70023569cc6c99ff1a` |
| `floresta-dia.mp3` | Forest by day | Floresta de dia | ambience | yes | TinyWorlds | <https://opengameart.org/content/forest-ambience> | `forest-ambience/Forest_Ambience.mp3` | CC0 1.0 | `f33e1500816b8f7adc0425bc8b39218f827e3041e3c3b07b120e0478e7b6e6b4` |
| `floresta-noite.mp3` | Forest at night (crickets) | Floresta de noite (grilos) | ambience | yes | Wolfgang_ | <https://opengameart.org/content/crickets-ambient-noise-loopable> | `crickets-ambient-noise-loopable/crickets_1.mp3` | CC0 1.0 | `3e8c3337a76d0b84750d27efe13694f8449c67288d3d05f6aa405e64d6e3db38` |
| `masmorra.mp3` | Dungeon | Masmorra | ambience | yes | JaggedStone | <https://opengameart.org/content/loopable-dungeon-ambience> | `loopable-dungeon-ambience/dungeon_ambient_1_0.ogg` | CC0 1.0 | `71f0dc59d40d7693781805c73727d336cb2476f1c89062240323acc402593941` |
| `goteira.mp3` | Dripping water / damp cave | Goteira / caverna úmida | ambience | yes | Independent.nu | <https://opengameart.org/content/dripping-water-loop> | `dripping-water-loop/atmosbasement.mp3_.flac` | CC0 1.0 | `977e1feb6c7b04fce89fb699e6f96276c21d230e954488eefeced8220639413f` |
| `cripta.mp3` | Crypt / haunted | Cripta / assombrado | ambience | yes | Independent.nu | <https://opengameart.org/content/4-atmospheric-ghostly-loops> | `4-atmospheric-ghostly-loops/x/atmosmoody/atmoseerie01.mp3.flac` | CC0 1.0 | `582f8978dc6686a968442745c546237832c190c2aa6dca2c7626423b76c2c831` |
| `zumbido-magico.mp3` | Magic hum | Zumbido mágico | ambience | yes | Independent.nu | <https://opengameart.org/content/4-atmospheric-ghostly-loops> | `4-atmospheric-ghostly-loops/x/atmosmoody/atmoseerie03.mp3.flac` | CC0 1.0 | `8d3669f038e9c6fd65ed042c1cfe041c86fc2da89dc34070d43fc069959e145c` |
| `rio.mp3` | River / running water | Rio / água corrente | ambience | yes | rubberduck | <https://opengameart.org/content/100-cc0-sfx-2> | `100-cc0-sfx-2/x/sfx100v2_loop_water_03.ogg` | CC0 1.0 | `aa876e7113d3fdb61de9fdeb3281e639192bfe4163bb937f6fcc9dbccbbc447c` |
| `tempestade.mp3` | Storm (rain and thunder) | Tempestade (chuva + trovão) | ambience | no | WuxiaScrub | <https://opengameart.org/content/rain-long-thunder> | `rain-long-thunder/rain-thunder.ogg` | CC0 1.0 | `0290054671e7e1b91deed106114b6871fed4b9c085bd2335ed470065b3476f05` |
| `vento-1.mp3` | Wind (gust 1) | Vento (rajada 1) | ambience | yes | IgnasD | <https://opengameart.org/content/wind> | `wind/x/wind/Wind.ogg` | CC0 1.0 | `6bb9e56da67e6e4512aaa9b3db05988e0dc221fb9d23177ed732a59213d836b1` |
| `vento-2.mp3` | Wind (gust 2) | Vento (rajada 2) | ambience | yes | IgnasD | <https://opengameart.org/content/wind> | `wind/x/wind/Wind2.ogg` | CC0 1.0 | `4f94714cf03805ce02619e8998b2cbc17cc4a43aa811cbedd04490bdd1fe590f` |
| `vento-3.mp3` | Wind (gust 3) | Vento (rajada 3) | ambience | yes | IgnasD | <https://opengameart.org/content/wind> | `wind/x/wind/Wind3.ogg` | CC0 1.0 | `75336c2f561e6af2ca1dbb9576e5524bfc08a90280ad16d7283a67451c82e620` |
| `chuva-longa.mp3` | Long rain (alternative) | Chuva longa (alternativa) | ambience | yes | Kresiek | <https://opengameart.org/content/amb-rain-loop-1> | `amb-rain-loop-1/amb_rain_loop_1.ogg` | CC0 1.0 | `5e81435c2511c3eb933dc381d32ebf9690abffee472b59075849f0babb6babf9` |
| `caverna.mp3` | Deep cavern | Caverna profunda | ambience | yes | Paul | <https://opengameart.org/content/dark-cavern-ambient> | `dark-cavern-ambient/dark_cavern_ambient_002.ogg` | CC0 1.0 | `fdd76a4c9cc680400be36f22c8b62aafa805a4656963eb8045c720a1afb89426` |
| `cripta-2.mp3` | Haunted (variation 2) | Assombrado (variação 2) | ambience | yes | Independent.nu | <https://opengameart.org/content/4-atmospheric-ghostly-loops> | `4-atmospheric-ghostly-loops/x/atmosmoody/atmoseerie02.mp3.flac` | CC0 1.0 | `1efa13cccaffd401ffa173743fabf6a56d8a82cda92dd3aa82435473595826bd` |
| `cripta-4.mp3` | Haunted (variation 4) | Assombrado (variação 4) | ambience | yes | Independent.nu | <https://opengameart.org/content/4-atmospheric-ghostly-loops> | `4-atmospheric-ghostly-loops/x/atmosmoody/atmoseerie04.mp3.flac` | CC0 1.0 | `4504ddeaf968d3a49acd4993ef479f854db3ee13cf62b0a4a78345da7bf81f88` |
| `mar.mp3` | Sea (one wave) | Mar (uma onda) | ambience | no | jasinski | <https://opengameart.org/content/beach-ocean-waves> (original: <https://freesound.org/s/18363/>, CC0) | `beach-ocean-waves/wave_01_cc0-18363__jasinski__alkaibeach.flac` | CC0 1.0 | `bfa8403ecc8c3ba3a49ae3c6ca700f02f821e2e243a39b60dc8b36bb30d803a8` |
| `taverna.mp3` | Tavern (people talking) | Taverna (gente conversando) | ambience | yes | dazzamoo | <https://freesound.org/people/dazzamoo/sounds/651364/> | *background_chatter_tavern* (Freesound 651364), 5 s to 65 s | CC0 1.0 | `cbca0cf10e35f81702080594238f036f623d68b9808e64253812741e2d5bac3b` |
| `mercado.mp3` | Market / city (crowd) | Mercado / cidade (multidão) | ambience | yes | blaukreuz | <https://freesound.org/people/blaukreuz/sounds/212779/> | *Farmer's market front* (Freesound 212779), 4 s to 64 s | CC0 1.0 | `5f13bd15b0fe3ba2428a4a7ca907bf9476e59c3fe8e37c16f4c047266d5e550d` |
| `mar-ondas.mp3` | Sea (continuous waves) | Mar (ondas contínuas) | ambience | yes | Nox_Sound | <https://freesound.org/people/Nox_Sound/sounds/829629/> | *Ambiance_Ocean_Ribeira_Grande_Loop_Stereo_02* (Freesound 829629), 3 s to 59 s | CC0 1.0 | `ae11b76016f4d968512a58ccf3ffa98b8f80422246489f1baf4100769646468b` |
| `porta-abre-1.mp3` | Door opening (1) | Porta abrindo (1) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/doorOpen_1.ogg` | CC0 1.0 | `568d06878106f8bf086094e4760ef9467e03fe555f982bc87890286e4aa532c6` |
| `porta-abre-2.mp3` | Door opening (2) | Porta abrindo (2) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/doorOpen_2.ogg` | CC0 1.0 | `57f925ca2e08be3945fdaabc9e4af2664ec26a4eb6c11bc7ed3706eddf878bf0` |
| `porta-fecha-1.mp3` | Door closing (1) | Porta fechando (1) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/doorClose_1.ogg` | CC0 1.0 | `16f6f7f6fe71b75ac3bdbc34c268ab46050bd96a950f6ae8aceb013690bb7042` |
| `porta-fecha-3.mp3` | Door closing (2) | Porta fechando (2) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/doorClose_3.ogg` | CC0 1.0 | `878411f66caf9ef11df87b90af863310ef386839d48945452c2f872d2ef001a5` |
| `rangido-1.mp3` | Door creaking (1) | Porta rangendo (1) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/creak1.ogg` | CC0 1.0 | `8d4e697230a06ebdc06c332ba6c4981502422f923879613fa3cda6a33cd493e0` |
| `rangido-2.mp3` | Door creaking (2) | Porta rangendo (2) | effect | no | artisticdude | <https://opengameart.org/content/rpg-sound-pack> | `rpg-sound-pack/x/RPG Sound Pack/world/door.wav` | CC0 1.0 | `0094ce99b07c8bc7e329c87df8b2cabe6055d7202ffe64a5e263d96ca423edc5` |
| `trancada.mp3` | Locked door (handle) | Porta trancada (maçaneta) | effect | no | Cough-E | <https://opengameart.org/content/door-lock-sounds> | `door-lock-sounds/x/DoorLockSounds/LockedDoorHandleJiggle.ogg` | CC0 1.0 | `fbade30c5e5a9faeb4ae154735fe1b84d8a9587bcbd35aea2d2c74376289a76f` |
| `destrancar.mp3` | Unlocking | Destrancar | effect | no | Cough-E | <https://opengameart.org/content/door-lock-sounds> | `door-lock-sounds/x/DoorLockSounds/UnlockDoor.ogg` | CC0 1.0 | `18eb64c0ef39011ad99afa7a44d0bef44170aea4b96f79ca44e104bfadf2dc6f` |
| `trancar.mp3` | Locking | Trancar | effect | no | Cough-E | <https://opengameart.org/content/door-lock-sounds> | `door-lock-sounds/x/DoorLockSounds/DoorLock.ogg` | CC0 1.0 | `c18e6eab34172e61bd5f0eef1b821c25830ff8b72795ae07a6900dceac18175b` |
| `pedra-1.mp3` | Secret door: stone (1) | Porta secreta: pedra (1) | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/stones_03.ogg` | CC0 1.0 | `5e579110f387c97d5eed6f5fa64165f89e1e61bf6202d08de2b3534a683a8285` |
| `pedra-2.mp3` | Secret door: stone (2) | Porta secreta: pedra (2) | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/item_stone_01.ogg` | CC0 1.0 | `dc73649c2c6589f1473f15a664d64ff165c88425b6fdec39b0ef66b502dffef4` |
| `pedra-3.mp3` | Secret door: falling stone | Porta secreta: pedra caindo | effect | no | rubberduck | <https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx> | `75-cc0-breaking-falling-hit-sfx/x/bfh1_rock_falling_01.ogg` | CC0 1.0 | `4e59f84f049375a60acbca7eebdee5bb178edc3f505ca1b1166ac44fb64ac368` |
| `teleporte.mp3` | Teleport / stairs | Teleporte / escada | effect | no | Ogrebane | <https://opengameart.org/content/teleport-spell> | `teleport-spell/teleport.wav` | CC0 1.0 | `63c90761b374d9f2dffe8ee306e010014afeee23851b39dc8d0c07f7227aad1a` |
| `passo-1.mp3` | Footstep (1) | Passo (1) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/footstep00.ogg` | CC0 1.0 | `7dfeb5a434f3321d1c0672ae16056642c3dc1796f8da0a7242908734723fa47b` |
| `passo-2.mp3` | Footstep (2) | Passo (2) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/footstep03.ogg` | CC0 1.0 | `f512d52c04d6881643b5ec5ee7969da1db2026cc69acd64b718a9cbbcffabe87` |
| `passo-3.mp3` | Footstep (3) | Passo (3) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/footstep07.ogg` | CC0 1.0 | `6b59c0a76e15c31f67a2e2b9b8c33bf2f22581bbbba2e0dfbea943bf3f88f3ab` |
| `espadas-1.mp3` | Swords clashing (1) | Choque de espadas (1) | effect | no | StarNinjas | <https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes> | `20-sword-sound-effects-attacks-and-clashes/x/sword_clash.1.ogg` | CC0 1.0 | `859a5880f096cd37747e007e715331f4f3cf21436a4c882de2d27b4ed5a9c0e2` |
| `espadas-2.mp3` | Swords clashing (2) | Choque de espadas (2) | effect | no | StarNinjas | <https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes> | `20-sword-sound-effects-attacks-and-clashes/x/sword_clash.6.ogg` | CC0 1.0 | `e3e9fcdb15d2ed94a5519f2bf72cb24e7b2cce46c45a83929bdddc8061fc1309` |
| `golpe.mp3` | Sword swing | Golpe de espada | effect | no | artisticdude | <https://opengameart.org/content/rpg-sound-pack> | `rpg-sound-pack/x/RPG Sound Pack/battle/swing.wav` | CC0 1.0 | `3dc7c2c48367c81329ad76b9ceaa67d6bfa99df303984eb815a64d738d33a2c1` |
| `sacar.mp3` | Drawing a sword | Sacar a espada | effect | no | artisticdude | <https://opengameart.org/content/rpg-sound-pack> | `rpg-sound-pack/x/RPG Sound Pack/battle/sword-unsheathe.wav` | CC0 1.0 | `de42beb93df88ec31b039f7c537e6eab16bed1f35a8779e4148cf26b6020120f` |
| `bola-fogo.mp3` | Fireball | Bola de fogo | effect | no | Julien Matthey | <https://opengameart.org/content/fireball-1> (original: <https://freesound.org/people/Julien%20Matthey/sounds/105016/>, CC0) | `fireball-1/105016__julien-matthey__jm-fx-fireball-01.wav` | CC0 1.0 | `be71677180e4da129a96ef9d8bc9224d8f863cfda0d113adb1f0a1297294e935` |
| `magia-fogo.mp3` | Fire spell | Magia de fogo | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/spell_fire_03.ogg` | CC0 1.0 | `b30a9178f95198f9d6d61187616a33b9cfde2bec1a978928d4c7c1b290afc8fe` |
| `magia-1.mp3` | Spell (1) | Magia (1) | effect | no | JaggedStone | <https://opengameart.org/content/magic-spell-sfx> | `magic-spell-sfx/magical_2.ogg` | CC0 1.0 | `8e85dbbdc1c0d914c41eecf28e17ae6cd2dc8250cb16a2d12f0feda2a514a4f4` |
| `magia-2.mp3` | Spell (2) | Magia (2) | effect | no | JaggedStone | <https://opengameart.org/content/magic-spell-sfx> | `magic-spell-sfx/magical_4.ogg` | CC0 1.0 | `55fbc678e69ade0dab83471ff292ac9cfa9bb397b7689f1ec392fc37668785e2` |
| `magia-3.mp3` | Spell (3) | Magia (3) | effect | no | artisticdude | <https://opengameart.org/content/rpg-sound-pack> | `rpg-sound-pack/x/RPG Sound Pack/battle/spell.wav` | CC0 1.0 | `322c77cafb2bdd44a8ff0470b12f50bb408ee9fa0e36dc73ec6a446b561b687a` |
| `trovao.mp3` | Thunder | Trovão | effect | no | rubberduck | <https://opengameart.org/content/100-cc0-sfx-2> | `100-cc0-sfx-2/x/sfx100v2_thunder_01.ogg` | CC0 1.0 | `d1a4720ec5faff1e82fc65b006362bef633d4a7064fb4508342e9fde9e9c8364` |
| `rugido-1.mp3` | Monster roar (1) | Rugido de monstro (1) | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/creature_roar_02.ogg` | CC0 1.0 | `1ede0aa8c82a79a306923404a2d86cb097441364b4ef6abbb748d312c66e2e42` |
| `rugido-2.mp3` | Monster roar (2) | Rugido de monstro (2) | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/creature_roar_03.ogg` | CC0 1.0 | `ce2e2133cbf4558e6ebc51a601ccdf37713234a57fa9bd783287a11c789b6fd4` |
| `moedas-1.mp3` | Coins (1) | Moedas (1) | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/item_coins_04.ogg` | CC0 1.0 | `a5fbdf113a7405b20e19645f7a1a815ce5e7b8ad5100c48ed71ebe0383ebd61f` |
| `moedas-2.mp3` | Coins (2) | Moedas (2) | effect | no | Kenney | <https://opengameart.org/content/50-rpg-sound-effects> | `50-rpg-sound-effects/x/OGG/handleCoins.ogg` | CC0 1.0 | `9256f4844b406e99b70398a08beaa5484ef72bccec18b17fd1c9a0a0e7bdb994` |
| `bau.mp3` | Chest opening | Baú abrindo | effect | no | Oiboo | <https://opengameart.org/content/open-chest-sfx> | `open-chest-sfx/open chest_0.wav` | CC0 1.0 | `45e9891ed883e98446a4a82c3cd1d30aff60746fdbeddd6a6ad4654c2168af9c` |
| `vidro.mp3` | Glass breaking | Vidro quebrando | effect | no | rubberduck | <https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx> | `75-cc0-breaking-falling-hit-sfx/x/bfh1_glass_breaking_01.ogg` | CC0 1.0 | `9808bb712eb9c99991cbd937d006755de63b74c3b43de23903ea1e75dec0243e` |
| `sino.mp3` | Short bell | Sino curto | effect | no | Spring | <https://opengameart.org/content/pleasing-bell-sound-effect> | `pleasing-bell-sound-effect/pleasing-bell.wav` | CC0 1.0 | `4008ad26295b2036e38b4bff82434c37bdb48488f54ac3095f6d14fb5d5dc369` |
| `sino-torre.mp3` | Tower bell | Sino de torre | effect | no | daytripper | <https://freesound.org/people/daytripper/sounds/73678/> | *TollBell* (Freesound 73678), whole | CC0 1.0 | `7a5b2d0603b9cd04b2a1d34a7f727c04f3eaba85404a62f2252218e48b3246c2` |
| `corrente.mp3` | Chain | Corrente | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/chain_03.ogg` | CC0 1.0 | `91a251d14627de2536d9470ea85a8eca0eb7e8de992c89587a68928220fe251a` |
| `trinco.mp3` | Latch | Trinco | effect | no | rubberduck | <https://opengameart.org/content/80-cc0-rpg-sfx> | `80-cc0-rpg-sfx/x/lock_01.ogg` | CC0 1.0 | `c172ab0f3596b5495c6c58867243565d4e66e83dd3eb2facbd80a9ffbd3726fd` |
