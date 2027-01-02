const mesh = [];
// Anatomical contours, from crown to sole. Local sections are elliptical.
function shape(group, rows, N = 24) {
  let prev;
  for (let k = 0; k < rows.length; k++) {
    let [y, x, z, rx, rz] = rows[k],
      r = [];
    for (let j = 0; j < N; j++) {
      let a = (j * Math.PI * 2) / N;
      r.push([x + rx * Math.sin(a), y, z + rz * Math.cos(a)]);
    }
    if (prev)
      for (let j = 0; j < N; j++) {
        let n = (j + 1) % N;
        mesh.push([group, prev[j], prev[n], r[n], r[j]]);
      }
    prev = r;
  }
}
function muscle(i, x, y, z, w, h, d, slant = 0, tilt = 0) {
  shape(
    i,
    Array.from({ length: 13 }, (_, j) => {
      let a = (j / 12 - 0.5) * Math.PI,
        t = Math.sin(a),
        s = Math.cos(a);
      return [y + t * h, x + slant * t, z + tilt * t, w * s, d * s];
    }),
    16,
  );
}
shape(-1, [
  [0, 0, -1, 1, 1],
  [1, 0, -1, 6, 6],
  [3, 0, -1, 9, 9],
  [7, 0, -1, 11, 11],
  [12, 0, -1, 11.4, 12],
  [16, 0, -1, 11, 12],
  [19, 0, 0, 10, 11],
  [23, 0, 1, 8, 10],
  [26, 0, 4, 5, 7],
  [27, 0, 6, 3, 4],
]);
shape(
  -1,
  [
    [17, 0, -2, 8, 8],
    [27, 0, -2, 7, 8],
    [32, 0, -2, 9, 9],
    [37, 0, -2, 21, 11],
    [41, 0, 0, 26, 12],
    [47, 0, 0, 28, 14],
    [55, 0, 0, 26, 14],
    [62, 0, 0, 23, 12],
    [70, 0, 0, 20, 11],
    [79, 0, 0, 18, 11],
    [86, 0, 0, 19, 12],
    [94, 0, 0, 21, 13],
    [102, 0, 0, 20, 12],
    [109, 0, 0, 12, 10],
    [114, 0, 0, 4, 5],
  ],
  36,
);
muscle(-1, 0, 16, 11, 1.8, 4, 2, 0, 1);
for (let s of [-1, 1]) {
  let m = (i, x, y, z, w, h, d, a = 0, b = 0) =>
    muscle(i, x * s, y, z, w, h, d, a * s, b);
  m(-1, 6, 21, 6, 3.5, 4.4, 3, -1);
  m(-1, 6, 31, 1, 2, 8, 4, 3);
  m(0, 12, 40, 10, 12, 2, 3, 4, -1);
  for (let k = 0; k < 4; k++) m(3, 19 - k * 0.85, 56 + k * 4, 8, 4, 3.2, 3, -3);
  m(2, 43, 84, 5, 2.6, 12, 2, 5);
  m(7, 19, 168, 2, 2.6, 18, 2.7, -1);
  m(-1, 11, 14, -2, 1.3, 3, 2);
  m(-1, 4.7, 12, 9, 4, 1, 1, 0.6);
  m(-1, 5, 30, 5, 1.6, 8, 2, -3);
  m(4, 16, 42, -8, 10, 13, 6, 8);
  m(4, 14, 58, -7, 10, 19, 6, -7);
  m(0, 13, 47, 10, 13, 10, 7, -2);
  m(1, 30, 46, 0, 9, 12, 11, 3);
  m(3, 17, 71, 6, 4, 16, 5, -3);
  for (let j = 0; j < 4; j++)
    m(3, 5.7, 61 + j * 8, 11 - j * 0.1, 5.4, 4.6, 3.6);
  m(2, 35, 62, 2, 6.5, 14, 7, 3);
  m(2, 34, 61, -4, 6.6, 15, 6, 4);
  shape(
    2,
    [
      [65, 36 * s, 0, 5, 6],
      [73, 39 * s, 0, 5, 5],
      [80, 41 * s, 1, 6, 6],
      [87, 44 * s, 2, 5.5, 5],
      [99, 48 * s, 4, 3.3, 3.6],
      [104, 49 * s, 4, 3.4, 3],
      [110, 50 * s, 5, 4.3, 3.2],
      [115, 51 * s, 5, 3.5, 2.4],
    ],
    16,
  );
  for (let j = 0; j < 4; j++)
    m(2, 48.5 + j * 1.7, 116, 5, 1, 5 - Math.abs(j - 1), 1, 0.5);
  m(2, 46, 109, 7, 1.4, 5, 1.6, -1);
  m(6, 11, 100, -7, 11, 13, 10);
  shape(5, [
    [93, 12 * s, 0, 8, 8],
    [103, 12 * s, 0, 11, 13],
    [114, 13 * s, 0, 11, 13],
    [129, 14 * s, 1, 9, 10],
    [141, 15 * s, 1, 6.7, 7],
    [148, 15 * s, 1, 6, 7],
  ]);
  m(8, 13, 120, -6, 8, 21, 6, 1);
  m(5, 17, 119, 5, 7, 23, 8, -1);
  m(5, 10, 124, 6, 5.6, 19, 7, 1);
  m(5, 14, 145, 6, 4.7, 6, 3);
  shape(
    7,
    [
      [145, 15 * s, 0, 5, 6],
      [154, 16 * s, -1, 6, 7],
      [163, 17 * s, -3, 7, 9],
      [172, 17 * s, -3, 6, 7],
      [184, 18 * s, -2, 4, 5],
      [192, 18 * s, -2, 3.7, 5],
      [197, 18 * s, 2, 5, 10],
      [201, 19 * s, 5, 6, 13],
      [203, 19 * s, 5, 6, 13],
    ],
    18,
  );
  m(7, 15, 164, -7, 5, 15, 6, 1);
}
export function renderBody(a, colors, filterMuscle, spin, yawState) {
  const ctx = a.getContext('2d'),
    trainingView = true,
    tab = 'Training',
    zoom = 1,
    reduced = true,
    e = null;
  let frame,
    drag,
    yaw = yawState.current;
  let drawnYaw = null,
    last = 0,
    W,
    H,
    S,
    hit = [];
  a.onpointerdown = (v) => {
    drag = [v.clientX, yaw, v.clientY];
    a.setPointerCapture(v.pointerId);
  };
  a.onpointermove = (v) => {
    if (drag) {
      yaw = drag[1] + (v.clientX - drag[0]) * 0.017;
      if (Math.abs(v.clientX - drag[0]) > 4) {
        spin = false;
      }
    }
  };
  a.onpointercancel = () => (drag = null);
  a.onpointerup = (v) => {
    let r = a.getBoundingClientRect(),
      x = v.clientX - r.left,
      y = v.clientY - r.top,
      tap = drag && Math.hypot(v.clientX - drag[0], v.clientY - drag[2]) < 6;
    drag = null;
    if (tap) {
      let h = hit.findLast(([u, b]) => Math.hypot(x - u, y - b) < 14);
      if (h && h[2] >= 0) {
        filterMuscle(h[2]);
      }
    }
  };
  function fit(c, g) {
    let w = c.clientWidth,
      h = c.clientHeight,
      d = Math.min(devicePixelRatio, 1.6);
    if (c.width != Math.round(w * d) || c.height != Math.round(h * d)) {
      c.width = Math.round(w * d);
      c.height = Math.round(h * d);
      g.setTransform(d, 0, 0, d, 0, 0);
    }
    return [w, h];
  }
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now - last < 33) return;
    if (!drag && spin) yaw += Math.min(60, now - last) * 0.00028;
    last = now;
    drawnYaw = yaw;
    [W, H] = fit(a, ctx);
    S =
      Math.min(
        (H - (trainingView ? 32 : 148)) / 203,
        W / (tab === 'Overview' ? (W < 500 ? 230 : 207) : 122),
      ) * zoom;
    let X = W / 2,
      Y = H / 2 + 3,
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      g = ctx;
    g.clearRect(0, 0, W, H);
    g.save();
    g.translate(X, Y);
    let radius = Math.min(W * 0.435, H * 0.36);
    for (let i = 0; i < 120; i++) {
      g.rotate(Math.PI / 60);
      g.fillStyle = i % 10 ? '#14456c' : '#5cd9ff';
      g.fillRect(0, radius, 1, i % 10 ? 4 : 10);
    }
    for (let r of [radius * 0.8, radius - 0.5, radius + 15]) {
      g.strokeStyle = '#0e385d';
      g.beginPath();
      g.arc(0, 0, r, 0, 7);
      g.stroke();
    }
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.ellipse(0, 102 * S, 64 + i * 23, 7 + i * 4, 0, 0, 7);
      g.strokeStyle = ['#64dcffbb', '#37c9ff77', '#31c6ff55'][i];
      g.stroke();
    }
    g.save();
    g.rotate(yaw * 0.45);
    for (let i = 0; i < 8; i++) {
      g.rotate(Math.PI / 4);
      g.beginPath();
      g.arc(0, 0, radius + 20, 0, i % 2 ? 0.36 : 0.14);
      g.strokeStyle = i % 2 ? '#0a78bb' : '#79e3ff';
      g.lineWidth = i % 2 ? 1 : 2;
      g.stroke();
    }
    g.restore();
    g.save();
    g.translate(0, 102 * S);
    g.scale(1, 0.17);
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.arc(0, 0, 132 + i * 8, yaw * 2 + i * 2, yaw * 2 + i * 2 + 2.6);
      g.strokeStyle = '#5cd9ffaa';
      g.lineWidth = 3;
      g.stroke();
    }
    g.restore();
    g.restore();
    let rot = ([x, y, z]) => [
      X + (x * c + z * s) * S,
      Y + (y - 101) * S,
      z * c - x * s,
    ];
    let list = [];
    for (let [i, b, d, h, j] of mesh) {
      let u = rot(b),
        v = rot(d),
        q = rot(h),
        r = rot(j),
        dx = v[0] - u[0],
        dz = v[2] - u[2],
        dy = q[1] - v[1];
      if (dx <= 0) continue;
      let normal = dx / Math.hypot(dx, dz * S),
        z = (u[2] + v[2] + q[2] + r[2]) / 4;
      list.push([z, i, u, v, q, r, normal]);
    }
    list.sort((a, b) => a[0] - b[0]);
    hit = [];
    g.lineWidth = 0.58;
    for (let [z, i, u, v, q, r, n] of list) {
      let rgb = colors[i] || '110,215,255',
        l = 0.17 + 0.5 * (1 - n) ** 2 + 0.11 * Math.max(0, z / 16);
      g.beginPath();
      g.moveTo(u[0], u[1]);
      g.lineTo(v[0], v[1]);
      g.lineTo(q[0], q[1]);
      g.lineTo(r[0], r[1]);
      g.closePath();
      g.fillStyle = '#031427';
      g.fill();
      g.fillStyle = 'rgba(' + rgb + ',' + l + ')';
      g.fill();
      g.strokeStyle = 'rgba(' + rgb + ',' + (0.55 + 0.4 * (1 - n)) + ')';
      g.stroke();
      if (n < 0.24 || (z > 0 && Math.round(q[1] * 2) % 7 === 0)) {
        g.fillStyle = 'rgba(167,242,255,.8)';
        g.fillRect(u[0], u[1], 1.1, 1.1);
      }
      hit.push([u[0], u[1], i]);
    }
    if (!spin && (reduced || !e) && !drag) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(idle);
    }
  }
  function idle(t) {
    if (
      spin ||
      drag ||
      drawnYaw != yaw ||
      a.clientWidth != W ||
      a.clientHeight != H ||
      S !=
        Math.min(
          (H - (trainingView ? 32 : 148)) / 203,
          W / (tab === 'Overview' ? (W < 500 ? 230 : 207) : 122),
        ) *
          zoom
    )
      draw(t);
    else frame = requestAnimationFrame(idle);
  }
  frame = requestAnimationFrame(draw);
  return () => {
    yawState.current = yaw;
    cancelAnimationFrame(frame);
    a.onpointerdown =
      a.onpointermove =
      a.onpointerup =
      a.onpointercancel =
        null;
  };
}
