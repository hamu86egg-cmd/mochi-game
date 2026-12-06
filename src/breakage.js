'use strict';
// ===== 天井・屋根を突き破る演出 =====
// 箸の先が板に当たる → 板がたわむ（一瞬こらえる）→ 割れて破片と粉じんが飛ぶ
// 穴はそのまま残り、破片は床や食卓に落ちて積もる。
function roofUnderAt(x) {
  const Hh = HOUSE, c = (Hh.x0 + Hh.x1) / 2, half = c - (Hh.x0 - 0.7);
  const top = Hh.ridge - Math.abs(x - c) / half * (Hh.ridge - (Hh.eave - 0.15));
  return top - 0.3;
}
const BREAKS = [
  { key: 'ceil1', y0: () => HOUSE.ceil1, y1: () => HOUSE.floor2, mats: ['board', 'board', 'joist', 'floor', 'dust'], hole: 0.32, power: 1 },
  { key: 'ceil2', y0: () => HOUSE.ceil2, y1: () => HOUSE.eave, mats: ['board', 'board', 'joist', 'fluff', 'fluff'], hole: 0.36, power: 1.1 },
  { key: 'roof', y0: () => roofUnderAt(0.02), y1: () => roofUnderAt(0.02) + 0.3, mats: ['tile', 'tile', 'tile', 'sheath', 'joist'], hole: 0.55, power: 1.5 },
];
const BK = { holes: [], debris: [], dust: [], hold: null, shake: 0, flash: 0, slow: 0, done: {} };

function resetBreakage() { BK.holes.length = BK.debris.length = BK.dust.length = 0; BK.hold = null; BK.shake = BK.flash = BK.slow = 0; BK.done = {}; cam.shx = cam.shy = 0; }

// 入力から呼ぶ：板に当たっている間は伸びがほとんど進まない（こらえる）
function breakResist(dL) {
  if (BK.hold) return dL * 0.12;
  for (const b of BREAKS) {
    if (BK.done[b.key]) continue;
    const y0 = b.y0();
    if (G.L < y0 && G.L + dL >= y0) {
      BK.hold = { b, t: 0, x: tipWorldX() };
      Snd.thud && Snd.thud(b.power);
      return y0 - G.L - 0.001;
    }
  }
  return dL;
}

function updateBreakage(dt) {
  if (BK.hold) {
    BK.hold.t += dt;
    G.stress = Math.min(0.9, G.stress + dt * 0.9);      // 一瞬ぐっと負担がかかる
    if (BK.hold.t > 0.13) burst(BK.hold.b, BK.hold.x);
  }
  BK.shake *= Math.exp(-dt / 0.18);
  BK.flash = Math.max(0, BK.flash - dt * 5);
  BK.slow = Math.max(0, BK.slow - dt);
  const a = BK.shake;
  cam.shx = a > 0.3 ? (Math.random() - 0.5) * 2 * a : 0;
  cam.shy = a > 0.3 ? (Math.random() - 0.5) * 2 * a : 0;
  // 破片
  const g = 9.8;
  for (const p of BK.debris) {
    if (p.rest) continue;
    p.vy -= g * dt * (p.mat === 'fluff' || p.mat === 'dust' ? 0.25 : 1);
    if (p.mat === 'fluff') { p.vx *= Math.exp(-dt * 2); p.vy *= Math.exp(-dt * 1.5); }
    const ny = p.y + p.vy * dt;
    p.x += p.vx * dt; p.rot += p.vr * dt;
    const floor = surfaceBelow(p.x, p.y);
    if (ny <= floor && p.vy < 0) {
      p.y = floor;
      if (floor === 0 && !p.splashed) { p.splashed = true; ripples.push({ x: p.x, t: 0 }); Snd.drip(); } // お雑煮に落ちた
      if (Math.abs(p.vy) < 1.2 || p.mat === 'fluff') { p.rest = true; p.vy = 0; p.vr = 0; }
      else { p.vy *= -0.28; p.vx *= 0.5; p.vr *= 0.5; if (p.mat === 'tile' && Math.random() < 0.5) Snd.clatter && Snd.clatter(0.3); }
    } else p.y = ny;
  }
  for (let i = BK.dust.length - 1; i >= 0; i--) {
    const d = BK.dust[i]; d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= Math.exp(-dt * 1.5); d.vy *= Math.exp(-dt * 1.2); d.r += d.vr * dt;
    if (d.t > d.life) BK.dust.splice(i, 1);
  }
  if (BK.debris.length > 220) BK.debris.splice(0, BK.debris.length - 220);
}

// 破片が止まる面（穴の空いた所はすり抜ける）
function surfaceBelow(x, y) {
  const Hh = HOUSE;
  const inHole = (key) => BK.holes.some(h => h.key === key && Math.abs(x - h.x) < h.w * 0.45);
  const cands = [GROUND];
  if (x > Hh.x0 && x < Hh.x1) cands.push(Hh.floor);
  if (x > -0.75 && x < 1.0) cands.push(-0.07);                  // 食卓
  if (Math.abs(x) < 0.066) cands.push(0.0);                      // お椀の中（だし）
  if (x > Hh.x0 && x < Hh.x1 && !inHole('ceil1')) cands.push(Hh.floor2);
  if (x > Hh.x0 && x < Hh.x1 && !inHole('ceil2')) cands.push(Hh.eave);
  if (x > Hh.x0 - 0.7 && x < Hh.x1 + 0.7 && !inHole('roof')) cands.push(roofUnderAt(x) + 0.3);
  let best = GROUND;
  for (const c of cands) if (c <= y + 1e-6 && c > best) best = c;
  return best;
}

function burst(b, x) {
  BK.hold = null; BK.done[b.key] = true;
  const y0 = b.y0(), y1 = b.y1();
  BK.holes.push({ key: b.key, x, w: b.hole, y0, y1, seed: Math.random() * 1000 });
  BK.shake = 9 * b.power; BK.flash = 0.35; BK.slow = 0.16;
  G.stress = Math.min(0.85, G.stress);
  Snd.crash && Snd.crash(b.key === 'roof' ? 'roof' : 'ceil', b.power);
  if (navigator.vibrate) navigator.vibrate([35, 25, 60]);
  // 餅のひもが揺れる
  const A = (Math.random() < 0.5 ? -1 : 1) * 260;
  for (let i = 1; i < NS; i++) rope.vel[i] += A * Math.sin(Math.PI * i / NS);
  if (CH.init) for (let i = 1; i < CH.n; i++) CH.px[i] -= (Math.random() - 0.5) * 0.004 * (i / CH.n);
  const N = b.key === 'roof' ? 46 : 38;
  for (let i = 0; i < N; i++) {
    const mat = b.mats[i % b.mats.length];
    const up = Math.random() < 0.62;              // 多くは押し上げられて上へ、残りは下の部屋へ落ちる
    const sp = (1.2 + Math.random() * 3.2) * b.power;
    const ang = (Math.random() - 0.5) * 2.2;
    const size = mat === 'tile' ? 0.22 + Math.random() * 0.12 : mat === 'joist' ? 0.12 + Math.random() * 0.25 : mat === 'fluff' ? 0.05 + Math.random() * 0.06 : 0.025 + Math.random() * 0.09;
    BK.debris.push({
      mat, x: x + (Math.random() - 0.5) * b.hole * 0.8, y: up ? y1 : y0,
      vx: Math.sin(ang) * sp * (up ? 1 : 0.5), vy: up ? Math.cos(ang) * sp : -Math.random() * 1.2,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 18, w: size, h: size * (mat === 'joist' ? 0.12 : mat === 'tile' ? 0.45 : 0.55 + Math.random() * 0.4),
      seed: Math.random() * 1000, rest: false,
    });
  }
  // 粉じん（石膏ボードの粉・屋根の土ぼこり）
  for (let i = 0; i < 22; i++) {
    const up = i % 3 !== 0;
    BK.dust.push({ x: x + (Math.random() - 0.5) * b.hole, y: up ? y1 : y0, vx: (Math.random() - 0.5) * 1.6 * b.power, vy: (up ? 1 : -0.6) * (0.4 + Math.random() * 1.4), r: 0.08 + Math.random() * 0.12, vr: 0.35 + Math.random() * 0.4, t: 0, life: 1.4 + Math.random() * 1.4, roof: b.key === 'roof' });
  }
}

// 当たった板がたわみ、ひびが走る
function drawBulge() {
  if (!BK.hold) return;
  const b = BK.hold.b, k = smooth(0, 0.13, BK.hold.t), x = BK.hold.x, y0 = b.y0(), y1 = b.y1();
  const w = b.hole * 0.9, lift = 0.05 * k;
  ctx.fillStyle = b.key === 'roof' ? '#4a4f58' : '#c9bfae';
  ctx.beginPath(); ctx.moveTo(sx(x - w), sy(y0)); ctx.quadraticCurveTo(sx(x), sy(y0 + lift * 2), sx(x + w), sy(y0));
  ctx.lineTo(sx(x + w), sy(y1)); ctx.quadraticCurveTo(sx(x), sy(y1 + lift * 2), sx(x - w), sy(y1)); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = `rgba(60,45,30,${0.7 * k})`; ctx.lineWidth = Math.max(1, 0.006 * cam.s);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI + 0.2, r = w * (0.5 + 0.5 * hash2(i, 9, 3)) * k;
    ctx.beginPath(); ctx.moveTo(sx(x), sy(y0 + lift)); ctx.lineTo(sx(x + Math.cos(a) * r * 0.5), sy(y0 + lift * 0.6 - 0.01)); ctx.lineTo(sx(x + Math.cos(a) * r), sy(y0)); ctx.stroke();
  }
}

// ===== 描画 =====
function holeEdge(h, side, k) { // 割れ口のぎざぎざ（左右・上下でずらす）
  return h.w / 2 * (0.75 + 0.45 * hash2(k, side, h.seed | 0));
}
function drawHoles() {
  for (const h of BK.holes) {
    const steps = 7;
    // 穴の向こう（奥の壁・空）
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) { const t = i / steps, y = lerp(h.y0, h.y1, t); ctx.lineTo(sx(h.x - holeEdge(h, 0, i)), sy(y)); }
    for (let i = steps; i >= 0; i--) { const t = i / steps, y = lerp(h.y0, h.y1, t); ctx.lineTo(sx(h.x + holeEdge(h, 1, i)), sy(y)); }
    ctx.closePath();
    ctx.fillStyle = h.key === 'roof' ? '#a9cdef' : h.key === 'ceil2' ? '#5b4f43' : '#e9dfcb';
    ctx.fill();
    // 割れ口の断面（明るい石膏・木口）
    ctx.strokeStyle = h.key === 'roof' ? '#2f333a' : '#f6f1e6'; ctx.lineWidth = Math.max(1, 0.012 * cam.s); ctx.stroke();
    // 垂れ下がった天井板のめくれ
    if (h.key !== 'roof') {
      for (const side of [-1, 1]) {
        const ex = h.x + side * holeEdge(h, side < 0 ? 0 : 1, 0), len = h.w * (0.35 + 0.2 * hash2(3, side + 2, h.seed | 0));
        const ang = (side < 0 ? 1 : -1) * (0.55 + 0.4 * hash2(4, side + 2, h.seed | 0));
        ctx.save(); ctx.translate(sx(ex), sy(h.y0)); ctx.rotate(Math.PI / 2 + ang * -1 * 0 + (side < 0 ? -0.35 : 0.35));
        ctx.fillStyle = '#e8e1d3'; ctx.fillRect(-0.006 * cam.s, 0, 0.012 * cam.s, len * cam.s);
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, 0.006 * cam.s, len * cam.s);
        ctx.restore();
      }
      // 折れた根太の木口
      ctx.fillStyle = '#a07548';
      for (const side of [-1, 1]) ctx.fillRect(sx(h.x + side * h.w * 0.52) - 0.02 * cam.s, sy((h.y0 + h.y1) / 2 + 0.04), 0.04 * cam.s, 0.08 * cam.s);
    }
  }
}
function drawDebrisShape(p) {
  const X = sx(p.x), Y = sy(p.y), w = Math.max(1.2, p.w * cam.s), hh = Math.max(1, p.h * cam.s);
  ctx.save(); ctx.translate(X, Y); ctx.rotate(p.rot);
  if (p.mat === 'tile') {           // 瓦のかけら（曲面）
    ctx.fillStyle = '#4a4f58'; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.quadraticCurveTo(0, -hh * 1.4, w / 2, 0); ctx.lineTo(w * 0.4, hh * 0.35); ctx.quadraticCurveTo(0, -hh * 0.7, -w * 0.42, hh * 0.3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(160,170,185,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-w * 0.3, -hh * 0.4); ctx.quadraticCurveTo(0, -hh * 1.1, w * 0.3, -hh * 0.4); ctx.stroke();
  } else if (p.mat === 'joist' || p.mat === 'sheath') {
    ctx.fillStyle = p.mat === 'joist' ? '#a07548' : '#8a6a45'; ctx.fillRect(-w / 2, -hh / 2, w, hh);
    ctx.fillStyle = '#e2c59a'; ctx.fillRect(w / 2 - Math.max(1, hh), -hh / 2, Math.max(1, hh), hh); // 折れた白い木口
  } else if (p.mat === 'fluff') {     // 断熱材（グラスウール）
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
    g.addColorStop(0, 'rgba(236,212,120,0.95)'); g.addColorStop(1, 'rgba(236,212,120,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w, 0, 7); ctx.fill();
  } else {                            // 石膏ボード・床板のかけら（不規則な多角形）
    ctx.fillStyle = p.mat === 'floor' ? '#9c7149' : '#ece6da';
    ctx.beginPath();
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, r = 0.5 + 0.5 * hash2(k, 7, p.seed | 0); ctx.lineTo(Math.cos(a) * w / 2 * r * 1.3, Math.sin(a) * hh / 2 * r * 1.3); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(-w * 0.1, -hh * 0.1, w * 0.3, hh * 0.25);
  }
  ctx.restore();
}
function drawDebris() {
  for (const d of BK.dust) {
    const a = Math.sin(Math.PI * Math.min(1, d.t / d.life)) * (d.roof ? 0.4 : 0.6) * (1 - d.t / d.life * 0.5);
    const X = sx(d.x), Y = sy(d.y), r = d.r * cam.s;
    if (r < 1) continue;
    const g = ctx.createRadialGradient(X, Y, 0, X, Y, r);
    const c = d.roof ? '140,130,118' : '205,195,178';
    g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.fillRect(X - r, Y - r, r * 2, r * 2);
  }
  for (const p of BK.debris) if (p.w * cam.s > 0.6) drawDebrisShape(p);
}
function drawFlash() {
  if (BK.flash <= 0) return;
  ctx.fillStyle = `rgba(255,250,240,${BK.flash * 0.5})`; ctx.fillRect(0, 0, W, H);
}
