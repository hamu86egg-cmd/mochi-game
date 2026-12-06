'use strict';
// ===== ノイズ =====
function hash2(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s, wrap) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = wrap || 1e9;
  const x0 = ((xi % w) + w) % w, x1 = (((xi + 1) % w) + w) % w;
  const a = hash2(x0, yi, s), b = hash2(x1, yi, s), c = hash2(x0, yi + 1, s), d = hash2(x1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s, oct, wrap) {
  let f = 0, amp = 0.5, fr = 1;
  for (let i = 0; i < oct; i++) { f += amp * vnoise(x * fr, y * fr, s + i * 17, wrap ? wrap * fr : 0); amp *= 0.5; fr *= 2; }
  return f;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ===== 地球テクスチャ（正距円筒 経度0..360） =====
const EW = 1024, EH = 512;
let earthTex = null, cloudTex = null;
function buildEarth() {
  const c = document.createElement('canvas'); c.width = EW; c.height = EH;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, EW, EH);
  const P = (lon, lat) => [((lon % 360) + 360) % 360 / 360 * EW, (90 - lat) / 180 * EH];
  g.fillStyle = '#fff';
  for (const poly of LANDS) {
    g.beginPath();
    let prevX = null;
    poly.forEach((p, i) => {
      let [x, y] = P(p[0], p[1]);
      if (prevX !== null && Math.abs(x - prevX) > EW / 2) x += x < prevX ? EW : -EW;
      prevX = x;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.closePath(); g.fill();
  }
  // 南極
  g.beginPath(); g.moveTo(0, EH);
  for (let x = 0; x <= EW; x += 8) g.lineTo(x, (90 + 67 + 3 * Math.sin(x * 0.03) + 2 * Math.sin(x * 0.11)) / 180 * EH);
  g.lineTo(EW, EH); g.fill();
  const mask = g.getImageData(0, 0, EW, EH).data;
  // 海岸の浅瀬用ぼかし
  const c2 = document.createElement('canvas'); c2.width = EW; c2.height = EH;
  const g2 = c2.getContext('2d'); g2.filter = 'blur(3px)'; g2.drawImage(c, 0, 0);
  const near = g2.getImageData(0, 0, EW, EH).data;
  const out = new Uint8ClampedArray(EW * EH * 3);
  for (let y = 0; y < EH; y++) {
    const lat = 90 - (y + 0.5) / EH * 180;
    for (let x = 0; x < EW; x++) {
      const lon = (x + 0.5) / EW * 360;
      const i = (y * EW + x), m = mask[i * 4] / 255, nr = near[i * 4] / 255;
      const n = fbm(x / 32, y / 32, 3, 5, EW / 32);
      let r, gg, b;
      if (m > 0.5) {
        // 植生・乾燥・雪（1月）
        const al = Math.abs(lat);
        let veg = [62, 92, 44];
        if (al < 15) veg = [38, 78, 34];
        const dry = (lon > 118 && lon < 146 && lat < -19 && lat > -33) ? 1 : (lon > 60 && lon < 118 && lat > 36 && lat < 48) ? 0.9 : (lon > 50 && lon < 75 && lat > 22 && lat < 40) ? 1 : (lon > 78 && lon < 100 && lat > 28 && lat < 37) ? 0.6 : 0;
        const desert = [176, 140, 96];
        r = lerp(veg[0], desert[0], dry); gg = lerp(veg[1], desert[1], dry); b = lerp(veg[2], desert[2], dry);
        r *= 0.8 + n * 0.45; gg *= 0.8 + n * 0.45; b *= 0.8 + n * 0.45;
        // 冬の北半球の積雪（シベリア・北海道・日本海側の山）
        let snow = smooth(44, 54, lat + (n - 0.5) * 10);
        if (lon > 78 && lon < 100 && lat > 28 && lat < 37) snow = Math.max(snow, 0.55 * smooth(0.4, 0.7, n));
        if (lon > 135.5 && lon < 141 && lat > 35.3 && lat < 41) snow = Math.max(snow, 0.7 * smooth(0.45, 0.6, n));
        if (lat < -62) snow = 1;
        r = lerp(r, 236, snow); gg = lerp(gg, 240, snow); b = lerp(b, 245, snow);
      } else {
        const sh = smooth(0.05, 0.7, nr);
        r = lerp(8, 24, sh) + n * 6; gg = lerp(30, 88, sh) + n * 8; b = lerp(78, 128, sh) + n * 10;
      }
      out[i * 3] = r; out[i * 3 + 1] = gg; out[i * 3 + 2] = b;
    }
  }
  earthTex = { data: out, mask };
  // 雲（冬型の筋状雲：日本海、北太平洋の低気圧、熱帯収束帯）
  const cl = new Uint8ClampedArray(EW * EH);
  for (let y = 0; y < EH; y++) {
    const lat = 90 - (y + 0.5) / EH * 180;
    for (let x = 0; x < EW; x++) {
      const lon = (x + 0.5) / EW * 360;
      let base = fbm(x / 64, y / 40, 11, 6, EW / 64);
      let cov = 0.56;
      if (Math.abs(lat + 5) < 10) cov -= 0.07;                        // 熱帯収束帯（1月は南寄り）
      if (lat > 38 && lat < 60 && lon > 155 && lon < 215) cov -= 0.1; // 北太平洋の低気圧
      if (Math.abs(lat - 22) < 8) cov += 0.08;                         // 亜熱帯高気圧で晴れ
      if (lon > 139.3 && lon < 146 && lat > 31 && lat < 37.2) cov += 0.25; // 太平洋側は冬晴れ
      let v = smooth(cov, cov + 0.22, base);
      // 日本海の筋状雲（北西→南東）
      if (lon > 128 && lon < 141 && lat > 34.5 && lat < 44) {
        const u = (lon - 128) * 0.7 + (lat - 34.5) * 0.7, w = (lon - 128) * 0.7 - (lat - 34.5) * 0.7;
        const streak = Math.pow(Math.abs(Math.sin(w * 5.2 + fbm(u, w, 5, 3) * 2)), 6) * smooth(0, 3, u);
        const land = earthTex.mask[(y * EW + x) * 4] > 128 ? 0.15 : 1;
        v = Math.max(v, streak * 0.85 * land);
      }
      cl[y * EW + x] = v * 255;
    }
  }
  cloudTex = cl;
}

// ===== 月テクスチャ（月面座標） =====
const MW = 512, MH = 256;
let moonTex = null;
function buildMoon() {
  const t = new Float32Array(MW * MH);
  const crater = [];
  for (let i = 0; i < 170; i++) crater.push([Math.asin(hash2(i, 1, 9) * 2 - 1) * 180 / Math.PI, hash2(i, 2, 9) * 360 - 180, 0.3 + Math.pow(hash2(i, 3, 9), 4) * 3.2]);
  crater.push([-43.3, -11.2, 1.2, 1], [9.6, -20.1, 1.3, 1], [-8, -38, 0.8, 1]); // ティコ, コペルニクス, ケプラー付近
  for (let y = 0; y < MH; y++) {
    const lat = 90 - (y + 0.5) / MH * 180;
    for (let x = 0; x < MW; x++) {
      const lon = (x + 0.5) / MW * 360 - 180;
      const n = fbm(x / 16, y / 16, 21, 6, MW / 16);
      let v = 0.74 + (n - 0.5) * 0.25;
      let mare = 0;
      for (const [mla, mlo, mr, k] of MARIA) {
        const d = angDist(lat, lon, mla, mlo);
        const edge = mr * (0.72 + 0.6 * fbm(x / 8, y / 8, (mla * 7) | 0, 4, MW / 8));
        mare = Math.max(mare, k * (1 - smooth(edge * 0.55, edge * 1.05, d)));
      }
      v = lerp(v, 0.4 + n * 0.14, mare);
      for (const [cla, clo, cr, ray] of crater) {
        const d = angDist(lat, lon, cla, clo);
        if (d < cr * 1.3) {
          const q = d / cr;
          v += q < 0.8 ? -0.05 * (1 - q) : q < 1.05 ? 0.05 : 0;
        }
        if (ray && d < 30) { // 光条
          const ang = Math.atan2(lat - cla, lon - clo);
          v += 0.05 * Math.pow(Math.abs(Math.sin(ang * 9 + 1)), 20) * (1 - d / 30) * (1 - mare * 0.5);
        }
      }
      t[y * MW + x] = clamp(v, 0.15, 1);
    }
  }
  moonTex = t;
}
function angDist(la1, lo1, la2, lo2) {
  const r = Math.PI / 180;
  const c = Math.sin(la1 * r) * Math.sin(la2 * r) + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.cos((lo1 - lo2) * r);
  return Math.acos(clamp(c, -1, 1)) / r;
}

// ===== 球の描画（地球） =====
// 東京 35.68N, 139.77E。太陽: 2027-01-01 8:00JST の直下点 ≒ 南緯23.0°, 東経195.8°
const DEG = Math.PI / 180;
function ecef(lat, lon) { return [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)]; }
const TOKYO = ecef(35.68, 139.77);
const SUN = ecef(-23.0, 195.8);
const T_EAST = (() => { const l = 139.77 * DEG; return [-Math.sin(l), Math.cos(l), 0]; })();
const T_NORTH = (() => { const a = 35.68 * DEG, l = 139.77 * DEG; return [-Math.sin(a) * Math.cos(l), -Math.sin(a) * Math.sin(l), Math.cos(a)]; })();
function globeBasis(theta) {
  const s = Math.sin(theta), c = Math.cos(theta);
  const ey = [0, 1, 2].map(i => s * TOKYO[i] + c * T_NORTH[i]);
  const ez = [0, 1, 2].map(i => c * TOKYO[i] - s * T_NORTH[i]);
  return { ex: T_EAST, ey, ez };
}
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let globeCanvas = null, globeCtx = null, globeImg = null, globeKey = '';
function renderGlobe(size, theta, t) {
  size = Math.max(16, Math.min(560, Math.round(size)));
  const key = size + '|' + theta.toFixed(3) + '|' + Math.round(t * 2);
  if (key === globeKey) return globeCanvas;
  globeKey = key;
  if (!globeCanvas || globeCanvas.width !== size) {
    globeCanvas = document.createElement('canvas'); globeCanvas.width = globeCanvas.height = size;
    globeCtx = globeCanvas.getContext('2d'); globeImg = globeCtx.createImageData(size, size);
  }
  const { ex, ey, ez } = globeBasis(theta);
  const d = globeImg.data, half = size / 2;
  const sEx = dot3(SUN, ex), sEy = dot3(SUN, ey), sEz = dot3(SUN, ez);
  // ハーフベクトル（視線 +z）
  let hx = sEx, hy = sEy, hz = sEz + 1; const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
  const cloudShift = t * 0.02;
  for (let py = 0; py < size; py++) {
    const v = (half - py - 0.5) / half;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5 - half) / half;
      const rr = u * u + v * v;
      const o = (py * size + px) * 4;
      if (rr > 1) { d[o + 3] = 0; continue; }
      const z = Math.sqrt(1 - rr);
      const X = u * ex[0] + v * ey[0] + z * ez[0];
      const Y = u * ex[1] + v * ey[1] + z * ez[1];
      const Z = u * ex[2] + v * ey[2] + z * ez[2];
      const lat = Math.asin(clamp(Z, -1, 1)) / DEG;
      let lon = Math.atan2(Y, X) / DEG; if (lon < 0) lon += 360;
      const tx = Math.min(EW - 1, (lon / 360 * EW) | 0), ty = Math.min(EH - 1, ((90 - lat) / 180 * EH) | 0);
      const ti = ty * EW + tx;
      let r = earthTex.data[ti * 3], g = earthTex.data[ti * 3 + 1], b = earthTex.data[ti * 3 + 2];
      const fx = (lon / 360 * EW + cloudShift * EW) % EW, fy = Math.min(EH - 1.001, (90 - lat) / 180 * EH);
      const cx0 = fx | 0, cy0 = fy | 0, cx1 = (cx0 + 1) % EW, ax = fx - cx0, ay = fy - cy0;
      const cv = ((cloudTex[cy0 * EW + cx0] * (1 - ax) + cloudTex[cy0 * EW + cx1] * ax) * (1 - ay) + (cloudTex[(cy0 + 1) * EW + cx0] * (1 - ax) + cloudTex[(cy0 + 1) * EW + cx1] * ax) * ay) / 255;
      r = lerp(r, 245, cv * 0.92); g = lerp(g, 247, cv * 0.92); b = lerp(b, 250, cv * 0.92);
      const ndl = u * sEx + v * sEy + z * sEz;
      const day = smooth(-0.12, 0.25, ndl);
      const lit = 0.07 + 0.95 * Math.pow(Math.max(0, ndl), 0.7) + 0.12 * day;
      r *= lit; g *= lit; b *= lit;
      const isSea = earthTex.mask[ti * 4] < 128;
      if (isSea && cv < 0.4) {
        const sp = Math.pow(Math.max(0, u * hx + v * hy + z * hz), 70) * (1 - cv) * day;
        r += sp * 200; g += sp * 190; b += sp * 170;
      }
      // 大気の青み（縁ほど強い）
      const rim = Math.pow(1 - z, 2.2) * (0.25 + 0.75 * day);
      r = lerp(r, 110, rim * 0.6); g = lerp(g, 165, rim * 0.6); b = lerp(b, 255, rim * 0.75);
      // 夜側の街明かり（陸のみ・少し）
      if (!isSea && day < 0.2) {
        const city = Math.pow(fbmCache(tx, ty), 6) * (1 - day * 5);
        r += city * 230; g += city * 170; b += city * 80;
      }
      d[o] = r; d[o + 1] = g; d[o + 2] = b;
      d[o + 3] = rr > 0.985 ? (1 - rr) / 0.015 * 255 : 255;
    }
  }
  globeCtx.putImageData(globeImg, 0, 0);
  return globeCanvas;
}
let _cityCache = null;
function fbmCache(x, y) {
  if (!_cityCache) { _cityCache = new Float32Array(EW * EH); for (let j = 0; j < EH; j++) for (let i = 0; i < EW; i++) _cityCache[j * EW + i] = fbm(i / 3, j / 3, 77, 2); }
  return _cityCache[y * EW + x];
}

// ===== 球の描画（月） =====
// 2027-01-01 朝：月齢約22.6、輝面比約42%（下弦前後）。北半球から見て左側が明るい
const MOON_PHASE = 99.7 * DEG;
let moonCanvas = null, moonKey = '';
function renderMoon(size, earthshine) {
  size = Math.max(8, Math.min(640, Math.round(size)));
  const key = size + '|' + earthshine.toFixed(2);
  if (key === moonKey) return moonCanvas;
  moonKey = key;
  moonCanvas = document.createElement('canvas'); moonCanvas.width = moonCanvas.height = size;
  const g = moonCanvas.getContext('2d'); const img = g.createImageData(size, size); const d = img.data;
  const half = size / 2;
  const S = [-Math.sin(MOON_PHASE), 0.05, Math.cos(MOON_PHASE)];
  for (let py = 0; py < size; py++) {
    const v = (half - py - 0.5) / half;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5 - half) / half;
      const rr = u * u + v * v, o = (py * size + px) * 4;
      if (rr > 1) { d[o + 3] = 0; continue; }
      const z = Math.sqrt(1 - rr);
      const lat = Math.asin(v) / DEG, lon = Math.atan2(u, z) / DEG;
      const tx = Math.min(MW - 1, ((lon + 180) / 360 * MW) | 0), ty = Math.min(MH - 1, ((90 - lat) / 180 * MH) | 0);
      const alb = moonTex[ty * MW + tx];
      const ndl = u * S[0] + v * S[1] + z * S[2];
      // ルナー・ランベルト的な、縁が暗くなりにくい反射
      const lit = ndl > 0 ? ndl / (ndl + z * 0.6 + 0.05) * 1.5 : 0;
      const es = earthshine * (0.5 + 0.5 * z);
      const val = alb * Math.max(lit, 0) + alb * es;
      d[o] = clamp(val * 255 * 1.02, 0, 255); d[o + 1] = clamp(val * 250, 0, 255); d[o + 2] = clamp(val * 240 + es * 30, 0, 255);
      d[o + 3] = rr > 0.98 ? (1 - rr) / 0.02 * 255 : 255;
    }
  }
  g.putImageData(img, 0, 0);
  return moonCanvas;
}
// 月面座標 → 円盤上の位置（-1..1）
function moonProj(lat, lon) { return [Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG), Math.cos(lat * DEG) * Math.cos(lon * DEG)]; }
