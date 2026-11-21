// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the Som mode says (ADR 0124 item 11), in both of the interface's
// languages (ADR 0035): the scene's sound and its sound sources.

export type SoundHint = "place" | "picked";

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);
const pct = (n: number): string => `${Math.round(n)}%`;

const pt = {
  tool: "Som",
  toolDesc: "O som da cena e as fontes de som no mapa: cada janela ouve a cena em que está; cada jogador ouve as fontes perto dos seus tokens",
  group: "Editor de som",
  help: "Setas movem a mira de uma célula. Enter ou Espaço põe uma fonte de som onde a mira está, ou escolhe a fonte sob ela. Com uma fonte escolhida, Delete a remove. Esc solta a fonte escolhida. Tab chega aos botões.",
  hint: (k: SoundHint, tap: boolean): string => {
    const v = tap ? "Toque" : "Clique";
    if (k === "picked") return `Arraste a fonte para movê-la, ou ${v.toLowerCase()} em outro lugar para pôr outra.`;
    return `${v} numa cena para pôr uma fonte de som, ou numa fonte para escolhê-la.`;
  },
  count: (n: number): string => (n === 0 ? "Nenhuma fonte de som" : `${n} ${plural(n, "fonte de som", "fontes de som")}`),
  scene: "Som da cena",
  sceneTitle: "O som que toca para quem está nesta cena, em repetição",
  noFile: "Nenhum arquivo",
  pick: "Escolher som…",
  pickTitle: "Um dos sons do Verso (quase todos os ambientes repetem, os efeitos tocam uma vez) ou um arquivo de som da pasta (MP3 ou AAC tocam em todo lugar)",
  play: "Tocar",
  playTitle: "Tocar o som desta cena para quem está nela",
  stop: "Parar",
  stopTitle: "Parar o som desta cena",
  playing: "Tocando",
  volume: "Volume",
  volumeText: pct,
  loop: "Repetir",
  call: "Tocar ao chamar",
  callTitle: "Trazer todos aqui começa o som desta cena",
  clear: "Tirar o som",
  clearTitle: "Tirar o som desta cena (o arquivo fica na pasta)",
  mine: "Meu volume do ambiente",
  mineTitle: "Só para você: o volume do som das cenas e das fontes, neste aparelho",
  onlyMaster: "Só o mestre toca e para o som; você pode escolher o arquivo e pôr fontes.",
  notHearing: (names: string): string => `${names} não ${names.includes(",") ? "ouvem" : "ouve"}: não vê o arquivo.`,
  cannot: (names: string): string => `${names}: o aparelho não toca este arquivo.`,
  source: "Fonte de som",
  file: "Arquivo",
  radius: "Alcance",
  radiusUnit: (u: string): string => `(${u})`,
  remove: "Remover",
  removeTitle: "Remover esta fonte de som",
  placed: (scene: string): string => `Fonte de som posta em ${scene}.`,
  moved: "Fonte de som movida.",
  removed: "Fonte de som removida.",
  outside: "Fora de qualquer cena: uma fonte de som fica dentro de uma cena.",
  noScene: "Este quadro não tem cena.",
  cursor: (scene: string): string => `Mira em ${scene}.`,
  describe: (file: string, reach: string): string => `${file}, alcance ${reach}`,
  done: "Concluir",
  said: (scene: string, on: boolean): string => (on ? `Som de ${scene} tocando.` : `Som de ${scene} parado.`),
  failed: "Não deu para tocar o som da cena.",
  sourceFailed: (file: string): string => `Não deu para tocar a fonte de som ${file} neste aparelho.`,
};

const en: typeof pt = {
  tool: "Sound",
  toolDesc: "The scene's sound and sound sources on the map: each window hears the scene it is in; each player hears the sources near her tokens",
  group: "Sound editor",
  help: "The arrows move the crosshair one cell. Enter or Space puts a sound source where the crosshair is, or picks the source under it. With a source picked, Delete removes it. Esc lets go of the picked source. Tab reaches the buttons.",
  hint: (k: SoundHint, tap: boolean): string => {
    const v = tap ? "Tap" : "Click";
    if (k === "picked") return `Drag the source to move it, or ${v.toLowerCase()} elsewhere to put another.`;
    return `${v} in a scene to put a sound source, or on a source to pick it.`;
  },
  count: (n: number): string => (n === 0 ? "No sound source" : `${n} ${plural(n, "sound source", "sound sources")}`),
  scene: "Scene sound",
  sceneTitle: "The sound that plays, looping, for whoever is in this scene",
  noFile: "No file",
  pick: "Choose a sound…",
  pickTitle: "One of Verso's sounds (most ambiences loop, effects play once) or a sound file of the folder (MP3 or AAC play everywhere)",
  play: "Play",
  playTitle: "Play this scene's sound for whoever is in it",
  stop: "Stop",
  stopTitle: "Stop this scene's sound",
  playing: "Playing",
  volume: "Volume",
  volumeText: pct,
  loop: "Loop",
  call: "Play on bringing",
  callTitle: "Bring everyone here starts this scene's sound",
  clear: "Remove the sound",
  clearTitle: "Remove this scene's sound (the file stays in the folder)",
  mine: "My ambience volume",
  mineTitle: "Only for you: the volume of the scenes' sound and the sources, on this device",
  onlyMaster: "Only the game master plays and stops the sound; you may choose the file and put sources.",
  notHearing: (names: string): string => `${names} ${names.includes(",") ? "do not hear it: they do not" : "does not hear it: does not"} see the file.`,
  cannot: (names: string): string => `${names}: the device cannot play this file.`,
  source: "Sound source",
  file: "File",
  radius: "Reach",
  radiusUnit: (u: string): string => `(${u})`,
  remove: "Remove",
  removeTitle: "Remove this sound source",
  placed: (scene: string): string => `Sound source put in ${scene}.`,
  moved: "Sound source moved.",
  removed: "Sound source removed.",
  outside: "Outside every scene: a sound source stays inside a scene.",
  noScene: "This board has no scene.",
  cursor: (scene: string): string => `Crosshair in ${scene}.`,
  describe: (file: string, reach: string): string => `${file}, reach ${reach}`,
  done: "Done",
  said: (scene: string, on: boolean): string => (on ? `${scene}'s sound playing.` : `${scene}'s sound stopped.`),
  failed: "The scene's sound could not be played.",
  sourceFailed: (file: string): string => `The sound source ${file} could not be played on this device.`,
};

export type SoundStrings = typeof pt;
export const soundStrings = (lang: string): SoundStrings => (lang.startsWith("pt") ? pt : en);
