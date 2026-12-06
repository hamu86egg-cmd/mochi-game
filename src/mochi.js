'use strict';
// ===== 近景の餅：重さと粘りのある「ひも」として解く =====
// 箸は右上から入り、餅の右端をつまむ。残りは椀の中に沈んだまま。
// ・引いている間はぴんと張り、離すと粘りで緩んで弓なりにたわむ（応力緩和）
// ・持ち上がった部分は体積一定で細くなり、途中に一番細い「くびれ」ができる
// ・切れると、上は箸の塊へ縮み、下は自重で椀へ落ちて波紋が立つ
const NEAR_MAX = 2.5;             // これより長いと遠景用の描き方に切り替える（m）
const ATTACH = [0.013, 0.004];    // 餅の右端（つまむ位置）
const CH = { n: 30, x: null, y: null, px: null, py: null, init: false, slack: 0.03, brk: -1, rLow: 0, rUp: 0, splashed: false, side: -1 };

function tipWorldX() { return ATTACH[0] + 0.007 * (1 - smooth(0.04, 0.5, G.L)) + G.tipDX / cam.s; }
function nearActive() { return G.L < NEAR_MAX || (G.snap && CH.brk >= 0); }

function initChain() {
  const n = CH.n;
  CH.x = new Float64Array(n + 1); CH.y = new Float64Array(n + 1); CH.px = new Float64Array(n + 1); CH.py = new Float64Array(n + 1);
  const tx = tipWorldX(), ty = Math.max(G.L, 0.004);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    CH.x[i] = CH.px[i] = lerp(ATTACH[0], tx, u); CH.y[i] = CH.py[i] = lerp(ATTACH[1], ty, u);
  }
  CH.init = true; CH.brk = -1; CH.splashed = false; CH.side = Math.random() < 0.5 ? -1 : 1;
}

function updateChain(dt) {
  if (!nearActive()) { CH.init = false; return; }
  if (G.state === 'title' || G.state === 'intro') { CH.init = false; return; }
  if (!CH.init) initChain();
  const n = CH.n, tx = tipWorldX(), ty = Math.max(G.L, 0.004);
  const chord = Math.hypot(tx - ATTACH[0], ty - ATTACH[1]);
  // 引いている間は張り、離すと緩む（餅の応力緩和）
  const pulling = G.dragging && G.state === 'play' && G.vUp > 0.05;
  const target = pulling ? -0.004 : G.state === 'ready' || G.state === 'grab' ? 0.03 : 0.075;
  CH.slack += (target - CH.slack) * (1 - Math.exp(-dt / (pulling ? 0.06 : 0.35)));
  let r = chord * (1 + CH.slack) / n;
  const broken = CH.brk >= 0;
  if (broken) {
    // 餅はゴムのようには戻らない：少し縮んで、あとは重さで垂れる
    CH.rLow = Math.max(CH.r0 * 0.55, CH.rLow * Math.exp(-dt / 0.6));
    CH.rUp = Math.max(CH.r0 * 0.4, CH.rUp * Math.exp(-dt / 0.35));
  }
  const sub = 3, h = Math.min(dt, 0.033) / sub;
  const damp = 0.955, g = 9.8 * h * h;
  for (let s = 0; s < sub; s++) {
    for (let i = 1; i < n; i++) {
      const vx = (CH.x[i] - CH.px[i]) * damp, vy = (CH.y[i] - CH.py[i]) * damp;
      CH.px[i] = CH.x[i]; CH.py[i] = CH.y[i];
      CH.x[i] += vx; CH.y[i] += vy - g;
      // 緩んだときに片側へ弓なりになるきっかけ
      if (!pulling && !broken) CH.x[i] += CH.side * 0.02 * Math.sin(Math.PI * i / n) * h * h * (CH.slack > 0.02 ? 1 : 0);
    }
    for (let it = 0; it < 14; it++) {
      CH.x[0] = ATTACH[0]; CH.y[0] = ATTACH[1];
      CH.x[n] = tx; CH.y[n] = ty;
      for (let i = 0; i < n; i++) {
        if (broken && i === CH.brk) continue;
        const rr = broken ? (i < CH.brk ? CH.rLow : CH.rUp) : r;
        const dx = CH.x[i + 1] - CH.x[i], dy = CH.y[i + 1] - CH.y[i], d = Math.hypot(dx, dy) || 1e-9;
        const over = d - rr;
        if (over <= 0) continue;          // 伸びには抵抗、縮みには抵抗しない（ひも）
        const k = over / d * 0.5;
        const wa = i === 0 ? 0 : 1, wb = i + 1 === n ? 0 : 1, sw = wa + wb || 1;
        CH.x[i] += dx * k * 2 * wa / sw; CH.y[i] += dy * k * 2 * wa / sw;
        CH.x[i + 1] -= dx * k * 2 * wb / sw; CH.y[i + 1] -= dy * k * 2 * wb / sw;
      }
      // 曲げにくさ（餅はひもより少し腰がある）
      for (let i = 1; i < n - 1; i++) {
        if (broken && (i === CH.brk || i + 1 === CH.brk || i - 1 === CH.brk)) continue;
        const dx = CH.x[i + 1] - CH.x[i - 1], dy = CH.y[i + 1] - CH.y[i - 1], d = Math.hypot(dx, dy) || 1e-9;
        const rr = (broken ? (i < CH.brk ? CH.rLow : CH.rUp) : r) * 1.55;
        if (d < rr) {
          const mx = (CH.x[i + 1] + CH.x[i - 1]) / 2, my = (CH.y[i + 1] + CH.y[i - 1]) / 2;
          const push = (rr - d) / d * 0.12;
          if (i - 1 > 0) { CH.x[i - 1] -= dx * push; CH.y[i - 1] -= dy * push; }
          if (i + 1 < n) { CH.x[i + 1] += dx * push; CH.y[i + 1] += dy * push; }
          CH.x[i] += (CH.x[i] - mx) * 0.02; CH.y[i] += (CH.y[i] - my) * 0.02;
        }
      }
      // だしの面より下には沈まない（椀の中の餅の上に重なる）
      for (let i = 1; i < n; i++) {
        if (CH.y[i] < 0.002) { CH.y[i] = 0.002; CH.px[i] = lerp(CH.px[i], CH.x[i], 0.5); }
        if (CH.y[i] < 0.01) CH.x[i] = clamp(CH.x[i], -0.055, 0.055); // 椀の内側に収まる
      }
    }
  }
  // 落ちた下側がだしに触れたら波紋
  if (broken && !CH.splashed && CH.y[CH.brk] < 0.006) {
    CH.splashed = true;
    for (let k = 0; k < 3; k++) ripples.push({ x: CH.x[CH.brk] + (k - 1) * 0.004, t: -k * 0.12 });
    Snd.drip(); setTimeout(() => Snd.drip(), 90);
    for (let k = 0; k < 4; k++) drips.push({ x: CH.x[CH.brk] + (Math.random() - 0.5) * 0.01, y: 0.012, vy: 0.4 + Math.random() * 0.3, r: 0.0012 });
  }
}
function breakChain() {
  if (!CH.init) return;
  CH.brk = clamp(Math.round(G.neck * CH.n), 3, CH.n - 3);
  const tx = tipWorldX(), ty = Math.max(G.L, 0.004);
  const chord = Math.hypot(tx - ATTACH[0], ty - ATTACH[1]);
  CH.rLow = CH.rUp = CH.r0 = chord / CH.n;
  // 切れた瞬間、上側は少し跳ね上がる
  for (let i = CH.brk + 1; i < CH.n; i++) CH.py[i] = CH.y[i] - 0.004 * (1 - (i - CH.brk) / (CH.n - CH.brk));
}

// 太さ（実寸 m）：持ち上がった部分は体積一定で細くなる。根元は本体からの裾、先は箸の塊
function strandWidth() { return Math.min(0.02, diameter(G.L) * 0.62); }
function widthAt(u, Lr) {
  const ws = strandWidth();
  const a = u * Lr, top = (1 - u) * Lr;
  const tension = G.dragging ? 1 : 0.4;
  let w = ws * (1 + 0.12 * Math.sin(u * 9 + 1.3) + 0.06 * Math.sin(u * 23));      // 平たい帯のねじれ
  w += ws * 0.6 * Math.exp(-a / 0.012);                                            // 根元はやや太い
  w += ws * 0.5 * Math.exp(-top / 0.006);                                          // 箸の塊へつながる太り
  const danger = smooth(TUNE.WARN, 1, G.stress);
  const neck = Math.exp(-Math.pow((u - G.neck) / 0.09, 2));
  w *= 1 - neck * (0.12 + 0.55 * danger) * smooth(0.04, 0.25, G.L);
  return w;
}

const MOCHI_COL = { kanto: [248, 243, 231], kansai: [251, 248, 241] };
const BROTH_COL = { kanto: [214, 150, 70], kansai: [228, 205, 160] };

// 帯を、横方向の帯（f=-1..1）に分けて塗る：円柱の陰影・濡れたつや・縁の光
function bandPoly(P, N, W, f0, f1) {
  ctx.beginPath();
  for (let i = 0; i < P.length; i++) { const w = W[i] / 2; const x = P[i][0] + N[i][0] * w * f0, y = P[i][1] + N[i][1] * w * f0; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  for (let i = P.length - 1; i >= 0; i--) { const w = W[i] / 2; ctx.lineTo(P[i][0] + N[i][0] * w * f1, P[i][1] + N[i][1] * w * f1); }
  ctx.closePath();
}
function drawStrandPiece(P, W, opts) {
  const n = P.length; if (n < 2) return;
  const N = [];
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], c = P[Math.min(n - 1, i + 1)];
    let tx = c[0] - a[0], ty = c[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    N.push([ty, -tx]); // 右手側（光の来る側）が +f
  }
  // 法線が画面右を向くようにそろえる
  const flip = N[n >> 1][0] < 0 ? -1 : 1;
  for (const v of N) { v[0] *= flip; v[1] *= flip; }
  const col = MOCHI_COL[G.style] || MOCHI_COL.kanto, bc = BROTH_COL[G.style] || BROTH_COL.kanto;
  const thinPx = W[n >> 1];
  const alpha = thinPx < 3 ? 0.9 : 1;
  // 地の色
  bandPoly(P, N, W, -1, 1);
  ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`; ctx.fill();
  if (thinPx >= 2.5) {
    // 影側
    bandPoly(P, N, W, -1, -0.25); ctx.fillStyle = 'rgba(150,128,96,0.20)'; ctx.fill();
    bandPoly(P, N, W, -1, -0.7); ctx.fillStyle = 'rgba(120,100,70,0.16)'; ctx.fill();
    // だしの膜（下ほど濃い）
    const b = P[0], t = P[Math.min(n - 1, Math.round(n * (opts.coat || 0.45)))];
    const gg = ctx.createLinearGradient(b[0], b[1], t[0], t[1]);
    gg.addColorStop(0, `rgba(${bc[0]},${bc[1]},${bc[2]},${G.style === 'kansai' ? 0.5 : 0.32})`); gg.addColorStop(1, `rgba(${bc[0]},${bc[1]},${bc[2]},0)`);
    bandPoly(P, N, W, -1, 1); ctx.fillStyle = gg; ctx.fill();
    // 濡れたつや（窓の光）
    bandPoly(P, N, W, 0.12, 0.55); ctx.fillStyle = 'rgba(255,255,255,0.38)'; ctx.fill();
    bandPoly(P, N, W, 0.26, 0.4); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
    bandPoly(P, N, W, 0.86, 1); ctx.fillStyle = 'rgba(255,250,238,0.35)'; ctx.fill();
  }
  // 伸ばした餅の縦すじ
  if (thinPx > 9) {
    ctx.lineWidth = Math.max(0.6, thinPx * 0.025); ctx.strokeStyle = 'rgba(140,120,90,0.13)';
    for (const f of [-0.62, -0.3, 0.05, 0.68]) {
      ctx.beginPath();
      for (let i = 1; i < n - 1; i++) { const w = W[i] / 2 * (f + 0.06 * Math.sin(i * 0.9 + f * 7)); const x = P[i][0] + N[i][0] * w, y = P[i][1] + N[i][1] * w; i > 1 ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }
  }
  // だしの小さな粒
  if (thinPx > 6 && opts.beads) {
    for (let k = 0; k < 3; k++) {
      const i = 1 + Math.floor(hash2(k, 3, 8) * (n * 0.35)), f = -0.85;
      const x = P[i][0] + N[i][0] * W[i] / 2 * f, y = P[i][1] + N[i][1] * W[i] / 2 * f, r = Math.max(0.8, thinPx * 0.07);
      ctx.fillStyle = `rgba(${bc[0]},${bc[1]},${bc[2]},0.45)`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(x + r * 0.3, y - r * 0.3, r * 0.35, 0, 7); ctx.fill();
    }
  }
  // くびれが白く伸びきる（切れる前ぶれ）
  const danger = smooth(TUNE.WARN, 1, G.stress);
  if (danger > 0.05 && opts.neck) {
    const i = Math.round(G.neck * (n - 1));
    const p = P[clamp(i, 0, n - 1)];
    const r = Math.max(4, W[clamp(i, 0, n - 1)] * 2.2);
    const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
    g.addColorStop(0, `rgba(255,255,255,${0.55 * danger})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(p[0] - r, p[1] - r, r * 2, r * 2);
  }
}
// 箸の先で、二本の箸にはさまれてふくらむ餅の塊（箸の先は餅に沈んでいる）
function drawLump(x, y, size) {
  const col = MOCHI_COL[G.style] || MOCHI_COL.kanto, bc = BROTH_COL[G.style] || BROTH_COL.kanto;
  const rx = size * 0.56, ry = size * 0.4;
  const cx = x - size * 0.06, cy = y + size * 0.14;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.42);
  // やわらかい枕形：下側が重さで少し垂れる
  ctx.beginPath();
  ctx.moveTo(-rx, -ry * 0.1);
  ctx.bezierCurveTo(-rx * 0.95, -ry * 0.95, rx * 0.8, -ry * 1.05, rx, -ry * 0.15);
  ctx.bezierCurveTo(rx * 1.08, ry * 0.6, rx * 0.25, ry * 1.25, -rx * 0.15, ry * 1.05);
  ctx.bezierCurveTo(-rx * 0.7, ry * 0.9, -rx * 1.04, ry * 0.5, -rx, -ry * 0.1);
  ctx.closePath();
  const g = ctx.createRadialGradient(rx * 0.25, -ry * 0.45, size * 0.04, 0, ry * 0.1, size * 0.68);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, `rgb(${col[0]},${col[1]},${col[2]})`); g.addColorStop(1, 'rgb(200,186,160)');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  // 下側にだしの膜
  const gb = ctx.createLinearGradient(0, -ry, 0, ry * 1.1);
  gb.addColorStop(0.5, `rgba(${bc[0]},${bc[1]},${bc[2]},0)`); gb.addColorStop(1, `rgba(${bc[0]},${bc[1]},${bc[2]},${G.style === 'kansai' ? 0.45 : 0.3})`);
  ctx.fillStyle = gb; ctx.fillRect(-rx * 1.2, -ry * 1.2, rx * 2.4, ry * 2.6);
  if (G.style !== 'kansai') { // 焼いた角餅の皮（ところどころ焼き色）
    for (let k = 0; k < 5; k++) blob((hash2(k, 1, 12) - 0.5) * rx * 1.5, (hash2(k, 2, 12) - 0.6) * ry * 1.2, rx * 0.16, ry * 0.08, hash2(k, 3, 12) * 3, `rgba(168,104,44,${0.18 + hash2(k, 4, 12) * 0.22})`);
  }
  // 箸が食い込むくぼみ
  const cg = ctx.createRadialGradient(rx * 0.35, -ry * 0.75, 0, rx * 0.35, -ry * 0.75, size * 0.22);
  cg.addColorStop(0, 'rgba(140,118,86,0.28)'); cg.addColorStop(1, 'rgba(140,118,86,0)');
  ctx.fillStyle = cg; ctx.fillRect(-rx, -ry * 1.5, rx * 2.4, ry * 2);
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(cx + rx * 0.3, cy - ry * 0.45, rx * 0.2, ry * 0.12, -0.42, 0, 7); ctx.fill();
}
// 椀の中の餅が、つままれた端から引き上げられてできる「すそ」
function drawTent(P, Wd, topIdx) {
  const col = MOCHI_COL[G.style] || MOCHI_COL.kanto, bc = BROTH_COL[G.style] || BROTH_COL.kanto;
  const bx = sx(ATTACH[0] - 0.004), by = sy(0.001);
  const bw = 0.017 * cam.s, bh = ellY(0.017) * cam.s;
  const top = P[topIdx], tw = Wd[topIdx] / 2;
  const h = by - top[1];
  ctx.beginPath();
  ctx.moveTo(bx - bw, by);
  ctx.bezierCurveTo(bx - bw * 0.35, by - h * 0.05, top[0] - tw * 1.1, top[1] + h * 0.45, top[0] - tw, top[1]);
  ctx.lineTo(top[0] + tw, top[1]);
  ctx.bezierCurveTo(top[0] + tw * 1.1, top[1] + h * 0.45, bx + bw * 0.35, by - h * 0.05, bx + bw, by);
  ctx.ellipse(bx, by, bw, bh, 0, 0, Math.PI, false);
  ctx.closePath();
  const g = ctx.createLinearGradient(bx - bw, 0, bx + bw, 0);
  g.addColorStop(0, 'rgb(212,198,172)'); g.addColorStop(0.45, `rgb(${col[0]},${col[1]},${col[2]})`); g.addColorStop(0.7, '#ffffff'); g.addColorStop(1, `rgb(${col[0] - 10},${col[1] - 10},${col[2] - 12})`);
  ctx.fillStyle = g; ctx.fill();
  const gv = ctx.createLinearGradient(0, by, 0, top[1]);
  gv.addColorStop(0, `rgba(${bc[0]},${bc[1]},${bc[2]},${G.style === 'kansai' ? 0.55 : 0.4})`); gv.addColorStop(1, `rgba(${bc[0]},${bc[1]},${bc[2]},0)`);
  ctx.fillStyle = gv; ctx.fill();
  // つや
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1, tw * 0.25);
  ctx.beginPath(); ctx.moveTo(top[0] + tw * 0.45, top[1]); ctx.quadraticCurveTo(top[0] + tw * 0.6, top[1] + h * 0.6, bx + bw * 0.45, by - bh * 0.4); ctx.stroke();
  // だしの面との境目（盛り上がった水の縁）
  ctx.strokeStyle = 'rgba(255,240,215,0.35)'; ctx.lineWidth = Math.max(1, 0.0012 * cam.s);
  ctx.beginPath(); ctx.ellipse(bx, by, bw * 1.04, bh * 1.1, 0, 0.1, Math.PI - 0.1); ctx.stroke();
}
// 近景の描画本体
function drawNearMochi() {
  if (!CH.init) return false;
  const n = CH.n, s = cam.s;
  const tx = tipWorldX(), ty = Math.max(G.L, 0.004);
  const chordW = Math.hypot(tx - ATTACH[0], ty - ATTACH[1]);
  const Lr = chordW * (1 + Math.max(0, CH.slack));
  const P = [], Wd = [];
  for (let i = 0; i <= n; i++) {
    P.push([sx(CH.x[i]), sy(CH.y[i])]);
    Wd.push(Math.max(1.3, widthAt(i / n, Lr) * s));
  }
  const tip = [sx(tx), sy(ty)];
  const lumpSize = Math.max(strandWidth() * 1.6, 0.024 - 0.008 * smooth(0.03, 0.5, G.L)) * s;
  const showSticks = 0.24 * s >= 6;
  if (showSticks) drawChopsticks(tip[0], tip[1], 0, 0);
  if (CH.brk >= 0) {
    const k = CH.brk;
    // 下側（落ちて縮む）。切れ口は細い糸になる
    const PL = P.slice(0, k + 1), WL = Wd.slice(0, k + 1).map((w, i, a) => w * (1 - 0.75 * smooth(0.5, 1, i / (a.length - 1))));
    drawStrandPiece(PL, WL, { coat: 0.6, beads: true });
    const PU = P.slice(k + 1), WU = Wd.slice(k + 1).map((w, i, a) => w * (0.3 + 0.7 * smooth(0, 0.6, i / Math.max(1, a.length - 1))));
    drawStrandPiece(PU, WU, { coat: 0 });
  } else {
    // すその高さ（実寸）に当たる点から上を帯で描く
    const tentH = Math.min(0.016, 0.45 * G.L);
    let ti = 1; while (ti < n - 2 && CH.y[ti] < tentH) ti++;
    if (0.017 * cam.s > 4) {
      drawStrandPiece(P.slice(ti - 1), Wd.slice(ti - 1), { coat: 0.35, beads: true, neck: true });
      drawTent(P, Wd, ti);
    } else drawStrandPiece(P, Wd, { coat: 0.45, beads: true, neck: true });
  }
  if (lumpSize > 3) drawLump(tip[0], tip[1], lumpSize);
  if (showSticks) drawChopsticks(tip[0], tip[1], 0, 1);
  else { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(tip[0], tip[1], 2.2, 0, 7); ctx.fill(); }
  return true;
}
