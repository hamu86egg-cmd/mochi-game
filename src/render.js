'use strict';
// ===== 描画 =====
// ワールド座標(m): 椀のだし表面中心が(0,0)、上が+y
const cam = { s: 1000, camX: 0, camY: 0, ax: 0, ay: 0, shx: 0, shy: 0 };
let W = 0, H = 0, DPR = 1, cv, ctx;
const sx = x => cam.ax + (x - cam.camX) * cam.s + cam.shx;
const sy = y => cam.ay - (y - cam.camY) * cam.s + cam.shy;
const viewH = () => H / cam.s;

// 空の色（高度m→色）冬の朝の東京
const SKY = [[0, [178, 212, 240]], [800, [150, 196, 240]], [3000, [104, 162, 232]], [9000, [58, 116, 210]], [18000, [30, 72, 160]], [32000, [14, 34, 96]], [55000, [5, 12, 40]], [90000, [1, 2, 10]], [150000, [0, 0, 3]]];
function skyAt(alt) {
  if (alt <= 0) return SKY[0][1];
  for (let i = 1; i < SKY.length; i++) if (alt < SKY[i][0]) {
    const a = SKY[i - 1], b = SKY[i]; const t = (alt - a[0]) / (b[0] - a[0]);
    return [lerp(a[1][0], b[1][0], t), lerp(a[1][1], b[1][1], t), lerp(a[1][2], b[1][2], t)];
  }
  return SKY[SKY.length - 1][1];
}
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

let STARS = null;
function initStars() {
  STARS = [];
  for (let i = 0; i < 420; i++) STARS.push([hash2(i, 5, 3), hash2(i, 6, 3), Math.pow(hash2(i, 7, 3), 3) * 1.6 + 0.3, hash2(i, 8, 3)]);
}

function earthRpx() { return EARTH_R * cam.s; }
function globeTheta() {
  const r = earthRpx();
  return (90 - 38 * smooth(900, 210, r)) * DEG;
}

function drawSky() {
  const r = earthRpx();
  if (r > 900) {
    // 高度に応じた縦グラデーション
    const yTop = cam.camY + (cam.ay) / cam.s, yBot = cam.camY - (H - cam.ay) / cam.s;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    for (let i = 0; i <= 10; i++) {
      const y = lerp(yTop, yBot, i / 10);
      g.addColorStop(i / 10, rgb(skyAt(y - GROUND)));
    }
    const f = smooth(60e3, 220e3, viewH());
    ctx.fillStyle = '#000003'; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1 - f; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    const topAlt = yTop - GROUND;
    if (topAlt > 20000) drawStars(a => Math.max(f, smooth(25000, 90000, a)), yTop, yBot);
  } else {
    ctx.fillStyle = '#000003'; ctx.fillRect(0, 0, W, H);
    drawStars(() => 1, 0, 0);
  }
}
function drawStars(fn, yTop, yBot) {
  if (!STARS) initStars();
  for (const [x, y, sz, tw] of STARS) {
    const alt = (yTop ? lerp(yTop, yBot, y) : 1e9) - GROUND;
    const a = fn(alt) * (0.55 + 0.45 * Math.sin(now * 0.002 + tw * 30));
    if (a < 0.03) continue;
    ctx.fillStyle = `rgba(255,${240 + tw * 15 | 0},${220 + tw * 35 | 0},${a})`;
    ctx.fillRect(x * W, y * H, sz, sz);
  }
}

// ===== 地球（地平線 / 球体） =====
function drawEarth() {
  const R = EARTH_R, rpx = R * cam.s;
  if (rpx > 900) {
    // 地平線モード（東京は地球の縁の上）
    const cy = GROUND - R;
    const pts = [];
    const x0 = cam.camX - (cam.ax) / cam.s, x1 = cam.camX + (W - cam.ax) / cam.s;
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const x = lerp(x0, x1, i / N);
      const y = Math.abs(x) < R ? cy + Math.sqrt(R * R - x * x) : cy;
      pts.push([sx(x), sy(y)]);
    }
    const vh = viewH();
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.lineTo(W, H + 10); ctx.lineTo(0, H + 10); ctx.closePath();
    const gy = sy(GROUND);
    const far = smooth(2000, 200000, vh);
    const g = ctx.createLinearGradient(0, Math.min(gy, H - 1), 0, H);
    g.addColorStop(0, rgb([lerp(150, 150, far), lerp(150, 190, far), lerp(138, 225, far)]));
    g.addColorStop(0.1, rgb([lerp(122, 40, far), lerp(124, 92, far), lerp(112, 150, far)]));
    g.addColorStop(1, rgb([lerp(92, 14, far), lerp(90, 48, far), lerp(80, 98, far)]));
    ctx.fillStyle = g; ctx.fill();
    // 大気の層（地球の縁に沿った青い光）
    const fa = smooth(60e3, 220e3, vh);
    if (fa > 0.01) {
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      for (let k = 0; k < 14; k++) {
        ctx.strokeStyle = `rgba(110,170,255,${fa * 0.06})`; ctx.lineWidth = Math.max(2, 2 * 45e3 * cam.s * Math.pow((k + 1) / 14, 1.6)); ctx.stroke();
      }
    }
    // 縁の光
    if (vh > 30000) {
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.strokeStyle = `rgba(200,230,255,${0.6 * smooth(30000, 200000, vh)})`; ctx.lineWidth = 1.5; ctx.stroke();
    }
    return;
  }
  // 球体モード
  const th = globeTheta();
  const ccx = sx(0), ccy = sy(-R * Math.sin(th) + GROUND);
  // 大気のにじみ
  const glow = ctx.createRadialGradient(ccx, ccy, rpx * 0.98, ccx, ccy, rpx * 1.12);
  glow.addColorStop(0, 'rgba(90,160,255,0.55)'); glow.addColorStop(0.4, 'rgba(60,120,255,0.15)'); glow.addColorStop(1, 'rgba(40,80,255,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(ccx, ccy, rpx * 1.12, 0, Math.PI * 2); ctx.fill();
  const img = renderGlobe(rpx * 2 * Math.min(DPR, 1.5), th, now / 1000);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, ccx - rpx, ccy - rpx, rpx * 2, rpx * 2);
  // 静止軌道とひまわり
  if (rpx < 420) drawGeoRing(ccx, ccy, th);
}
function drawGeoRing(ccx, ccy, th) {
  const { ex, ey, ez } = globeBasis(th);
  const r = (EARTH_R + 35786e3) * cam.s, rE = EARTH_R * cam.s;
  const a = smooth(420, 150, EARTH_R * cam.s) * (1 - smooth(60, 12, rE));
  if (a <= 0.01) return;
  ctx.save(); ctx.lineWidth = 1;
  let prev = null;
  for (let i = 0; i <= 180; i++) {
    const lo = i * 2 * DEG; const P = [Math.cos(lo), Math.sin(lo), 0];
    const u = dot3(P, ex), v = dot3(P, ey), z = dot3(P, ez);
    const X = ccx + u * r, Y = ccy - v * r;
    const hidden = z < 0 && Math.hypot(X - ccx, Y - ccy) < rE;
    if (prev && !hidden && !prev[2]) {
      ctx.strokeStyle = `rgba(160,200,255,${a * (z < 0 ? 0.25 : 0.5)})`;
      ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(X, Y); ctx.stroke();
    }
    prev = [X, Y, hidden];
  }
  const P = ecef(0, 140.7);
  const X = ccx + dot3(P, ex) * r, Y = ccy - dot3(P, ey) * r;
  ctx.fillStyle = `rgba(255,236,170,${a})`; ctx.beginPath(); ctx.arc(X, Y, 2.5, 0, 7); ctx.fill();
  label(X + 6, Y - 4, '気象衛星ひまわり（静止軌道）', a * 0.9, 'left');
  ctx.restore();
}

function label(x, y, text, a = 1, align = 'left', size = 11, col = '255,255,255') {
  if (a <= 0.02) return;
  ctx.font = `600 ${size}px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3; ctx.strokeStyle = `rgba(0,0,0,${0.35 * a})`; ctx.strokeText(text, x, y);
  ctx.fillStyle = `rgba(${col},${a})`; ctx.fillText(text, x, y);
}

// ===== 遠景（遠近感のある背景：町並み・小さな富士山） =====
function drawFarScenery() {
  const vh = viewH();
  if (vh > 30000) return;
  const gy = sy(GROUND);
  const D = vh * 3;
  const a = 1 - smooth(8000, 30000, vh);
  // 富士山（約100km先、冬晴れで雪化粧）
  {
    const k = D / (D + 100000);
    const h = 3776 * k * cam.s;
    const cx = W * 0.2, base = gy;
    if (h > 1.5) {
      ctx.save(); ctx.globalAlpha = a * (1 - smooth(1500, 5000, vh) * 0.85);
      fujiPath(cx, base, h);
      const g = ctx.createLinearGradient(0, base - h, 0, base);
      g.addColorStop(0, 'rgba(120,140,185,0.9)'); g.addColorStop(1, 'rgba(160,185,220,0.5)');
      ctx.fillStyle = g; ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(245,248,255,0.95)';
      ctx.beginPath(); ctx.moveTo(cx - h * 3, base - h * 0.52);
      for (let i = -16; i <= 16; i++) ctx.lineTo(cx + i * h * 0.1, base - h * (0.64 - 0.05 * Math.abs(Math.sin(i * 2.7)) - (i % 2 ? 0.06 * hash2(i, 1, 1) : 0)));
      ctx.lineTo(cx + h * 3, base - h * 2); ctx.lineTo(cx - h * 3, base - h * 2); ctx.fill();
      ctx.restore(); ctx.restore();
    }
  }
  // 都心のビル群（約5km先）
  {
    const k = D / (D + 5000);
    if (k * 200 * cam.s > 1) {
      ctx.fillStyle = `rgba(118,138,168,${0.75 * a})`;
      for (let i = 0; i < 60; i++) {
        const hx = hash2(i, 1, 41), hh = 60 + Math.pow(hash2(i, 2, 41), 2.5) * 190, hw = 20 + hash2(i, 3, 41) * 40;
        const x = (hx - 0.5) * 3000 * k * cam.s * 1.4 + W / 2;
        ctx.fillRect(x, gy - hh * k * cam.s, hw * k * cam.s, hh * k * cam.s);
      }
      // 電波塔（634m、遠景）
      const tx = W * 0.72, th = 634 * k * cam.s;
      if (th > 3) { ctx.fillStyle = `rgba(120,138,170,${0.85 * a})`; towerPath(tx, gy, th); ctx.fill(); }
    }
  }
  // 住宅街の屋根（数百m先）
  {
    const k = D / (D + 400);
    if (k * 8 * cam.s > 1) {
      for (let row = 0; row < 2; row++) {
        const kk = D / (D + 400 + row * 600);
        ctx.fillStyle = row ? `rgba(130,140,150,${0.55 * a})` : `rgba(95,100,105,${0.7 * a})`;
        for (let i = 0; i < 90; i++) {
          const x = W / 2 + (i - 45) * 11 * kk * cam.s + hash2(i, row, 5) * 4 * kk * cam.s;
          const hh = (6 + hash2(i, row + 3, 5) * 5 + (hash2(i, row + 9, 5) > 0.92 ? 25 : 0)) * kk * cam.s, ww = 9 * kk * cam.s;
          ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy - hh * 0.75); ctx.lineTo(x + ww / 2, gy - hh); ctx.lineTo(x + ww, gy - hh * 0.75); ctx.lineTo(x + ww, gy); ctx.fill();
        }
      }
    }
  }
}
// 富士山の断面（山頂からの水平距離km → 標高m のおおよその値）
const FUJI = [[0, 3776], [0.35, 3740], [1, 3400], [2, 3000], [4, 2300], [7, 1600], [10, 1100], [15, 600], [20, 200], [24, 0]];
function fujiPath(cx, base, h) {
  const k = h / 3776; // px/m
  ctx.beginPath(); ctx.moveTo(cx - 24000 * k, base);
  const pts = [];
  for (let i = FUJI.length - 1; i >= 0; i--) pts.push([-FUJI[i][0], FUJI[i][1]]);
  for (let i = 1; i < FUJI.length; i++) pts.push([FUJI[i][0], FUJI[i][1]]);
  for (const [xk, e] of pts) ctx.lineTo(cx + xk * 1000 * k, base - e * k + (Math.abs(xk) < 0.3 ? 12 * k : 0));
  ctx.closePath();
}
function towerPath(x, base, h) {
  const w = h * 0.11;
  ctx.beginPath(); ctx.moveTo(x - w / 2, base);
  ctx.lineTo(x - w * 0.18, base - h * 0.55); ctx.lineTo(x - w * 0.3, base - h * 0.55); ctx.lineTo(x - w * 0.3, base - h * 0.58);
  ctx.lineTo(x - w * 0.12, base - h * 0.58); ctx.lineTo(x - w * 0.1, base - h * 0.7); ctx.lineTo(x - w * 0.2, base - h * 0.71); ctx.lineTo(x - w * 0.2, base - h * 0.73);
  ctx.lineTo(x - w * 0.06, base - h * 0.73); ctx.lineTo(x - w * 0.02, base - h);
  ctx.lineTo(x + w * 0.02, base - h); ctx.lineTo(x + w * 0.06, base - h * 0.73); ctx.lineTo(x + w * 0.2, base - h * 0.73); ctx.lineTo(x + w * 0.2, base - h * 0.71);
  ctx.lineTo(x + w * 0.1, base - h * 0.7); ctx.lineTo(x + w * 0.12, base - h * 0.58); ctx.lineTo(x + w * 0.3, base - h * 0.58); ctx.lineTo(x + w * 0.3, base - h * 0.55);
  ctx.lineTo(x + w * 0.18, base - h * 0.55); ctx.lineTo(x + w / 2, base); ctx.closePath();
}

// ===== 同じ縮尺の比較シルエット（インフォグラフィック） =====
function drawComparisons() {
  const vh = viewH(), gy = sy(GROUND);
  const ghost = (a, f) => { if (a < 0.02) return; ctx.save(); ctx.globalAlpha = a; f(); ctx.restore(); };
  // 634mの塔
  const vw = vh * W / H;
  ghost(smooth(150, 400, vh) * (1 - smooth(9000, 25000, vh)), () => {
    const x = sx(vw * 0.24), h = 634 * cam.s;
    towerPath(x, gy, h); ctx.fillStyle = 'rgba(235,242,255,0.28)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.stroke();
    label(x, gy - h - 10, '634m', 0.95, 'center');
  });
  // 富士山 3,776m（同じ縮尺。裾野は約20km先まで広がる）
  ghost(smooth(1800, 4200, vh) * (1 - smooth(50000, 150000, vh)), () => {
    const h = 3776 * cam.s, x = sx(-vw * 0.2);
    fujiPath(x, gy, h);
    const g = ctx.createLinearGradient(0, gy - h, 0, gy);
    g.addColorStop(0, 'rgba(150,170,215,0.55)'); g.addColorStop(1, 'rgba(120,145,190,0.35)');
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); fujiPath(x, gy, h); ctx.clip();
    ctx.fillStyle = 'rgba(250,252,255,0.85)'; ctx.beginPath();
    const snowY = gy - 2400 * cam.s;
    ctx.moveTo(x - h * 4, snowY);
    for (let i = -24; i <= 24; i++) ctx.lineTo(x + i / 24 * h * 1.6, snowY + Math.abs(Math.sin(i * 1.7)) * h * 0.09 + (i % 3 === 0 ? h * 0.06 : 0));
    ctx.lineTo(x + h * 4, snowY); ctx.lineTo(x + h * 4, gy - h * 1.2); ctx.lineTo(x - h * 4, gy - h * 1.2); ctx.fill();
    ctx.restore();
    fujiPath(x, gy, h); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    label(x, gy - h - 12, '富士山 3,776m', 0.95, 'center');
  });
  // エベレスト 8,849m
  ghost(smooth(9000, 16000, vh) * (1 - smooth(80000, 200000, vh)), () => {
    const h = 8849 * cam.s, x = sx(vw * 0.24);
    ctx.beginPath(); ctx.moveTo(x - h * 2.2, gy); ctx.lineTo(x - h * 0.7, gy - h * 0.6); ctx.lineTo(x - h * 0.35, gy - h * 0.72); ctx.lineTo(x, gy - h);
    ctx.lineTo(x + h * 0.25, gy - h * 0.82); ctx.lineTo(x + h * 0.6, gy - h * 0.78); ctx.lineTo(x + h * 1.1, gy - h * 0.45); ctx.lineTo(x + h * 2.4, gy); ctx.closePath();
    ctx.fillStyle = 'rgba(200,212,240,0.3)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    label(x, gy - h - 12, 'エベレスト 8,849m', 0.95, 'center');
  });
}

// ===== 目盛り（高さの目印線） =====
function drawMilestoneLines() {
  const vh = viewH(); let lastY = 1e9;
  for (const m of MILESTONES) {
    if (m.L < 3 || m.L >= MOON_SURFACE || (m.ghost && m.L > 400)) continue;
    const y = sy(m.L + 0.0);
    if (y < -20 || y > H + 20) continue;
    const a = smooth(m.L * 0.25, m.L * 0.8, vh) * (1 - smooth(m.L * 5, m.L * 18, vh));
    if (a < 0.03 || lastY - y < 22) continue;
    lastY = y;
    ctx.save(); ctx.setLineDash([4, 6]); ctx.strokeStyle = `rgba(255,255,255,${0.35 * a})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(W * 0.56, y); ctx.lineTo(W, y); ctx.stroke(); ctx.restore();
    label(W - 10, y - 9, m.sub, 0.9 * a, 'right', 10.5);
  }
}

// ===== 空の中のもの（雲・旅客機・ISS・カーマンライン） =====
function drawAirSpace(t) {
  const vh = viewH();
  // 巻雲（高度8〜10km）：すじ状の薄い雲
  const ca = smooth(1500, 5000, vh) * (1 - smooth(150000, 400000, vh));
  if (ca > 0.02) {
    for (let i = 0; i < 7; i++) {
      const cx = (hash2(i, 1, 61) - 0.5) * 60000 + t * 8, cy = 8200 + hash2(i, 2, 61) * 2000, w = 5000 + hash2(i, 3, 61) * 9000;
      for (let j = 0; j < 9; j++) {
        const px = cx + (j - 4) * w / 9 + hash2(i, j, 62) * 400, py = cy + Math.sin(j * 1.3 + i) * 120;
        const X = sx(px), Y = sy(py), rx = w / 7 * cam.s, ry = Math.max(1, (90 + hash2(i, j, 63) * 120) * cam.s);
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, rx);
        g.addColorStop(0, `rgba(255,255,255,${0.16 * ca})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.save(); ctx.translate(X, Y); ctx.scale(1, ry / rx); ctx.translate(-X, -Y);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, rx, 0, 7); ctx.fill(); ctx.restore();
      }
    }
  }
  // 旅客機（高度約10.5km・時速約900km）
  const pa = smooth(1500, 4000, vh) * (1 - smooth(120000, 300000, vh));
  if (pa > 0.02) {
    const px = 9000 - t * 250, py = 10500;
    const X = sx(px), Y = sy(py), len = Math.max(6, 70 * cam.s);
    ctx.strokeStyle = `rgba(255,255,255,${0.55 * pa})`; ctx.lineWidth = Math.max(1, 30 * cam.s);
    ctx.beginPath(); ctx.moveTo(X + len * 0.5, Y); ctx.lineTo(X + Math.min(W, 25000 * cam.s), Y + 2); ctx.stroke();
    ctx.fillStyle = `rgba(250,250,255,${pa})`;
    ctx.beginPath(); ctx.moveTo(X - len / 2, Y); ctx.lineTo(X + len / 2, Y - len * 0.06); ctx.lineTo(X + len / 2, Y + len * 0.06); ctx.fill();
    ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + len * 0.15, Y - len * 0.35); ctx.lineTo(X + len * 0.25, Y); ctx.fill();
    label(X, Y + 14, '旅客機 高度約10km', pa * 0.9, 'center', 10);
  }
  // カーマン・ライン 100km
  const ka = smooth(25000, 60000, vh) * (1 - smooth(1500e3, 4000e3, vh));
  if (ka > 0.02 && EARTH_R * cam.s > 900) {
    const y = sy(100e3);
    ctx.save(); ctx.setLineDash([2, 5]); ctx.strokeStyle = `rgba(150,200,255,${0.6 * ka})`; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); ctx.restore();
    label(12, y - 9, 'ここから宇宙（高度100km）', ka, 'left', 10.5, '190,220,255');
  }
  // ISS（高度約410km・秒速7.66km）
  const ia = smooth(60000, 200000, vh) * (1 - smooth(5000e3, 12000e3, vh));
  if (ia > 0.02 && EARTH_R * cam.s > 900) {
    const X = sx(500e3 - t * 7660), Y = sy(410e3);
    ctx.save(); ctx.globalAlpha = ia; ctx.fillStyle = '#ffe9b0';
    ctx.fillRect(X - 7, Y - 1, 14, 2); ctx.fillStyle = '#c9a85a'; ctx.fillRect(X - 9, Y - 4, 3, 8); ctx.fillRect(X + 6, Y - 4, 3, 8);
    ctx.restore();
    label(X, Y - 12, 'ISS 高度約400km', ia, 'center', 10);
  }
}

// ===== 家（断面）と部屋 =====
const HOUSE = { x0: -3.35, x1: 3.75, floor: -0.80, ceil1: 1.6, floor2: 1.85, ceil2: 4.25, eave: 4.45, ridge: 7.1 };
function rect(x0, y0, x1, y1, fill) { ctx.fillStyle = fill; ctx.fillRect(sx(x0), sy(y1), (x1 - x0) * cam.s, (y1 - y0) * cam.s); }
function drawNeighborhood(t) {
  const vh = viewH();
  if (vh < 1.2 || vh > 3000) return;
  const a = smooth(1.2, 3.5, vh);
  ctx.save(); ctx.globalAlpha = a;
  // 地面・道
  rect(-400, GROUND - 0.4, 400, GROUND, '#8a857a');
  rect(-400, GROUND - 0.06, 400, GROUND, '#8a857a');
  // 隣の家々
  const houses = [[-15.5, -6.5, 7.4, '#d8cdb8', '#4f5560'], [6.5, 14.5, 6.8, '#e6e0d2', '#6b4a3a'], [-27, -18, 7.8, '#cfc7b5', '#3f464f'], [17, 26, 7.0, '#ddd3c0', '#56483e'], [-38, -29.5, 6.6, '#e3dccb', '#4c5258'], [28.5, 37, 7.6, '#d4c9b2', '#3e4650']];
  for (const [x0, x1, hh, wall, roof] of houses) {
    rect(x0, GROUND, x1, GROUND + hh - 2.2, wall);
    // 窓
    for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) rect(x0 + 1 + j * (x1 - x0 - 3), GROUND + 1.1 + k * 2.6, x0 + 2.2 + j * (x1 - x0 - 3), GROUND + 2.3 + k * 2.6, 'rgba(120,150,175,0.9)');
    ctx.fillStyle = roof; ctx.beginPath();
    ctx.moveTo(sx(x0 - 0.5), sy(GROUND + hh - 2.2)); ctx.lineTo(sx((x0 + x1) / 2), sy(GROUND + hh)); ctx.lineTo(sx(x1 + 0.5), sy(GROUND + hh - 2.2)); ctx.fill();
  }
  // マンション
  for (const [x0, x1, fl] of [[48, 70, 12], [-95, -68, 14], [110, 128, 9]]) {
    rect(x0, GROUND, x1, GROUND + fl * 3, '#c9c4bb');
    for (let f = 0; f < fl; f++) rect(x0, GROUND + f * 3 + 1.0, x1, GROUND + f * 3 + 1.15, 'rgba(90,95,100,0.5)');
  }
  // 電柱と電線
  for (const px of [-4.6, 16.2, 37]) {
    rect(px - 0.15, GROUND, px + 0.15, GROUND + 12, '#8f8a82');
    rect(px - 0.9, GROUND + 11.0, px + 0.9, GROUND + 11.15, '#6d6a65');
    rect(px - 0.6, GROUND + 9.6, px + 0.6, GROUND + 9.72, '#6d6a65');
  }
  ctx.strokeStyle = 'rgba(40,40,40,0.65)'; ctx.lineWidth = Math.max(0.6, 0.02 * cam.s);
  for (const hy of [11.05, 9.65]) {
    const pts = [-26, -4.6, 16.2, 37, 58];
    for (let i = 0; i < pts.length - 1; i++) {
      ctx.beginPath(); ctx.moveTo(sx(pts[i]), sy(GROUND + hy));
      ctx.quadraticCurveTo(sx((pts[i] + pts[i + 1]) / 2), sy(GROUND + hy - 0.6), sx(pts[i + 1]), sy(GROUND + hy)); ctx.stroke();
    }
  }
  // ブロック塀と門松
  rect(HOUSE.x1 + 0.4, GROUND, HOUSE.x1 + 2.2, GROUND + 1.2, '#a9a59c');
  rect(HOUSE.x0 - 2.2, GROUND, HOUSE.x0 - 0.4, GROUND + 1.2, '#a9a59c');
  drawKadomatsu(HOUSE.x1 + 2.6); drawKadomatsu(HOUSE.x1 + 4.0);
  ctx.restore();
}
function drawKadomatsu(x) {
  const y = GROUND;
  rect(x - 0.22, y, x + 0.22, y + 0.45, '#b98b4b');
  for (const [dx, h] of [[-0.08, 1.15], [0.08, 1.0], [0, 1.3]]) {
    ctx.fillStyle = '#5f8f3a';
    ctx.beginPath(); ctx.moveTo(sx(x + dx - 0.05), sy(y + 0.45)); ctx.lineTo(sx(x + dx - 0.05), sy(y + h - 0.1)); ctx.lineTo(sx(x + dx + 0.05), sy(y + h)); ctx.lineTo(sx(x + dx + 0.05), sy(y + 0.45)); ctx.fill();
  }
  ctx.fillStyle = '#2f5f2a'; ctx.beginPath(); ctx.ellipse(sx(x), sy(y + 0.55), 0.3 * cam.s, 0.18 * cam.s, 0, 0, 7); ctx.fill();
}

function drawHouse() {
  const vh = viewH();
  if (vh > 400) return;
  const Hh = HOUSE;
  const out = smooth(0.9, 2.8, vh);    // 家の外側が見え始める
  const nearShot = 1 - smooth(0.5, 1.6, vh);
  // 基礎
  rect(Hh.x0, GROUND, Hh.x1, Hh.floor, '#9b968c');
  // 1階の部屋：壁
  const wallG = ctx.createLinearGradient(sx(Hh.x0), 0, sx(Hh.x1), 0);
  wallG.addColorStop(0, '#eadfca'); wallG.addColorStop(0.75, '#f3e9d6'); wallG.addColorStop(1, '#f8f0e0');
  ctx.fillStyle = wallG; ctx.fillRect(sx(Hh.x0), sy(Hh.ceil1), (Hh.x1 - Hh.x0) * cam.s, (Hh.ceil1 - Hh.floor) * cam.s);
  // 窓（外の朝の空と、昼の月）
  const wx0 = 1.25, wx1 = 2.75, wy0 = 0.15, wy1 = 1.35;
  const sg = ctx.createLinearGradient(0, sy(wy1), 0, sy(wy0));
  sg.addColorStop(0, '#9cc7ee'); sg.addColorStop(1, '#d7e8f5');
  ctx.fillStyle = sg; ctx.fillRect(sx(wx0), sy(wy1), (wx1 - wx0) * cam.s, (wy1 - wy0) * cam.s);
  // 窓の外の屋根
  ctx.fillStyle = 'rgba(90,96,104,0.8)';
  ctx.beginPath(); ctx.moveTo(sx(wx0), sy(wy0 + 0.25)); ctx.lineTo(sx(wx0 + 0.5), sy(wy0 + 0.42)); ctx.lineTo(sx(wx0 + 1.0), sy(wy0 + 0.28)); ctx.lineTo(sx(wx1), sy(wy0 + 0.36)); ctx.lineTo(sx(wx1), sy(wy0)); ctx.lineTo(sx(wx0), sy(wy0)); ctx.fill();
  // 昼の月（2027年元日 朝：南西の空、左側が明るい下弦前後）
  const mr = 0.035 * cam.s;
  if (mr > 1.5) { ctx.save(); ctx.globalAlpha = 0.55; const m = renderMoon(Math.min(128, mr * 2 * DPR), 0.0); ctx.drawImage(m, sx(2.25) - mr, sy(1.1) - mr, mr * 2, mr * 2); ctx.restore(); }
  // 窓枠・障子の桟
  ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = Math.max(1, 0.035 * cam.s);
  ctx.strokeRect(sx(wx0), sy(wy1), (wx1 - wx0) * cam.s, (wy1 - wy0) * cam.s);
  ctx.beginPath(); ctx.moveTo(sx((wx0 + wx1) / 2), sy(wy1)); ctx.lineTo(sx((wx0 + wx1) / 2), sy(wy0)); ctx.stroke();
  // 窓から差す光
  const lg = ctx.createLinearGradient(sx(wx0), sy(wy1), sx(-0.6), sy(Hh.floor));
  lg.addColorStop(0, 'rgba(255,244,214,0.35)'); lg.addColorStop(1, 'rgba(255,244,214,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(sx(wx0), sy(wy1)); ctx.lineTo(sx(wx0), sy(wy0)); ctx.lineTo(sx(-0.2), sy(Hh.floor)); ctx.lineTo(sx(-1.8), sy(Hh.floor)); ctx.fill();
  // 接写のときの背景のぼけ（障子越しの朝の光・鏡餅）
  if (nearShot > 0.01) {
    ctx.save(); ctx.globalAlpha = nearShot;
    const bk = (x, y, r, c) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
    const sg = ctx.createLinearGradient(0, 0, W, 0); sg.addColorStop(0, 'rgba(120,90,60,0.28)'); sg.addColorStop(0.55, 'rgba(255,250,235,0)'); sg.addColorStop(1, 'rgba(255,252,240,0.55)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, sy(-0.07));
    ctx.strokeStyle = 'rgba(150,120,90,0.12)'; ctx.lineWidth = W * 0.012;
    for (let i = 0; i < 5; i++) { const x = W * (0.62 + i * 0.1); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, sy(-0.07)); ctx.stroke(); }
    for (let i = 0; i < 4; i++) { const y = sy(-0.07) * (0.15 + i * 0.22); ctx.beginPath(); ctx.moveTo(W * 0.6, y); ctx.lineTo(W, y); ctx.stroke(); }
    bk(W * 0.86, H * 0.2, W * 0.35, 'rgba(255,250,232,0.55)');
    bk(W * 0.16, sy(-0.07) - W * 0.12, W * 0.2, 'rgba(255,255,250,0.55)');
    bk(W * 0.16, sy(-0.07) - W * 0.25, W * 0.14, 'rgba(255,255,250,0.5)');
    bk(W * 0.17, sy(-0.07) - W * 0.34, W * 0.07, 'rgba(232,132,28,0.55)');
    bk(W * 0.5, H * 0.08, W * 0.18, 'rgba(255,240,210,0.25)');
    ctx.restore();
  }
  // 床（フローリング）
  rect(Hh.x0, Hh.floor - 0.04, Hh.x1, Hh.floor, '#9c7149');
  rect(Hh.x0, Hh.floor - 0.25, Hh.x1, Hh.floor - 0.04, '#6c5a46');
  // サイドボードと鏡餅
  rect(-2.6, Hh.floor, -1.35, Hh.floor + 0.82, '#7a5534');
  rect(-2.6, Hh.floor + 0.80, -1.35, Hh.floor + 0.84, '#5e3f25');
  drawKagami(-1.97, Hh.floor + 0.84);
  // 天井・2階の床
  rect(Hh.x0, Hh.ceil1, Hh.x1, Hh.floor2, '#8d857a');
  rect(Hh.x0, Hh.ceil1, Hh.x1, Hh.ceil1 + 0.03, '#c9bfae');
  // 2階
  rect(Hh.x0, Hh.floor2, Hh.x1, Hh.ceil2, '#efe6d3');
  rect(-2.6, Hh.floor2 + 0.95, -1.2, Hh.floor2 + 2.05, '#a9cbe8');
  ctx.strokeStyle = '#8a6a48'; ctx.strokeRect(sx(-2.6), sy(Hh.floor2 + 2.05), 1.4 * cam.s, 1.1 * cam.s);
  rect(1.0, Hh.floor2, 3.4, Hh.floor2 + 0.06, '#cfc6a6'); // 畳の縁
  rect(1.0, Hh.floor2 + 0.06, 3.4, Hh.floor2 + 0.35, 'rgba(250,250,250,0.85)'); // 布団
  // 天井裏
  rect(Hh.x0, Hh.ceil2, Hh.x1, Hh.eave, '#8d857a');
  // 外壁
  rect(Hh.x0 - 0.15, GROUND, Hh.x0, Hh.eave, '#d9cfbd');
  rect(Hh.x1, GROUND, Hh.x1 + 0.15, Hh.eave, '#d9cfbd');
  // 屋根（瓦）
  ctx.fillStyle = '#4a4f58';
  ctx.beginPath(); ctx.moveTo(sx(Hh.x0 - 0.7), sy(Hh.eave - 0.15)); ctx.lineTo(sx((Hh.x0 + Hh.x1) / 2), sy(Hh.ridge)); ctx.lineTo(sx(Hh.x1 + 0.7), sy(Hh.eave - 0.15));
  ctx.lineTo(sx(Hh.x1 + 0.7), sy(Hh.eave - 0.35)); ctx.lineTo(sx((Hh.x0 + Hh.x1) / 2), sy(Hh.ridge - 0.3)); ctx.lineTo(sx(Hh.x0 - 0.7), sy(Hh.eave - 0.35)); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7d6a55'; // 屋根裏（断面）
  ctx.beginPath(); ctx.moveTo(sx(Hh.x0), sy(Hh.eave)); ctx.lineTo(sx((Hh.x0 + Hh.x1) / 2), sy(Hh.ridge - 0.3)); ctx.lineTo(sx(Hh.x1), sy(Hh.eave)); ctx.closePath();
  ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
  rect((Hh.x0 + Hh.x1) / 2 - 0.25, Hh.ridge - 0.1, (Hh.x0 + Hh.x1) / 2 + 0.25, Hh.ridge + 0.1, '#3c4048');
  drawHoles();
  drawBulge();
  // 断面の暗いふち（家の外では少し見せる）
  if (out > 0.01) { ctx.strokeStyle = `rgba(40,30,20,${0.5 * out})`; ctx.lineWidth = 1; ctx.strokeRect(sx(Hh.x0 - 0.15), sy(Hh.eave), (Hh.x1 - Hh.x0 + 0.3) * cam.s, (Hh.eave - GROUND) * cam.s); }
}
function drawKagami(x, y) {
  // 三方
  rect(x - 0.16, y, x + 0.16, y + 0.08, '#d9c39a');
  rect(x - 0.18, y + 0.08, x + 0.18, y + 0.1, '#e3d0a8');
  ctx.fillStyle = '#fbf8f0';
  ctx.beginPath(); ctx.ellipse(sx(x), sy(y + 0.15), 0.13 * cam.s, 0.055 * cam.s, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(sx(x), sy(y + 0.225), 0.095 * cam.s, 0.045 * cam.s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e8841c'; ctx.beginPath(); ctx.arc(sx(x), sy(y + 0.3), 0.04 * cam.s, 0, 7); ctx.fill(); // だいだい
  ctx.fillStyle = '#3d7a33'; ctx.beginPath(); ctx.ellipse(sx(x + 0.03), sy(y + 0.34), 0.035 * cam.s, 0.012 * cam.s, -0.4, 0, 7); ctx.fill();
}

// ===== 食卓とお雑煮 =====
let near = 1; // 1=接写（卓上を見下ろす）, 0=横から
function drawTable() {
  const vh = viewH();
  if (vh > 400) return;
  near = 1 - smooth(0.45, 1.4, vh);
  const top = -0.07;
  // 天板（接写のときは奥へ伸びる面）
  const back = top + 0.20 * near + 0.0;
  const tg = ctx.createLinearGradient(0, sy(back), 0, sy(top - 0.03));
  tg.addColorStop(0, '#b78a5c'); tg.addColorStop(1, '#8d6238');
  ctx.fillStyle = tg; ctx.fillRect(sx(-0.75), sy(back), 1.75 * cam.s, (back - top) * cam.s + 1);
  // 木目
  if (near > 0.05) {
    ctx.save(); ctx.globalAlpha = 0.18 * near; ctx.strokeStyle = '#5c3a1c'; ctx.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      const yy = lerp(back, top, i / 14);
      ctx.beginPath(); ctx.moveTo(sx(-0.75), sy(yy));
      for (let k = 0; k <= 20; k++) ctx.lineTo(sx(-0.75 + k * 0.0875), sy(yy + Math.sin(k * 0.7 + i) * 0.002));
      ctx.stroke();
    }
    ctx.restore();
  }
  rect(-0.75, top - 0.03, 1.0, top, '#6f4a28');
  rect(-0.68, HOUSE.floor, -0.62, top - 0.03, '#6f4a28');
  rect(0.88, HOUSE.floor, 0.94, top - 0.03, '#6f4a28');
  // 箸袋「寿」
  if (cam.s * 0.1 > 10) {
    const bx = 0.16, by = top + 0.05 * near + 0.003;
    ctx.save(); ctx.translate(sx(bx), sy(by)); ctx.rotate(-0.12);
    const w = 0.21 * cam.s, h = Math.max(3, 0.03 * cam.s * (0.4 + 0.6 * near));
    ctx.fillStyle = '#fbf7ee'; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#c4161c'; ctx.fillRect(-w / 2, -h / 2, w * 0.12, h); ctx.fillStyle = '#d4a53a'; ctx.fillRect(-w / 2 + w * 0.12, -h / 2, w * 0.02, h);
    ctx.fillStyle = '#c4161c'; ctx.font = `${h * 0.75}px "Hiragino Mincho ProN","Yu Mincho",serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('寿', w * 0.1, 0);
    ctx.restore();
  }
}

// お椀（外黒内朱の漆器）
const BOWL = { rx: 0.072, rim: 0.012, foot: -0.07, inner: 0.066 };
function ellY(rx) { return rx * (0.12 + 0.26 * near); } // 見下ろし具合に応じた楕円の縦半径
function drawBowlBack() {
  const cx = sx(0), rimY = sy(BOWL.rim), rx = BOWL.rx * cam.s, ry = ellY(BOWL.rx) * cam.s;
  const footY = sy(BOWL.foot);
  // 影
  ctx.fillStyle = 'rgba(40,20,5,0.28)';
  ctx.beginPath(); ctx.ellipse(cx + rx * 0.08, footY + 1, rx * 0.82, Math.max(1, ry * 0.45), 0, 0, 7); ctx.fill();
  // 外側の胴
  ctx.beginPath();
  ctx.moveTo(cx - rx, rimY);
  ctx.bezierCurveTo(cx - rx, rimY + (footY - rimY) * 0.65, cx - rx * 0.6, footY - 2, cx - rx * 0.42, footY - (footY - rimY) * 0.05);
  ctx.lineTo(cx - rx * 0.42, footY); ctx.lineTo(cx + rx * 0.42, footY); ctx.lineTo(cx + rx * 0.42, footY - (footY - rimY) * 0.05);
  ctx.bezierCurveTo(cx + rx * 0.6, footY - 2, cx + rx, rimY + (footY - rimY) * 0.65, cx + rx, rimY);
  ctx.ellipse(cx, rimY, rx, ry, 0, 0, Math.PI, false);
  ctx.closePath();
  const bg = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  bg.addColorStop(0, '#0c0605'); bg.addColorStop(0.22, '#2a1714'); bg.addColorStop(0.3, '#6a5048'); bg.addColorStop(0.36, '#2a1714'); bg.addColorStop(0.78, '#170c0a'); bg.addColorStop(0.9, '#3a2622'); bg.addColorStop(1, '#0a0504');
  ctx.fillStyle = bg; ctx.fill();
  // 高台
  ctx.fillStyle = '#100807'; ctx.fillRect(cx - rx * 0.42, footY - (footY - rimY) * 0.06, rx * 0.84, (footY - rimY) * 0.06);
  // 内側（朱）
  ctx.beginPath(); ctx.ellipse(cx, rimY, rx, ry, 0, 0, Math.PI * 2);
  const ig = ctx.createRadialGradient(cx - rx * 0.2, rimY - ry * 0.3, rx * 0.1, cx, rimY, rx);
  ig.addColorStop(0, '#b3302a'); ig.addColorStop(0.7, '#8c1d19'); ig.addColorStop(1, '#5e0f0c');
  ctx.fillStyle = ig; ctx.fill();
}
function drawBroth(style) {
  const cx = sx(0), y = sy(0), rx = BOWL.inner * cam.s, ry = ellY(BOWL.inner) * cam.s;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(cx, y, rx, ry, 0, 0, 7); ctx.clip();
  if (style === 'kansai') {
    const g = ctx.createRadialGradient(cx - rx * 0.3, y - ry * 0.4, 1, cx, y, rx);
    g.addColorStop(0, '#f6ecd2'); g.addColorStop(0.7, '#ead7b0'); g.addColorStop(1, '#cdb184');
    ctx.fillStyle = g; ctx.fillRect(cx - rx, y - ry, rx * 2, ry * 2);
  } else {
    const g = ctx.createRadialGradient(cx - rx * 0.3, y - ry * 0.4, 1, cx, y, rx);
    g.addColorStop(0, 'rgba(226,170,92,0.55)'); g.addColorStop(0.8, 'rgba(190,110,40,0.62)'); g.addColorStop(1, 'rgba(120,50,20,0.75)');
    ctx.fillStyle = g; ctx.fillRect(cx - rx, y - ry, rx * 2, ry * 2);
    // 油の玉（すまし汁の表面）
    for (let i = 0; i < 14; i++) {
      const u = (hash2(i, 1, 77) - 0.5) * 1.7, v = (hash2(i, 2, 77) - 0.5) * 1.7;
      if (u * u + v * v > 0.8) continue;
      ctx.strokeStyle = 'rgba(255,230,160,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx + u * rx, y + v * ry, (1 + hash2(i, 3, 77) * 3) * rx / 60, (1 + hash2(i, 3, 77) * 3) * ry / 60, 0, 0, 7); ctx.stroke();
    }
  }
  drawIngredients(style, cx, y, rx, ry);
  // 反射（窓の光）
  const hg = ctx.createLinearGradient(cx + rx * 0.2, y - ry, cx + rx * 0.7, y);
  hg.addColorStop(0, 'rgba(255,255,255,0)'); hg.addColorStop(0.5, 'rgba(255,255,250,0.22)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(cx + rx * 0.45, y - ry * 0.35, rx * 0.28, ry * 0.22, -0.3, 0, 7); ctx.fill();
  // 波紋
  for (const rp of ripples) {
    const k = rp.t / 0.9; if (k > 1 || k < 0) continue;
    ctx.strokeStyle = `rgba(255,250,235,${0.5 * (1 - k)})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(sx(rp.x), y + (rp.v || 0) * ry, (0.004 + k * 0.025) * cam.s, ellY(0.004 + k * 0.025) * cam.s, 0, 0, 7); ctx.stroke();
  }
  ctx.restore();
}
function blob(x, y, rx, ry, rot, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, 7); ctx.fill(); }
function drawIngredients(style, cx, y, rx, ry) {
  const P = (u, v) => [cx + u * rx, y + v * ry];
  if (style === 'kansai') {
    // 頭芋・里芋
    let [x, yy] = P(0.52, 0.05); blob(x, yy, rx * 0.22, ry * 0.3, 0.2, '#e9e1d0'); blob(x - rx * 0.05, yy - ry * 0.08, rx * 0.12, ry * 0.12, 0, 'rgba(255,255,255,0.5)');
    // 大根（輪切り）
    [x, yy] = P(-0.55, 0.25); blob(x, yy, rx * 0.22, ry * 0.26, 0, '#f4f0e4'); ctx.strokeStyle = 'rgba(200,190,160,0.6)'; ctx.beginPath(); ctx.ellipse(x, yy, rx * 0.18, ry * 0.2, 0, 0, 7); ctx.stroke();
    // 金時人参（輪切り）
    [x, yy] = P(0.4, -0.48); blob(x, yy, rx * 0.14, ry * 0.18, 0, '#c8321c'); blob(x, yy, rx * 0.06, ry * 0.07, 0, '#df5a33');
    // 花かつお
    for (let i = 0; i < 16; i++) {
      [x, yy] = P(-0.32 + (hash2(i, 1, 9) - 0.5) * 0.35, -0.45 + (hash2(i, 2, 9) - 0.5) * 0.3);
      blob(x, yy, rx * 0.045, ry * 0.03, hash2(i, 3, 9) * 3, hash2(i, 4, 9) > 0.5 ? '#d9a08a' : '#c98a73');
    }
  } else {
    // 鶏肉
    let [x, yy] = P(-0.58, 0.15); blob(x, yy, rx * 0.16, ry * 0.2, 0.4, '#e8d6b6'); blob(x + rx * 0.03, yy + ry * 0.02, rx * 0.1, ry * 0.12, 0.3, '#d9c19a');
    [x, yy] = P(0.55, -0.32); blob(x, yy, rx * 0.15, ry * 0.18, -0.3, '#e8d6b6');
    // 小松菜
    [x, yy] = P(-0.35, -0.5);
    for (let i = 0; i < 4; i++) blob(x + i * rx * 0.05, yy + (i % 2) * ry * 0.05, rx * 0.16, ry * 0.12, -0.5 + i * 0.3, i % 2 ? '#3f7a2c' : '#2f6623');
    // かまぼこ（紅白）
    for (let i = 0; i < 2; i++) {
      [x, yy] = P(0.5 + i * 0.12, 0.25 + i * 0.06);
      ctx.fillStyle = '#d9466a'; ctx.beginPath(); ctx.ellipse(x, yy, rx * 0.16, ry * 0.13, 0.2, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fbf6f2'; ctx.beginPath(); ctx.ellipse(x, yy + 1, rx * 0.14, ry * 0.1, 0.2, Math.PI, 0); ctx.fill();
    }
    // 人参（ねじ梅）
    [x, yy] = P(-0.62, -0.12);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; blob(x + Math.cos(a) * rx * 0.05, yy + Math.sin(a) * ry * 0.05, rx * 0.05, ry * 0.05, 0, '#e0632a'); }
    // 三つ葉（結び）
    [x, yy] = P(0.12, -0.62);
    ctx.strokeStyle = '#6fa548'; ctx.lineWidth = Math.max(1, rx * 0.025);
    ctx.beginPath(); ctx.moveTo(x - rx * 0.2, yy + ry * 0.05); ctx.quadraticCurveTo(x, yy - ry * 0.15, x + rx * 0.15, yy); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x, yy - ry * 0.02, rx * 0.04, ry * 0.05, 0, 0, 7); ctx.stroke();
    for (let k = 0; k < 3; k++) blob(x + rx * 0.18 + k * rx * 0.03, yy - ry * 0.05 + (k - 1) * ry * 0.06, rx * 0.04, ry * 0.035, k - 1, '#5c9a38');
    // 柚子皮
    [x, yy] = P(-0.1, 0.55); blob(x, yy, rx * 0.06, ry * 0.03, 0.5, '#f2c12e');
  }
}
// 椀の中の餅本体
function drawMochiBody(style, pull) {
  const cx = sx(0), y = sy(0.004), w = 0.026 * cam.s;
  const ry = ellY(0.026) * cam.s;
  if (style === 'kansai') {
    blob(cx, y, w * 1.0, ry * 1.0, 0, '#f6f1e4');
    blob(cx - w * 0.3, y - ry * 0.35, w * 0.35, ry * 0.25, -0.3, 'rgba(255,255,255,0.65)');
  } else {
    // 焼いた角餅（ぷくっと膨らんだ焼き目）
    ctx.save(); ctx.translate(cx, y);
    const hw = w * 1.05, hh = ry * 0.95;
    ctx.beginPath();
    ctx.moveTo(-hw + 3, -hh); ctx.lineTo(hw - 3, -hh); ctx.quadraticCurveTo(hw, -hh, hw, -hh + 3);
    ctx.lineTo(hw, hh - 3); ctx.quadraticCurveTo(hw, hh, hw - 3, hh); ctx.lineTo(-hw + 3, hh); ctx.quadraticCurveTo(-hw, hh, -hw, hh - 3); ctx.lineTo(-hw, -hh + 3); ctx.quadraticCurveTo(-hw, -hh, -hw + 3, -hh);
    ctx.fillStyle = '#f3ead6'; ctx.fill();
    ctx.clip();
    for (let i = 0; i < 9; i++) blob((hash2(i, 1, 3) - 0.5) * hw * 1.6, (hash2(i, 2, 3) - 0.5) * hh * 1.6, hw * 0.25 * (0.5 + hash2(i, 3, 3)), hh * 0.22, hash2(i, 4, 3), `rgba(176,112,48,${0.25 + hash2(i, 5, 3) * 0.35})`);
    blob(-hw * 0.35, -hh * 0.4, hw * 0.4, hh * 0.25, -0.2, 'rgba(255,255,255,0.4)');
    ctx.restore();
  }
}
// 祝い箸（両細・柳）
function drawChopsticks(tx, ty, open, which) {
  const len = 0.24 * cam.s;
  if (len < 6) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(tx, ty, 2.2, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(tx, ty, 6 + Math.sin(now / 200) * 1.5, 0, 7); ctx.stroke();
    return;
  }
  const thick = 0.0075 * cam.s;
  for (let k = 0; k < 2; k++) {
    if (which !== undefined && which !== k) continue;
    const ang = -Math.PI / 2 + 0.62 + (k ? 0.07 + open : -0.02);
    // 奥の箸は少し上、手前の箸は餅に食い込む（先端は塊の中に隠れる）
    const t0 = which === 1 ? 0.045 : 0;
    const ox0 = tx + (k ? 1 : -1) * thick * 0.35, oy0 = ty + (k ? 0 : -thick * 0.3);
    const ox = ox0 + Math.cos(ang) * len * t0, oy = oy0 + Math.sin(ang) * len * t0;
    const ex = ox0 + Math.cos(ang) * len, ey = oy0 + Math.sin(ang) * len;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    ctx.beginPath();
    const pts = 12;
    const side = [];
    for (let i = 0; i <= pts; i++) {
      const t = t0 + (1 - t0) * i / pts; const w = thick * (0.22 + 0.78 * Math.sin(Math.PI * t) ** 0.6) / 2;
      side.push([ox0 + (ex - ox0) * t, oy0 + (ey - oy0) * t, w]);
    }
    side.forEach((p, i) => i ? ctx.lineTo(p[0] + nx * p[2], p[1] + ny * p[2]) : ctx.moveTo(p[0] + nx * p[2], p[1] + ny * p[2]));
    for (let i = side.length - 1; i >= 0; i--) { const p = side[i]; ctx.lineTo(p[0] - nx * p[2], p[1] - ny * p[2]); }
    const g = ctx.createLinearGradient(ox + nx * thick, oy + ny * thick, ox - nx * thick, oy - ny * thick);
    g.addColorStop(0, '#fff9ea'); g.addColorStop(0.5, '#efe1c2'); g.addColorStop(1, '#c9b48a');
    ctx.fillStyle = g; ctx.fill();
  }
}
