export function neural(el, orbit, source, position) {
  let angle = position.current,
    neuralFrame,
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    inks = ['#48dfff', '#b39aff', '#54efbd'];
  const g = el.getContext('2d'),
    pts = [],
    edges = [],
    sin = Math.sin,
    cos = Math.cos;
  let seed = 43,
    rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function lobe(x, y, z, rx, ry, rz, n, m, k) {
    let base = pts.length;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j < m; j++) {
        let a = ((j + 0.32 * rnd()) * 6.283) / m,
          b = ((i + 0.16 * rnd()) / n - 0.5) * 3.14159,
          u = cos(a) * cos(b),
          v = sin(b),
          w = sin(a) * cos(b);
        let fold =
          sin(11 * u + 6 * sin(5 * v + 2 * w)) +
          cos(14 * w + 4 * sin(7 * v + u * 2)) +
          sin(13 * v + 3 * cos(a * 5));
        let r = 1 + 0.025 * fold - 0.088 * Math.exp(-fold * fold * 9);
        let id = pts.length;
        pts.push([
          x + rx * u * r,
          y + ry * v * r + (k === 0 ? 9 * u * u + 5 * u : 0),
          z + rz * w * r,
          fold,
          rnd(),
        ]);
        if (i) edges.push([id, id - m]);
        edges.push([id, base + i * m + ((j + 1) % m)]);
        if (i && rnd() > 0.64)
          edges.push([id, base + (i - 1) * m + ((j + 1) % m)]);
      }
  }
  for (let s of [-1, 1]) {
    lobe(0, -22, s * 36, 121, 82, 35, 37, 69, 0);
    lobe(59, 52, s * 23, 49, 32, 25, 15, 35, 1);
  }
  lobe(20, 70, 0, 16, 45, 19, 14, 24, 1);
  let dragX = null,
    last = 0;
  el.onpointerdown = (e) => {
    dragX = e.clientX;
    el.setPointerCapture(e.pointerId);
  };
  el.onpointermove = (e) => {
    if (dragX !== null) {
      angle += (e.clientX - dragX) * 0.012;
      dragX = e.clientX;
    }
  };
  el.onpointerup = el.onpointercancel = () => (dragX = null);
  function draw(ms) {
    neuralFrame = requestAnimationFrame(draw);
    if (ms - last < 42) return;
    if (orbit && dragX === null) angle += Math.min(70, ms - last) * 0.00018;
    last = ms;
    let t = reduced || !orbit ? 0 : ms * 0.001,
      w = el.clientWidth,
      h = el.clientHeight,
      r = Math.min(w, h) / 2,
      d = Math.min(1.75, devicePixelRatio);
    if (!r) return;
    if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) {
      el.width = Math.round(w * d);
      el.height = Math.round(h * d);
    }
    g.setTransform(d, 0, 0, d, (w * d) / 2, (h * d) / 2);
    g.clearRect(-w / 2, -h / 2, w, h);
    let col = inks[source];
    g.save();
    for (let i = 0; i < 4; i++) {
      g.rotate(0.2 + angle * (i % 2 ? 1 : -0.5));
      g.lineWidth = i === 2 ? 3 : 1;
      g.strokeStyle = i === 2 ? col + '66' : '#2d6385';
      g.setLineDash([[1, 6], [100, 12, 6, 12], [35, 115], []][i]);
      g.beginPath();
      g.arc(0, 0, r * (0.87 + i * 0.034), 0, 6.29);
      g.stroke();
    }
    g.restore();
    let A = cos(angle),
      B = sin(angle),
      q = pts.map(([x, y, z, f, b]) => {
        let depth = z * A - x * B,
          k = (r / 155) * (1 + depth / 740);
        return [
          (x * A + z * B) * k,
          (y - depth * 0.13 + sin(t) * 2) * k,
          depth,
          b,
        ];
      });
    g.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 3; j++) {
      g.beginPath();
      for (let [a, b] of edges) {
        let [x, y, z] = q[a];
        if ((z < 0 ? 0 : z < 48 ? 1 : 2) !== j) continue;
        g.moveTo(x, y);
        g.lineTo(q[b][0], q[b][1]);
      }
      g.strokeStyle = [col + '17', col + '49', col + '8f'][j];
      g.lineWidth = 0.54;
      g.stroke();
    }
    for (let i = 0; i < q.length; i++) {
      let [x, y, z, b] = q[i],
        l = b > 0.98 ? 2.4 : b * 1.4;
      g.fillStyle = z < 0 ? '#1d558659' : b > 0.88 ? '#dfffff' : col + 'ae';
      g.fillRect(x, y, l, l);
    }
    for (let i = 0; i < 39; i++) {
      let a = q[(i * 71 + source * 227) % 4800],
        b = q[(i * 89 + 941) % 4800],
        u = (t * 0.47 + i * 0.37) % 1;
      g.strokeStyle = col + '26';
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
      g.shadowBlur = 9;
      g.shadowColor = col;
      g.fillStyle = '#bfffff';
      g.beginPath();
      g.arc(a[0] * (1 - u) + b[0] * u, a[1] * (1 - u) + b[1] * u, 1.7, 0, 6.3);
      g.fill();
      g.shadowBlur = 0;
    }
    g.globalCompositeOperation = 'source-over';
  }
  neuralFrame = requestAnimationFrame(draw);
  return () => {
    position.current = angle;
    cancelAnimationFrame(neuralFrame);
    el.onpointerdown =
      el.onpointermove =
      el.onpointerup =
      el.onpointercancel =
        null;
  };
}
