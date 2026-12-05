// Procedural models and textures: the cake layers, the belt, the cake stands,
// the trays and the order cards. No model or image files.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { COLORS, LAYER_H, LAYER_R } from './config.js';
import { BELT, CELLS } from './layout.js';

const CREAM = '#fff3dc';
const PAD = '#ecdcc3';
const ICING = '#fffaf3';
const ROSE = '#ff9dbd';
const ROSE_DARK = '#f0739d';
const BAND = '#cdc6ee';
const BAND_DARK = '#a79fd8';
const INK = '#4b3020';
const WOOD = '#d9a66b';

export const BELT_TOP = 0.2; // height of the moving band
export const STAND_TOP = 0.5; // height a cake stands at
export const TRAY_TOP = 0.14;

let environmentMap = null;
export function setEnvironmentMap(texture) {
  environmentMap = texture;
}

// ------------------------------------------------------------- helpers ----

function paint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const count = g.attributes.position.count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    data[i * 3] = c.r;
    data[i * 3 + 1] = c.g;
    data[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return g;
}

export function lighten(color, amount) {
  return new THREE.Color(color).lerp(new THREE.Color('#ffffff'), amount);
}

export function darken(color, amount) {
  return new THREE.Color(color).lerp(new THREE.Color('#1a1626'), amount);
}

const css = (color) => `#${color.getHexString()}`;

// A rectangle with truly round corners, drawn into a Shape or a Path.
function roundedPath(path, hw, hh, radius) {
  const r = Math.min(radius, hw, hh);
  path.moveTo(-hw + r, -hh);
  path.lineTo(hw - r, -hh);
  path.absarc(hw - r, -hh + r, r, -Math.PI / 2, 0, false);
  path.lineTo(hw, hh - r);
  path.absarc(hw - r, hh - r, r, 0, Math.PI / 2, false);
  path.lineTo(-hw + r, hh);
  path.absarc(-hw + r, hh - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(-hw, -hh + r);
  path.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}

// A rounded slab lying in (x, y), spanning z in [z0, z0 + depth].
function slab(shape, z0, depth, bevel) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geometry.translate(0, 0, z0 + bevel);
  return geometry;
}

// Turns a profile of [radius, height] points around the z axis.
function lathe(profile, segments = 40) {
  const geometry = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    segments,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function plasticMaterial(extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.3,
    envMap: environmentMap,
    envMapIntensity: 0.3,
    ...extra,
  });
}

function matteMaterial(extra = {}) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
    envMap: environmentMap,
    envMapIntensity: 0.15,
    ...extra,
  });
}

// A canvas texture with something drawn on it, made once per key.
const textureCache = new Map();
function drawn(key, width, height, draw) {
  if (!textureCache.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    textureCache.set(key, texture);
  }
  return textureCache.get(key);
}

// --------------------------------------------------------- cake layers ----

const CREAM_H = 0.055;
const layerGeometries = new Map();
let layerSkin = null;

// A sponge of its colour on a line of cream, which keeps the layers apart
// when they lie on each other. It stands on z = 0.
function layerGeometry(color) {
  if (!layerGeometries.has(color)) {
    const hex = COLORS[color];
    const r = LAYER_R - 0.03;
    const cream = lathe([
      [LAYER_R - 0.06, 0],
      [LAYER_R, 0.014],
      [LAYER_R, CREAM_H - 0.008],
      [r, CREAM_H + 0.008],
    ]);
    const sponge = lathe([
      [r, CREAM_H],
      [r, LAYER_H - 0.045],
      [r - 0.045, LAYER_H],
    ]);
    const top = lathe([
      [r - 0.045, LAYER_H],
      [0, LAYER_H],
    ]);
    layerGeometries.set(color, mergeGeometries([paint(cream, ICING), paint(sponge, hex), paint(top, css(lighten(hex, 0.2)))]));
  }
  return layerGeometries.get(color);
}

// Layers share their geometry and their material; neither is ever disposed.
export function createLayer(color) {
  layerSkin ??= plasticMaterial({ side: THREE.DoubleSide, roughness: 0.62, clearcoat: 0.25, envMapIntensity: 0.25 });
  const mesh = new THREE.Mesh(layerGeometry(color), layerSkin);
  mesh.userData.shared = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// What crowns a finished cake: a swirl of cream with a cherry.
export function createTopping() {
  const cream = new THREE.SphereGeometry(0.2, 20, 12);
  cream.scale(1, 1, 0.6);
  cream.translate(0, 0, 0.07);
  const tip = new THREE.SphereGeometry(0.12, 16, 10);
  tip.scale(1, 1, 0.8);
  tip.translate(0, 0, 0.17);
  const cherry = new THREE.SphereGeometry(0.105, 18, 12);
  cherry.translate(0, 0, 0.3);
  const mesh = new THREE.Mesh(
    mergeGeometries([paint(cream, ICING), paint(tip, ICING), paint(cherry, '#e8243c')]),
    plasticMaterial({ roughness: 0.35, clearcoat: 0.7 }),
  );
  mesh.castShadow = true;
  return mesh;
}

// ------------------------------------------------------------ the belt ----

// The belt's outline moved `outer` out from its centre line, with a hole
// moved `inner` out from it (so negative for the inside).
function ringShape(outer, inner) {
  const shape = roundedPath(new THREE.Shape(), BELT.a + outer, BELT.b + outer, BELT.r + outer);
  shape.holes.push(roundedPath(new THREE.Path(), BELT.a + inner, BELT.b + inner, BELT.r + inner));
  return shape;
}

function ginghamTexture() {
  const texture = drawn('gingham', 128, 128, (ctx, W, H) => {
    ctx.fillStyle = '#fff6ee';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255, 143, 177, 0.3)';
    ctx.fillRect(0, 0, W / 2, H);
    ctx.fillRect(0, 0, W, H / 2);
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// The belt and the counter inside it. `band` is the moving surface, which
// glows when the belt is nearly full; `bars` and `arrows` are the things the
// scene moves along it, one of each per cell.
export function createBelt() {
  const group = new THREE.Group();
  const { half, band: bandHalf } = BELT;

  const frame = new THREE.Mesh(
    mergeGeometries([
      paint(slab(ringShape(half, -half), 0, BELT_TOP, 0.03), CREAM),
      paint(slab(ringShape(half, bandHalf), BELT_TOP - 0.02, 0.15, 0.03), ICING),
      paint(slab(ringShape(-bandHalf, -half), BELT_TOP - 0.02, 0.15, 0.03), ICING),
    ]),
    plasticMaterial(),
  );
  frame.castShadow = true;
  frame.receiveShadow = true;

  const surface = new THREE.ShapeGeometry(ringShape(bandHalf, -bandHalf), 14);
  surface.translate(0, 0, BELT_TOP + 0.002);
  const band = new THREE.Mesh(
    surface,
    new THREE.MeshStandardMaterial({ color: BAND, roughness: 0.75, emissive: '#ff4a4a', emissiveIntensity: 0, envMap: environmentMap, envMapIntensity: 0.15 }),
  );
  band.receiveShadow = true;

  // The counter in the middle, with a tablecloth.
  const inside = roundedPath(new THREE.Shape(), BELT.a - half, BELT.b - half, BELT.r - half);
  const counter = new THREE.Mesh(paint(slab(inside, 0, 0.1, 0.02), CREAM), plasticMaterial());
  counter.receiveShadow = true;
  const cloth = new THREE.ShapeGeometry(roundedPath(new THREE.Shape(), BELT.a - half - 0.1, BELT.b - half - 0.1, 0.3), 10);
  const uv = cloth.attributes.uv;
  const pos = cloth.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.9, pos.getY(i) / 0.9);
  cloth.translate(0, 0, 0.102);
  const tablecloth = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ map: ginghamTexture(), roughness: 0.9, envMap: environmentMap, envMapIntensity: 0.1 }));
  tablecloth.receiveShadow = true;

  group.add(frame, band, counter, tablecloth);

  const barGeometry = new THREE.BoxGeometry(0.05, bandHalf * 2 - 0.04, 0.012);
  const barMaterial = new THREE.MeshStandardMaterial({ color: BAND_DARK, roughness: 0.8 });
  const chevron = new THREE.Shape();
  chevron.moveTo(-0.13, 0.19);
  chevron.lineTo(0.03, 0);
  chevron.lineTo(-0.13, -0.19);
  chevron.lineTo(-0.02, -0.19);
  chevron.lineTo(0.14, 0);
  chevron.lineTo(-0.02, 0.19);
  chevron.closePath();
  const arrowGeometry = new THREE.ShapeGeometry(chevron);
  const arrowMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, toneMapped: false });
  const bars = [];
  const arrows = [];
  for (let i = 0; i < CELLS; i++) {
    const bar = new THREE.Mesh(barGeometry, barMaterial);
    const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);
    bar.userData.shared = arrow.userData.shared = true;
    bar.position.z = BELT_TOP + 0.008;
    arrow.position.z = BELT_TOP + 0.006;
    bar.receiveShadow = true;
    bars.push(bar);
    arrows.push(arrow);
    group.add(bar, arrow);
  }
  // The shared geometries and materials go when the belt does.
  const dispose = () => {
    barGeometry.dispose();
    barMaterial.dispose();
    arrowGeometry.dispose();
    arrowMaterial.dispose();
  };
  return { group, band, bars, arrows, dispose };
}

// ---------------------------------------------------- stands and trays ----

// A cake stand: a rose foot and a plate with a rose rim. The plate's top is at STAND_TOP.
export function createStand() {
  const foot = lathe([
    [0, 0.1],
    [0.5, 0.1],
    [0.56, 0.15],
    [0.5, 0.2],
    [0.22, 0.25],
    [0.15, 0.34],
    [0.2, 0.42],
    [0.3, 0.44],
  ]);
  const plate = lathe([
    [0.2, 0.41],
    [0.72, 0.44],
    [0.82, 0.48],
    [0.8, STAND_TOP],
    [0.7, STAND_TOP],
  ]);
  const dish = lathe([
    [0.7, STAND_TOP],
    [0, STAND_TOP],
  ]);
  const doily = lathe([
    [0, 0.106],
    [0.9, 0.106],
    [0.9, 0.112],
  ]);
  const mesh = new THREE.Mesh(mergeGeometries([paint(foot, ROSE_DARK), paint(plate, ROSE), paint(dish, ICING), paint(doily, '#ffffff')]), plasticMaterial({ side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// The board a stack of layers stands on.
export function createTray(size) {
  const base = slab(roundedPath(new THREE.Shape(), size / 2, size / 2, 0.3), 0, TRAY_TOP, 0.04);
  const pad = lathe([
    [0, TRAY_TOP + 0.002],
    [LAYER_R + 0.04, TRAY_TOP + 0.002],
  ]);
  const mesh = new THREE.Mesh(mergeGeometries([paint(base, CREAM), paint(pad, PAD)]), plasticMaterial({ side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------- order cards ----

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// One layer the way a card shows it: a bar of its colour with icing on top.
function drawLayer(ctx, color, x, y, w, h) {
  const hex = COLORS[color];
  roundRect(ctx, x, y, w, h, h * 0.3);
  ctx.fillStyle = hex;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = css(darken(hex, 0.14));
  ctx.fillRect(x, y + h * 0.78, w, h * 0.22);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h * 0.26);
  ctx.restore();
}

// The card over a stand: the cake that is ordered, bottom layer at the
// bottom. Layers already on the cake are faded and ticked, and the one it
// takes next is marked.
export function orderTexture(colors, progress) {
  return drawn(`order:${colors.join(',')}:${progress}`, 256, 288, (ctx, W, H) => {
    roundRect(ctx, 8, 8, W - 16, H - 16, 40);
    ctx.fillStyle = '#fffdf8';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = ROSE;
    ctx.stroke();

    const barW = 132;
    const barH = 44;
    const gap = 6;
    const x = (W - barW) / 2 + 12;
    const baseY = H - 62;
    // the plate
    roundRect(ctx, x - 22, baseY + 2, barW + 44, 14, 7);
    ctx.fillStyle = ROSE_DARK;
    ctx.fill();
    roundRect(ctx, W / 2 - 16 + 12, baseY + 12, 32, 20, 6);
    ctx.fill();

    colors.forEach((color, i) => {
      const y = baseY - (i + 1) * (barH + gap) + gap;
      ctx.globalAlpha = i < progress ? 0.3 : 1;
      drawLayer(ctx, color, x, y, barW, barH);
      ctx.globalAlpha = 1;
      if (i < progress) {
        ctx.beginPath();
        ctx.moveTo(x + barW / 2 - 16, y + barH / 2 + 1);
        ctx.lineTo(x + barW / 2 - 4, y + barH / 2 + 12);
        ctx.lineTo(x + barW / 2 + 18, y + barH / 2 - 11);
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#3fbf4a';
        ctx.stroke();
      } else if (i === progress) {
        roundRect(ctx, x - 5, y - 5, barW + 10, barH + 10, barH * 0.38);
        ctx.lineWidth = 6;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 44, y + barH / 2 - 15);
        ctx.lineTo(x - 18, y + barH / 2);
        ctx.lineTo(x - 44, y + barH / 2 + 15);
        ctx.closePath();
        ctx.fillStyle = INK;
        ctx.fill();
      }
    });
  });
}

// The smaller card between them: the order that comes after, and how many
// more wait behind it.
export function nextTexture(colors, more) {
  return drawn(`next:${colors.join(',')}:${more}`, 192, 240, (ctx, W, H) => {
    roundRect(ctx, 6, 6, W - 12, H - 12, 32);
    ctx.fillStyle = '#fff4e2';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#e6c9a2';
    ctx.stroke();
    ctx.fillStyle = '#a17a52';
    ctx.font = "700 38px 'Fredoka', system-ui, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NEXT', W / 2, 42);

    const barW = 92;
    const barH = 30;
    const gap = 4;
    const x = (W - barW) / 2;
    const baseY = H - 34;
    colors.forEach((color, i) => drawLayer(ctx, color, x, baseY - (i + 1) * (barH + gap) + gap, barW, barH));

    if (more > 0) {
      ctx.beginPath();
      ctx.arc(W - 40, H - 44, 30, 0, Math.PI * 2);
      ctx.fillStyle = ROSE_DARK;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = "700 34px 'Fredoka', system-ui, sans-serif";
      ctx.fillText(`+${more}`, W - 40, H - 42);
    }
  });
}

// A card on a post. It stands at the group's origin and leans back by
// `pitch` so it faces the camera. `face` is the mesh that carries the texture.
export function createCard(width, height, pitch, lift = 0.4) {
  const group = new THREE.Group();
  const up = new THREE.Vector3(0, Math.cos(pitch), Math.sin(pitch));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false }));
  face.position.set(0, 0, lift).addScaledVector(up, height / 2);
  face.rotation.x = pitch;
  face.renderOrder = 2;

  const postGeometry = new THREE.CylinderGeometry(0.05, 0.06, lift + 0.3, 12);
  postGeometry.rotateX(Math.PI / 2);
  postGeometry.translate(0, -0.03, (lift + 0.3) / 2);
  const post = new THREE.Mesh(paint(postGeometry, WOOD), matteMaterial());
  post.castShadow = true;
  group.add(post, face);
  return { group, face };
}
