// Shared constants for Conveyor Cake Rush.

export const COLORS = {
  pink: '#ff5c9d',
  yellow: '#ffc21a',
  purple: '#a45cff',
  choco: '#8d5636',
  mint: '#35d0a0',
  blue: '#3d9bff',
};

export const COLOR_LABELS = {
  pink: 'PINK',
  yellow: 'YELLOW',
  purple: 'PURPLE',
  choco: 'CHOCO',
  mint: 'MINT',
  blue: 'BLUE',
};

export const STANDS = 2; // cakes being built at the same time
export const CAP = 6; // layers the belt carries; the level is lost when it is full and stuck

// The belt moves one cell every tick. Everything the rules decide happens on
// a tick, so a level plays out the same way every time.
export const TICK = 0.2; // seconds
export const HOP_TICKS = 2; // the least a tapped layer takes to reach the belt
export const SERVE_TICKS = 6; // how long a stand is busy while its cake is served

export const STORAGE_KEY = 'cakerush.save.v1';
export const START_COINS = 500;

// World sizes. The table lies in the (x, y) plane and z comes up out of it
// toward the player.
export const LAYER_R = 0.5;
export const LAYER_H = 0.24;
export const CAKE_SCALE = 1.2; // layers are a little bigger on a cake than on the belt
