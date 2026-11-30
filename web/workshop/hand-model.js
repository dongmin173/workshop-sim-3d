// Landmark order matches the webcam model. Both poses share the same palm.
export const OPEN_HAND = [
  [0, 2.75],
  [2.7, 0.7], [4.4, 0.1], [5.9, -0.9], [6.8, -2.2],
  [3.6, -2.4], [4.3, -4.9], [4.6, -6.6], [4.8, -8.1],
  [1.3, -3.1], [1.4, -6.1], [1.4, -8], [1.4, -9.6],
  [-1.3, -3], [-1.6, -5.7], [-1.8, -7.5], [-2, -8.9],
  [-3.6, -2.5], [-4.3, -4.6], [-4.8, -6], [-5.2, -7.1],
];
export const CLOSED_HAND = new Map([
  [3, [5, -1.9]], [4, [5.5, -3]],
  [6, [4, -4.35]], [7, [5, -4.35]], [8, [5.7, -3.1]],
  [10, [1.4, -5.6]], [11, [1.6, -5.4]], [12, [1.8, -3.8]],
  [14, [-1.6, -5.3]], [15, [-1.7, -5.1]], [16, [-1.5, -3.7]],
  [18, [-4.1, -4.4]], [19, [-4.2, -4.2]], [20, [-3.9, -3.1]],
]);

const FINGERS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

export function paintHand(ctx, points, width, color) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const wrist = points[0], index = points[5], pinky = points[17];
  const heelX = (index.x - pinky.x) * 0.29, heelY = (index.y - pinky.y) * 0.29;
  const palm = new Path2D();
  palm.moveTo(wrist.x + heelX, wrist.y + heelY);
  palm.quadraticCurveTo(points[1].x, points[1].y, index.x, index.y);
  for (const i of [9, 13, 17]) palm.lineTo(points[i].x, points[i].y);
  palm.quadraticCurveTo(
    pinky.x * 0.3 + wrist.x * 0.7 - heelX, pinky.y * 0.3 + wrist.y * 0.7 - heelY,
    wrist.x - heelX, wrist.y - heelY,
  );
  palm.quadraticCurveTo(
    wrist.x + (wrist.x - points[9].x) * 0.18, wrist.y + (wrist.y - points[9].y) * 0.18,
    wrist.x + heelX, wrist.y + heelY,
  );
  palm.closePath();

  const fingers = FINGERS.map(([base, mid, end, tip]) => {
    const a = points[base], b = points[mid], c = points[end], d = points[tip];
    const path = new Path2D();
    path.moveTo(a.x, a.y);
    path.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2);
    path.quadraticCurveTo(c.x, c.y, d.x, d.y);
    return { path, thickness: width * (base === 17 ? 0.78 : base === 1 ? 1.12 : 1) };
  });

  // Outline the union first so the fingers grow continuously out of the palm.
  ctx.fillStyle = '#213f34';
  ctx.fill(palm);
  ctx.strokeStyle = '#213f34';
  ctx.lineWidth = 3;
  ctx.stroke(palm);
  for (const { path, thickness } of fingers) {
    ctx.lineWidth = thickness + 3;
    ctx.stroke(path);
  }
  ctx.fillStyle = color;
  ctx.fill(palm);
  ctx.strokeStyle = color;
  for (const { path, thickness } of fingers) {
    ctx.lineWidth = thickness;
    ctx.stroke(path);
  }

  // Short knuckle creases stay legible when fingertips fold over the palm.
  ctx.strokeStyle = '#41604c';
  ctx.lineWidth = Math.max(1, width * 0.12);
  ctx.beginPath();
  for (const [base, mid, end] of FINGERS) {
    const p = points[mid];
    const dx = points[end].x - points[base].x, dy = points[end].y - points[base].y;
    const scale = width * 0.22 / Math.max(1, Math.hypot(dx, dy));
    ctx.moveTo(p.x - dy * scale, p.y + dx * scale);
    ctx.lineTo(p.x + dy * scale, p.y - dx * scale);
  }
  ctx.stroke();
  ctx.restore();
}
