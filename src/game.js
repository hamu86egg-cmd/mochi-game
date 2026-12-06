'use strict';
// ===== ゲーム本体 =====
let now = 0;
const G = {
  state: 'title', style: 'kanto', L: 0.0, maxL: 0, t: 0, started: false,
  stress: 0, vUp: 0, vX: 0, accUp: 0, accX: 0, dragging: false, lastP: null,
  tipDX: 0, grabT: 0, endT: 0, endKind: '', neck: 0.55, milestone: -1, temp: 1,
  snap: null, moonT: 0, hintT: 0, dripT: 0, firstPull: true,
};
// 調整値（企画書の初期値を基準に、試遊で詰める前提）
const TUNE = {
  V0: 1.5,          // 最初の「許してもらえる速さ」（画面の高さ/秒）
  THIN: 0.036,      // 細くなるほど限界が下がる度合い（ln(長さ)比例）
  SHRINK: 0.05,     // 指を離している間の縮み（1秒に5%）
  GROW: 1.4,        // 長くなってからの伸び倍率（画面1枚引くと e^1.32 倍）
  TAU: 0.3,         // 粘弾性の応力がたまる時定数（秒）
  SIDE: 1.8,        // 左右に振ったときの負担の倍率
  WARN: 0.8,        // 震え始める負担
  L0: 0.03,         // つまんで持ち上げた最初の長さ（m）
};

const ripples = [], steam = [], drips = [];
// 弦（餅の揺れ）：直線からの横ずれを波として解く
const NS = 40;
const rope = { off: new Float32Array(NS + 1), vel: new Float32Array(NS + 1), lastTip: null };

function thicknessFactor(L) { return 1 / (1 + TUNE.THIN * Math.log(Math.max(L, TUNE.L0) / TUNE.L0)); }
function diameter(L) { return Math.sqrt(4 * MOCHI_VOLUME / (Math.PI * Math.max(L, 0.01))); }
function sMax() { return Math.min(W * 0.66 / (BOWL.rx * 2), H * 0.5 / 0.26); }
const BOWL_Y = () => H * 0.76;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G.state !== 'moon' && G.state !== 'result') { cam.ax = W / 2; cam.ay = BOWL_Y(); }
}

function reset() {
  Object.assign(G, { L: 0, maxL: 0, t: 0, started: false, stress: 0, vUp: 0, vX: 0, accUp: 0, accX: 0, dragging: false, lastP: null, tipDX: 0, grabT: 0, endT: 0, endKind: '', milestone: 0, temp: 1, snap: null, moonT: 0, hintT: 0, firstPull: true, hist: [], cumUp: 0, cumX: 0 });
  G.neck = 0.35 + Math.random() * 0.35;
  rope.off.fill(0); rope.vel.fill(0); rope.lastTip = null; CH.init = false; resetBreakage();
  ripples.length = steam.length = drips.length = 0;
  cam.s = sMax(); cam.camX = 0; cam.camY = 0; cam.ax = W / 2; cam.ay = BOWL_Y();
}

// ===== 入力 =====
function onDown(e) {
  Snd.init();
  const p = [e.clientX, e.clientY];
  if (G.state === 'intro') { G.state = 'grab'; G.grabT = 0; hint(''); return; }
  if (G.state === 'ready' || G.state === 'play') { G.dragging = true; G.lastP = p; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); }
}
function onMove(e) {
  if (!G.dragging || !G.lastP) return;
  const p = [e.clientX, e.clientY];
  const dy = G.lastP[1] - p[1], dx = p[0] - G.lastP[0];
  G.lastP = p;
  if (G.state === 'ready' && dy > 2) { G.state = 'play'; G.started = true; hint(''); }
  if (G.state !== 'play') return;
  if (dy > 0) {
    G.accUp += dy;
    const sm = sMax();
    const linear = dy / sm;                       // 近くでは実寸どおり
    const expo = G.L * (Math.exp(TUNE.GROW * dy / H) - 1); // 遠くでは倍々に
    G.L += breakResist(Math.max(linear, expo));
  }
  G.accX += Math.abs(dx);
  G.tipDX = clamp(G.tipDX + dx * 0.7, -W * 0.32, W * 0.32);
}
function onUp() { G.dragging = false; G.lastP = null; }

// ===== 更新 =====
function update(dt) {
  if (G.state === 'grab') {
    G.grabT += dt;
    if (G.grabT > 0.42 && !G._kachi) { G._kachi = true; Snd.kachi(); }
    G.L = G.grabT > 0.42 ? lerp(0.005, TUNE.L0, smooth(0.5, 1.0, G.grabT)) : 0;
    if (G.grabT > 1.0) { G.state = 'ready'; G.L = TUNE.L0; G._kachi = false; hint('上へ引っぱって、餅を伸ばす'); }
  }
  if (G.state === 'play') {
    G.t += dt;
    // 直近0.12秒の移動量から速さを出す（入力の粒のばらつきに強く）
    G.cumUp = (G.cumUp || 0) + G.accUp; G.cumX = (G.cumX || 0) + G.accX; G.accUp = G.accX = 0;
    const tn = performance.now() / 1000;
    (G.hist = G.hist || []).push([tn, G.cumUp, G.cumX]);
    while (G.hist.length > 2 && tn - G.hist[1][0] > 0.12) G.hist.shift();
    const h0 = G.hist[0], span = Math.max(0.05, tn - h0[0]);
    G.vUp = G.dragging ? (G.cumUp - h0[1]) / H / span : G.vUp * Math.exp(-dt / 0.05);
    G.vX = G.dragging ? (G.cumX - h0[2]) / H / span : G.vX * Math.exp(-dt / 0.05);
    G.temp = 1 - G.t / PLAY_TIME;
    const allow = TUNE.V0 * thicknessFactor(G.L) * (0.82 + 0.18 * G.temp);
    const load = Math.hypot(G.vUp, TUNE.SIDE * G.vX) / allow;
    G.stress += (load - G.stress) * (1 - Math.exp(-dt / TUNE.TAU));
    if (G.dragging) { G.dbgLoad = (G.dbgLoad || 0) + load * dt; G.dbgDrag = (G.dbgDrag || 0) + dt; }
    if (!G.dragging) G.L = Math.max(TUNE.L0, G.L * Math.exp(-TUNE.SHRINK * dt));
    G.maxL = Math.max(G.maxL, G.L);
    G.tipDX *= Math.exp(-1.6 * dt);
    Snd.setStretch(G.vUp, smooth(TUNE.WARN - 0.1, 1, G.stress));
    // 目印の通過
    while (G.milestone < MILESTONES.length && G.L >= MILESTONES[G.milestone].L) {
      const m = MILESTONES[G.milestone];
      if (m.L >= MOON_SURFACE) break;
      if (G.milestone > 0) { banner(m.name, m.sub); Snd.scene(G.milestone); }
      G.milestone++;
    }
    if (G.L >= MOON_SURFACE) return startMoon();
    if (G.stress > 1) return startSnap();
    if (G.t >= PLAY_TIME) return startTimeup();
    if (G.firstPull && G.t > 1.2) { G.firstPull = false; hint('細くなったら、ゆっくり。端まで来たら指を離して、下からたぐる'); G.hintT = 4.5; }
  } else Snd.setStretch(0, 0);
  if (G.hintT > 0) { G.hintT -= dt; if (G.hintT <= 0) hint(''); }
  // カメラ
  if (G.state !== 'moon' && G.state !== 'result') {
    const sm = sMax(), hT = H * 0.5;
    let sT = Math.min(sm, hT / Math.max(G.L, 1e-3));
    const top = H * 0.1, need = (BOWL_Y() - top) / Math.max(G.L, 1e-3);
    let ls = Math.log(cam.s); ls += (Math.log(sT) - ls) * (1 - Math.exp(-dt * 7));
    cam.s = Math.min(Math.exp(ls), need, sm);
    cam.ax = W / 2; cam.ay = BOWL_Y(); cam.camY = 0; cam.camX = 0;
  }
  if (G.state === 'moon') updateMoon(dt);
  if (G.state === 'snap' || G.state === 'timeup') { G.endT += dt; if (G.endT > (G.state === 'snap' ? 1.7 : 1.6)) showResult(); }
  if (G.snap) updateSnap(dt);
  updateParticles(dt);
  updateRope(dt);
  updateChain(dt);
  updateBreakage(dt);
}

function updateRope(dt) {
  const tip = ropeTip();
  if (rope.lastTip) {
    const ddx = tip[0] - rope.lastTip[0];
    for (let i = 1; i < NS; i++) rope.off[i] -= ddx * (i / NS) * 0.9;
  }
  rope.lastTip = tip;
  const sub = 6, h = Math.min(dt, 0.033) / sub, kk = 26000, damp = 7;
  const danger = smooth(TUNE.WARN, 1, G.stress);
  const ni = Math.round(G.neck * NS);
  for (let s = 0; s < sub; s++) {
    for (let i = 1; i < NS; i++) {
      let a = kk * (rope.off[i - 1] - 2 * rope.off[i] + rope.off[i + 1]) - damp * rope.vel[i];
      if (danger > 0 && Math.abs(i - ni) < 6) a += (Math.random() - 0.5) * 90000 * danger;
      rope.vel[i] += a * h;
    }
    for (let i = 1; i < NS; i++) rope.off[i] += rope.vel[i] * h;
  }
  for (let i = 1; i < NS; i++) rope.off[i] = clamp(rope.off[i], -W * 0.3, W * 0.3);
}
function ropeBase() { return [sx(ATTACH[0]), sy(ATTACH[1])]; }
function ropeTip() { return [sx(tipWorldX()), sy(Math.max(G.L, 0.004))]; }

function particleRate() { return clamp(cam.s / sMax(), 0, 1); }
function updateParticles(dt) {
  // 湯気
  const nearK = smooth(0.02, 0.3, particleRate());
  if (G.state !== 'result' && Math.random() < dt * 9 * nearK) steam.push({ x: (Math.random() - 0.5) * 0.1, y: 0.005, vx: (Math.random() - 0.5) * 0.004, vy: 0.012 + Math.random() * 0.01, t: 0, life: 2.5 + Math.random() * 1.5, r: 0.012 + Math.random() * 0.01, ph: Math.random() * 6 });
  for (let i = steam.length - 1; i >= 0; i--) { const p = steam[i]; p.t += dt; p.x += (p.vx + Math.sin(p.t * 2 + p.ph) * 0.004) * dt; p.y += p.vy * dt; p.r += 0.006 * dt; if (p.t > p.life) steam.splice(i, 1); }
  // だしの雫（持ち上げた餅の下の方から）
  if ((G.state === 'play' || G.state === 'ready') && G.L > 0.06 && particleRate() > 0.15) {
    G.dripT -= dt;
    if (G.dripT <= 0 && G.L < 1.5) {
      // だしは箸の塊の下から、しずくになって落ちる
      G.dripT = 0.35 + Math.random() * 0.7;
      drips.push({ x: tipWorldX() + (Math.random() - 0.3) * 0.006, y: G.L - 0.007, vy: 0, r: 0.0016 + Math.random() * 0.0012 });
    }
    G.ripT = (G.ripT || 0) - dt;
    if (G.dragging && G.vUp > 0.25 && G.ripT <= 0) { G.ripT = 0.28; ripples.push({ x: ATTACH[0], t: 0 }); }
  }
  for (let i = drips.length - 1; i >= 0; i--) {
    const d = drips[i]; d.vy -= 9.8 * dt; d.y += d.vy * dt;
    if (d.y <= 0) { ripples.push({ x: d.x, t: 0 }); drips.splice(i, 1); if (Math.random() < 0.6) Snd.drip(); }
  }
  for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > 1) ripples.splice(i, 1); }
}

// ===== 終わり方 =====
function startSnap() {
  G.state = 'snap'; G.endT = 0; G.endKind = 'snap';
  if (G.L < NEAR_MAX) breakChain();
  Snd.putsun();
  const b = ropeBase(), t = ropeTip();
  G.snap = { t: 0, k: G.neck, up: 1, low: 1, side: Math.random() < 0.5 ? -1 : 1 };
  if (navigator.vibrate) navigator.vibrate(30);
}
function updateSnap(dt) {
  const s = G.snap; s.t += dt;
  // 切れた餅は弾性で両端へ縮み、下側は椀へ戻る
  s.up = Math.max(0.1, Math.exp(-s.t / 0.1) * 0.9 + 0.1 + 0.05 * Math.sin(s.t * 38) * Math.exp(-s.t * 7));
  s.low = Math.max(0.03, Math.exp(-s.t / 0.22) + 0.06 * Math.sin(s.t * 25) * Math.exp(-s.t * 5));
}
function startTimeup() { G.state = 'timeup'; G.endT = 0; G.endKind = 'time'; Snd.pon(); banner('時間切れ', '餅が冷めて、もう伸びない'); }
function startMoon() {
  G.L = MOON_SURFACE; G.maxL = MOON_SURFACE; G.state = 'moon'; G.moonT = 0; G.endKind = 'moon';
  Snd.setStretch(0, 0); Snd.bell();
  const Mc = MOON_SURFACE + MOON_R;
  G._m0 = { s: cam.s, ay: sy(Mc) };
  cam.camY = Mc; cam.ay = G._m0.ay;
  banner('月に届いた', '2027年元日の朝、月面まで約38万5千km');
}
function updateMoon(dt) {
  G.moonT += dt;
  const k = smooth(0.2, 3.6, G.moonT);
  const sT = Math.min(W * 0.34, H * 0.21) / MOON_R;
  cam.s = Math.exp(lerp(Math.log(G._m0.s), Math.log(sT), k));
  cam.ay = lerp(G._m0.ay, H * 0.36, k);
  if (G.moonT > 8.5) showResult();
}

// ===== 描画 =====
function draw() {
  ctx.clearRect(0, 0, W, H);
  drawSky();
  drawEarth();
  drawFarScenery();
  drawAirSpace(G.t);
  drawComparisons();
  drawNeighborhood(G.t);
  drawHouse();
  drawMilestoneLines();
  drawMoonWorld();
  drawTable();
  if (cam.s * BOWL.rx > 1.5) {
    drawBowlBack();
    drawBroth(G.style);
    drawMochiBody(G.style);
  }
  drawDebris();
  drawRope();
  drawFront();
  drawSteam();
  drawFlash();
  if (G.state === 'moon' || (G._card && G.endKind === 'moon')) drawMoonFinale();
}
function drawFront() {
  // お椀の手前のふち（漆の光沢）
  if (cam.s * BOWL.rx < 3) return;
  const cx = sx(0), rimY = sy(BOWL.rim), rx = BOWL.rx * cam.s, ry = ellY(BOWL.rx) * cam.s;
  ctx.strokeStyle = '#1a0c0a'; ctx.lineWidth = Math.max(1, 0.003 * cam.s);
  ctx.beginPath(); ctx.ellipse(cx, rimY, rx, ry, 0, 0, Math.PI); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,220,0.45)'; ctx.lineWidth = Math.max(0.6, 0.0012 * cam.s);
  ctx.beginPath(); ctx.ellipse(cx, rimY, rx * 0.995, ry * 0.97, 0, Math.PI * 0.15, Math.PI * 0.45); ctx.stroke();
  // 箸（つまむ前・つまんだ後）
  if (G.state === 'intro' || (G.state === 'grab' && G.grabT < 0.42)) {
    const k = G.state === 'grab' ? smooth(0, 0.42, G.grabT) : 0;
    const hover = 0.09 + Math.sin(now / 400) * 0.006;
    drawChopsticks(sx(lerp(ATTACH[0] + 0.01, ATTACH[0], k)), sy(lerp(hover, ATTACH[1] + 0.002, k)), 0.06 * (1 - k));
  }
}
function drawRope() {
  if (G.state === 'title' || G.state === 'intro' || (G.state === 'grab' && G.grabT < 0.42)) return;
  if (nearActive() && drawNearMochi()) return;
  const b = ropeBase(), t = ropeTip();
  const L = G.L, dPhys = diameter(L);
  const nearK = clamp(cam.s / sMax(), 0, 1);
  const dS = Math.min(0.022, dPhys);
  const strandPx = Math.max(1.6, dS * cam.s);
  const baseW = Math.max(strandPx, 0.04 * cam.s * (1 - smooth(0.03, 0.6, L) * 0.35));
  const uT = Math.min(0.5, 0.03 / Math.max(L, 0.001)), uTop = 1 - Math.min(0.35, 0.012 / Math.max(L, 0.001));
  const danger = smooth(TUNE.WARN, 1, G.stress);
  const pts = [];
  const dx = t[0] - b[0], dy = t[1] - b[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  for (let i = 0; i <= NS; i++) {
    const u = i / NS;
    // 太さ：根元は餅本体から裾を引き、途中にくびれ、先は箸でつまんだ塊
    let w = strandPx + (baseW - strandPx) * Math.exp(-u / (uT * 0.55));
    if (u > uTop) w = lerp(w, strandPx * 1.25 + 0.008 * cam.s * nearK, smooth(uTop, 1, u));
    const neck = Math.exp(-Math.pow((u - G.neck) / 0.08, 2));
    w *= 1 - neck * (0.2 + 0.45 * danger) * smooth(0.05, 0.3, L);
    const sag = Math.sin(Math.PI * u) * Math.min(0.004 * cam.s, 10) * nearK * smooth(0.05, 0.3, L);
    pts.push([b[0] + dx * u + nx * rope.off[i], b[1] + dy * u + ny * rope.off[i] + sag, Math.max(1.2, w)]);
  }
  // 色：太いうちは乳白色、細いほど白く半透明に
  const thin = smooth(0.012, 0.0004, dPhys);
  if (G.snap) { drawSnapped(pts, thin); return; }
  ribbon(pts, thin, danger);
  // 先端の箸
  drawChopsticks(t[0], t[1] - 1, 0.0);
}
function ribbon(pts, thin, danger) {
  const n = pts.length;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
    let tx = c[0] - a[0], ty = c[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const w = pts[i][2] / 2;
    L.push([pts[i][0] - ty * w, pts[i][1] + tx * w]); R.push([pts[i][0] + ty * w, pts[i][1] - tx * w]);
  }
  const far = pts[n - 1][2] < 3;
  if (far) { // 遠くでは光る白い線
    ctx.save(); ctx.shadowColor = 'rgba(255,255,255,0.8)'; ctx.shadowBlur = 6;
  }
  ctx.beginPath(); L.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  const b = pts[0], t = pts[n - 1];
  const g = ctx.createLinearGradient(b[0], b[1], t[0], t[1]);
  const body = `rgba(246,240,226,${1 - thin * 0.25})`, strand = `rgba(255,255,255,${0.9 - thin * 0.35})`;
  g.addColorStop(0, body); g.addColorStop(0.2, strand);
  const nk = clamp(G.neck, 0.1, 0.9);
  g.addColorStop(nk, danger > 0.3 ? `rgba(255,255,255,${0.55 + 0.1 * Math.sin(now / 30)})` : strand);
  g.addColorStop(0.92, strand); g.addColorStop(1, body);
  ctx.fillStyle = g; ctx.fill();
  if (far) ctx.restore();
  // ハイライト（ぬめり）
  if (pts[n >> 1][2] > 4) {
    ctx.strokeStyle = `rgba(255,255,255,${0.55})`; ctx.lineWidth = Math.max(0.8, pts[n >> 1][2] * 0.12);
    ctx.beginPath();
    for (let i = 2; i < n - 2; i++) { const p = L[i], q = pts[i]; const x = lerp(q[0], p[0], 0.5), y = lerp(q[1], p[1], 0.5); i > 2 ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,130,100,0.18)'; ctx.lineWidth = Math.max(0.8, pts[n >> 1][2] * 0.15);
    ctx.beginPath(); for (let i = 2; i < n - 2; i++) { const p = R[i], q = pts[i]; const x = lerp(q[0], p[0], 0.7), y = lerp(q[1], p[1], 0.7); i > 2 ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
  }
}
function drawSnapped(pts, thin) {
  const s = G.snap, n = pts.length, k = Math.max(2, Math.round(s.k * (n - 1)));
  const B = pts[0], T = pts[n - 1];
  const lower = [], upper = [];
  const lenLow = Math.hypot(pts[k][0] - B[0], pts[k][1] - B[1]);
  for (let i = 0; i <= k; i++) {
    const u = i / k, p = pts[i], f = s.low;
    const droop = Math.sin(u * Math.PI / 2) * (1 - f) * f * 0.5 * lenLow * s.side;
    lower.push([B[0] + (p[0] - B[0]) * f + droop, B[1] + (p[1] - B[1]) * f + (1 - f) * f * u * 30, p[2] * (1 + (1 - f) * 0.7) * (1 - 0.6 * u * u)]);
  }
  for (let i = k + 1; i < n; i++) {
    const u = (i - k - 1) / Math.max(1, n - k - 2), p = pts[i], f = s.up;
    upper.push([T[0] + (p[0] - T[0]) * f - (1 - u) * (1 - f) * 6 * s.side, T[1] + (p[1] - T[1]) * f, p[2] * (1 + (1 - f) * 0.5) * (0.4 + 0.6 * u)]);
  }
  if (lower.length > 2) ribbon(lower, thin, 0);
  if (upper.length > 2) ribbon(upper, thin, 0);
  drawChopsticks(T[0], T[1] - 1, 0.0);
}
function drawSteam() {
  if (!steam.length) return;
  for (const p of steam) {
    const a = Math.sin(Math.PI * p.t / p.life) * 0.16;
    const X = sx(p.x), Y = sy(p.y), r = p.r * cam.s;
    if (r < 1) continue;
    const g = ctx.createRadialGradient(X, Y, 0, X, Y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(X - r, Y - r, r * 2, r * 2);
  }
  for (const d of drips) {
    const X = sx(d.x), Y = sy(d.y), r = Math.max(1, d.r * cam.s);
    ctx.fillStyle = G.style === 'kansai' ? 'rgba(240,225,190,0.85)' : 'rgba(225,175,95,0.75)';
    ctx.beginPath(); ctx.ellipse(X, Y, r * 0.8, r * 1.15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(X - r * 0.25, Y - r * 0.3, r * 0.25, 0, 7); ctx.fill();
  }
}

// ===== 月 =====
function drawMoonWorld() {
  const Mc = MOON_SURFACE + MOON_R;
  const X = sx(0), Y = sy(Mc), r = MOON_R * cam.s;
  if (Y + r < -40 || r < 0.15) {
    // 画面の上にある月の方向表示
    return;
  }
  const rr = Math.max(r, 1.2);
  const g = ctx.createRadialGradient(X, Y, rr, X, Y, rr * 3);
  g.addColorStop(0, 'rgba(255,250,230,0.25)'); g.addColorStop(1, 'rgba(255,250,230,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, rr * 3, 0, 7); ctx.fill();
  if (rr < 2) { ctx.fillStyle = '#f2eee2'; ctx.beginPath(); ctx.arc(X, Y, rr, 0, 7); ctx.fill(); return; }
  const img = renderMoon(rr * 2 * Math.min(DPR, 1.5), 0.11);
  ctx.drawImage(img, X - rr, Y - rr, rr * 2, rr * 2);
}
function drawMoonFinale() {
  const t = G.moonT;
  const Mc = MOON_SURFACE + MOON_R, X = sx(0), Y = sy(Mc), r = MOON_R * cam.s;
  // うさぎの見立て（JAXA教材：耳=豊かの海・神酒の海、顔=静かの海）
  const a = smooth(3.6, 4.6, t);
  if (a > 0) {
    ctx.save(); ctx.globalAlpha = a;
    const P = (la, lo) => { const p = moonProj(la, lo); return [X + p[0] * r, Y - p[1] * r]; };
    ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,215,120,0.9)'; ctx.lineWidth = 1.5;
    for (const [la, lo, rad] of [[-7.8, 51, 12], [-15, 35, 6], [8.5, 31, 13], [28, 17, 10.5], [33, -16, 17]]) {
      const c = P(la, lo); ctx.beginPath(); ctx.arc(c[0], c[1], rad * DEG * r, 0, 7); ctx.stroke();
    }
    ctx.setLineDash([]);
    let c = P(-12, 46); label(c[0] + 8, c[1] + 18, '耳（豊かの海・神酒の海）', a, 'center', 11, '255,225,150');
    c = P(8.5, 31); label(c[0] + 10, c[1] - 4, '顔（静かの海）', a, 'left', 11, '255,225,150');
    ctx.restore();
  }
  // 到着地点の拡大：本当にいた、餅つきうさぎ
  const b = smooth(5.0, 5.8, t);
  if (b > 0) {
    const ir = Math.min(W, H) * 0.16, ix = G._card ? X + r * 1.02 : W / 2 + (W > H ? r * 1.9 : 0), iy = G._card ? Y + r * 0.9 : W > H ? Y + r * 0.3 : Y + r + ir + 26;
    ctx.save(); ctx.globalAlpha = b;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(X, Y + r); ctx.lineTo(ix, iy - ir); ctx.stroke();
    ctx.beginPath(); ctx.arc(ix, iy, ir, 0, 7); ctx.save(); ctx.clip();
    ctx.fillStyle = '#1b1b22'; ctx.fillRect(ix - ir, iy - ir, ir * 2, ir * 2);
    ctx.fillStyle = '#8d8a84'; ctx.fillRect(ix - ir, iy + ir * 0.35, ir * 2, ir);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(60,58,55,0.5)'; ctx.beginPath(); ctx.ellipse(ix - ir + hash2(i, 1, 4) * ir * 2, iy + ir * 0.5 + hash2(i, 2, 4) * ir * 0.4, ir * 0.12, ir * 0.03, 0, 0, 7); ctx.fill(); }
    drawRabbit(ix + ir * 0.18, iy + ir * 0.38, ir * 0.62, t);
    // 臼に落ちてくる餅
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ix - ir * 0.28, iy - ir); ctx.quadraticCurveTo(ix - ir * 0.3, iy - ir * 0.2, ix - ir * 0.3, iy + ir * 0.12); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ix, iy, ir, 0, 7); ctx.stroke();
    label(ix, iy - ir - 10, '到着地点を拡大（約50万倍）', b, 'center', 10.5);
    ctx.restore();
  }
}
function drawRabbit(x, y, s, t) {
  // 臼
  const ux = x - s * 0.75;
  ctx.fillStyle = '#7a5230'; ctx.beginPath(); ctx.moveTo(ux - s * 0.28, y - s * 0.3); ctx.lineTo(ux + s * 0.28, y - s * 0.3); ctx.lineTo(ux + s * 0.22, y); ctx.lineTo(ux - s * 0.22, y); ctx.fill();
  ctx.fillStyle = '#5b3a1e'; ctx.beginPath(); ctx.ellipse(ux, y - s * 0.3, s * 0.28, s * 0.07, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#fbf8f0'; ctx.beginPath(); ctx.ellipse(ux, y - s * 0.33, s * 0.18, s * 0.06, 0, 0, 7); ctx.fill();
  // 杵の動き
  const ph = (Math.sin(t * 6) + 1) / 2;
  const ang = lerp(-1.1, 0.15, ph);
  // うさぎ（体）
  ctx.fillStyle = '#f4f1ea';
  ctx.beginPath(); ctx.ellipse(x, y - s * 0.32, s * 0.22, s * 0.3, -0.15, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - s * 0.05, y - s * 0.72, s * 0.16, s * 0.14, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - s * 0.02, y - s * 1.0, s * 0.045, s * 0.2, 0.15, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - s * 0.12, y - s * 0.98, s * 0.045, s * 0.19, -0.25, 0, 7); ctx.fill();
  ctx.fillStyle = '#f2b8b8';
  ctx.beginPath(); ctx.ellipse(x - s * 0.02, y - s * 0.98, s * 0.02, s * 0.13, 0.15, 0, 7); ctx.fill();
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(x - s * 0.13, y - s * 0.74, s * 0.02, 0, 7); ctx.fill();
  ctx.fillStyle = '#e8e3d8'; ctx.beginPath(); ctx.ellipse(x + s * 0.12, y - s * 0.05, s * 0.12, s * 0.05, 0, 0, 7); ctx.fill();
  // 杵
  ctx.save(); ctx.translate(x - s * 0.15, y - s * 0.5); ctx.rotate(ang);
  ctx.fillStyle = '#9a6a3a'; ctx.fillRect(-s * 0.02, -s * 0.05, s * 0.04, s * 0.5);
  ctx.save(); ctx.translate(0, s * 0.5); ctx.rotate(Math.PI / 2 - 0.0);
  ctx.fillStyle = '#b07a44'; ctx.fillRect(-s * 0.08, -s * 0.38, s * 0.16, s * 0.34); ctx.restore();
  ctx.restore();
  if (ph > 0.94 && !G._pound) { G._pound = true; Snd.kachi(0.4); }
  if (ph < 0.5) G._pound = false;
}

// ===== 表示まわり =====
function fmtLen(L) {
  if (L < 1) return (L * 100).toFixed(1) + 'cm';
  if (L < 100) return L.toFixed(2) + 'm';
  if (L < 100e3) return Math.round(L).toLocaleString('ja-JP') + 'm';
  return Math.round(L / 1000).toLocaleString('ja-JP') + 'km';
}
function fmtD(d) {
  if (d >= 0.001) return (d * 1000).toFixed(d > 0.01 ? 0 : 1) + 'mm';
  if (d >= 1e-6) return (d * 1e6).toFixed(d > 1e-5 ? 0 : 1) + 'µm';
  return (d * 1e9).toFixed(0) + 'nm';
}
function thickName(d) { for (const t of THICK) if (d >= t.d) return t.n; return THICK[THICK.length - 1].n; }
function compareText(L) {
  if (L >= MOON_SURFACE) return '月まで届いた';
  for (const c of COMPARE) {
    if (L >= c.L && c.u) { const r = L / c.L; return `${c.n}${r < 10 ? r.toFixed(1) : Math.round(r)}${c.u}分`; }
  }
  return `お椀の高さの${Math.max(1, L / 0.07).toFixed(1)}倍`;
}
function placeName(L) {
  let p = MILESTONES[0].name;
  for (const m of MILESTONES) if (L >= m.L) p = m.name;
  return p;
}
const $ = id => document.getElementById(id);
let bannerTimer = 0;
function banner(a, b) {
  const el = $('banner'); el.innerHTML = `<b>${a}</b><span>${b}</span>`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => el.classList.remove('on'), 2200);
}
function hint(t) { const el = $('hint'); el.textContent = t; el.classList.toggle('on', !!t); }
function hud() {
  const show = G.state === 'ready' || G.state === 'play' || G.state === 'snap' || G.state === 'timeup';
  $('hud').classList.toggle('on', show);
  if (!show) return;
  $('len').textContent = fmtLen(G.L);
  const d = diameter(G.L);
  $('thick').textContent = `太さ ${fmtD(d)}・${thickName(d)}`;
  const left = Math.max(0, PLAY_TIME - G.t);
  $('timer').style.setProperty('--p', (left / PLAY_TIME * 100).toFixed(1));
  $('timerNum').textContent = Math.ceil(left);
  $('moonDist').textContent = G.L > 30e3 ? `▲ 月面まで あと${fmtLen(MOON_SURFACE - G.L)}` : '';
  $('temp').textContent = `餅 ${Math.round(lerp(38, 72, G.state === 'ready' ? 1 : G.temp))}℃`;
}

// ===== 結果画面 =====
function showResult() {
  if (G.state === 'result') return;
  const kind = G.endKind;
  G.state = 'result';
  const L = kind === 'moon' ? MOON_SURFACE : G.L;
  const tt = kind === 'moon' ? TITLES[TITLES.length - 1] : TITLES.find(x => L < x.max);
  const fo = kind === 'moon' ? FORTUNES[FORTUNES.length - 1] : FORTUNES.find(x => L < x.max);
  const cmp = compareText(L), place = kind === 'moon' ? '月面' : placeName(L);
  const card = makeCard(L, tt.t, fo, cmp, place, kind);
  $('cardImg').src = card;
  $('result').classList.add('on');
  // 投稿文（URLは x.com 側でリンクカードになる）
  const text = `お正月の餅が\n${fmtLen(L)}（${cmp}）伸びました。今年の運勢は${fo.f}\n#餅ゲーム`;
  $('post').href = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(SHARE_URL);
  // 画像は先に用意しておく（押した瞬間に保存できるように）
  G._cardBlob = null;
  G._cardCanvas.toBlob(b => { G._cardBlob = b; }, 'image/png');
  const fname = `mochi-${kind === 'moon' ? 'moon' : Math.round(L * 100) + 'cm'}.png`;
  const sv = $('saveImg'), note = $('shareNote');
  sv.disabled = false;
  if (DL) {
    sv.textContent = '① 画像を保存';
    note.textContent = '保存した画像を、② の投稿画面で添付してください';
    sv.onclick = async () => {
      if (!G._cardBlob) return;
      sv.disabled = true;
      try { await DL.save({ filename: fname, data: G._cardBlob }); sv.textContent = '保存しました'; note.textContent = '② を押して、投稿画面で画像を添付してください'; }
      catch (e) {
        const c = e && e.code;
        sv.textContent = c === 'declined' ? '① 画像を保存' : '保存できませんでした';
        if (c !== 'declined') note.textContent = '画像を長押し（PCは右クリック）して保存してください';
      }
      sv.disabled = false;
    };
  } else {
    // 普通のWebページ（GitHub Pages）：スマホは共有メニューで画像ごとXへ、PCはダウンロード
    const canShareFile = () => { try { return !!(navigator.canShare && G._cardBlob && navigator.canShare({ files: [new File([G._cardBlob], fname, { type: 'image/png' })] })); } catch (e) { return false; } };
    const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
    sv.textContent = mobile && navigator.canShare ? '① 画像つきで共有' : '① 画像を保存';
    note.textContent = mobile && navigator.canShare ? '共有メニューからXを選ぶと、画像と文章がそのまま入ります' : '保存した画像を、② の投稿画面で添付してください';
    sv.onclick = async () => {
      if (!G._cardBlob) return;
      if (mobile && canShareFile()) {
        try { await navigator.share({ files: [new File([G._cardBlob], fname, { type: 'image/png' })], text: text + '\n' + SHARE_URL }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      try {
        const a = document.createElement('a'); a.href = URL.createObjectURL(G._cardBlob); a.download = fname;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        sv.textContent = '保存しました'; note.textContent = '② を押して、投稿画面で画像を添付してください';
      } catch (e) { note.textContent = '画像を長押し（PCは右クリック）して保存してください'; }
    };
  }
  const full = text + '\n' + SHARE_URL;
  $('copy').textContent = '投稿文をコピー';
  $('copy').onclick = () => {
    try { navigator.clipboard.writeText(full).then(() => { $('copy').textContent = 'コピーしました'; }, () => { $('copy').textContent = 'コピーできませんでした'; }); } catch (e) { $('copy').textContent = 'コピーできませんでした'; }
  };
}
function renderScene(c, kind, L) {
  const save = { W, H, DPR, ctx, s: cam.s, ax: cam.ax, ay: cam.ay, camX: cam.camX, camY: cam.camY, flash: BK.flash };
  cam.shx = cam.shy = 0; BK.flash = 0;
  DPR = 2; W = c.width / 2; H = c.height / 2; ctx = c.getContext('2d'); ctx.setTransform(2, 0, 0, 2, 0, 0);
  G._card = true;
  if (kind === 'moon') {
    cam.camX = 0; cam.camY = MOON_SURFACE + MOON_R; cam.ax = W * 0.42; cam.ay = H * 0.6; cam.s = W * 0.3 / MOON_R;
  } else {
    cam.camX = 0; cam.camY = 0; cam.ax = W / 2; cam.ay = H * 0.8;
    cam.s = Math.min(sMax(), (H * 0.8 - H * 0.44) / Math.max(L, 0.01));
  }
  try { draw(); } finally {
    G._card = false;
    W = save.W; H = save.H; DPR = save.DPR; ctx = save.ctx;
    Object.assign(cam, { s: save.s, ax: save.ax, ay: save.ay, camX: save.camX, camY: save.camY }); BK.flash = save.flash;
  }
}
function makeCard(L, title, fo, cmp, place, kind) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
  renderScene(c, kind, L);
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0);
  const sh1 = g.createLinearGradient(0, 0, 0, 1350);
  sh1.addColorStop(0, 'rgba(10,8,6,0.62)'); sh1.addColorStop(0.36, 'rgba(10,8,6,0.25)'); sh1.addColorStop(0.5, 'rgba(10,8,6,0)'); sh1.addColorStop(0.88, 'rgba(10,8,6,0)'); sh1.addColorStop(1, 'rgba(10,8,6,0.6)');
  g.fillStyle = sh1; g.fillRect(0, 0, 1080, 1350);
  const mincho = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif';
  const gothic = '"Hiragino Sans","Noto Sans JP",system-ui,sans-serif';
  g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 16;
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `600 32px ${gothic}`; g.globalAlpha = 0.9; g.fillText('お正月の餅をどこまでも伸ばす', 64, 96); g.globalAlpha = 1;
  g.font = `700 ${fmtLen(L).length > 7 ? 118 : 132}px ${mincho}`; g.fillText(fmtLen(L), 58, 236);
  g.font = `700 44px ${gothic}`; g.fillText(cmp, 64, 304);
  g.font = `700 50px ${mincho}`; g.fillText(`「${title}」`, 44, 384);
  g.font = `500 28px ${gothic}`; g.globalAlpha = 0.92;
  g.fillText(kind === 'moon' ? '2027年元日の朝の月（月齢22.6・下弦のころ）' : `${kind === 'snap' ? 'プツンと切れた' : '時間切れ（餅が冷めた）'}　最後の景色：${place}`, 64, 438);
  g.fillText(`${G.style === 'kansai' ? '関西風 丸餅・白味噌' : '関東風 角餅・すまし'}　2027年 元日　#餅ゲーム`, 64, 1300); g.globalAlpha = 1;
  g.shadowBlur = 0;
  // おみくじ
  const ox = 872, oy = 52, ow = 164, oh = 282;
  g.fillStyle = '#fbf7ee'; g.fillRect(ox, oy, ow, oh);
  g.strokeStyle = '#c4161c'; g.lineWidth = 5; g.strokeRect(ox + 9, oy + 9, ow - 18, oh - 18);
  g.fillStyle = '#c4161c'; g.font = `600 25px ${mincho}`; g.textAlign = 'center';
  g.fillText('今年の運勢', ox + ow / 2, oy + 54);
  if (fo.f.length > 1) { g.font = `700 88px ${mincho}`; g.fillText(fo.f[0], ox + ow / 2, oy + 150); g.fillText(fo.f[1], ox + ow / 2, oy + 245); }
  else { g.font = `700 120px ${mincho}`; g.fillText(fo.f, ox + ow / 2, oy + 205); }
  G._cardCanvas = c;
  return c.toDataURL('image/png');
}

// ===== ループ =====
let lastT = 0;
// このゲームの共有リンク（GitHub Pages の公開アドレス）
const SHARE_URL = 'https://hamu86egg-cmd.github.io/mochi-game/';
let DL = null; // 画像保存（使えない環境では null）
function frame(ts) {
  let dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016); lastT = ts; now = ts;
  if (BK.slow > 0) dt *= 0.3; // 突き破った瞬間のスローモーション
  update(dt); draw(); hud();
  requestAnimationFrame(frame);
}

function start(style) {
  G.style = style; reset(); G.state = 'intro';
  $('title').classList.remove('on'); $('result').classList.remove('on');
  hint('お椀の餅をタップして、箸でつまむ');
  Snd.init();
}
function boot() {
  cv = $('c'); ctx = cv.getContext('2d');
  resize(); window.addEventListener('resize', resize);
  cv.addEventListener('pointerdown', onDown); window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
  document.querySelectorAll('[data-style]').forEach(b => b.addEventListener('click', () => start(b.dataset.style)));
  $('again').onclick = () => start(G.style);
  $('change').onclick = () => { $('result').classList.remove('on'); G.state = 'title'; reset(); $('title').classList.add('on'); };
  $('mute').onclick = () => { Snd.setMuted(!Snd.muted); $('mute').textContent = Snd.muted ? '音：オフ' : '音：オン'; };
  reset();
  // 画像保存の機能は、ページの外側（Claudeの画面）が用意できたら使える
  let tries = 0;
  const askDL = () => {
    try { if (window.claude && window.claude.use) { window.claude.use('downloads').then(d => { DL = d; }, () => {}); return; } } catch (e) {}
    if (++tries < 20) setTimeout(askDL, 500);
  };
  askDL();
  setTimeout(() => { buildEarth(); buildMoon(); $('loading').remove(); requestAnimationFrame(frame); }, 30);
  window.__G = G; window.__TUNE = TUNE; window.__CH = CH; // 調整・試遊用
}
window.addEventListener('DOMContentLoaded', boot);
