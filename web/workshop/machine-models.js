import * as T from 'three';
import { box } from './scenery.js';

const finish = (color, metalness = 0) => new T.MeshStandardMaterial({ color, metalness, roughness: 0.52 });
const enamel = finish(0xbb5935), green = finish(0x48675d), rubber = finish(0x263732);
const steel = finish(0xaeb5ae, 0.6), brass = finish(0xd9a449, 0.4), ivory = finish(0xe9dfc3);

function round(parent, x, y, z, radius, length, material, axis = 'y') {
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, length, 36), material);
  mesh.position.set(x, y, z);
  if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  parent.add(mesh);
  return mesh;
}

export const SAW_DECK = 0.055;
export function chopSaw() {
  const base = new T.Group(), arm = new T.Group();
  round(base, 0, 0.016, 0, 0.212, 0.032, rubber);
  round(base, 0, 0.0435, 0, 0.205, 0.023, green);
  box(base, 0, SAW_DECK, 0, 0.012, 0.002, 0.31, rubber);
  for (const x of [-0.115, 0.115])
    box(base, x, 0.074, -0.098, 0.19, 0.038, 0.012, steel);
  box(base, 0.036, 0.095, -0.167, 0.052, 0.145, 0.055, green);
  arm.position.set(0, 0.163, -0.167);
  base.add(arm);
  round(arm, 0.034, 0, 0, 0.03, 0.077, steel, 'x');
  box(arm, 0.04, 0.004, 0.089, 0.043, 0.041, 0.18, enamel);
  round(arm, 0.053, 0.007, 0.167, 0.053, 0.091, enamel, 'x');
  // A vertical toothed disk and a fixed semicircular guard share the same axle.
  const teeth = new T.Shape();
  for (let i = 0; i < 96; i++) {
    const angle = i * Math.PI / 48, r = i % 2 ? 0.147 : 0.154;
    const x = r * Math.cos(angle), y = r * Math.sin(angle);
    if (i) teeth.lineTo(x, y); else teeth.moveTo(x, y);
  }
  teeth.closePath();
  const disk = new T.Mesh(new T.ExtrudeGeometry(teeth, { depth: 0.003, bevelEnabled: false }), steel);
  disk.position.set(0, 0.007, 0.167);
  disk.rotation.y = Math.PI / 2;
  arm.add(disk);
  const hood = new T.Shape();
  hood.absarc(0, 0, 0.16, 0, Math.PI, false);
  hood.lineTo(-0.134, 0);
  hood.absarc(0, 0, 0.134, Math.PI, 0, true);
  hood.closePath();
  const guard = new T.Mesh(new T.ExtrudeGeometry(hood, { depth: 0.028, bevelEnabled: false }), enamel);
  guard.rotation.y = Math.PI / 2;
  guard.position.copy(disk.position);
  guard.position.x -= 0.013;
  arm.add(guard);
  round(arm, -0.006, 0.007, 0.167, 0.024, 0.013, brass, 'x');
  box(arm, 0.047, 0.078, 0.222, 0.031, 0.029, 0.168, enamel);
  for (const z of [0.20, 0.294]) box(arm, 0.047, 0.111, z, 0.027, 0.082, 0.027, enamel);
  const handle = box(arm, 0.047, 0.15, 0.247, 0.034, 0.031, 0.13, rubber);
  return { base, arm, disk, handle };
}

export function airTools() {
  const tank = new T.Group(), gun = new T.Group(), strip = new T.Group();
  round(tank, 0, 0.09, 0, 0.073, 0.23, green, 'x');
  for (const side of [-1, 1]) {
    const cap = new T.Mesh(new T.SphereGeometry(0.073, 24, 12), green);
    cap.scale.x = 0.36;
    cap.position.set(side * 0.114, 0.09, 0);
    tank.add(cap);
    box(tank, side * 0.08, 0.014, 0, 0.034, 0.028, 0.107, rubber);
  }
  box(tank, -0.031, 0.178, 0, 0.107, 0.065, 0.076, enamel);
  for (let i = 0; i < 5; i++)
    box(tank, -0.069 + i * 0.018, 0.205, 0, 0.009, 0.018, 0.081, rubber);
  round(tank, 0.066, 0.183, 0.022, 0.029, 0.021, steel, 'z');
  round(tank, 0.066, 0.183, 0.035, 0.024, 0.004, ivory, 'z');
  box(tank, 0.068, 0.189, 0.039, 0.003, 0.018, 0.002, rubber).rotation.z = -0.52;
  round(tank, 0.122, 0.153, 0.027, 0.011, 0.044, brass, 'x');

  // The contact nose is the origin. The magazine and handle extend along local X.
  box(gun, 0, 0.024, 0, 0.014, 0.048, 0.015, steel);
  box(gun, 0, 0.088, 0, 0.041, 0.094, 0.048, enamel);
  round(gun, 0, 0.132, 0, 0.033, 0.034, green);
  const grip = box(gun, 0.060, 0.111, 0, 0.101, 0.029, 0.032, rubber);
  grip.rotation.z = -0.14;
  const inlet = round(gun, 0.121, 0.102, 0, 0.009, 0.026, brass, 'x');
  const trigger = box(gun, 0.027, 0.088, 0, 0.012, 0.022, 0.016, brass);
  box(gun, 0.058, 0.036, 0, 0.124, 0.026, 0.023, steel);
  const slider = box(gun, 0.066, 0.037, 0.014, 0.123, 0.032, 0.008, green);
  const magazine = new T.Object3D();
  magazine.position.set(0.061, 0.041, 0.017);
  gun.add(magazine);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.012;
    box(strip, x, 0, 0, 0.003, 0.03, 0.003, steel);
    box(strip, x, 0.015, 0, 0.012, 0.003, 0.006, steel);
  }
  return { tank, gun, grip, inlet, trigger, magazine, slider, strip };
}

export function powerConnections() {
  const outlet = new T.Group(), plug = new T.Group(), coupler = new T.Group();
  box(outlet, 0, 0, 0, 0.145, 0.15, 0.018, ivory);
  round(outlet, 0, 0, 0.012, 0.057, 0.012, steel, 'z');
  round(outlet, 0, 0, 0.019, 0.05, 0.006, ivory, 'z');
  for (const x of [-0.019, 0.019]) {
    round(outlet, x, 0, 0.023, 0.008, 0.003, rubber, 'z');
    round(plug, x, 0, -0.016, 0.005, 0.036, brass, 'z');
  }
  box(plug, 0, 0, 0.016, 0.066, 0.038, 0.031, rubber);
  round(plug, 0, 0, 0.043, 0.01, 0.026, rubber, 'z');
  round(coupler, 0, 0, 0, 0.012, 0.035, brass, 'x');
  round(coupler, 0.014, 0, 0, 0.014, 0.016, rubber, 'x');
  return { outlet, plug, coupler };
}
