import { paintHand } from './hand-model.js';
import { isDriver } from './project.js';

const DARK = '#213f34',
  MINT = '#e3ffdb',
  GOLD = '#ffc775',
  WHITE = '#fff8e9';
function line(ctx, a, b, color, width = 2, dash = []) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);
}
function circle(ctx, p, r, color, fill = false) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
  if (fill) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}
function text(ctx, p, value, fg = WHITE, bg = DARK) {
  ctx.font = '600 12px "Malgun Gothic","Noto Sans CJK KR",sans-serif';
  const width = ctx.measureText(value).width + 14;
  const x = Math.max(width / 2 + 2, Math.min(ctx.canvas.width - width / 2 - 2, p.x)),
    y = Math.max(12, Math.min(ctx.canvas.height - 14, p.y));
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - 11, width, 22, 4);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.fillText(value, x, y);
}
function arrow(ctx, a, b, color) {
  line(ctx, a, b, color, 2, [6, 5]);
  const t = Math.atan2(b.y - a.y, b.x - a.x);
  for (const n of [-1, 1])
    line(
      ctx,
      b,
      { x: b.x - 9 * Math.cos(t + n * 0.48), y: b.y - 9 * Math.sin(t + n * 0.48) },
      color,
      2,
    );
}
function marker(ctx, p, color) {
  circle(ctx, p, 9, DARK, true);
  circle(ctx, p, 8, color);
  circle(ctx, p, 2, color, true);
}
function paintTrackedHand(ctx, joints, width, held, closed, time) {
  if (held) {
    const wrist = joints[0], knuckle = joints[9];
    const size = Math.max(width * 3, Math.hypot(wrist.x - knuckle.x, wrist.y - knuckle.y));
    const top = Math.min(...joints.map(p => p.y)) - width * 0.6;
    const above = top > size * 0.65;
    const edge = above ? top : Math.max(...joints.map(p => p.y)) + width * 0.6;
    const center = (joints[5].x + joints[17].x) / 2;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let strand = -1; strand <= 1; strand++) {
      for (let step = 0; step <= 12; step++) {
        const t = step / 12;
        const wave = Math.sin(t * 6 - time * 0.004 + strand * 2);
        const x = center + size * (strand * 0.28 + wave * 0.08);
        const y = edge + (above ? -1 : 1) * size * (0.08 + t * (strand === 0 ? 0.55 : 0.42));
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = DARK;
    ctx.lineWidth = Math.max(3.5, size * 0.11);
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = Math.max(1.7, size * 0.055);
    ctx.stroke();
    ctx.restore();
  }
  paintHand(ctx, joints, width, held ? GOLD : closed ? MINT : WHITE);
}
export function drawGuides(ctx, state, motionGuide, time) {
  const { s, g, held, latched, point, handPose, gripClosed, station, work, near,
    rounds, sawTowardB, hammerArmed, benchPoint } = state;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!work) {
    if (
      benchPoint &&
      benchPoint.x > 10 &&
      benchPoint.x < ctx.canvas.width - 10 &&
      benchPoint.y > 35 &&
      benchPoint.y < ctx.canvas.height - 20
    ) {
      marker(ctx, benchPoint, GOLD);
      line(ctx, benchPoint, { x: benchPoint.x + 24, y: benchPoint.y - 28 }, DARK);
      text(
        ctx,
        { x: benchPoint.x + 48, y: benchPoint.y - 31 },
        s === 'done' ? '완성한 책장' : near ? 'E · 작업 시작' : '작업대',
      );
    }
    return;
  }
  if (station.cutLabel && performance.now() < station.cutLabel.until) {
    const item = station.cutLabel,
      q = station.screen(item.mesh.position);
    const p = {
      x: Math.max(93, Math.min(ctx.canvas.width - 93, q.x)),
      y: Math.max(65, Math.min(ctx.canvas.height - 24, q.y - 30)),
    };
    text(ctx, p, item.name + ' · ' + item.size + ' mm', WHITE, '#80502e');
  }
  if (s === 'done') return;
  if (g.machineStage) {
    if (g.dest) {
      const from = g.tip || g.pick, to = g.hole || g.dest;
      arrow(ctx, from, to, DARK);
      marker(ctx, to, MINT);
      text(ctx, { x: to.x, y: to.y + 24 }, g.target);
    }
    marker(ctx, g.pick, GOLD);
    const label = g.machineStage === 'fire' ? g.label + ' · 잔여 ' + station.p.tackerNails + '발' : g.label;
    text(ctx, { x: g.pick.x, y: g.pick.y - 24 }, label, WHITE, '#744522');
  } else if (g.drillStage) {
    const dragging = station.drill.dragging;
    if (g.dest) {
      const aligning = g.drillStage === 'align';
      const from = aligning ? g.tip : g.pick, to = aligning ? g.hole : g.dest;
      arrow(ctx, from, to, DARK);
      circle(ctx, to, aligning ? 8 : 13, MINT);
      text(ctx, { x: to.x, y: to.y + 24 }, g.target);
    }
    if (g.drillStage === 'trigger') {
      const percent = Math.floor(station.p.amount / 180 * 100);
      text(ctx, { x: g.pick.x, y: g.pick.y - 28 }, g.label + ' · ' + percent + '%');
    } else if (!dragging || g.drillStage === 'direction') {
      circle(ctx, g.pick, 12, GOLD);
      text(ctx, { x: g.pick.x, y: g.pick.y - 23 }, g.label, WHITE, '#744522');
    }
  } else if (g.item) {
    const ready = held && station.placementLocked;
    if (!ready) arrow(ctx, g.item, g.dest, DARK);
    if (!held) {
      circle(ctx, g.item, g.pickRadius, '#213f3480');
      marker(ctx, g.item, GOLD);
    }
    const same = Math.hypot(g.item.x - g.dest.x, g.item.y - g.dest.y) < 42;
    if (!held || !same)
      text(ctx, { x: g.item.x, y: g.item.y - 25 }, held ? '이동 중' : '집기', WHITE, '#744522');
    text(ctx, { x: g.dest.x, y: g.dest.y + 25 }, ready ? '손 펴기' : s === 'stand' ? '세울 자리' : '놓을 자리', ready ? DARK : WHITE, ready ? MINT : DARK);
  } else if (g.pick) {
    if (!held && !latched) {
      circle(ctx, g.pick, g.pickRadius, '#213f3480');
      marker(ctx, g.pick, GOLD);
      text(ctx, { x: g.pick.x, y: g.pick.y + 23 }, '손잡이 집기', WHITE, '#744522');
    }
    if (s === 'cut') {
      line(ctx, g.a, g.b, DARK, 6);
      line(ctx, g.a, g.b, GOLD, 2.5, [6, 4]);
      for (const [pos, tag] of [
        [g.a, 'A'],
        [g.b, 'B'],
      ]) {
        const next = held && (tag === 'B') === sawTowardB;
        marker(ctx, pos, next ? MINT : GOLD);
        text(ctx, { x: pos.x - 18, y: pos.y }, tag, next ? DARK : WHITE, next ? MINT : DARK);
      }
      if (held) text(ctx, { x: g.a.x - 66, y: (g.a.y + g.b.y) / 2 }, rounds + ' / 2 왕복');
    } else if (isDriver(s)) {
      if (held && !latched) {
        circle(ctx, g.align, 14, MINT);
        arrow(ctx, point || g.pick, g.align, DARK);
      }
      marker(ctx, g.c, GOLD);
      if (latched) {
        circle(ctx, g.c, g.r, '#334c3c');
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(g.c.x, g.c.y, g.r, -1.35, 1.04);
        ctx.stroke();
        const degrees = station.p.amount;
        if (degrees > 0) {
          ctx.strokeStyle = MINT;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(g.c.x, g.c.y, g.r, 0, degrees * Math.PI / 180);
          ctx.stroke();
        }
        const h = { x: g.c.x + g.r * Math.cos(1.04), y: g.c.y + g.r * Math.sin(1.04) };
        line(ctx, h, { x: h.x + 1, y: h.y - 10 }, GOLD, 3);
        line(ctx, h, { x: h.x + 11, y: h.y - 2 }, GOLD, 3);
        marker(ctx, { x: g.c.x + g.r, y: g.c.y }, MINT);
        text(
          ctx,
          { x: g.c.x, y: g.c.y + g.r + 21 },
          Math.round(degrees) + '° / 180°',
        );
      } else text(ctx, { x: g.c.x - 32, y: g.c.y - 24 }, held ? '끝 맞추기' : s === 'support' ? '받침 나사' : '나사');
    } else {
      circle(ctx, g.c, 9, GOLD);
      if (held) {
        const strike = g.strike,
          back = { x: strike.x, y: strike.y - g.pull };
        line(ctx, { x: back.x - 19, y: back.y }, { x: back.x + 19, y: back.y }, DARK, 2, [5, 4]);
        line(ctx, { x: strike.x - 19, y: strike.y }, { x: strike.x + 19, y: strike.y }, GOLD, 3);
        arrow(ctx, hammerArmed ? back : strike, hammerArmed ? strike : back, DARK);
        text(ctx, { x: back.x + 48, y: back.y }, '들기');
        text(ctx, { x: strike.x, y: strike.y + 30 }, '타격');
        text(ctx, { x: g.c.x, y: g.c.y - 24 }, station.p.amount + ' / 3타');
      }
    }
  }
  motionGuide?.draw(ctx, state, time);
  if (point && handPose?.marks && handPose.width && handPose.height) {
    const { marks, x, y, width, height } = handPose;
    const palmSize = Math.max(
      Math.hypot((marks[5].x - marks[17].x) * width, (marks[5].y - marks[17].y) * height),
      Math.hypot((marks[0].x - marks[9].x) * width, (marks[0].y - marks[9].y) * height),
    );
    const fittedScale = Math.min(ctx.canvas.width / width, ctx.canvas.height / height) * 0.34;
    const drawnPalm = Math.max(30, Math.min(48, palmSize * fittedScale));
    const scale = drawnPalm / Math.max(palmSize, Math.min(width, height) * 0.06);
    const joints = marks.map((m) => ({
      x: point.x + (x - m.x) * width * scale,
      y: point.y + (m.y - y) * height * scale,
    }));
    const fingerWidth = Math.max(4, palmSize * scale * 0.26);
    paintTrackedHand(ctx, joints, fingerWidth, held, gripClosed, time);
    const { x: aimX, y: aimY } = point;
    ctx.beginPath();
    ctx.moveTo(aimX, aimY - 3);
    ctx.lineTo(aimX + 3, aimY);
    ctx.lineTo(aimX, aimY + 3);
    ctx.lineTo(aimX - 3, aimY);
    ctx.closePath();
    ctx.fillStyle = DARK;
    ctx.fill();
  }
}
export function blueprint(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = 1.6;
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  const c = canvas.getContext('2d');
  c.scale(d, d);
  const sc = Math.min(w / 2.11, h / 1.86);
  function pt(x, y, z) {
    return {
      x: w * 0.5 + sc * (x * 0.99 + z * 0.61),
      y: h * 0.46 + sc * (-y + z * 0.28 - x * 0.1),
    };
  }
  const panel = (x, y, z, dx, dy, dz) => {
    const p = [
      pt(x, y, z),
      pt(x + dx, y, z),
      pt(x + dx, y + dy, z),
      pt(x, y + dy, z),
      pt(x, y, z + dz),
      pt(x + dx, y, z + dz),
      pt(x + dx, y + dy, z + dz),
      pt(x, y + dy, z + dz),
    ];
    for (const [ids, col] of [
      [[0, 1, 2, 3], '#e2e7d9'],
      [[0, 4, 7, 3], '#c2d0bc'],
      [[3, 2, 6, 7], '#eaf0e3'],
      [[4, 5, 6, 7], '#d2dfcc'],
    ]) {
      c.beginPath();
      ids.forEach((j, i) => (i ? c.lineTo(p[j].x, p[j].y) : c.moveTo(p[j].x, p[j].y)));
      c.closePath();
      c.fillStyle = col;
      c.fill();
      c.strokeStyle = '#446552';
      c.lineWidth = 1.1;
      c.stroke();
    }
  };
  for (const y of [-0.54, 0.326]) panel(-0.44, y, -0.24, 0.88, 0.214, 0.035);
  panel(0.406, -0.54, -0.21, 0.034, 1.08, 0.46);
  for (const y of [-0.54, -0.018, 0.505]) panel(-0.412, y, -0.21, 0.824, 0.036, 0.46);
  panel(-0.44, -0.54, -0.21, 0.034, 1.08, 0.46);
  for (const [a, b, label, off] of [
    [pt(-0.44, -0.69, 0.25), pt(0.44, -0.69, 0.25), '330', 9],
    [pt(0.64, -0.54, -0.21), pt(0.64, 0.54, -0.21), '450', 0],
  ]) {
    line(c, a, b, '#657b66', 0.85);
    for (const p of [a, b])
      line(c, { x: p.x - 3, y: p.y + 3 }, { x: p.x + 3, y: p.y - 3 }, '#657b66', 0.85);
    c.font = '9px monospace';
    c.textAlign = 'center';
    c.fillStyle = DARK;
    c.fillText(label, (a.x + b.x) / 2 + (off ? 0 : 12), (a.y + b.y) / 2 + off);
  }
}
export function drawSkeleton(canvas, marks, held, closed, time) {
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, canvas.width, canvas.height);
  if (!marks) return;
  const p = marks.map((m) => ({ x: m.x * canvas.width, y: m.y * canvas.height }));
  paintTrackedHand(c, p, Math.max(4, canvas.width * 0.009), held, closed, time);
}
