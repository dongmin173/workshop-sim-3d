import * as T from 'three';
import { mouseRay } from '../physics.js';
import { TOP, buildRoom, woodTexture, tool } from './scenery.js';
import { Drill } from './drill.js';
import { Machines } from './machines.js';
import { SAW_DECK } from './machine-models.js';
import { PARTS, BRACE_WIDTH, STOCK_WIDTH, CROSSCUTS, TOTAL_CUTS, cutList, currentAction, cutsMade, completed, isDriver, clamp } from './project.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const BOOK = V(0.22, TOP + 0.002, 0.14),
  RAW_Y = TOP + 0.0095,
  RAW_Z = -0.12;
const HORIZONTAL = new T.Plane(V(0, 1, 0), -RAW_Y);
const hammerRotation = new T.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2);
const wood = new T.MeshStandardMaterial({ map: woodTexture(), roughness: 0.86 });
const end = new T.MeshStandardMaterial({ map: woodTexture(true), roughness: 0.93 });
const woodFaces = [end, end, wood, wood, wood, wood];
const metal = new T.MeshStandardMaterial({ color: 0x55575a, metalness: 0.52, roughness: 0.38 });
const zinc = new T.MeshStandardMaterial({ color: 0xa49b85, metalness: 0.42, roughness: 0.45 });
const slot = new T.MeshBasicMaterial({ color: 0x2d3533 });
function board(piece) {
  const length = piece.length / 1000,
    depth = (piece.width ?? STOCK_WIDTH) / 1000,
    g = new T.BoxGeometry(length, 0.015, depth);
  const pos = g.attributes.position,
    normals = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const endFace = Math.abs(normals.getX(i)) > 0.5,
      broad = Math.abs(normals.getY(i)) > 0.5;
    uv.setXY(
      i,
      endFace ? z / 0.19 + 0.5 : (piece.start / 1000 + x + length / 2) / 0.56,
      endFace ? y / 0.055 + 0.44 : broad ? (z + depth / 2 + (piece.widthStart ?? 0) / 1000) / 0.22 : (y + 0.008) / 0.12,
    );
  }
  return new T.Mesh(g, woodFaces);
}
function clear(group) {
  for (const c of [...group.children]) {
    group.remove(c);
    c.traverse((obj) => {
      if (obj.userData.dispose || obj.isMesh || obj.isLineSegments) obj.geometry?.dispose();
    });
  }
}
function outline(object, color, opacity = 1) {
  const mat = new T.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
  const edges = new T.LineSegments(new T.EdgesGeometry(object.geometry), mat);
  edges.renderOrder = 3;
  object.add(edges);
  return edges;
}
function pose(index) {
  const p = V(0, 0, 0.09),
    r = new T.Euler();
  if (index < 2) {
    p.x += (index ? 1 : -1) * 0.1575;
    p.y += 0.225;
    r.z = Math.PI / 2;
  } else if (index < 5) p.y += [0.0075, 0.225, 0.4425][index - 2];
  else {
    const halfWidth = BRACE_WIDTH / 2000;
    p.y = index === 5 ? 0.45 - halfWidth : halfWidth;
    p.z = 0.1875; // This rear face points up while the frame lies on the bench.
    r.x = -Math.PI / 2;
  }
  return { p, r };
}
// Coordinates are in the owning board's space, so even a loose side panel carries its pins.
const PIN_RADIUS = 0.006, PIN_LENGTH = 0.014;
function mountedFastener(kind, i, amount, owner) {
  const pin = kind === 'support', screw = kind !== 'nail';
  const p = V(), normal = V();
  if (screw) {
    const left = i < (pin ? 2 : 4);
    normal.y = (left ? 1 : -1) * (pin ? -1 : 1);
    const height = pin ? -0.0075 - PIN_RADIUS : (i % 4 < 2 ? -0.2175 : 0.2175);
    p.set(height, normal.y * 0.0075, i % 2 ? 0.058 : -0.058);
  } else {
    // The backing board is rotated about X. Its local Y points to the front.
    p.set(i % 4 < 2 ? -0.1575 : 0.1575, -0.0075, i % 2 ? -0.025 : 0.025);
    normal.y = -1;
  }
  const g = new T.Group(), travel = pin ? 0.012 : screw ? 0.027 : 0.03;
  const headR = pin ? PIN_RADIUS : screw ? 0.007 : 0.0054;
  const bodyLength = pin ? PIN_LENGTH : 0.0022;
  const shank = new T.Mesh(new T.CylinderGeometry(0.0022, 0.0016, travel, 10), zinc);
  shank.position.y = -bodyLength - travel / 2;
  g.add(shank);
  if (screw) {
    const turns = travel / 0.0038;
    const path = new T.Curve();
    path.getPoint = (t, point = V()) => {
      const angle = t * turns * 2 * Math.PI;
      const radius = 0.0022 - 0.0006 * t;
      return point.set(radius * Math.cos(angle), -bodyLength - t * travel, radius * Math.sin(angle));
    };
    g.add(new T.Mesh(new T.TubeGeometry(path, Math.ceil(turns * 12), 0.00065, 5, false), metal));
  }
  const head = new T.Mesh(
    new T.CylinderGeometry(headR, pin ? headR : headR * 0.9, bodyLength, 16),
    screw ? metal : zinc,
  );
  head.position.y = -bodyLength / 2;
  g.add(head);
  if (screw) {
    for (const a of [0, Math.PI / 2]) {
      const s = new T.Mesh(new T.BoxGeometry(0.008, 0.0007, 0.0015), slot);
      s.rotation.y = a;
      s.position.y = 0.0002;
      g.add(s);
    }
  }
  const base = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), normal);
  function update(value, angle = -value * Math.PI) {
    g.position.copy(p).addScaledVector(normal, bodyLength + (1 - value) * travel);
    g.quaternion.copy(base);
    if (screw) g.rotateY(angle);
  }
  update(amount);
  owner.add(g);
  return {
    g, p: owner.localToWorld(p.clone()),
    normal: normal.clone().applyQuaternion(owner.getWorldQuaternion(new T.Quaternion())), update,
  };
}
function ghostFor(length, depth) {
  const mesh = new T.Mesh(
    new T.BoxGeometry(length, 0.015, depth),
    new T.MeshBasicMaterial({
      color: 0x64d9c8,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
  );
  outline(mesh, 0x267b70, 0.95);
  return mesh;
}
export class Station {
  constructor(scene, camera, canvas) {
    this.scene = scene;
    this.camera = camera;
    this.canvas = canvas;
    this.group = new T.Group();
    scene.add(this.group);
    this.supplies = [];
    buildRoom(scene, wood.map).traverse((obj) => {
      if (obj.userData.supply) this.supplies.push(obj);
    });
    this.tools = { saw: tool('saw'), driver: tool('driver'), hammer: tool('hammer') };
    this.drill = new Drill(this);
    this.machines = new Machines(this);
    for (const t of Object.values(this.tools)) {
      scene.add(t);
      t.visible = false;
    }
    this.tweens = [];
    this.transitionUntil = 0;
  }
  get size() {
    return { w: this.canvas.clientWidth, h: this.canvas.clientHeight };
  }
  screen(v) {
    const { w, h } = this.size,
      a = v.clone().project(this.camera);
    return { x: ((a.x + 1) * w) / 2, y: ((1 - a.y) * h) / 2 };
  }
  ray(p) {
    const { w, h } = this.size;
    return mouseRay(p.x, p.y, w, h, this.camera);
  }
  onPlane(p) {
    return this.ray(p).intersectPlane(this.plane, V());
  }
  screenPlane(p, anchor) {
    const normal = this.camera.getWorldDirection(V());
    return this.ray(p).intersectPlane(
      new T.Plane().setFromNormalAndCoplanarPoint(normal, anchor),
      V(),
    );
  }
  reset(p, working, cutFrom = null, powered = false) {
    // Retire only dynamic geometry. Shared timber and hardware materials stay cached.
    this.group.traverse((o) => {
      if (o.isLineSegments || (o.material?.isMeshBasicMaterial && o.material !== slot))
        o.material?.dispose();
    });
    clear(this.group);
    this.tweens = [];
    this.transitionUntil = 0;
    this.cutLabel = null;
    this.working = working;
    this.p = p;
    const action = currentAction(p);
    this.s = action.kind;
    this.idx = action.index;
    this.ripping = this.s === 'cut' && this.idx === CROSSCUTS;
    this.moving = this.ghost = this.hardware = this.activeTool = null;
    this.placementLocked = false;
    this.startRotation = null;
    this.cutX = null;
    this.drill.hide();
    this.machines.hide();
    for (const t of Object.values(this.tools)) t.visible = false;
    const frame = new T.Group();
    this.frame = frame;
    frame.position.copy(BOOK);
    frame.rotation.x = completed(p, 'stand') ? 0 : -Math.PI / 2;
    this.group.add(frame);

    const cuts = cutsMade(p);
    const { pieces, stock } = cutList(cuts);
    const boards = (stock ? [...pieces, stock] : pieces).map(board);
    for (const [i, m] of boards.entries()) {
      this.group.add(m);
      if (stock && i === pieces.length) {
        m.position.set(0, RAW_Y, p.step ? RAW_Z : 0.23);
        if (this.s === 'stock' && working)
          this.configureGhost(m, V(0, RAW_Y, RAW_Z), m.quaternion, HORIZONTAL);
        if (this.s === 'cut') {
          if (this.ripping) {
            m.rotation.y = Math.PI / 2;
            this.cutX = 0;
          } else this.cutX = -stock.length / 2000 + PARTS[cuts].length / 1000 + 0.001;
          if (working && powered && !this.ripping) {
            m.position.x = -this.cutX;
            m.position.y = TOP + SAW_DECK + 0.0075;
            this.cutX = 0;
          }
        }
        if (cutFrom)
          this.animate(m, V(cutFrom.x + stock.length / 2000 + 0.001, cutFrom.y ?? RAW_Y, RAW_Z), m.position.clone(), 0);
        continue;
      }

      const kind = i === 3 ? 'shelf' : i >= 5 ? 'back' : 'frame';
      const target = pose(i);
      if (completed(p, kind, i)) {
        frame.add(m);
        m.position.copy(target.p);
        m.rotation.copy(target.r);
        continue;
      }
      if (cuts === TOTAL_CUTS && i < 2) {
        // Both inner faces point upward on the bench before they become frame sides.
        m.position.set(i ? 0.74 : -0.32, RAW_Y, BOOK.z - 0.18);
        m.quaternion.copy(frame.quaternion);
        m.rotateZ(Math.PI / 2);
        m.rotateX(i ? Math.PI / 2 : -Math.PI / 2);
      } else m.position.set(-0.88 + i * 0.01, RAW_Y + i * 0.019, -0.38);

      if (working && this.s === kind && i === this.idx) {
        const dest = frame.localToWorld(target.p);
        const rotation = frame.getWorldQuaternion(new T.Quaternion())
          .multiply(new T.Quaternion().setFromEuler(target.r));
        let normal;
        if (kind === 'frame') {
          if (i >= 2) m.position.set(BOOK.x, RAW_Y, dest.z + (i === 2 ? 0.25 : -0.18));
          const path = dest.clone().sub(m.position).normalize();
          normal = V(0, 1, 0).addScaledVector(path, -path.y).normalize();
        } else if (kind === 'shelf') {
          m.position.copy(dest).add(V(0, 0.055, -0.27));
          normal = V(1, 0, 0);
        } else {
          m.position.set(dest.x + 0.49, RAW_Y, dest.z);
          m.quaternion.copy(rotation);
          const path = dest.clone().sub(m.position).normalize();
          normal = V(0, 1, 0).addScaledVector(path, -path.y).normalize();
        }
        this.configureGhost(m, dest, rotation, new T.Plane().setFromNormalAndCoplanarPoint(normal, dest));
      } else if (cutFrom && (i === cuts - 1 || (cuts === TOTAL_CUTS && i === 6))) {
        const ripped = cuts === TOTAL_CUTS;
        const offset = ((ripped ? BRACE_WIDTH : PARTS[i].length) / 2000 + 0.001) * (i === 6 ? 1 : -1);
        this.animate(m, V(cutFrom.x + offset, cutFrom.y ?? RAW_Y, RAW_Z), m.position.clone(), ripped ? Math.PI / 2 : 0);
        if (i === cuts - 1)
          this.cutLabel = { mesh: m, name: ripped ? '위·아래 보강판' : PARTS[i].name,
            size: ripped ? PARTS[i].length + ' × ' + BRACE_WIDTH : PARTS[i].length, until: performance.now() + 1600 };
      }
    }

    for (const m of this.supplies) {
      const { type, i } = m.userData.supply;
      m.visible = !completed(p, type, i) && !(working && this.s === type && this.idx === i);
    }
    for (const [kind, count] of [['support', 4], ['screw', 8], ['nail', 8]]) {
      for (let i = 0; i < count; i++) {
        const current = this.s === kind && this.idx === i;
        if (!completed(p, kind, i) && !(current && (working || p.amount))) continue;
        const owner = kind === 'nail' ? 5 + Math.floor(i / 4) : Math.floor(i / (kind === 'support' ? 2 : 4));
        const amount = current ? p.amount / (isDriver(kind) ? 180 : 3) : 1;
        const h = mountedFastener(kind, i, amount, boards[owner]);
        if (current) this.hardware = h;
      }
    }
    if (working && this.s === 'stand') {
      this.moving = frame;
      this.handle = V(0, 0.4425, 0.09);
      this.target = BOOK.clone().add(this.handle);
      this.plane = new T.Plane(V(1, 0, 0), -BOOK.x);
      for (const i of [0, 1, 2, 4, 5, 6]) {
        const { width, depth } = boards[i].geometry.parameters;
        const ghost = ghostFor(width, depth), target = pose(i);
        ghost.position.copy(BOOK).add(target.p);
        ghost.rotation.copy(target.r);
        this.group.add(ghost);
        if (i === 4) this.ghost = ghost; // The top board is the handle for the whole frame.
      }
    }
    if (this.ghost) {
      const { width, depth } = this.ghost.geometry.parameters;
      // Capture in the target board's axes, including a small allowance normal to its face.
      const extent = V(width / 2, 0.03, depth * 2 / 3);
      this.snapBounds = new T.Box3(extent.clone().negate(), extent);
    }
    if (working && powered && isDriver(this.s)) {
      this.drill.begin(this.hardware, p.amount);
    } else if (working && powered && !this.ripping && (this.s === 'cut' || this.s === 'nail')) {
      this.machines.begin();
    } else if (working) {
      const name = isDriver(this.s) ? 'driver' : { cut: 'saw', nail: 'hammer' }[this.s];
      this.activeTool = this.tools[name];
      if (this.activeTool) this.activeTool.visible = true;
    }
  }
  animate(mesh, from, to, fromYaw) {
    mesh.position.copy(from);
    this.tweens.push({ mesh, from, to, fromYaw, toYaw: mesh.rotation.y });
    mesh.rotation.y = fromYaw;
    this.transitionUntil = performance.now() + 560;
  }
  tick(t) {
    if (this.machines.stage === 'lower') this.machines.saw.disk.rotation.z = -t * 0.027;
    if (!this.tweens.length) return;
    const a = Math.max(0, Math.min(1, 1 - (this.transitionUntil - t) / 560));
    for (const q of this.tweens) {
      q.mesh.position.lerpVectors(q.from, q.to, a * a * (3 - 2 * a));
      q.mesh.rotation.y = T.MathUtils.lerp(q.fromYaw, q.toYaw, a);
      q.mesh.position.y += 0.085 * Math.sin(Math.PI * a);
    }
    if (a === 1) this.tweens = [];
  }
  configureGhost(m, p, rotation, plane) {
    this.moving = m;
    this.start = m.position.clone();
    this.startRotation = m.quaternion.clone();
    this.target = p;
    this.plane = plane;
    this.ghost = ghostFor(m.geometry.parameters.width, m.geometry.parameters.depth);
    this.ghost.position.copy(p);
    this.ghost.quaternion.copy(rotation);
    this.group.add(this.ghost);
    outline(m, 0xf2b454, 0.95);
  }
  dragPosition() {
    if (this.s === 'stand') return this.frame.localToWorld(this.handle.clone());
    return this.moving.position.clone();
  }
  drag(position) {
    if (this.placementLocked) return;
    const from = this.ghost.worldToLocal(this.dragPosition());
    if (this.s === 'stand') {
      const angle = Math.atan2(position.z - BOOK.z, position.y - BOOK.y);
      const upright = Math.atan2(this.handle.z, this.handle.y);
      this.frame.rotation.x = clamp(angle - upright, -Math.PI / 2, 0);
    } else {
      const path = this.target.clone().sub(this.start);
      const progress = clamp(position.clone().sub(this.start).dot(path) / path.lengthSq(), 0, 1);
      this.moving.position.copy(position);
      this.moving.quaternion.slerpQuaternions(this.startRotation, this.ghost.quaternion, progress);
    }
    const to = this.ghost.worldToLocal(this.dragPosition());
    // A quick drag may cross the outline between two camera samples.
    if (!this.snapBounds.containsPoint(to)) {
      const travel = to.clone().sub(from);
      const lengthSq = travel.lengthSq();
      if (lengthSq < 1e-12) return;
      const ray = new T.Ray(from, travel.normalize());
      const hit = ray.intersectBox(this.snapBounds, V());
      if (!hit || from.distanceToSquared(hit) > lengthSq) return;
    }
    this.placementLocked = true;
    if (this.s === 'stand') this.frame.rotation.x = 0;
    else {
      this.moving.position.copy(this.target);
      this.moving.quaternion.copy(this.ghost.quaternion);
    }
  }
  canGrab(p) {
    if (!this.moving) return false;
    this.moving.updateWorldMatrix(true, true);
    const caster = new T.Raycaster();
    // Give the highlighted board edges a 12-pixel grip margin at the current zoom.
    const depth = -this.camera.worldToLocal(this.dragPosition()).z;
    const viewHeight = this.camera.getViewSize(depth, new T.Vector2()).y;
    caster.params.Line.threshold = 12 * viewHeight / this.size.h;
    caster.ray.copy(this.ray(p));
    return caster.intersectObject(this.moving, true).length > 0;
  }
  view() {
    const s = this.s,
      { w, h } = this.size;
    let aim, dir, span, vertical;
    if (this.machines.stage) {
      ({ aim, dir, span, vertical } = this.machines.view());
    } else if (s === 'stock') {
      aim = V(0, RAW_Y, 0.04);
      dir = V(0.03, 1.25, 0.72);
      span = 2.84;
      vertical = 0.85;
    } else if (s === 'cut') {
      aim = V(this.cutX, RAW_Y, RAW_Z);
      dir = V(0.015, 1, 0.2);
      span = 0.69;
      vertical = 0.48;
    } else if (s === 'frame') {
      const left = Math.min(BOOK.x - 0.165, this.start.x - 0.15);
      const right = Math.max(BOOK.x + 0.165, this.start.x + 0.15);
      const near = Math.max(BOOK.z, this.start.z + 0.1);
      const far = Math.min(BOOK.z - 0.45, this.start.z - 0.1);
      aim = V((left + right) / 2, TOP + 0.09, (near + far) / 2);
      dir = V(0.08, 1, 0.34);
      span = right - left + 0.22;
      vertical = near - far + 0.24;
    } else if (this.drill.stage) {
      ({ aim, dir, span, vertical } = this.drill.view());
    } else if (isDriver(s)) {
      aim = this.hardware.p.clone();
      dir = this.hardware.normal.clone().add(V(0.08, 0.55, 0.4));
      span = 0.53;
      vertical = 0.37;
    } else if (s === 'stand' || s === 'shelf') {
      aim = BOOK.clone().add(s === 'stand' ? V(0, 0.19, -0.12) : V(0, 0.235, 0.01));
      dir = V(0.9, 0.52, s === 'stand' ? 1 : -1);
      span = 0.96;
      vertical = 0.76;
    } else if (s === 'back') {
      aim = this.start.clone().lerp(this.target, 0.5);
      dir = V(0.12, 1, 0.55);
      span = 1.25;
      vertical = 0.75;
    } else if (s === 'nail') {
      aim = this.hardware.p.clone().add(V(0.035, 0.055, 0));
      dir = V(0.1, 0.4, 1);
      span = 0.46;
      vertical = 0.32;
    } else {
      aim = BOOK.clone().add(V(0, 0.22, 0));
      dir = V(0.6, 0.29, -1);
      span = 0.93;
      vertical = 0.8;
    }
    const hWorld = Math.max(vertical, span / (w / h)),
      dist = hWorld / (2 * Math.tan(T.MathUtils.degToRad(this.camera.fov) / 2));
    return { pos: aim.clone().addScaledVector(dir.normalize(), dist), aim };
  }
  guides() {
    if (this.machines.stage) return this.machines.guides();
    if (this.drill.stage) return this.drill.guides();
    const { w, h } = this.size;
    const pickRadius = Math.max(46, Math.min(72, h * 0.1));
    if (this.moving) {
      const item = this.screen(this.dragPosition()), dest = this.screen(this.target);
      return { item, dest, pickRadius: pickRadius + 8 };
    }
    if (!this.activeTool) return {};
    let anchor;
    if (this.s === 'cut') {
      anchor = V(this.cutX, RAW_Y + 0.011, RAW_Z);
      const halfSpan = this.ripping ? PARTS[5].length / 2000 : STOCK_WIDTH / 2000;
      const a = this.screen(anchor.clone().add(V(0, 0, halfSpan))),
        b = this.screen(anchor.clone().add(V(0, 0, -halfSpan)));
      const pick = { x: a.x + Math.min(82, w * 0.12), y: a.y + 10 };
      return { anchor, a, b, pick, pickRadius };
    }
    if (this.s === 'nail') {
      const { g, p, normal } = this.hardware;
      anchor = g.getWorldPosition(V()).addScaledVector(normal, 0.0001);
      const scale = 0.76,
        grip = V(0, 0.024, 0),
        face = V(-0.043, 0.127, 0);
      const offset = face.sub(grip).multiplyScalar(scale).applyQuaternion(hammerRotation);
      const gripWorld = anchor.clone().sub(offset);
      const strike = this.screen(gripWorld);
      const seatedStrike = this.screen(p.clone().addScaledVector(normal, 0.0024).sub(offset));
      const pull = Math.min(96, w * 0.17, h * 0.17);
      const pick = { x: strike.x, y: strike.y - pull * 1.18 };
      const tolerance = Math.max(24, Math.min(42, h * 0.065));
      return { anchor, c: this.screen(anchor), strike, seatedStrike, pull, pick, pickRadius, tolerance, grip, gripWorld, scale };
    }
    anchor = this.hardware.g.getWorldPosition(V());
    const c = this.screen(anchor),
      r = Math.min(64, w * 0.12, h * 0.128);
    const pick = { x: c.x + r * 1.45, y: c.y + Math.min(30, h * 0.055) };
    const roll = -0.65, scale = 0.86;
    const grip = V(0, 0.075, 0), tip = V(0, -0.016, 0);
    const front = anchor.clone().addScaledVector(this.camera.getWorldDirection(V()), -0.035);
    const localDelta = tip
      .clone()
      .sub(grip)
      .multiplyScalar(scale)
      .applyAxisAngle(V(0, 0, 1), roll)
      .applyQuaternion(this.camera.quaternion);
    const origin = this.screen(front),
      tipScreen = this.screen(front.clone().add(localDelta));
    const align = { x: c.x - (tipScreen.x - origin.x), y: c.y - (tipScreen.y - origin.y) };
    return { anchor, c, pick, pickRadius, r, front, grip, roll, scale, align };
  }
  paintTool(g, held, latched, point) {
    const t = this.activeTool;
    if (!t || !g.anchor) return;
    t.quaternion.copy(this.camera.quaternion);
    t.scale.setScalar(1);
    if (this.s === 'cut') {
      const p =
        held && point
          ? { x: g.a.x, y: Math.max(g.b.y - 12, Math.min(g.a.y + 12, point.y)) }
          : g.pick;
      const front = g.anchor.clone().addScaledVector(this.camera.getWorldDirection(V()), -0.025);
      const w = this.screenPlane(p, front);
      if (!w) return;
      t.rotateZ(held ? 1.28 : 0.65);
      t.scale.setScalar(0.7);
      const local = held ? V(0.06, -0.021, 0) : V(-0.047, -0.01, 0);
      t.position.copy(w).sub(local.multiplyScalar(0.7).applyQuaternion(t.quaternion));
    } else if (this.s === 'nail') {
      let p = g.pick;
      if (held && point) {
        const dx = point.x - g.strike.x;
        p = {
          x: g.strike.x + Math.sign(dx) * Math.max(0, Math.abs(dx) - g.tolerance),
          y: Math.min(g.strike.y, point.y),
        };
      }
      const w = this.screenPlane(p, g.gripWorld);
      if (!w) return;
      t.quaternion.copy(hammerRotation);
      t.scale.setScalar(g.scale);
      t.position.copy(w).sub(g.grip.clone().multiplyScalar(g.scale).applyQuaternion(t.quaternion));
    } else if (latched) {
      this.hardware.g.getWorldPosition(t.position);
      t.quaternion.setFromUnitVectors(V(0, 1, 0), this.hardware.normal);
      t.rotateY((-this.p.amount * Math.PI) / 180);
      t.translateY(0.013);
      t.scale.setScalar(0.82);
    } else {
      const p = held && point ? point : g.pick;
      const w = this.screenPlane(p, g.front);
      if (!w) return;
      t.rotateZ(g.roll);
      t.scale.setScalar(g.scale);
      const local = g.grip.clone().multiplyScalar(g.scale).applyQuaternion(t.quaternion);
      t.position.copy(w).sub(local);
    }
  }
}
