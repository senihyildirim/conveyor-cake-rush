// Conveyor Cake Rush: boot and game flow (menu -> level -> win / fail).

import { Sfx } from './audio.js';
import { Board } from './board.js';
import { COLORS, START_COINS, STORAGE_KEY } from './config.js';
import { Fx } from './fx.js';
import { Hud } from './hud.js';
import { LEVELS } from './levels.js';
import { GameScene } from './scene.js';
import { bestMove } from './solver.js';

const IDLE_HINT_DELAY = 5; // seconds without a tap before the first hint
const IDLE_HINT_REPEAT = 3;
const WIN_CARD_DELAY = 1.25; // the last cake is served first
const FAIL_CARD_DELAY = 1.3; // seconds the stuck belt is shown before the fail card
const DEMO_GAP = 1.1; // seconds between the taps of the game playing itself on the menu

function loadSave() {
  const fallback = { coins: START_COINS, done: {}, sound: true };
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (data && typeof data.coins === 'number') return { ...fallback, ...data, done: { ...data.done } };
  } catch {
    // Private mode or corrupted data: start fresh.
  }
  return fallback;
}

function storeSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Storage unavailable; progress simply lasts for this visit.
  }
}

class Game {
  constructor() {
    this.frame = document.getElementById('frame');
    const glCanvas = document.getElementById('gl');

    this.save = loadSave();
    this.sfx = new Sfx();
    this.sfx.enabled = this.save.sound;
    this.scene = new GameScene(glCanvas);
    this.fx = new Fx(document.getElementById('fx'));
    this.levels = LEVELS.map((spec) => {
      const level = spec.build();
      return { ...spec, level, cakes: level.orders.length, layers: level.stacks.flat().length };
    });

    const withClick = (fn) => () => {
      this.sfx.click();
      fn();
    };
    this.hud = new Hud({
      pickLevel: (i) => {
        this.sfx.click();
        this.startLevel(i);
      },
      next: withClick(() => this.startLevel(this.levelIndex + 1)),
      replay: withClick(() => this.startLevel(this.levelIndex)),
      home: withClick(() => this.showMenu()),
      resume: withClick(() => this.setPaused(false)),
      openSettings: () => {
        // Only while a round is running; the end-of-level cards have their own buttons.
        if (this.state !== 'intro' && this.state !== 'playing') return;
        this.sfx.click();
        this.setPaused(true);
      },
      toggleSound: () => this.toggleSound(),
    });

    this.state = 'boot'; // menu | intro | playing | winning | losing | ended
    this.levelIndex = 0;
    this.board = null;
    this.tutorial = 0;
    this.idle = 0;
    this.demo = 0;
    this.paused = false;
    this.peak = 0; // most layers on the belt at once this round
    this.hint = { key: '', move: -1 };

    // On the menu the game plays itself, silently.
    const live = () => this.state !== 'menu';
    this.scene.on.land = () => live() && this.sfx.land();
    this.scene.on.place = (color, at, seat) => {
      if (!live()) return;
      this.sfx.place(seat);
      this.fx.spark(at.x, at.y, COLORS[color]);
    };
    this.scene.on.complete = (at) => {
      if (!live()) return;
      this.sfx.complete();
      this.fx.burst(at.x, at.y, '#ffd54a', 2);
    };
    this.scene.on.leave = (at) => {
      if (!live()) return;
      this.sfx.serve();
      this.fx.burst(at.x, at.y, '#ff9dbd');
    };
    this.scene.on.state = (state) => this.ended(state);

    glCanvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      this.tapAt(e.clientX, e.clientY);
    });
    glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointerdown', () => this.sfx.unlock(), { capture: true });
    new ResizeObserver(() => this.resize()).observe(this.frame);
    this.resize();

    this.hud.setCoins(this.save.coins);
    this.scene.onFrame = (dt) => this.frameTick(dt);
    this.scene.start();
  }

  resize() {
    const rect = this.frame.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    if (!width || !height) return;
    this.frame.style.fontSize = `${width / 36}px`;
    this.scene.resize(width, height);
    this.fx.resize(width, height);
    if (this.tutorial > 0 && this.state === 'playing') this.showTutorial();
  }

  frameTick(dt) {
    this.fx.update(dt);
    this.hud.update(dt);
    if (this.board) this.hud.setBelt(this.board.count, this.board.cap);
    this.updateIdleHint(dt);
    this.runDemo(dt);
  }

  // ------------------------------------------------------------------ flow --

  setPaused(paused) {
    this.paused = paused;
    if (paused) {
      this.hud.showSettings(this.save.sound);
    } else {
      this.idle = 0;
      this.hud.hideSettings();
    }
  }

  resetRound() {
    this.paused = false;
    this.peak = 0;
    this.demo = 0;
    this.fx.clear();
    this.hud.hideModals();
    this.hud.hideHint();
  }

  showMenu() {
    this.resetRound();
    this.state = 'menu';
    this.tutorial = 0;
    this.board = new Board(this.levels[0].level);
    this.scene.loadBoard(this.board, { menu: true });
    this.hud.showMenu(this.levels, this.save.done);
  }

  startLevel(index) {
    this.resetRound();
    this.levelIndex = Math.max(0, Math.min(this.levels.length - 1, index));
    this.hud.hideMenu();

    this.board = new Board(this.levels[this.levelIndex].level);
    const introTime = this.scene.loadBoard(this.board);
    this.hud.setLevel(this.levelIndex + 1);

    this.tutorial = this.levelIndex === 0 ? 2 : 0;
    this.idle = 0;
    this.state = 'intro';
    this.scene.after(introTime, () => {
      this.state = 'playing';
      this.showTutorial();
    });
  }

  // A tap that keeps the level winnable, worked out once per position.
  hintMove() {
    const key = `${this.board.key()}|${this.board.count}`;
    if (this.hint.key !== key) this.hint = { key, move: bestMove(this.board) };
    return this.hint.move;
  }

  showTutorial() {
    if (this.tutorial <= 0 || this.state !== 'playing') return;
    const move = this.hintMove();
    if (move < 0) return;
    this.hud.showHint(
      this.tutorial === 2
        ? 'Tap a stack! Its top layer rides the belt to the cake that needs it next.'
        : 'Layers no cake needs yet keep riding. Do not let the belt fill up!',
    );
    const at = this.scene.stackClient(move);
    const reach = this.frame.getBoundingClientRect().width * 0.12;
    this.hud.setHandPath([{ x: at.x + reach * 0.6, y: at.y + reach }, at]);
  }

  // After a few seconds without a tap, the layer that is safe to send hops.
  updateIdleHint(dt) {
    if (this.state !== 'playing' || this.paused) return;
    this.idle += dt;
    if (this.idle < IDLE_HINT_DELAY) return;
    this.idle = IDLE_HINT_DELAY - IDLE_HINT_REPEAT;
    const move = this.hintMove();
    if (move >= 0) this.scene.nudge(move);
  }

  // Behind the menu the first level plays itself, over and over.
  runDemo(dt) {
    if (this.state !== 'menu') return;
    this.demo += dt;
    if (this.demo < DEMO_GAP) return;
    this.demo = 0;
    if (this.board.state !== 'playing') {
      this.board = new Board(this.levels[0].level);
      this.scene.loadBoard(this.board, { menu: true });
      return;
    }
    const move = this.hintMove();
    const result = move >= 0 ? this.board.tap(move) : null;
    if (result?.ok) this.scene.launch(result);
  }

  toggleSound() {
    this.save.sound = !this.save.sound;
    this.sfx.enabled = this.save.sound;
    storeSave(this.save);
    this.hud.setSoundLabel(this.save.sound);
    this.sfx.click();
  }

  // ------------------------------------------------------------------ taps --

  tapAt(clientX, clientY) {
    if (this.state !== 'playing' || this.paused) return;
    const stack = this.scene.pickStack(clientX, clientY);
    if (stack >= 0) this.tap(stack);
  }

  tap(stack) {
    if (this.state !== 'playing') return;
    const result = this.board.tap(stack);
    if (!result) return;
    this.idle = 0;
    if (!result.ok) {
      // The belt is full: nothing moves and nothing is lost.
      this.scene.deny(stack);
      this.hud.shakeBelt();
      this.sfx.thud();
      return;
    }

    this.scene.launch(result);
    this.sfx.pop();
    const count = this.board.count;
    if (count > this.peak) {
      this.peak = count;
      if (count === this.board.cap - 1) this.sfx.warn();
    }
    if (this.tutorial > 0) {
      this.tutorial -= 1;
      this.hud.hideHint();
      if (this.tutorial > 0) this.scene.after(1.6, () => this.showTutorial());
      else this.scene.after(4.5, () => this.state === 'playing' && this.hud.hideHint());
    }
  }

  // The board has decided the round, on one of the belt's ticks.
  ended(state) {
    if (this.state === 'menu') return;
    if (this.state !== 'playing' && this.state !== 'intro') return;
    this.hud.hideHint();
    if (state === 'won') {
      this.state = 'winning';
      this.scene.after(WIN_CARD_DELAY, () => this.win());
    } else {
      this.state = 'losing';
      this.scene.setStuck(true);
      this.sfx.thud();
      this.sfx.warn();
      this.hud.shakeBelt();
      this.scene.after(FAIL_CARD_DELAY, () => this.lose());
    }
  }

  win() {
    if (this.state !== 'winning') return;
    this.state = 'ended';
    const level = this.levels[this.levelIndex];
    this.save.done[level.id] = true;
    this.save.coins += level.reward;
    storeSave(this.save);
    this.fx.confetti();
    this.sfx.win();
    this.hud.setCoins(this.save.coins, true);
    this.scene.after(0.75, () => {
      this.hud.showWin({
        reward: level.reward,
        cakes: level.cakes,
        peak: this.peak,
        cap: this.board.cap,
        hasNext: this.levelIndex < this.levels.length - 1,
      });
    });
  }

  lose() {
    if (this.state !== 'losing') return;
    this.state = 'ended';
    this.sfx.lose();
    this.hud.showFail({ cakesLeft: this.board.ordersLeft() });
  }

  // Debug helper: plays the hinted tap.
  autoTap() {
    if (this.state !== 'playing') return -1;
    const move = this.hintMove();
    if (move >= 0) this.tap(move);
    return move;
  }
}

async function boot() {
  const params = new URLSearchParams(location.search);
  const loading = document.getElementById('loading');

  if (params.has('sim')) {
    const target = document.getElementById('sim-report');
    target.classList.add('show');
    loading.classList.add('hidden');
    import('./sim.js').then((sim) => sim.renderReport(target));
    return;
  }

  // The order cards are drawn with the game font, so wait for it (briefly).
  try {
    await Promise.race([document.fonts.load("700 80px 'Fredoka'"), new Promise((resolve) => setTimeout(resolve, 1500))]);
  } catch {
    // The cards fall back to the system font.
  }

  let game;
  try {
    game = new Game();
  } catch (error) {
    console.error(error);
    loading.textContent = 'This device could not start WebGL.';
    return;
  }
  window.CR = game;

  const level = Number.parseInt(params.get('level') ?? '', 10);
  if (Number.isInteger(level) && level >= 1 && level <= game.levels.length) game.startLevel(level - 1);
  else game.showMenu();
  requestAnimationFrame(() => game.hud.hideLoading());
}

boot();
