export const RAW_LENGTH = 2140;
export const KERF = 2;
export const STOCK_WIDTH = 180;
export const BRACE_WIDTH = (STOCK_WIDTH - KERF) / 2;
export const CROSSCUTS = 5;
export const TOTAL_CUTS = CROSSCUTS + 1;
export const PARTS = [
  { id: 'left', name: '왼쪽 옆판', length: 450 },
  { id: 'right', name: '오른쪽 옆판', length: 450 },
  { id: 'base', name: '바닥판', length: 300 },
  { id: 'middle', name: '중간 선반', length: 300 },
  { id: 'top', name: '윗판', length: 300 },
  { id: 'upperBack', name: '위쪽 보강판', length: 330, width: BRACE_WIDTH },
  { id: 'lowerBack', name: '아래쪽 보강판', length: 330, width: BRACE_WIDTH },
];
export const STEPS = [
  '원판 놓기',
  '판자 자르기',
  '선반 받침 나사 조이기',
  'ㄴ자 조립 · 나사 2개',
  'ㄷ자 조립 · 나사 2개',
  'ㅁ자 조립 · 나사 4개',
  '위·아래 보강판 고정',
  '책장 틀 세우기',
  '중간 선반 얹기',
];

// Part indices follow the cut list. Each joint is fastened before the next board is added.
const actions = [];
function add(stage, kind, ...indices) {
  for (const index of indices) actions.push({ stage, kind, index });
}
add(0, 'stock', 0);
add(1, 'cut', 0, 1, 2, 3, 4, 5);
add(2, 'support', 0, 1, 2, 3);
add(3, 'frame', 0, 2);
add(3, 'screw', 0, 1);
add(4, 'frame', 4);
add(4, 'screw', 2, 3);
add(5, 'frame', 1);
add(5, 'screw', 4, 5, 6, 7);
add(6, 'back', 5);
add(6, 'nail', 0, 1, 2, 3);
add(6, 'back', 6);
add(6, 'nail', 4, 5, 6, 7);
add(7, 'stand', 0);
add(8, 'shelf', 3);
const done = { stage: STEPS.length, kind: 'done', index: 0 };
export const currentAction = (p) => actions[p.step] ?? done;
export const isDriver = (kind) => kind === 'support' || kind === 'screw';
export const cutsMade = (p) => clamp(p.step - 1, 0, TOTAL_CUTS);
export function completed(p, kind, index = 0) {
  const step = actions.findIndex((a) => a.kind === kind && a.index === index);
  return step >= 0 && p.step > step;
}
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// All lengths and offsets in the cut list are integer millimetres.
export function splitBoard(board, length) {
  if (length <= 0 || length + KERF >= board.length) throw Error('재단 치수를 확인하세요.');
  return [
    { start: board.start, length },
    { start: board.start + length + KERF, length: board.length - length - KERF },
  ];
}
export function cutList(count) {
  const pieces = [];
  let stock = { start: 0, length: RAW_LENGTH };
  for (let i = 0; i < Math.min(count, CROSSCUTS); i++) {
    const [piece, rest] = splitBoard(stock, PARTS[i].length);
    pieces.push(piece);
    stock = rest;
  }
  if (count === TOTAL_CUTS) {
    for (const widthStart of [0, BRACE_WIDTH + KERF])
      pieces.push({ ...stock, width: BRACE_WIDTH, widthStart });
    stock = null;
  }
  return { pieces, stock };
}
export function fresh() {
  return { version: 3, step: 0, amount: 0, drillSetup: 'bare',
    sawPlugged: false, tackerSetup: 'bare', tackerNails: 0 };
}
export function advance(p) {
  if (p.step < actions.length) p.step++;
  p.amount = 0;
}
export function valid(p) {
  if (p?.version !== 3 || !Number.isInteger(p.step) || p.step < 0 || p.step > actions.length)
    return false;
  const { kind } = currentAction(p);
  if (isDriver(kind)) return Number.isFinite(p.amount) && p.amount >= 0 && p.amount < 180;
  if (kind === 'nail') return Number.isInteger(p.amount) && p.amount >= 0 && p.amount < 3;
  return p.amount === 0;
}
export const SAVE_KEY = 'one-board-workshop-v3';
function migrateV2(p) {
  if (!Number.isInteger(p.step) || p.step < 0 || p.step > 29) return null;
  // Keep the old joint or upper nail in progress. The old shelf resumes at the new lower brace.
  if (p.step === 29) p.step = actions.length;
  else if (p.step >= 6 && p.step <= 22 && !(p.step === 6 && p.amount === 0)) p.step++;
  p.version = 3;
  return p;
}
export function restore() {
  try {
    const saved = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem('one-board-workshop-v2');
    if (saved !== null) {
      let p = JSON.parse(saved);
      if (p?.version === 2) p = migrateV2(p);
      if (!valid(p)) return fresh();
      if (!['bare', 'fitted', 'forward'].includes(p.drillSetup)) {
        // Older saves have no tool state. Resume fastening with the battery installed.
        p.drillSetup = cutsMade(p) >= CROSSCUTS ? 'fitted' : 'bare';
      }
      p.sawPlugged = p.sawPlugged === true;
      if (!['bare', 'hose', 'powered'].includes(p.tackerSetup)) p.tackerSetup = 'bare';
      if (p.tackerSetup !== 'powered' || !Number.isInteger(p.tackerNails) || p.tackerNails < 0 || p.tackerNails > 4)
        p.tackerNails = 0;
      return p;
    }
    const old = JSON.parse(localStorage.getItem('one-board-workshop-v1'));
    if (old?.version === 1 && old.stockPlaced === true && Number.isInteger(old.cuts) &&
        old.cuts >= 0 && old.cuts <= 5) {
      const p = fresh();
      p.step = 1 + old.cuts;
      if (old.cuts === 5 && old.placed === 5 && old.back === true &&
          old.screws?.length === 6 && old.screws.every((v) => v === 180) &&
          old.nails?.length === 4 && old.nails.every((v) => v === 3)) p.step = actions.length;
      return p;
    }
  } catch {}
  return fresh();
}
export function save(p) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(p));
  } catch {}
}

// Input uses CSS pixels relative to the 3D viewport, with y increasing downwards.
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Reach is fingertip distance divided by the length of the three finger bones.
function fingerReach(marks, base, width, height) {
  const length = (a, b) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height,
    ((a.z ?? 0) - (b.z ?? 0)) * width);
  const root = marks?.[base], pip = marks?.[base + 1], dip = marks?.[base + 2], tip = marks?.[base + 3];
  if (!root || !pip || !dip || !tip) return NaN;
  const bones = length(root, pip) + length(pip, dip) + length(dip, tip);
  return bones > 3 ? length(root, tip) / bones : NaN;
}
export class IndexTrigger {
  constructor() {
    this.reset();
  }
  reset() {
    this.state = 'open';
  }
  get down() {
    return this.state === 'pressed';
  }
  get gripping() {
    return this.state !== 'open';
  }
  read(marks, width, height) {
    // Use a looser threshold to maintain an established grip through tracking jitter.
    const gripLimit = this.state === 'open' ? 0.74 : 0.82;
    const gripping = [9, 13, 17].every(base => fingerReach(marks, base, width, height) <= gripLimit);
    const index = fingerReach(marks, 5, width, height);
    if (!gripping || !Number.isFinite(index) || !width || !height) {
      this.reset();
    } else if (this.state === 'open') {
      if (index <= 0.74) this.state = 'gripped';
    } else if (index >= 0.9) {
      this.state = 'armed';
    } else if (this.state === 'armed' && index <= 0.74) {
      this.state = 'pressed';
    }
    return this.down;
  }
}
export function workPoint(point, { w, h }, cameraWidth, cameraHeight) {
  const scale = Math.max(w / Math.max(1, cameraWidth), h / Math.max(1, cameraHeight));
  return {
    x: clamp(w / 2 + (point.x - 0.5) * cameraWidth * scale, 0, w),
    y: clamp(h / 2 + (point.y - 0.5) * cameraHeight * scale, 0, h),
  };
}
export class Stroke {
  constructor() {
    this.reset();
  }
  reset() {
    this.arrivals = 0;
    this.rounds = 0;
  }
  update(p, a, b, tolerance) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    if (len < 1) return false;
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len);
    const side = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
    if (side > tolerance || t < -0.7 || t > 1.7) return false;
    const reached = this.arrivals % 2 === 0 ? t <= 0.23 : t >= 0.77;
    if (reached) {
      this.arrivals++;
      this.rounds = Math.max(this.rounds, Math.floor((this.arrivals - 1) / 2));
    }
    return reached;
  }
  suspend() {
    this.arrivals = 2 * this.rounds;
  }
  get done() {
    return this.arrivals >= 5;
  }
}
export class Turn {
  constructor() {
    this.reset();
  }
  reset() {
    this.last = null;
    this.sweep = 0;
    this.peak = 0;
  }
  update(p, c, r) {
    const radius = distance(p, c);
    if (radius < 0.5 * r || radius > 1.65 * r) {
      this.reset();
      return 0;
    }
    const angle = Math.atan2(p.y - c.y, p.x - c.x);
    if (this.last === null) {
      this.last = angle;
      return 0;
    }
    const delta =
      (Math.atan2(Math.sin(angle - this.last), Math.cos(angle - this.last)) * 180) / Math.PI;
    this.last = angle;
    if (Math.abs(delta) > 80) {
      this.reset();
      return 0;
    }
    this.sweep += delta;
    const gain = this.sweep - this.peak;
    if (gain + 1e-8 < 3) return 0;
    this.peak = this.sweep;
    return gain;
  }
}
export class HammerStroke {
  constructor() {
    this.armed = false;
  }
  update(p, strike, pull, tolerance) {
    if (Math.abs(p.x - strike.x) > tolerance) {
      this.armed = false;
      return false;
    }
    if (p.y <= strike.y - pull) this.armed = true;
    if (this.armed && p.y >= strike.y - 4) {
      this.armed = false;
      return true;
    }
    return false;
  }
}
export class Pinch {
  constructor() {
    this.reset();
  }
  reset() {
    this.down = false;
    this.ready = false;
    this.closingAt = null;
    this.openAt = null;
    this.gripOffset = null;
    this.point = null;
  }
  read(marks, width, height, timestamp) {
    const cameraPoints = marks.map(({ x, y, z = 0 }) => ({
      x: x * width,
      y: y * height,
      z: z * width,
    }));
    const dist = (a, b) => {
      const p = cameraPoints[a], q = cameraPoints[b];
      return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    };
    // Palm length still gives a useful scale when the hand turns edge-on.
    const palmSize = Math.max(8, dist(5, 17), dist(0, 9));
    const ratio = dist(4, 8) / palmSize;
    let curled = 0;
    for (const base of [5, 9, 13, 17]) {
      const tip = base + 3;
      const length = dist(base, base + 1) + dist(base + 1, base + 2) + dist(base + 2, tip);
      if (length < palmSize * 0.3) continue;
      const reach = dist(base, tip) / length;
      if (reach < 0.7 && dist(0, tip) <= dist(0, base + 1) + palmSize * 0.12) curled++;
    }
    const wasDown = this.down;
    const gripping = ratio <= 0.42 || curled >= 3;
    const opening = ratio >= 0.56 && curled <= 1;
    if (opening) {
      this.openAt ??= timestamp;
      if (timestamp - this.openAt >= 45) this.down = false;
      this.ready = true;
      this.closingAt = null;
    } else {
      this.openAt = null;
      if (this.ready && !wasDown) {
        this.closingAt ??= timestamp;
        this.down = gripping;
      }
    }
    // Keep the previous aim briefly while closing, including the first grabbed frame.
    const pressed = !wasDown && this.down;
    const steady = pressed || (this.closingAt !== null && timestamp - this.closingAt <= 160);
    if (this.down) this.closingAt = null;

    const [wrist, indexBase, middleBase, ringBase, pinkyBase] = [0, 5, 9, 13, 17].map(
      (i) => marks[i],
    );
    const palmX = (4 * wrist.x + indexBase.x + middleBase.x + ringBase.x + pinkyBase.x) / 8,
      palmY = (4 * wrist.y + indexBase.y + middleBase.y + ringBase.y + pinkyBase.y) / 8;
    const palmScreenX = clamp((1 - palmX - 0.1) / 0.8, 0, 1),
      palmScreenY = clamp((palmY - 0.1) / 0.8, 0, 1);
    const previous = this.point ?? { x: palmScreenX, y: palmScreenY, t: timestamp };
    const dt = clamp(timestamp - previous.t, 1, 200);
    const released = wasDown && !this.down;
    // Keep the pointer continuous at both edges of the grip.
    if (pressed || released) {
      this.gripOffset = { x: previous.x - palmScreenX, y: previous.y - palmScreenY };
    } else if (!this.down && this.gripOffset) {
      const remaining = Math.exp(-dt / 180);
      this.gripOffset.x *= remaining;
      this.gripOffset.y *= remaining;
    }
    const x = clamp(palmScreenX + (this.gripOffset?.x ?? 0), 0, 1),
      y = clamp(palmScreenY + (this.gripOffset?.y ?? 0), 0, 1);
    const dx = x - previous.x,
      dy = y - previous.y;
    const motion = Math.hypot(dx * width * 0.8, dy * height * 0.8) / palmSize;
    const smoothing = 75 - 49 * clamp(motion / 0.22, 0, 1);
    const alpha = steady ? 0 : 1 - Math.exp(-dt / smoothing);
    this.point = { x: previous.x + alpha * dx, y: previous.y + alpha * dy, t: timestamp };
    return { ...this.point, down: this.down, palmX, palmY };
  }
}
