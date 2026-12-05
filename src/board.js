// Game rules, with no rendering. A Board holds the stacks of cake layers, the
// belt and the cake stands with their orders. The belt moves one cell every
// tick, and everything is decided on a tick; the scene only shows it.
//
// A tap sends the top layer of a stack onto the belt. A layer riding past a
// stand hops onto the cake there when it is the layer that cake needs next;
// every other layer keeps riding and takes up one of the belt's places. A
// finished cake is served and the stand takes the next order. The level is
// won when every order is served, and lost when the belt is full and none of
// its layers fits a cake.

import { CAP, HOP_TICKS, SERVE_TICKS, STANDS } from './config.js';
import { CELLS, entryCell, stationCells } from './layout.js';

const mod = (value, n) => ((value % n) + n) % n;

export class Board {
  // level: { stacks: [[colour, ...bottom to top], ...], orders: [[colour, ...bottom to top], ...], cap? }
  constructor(level) {
    this.level = level;
    this.cap = level.cap ?? CAP;
    this.orders = level.orders;

    this.base = []; // id of the bottom layer of each stack
    this.color = []; // colour per layer id
    for (const stack of level.stacks) {
      this.base.push(this.color.length);
      this.color.push(...stack);
    }
    this.heights = Uint8Array.from(level.stacks, (stack) => stack.length); // layers still in each stack
    this.stacked = this.color.length; // layers still in the stacks
    this.entries = level.stacks.map((_, stack) => entryCell(stack, level.stacks.length));

    // A layer rides in a place of the belt. Place p is at cell (p + t) % CELLS.
    this.ring = new Int16Array(CELLS).fill(-1); // layer id per place
    this.landed = new Uint8Array(this.color.length); // on the belt, no longer in the air
    this.incoming = []; // layers on their way to the belt: { layer, at }
    this.count = 0; // layers on the belt or on their way to it
    this.onBelt = {}; // the same, per colour

    this.next = 0; // the next order to hand out
    this.stations = [];
    this.stands = [];
    for (let stand = 0; stand < STANDS; stand++) {
      this.stations.push(stationCells(stand));
      this.stands.push({ order: this.next < this.orders.length ? this.next++ : -1, progress: 0, readyAt: 0 });
    }
    this.served = 0;
    this.t = 0;
    this.state = 'playing'; // 'playing' | 'won' | 'lost'
  }

  clone() {
    const copy = Object.create(Board.prototype);
    Object.assign(copy, this);
    copy.heights = this.heights.slice();
    copy.ring = this.ring.slice();
    copy.landed = this.landed.slice();
    copy.incoming = this.incoming.map((entry) => ({ ...entry }));
    copy.onBelt = { ...this.onBelt };
    copy.stands = this.stands.map((stand) => ({ ...stand }));
    return copy;
  }

  // Identifies a position for the solver: what is left in the stacks and how
  // far the cakes are. What rides the belt follows from those.
  key() {
    return `${this.heights.join('')}|${this.next}|${this.stands.map((s) => `${s.order}.${s.progress}`).join('|')}`;
  }

  // ---------------------------------------------------------------- stacks --

  // The colour on top of a stack, or null when it is empty.
  top(stack) {
    const height = this.heights[stack];
    return height ? this.color[this.base[stack] + height - 1] : null;
  }

  // Stacks that can be tapped right now.
  moves() {
    if (this.state !== 'playing' || this.count >= this.cap) return [];
    const out = [];
    for (let stack = 0; stack < this.heights.length; stack++) if (this.heights[stack]) out.push(stack);
    return out;
  }

  // ---------------------------------------------------------------- stands --

  // The colour a stand's cake takes next, or null when it has no order. A
  // stand that is still serving already counts with its new order.
  need(stand) {
    const { order, progress } = this.stands[stand];
    return order < 0 ? null : this.orders[order][progress];
  }

  ordersLeft() {
    return this.orders.length - this.served;
  }

  // Is something still going to happen without a tap?
  pending() {
    if (this.incoming.length) return true;
    for (let stand = 0; stand < this.stands.length; stand++) {
      const color = this.need(stand);
      if (color && this.onBelt[color] > 0) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------- tap --

  // Sends the top layer of a stack to the belt. Returns null when the tap
  // does nothing, { ok: false, why: 'full' } when the belt has no place left,
  // and otherwise { ok: true, stack, layer, color, place, cell, landTick }:
  // the layer lands in `place` when that passes `cell`, at tick `landTick`.
  tap(stack) {
    if (this.state !== 'playing' || !this.heights[stack]) return null;
    if (this.count >= this.cap) return { ok: false, why: 'full', stack };

    const layer = this.base[stack] + --this.heights[stack];
    this.stacked--;
    const color = this.color[layer];
    const cell = this.entries[stack];
    let at = this.t + HOP_TICKS;
    while (this.ring[mod(cell - at, CELLS)] >= 0) at++; // the first free place to come past
    const place = mod(cell - at, CELLS);
    this.ring[place] = layer;
    this.incoming.push({ layer, at });
    this.count++;
    this.onBelt[color] = (this.onBelt[color] ?? 0) + 1;
    return { ok: true, stack, layer, color, place, cell, landTick: at };
  }

  // ------------------------------------------------------------------ tick --

  // Moves the belt on by one cell. Returns { events, state }; events are, in
  // order, { type: 'place', layer, color, stand, seat } for a layer that
  // hops onto a cake, { type: 'complete', stand, order, next } for a cake
  // that is finished (next is the stand's new order, or -1) and { type:
  // 'land', layer } for a tapped layer that reaches the belt.
  tick(record = true) {
    this.t++;
    const events = record ? [] : null;
    if (this.state !== 'playing') return { events, state: this.state };

    for (let s = 0; s < this.stands.length; s++) {
      const stand = this.stands[s];
      if (stand.order < 0 || this.t < stand.readyAt) continue;
      for (const cell of this.stations[s]) {
        const place = mod(cell - this.t, CELLS);
        const layer = this.ring[place];
        if (layer < 0 || !this.landed[layer]) continue;
        const order = this.orders[stand.order];
        const color = this.color[layer];
        if (color !== order[stand.progress]) continue;
        this.ring[place] = -1;
        this.count--;
        this.onBelt[color]--;
        events?.push({ type: 'place', layer, color, stand: s, seat: stand.progress });
        stand.progress++;
        if (stand.progress < order.length) continue;
        const done = stand.order;
        this.served++;
        stand.order = this.next < this.orders.length ? this.next++ : -1;
        stand.progress = 0;
        stand.readyAt = this.t + SERVE_TICKS;
        events?.push({ type: 'complete', stand: s, order: done, next: stand.order });
        break;
      }
    }

    // A layer that lands now rides on before a stand looks at it.
    if (this.incoming.length) {
      this.incoming = this.incoming.filter((entry) => {
        if (entry.at > this.t) return true;
        this.landed[entry.layer] = 1;
        events?.push({ type: 'land', layer: entry.layer });
        return false;
      });
    }

    if (this.served === this.orders.length) this.state = 'won';
    else if ((this.count >= this.cap || this.stacked === 0) && !this.pending()) this.state = 'lost';
    return { events, state: this.state };
  }

  // Lets the belt run until nothing more happens without a tap.
  settle() {
    for (let i = 0; i < CELLS * 16 && this.state === 'playing' && this.pending(); i++) this.tick(false);
  }
}
