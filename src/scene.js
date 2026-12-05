// Three.js view of a Board: the belt, the cake stands with their order
// cards, the stacks of layers and every animation. The Board decides what
// happens; this file keeps its clock (one tick of the belt every TICK
// seconds) and shows the result.
//
// The table lies in the (x, y) plane with the belt round the origin, and z
// comes up out of it toward the player. The order cards stand behind the
// belt (higher y) and the stacks in front of it.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { CAKE_SCALE, LAYER_H, LAYER_R, TICK } from './config.js';
import { BELT, CELLS, CELL_PITCH, STACK_Y, beltPoint, cellPos, stackPitch, stackX, standPos } from './layout.js';
import {
  BELT_TOP,
  STAND_TOP,
  TRAY_TOP,
  createBelt,
  createCard,
  createLayer,
  createStand,
  createTopping,
  createTray,
  nextTexture,
  orderTexture,
  setEnvironmentMap,
} from './models.js';

const PITCH = THREE.MathUtils.degToRad(50); // how far the camera is tipped down from straight above
const FOV = 24;
const GAME_BAND = { top: 0.185, bottom: 0.985 }; // share of the frame the level may use
const MENU_BAND = { top: 0.335, bottom: 0.6 }; // on the menu the belt is a showpiece

const RIDE_Z = BELT_TOP + 0.014; // a layer on the belt
const CARD_X = 1.5;
const CARD_Y = BELT.b + BELT.half + 0.35;
const CARD_W = 1.72;
const CARD_H = 1.935;
const NEXT_W = 1.12;
const NEXT_H = 1.4;

const HOP_TIME = 0.34; // a layer's jump from the belt onto a cake
const SERVE_AT = HOP_TIME + 0.34; // after the last layer left the belt, the cake lifts off
const SERVE_TIME = 0.42;

export const ease = {
  linear: (t) => t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
};

const lerp = (a, b, t) => a + (b - a) * t;

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NoToneMapping; // keeps the toy colours fully saturated
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    setEnvironmentMap(this.envMap);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#f6dcd0', 1.25));
    this.keyLight = new THREE.DirectionalLight('#ffffff', 1.7);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.03;
    this.keyLight.shadow.radius = 3;
    const shadowCam = this.keyLight.shadow.camera;
    shadowCam.near = 1;
    shadowCam.far = 60;
    shadowCam.left = shadowCam.bottom = -10;
    shadowCam.right = shadowCam.top = 10;
    this.scene.add(this.keyLight, this.keyLight.target);

    // The table everything stands on; it only catches shadows.
    const table = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.16 }));
    table.position.z = -0.002;
    table.receiveShadow = true;
    this.scene.add(table);

    this.camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 2, 300);

    this.world = new THREE.Group();
    this.scene.add(this.world);

    this.board = null;
    this.menu = false;
    this.belt = null;
    this.layers = []; // layer views, by layer id
    this.stacks = []; // per stack: { x, y }
    this.stands = []; // per stand: { x, y, cake, card, order, shown }
    this.nextCard = null;
    this.running = false; // is the belt moving?
    this.acc = 0; // seconds since the last tick
    this.lastState = 'playing';
    this.stuck = false;
    this.danger = 0;

    // Hooks for sound and effects; main.js fills these in.
    this.on = { land: null, place: null, complete: null, leave: null, state: null };

    this.tweens = [];
    this.time = 0;
    this.width = 360;
    this.height = 640;
    this.onFrame = null;
    this.raf = 0;

    this.v3 = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.box = new THREE.Box3();
  }

  // ------------------------------------------------------------ sizing ----

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.fitCamera();
  }

  // Backs the camera off until the level (or, on the menu, just the belt)
  // fits its band of the frame, then slides the picture to centre it there.
  fitCamera() {
    if (!this.board) return;
    const points = [];
    let band = GAME_BAND;
    const hw = BELT.a + BELT.half + 0.12;
    if (this.menu) {
      band = MENU_BAND;
      const hh = BELT.b + BELT.half + 0.15;
      for (const x of [-hw - 0.2, hw + 0.2]) points.push([x, -hh, 0], [x, hh, 0], [x, hh, 0.4]);
    } else {
      const top = [CARD_Y + CARD_H * Math.cos(PITCH), 0.4 + CARD_H * Math.sin(PITCH)];
      for (const x of [-hw, hw]) points.push([x, top[0], top[1]], [x, STACK_Y - 0.74, 0], [x, STACK_Y - 0.74, 0.3]);
    }
    const ys = points.map((p) => p[1]);
    const target = new THREE.Vector3(0, (Math.min(...ys) + Math.max(...ys)) / 2, 0);
    const back = new THREE.Vector3(0, -Math.sin(PITCH), Math.cos(PITCH));
    const camera = this.camera;
    camera.aspect = this.width / this.height;
    camera.clearViewOffset();

    const probe = new THREE.Vector3();
    const measure = (distance) => {
      camera.position.copy(target).addScaledVector(back, distance);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      let maxX = 0;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y, z] of points) {
        probe.set(x, y, z).project(camera);
        maxX = Math.max(maxX, Math.abs(probe.x));
        minY = Math.min(minY, probe.y);
        maxY = Math.max(maxY, probe.y);
      }
      return { maxX, minY, maxY };
    };

    let lo = 4;
    let hi = 250;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const m = measure(mid);
      if (m.maxX <= 0.97 && m.maxY - m.minY <= 2 * (band.bottom - band.top)) hi = mid;
      else lo = mid;
    }
    const m = measure(hi);
    const wanted = 1 - (band.top + band.bottom); // where the middle of the band is, in NDC
    const shift = (((m.maxY + m.minY) / 2 - wanted) / 2) * this.height;
    camera.setViewOffset(this.width, this.height, 0, -shift, this.width, this.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    this.keyLight.target.position.copy(target);
    this.keyLight.position.copy(target).add(new THREE.Vector3(-6, 5, 18));
  }

  // ------------------------------------------------------------- level ----

  clearWorld() {
    this.tweens.length = 0;
    this.world.traverse((o) => {
      if (!o.isMesh || o.userData.shared) return;
      o.geometry.dispose();
      o.material.dispose();
    });
    this.belt?.dispose();
    this.world.clear();
    this.belt = null;
    this.layers = [];
    this.stacks = [];
    this.stands = [];
    this.nextCard = null;
    this.acc = 0;
    this.lastState = 'playing';
    this.stuck = false;
    this.danger = 0;
  }

  // Builds the view of a fresh board. Returns the seconds the intro takes.
  loadBoard(board, { intro = true, menu = false } = {}) {
    this.clearWorld();
    this.board = board;
    this.menu = menu;
    this.running = true;

    this.belt = createBelt();
    this.world.add(this.belt.group);

    board.stands.forEach((stand, s) => {
      const pos = standPos(s);
      const model = createStand();
      model.position.set(pos.x, pos.y, 0);
      const card = createCard(CARD_W, CARD_H, PITCH);
      card.group.position.set(Math.sign(pos.x) * CARD_X, CARD_Y, 0);
      card.group.visible = !menu;
      this.world.add(model, card.group);
      this.stands[s] = { x: pos.x, y: pos.y, cake: null, card, order: stand.order, shown: 0 };
      this.stands[s].cake = this.newCake(this.stands[s]);
      this.showCard(s);
    });
    this.nextCard = createCard(NEXT_W, NEXT_H, PITCH, 0.3);
    this.nextCard.group.position.set(0, CARD_Y + 0.12, 0);
    this.world.add(this.nextCard.group);
    this.showNext();

    const count = board.heights.length;
    const traySize = Math.min(1.3, stackPitch(count) - 0.08);
    let tallest = 0;
    for (let stack = 0; stack < count; stack++) {
      const x = stackX(stack, count);
      const tray = createTray(traySize);
      tray.position.set(x, STACK_Y, 0);
      tray.visible = !menu;
      this.world.add(tray);
      this.stacks[stack] = { x, y: STACK_Y };
      tallest = Math.max(tallest, board.heights[stack]);
      for (let k = 0; k < board.heights[stack]; k++) {
        const id = board.base[stack] + k;
        const mesh = createLayer(board.color[id]);
        const z = TRAY_TOP + k * LAYER_H;
        mesh.position.set(x, STACK_Y, z);
        mesh.visible = !menu; // on the menu a layer shows up when it is sent
        this.world.add(mesh);
        this.layers[id] = { id, color: board.color[id], mesh, stack, z, place: -1, state: 'stack' }; // stack | fly | belt | hop | cake
        if (!intro) continue;
        mesh.scale.setScalar(0.001);
        this.tween({
          delay: 0.12 + stack * 0.05 + k * 0.07,
          dur: 0.3,
          ease: ease.outBack,
          update: (e) => mesh.scale.setScalar(Math.max(0.001, e)),
        });
      }
    }

    this.fitCamera();
    this.placeBelt();
    return intro ? 0.35 + tallest * 0.07 : 0;
  }

  // An empty cake on a stand; layers that land on it become its children.
  newCake(stand) {
    const group = new THREE.Group();
    group.position.set(stand.x, stand.y, STAND_TOP);
    group.scale.setScalar(CAKE_SCALE);
    this.world.add(group);
    return group;
  }

  // The card of a stand shows its order and how far the cake is.
  showCard(s) {
    const stand = this.stands[s];
    const { group, face } = stand.card;
    group.visible = !this.menu && stand.order >= 0;
    if (stand.order < 0) return;
    face.material.map = orderTexture(this.board.orders[stand.order], stand.shown);
    face.material.needsUpdate = true;
  }

  // The card in the middle shows the order that is handed out next.
  showNext() {
    const { group, face } = this.nextCard;
    const { orders, next } = this.board;
    const had = group.visible;
    group.visible = !this.menu && next < orders.length;
    if (!group.visible) return;
    const map = nextTexture(orders[next], orders.length - next - 1);
    if (face.material.map === map) return;
    face.material.map = map;
    face.material.needsUpdate = true;
    if (had) this.tween({ key: 'next', dur: 0.26, ease: ease.outBack, update: (e) => face.scale.setScalar(0.7 + 0.3 * e) });
  }

  // ---------------------------------------------------------- playback ----

  // Plays what Board.tap returned: the layer leaves its stack and arcs onto
  // the belt, where it lands the moment its place comes past.
  launch(result) {
    const view = this.layers[result.layer];
    this.cancel(`hint:${view.id}`);
    view.state = 'fly';
    view.place = result.place;
    const { mesh } = view;
    const from = { x: this.stacks[view.stack].x, y: this.stacks[view.stack].y, z: view.z };
    const to = cellPos(result.cell);
    const dur = Math.max(0.12, (result.landTick - this.board.t) * TICK - this.acc);
    const height = 0.7 + Math.hypot(to.x - from.x, to.y - from.y) * 0.18;
    mesh.scale.setScalar(1);
    mesh.visible = true;
    this.tween({
      key: `fly:${view.id}`,
      dur,
      update: (k) => {
        const e = ease.inOutCubic(k);
        mesh.position.set(lerp(from.x, to.x, e), lerp(from.y, to.y, e), lerp(from.z, RIDE_Z, e) + Math.sin(Math.PI * k) * height);
      },
      done: () => this.land(view.id),
    });
  }

  // A layer is on the belt and rides with its place from now on.
  land(id) {
    const view = this.layers[id];
    if (view.state !== 'fly') return;
    this.cancel(`fly:${id}`);
    view.state = 'belt';
    this.on.land?.(view.color);
  }

  // Plays what Board.tick returned.
  play({ events, state }) {
    for (const event of events) {
      if (event.type === 'land') this.land(event.layer);
      else if (event.type === 'place') this.place(event);
      else if (event.type === 'complete') this.complete(event);
    }
    if (state !== this.lastState) {
      this.lastState = state;
      if (state !== 'playing') this.on.state?.(state);
    }
  }

  // A layer hops off the belt onto the cake that needs it.
  place(event) {
    const view = this.layers[event.layer];
    this.land(view.id);
    view.state = 'hop';
    const stand = this.stands[event.stand];
    const cake = stand.cake;
    const { mesh } = view;
    const from = cellPos((view.place + this.board.t) % CELLS);
    const seatZ = STAND_TOP + event.seat * LAYER_H * CAKE_SCALE;
    this.tween({
      dur: HOP_TIME,
      update: (k) => {
        const e = ease.inOutCubic(k);
        mesh.position.set(lerp(from.x, stand.x, e), lerp(from.y, stand.y, e), lerp(RIDE_Z, seatZ, e) + Math.sin(Math.PI * k) * 0.95);
        mesh.scale.setScalar(lerp(1, CAKE_SCALE, e));
      },
      done: () => {
        view.state = 'cake';
        cake.add(mesh);
        mesh.position.set(0, 0, event.seat * LAYER_H);
        mesh.scale.setScalar(1);
        this.tween({
          key: `bounce:${event.stand}`,
          dur: 0.22,
          update: (k) => {
            const wave = Math.sin(Math.PI * k);
            cake.scale.set(CAKE_SCALE * (1 + wave * 0.05), CAKE_SCALE * (1 + wave * 0.05), CAKE_SCALE * (1 - wave * 0.1));
          },
        });
        stand.shown = event.seat + 1;
        this.showCard(event.stand);
        this.on.place?.(view.color, this.toClient({ x: stand.x, y: stand.y, z: seatZ + LAYER_H * CAKE_SCALE }), event.seat);
      },
    });
  }

  // A cake is finished: it gets its cherry, lifts off the stand and is
  // served, and the stand's card turns over to the next order.
  complete(event) {
    const stand = this.stands[event.stand];
    const cake = stand.cake;
    const layers = this.board.orders[event.order].length;
    const top = () => this.toClient({ x: stand.x, y: stand.y, z: cake.position.z + (layers * LAYER_H + 0.2) * CAKE_SCALE });

    this.after(HOP_TIME + 0.03, () => {
      const topping = createTopping();
      topping.position.z = layers * LAYER_H;
      cake.add(topping);
      this.tween({ dur: 0.22, ease: ease.outBack, update: (e) => topping.scale.setScalar(Math.max(0.001, e)) });
      this.on.complete?.(top());
    });

    this.after(SERVE_AT, () => {
      stand.cake = this.newCake(stand);
      let burst = false;
      this.tween({
        dur: SERVE_TIME,
        update: (k) => {
          cake.position.z = STAND_TOP + ease.outCubic(k) * 1.5;
          cake.rotation.z = k * Math.PI * 1.5;
          cake.scale.setScalar(CAKE_SCALE * (k < 0.55 ? 1 + (k / 0.55) * 0.15 : Math.max(0.001, 1.15 * (1 - (k - 0.55) / 0.45))));
          if (k >= 0.55 && !burst) {
            burst = true;
            this.on.leave?.(top());
          }
        },
        done: () => {
          cake.traverse((o) => {
            if (!o.isMesh || o.userData.shared) return;
            o.geometry.dispose();
            o.material.dispose();
          });
          cake.removeFromParent();
        },
      });
    });

    this.after(SERVE_AT + 0.1, () => {
      const { face } = stand.card;
      let turned = false;
      this.tween({
        dur: 0.3,
        update: (k) => {
          if (k >= 0.5 && !turned) {
            turned = true;
            stand.order = event.next;
            stand.shown = 0;
            this.showCard(event.stand);
            this.showNext();
          }
          face.scale.x = Math.max(0.001, Math.abs(Math.cos(Math.PI * k)));
        },
      });
    });
  }

  // ------------------------------------------------------------- hints ----

  topView(stack) {
    const height = this.board.heights[stack];
    if (!height) return null;
    const view = this.layers[this.board.base[stack] + height - 1];
    return view.state === 'stack' ? view : null;
  }

  // Idle hint: the top layer of a stack hops.
  nudge(stack) {
    const view = this.topView(stack);
    if (!view) return;
    this.tween({
      key: `hint:${view.id}`,
      dur: 0.6,
      update: (k) => {
        const wave = Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k * 0.5);
        view.mesh.position.z = view.z + wave * 0.26;
      },
      done: () => (view.mesh.position.z = view.z),
    });
  }

  // The belt is full: the layer that was tapped only shakes.
  deny(stack) {
    const view = this.topView(stack);
    if (!view) return;
    const x = this.stacks[stack].x;
    this.tween({
      key: `hint:${view.id}`,
      dur: 0.32,
      update: (k) => {
        view.mesh.position.x = x + Math.sin(k * Math.PI * 4) * (1 - k) * 0.09;
        view.mesh.position.z = view.z;
      },
      done: () => (view.mesh.position.x = x),
    });
  }

  // The belt stops and glows: nothing on it fits a cake.
  setStuck(stuck) {
    this.stuck = stuck;
    this.running = !stuck;
  }

  // ----------------------------------------------------------- per frame ----

  // Everything that rides the belt moves on with it.
  placeBelt() {
    if (!this.belt) return;
    const at = this.board.t + this.acc / TICK; // how far the belt has run, in cells
    for (let i = 0; i < CELLS; i++) {
      const p = beltPoint((i + at) * CELL_PITCH);
      const arrow = this.belt.arrows[i];
      arrow.position.x = p.x;
      arrow.position.y = p.y;
      arrow.rotation.z = p.angle;
      const q = beltPoint((i + at + 0.5) * CELL_PITCH);
      const bar = this.belt.bars[i];
      bar.position.x = q.x;
      bar.position.y = q.y;
      bar.rotation.z = q.angle;
    }
    for (const view of this.layers) {
      if (view.state !== 'belt') continue;
      const p = beltPoint((view.place + at) * CELL_PITCH);
      view.mesh.position.set(p.x, p.y, RIDE_Z);
    }
  }

  // The band glows as the belt fills up, and flashes when it is stuck.
  stepGlow(dt) {
    if (!this.belt) return;
    const { count, cap } = this.board;
    let glow = 0;
    if (this.stuck) glow = 0.6 + 0.4 * Math.sin(this.time * 16);
    else if (this.menu) glow = 0;
    else if (count >= cap) glow = 0.34 + 0.16 * Math.sin(this.time * 9);
    else if (count === cap - 1) glow = 0.14 + 0.08 * Math.sin(this.time * 5); // one place left
    this.danger = lerp(this.danger, glow, Math.min(1, dt * 10));
    this.belt.band.material.emissiveIntensity = this.danger * 0.75;
  }

  // --------------------------------------------------------- projection ----

  toClient(world) {
    const rect = this.canvas.getBoundingClientRect();
    const v = this.v3.set(world.x, world.y, world.z ?? 0).project(this.camera);
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  // The stack under a client position: its index, or -1.
  pickStack(clientX, clientY) {
    if (!this.board) return -1;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2);
    this.ray.setFromCamera(ndc, this.camera);
    const half = Math.min(0.72, stackPitch(this.stacks.length) / 2);
    let best = -1;
    let bestDist = Infinity;
    this.stacks.forEach((stack, i) => {
      const top = TRAY_TOP + Math.max(1, this.board.heights[i]) * LAYER_H + 0.06;
      this.box.min.set(stack.x - half, stack.y - 0.74, 0);
      this.box.max.set(stack.x + half, stack.y + 0.74, top);
      const hit = this.ray.ray.intersectBox(this.box, this.v3);
      if (!hit) return;
      const dist = hit.distanceTo(this.ray.ray.origin);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    return best;
  }

  // Where on screen to point at a stack: the middle of its top layer.
  stackClient(stack) {
    const { x, y } = this.stacks[stack];
    return this.toClient({ x, y: y - LAYER_R * 0.2, z: TRAY_TOP + this.board.heights[stack] * LAYER_H });
  }

  // ---------------------------------------------------------- animation ----

  tween({ key = null, delay = 0, dur = 0.3, ease: fn = ease.linear, update, done }) {
    if (key) this.cancel(key);
    this.tweens.push({ key, t: -delay, dur, fn, update, done });
  }

  cancel(key) {
    this.tweens = this.tweens.filter((tw) => tw.key !== key);
  }

  after(seconds, done) {
    this.tween({ delay: Math.max(0, seconds), dur: 0.0001, update: () => {}, done });
  }

  step(dt) {
    this.time += dt;
    const active = this.tweens;
    this.tweens = [];
    const finished = [];
    for (const tw of active) {
      tw.t += dt;
      if (tw.t < 0) {
        this.tweens.push(tw);
        continue;
      }
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(tw.fn(k), k);
      if (k < 1) this.tweens.push(tw);
      else if (tw.done) finished.push(tw.done);
    }
    for (const done of finished) done();

    if (this.board && this.running) {
      this.acc += dt;
      while (this.acc >= TICK) {
        this.acc -= TICK;
        this.play(this.board.tick());
      }
    }
    this.placeBelt();
    this.stepGlow(dt);
  }

  start() {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
      if (this.onFrame) this.onFrame(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
}
