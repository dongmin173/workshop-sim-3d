import assert from 'node:assert/strict';
import {
  cutList,
  splitBoard,
  fresh,
  valid,
  advance,
  currentAction,
  completed,
  cutsMade,
  restore,
  save,
  SAVE_KEY,
  Stroke,
  Turn,
  HammerStroke,
  Pinch,
  IndexTrigger,
  distance,
  workPoint,
} from '../web/workshop/project.js';
import { Rehearsal } from '../web/workshop/replay.js';
import { currentMotion, sampleMotion } from '../web/workshop/motion-guide.js';

// A smoothed cursor must travel past the hammer's pull line to arm the next strike.
{
  const strike = { x: 100, y: 80 }, pick = { x: 100, y: 20 };
  const state = { s: 'nail', g: { strike, pick, pull: 50 }, point: strike, held: true };
  const pull = currentMotion(state);
  assert(sampleMotion(pull, strike, 0.8).at.y < strike.y - state.g.pull);
  const hit = currentMotion({ ...state, point: pick, hammerArmed: true });
  assert.deepEqual(sampleMotion(hit, pick, 0.8).at, strike);
}

// A seated board needs an open hand, while powered triggers keep the other fingers closed.
{
  const point = { x: 140, y: 100 };
  const release = currentMotion({ g: { item: point }, held: true, point, station: { placementLocked: true } });
  assert.equal(sampleMotion(release, null, 0).curl, 1);
  assert.equal(sampleMotion(release, null, 0.8).curl, 0);
  for (const g of [{ drillStage: 'direction' }, { drillStage: 'trigger' }, { machineStage: 'fire' }]) {
    const motion = currentMotion({ g: { ...g, pick: point } });
    const poses = [0, 0.34, 0.8].map(phase => sampleMotion(motion, null, phase));
    assert.deepEqual(poses.map(p => p.indexCurl), [1, 0, 1]);
    assert(poses.every(p => p.curl === 1 && p.at === point));
  }
}

// Straighten only the index finger while the other fingers keep gripping the drill.
{
  const trigger = new IndexTrigger(), readings = [];
  let pose;
  const demo = new Rehearsal({
    station: { size: { w: 620, h: 420 } },
    input: (pt, marks, w, h) => {
      pose = marks;
      readings.push(trigger.read(marks, w, h));
    },
  });
  for (const [i, bent] of [true, false, true, true, false, true].entries())
    demo.sample({ x: 250, y: 200 }, true, 60 * i, bent);
  assert.deepEqual(readings, [false, false, true, true, false, true]);
  assert.equal(trigger.read(null, 620, 420), false);
  demo.sample({ x: 250, y: 200 }, true, 400, true);
  assert.equal(readings.at(-1), false);
  const fist = pose;
  demo.sample({ x: 250, y: 200 }, false, 460);
  const openHand = pose;
  const pointing = [...fist];
  pointing.splice(5, 4, ...openHand.slice(5, 9));
  const read = marks => trigger.read(marks, 620, 420);
  assert.equal(read(fist), false); // Closing the whole hand cannot fire.
  for (const base of [9, 13, 17]) {
    assert.equal(read(pointing), false);
    assert.equal(read(fist), true);
    const brokenGrip = [...fist];
    brokenGrip.splice(base, 4, ...openHand.slice(base, base + 4));
    assert.equal(read(brokenGrip), false);
    assert.equal(read(fist), false); // Re-gripping alone cannot restart the motor.
  }
  read(pointing);
  assert.equal(read(openHand), false);
  assert.equal(read(pointing), false); // Closing the fingers at different speeds.
  assert.equal(read(fist), false);
  const thumbExtended = [...fist];
  thumbExtended.splice(1, 4, ...openHand.slice(1, 5));
  read(pointing);
  assert.equal(read(thumbExtended), true);
}
const model = cutList(5);
assert.deepEqual(
  model.pieces.map((p) => p.length),
  [450, 450, 300, 300, 300],
);
assert.deepEqual(model.stock, { start: 1810, length: 330 });
const ripped = cutList(6);
assert.equal(ripped.stock, null);
assert.deepEqual(ripped.pieces.slice(0, 5), model.pieces);
assert.deepEqual(ripped.pieces.slice(5), [0, 91].map(widthStart => ({
  ...model.stock, width: 89, widthStart,
})));
assert.deepEqual(cutList(1).stock, { start: 452, length: 1688 });
assert.throws(() => splitBoard({ start: 0, length: 450 }, 450));
const s = new Stroke(),
  a = { x: 100, y: 120 },
  b = { x: 100, y: 20 };
s.update(a, a, b, 10);
s.update({ x: 160, y: 20 }, a, b, 10);
assert.equal(s.arrivals, 1);
for (const p of [b, a]) s.update(p, a, b, 10);
assert.equal(s.rounds, 1);
s.suspend();
s.suspend();
assert.equal(s.rounds, 1);
for (const p of [a, b, a]) s.update(p, a, b, 10);
assert(s.done);

const wideStroke = new Stroke();
assert(wideStroke.update({ x: 130, y: 180 }, a, b, 50));
assert.equal(wideStroke.update({ x: 155, y: 20 }, a, b, 50), false);
assert(wideStroke.update({ x: 138, y: -40 }, a, b, 50));
assert(wideStroke.update({ x: 65, y: 150 }, a, b, 50));
assert.equal(wideStroke.rounds, 1);
const turn = new Turn(),
  c = { x: 0, y: 0 };
const circ = (a) => ({
  x: 50 * Math.cos((a * Math.PI) / 180),
  y: 50 * Math.sin((a * Math.PI) / 180),
});
let angle = 0;
for (const a of [0, 20, 40, 60, 40, 60, 80, 100, 120, 140, 160, 179, 182])
  angle += turn.update(circ(a), c, 50);
assert(angle >= 180 && angle < 184);
turn.reset();
assert.equal(turn.update(circ(180), c, 50), 0);
assert.equal(turn.update(circ(160), c, 50), 0);
const h = new HammerStroke();
for (const x of [-60, 0, 60, 0]) assert.equal(h.update({ x, y: 0 }, c, 50, 20), false);
assert.equal(h.update({ x: 0, y: -52 }, c, 50, 20), false);
assert.equal(h.update({ x: 24, y: 0 }, c, 50, 20), false);
assert.equal(h.update(c, c, 50, 20), false);
for (let hit = 0; hit < 3; hit++) {
  assert.equal(h.update({ x: 0, y: -52 }, c, 50, 20), false);
  assert(h.update({ x: -5, y: 4 }, c, 50, 20));
  assert.equal(h.update(c, c, 50, 20), false);
}
const marks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
marks[5] = { x: 0.55, y: 0.55 };
marks[17] = { x: 0.45, y: 0.55 };
const pinch = new Pinch();
assert.equal(pinch.read(marks, 640, 480, 0).down, false);
marks[4].x = 0.56;
pinch.read(marks, 640, 480, 80);
marks[4].x = 0.52;
assert(pinch.read(marks, 640, 480, 160).down);
marks[4].x = 0.535;
assert(pinch.read(marks, 640, 480, 240).down);
pinch.reset();
assert.equal(pinch.read(marks, 640, 480, 300).down, false);
// Opening and closing the fingers leaves the pointer on a stationary palm.
const gesture = new Pinch();
marks[4] = { x: 0.62, y: 0.43 };
marks[8] = { x: 0.48, y: 0.33 };
const open = gesture.read(marks, 640, 480, 0);
marks[4] = { x: 0.50, y: 0.44 };
marks[8] = { x: 0.51, y: 0.45 };
const grabbed = gesture.read(marks, 640, 480, 80);
assert.equal(grabbed.down, true);
assert.equal(grabbed.x, open.x);
assert.equal(grabbed.y, open.y);
for (const mark of marks) mark.x += 0.1;
const moved = gesture.read(marks, 640, 480, 200);
assert.equal(moved.down, true);
assert(moved.x < grabbed.x - 0.1);
marks[4] = { x: 0.72, y: 0.43 };
marks[8] = { x: 0.58, y: 0.33 };
const released = gesture.read(marks, 640, 480, 240);
assert.equal(released.down, true);
const confirmed = gesture.read(marks, 640, 480, 320);
assert.equal(confirmed.down, false);
assert.equal(confirmed.y, moved.y);

// The palm still sets the pinch scale when its width is foreshortened.
const edgeOn = new Pinch();
marks[0] = { x: 0.55, y: 0.63 };
marks[5] = { x: 0.56, y: 0.48 };
marks[9] = { x: 0.55, y: 0.46 };
marks[17] = { x: 0.54, y: 0.48 };
marks[4] = { x: 0.67, y: 0.40 };
marks[8] = { x: 0.55, y: 0.40 };
const aimed = edgeOn.read(marks, 640, 480, 0);
assert.equal(aimed.down, false);
for (const mark of marks) mark.x += 0.08;
marks[4].x = marks[8].x + 0.06;
const closing = edgeOn.read(marks, 640, 480, 70);
assert.equal(closing.down, false);
assert.equal(closing.x, aimed.x);
marks[4].x = marks[8].x + 0.035;
const latched = edgeOn.read(marks, 640, 480, 140);
assert.equal(latched.down, true);
assert.equal(latched.x, aimed.x);
const heldStill = edgeOn.read(marks, 640, 480, 210);
assert.equal(heldStill.down, true);
assert.equal(heldStill.x, aimed.x);
for (const mark of marks) mark.x += 0.10;
const dragging = edgeOn.read(marks, 640, 480, 280);
assert.equal(dragging.down, true);
assert(dragging.x < aimed.x - 0.10);
for (const mark of marks) mark.x -= 0.05;
marks[4].x = marks[8].x + 0.12;
const opened = edgeOn.read(marks, 640, 480, 350);
assert.equal(opened.down, true);
const unlatched = edgeOn.read(marks, 640, 480, 420);
assert.equal(unlatched.down, false);
assert.equal(unlatched.x, opened.x);
assert.equal(unlatched.y, opened.y);

// A fist closes in one sample even when the thumb and index do not touch.
const fist = new Pinch();
const pose = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.68, z: 0 }));
pose[4] = { x: 0.66, y: 0.55, z: 0 };
function fingers(folded) {
  for (const [i, base] of [5, 9, 13, 17].entries()) {
    const x = 0.44 + i * 0.038;
    const y = 0.51 + Math.abs(i - 1) * 0.012;
    pose[base] = { x, y, z: 0 };
    pose[base + 1] = { x, y: y - 0.055, z: 0 };
    pose[base + 2] = { x, y: y - (folded ? 0.04 : 0.09), z: folded ? -0.03 : 0 };
    pose[base + 3] = { x, y: y - (folded ? 0.006 : 0.125), z: folded ? -0.025 : 0 };
  }
}
fingers(false);
assert.equal(fist.read(pose, 1280, 720, 0).down, false);
fingers(true);
assert.equal(fist.read(pose, 1280, 720, 65).down, true);
fingers(false);
assert.equal(fist.read(pose, 1280, 720, 130).down, true);
fingers(true);
assert.equal(fist.read(pose, 1280, 720, 195).down, true);
fingers(false);
assert.equal(fist.read(pose, 1280, 720, 260).down, true);
assert.equal(fist.read(pose, 1280, 720, 325).down, false);
const view = { w: 1280, h: 720 };
assert.deepEqual(workPoint({ x: 0.625, y: 0.5 }, view, 640, 480), { x: 800, y: 360 });
assert.deepEqual(workPoint({ x: 0.5, y: 2 / 3 }, view, 640, 480), { x: 640, y: 520 });
assert.deepEqual(workPoint({ x: 0, y: 1 }, view, 640, 480), { x: 0, y: 720 });

// The demo delivers a full hand pose through the same cursor input as the webcam.
for (const size of [view, { w: 360, h: 480 }]) {
  const samples = [];
  const demo = new Rehearsal({
    station: { size },
    input: (pt, marks, width, height) => samples.push({ pt, marks, width, height }),
  });
  const target = { x: size.w / 4, y: (3 * size.h) / 4 };
  for (const [down, time] of [[false, 0], [true, 65], [false, 130], [false, 195]]) {
    demo.sample(target, down, time);
  }
  assert.deepEqual(samples.map(({ pt }) => pt.down), [false, true, true, false]);
  for (const { pt, marks, width, height } of samples) {
    assert.equal(marks.length, 21);
    assert.equal(new Set(marks.map(({ x, y }) => `${x},${y}`)).size, 21);
    assert.equal(width, size.w);
    assert.equal(height, size.h);
    assert(distance(workPoint(pt, size, width, height), target) < 1e-8);
  }
  assert.deepEqual(samples[0].marks[9], samples[1].marks[9]);
  assert.notDeepEqual(samples[0].marks[8], samples[1].marks[8]);
}
const p = fresh();
const sequence = [
  ['stock', 0], ...[0, 1, 2, 3, 4, 5].map(i => ['cut', i]),
  ...[0, 1, 2, 3].map(i => ['support', i]),
  ['frame', 0], ['frame', 2], ['screw', 0], ['screw', 1],
  ['frame', 4], ['screw', 2], ['screw', 3],
  ['frame', 1], ...[4, 5, 6, 7].map(i => ['screw', i]),
  ['back', 5], ...[0, 1, 2, 3].map(i => ['nail', i]),
  ['back', 6], ...[4, 5, 6, 7].map(i => ['nail', i]), ['stand', 0], ['shelf', 3],
];
const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: k => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, v),
} });
for (const drillSetup of ['bare', 'fitted', 'forward']) {
  const fastening = { ...fresh(), step: 12, drillSetup };
  save(fastening);
  assert.deepEqual(restore(), fastening);
}
for (const [tackerSetup, tackerNails] of [['bare', 0], ['hose', 0], ['powered', 0], ['powered', 3]]) {
  const setup = { ...fresh(), step: 25, sawPlugged: true, tackerSetup, tackerNails };
  save(setup);
  assert.deepEqual(restore(), setup);
}
storage.delete(SAVE_KEY);
for (const [step, amount, migratedStep, drillSetup] of [
  [1, 0, 1, 'bare'], [6, 0, 6, 'fitted'], [6, 20, 7, 'fitted'], [12, 42, 13, 'fitted'],
  [22, 0, 23, 'fitted'], [23, 0, 23, 'fitted'], [26, 2, 26, 'fitted'],
  [28, 0, 28, 'fitted'], [29, 0, sequence.length, 'fitted'],
]) {
  storage.set('one-board-workshop-v2', JSON.stringify({ version: 2, step, amount }));
  assert.deepEqual(restore(), { ...fresh(), step: migratedStep, amount, drillSetup });
}
storage.delete('one-board-workshop-v2');
for (const [kind, index] of sequence) {
  const action = currentAction(p);
  assert.deepEqual([action.kind, action.index], [kind, index]);
  assert.equal(completed(p, kind, index), false);
  if (kind === 'nail') p.amount = 2;
  if (kind === 'support' || kind === 'screw') p.amount = 87.5;
  assert(valid(p));
  save(p);
  assert.deepEqual(restore(), p);
  advance(p);
  assert(completed(p, kind, index));
  assert.equal(p.amount, 0);
}
assert.equal(currentAction(p).kind, 'done');
assert.equal(cutsMade(p), 6);
assert(!valid({ ...p, step: p.step + 1 }));
assert(!valid({ ...fresh(), amount: 1 }));
assert(!valid({ ...fresh(), step: 7, amount: 180 }));
assert(!valid({ ...fresh(), step: 24, amount: 1.5 }));
storage.delete(SAVE_KEY);
const old = { version: 1, stockPlaced: true, cuts: 5, placed: 4, back: false };
storage.set('one-board-workshop-v1', JSON.stringify(old));
assert.deepEqual(currentAction(restore()), { stage: 1, kind: 'cut', index: 5 });
old.cuts = 3;
storage.set('one-board-workshop-v1', JSON.stringify(old));
assert.equal(cutsMade(restore()), 3);
Object.assign(old, { cuts: 5, placed: 5, back: true, screws: Array(6).fill(180), nails: Array(4).fill(3) });
storage.set('one-board-workshop-v1', JSON.stringify(old));
assert.deepEqual(restore(), p);
console.log('PASS · 재단 / 받침 나사 / 단계별 접합 / 세우기 / 보강판 / 선반 / 저장 복원 / 손동작');
