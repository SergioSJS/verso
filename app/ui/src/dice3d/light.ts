// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The dice's light and materials, Rolai's (the maintainer, 2026-11-22: "essa
// parada da luz atrapalhando novamente, o Rolai foi tão fácil de resolver";
// for the dice, copy Rolai). Rolai draws its dice with the
// `@3d-dice/dice-box-threejs` 0.0.12 package (MIT, © 2022 3D Dice, by Frank
// Ali), at `light_intensity` 0.9 and with shadows on (its full quality),
// and that package brings three.js 0.143. What it does, read in its
// `DiceBox.setDimensions` and `DiceFactory.createMaterials`, copied here:
//
// - a spot light, colour 0xEFDFD5, at (-t/2, t/2, 3t) over the middle of the
//   table, `t` the larger half of the table the camera sees; reach 5t, cone
//   45 degrees, no penumbra, decay 1; shadows from it (a 1024 map, bias
//   0.001, near t/10, far 5t), the soft kind;
// - a hemisphere light, sky 0xFFFFBB and ground 0x676571, whose up is the
//   package's own default up, the screen's up in its world (z is the
//   height there): a face toward the top of the screen gets the sky, a face
//   toward the bottom the ground, the top faces half of each;
// - the table catches the shadows at 0.5;
// - three.js 0.143's defaults: its "legacy" lights, which multiply every
//   light by π and fade a light with a reach linearly to it; colours, the
//   face pictures and the output taken as they are (no sRGB decoding or
//   encoding); no tone mapping;
// - the materials by the die's material: "Fosco" (`none`) is a Phong
//   material (colour 0xB5B5B5, white specular, shininess 5, flat), and the
//   others a standard one with no reflections (the package sets its
//   environment's intensity to 0): metal 0xDDDDDD rough 0.5 metal 0.6,
//   wood 0xDDDDDD 0.9 / 0, glass 0xDDDDDD 0.1 / 0, and plastic — a name not
//   in the package's list — its standard material's own defaults (white,
//   rough 1, metal 0). Rolai makes every die opaque (`makeDiceOpaque`).
//
// Today's three.js (0.186) has no legacy lights: the π goes into the
// intensities, and the linear fade into the dice's shader (`legacyFade`).
// Not copied: the package's bump map of the numbers (Verso draws its own
// faces, `atlas` in stage.ts).

import {
  Color,
  HemisphereLight,
  LinearSRGBColorSpace,
  type Material as ThreeMaterial,
  MeshPhongMaterial,
  MeshStandardMaterial,
  type Scene,
  ShaderChunk,
  SpotLight,
  type Texture,
} from "three";
import { FINISHES, type Material } from "./look";

/** Rolai's `light_intensity` (apps/web/src/renderers/index.ts, LIGHT_INTENSITY). */
export const LIGHT_INTENSITY = 0.9;
/** The package's colours: the spot, the hemisphere's sky and ground. */
export const SPOT_COLOR = 0xefdfd5;
export const SKY_COLOR = 0xffffbb;
export const GROUND_COLOR = 0x676571;
/** The table's shadow (the package's desk). */
export const SHADOW_OPACITY = 0.5;

/** A colour from a hex taken as it is (three.js 0.143 did not convert). */
export const raw = (hex: number): Color => new Color().setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, LinearSRGBColorSpace);

/** The lights of the package's table over a table whose camera sees
 *  `halfX` by `halfZ` each side of its middle; added to `scene`. Our world
 *  is the package's turned: our height is its z, our -z its y (the
 *  screen's up). Returned for disposing. */
export function rolaiLights(scene: Scene, halfX: number, halfZ: number): { spot: SpotLight; sky: HemisphereLight } {
  const t = Math.max(halfX, halfZ);
  // Legacy lights: every intensity times π.
  const spot = new SpotLight(raw(SPOT_COLOR), LIGHT_INTENSITY * Math.PI, t * 5, Math.PI / 4, 0, 1);
  spot.position.set(-t / 2, t * 3, -t / 2);
  spot.target.position.set(0, 0, 0);
  spot.castShadow = true;
  spot.shadow.camera.near = t / 10;
  spot.shadow.camera.far = t * 5;
  spot.shadow.bias = 0.001;
  spot.shadow.mapSize.set(1024, 1024);
  scene.add(spot, spot.target);
  const sky = new HemisphereLight(raw(SKY_COLOR), raw(GROUND_COLOR), LIGHT_INTENSITY * Math.PI);
  // The package's up (three.js's default, its y): the screen's up, our -z.
  sky.position.set(0, 0, -1);
  scene.add(sky);
  return { spot, sky };
}

/** three.js 0.143's fade of a light with a reach (its legacy lights): linear
 *  to the reach, by `decay`; today's is the inverse square's. */
const FADE = ShaderChunk.lights_pars_begin.replace(
  /float distanceFalloff = [\s\S]*?return distanceFalloff;/,
  "if ( cutoffDistance > 0.0 && decayExponent > 0.0 ) return pow( saturate( - lightDistance / cutoffDistance + 1.0 ), decayExponent );\n\treturn 1.0;",
);

/** Whether today's three.js still has the fade where `legacyFade` puts the old one. */
export const fadeReplaced = FADE !== ShaderChunk.lights_pars_begin;

/** The material gets the legacy fade of a light with a reach. */
function legacyFade<M extends ThreeMaterial>(m: M): M {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_pars_begin>", FADE);
  };
  m.customProgramCacheKey = () => "rolai-fade";
  return m;
}

/** A die's material, the package's for `material`, with its face picture. */
export function rolaiMaterial(material: Material, map: Texture): MeshStandardMaterial | MeshPhongMaterial {
  const f = FINISHES[material];
  if (f.kind === "phong") return legacyFade(new MeshPhongMaterial({ map, color: raw(f.color), specular: raw(f.specular), shininess: f.shininess, flatShading: true }));
  return legacyFade(new MeshStandardMaterial({ map, color: raw(f.color), roughness: f.roughness, metalness: f.metalness, envMapIntensity: 0 }));
}
