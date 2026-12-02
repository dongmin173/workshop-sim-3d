import * as T from 'three';
import { cordlessDrill, TOP } from './scenery.js';
import { IndexTrigger, distance } from './project.js';

const grip = new T.Vector3(0.046, 0.10, 0);
const socket = new T.Vector3(0.097, 0.099, 0);
const instructions = {
  battery: '배터리를 집어 손잡이 끝의 장착 위치에 가져다 대세요.',
  pickup: '드릴 손잡이를 집으세요.',
  direction: '주먹을 쥔 채 검지만 폈다가 접어 조임 방향을 선택하세요.',
  load: '나사를 집어 드릴 비트 끝에 붙이세요.',
  align: '손잡이를 다시 집고 드릴 끝을 표시된 체결 위치로 옮기세요.',
  trigger: '주먹을 쥔 채 검지만 폈다가 접으면 조여요. 검지를 다시 펴면 멈춰요.',
};

export class Drill {
  constructor(station) {
    this.station = station;
    Object.assign(this, cordlessDrill());
    this.handleDepth = socket.x + new T.Box3().setFromObject(this.battery).max.x;
    station.scene.add(this.body, this.battery);
    this.finger = new IndexTrigger();
    this.hide();
  }
  hide() {
    this.stage = null;
    this.body.visible = this.battery.visible = false;
    this.interrupt();
  }
  interrupt() {
    this.dragging = false;
    this.ready = false;
    this.finger.reset();
    this.trigger.position.y = 0.082;
  }
  begin(hardware, amount) {
    this.hardware = hardware;
    this.seated = amount > 0;
    this.normal = hardware.normal;
    this.head = hardware.g.getWorldPosition(new T.Vector3());
    const vertical = this.normal.y > 0.9;
    // Keep 3 mm between the fitted pack and the bench when the bit is at the hole.
    const fitsBelow = hardware.p.y - TOP >= this.handleDepth + 0.003;
    this.handleAxis = vertical ? new T.Vector3(1, 0, 0) : new T.Vector3(0, fitsBelow ? -1 : 1, 0);
    const cross = this.handleAxis.clone().cross(this.normal);
    this.body.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(this.handleAxis, this.normal, cross));
    this.battery.quaternion.copy(this.body.quaternion);
    this.park = hardware.p.clone().addScaledVector(this.normal, 0.067);
    if (vertical) this.park.addScaledVector(this.handleAxis, -0.075);
    else this.park.y += 0.034;
    this.body.position.copy(this.park);
    this.batteryHome = this.body.localToWorld(socket.clone()).addScaledVector(this.normal, -0.081);
    this.screwHome = hardware.p.clone().addScaledVector(this.normal, 0.036)
      .addScaledVector(this.handleAxis, vertical ? 0.13 : 0.096);
    this.body.visible = this.battery.visible = true;
    const setup = this.station.p.drillSetup;
    this.selector.position.z = setup === 'forward' ? 0.004 : 0;
    this.setStage(setup === 'bare' ? 'battery' : setup === 'fitted' ? 'pickup' : this.seated ? 'align' : 'load');
  }
  setStage(stage, keepGrip = false) {
    this.interrupt();
    this.dragging = keepGrip;
    this.stage = stage;
    this.sync();
  }
  get instruction() {
    return instructions[this.stage];
  }
  view() {
    const locked = this.stage === 'trigger';
    const dir = new T.Vector3(0, 0.29, 1).addScaledVector(this.normal, 0.32);
    const aim = this.hardware.p.clone().addScaledVector(this.normal, locked ? 0.068 : 0.095)
      .addScaledVector(this.handleAxis, locked ? 0.029 : 0.052);
    return { aim, dir, span: locked ? 0.28 : 0.43, vertical: locked ? 0.215 : 0.33 };
  }
  moveScrew(world) {
    const screw = this.hardware.g;
    screw.position.copy(screw.parent.worldToLocal(world.clone()));
  }
  drive(amount) {
    const angle = -amount * Math.PI / 15;
    this.spindle.rotation.y = angle;
    this.hardware.update(amount / 180, angle);
    this.sync();
  }
  sync() {
    if (!this.stage) return;
    if (this.stage === 'trigger') {
      this.hardware.g.getWorldPosition(this.body.position);
    }
    if (this.station.p.drillSetup !== 'bare') this.battery.position.copy(this.body.localToWorld(socket.clone()));
    else if (!this.dragging) this.battery.position.copy(this.batteryHome);
    if (this.seated || this.stage === 'trigger') return;
    if (this.stage === 'align') this.moveScrew(this.body.position);
    else if (!this.dragging || this.stage !== 'load') this.moveScrew(this.screwHome);
  }
  guides() {
    const screen = (v) => this.station.screen(v);
    const handle = this.body.localToWorld(grip.clone());
    let pick, dest, label, target;
    switch (this.stage) {
      case 'battery':
        pick = this.battery.position;
        dest = this.body.localToWorld(socket.clone());
        label = '배터리'; target = '장착 위치';
        break;
      case 'pickup':
        pick = handle; label = '손잡이 집기';
        break;
      case 'direction':
        pick = this.selector.getWorldPosition(new T.Vector3()); label = '조임 방향 버튼';
        break;
      case 'load':
        pick = this.hardware.g.getWorldPosition(new T.Vector3());
        dest = this.body.position; label = '나사'; target = '비트 끝';
        break;
      case 'align':
        pick = handle;
        dest = this.head.clone().add(grip.clone().applyQuaternion(this.body.quaternion));
        label = '손잡이 집기'; target = '체결 위치';
        break;
      case 'trigger':
        pick = this.trigger.getWorldPosition(new T.Vector3());
        label = this.finger.down ? '조이는 중' : '방아쇠';
        break;
    }
    const tip = this.body.position.clone();
    if (!this.seated) tip.addScaledVector(this.normal, -this.head.distanceTo(this.hardware.p));
    return {
      drillStage: this.stage, pick: screen(pick), dest: dest && screen(dest), destWorld: dest,
      tip: screen(tip), hole: screen(this.seated ? this.head : this.hardware.p),
      label, target, pickRadius: 36,
    };
  }
  input(p, down, marks, width, height, g) {
    if (!down) this.ready = true;
    if (this.stage === 'direction' || this.stage === 'trigger') {
      this.dragging &&= down; // Carry the original handle pickup until the hand opens.
      const wasPressed = this.finger.down;
      const pressed = this.finger.read(marks, width, height);
      if (this.stage === 'direction' && pressed) {
        this.station.p.drillSetup = 'forward';
        this.selector.position.z = 0.004;
        this.setStage(this.seated ? 'align' : 'load');
        return 'select';
      }
      this.trigger.position.y = pressed ? 0.087 : 0.082;
      return pressed && !wasPressed ? 'driver' : null;
    }
    if (!down) {
      if (this.dragging) {
        this.dragging = false;
        this.body.position.copy(this.park);
        this.sync();
      }
      return;
    }
    if (!this.dragging && this.ready && distance(p, g.pick) <= g.pickRadius) {
      this.ready = false;
      if (this.stage === 'pickup') {
        this.body.position.addScaledVector(this.normal, 0.018);
        this.setStage('direction', true);
        this.finger.read(marks, width, height);
        return 'select';
      }
      this.dragging = true;
    }
    if (!this.dragging) return;
    const world = this.station.screenPlane(p, g.destWorld);
    if (!world) return;
    if (this.stage === 'battery') this.battery.position.copy(world);
    else if (this.stage === 'load') this.moveScrew(world);
    else this.body.position.copy(world).sub(grip.clone().applyQuaternion(this.body.quaternion));
    this.sync();
    if (distance(p, g.dest) > 20) return;
    if (this.stage === 'battery') {
      this.station.p.drillSetup = 'fitted';
      this.setStage('pickup');
    } else if (this.stage === 'load') {
      this.setStage('align');
    } else {
      this.hardware.update(this.station.p.amount / 180);
      this.setStage('trigger', true);
      this.finger.read(marks, width, height);
    }
    return 'select';
  }
}
