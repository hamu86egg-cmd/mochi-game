'use strict';
// ===== 音（すべてWeb Audioで合成） =====
const Snd = {
  ac: null, master: null, stretch: null, muted: false,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ac = new AC();
    this.master = this.ac.createGain(); this.master.gain.value = 0.9;
    const comp = this.ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(this.ac.destination);
    // 残響（短いホール）
    this.rev = this.ac.createConvolver();
    const len = this.ac.sampleRate * 2.2, ir = this.ac.createBuffer(2, len, this.ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    this.rev.buffer = ir; this.revGain = this.ac.createGain(); this.revGain.gain.value = 0.22;
    this.rev.connect(this.revGain); this.revGain.connect(this.master);
    // ノイズ
    const nb = this.ac.createBuffer(1, this.ac.sampleRate * 2, this.ac.sampleRate), nd = nb.getChannelData(0);
    let last = 0; for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; nd[i] = last * 3.5; }
    this.noise = nb;
    const wb = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate), wd = wb.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = wb;
    this.setupStretch();
  },
  out(node, wet = 0.3) { node.connect(this.master); if (wet > 0) { const g = this.ac.createGain(); g.gain.value = wet; node.connect(g); g.connect(this.rev); } },
  // 箸が漆のお椀に当たる「カチッ」
  kachi(vol = 1) {
    if (!this.ac) return; const t = this.ac.currentTime;
    [2300, 3710, 5260].forEach((f, i) => {
      const o = this.ac.createOscillator(), g = this.ac.createGain();
      o.type = 'sine'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.02);
      g.gain.setValueAtTime(0.22 * vol / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06 + 0.05 / (i + 1));
      o.connect(g); this.out(g, 0.15); o.start(t); o.stop(t + 0.2);
    });
    const n = this.ac.createBufferSource(); n.buffer = this.white;
    const bp = this.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 2;
    const g = this.ac.createGain(); g.gain.setValueAtTime(0.35 * vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
    n.connect(bp); bp.connect(g); this.out(g, 0.1); n.start(t); n.stop(t + 0.05);
  },
  // 伸びている間の「むにー」
  setupStretch() {
    const ac = this.ac;
    const src = ac.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3.5; bp.frequency.value = 500;
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = 120;
    const lfo = ac.createOscillator(); lfo.frequency.value = 7; const lfoG = ac.createGain(); lfoG.gain.value = 0;
    lfo.connect(lfoG);
    const og = ac.createGain(); og.gain.value = 0.0;
    const ng = ac.createGain(); ng.gain.value = 0.0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const trem = ac.createGain(); trem.gain.value = 1; lfoG.connect(trem.gain);
    src.connect(bp); bp.connect(ng); ng.connect(trem);
    o.connect(lp); lp.connect(og); og.connect(trem);
    this.out(trem, 0.05);
    src.start(); o.start(); lfo.start();
    this.stretch = { bp, o, og, ng, lfo, lfoG };
  },
  setStretch(speed, danger) { // speed 0..2, danger 0..1
    if (!this.ac || !this.stretch) return; const t = this.ac.currentTime, s = this.stretch;
    const a = Math.min(1, speed * 1.2);
    s.ng.gain.setTargetAtTime(a * 0.32, t, 0.05);
    s.og.gain.setTargetAtTime(a * 0.07, t, 0.05);
    s.bp.frequency.setTargetAtTime(300 + speed * 700 + danger * 900, t, 0.05);
    s.o.frequency.setTargetAtTime(85 + speed * 90 + danger * 60, t, 0.06);
    s.lfo.frequency.setTargetAtTime(6 + danger * 18, t, 0.05);
    s.lfoG.gain.setTargetAtTime(danger * 0.8, t, 0.05);
  },
  // 切れる「プツン」
  putsun() {
    if (!this.ac) return; const t = this.ac.currentTime;
    this.setStretch(0, 0);
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1100, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.09);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); this.out(g, 0.2); o.start(t); o.stop(t + 0.2);
    const n = this.ac.createBufferSource(); n.buffer = this.white;
    const hp = this.ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000;
    const g2 = this.ac.createGain(); g2.gain.setValueAtTime(0.3, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(hp); hp.connect(g2); this.out(g2, 0.1); n.start(t); n.stop(t + 0.05);
    // 少し寂しい余韻（箏ふうの下降）
    this.koto(587.3, t + 0.35, 0.18); this.koto(466.2, t + 0.62, 0.16);
  },
  // 箏（カープラス・ストロング）
  koto(freq, when, vol = 0.25) {
    if (!this.ac) return; const ac = this.ac, sr = ac.sampleRate;
    const dur = 2.2, N = Math.floor(sr * dur), buf = ac.createBuffer(1, N, sr), d = buf.getChannelData(0);
    const period = Math.round(sr / freq); const line = new Float32Array(period);
    for (let i = 0; i < period; i++) line[i] = (Math.random() * 2 - 1) * (i < period * 0.35 ? 1 : 0.4);
    let idx = 0, prev = 0;
    for (let i = 0; i < N; i++) {
      const cur = line[idx]; const nxt = line[(idx + 1) % period];
      const v = 0.4985 * (cur + nxt) + 0.0015 * prev; prev = cur;
      line[idx] = v; d[i] = cur * Math.min(1, i / 30); idx = (idx + 1) % period;
    }
    const s = ac.createBufferSource(); s.buffer = buf;
    const bp = ac.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = freq * 3; bp.gain.value = 6;
    const g = ac.createGain(); g.gain.value = vol;
    s.connect(bp); bp.connect(g); this.out(g, 0.35); s.start(when || ac.currentTime);
  },
  // 景色が変わったとき（都節音階で少しずつ上がる）
  scene(level) {
    if (!this.ac) return;
    const scale = [293.7, 311.1, 392.0, 440.0, 466.2]; // D Eb G A Bb
    const i = level % 5, oct = Math.floor(level / 5);
    const f = scale[i] * Math.pow(2, oct * 0.5);
    const t = this.ac.currentTime;
    this.koto(f, t, 0.22); this.koto(f * 1.5, t + 0.07, 0.12);
  },
  // 鐘（梵鐘ふう：非整数倍音とうなり）
  bell() {
    if (!this.ac) return; const t = this.ac.currentTime;
    const base = 98;
    [[1, 0.5, 9], [2.0, 0.28, 6], [2.76, 0.2, 5], [3.97, 0.12, 3.5], [5.4, 0.07, 2.5], [1.003, 0.4, 9]].forEach(([m, a, dec]) => {
      const o = this.ac.createOscillator(), g = this.ac.createGain();
      o.frequency.value = base * m; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a * 0.7, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g); this.out(g, 0.5); o.start(t); o.stop(t + dec + 0.1);
    });
    const n = this.ac.createBufferSource(); n.buffer = this.noise;
    const lp = this.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const g = this.ac.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    n.connect(lp); lp.connect(g); this.out(g, 0.4); n.start(t); n.stop(t + 0.4);
    [587.3, 698.5, 784, 880, 1174.7].forEach((f, i) => this.koto(f, t + 1.2 + i * 0.13, 0.14));
  },
  pon() {
    if (!this.ac) return; const t = this.ac.currentTime;
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.frequency.setValueAtTime(660, t); o.frequency.exponentialRampToValueAtTime(330, t + 0.15);
    g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); this.out(g, 0.3); o.start(t); o.stop(t + 0.35);
  },
  drip() {
    if (!this.ac) return; const t = this.ac.currentTime;
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    const f = 900 + Math.random() * 500;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.05);
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g); this.out(g, 0.2); o.start(t); o.stop(t + 0.1);
  },
  // 板に当たって「ぐっ」とこらえる鈍い音
  thud(power = 1) {
    if (!this.ac) return; const t = this.ac.currentTime;
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    g.gain.setValueAtTime(0.45 * power, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); this.out(g, 0.15); o.start(t); o.stop(t + 0.2);
    // きしむ音
    const n = this.ac.createBufferSource(); n.buffer = this.white;
    const bp = this.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(600, t); bp.frequency.linearRampToValueAtTime(1400, t + 0.12); bp.Q.value = 8;
    const g2 = this.ac.createGain(); g2.gain.setValueAtTime(0.0001, t); g2.gain.linearRampToValueAtTime(0.25, t + 0.08); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    n.connect(bp); bp.connect(g2); this.out(g2, 0.1); n.start(t); n.stop(t + 0.16);
  },
  // 突き破る「バキッ」：低い衝撃・板が裂ける音・破片
  crash(kind = 'ceil', power = 1) {
    if (!this.ac) return; const t = this.ac.currentTime, ac = this.ac;
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(85, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.35);
    g.gain.setValueAtTime(0.9 * power, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g); this.out(g, 0.35); o.start(t); o.stop(t + 0.5);
    const n = ac.createBufferSource(); n.buffer = this.white;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.4);
    const g2 = ac.createGain(); g2.gain.setValueAtTime(0.7 * power, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    n.connect(lp); lp.connect(g2); this.out(g2, 0.4); n.start(t); n.stop(t + 0.55);
    // 木が裂ける細かいパチパチ
    for (let i = 0; i < 9; i++) {
      const w = t + 0.01 + Math.random() * 0.12;
      const s = ac.createBufferSource(); s.buffer = this.white;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 3500; bp.Q.value = 6;
      const gg = ac.createGain(); gg.gain.setValueAtTime(0.35, w); gg.gain.exponentialRampToValueAtTime(0.0001, w + 0.025);
      s.connect(bp); bp.connect(gg); this.out(gg, 0.2); s.start(w); s.stop(w + 0.04);
    }
    // 落ちてくる破片
    for (let i = 0; i < (kind === 'roof' ? 10 : 6); i++) setTimeout(() => this.clatter(kind === 'roof' ? 0.5 : 0.3, kind), 250 + Math.random() * 900);
  },
  clatter(vol = 0.3, kind = 'ceil') {
    if (!this.ac) return; const t = this.ac.currentTime;
    const f = kind === 'roof' ? 1800 + Math.random() * 1500 : 700 + Math.random() * 900;
    [1, 2.4, 3.9].forEach((m, i) => {
      const o = this.ac.createOscillator(), g = this.ac.createGain();
      o.frequency.value = f * m; g.gain.setValueAtTime(vol * 0.18 / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + (kind === 'roof' ? 0.08 : 0.02));
      o.connect(g); this.out(g, 0.2); o.start(t); o.stop(t + 0.15);
    });
  },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; },
};
