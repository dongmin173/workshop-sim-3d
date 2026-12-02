import * as T from 'three';
import { TOP } from './scenery.js';
import { airTools, chopSaw, powerConnections } from './machine-models.js';
import { IndexTrigger, clamp, distance } from './project.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const world = obj => obj.getWorldPosition(new T.Vector3());
const REST = 0.24, RAISED = 0.94;
const steps = {
  hose: ['호스 커플러', '타카 연결구', '컴프레서 호스 끝을 집어 타카 손잡이 뒤의 연결구에 끼우세요.'],
  cord: ['전원 플러그', '', '전원 플러그를 집으면 벽 콘센트로 이동해요.'],
  outlet: ['전원 플러그', '콘센트 구멍', '플러그를 벽 콘센트의 두 구멍에 맞춰 끼우세요.'],
  magazine: ['연발못', '열린 탄창', '연발못 묶음을 집어 열린 탄창에 넣으세요.'],
  lift: ['톱 손잡이', '들어 올리기', '톱 위의 손잡이를 집고 위쪽 표시까지 들어 올리세요.'],
  lower: ['톱 손잡이', '내려 자르기', '손잡이를 쥔 채 아래쪽 표시까지 내리면 판자가 잘려요.'],
  align: ['타카 손잡이', '못 박을 곳', '타카 손잡이를 집고 타카 끝을 보강판의 표시 위치에 대세요.'],
  fire: ['방아쇠', '', '손잡이를 쥔 채 검지만 폈다가 접으면 못 한 개가 박혀요.'],
};

function cable(color) {
  return new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ color, roughness: 0.88 }));
}
function route(mesh, points, radius) {
  mesh.geometry.dispose();
  mesh.geometry = new T.TubeGeometry(new T.CatmullRomCurve3(points), 40, radius, 6, false);
}

export class Machines {
  constructor(station) {
    this.station = station;
    this.saw = chopSaw();
    this.air = airTools();
    Object.assign(this, powerConnections());
    this.root = new T.Group();
    this.lead = cable(0x353833);
    this.hose = cable(0x377e83);
    this.root.add(this.saw.base, this.air.tank, this.air.gun, this.air.strip,
      this.plug, this.outlet, this.coupler, this.lead, this.hose);
    station.scene.add(this.root);
    this.finger = new IndexTrigger();
    this.outlet.position.set(0.40, 1.065, -2.736);
    this.saw.base.position.set(0, TOP, -0.12);
    this.air.tank.position.set(-0.63, TOP, 0.16);
    this.hide();
  }
  hide() {
    this.stage = null;
    this.root.visible = false;
    this.interrupt();
  }
  interrupt() {
    this.dragging = this.ready = false;
    this.finger.reset();
    if (this.stage === 'lower' || this.stage === 'lift') {
      this.stage = 'lift';
      this.saw.arm.rotation.x = -REST;
    }
  }
  get instruction() {
    return steps[this.stage][2];
  }
  begin() {
    const p = this.station.p;
    this.cutting = this.station.s === 'cut';
    this.root.visible = true;
    this.saw.base.visible = this.cutting;
    this.air.tank.visible = this.air.gun.visible = this.hose.visible = this.coupler.visible = !this.cutting;
    this.saw.arm.rotation.x = -REST;
    this.air.gun.rotation.set(0, 0, 0);
    this.air.gun.position.set(-0.35, TOP + 0.003, 0.16);
    this.air.strip.position.set(-0.25, TOP + 0.021, 0.31);
    this.coupler.position.copy(this.air.tank.position).add(v(0.12, 0.022, 0.105));
    this.plugHome = this.cutting ? this.saw.base.position.clone().add(v(-0.11, 0.075, 0.145))
      : this.air.tank.position.clone().add(v(-0.07, 0.035, 0.12));
    this.plug.position.copy(this.plugHome);
    let stage;
    if (this.cutting) stage = p.sawPlugged ? 'lift' : 'cord';
    else if (p.tackerSetup === 'bare') stage = 'hose';
    else if (p.tackerSetup === 'hose') stage = 'cord';
    else stage = p.tackerNails ? 'align' : 'magazine';
    this.setStage(stage);
  }
  setStage(stage, keepGrip = false) {
    this.stage = stage;
    this.dragging = keepGrip;
    this.ready = false;
    this.finger.reset();
    const { gun, strip, slider } = this.air;
    strip.visible = stage === 'magazine';
    slider.position.x = stage === 'magazine' ? 0.141 : 0.066;
    const socket = this.socketPosition();
    if (stage === 'outlet') this.plug.position.copy(socket).add(v(-0.16, -0.072, 0.047));
    else if (this.cutting ? this.station.p.sawPlugged : this.station.p.tackerSetup === 'powered')
      this.plug.position.copy(socket);
    if (stage === 'align' || stage === 'fire') {
      const h = this.station.hardware;
      gun.quaternion.setFromUnitVectors(v(0, 1, 0), h.normal);
      this.contact = this.station.p.amount ? world(h.g) : h.p.clone();
      gun.position.copy(this.contact);
      if (stage === 'align') gun.position.add(v(0.095, 0.035, -0.115));
      h.g.visible = this.station.p.amount > 0;
    }
    this.updateLead();
    if (!this.cutting) this.updateHose();
  }
  socketPosition() {
    return this.outlet.position.clone().add(v(0, 0, 0.027));
  }
  updateLead() {
    const source = this.cutting ? this.saw.base.position.clone().add(v(-0.17, 0.032, -0.06))
      : this.air.tank.position.clone().add(v(-0.095, 0.08, 0.04));
    const end = this.plug.position.clone().add(v(0, 0, 0.052));
    const points = [source];
    if (end.z < -1) points.push(v(source.x, TOP + 0.015, -0.55), v(source.x, 0.08, -0.8),
      v(0.38, 0.052, -2.57), v(0.42, 0.62, -2.65));
    else points.push(this.plugHome.clone().add(v(-0.058, -0.005, 0.055)));
    points.push(end);
    route(this.lead, points, 0.005);
  }
  updateHose() {
    if (this.station.p.tackerSetup !== 'bare') this.coupler.position.copy(world(this.air.inlet));
    this.coupler.quaternion.copy(this.air.gun.quaternion);
    const start = this.air.tank.position.clone().add(v(0.144, 0.153, 0.027));
    const tip = this.coupler.position.clone();
    route(this.hose, [start, start.clone().add(v(0.058, -0.092, 0.058)),
      v((start.x + tip.x) / 2, TOP + 0.026, Math.min(start.z, tip.z) - 0.10), tip], 0.006);
  }
  view() {
    if (this.stage === 'outlet') return { aim: this.socketPosition().add(v(-0.055, -0.015, 0)),
      dir: v(0.05, 0.08, 1), span: 0.50, vertical: 0.32 };
    if (this.cutting) return { aim: this.saw.base.position.clone().add(v(0, 0.205, 0)),
      dir: v(-1, 0.50, 0.77), span: 0.82, vertical: 0.62 };
    if (this.stage === 'align' || this.stage === 'fire') return {
      aim: this.contact.clone().add(v(0.071, 0.035, -0.086)), dir: v(-0.82, 0.42, -1),
      span: 0.52, vertical: 0.36 };
    return { aim: this.air.tank.position.clone().add(v(0.16, 0.085, 0.035)),
      dir: v(0.09, 0.88, 1), span: 0.79, vertical: 0.46 };
  }
  handleAt(angle) {
    const arm = this.saw.arm;
    return this.saw.handle.position.clone().applyAxisAngle(v(1, 0, 0), -angle)
      .add(arm.position).add(this.saw.base.position);
  }
  guides() {
    const s = this.station, a = this.air, stage = this.stage;
    let pick, dest, hole;
    switch (stage) {
      case 'hose': pick = this.coupler.position; dest = world(a.inlet); break;
      case 'cord': pick = this.plug.position; break;
      case 'outlet': pick = this.plug.position; dest = this.socketPosition(); break;
      case 'magazine': pick = a.strip.position; dest = world(a.magazine); break;
      case 'lift': case 'lower':
        pick = world(this.saw.handle); dest = this.handleAt(stage === 'lift' ? RAISED : 0); break;
      case 'align':
        pick = world(a.grip); hole = s.screen(this.contact);
        dest = this.contact.clone().add(pick.clone().sub(a.gun.position)); break;
      case 'fire': pick = world(a.trigger); break;
    }
    const [label, target] = steps[stage];
    return { machineStage: stage, pick: s.screen(pick), dest: dest && s.screen(dest), destWorld: dest,
      tip: stage === 'align' && s.screen(a.gun.position), hole, label, target, pickRadius: 40 };
  }
  input(p, down, marks, w, h, g) {
    const stage = this.stage, project = this.station.p;
    if (stage === 'fire') {
      this.dragging &&= down;
      if (!this.finger.read(marks, w, h)) return;
      project.tackerNails--;
      this.station.hardware.update(1);
      this.station.hardware.g.visible = true;
      return 'nailed';
    }
    if (!down) {
      if (this.dragging && (stage === 'lift' || stage === 'lower')) this.interrupt();
      this.dragging = false;
      this.ready = true;
      return;
    }
    if (!this.dragging) {
      if (!this.ready || distance(p, g.pick) > g.pickRadius) return;
      this.dragging = true;
      this.ready = false;
      if (stage === 'cord') {
        this.setStage('outlet', true);
        return 'select';
      }
    }
    if (stage === 'lift' || stage === 'lower') {
      const low = this.station.screen(this.handleAt(0)), high = this.station.screen(this.handleAt(RAISED));
      const dx = high.x - low.x, dy = high.y - low.y;
      const t = clamp(((p.x - low.x) * dx + (p.y - low.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      this.saw.arm.rotation.x = -RAISED * t;
      if (stage === 'lift' && t >= 0.9) {
        this.stage = 'lower';
        return 'saw';
      }
      if (stage === 'lower' && t <= 0.08) return 'cut';
      return;
    }
    const position = this.station.screenPlane(p, g.destWorld);
    if (!position) return;
    if (stage === 'align') this.air.gun.position.add(position.sub(world(this.air.grip)));
    else if (stage === 'outlet') this.plug.position.copy(position);
    else if (stage === 'hose') this.coupler.position.copy(position);
    else this.air.strip.position.copy(position);
    const size = this.station.size;
    if (distance(p, g.dest) > Math.min(30, Math.min(size.w, size.h) * 0.07)) {
      if (stage === 'outlet') this.updateLead();
      if (stage === 'align' || stage === 'hose') this.updateHose();
      return;
    }
    if (stage === 'hose') {
      project.tackerSetup = 'hose';
      this.setStage('cord');
    } else if (stage === 'outlet') {
      if (this.cutting) project.sawPlugged = true;
      else project.tackerSetup = 'powered';
      this.setStage(this.cutting ? 'lift' : 'magazine');
    } else if (stage === 'magazine') {
      project.tackerNails = 4;
      this.setStage('align');
    } else {
      this.setStage('fire', true);
      this.finger.read(marks, w, h);
    }
    return 'select';
  }
}
