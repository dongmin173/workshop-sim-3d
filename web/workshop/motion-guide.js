import { OPEN_HAND, CLOSED_HAND, paintHand } from './hand-model.js';
import { clamp, isDriver } from './project.js';

const grab = (at, release = false) => ({ kind: release ? 'release' : 'grab', at });
const move = (from, to, action) => ({ kind: 'move', from, to, action });
const indexFinger = (at, hold) => ({ kind: 'index', at, hold });

// Use the same projected hand targets and grip state as the input handlers.
export function currentMotion({ s, g, station, held, latched, point, gripClosed, gripPending,
  grabOffset, sawTowardB, hammerArmed }) {
  const stage = g.machineStage || g.drillStage;
  if (stage) {
    if (['direction', 'trigger', 'fire'].includes(stage)) return indexFinger(g.pick, stage === 'trigger');
    const tool = g.machineStage ? station.machines : station.drill;
    if (tool.dragging && g.dest) return move(g.pick, g.dest, stage);
    return grab(g.pick, !tool.ready && gripClosed);
  }

  if (g.item && held) {
    if (station.placementLocked) return grab(point, true);
    // Grabbing the edge of a board offsets the required hand destination.
    const dest = grabOffset ? station.screen(station.target.clone().sub(grabOffset)) : g.dest;
    return move(point, dest, s);
  }
  const pickup = g.item || g.pick;
  if (!pickup) return null;
  if (!held) {
    const at = latched ? { x: g.c.x + g.r, y: g.c.y } : pickup;
    if (gripPending && point) return move(point, at, 'approach');
    return grab(at);
  }
  if (s === 'cut') return move(point, sawTowardB ? g.b : g.a, sawTowardB ? 'saw-b' : 'saw-a');
  if (isDriver(s)) {
    if (!latched) return move(point, g.align, 'align');
    return { kind: 'turn', from: point, center: g.c, radius: g.r };
  }
  if (s === 'nail') {
    // The resting grip lies just beyond the pull line, allowing the smoothed cursor to cross it.
    return move(point, hammerArmed ? g.strike : g.pick, hammerArmed ? 'strike' : 'pull');
  }
  return null;
}

function ease(phase, start, end) {
  const t = clamp((phase - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
}
function between(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function sampleMotion(motion, origin, phase) {
  let at = motion.at, curl = 1, indexCurl = 1;
  switch (motion.kind) {
    case 'grab':
    case 'release':
      curl = ease(phase, 0.16, 0.65);
      if (motion.kind === 'release') curl = 1 - curl;
      indexCurl = curl;
      break;
    case 'move':
      at = between(origin, motion.to, ease(phase, 0.12, 0.78));
      break;
    case 'turn': {
      const { center, radius } = motion;
      const start = Math.atan2(origin.y - center.y, origin.x - center.x);
      const angle = start + Math.PI * ease(phase, 0.26, 0.87);
      const rim = { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
      at = between(origin, rim, ease(phase, 0.05, 0.24));
      break;
    }
    case 'index':
      indexCurl = 1 - ease(phase, 0.09, 0.29) + ease(phase, 0.39, 0.55);
      break;
  }
  return { at, curl, indexCurl };
}

export class MotionGuide {
  constructor() {
    // Composite the palm and fingers together so overlapping joints stay translucent.
    this.sprite = document.createElement('canvas');
    this.sprite.width = 120;
    this.sprite.height = 144;
    this.ink = this.sprite.getContext('2d');
    this.reset();
  }
  reset() {
    this.key = null;
  }
  draw(ctx, state, time) {
    const motion = currentMotion(state);
    if (!motion) {
      this.reset();
      return;
    }
    const key = [state.g.machineStage || state.g.drillStage || state.s, motion.kind, motion.action].join('/');
    const period = motion.hold ? 4600 : 2200;
    if (key !== this.key || time - this.started >= period) {
      this.key = key;
      this.started = time;
      // Keep each example's starting point steady while the real hand moves.
      this.origin = motion.from;
    }
    const phase = (time - this.started) / period;
    const { at, curl, indexCurl } = sampleMotion(motion, this.origin, phase);
    const joints = OPEN_HAND.map(([x, y], i) => {
      const [cx, cy] = CLOSED_HAND.get(i) || OPEN_HAND[i];
      const bend = i >= 6 && i <= 8 ? indexCurl : curl;
      return { x: 60 - 7 * (x + (cx - x) * bend), y: 90 + 7 * (y + (cy - y) * bend) };
    });
    this.ink.clearRect(0, 0, this.sprite.width, this.sprite.height);
    paintHand(this.ink, joints, 12, '#a5e9ff');
    ctx.save();
    ctx.globalAlpha = 0.65 * (1 - ease(phase, 0.88, 1));
    ctx.drawImage(this.sprite, at.x - 60, at.y - 90);
    ctx.restore();
  }
}
