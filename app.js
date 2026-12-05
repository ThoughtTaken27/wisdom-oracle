import { QUOTES } from './quotes.js';

/* =========================================================================
   Wisdom Oracle: holographic scratch cards
   ========================================================================= */

const $ = (s) => document.querySelector(s);
const clamp = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const DPR = Math.min(window.devicePixelRatio || 1, 3);
const N = QUOTES.length;
const THRESHOLD = 0.46;
const BRUSH = 21;

function roman(n) {
  const map = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of map) while (n >= v) { s += r; n -= v; }
  return s;
}

/* ---------------- state ---------------- */
const KEY = 'wisdom-oracle.v1';
function shuffled(exclude) {
  const a = [];
  for (let i = 0; i < N; i++) if (i !== exclude) a.push(i);
  for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function loadState() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!s || typeof s !== 'object') s = {};
  const valid = (i) => Number.isInteger(i) && i >= 0 && i < N;
  s.collected = Array.isArray(s.collected) ? [...new Set(s.collected.filter(valid))] : [];
  if (!valid(s.current)) { s.deck = shuffled(); s.current = s.deck.shift(); s.revealed = false; }
  s.deck = Array.isArray(s.deck) ? s.deck.filter((i) => valid(i) && i !== s.current) : shuffled(s.current);
  s.revealed = !!s.revealed;
  s.sound = s.sound !== false;
  return s;
}
const state = loadState();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

/* ---------------- elements ---------------- */
const el = {
  slot: $('#slot'), card: $('#card'), face: $('#face'), foil: $('#foil'),
  num: $('#num'), quote: $('#quote'), author: $('#author'), source: $('#source'),
  hint: $('#hint'), draw: $('#draw'), share: $('#share'), open: $('#openCollection'),
  sound: $('#sound'), install: $('#install'), date: $('#date'), toast: $('#toast'),
  sheet: $('#sheet'), sheetHead: $('#sheetHead'), list: $('#list'), sheetCount: $('#sheetCount'),
  scrim: $('#scrim'), closeSheet: $('#closeSheet'),
};

el.date.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

/* ---------------- sound (synthesized, no files) ---------------- */
const Sound = {
  ctx: null, on: state.sound,
  ensure() {
    if (!this.on) return false;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ctx = (this.ctx = new AC());
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = last * 0.4 + w * 0.6; d[i] = last; }
      this.noiseBuf = buf;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = (this.bp = ctx.createBiquadFilter()); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.9;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const g = (this.sg = ctx.createGain()); g.gain.value = 0;
      this.master = ctx.createGain(); this.master.gain.value = 0.9;
      src.connect(hp).connect(bp).connect(g).connect(this.master).connect(ctx.destination);
      src.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  },
  scratch(speed) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    this.sg.gain.setTargetAtTime(Math.min(0.22, 0.03 + speed * 0.09), t, 0.025);
    this.bp.frequency.setTargetAtTime(1700 + Math.min(speed, 3) * 900, t, 0.05);
  },
  scratchStop() { if (this.ctx) this.sg.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04); },
  chime() {
    if (!this.ensure()) return;
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    // soft air whoosh
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
    lp.frequency.setValueAtTime(400, t0); lp.frequency.exponentialRampToValueAtTime(5200, t0 + 0.35); lp.frequency.exponentialRampToValueAtTime(600, t0 + 1.1);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t0); ng.gain.exponentialRampToValueAtTime(0.11, t0 + 0.12); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
    n.connect(lp).connect(ng).connect(this.master); n.start(t0); n.stop(t0 + 1.3);
    // bell partials, an open fifth up into the octave
    [[659.25, 0], [987.77, 0.07], [1318.5, 0.14], [1975.5, 0.21]].forEach(([f, d], i) => {
      [1, 2.76].forEach((mult, k) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mult;
        const g = ctx.createGain(); const peak = (k ? 0.018 : 0.07) * (1 - i * 0.12);
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(peak, t0 + d + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + (k ? 0.6 : 2.2));
        o.connect(g).connect(this.master); o.start(t0 + d); o.stop(t0 + d + 2.4);
      });
    });
  },
  thump() {
    if (!this.ctx || !this.on || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t0); o.frequency.exponentialRampToValueAtTime(55, t0 + 0.18);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
    o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + 0.3);
  },
  tick() {
    if (!this.ctx || !this.on || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3800 + Math.random() * 900; hp.Q.value = 2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.035);
    n.connect(hp).connect(g).connect(this.master); n.start(t0, Math.random()); n.stop(t0 + 0.05);
  },
  swish() {
    if (!this.ensure()) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(900, t0); bp.frequency.exponentialRampToValueAtTime(3200, t0 + 0.25);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.32);
    n.connect(bp).connect(g).connect(this.master); n.start(t0); n.stop(t0 + 0.4);
  },
};
function syncSoundBtn() {
  el.sound.setAttribute('aria-pressed', String(Sound.on));
  el.sound.setAttribute('aria-label', Sound.on ? 'Turn sound off' : 'Turn sound on');
}
syncSoundBtn();
el.sound.addEventListener('click', () => {
  Sound.on = state.sound = !Sound.on; save(); syncSoundBtn();
  if (!Sound.on) Sound.scratchStop();
  toast(Sound.on ? 'Sound on' : 'Sound off');
});

const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

/* ---------------- engraving helpers ---------------- */
function rosette(x, cx, cy, a, b, count, lw, dark, light) {
  for (const [col, off] of [[dark, 0.7], [light, 0]]) {
    x.strokeStyle = col; x.lineWidth = lw;
    for (let j = 0; j < count; j++) {
      const ang = (j / count) * Math.PI * 2;
      x.beginPath();
      x.arc(cx + Math.cos(ang) * b + off, cy + Math.sin(ang) * b + off, a, 0, Math.PI * 2);
      x.stroke();
    }
  }
}
function waveBand(x, w, h, inset, amp, waves, lines, col) {
  x.strokeStyle = col; x.lineWidth = 0.6;
  const perim = (t) => {
    // walk a rectangle inset from the edges, t in 0..1
    const W = w - inset * 2, H = h - inset * 2, P = 2 * (W + H); let d = t * P;
    if (d < W) return [inset + d, inset, 0, -1];
    d -= W; if (d < H) return [w - inset, inset + d, 1, 0];
    d -= H; if (d < W) return [w - inset - d, h - inset, 0, 1];
    d -= W; return [inset, h - inset - d, -1, 0];
  };
  for (let l = 0; l < lines; l++) {
    x.beginPath();
    for (let i = 0; i <= 900; i++) {
      const t = i / 900; const [px, py, nx, ny] = perim(t);
      const o = Math.sin(t * Math.PI * 2 * waves + l * 0.9) * amp;
      const X = px - nx * o, Y = py - ny * o;
      i ? x.lineTo(X, Y) : x.moveTo(X, Y);
    }
    x.stroke();
  }
}
function engraveText(x, text, cx, cy, dark, light) {
  x.fillStyle = dark; x.fillText(text, cx + 0.8, cy + 0.9);
  x.fillStyle = light; x.fillText(text, cx, cy);
}
function star(x, cx, cy, R, r, points) {
  x.beginPath();
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r : R;
    const X = cx + Math.cos(a) * rr, Y = cy + Math.sin(a) * rr;
    i ? x.lineTo(X, Y) : x.moveTo(X, Y);
  }
  x.closePath();
}

/* ---------------- the foil ---------------- */
const GOLD = ['#3f2a0c', '#8f6a2a', '#e6c97f', '#9c7630', '#f4dfa2', '#7a5a1f', '#c9a457', '#4a3410'];
const FLAKE = ['#f6e2a6', '#e5c374', '#c49a48', '#8f6a2a', '#fff1c9', '#b9e8db', '#efc0d6'];

class Foil {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.tex = document.createElement('canvas');
    this.holo = document.createElement('canvas');
    this.mask = document.createElement('canvas'); this.mctx = this.mask.getContext('2d');
    this.probe = document.createElement('canvas'); this.probe.width = 50; this.probe.height = 70;
    this.pctx = this.probe.getContext('2d', { willReadFrequently: true });
    this.tilt = { x: 0, y: 0 }; this.w = 0; this.h = 0; this.dirty = true; this.numeral = 'I';
  }
  resize() {
    const w = this.c.offsetWidth, h = this.c.offsetHeight;
    if (!w || !h || (w === this.w && h === this.h)) return false;
    let old = null;
    if (this.w) { old = document.createElement('canvas'); old.width = this.mask.width; old.height = this.mask.height; old.getContext('2d').drawImage(this.mask, 0, 0); }
    this.w = w; this.h = h;
    for (const cv of [this.c, this.tex, this.mask]) { cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); }
    this.mctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (old) this.mctx.drawImage(old, 0, 0, w, h);
    this.paint(); this.paintHolo();
    this.dirty = true;
    return true;
  }
  paint() {
    const { w, h } = this; const x = this.tex.getContext('2d');
    x.setTransform(DPR, 0, 0, DPR, 0, 0); x.clearRect(0, 0, w, h);
    x.save();
    x.beginPath(); x.roundRect(0, 0, w, h, 22); x.clip();
    // metal
    const g = x.createLinearGradient(0, 0, w * 0.9, h);
    const shift = rand(-0.06, 0.06);
    GOLD.forEach((c, i) => g.addColorStop(clamp(i / (GOLD.length - 1) + (i && i < GOLD.length - 1 ? shift : 0), 0, 1), c));
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    // brushed grain
    x.save(); x.translate(w / 2, h / 2); x.rotate(-0.28);
    for (let i = 0; i < 520; i++) {
      const y = rand(-h, h); x.strokeStyle = Math.random() < 0.5 ? `rgba(255,246,220,${rand(0.03, 0.09)})` : `rgba(40,25,5,${rand(0.03, 0.08)})`;
      x.lineWidth = rand(0.4, 0.9); x.beginPath(); x.moveTo(-w * 1.2, y); x.lineTo(w * 1.2, y + rand(-2, 2)); x.stroke();
    }
    // light bands
    for (let i = 0; i < 4; i++) {
      const bx = rand(-w * 0.9, w * 0.7), bw = rand(18, 90);
      const lg = x.createLinearGradient(bx, 0, bx + bw, 0);
      lg.addColorStop(0, 'rgba(255,250,230,0)'); lg.addColorStop(0.5, `rgba(255,250,230,${rand(0.06, 0.14)})`); lg.addColorStop(1, 'rgba(255,250,230,0)');
      x.fillStyle = lg; x.fillRect(bx, -h, bw, h * 2);
    }
    x.restore();
    // guilloche
    const cx = w / 2, cy = h * 0.47, m = Math.min(w, h);
    const dark = 'rgba(58,38,8,0.34)', light = 'rgba(255,244,210,0.42)';
    rosette(x, cx, cy, m * 0.25, m * 0.2, 60, 0.55, dark, light);
    rosette(x, cx, cy, m * 0.13, m * 0.11, 36, 0.5, dark, light);
    waveBand(x, w, h, 17, 2.2, 46, 3, 'rgba(70,46,10,0.38)');
    waveBand(x, w, h, 17.6, 2.2, 46, 3, 'rgba(255,240,200,0.3)');
    // frames
    for (const [ins, r] of [[11, 12], [24, 6]]) {
      x.lineWidth = 0.8;
      x.strokeStyle = 'rgba(60,40,10,.45)'; x.beginPath(); x.roundRect(ins + 0.7, ins + 0.7, w - ins * 2, h - ins * 2, r); x.stroke();
      x.strokeStyle = 'rgba(255,244,210,.5)'; x.beginPath(); x.roundRect(ins, ins, w - ins * 2, h - ins * 2, r); x.stroke();
    }
    // medallion
    const R = m * 0.085;
    const mg = x.createRadialGradient(cx - R * 0.3, cy - R * 0.4, 1, cx, cy, R * 1.4);
    mg.addColorStop(0, 'rgba(255,246,215,.55)'); mg.addColorStop(1, 'rgba(120,85,25,.25)');
    x.fillStyle = mg; x.beginPath(); x.arc(cx, cy, R * 1.25, 0, 7); x.fill();
    x.lineWidth = 1; x.strokeStyle = 'rgba(60,40,10,.5)'; x.beginPath(); x.arc(cx + 0.7, cy + 0.7, R * 1.25, 0, 7); x.stroke();
    x.strokeStyle = 'rgba(255,246,220,.6)'; x.beginPath(); x.arc(cx, cy, R * 1.25, 0, 7); x.stroke();
    star(x, cx + 0.8, cy + 0.9, R * 0.85, R * 0.3, 8); x.fillStyle = 'rgba(55,36,8,.5)'; x.fill();
    star(x, cx, cy, R * 0.85, R * 0.3, 8); const sg = x.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    sg.addColorStop(0, '#fff4cf'); sg.addColorStop(1, '#c9a24f'); x.fillStyle = sg; x.fill();
    // type
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `600 ${Math.round(w * 0.062)}px Cormorant, Georgia, serif`;
    if ('letterSpacing' in x) x.letterSpacing = `${(w * 0.012).toFixed(1)}px`;
    engraveText(x, this.numeral, cx, h * 0.1, 'rgba(60,40,10,.5)', 'rgba(255,246,222,.85)');
    x.font = `600 ${Math.max(10, Math.round(w * 0.03))}px system-ui, Roboto, sans-serif`;
    if ('letterSpacing' in x) x.letterSpacing = `${(w * 0.009).toFixed(1)}px`;
    engraveText(x, 'SCRATCH TO REVEAL', cx, h * 0.795, 'rgba(60,40,10,.55)', 'rgba(255,246,222,.8)');
    x.font = `500 ${Math.round(w * 0.052)}px Cormorant, Georgia, serif`;
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    engraveText(x, 'Wisdom Oracle', cx, h * 0.865, 'rgba(60,40,10,.45)', 'rgba(255,246,222,.7)');
    // grain
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = Math.random() < 0.5 ? `rgba(255,250,235,${rand(0.08, 0.22)})` : `rgba(30,18,0,${rand(0.08, 0.2)})`;
      x.fillRect(Math.random() * w, Math.random() * h, 1, 1);
    }
    x.restore();
  }
  paintHolo() {
    const w = Math.round(this.w * 2), h = Math.round(this.h * 2);
    this.holo.width = w; this.holo.height = h;
    const x = this.holo.getContext('2d');
    const g = x.createLinearGradient(0, 0, w, h);
    const hues = ['#ff7aa8', '#ffd47a', '#8dffc0', '#7ad8ff', '#a99cff', '#ff7aa8'];
    const reps = 7;
    for (let r = 0; r < reps; r++) hues.forEach((c, i) => g.addColorStop((r + i / (hues.length - 1)) / reps * 0.999, c));
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'multiply';
    const bands = x.createLinearGradient(0, h, w, 0);
    for (let i = 0; i <= 60; i++) bands.addColorStop(i / 60, i % 2 ? '#2a2a2a' : '#ffffff');
    x.fillStyle = bands; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 1400; i++) {
      x.fillStyle = `rgba(255,255,255,${rand(0.2, 0.9)})`;
      const s = Math.random() < 0.9 ? 1 : 2; x.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  }
  render() {
    if (!this.w) return;
    const { ctx } = this, W = this.c.width, H = this.c.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.tex, 0, 0);
    const tx = this.tilt.x, ty = this.tilt.y;
    // holographic film slides with the tilt
    ctx.globalCompositeOperation = 'color-dodge'; ctx.globalAlpha = 0.26;
    const ox = this.w * (0.5 + 0.48 * tx), oy = this.h * (0.5 + 0.48 * ty);
    ctx.drawImage(this.holo, ox, oy, this.w, this.h, 0, 0, W, H);
    // specular hotspot
    ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 1;
    const lx = W * (0.5 - tx * 0.6), ly = H * (0.32 - ty * 0.6);
    const sp = ctx.createRadialGradient(lx, ly, 0, lx, ly, W * 0.75);
    sp.addColorStop(0, 'rgba(255,255,255,.5)'); sp.addColorStop(0.4, 'rgba(255,255,255,.06)'); sp.addColorStop(1, 'rgba(0,0,0,.28)');
    ctx.fillStyle = sp; ctx.fillRect(0, 0, W, H);
    // scratched-away areas
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(this.mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    this.dirty = false;
  }
  scratch(a, b) {
    const m = this.mctx;
    m.globalCompositeOperation = 'source-over'; m.fillStyle = m.strokeStyle = '#000';
    m.lineCap = 'round'; m.lineJoin = 'round'; m.lineWidth = BRUSH * 2 * rand(0.9, 1.04);
    m.beginPath(); m.moveTo(a.x, a.y); m.lineTo(b.x, b.y); m.stroke();
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), steps = Math.max(1, (d / 3) | 0);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, px = a.x + dx * t, py = a.y + dy * t;
      for (let k = 0; k < 5; k++) {
        const ang = Math.random() * Math.PI * 2, off = BRUSH * rand(0.55, 0.98), rr = rand(0.6, 3.2) * (Math.random() < 0.15 ? 2.2 : 1);
        m.beginPath(); m.arc(px + Math.cos(ang) * off, py + Math.sin(ang) * off, rr, 0, Math.PI * 2); m.fill();
      }
    }
    this.dirty = true;
  }
  wipe(cx, cy, p) {
    const R = Math.hypot(Math.max(cx, this.w - cx), Math.max(cy, this.h - cy)) * p * 1.15;
    const m = this.mctx; m.fillStyle = '#000'; m.beginPath();
    const n = 64;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = R * (0.84 + 0.1 * Math.sin(a * 7 + p * 8) + 0.06 * Math.cos(a * 13 - p * 5));
      const X = cx + Math.cos(a) * rr, Y = cy + Math.sin(a) * rr;
      i ? m.lineTo(X, Y) : m.moveTo(X, Y);
    }
    m.fill(); this.dirty = true;
  }
  coverage() {
    const p = this.pctx; p.clearRect(0, 0, 50, 70);
    p.drawImage(this.mask, 0, 0, 50, 70);
    const d = p.getImageData(0, 0, 50, 70).data; let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 120) n++;
    return n / 3500;
  }
  clear() {
    this.mctx.save(); this.mctx.setTransform(1, 0, 0, 1, 0, 0);
    this.mctx.clearRect(0, 0, this.mask.width, this.mask.height); this.mctx.restore();
    this.dirty = true;
  }
}

/* ---------------- card face engraving ---------------- */
function paintFaceBackground() {
  const w = el.face.offsetWidth, h = el.face.offsetHeight; if (!w) return;
  const c = document.createElement('canvas'); c.width = Math.round(w * DPR); c.height = Math.round(h * DPR);
  const x = c.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0);
  const bgG = x.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, h * 0.75);
  bgG.addColorStop(0, '#12151b'); bgG.addColorStop(1, '#090a0e');
  x.fillStyle = bgG; x.fillRect(0, 0, w, h);
  const m = Math.min(w, h);
  x.globalAlpha = 1;
  rosette(x, w / 2, h * 0.47, m * 0.36, m * 0.27, 72, 0.5, 'rgba(0,0,0,0)', 'rgba(222,190,120,0.055)');
  rosette(x, w / 2, h * 0.47, m * 0.18, m * 0.15, 40, 0.5, 'rgba(0,0,0,0)', 'rgba(222,190,120,0.045)');
  waveBand(x, w, h, 20.5, 1.6, 46, 2, 'rgba(222,190,120,0.09)');
  el.face.style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

/* ---------------- particles ---------------- */
const fx = { c: $('#fx'), ctx: null, ps: [], rings: [] };
fx.ctx = fx.c.getContext('2d');
function fxResize() {
  fx.c.width = Math.round(innerWidth * DPR); fx.c.height = Math.round(innerHeight * DPR);
  fx.ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
function emit(x, y, vx, vy, o = {}) {
  if (fx.ps.length > 700) return;
  fx.ps.push({
    x, y, vx, vy, life: 0,
    max: o.max ?? rand(0.6, 1.15), r: o.r ?? rand(1.6, 3.8), rot: Math.random() * 6.28, vr: rand(-16, 16),
    g: o.g ?? 1300, drag: o.drag ?? 0.986, color: o.color ?? pick(FLAKE), shape: o.shape ?? 'flake',
  });
}
function fxStep(dt) {
  const x = fx.ctx;
  if (!fx.ps.length && !fx.rings.length) { if (fx.live) { x.clearRect(0, 0, innerWidth, innerHeight); fx.live = false; } return; }
  fx.live = true;
  x.clearRect(0, 0, innerWidth, innerHeight);
  for (let i = fx.ps.length - 1; i >= 0; i--) {
    const p = fx.ps[i];
    p.life += dt; if (p.life >= p.max || p.y > innerHeight + 20) { fx.ps.splice(i, 1); continue; }
    const drag = Math.pow(p.drag, dt * 60);
    p.vx *= drag; p.vy = p.vy * drag + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    const k = p.life / p.max; x.globalAlpha = 1 - k * k;
    x.fillStyle = p.color;
    if (p.shape === 'dot') {
      x.beginPath(); x.arc(p.x, p.y, p.r * (1 - k * 0.5), 0, 6.283); x.fill();
    } else {
      x.save(); x.translate(p.x, p.y); x.rotate(p.rot); x.scale(1, Math.cos(p.rot * 1.7) * 0.8 + 0.2);
      x.beginPath(); x.moveTo(-p.r, -p.r * 0.6); x.lineTo(p.r, -p.r * 0.2); x.lineTo(-p.r * 0.2, p.r); x.closePath(); x.fill();
      x.restore();
    }
  }
  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const r = fx.rings[i]; r.t += dt; const k = r.t / r.dur;
    if (k >= 1) { fx.rings.splice(i, 1); continue; }
    const e = easeOut(k);
    x.globalAlpha = (1 - k) * r.a; x.strokeStyle = r.color; x.lineWidth = r.lw * (1 - k) + 0.3;
    x.beginPath(); x.ellipse(r.x, r.y, r.r0 + (r.r1 - r.r0) * e, (r.r0 + (r.r1 - r.r0) * e) * r.squash, 0, 0, 6.283); x.stroke();
  }
  x.globalAlpha = 1;
}

/* ---------------- WebGL background ---------------- */
const BG_FRAG = `
precision mediump float;
uniform vec2 uRes; uniform float uTime; uniform vec2 uTilt; uniform float uPulse; uniform vec2 uCenter; uniform vec2 uLight;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<5;i++){ v+=a*noise(p); p=m*p; a*=.5; } return v; }
void main(){
  vec2 uv = (gl_FragCoord.xy - .5*uRes) / uRes.y;
  vec2 p = uv*1.45 + uTilt*.06;
  float t = uTime*.028;
  vec2 q = vec2(fbm(p + vec2(0., t)), fbm(p + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p + 3.2*q + vec2(1.7, 9.2) + t*1.4), fbm(p + 3.2*q + vec2(8.3, 2.8) - t));
  float f = fbm(p + 2.4*r);
  float band = abs(fract(f*7. + t*1.5) - .5);
  float silk = smoothstep(.05, .0, band) * smoothstep(.3, .78, f);
  vec3 ink  = vec3(.012, .016, .026);
  vec3 deep = vec3(.015, .11, .13);
  vec3 dusk = vec3(.17, .085, .035);
  vec3 gold = vec3(.95, .72, .38);
  float neb = smoothstep(.2, 1., f);
  vec3 col = mix(ink, deep, neb * .95);
  col = mix(col, dusk, smoothstep(.5, .95, r.y) * .6);
  col += gold * silk * (.16 + .22*r.x);
  float fine = smoothstep(.025, .0, abs(fract(f*23. - t*3.) - .5)) * smoothstep(.45, .85, f);
  col += vec3(.55, .85, .8) * fine * .05;
  // spotlight from above onto the card, made dusty by the same noise field
  vec2 top = vec2(uLight.x * .35 - uTilt.x * .05, .78);
  vec2 ba = uLight - top;
  float hh = clamp(dot(uv - top, ba) / dot(ba, ba), 0., 1.6);
  float dperp = length(uv - top - ba * hh);
  float wid = .05 + .3 * hh;
  float cone = smoothstep(wid, wid * .15, dperp) * smoothstep(.0, .35, hh) * (1. - smoothstep(1.05, 1.6, hh));
  float ang = atan(uv.x - top.x, top.y - uv.y);
  float rays = .6 + .4 * smoothstep(.15, .85, noise(vec2(ang * 9., uTime * .08)) * .6 + noise(vec2(ang * 4. + 3., -uTime * .05)) * .4);
  col += vec3(1., .85, .6) * cone * (.07 + .09 * f + .08 * silk) * rays * 1.25;
  float pool = exp(-pow(length((uv - uLight - vec2(0., -.2)) * vec2(1., 2.6)) * 1.5, 2.));
  col += vec3(.95, .74, .44) * pool * .09;
  float d = length((uv - uCenter) * vec2(1., 1.1));
  float front = uPulse * 1.7;
  float ring = exp(-pow((d - front) * 7., 2.)) * (1. - uPulse);
  col += gold * ring * .07 + gold * silk * ring * .9;
  vec2 sp = uv*70. + uTilt*1.5; vec2 id = floor(sp); vec2 gv = fract(sp) - .5;
  float h = hash(id);
  vec2 o = (vec2(hash(id+3.1), hash(id+7.7)) - .5) * .6;
  float st = step(.982, h) * smoothstep(.11, .0, length(gv - o));
  st *= .55 + .45*sin(uTime*(.6 + h*2.) + h*50.);
  col += vec3(1., .93, .8) * st * .55;
  col *= 1. - .42*dot(uv*vec2(.75, .55), uv*vec2(.75, .55));
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 200.;
  gl_FragColor = vec4(max(col, 0.), 1.);
}`;
const BG = {
  c: $('#bg'), gl: null, ok: false, t0: performance.now(), last: 0, pulseAt: -1e9, center: [0, 0.02], light: [0, 0],
  init() {
    const gl = this.c.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) return;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, BG_FRAG));
      gl.linkProgram(prog); gl.useProgram(prog);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {}; for (const n of ['uRes', 'uTime', 'uTilt', 'uPulse', 'uCenter', 'uLight']) this.u[n] = gl.getUniformLocation(prog, n);
      this.gl = gl; this.ok = true; this.resize();
    } catch (e) { console.warn('background shader off:', e); }
  },
  resize() {
    if (!this.ok) return;
    const scale = Math.min(DPR, 2) * 0.55;
    this.c.width = Math.round(innerWidth * scale); this.c.height = Math.round(innerHeight * scale);
    this.gl.viewport(0, 0, this.c.width, this.c.height);
    this.last = 0;
  },
  pulse(clientX, clientY) {
    this.pulseAt = performance.now();
    const h = innerHeight; this.center = [(clientX - innerWidth / 2) / h, (h / 2 - clientY) / h];
  },
  draw(now, tilt) {
    if (!this.ok) return;
    const pulseLive = now - this.pulseAt < 1800;
    if (now - this.last < (pulseLive ? 16 : 32)) return;
    this.last = now;
    const gl = this.gl, u = this.u;
    const time = reduceMotion ? 20 : (now - this.t0) / 1000 + 20;
    gl.uniform2f(u.uRes, this.c.width, this.c.height);
    gl.uniform1f(u.uTime, time);
    gl.uniform2f(u.uTilt, tilt.x, -tilt.y);
    gl.uniform1f(u.uPulse, pulseLive ? clamp((now - this.pulseAt) / 1800, 0, 1) : 1);
    gl.uniform2f(u.uCenter, this.center[0], this.center[1]);
    gl.uniform2f(u.uLight, this.light[0], this.light[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  },
  aim() {
    const r = el.slot.getBoundingClientRect(), h = innerHeight;
    this.light = [(r.left + r.width / 2 - innerWidth / 2) / h, (h / 2 - (r.top + r.height * 0.45)) / h];
  },
};

/* ---------------- dust drifting through the light ---------------- */
const Dust = {
  c: $('#dust'), ctx: null, motes: [],
  init() {
    this.ctx = this.c.getContext('2d');
    this.motes = Array.from({ length: 110 }, () => this.spawn(true));
  },
  spawn(anywhere) {
    const z = Math.pow(Math.random(), 1.6) * 0.9 + 0.1;
    return { x: Math.random() * innerWidth, y: anywhere ? Math.random() * innerHeight : innerHeight + 10,
      z, r: 0.4 + z * 1.6, vy: -(4 + z * 14), ph: Math.random() * 6.28, tw: rand(0.6, 1.8) };
  },
  resize() { this.c.width = Math.round(innerWidth * DPR); this.c.height = Math.round(innerHeight * DPR); this.ctx.setTransform(DPR, 0, 0, DPR, 0, 0); },
  draw(dt, now, tilt) {
    const x = this.ctx, W = innerWidth, H = innerHeight;
    x.clearRect(0, 0, W, H);
    // the beam in screen space (mirrors the shader)
    const lx = W / 2 + BG.light[0] * H, ly = H / 2 - BG.light[1] * H;
    const tx = W / 2 + (BG.light[0] * 0.35 - tilt.x * 0.05) * H, ty = H / 2 - 0.78 * H;
    const bax = lx - tx, bay = ly - ty, bb = bax * bax + bay * bay;
    for (const m of this.motes) {
      if (!reduceMotion) { m.y += m.vy * dt; m.x += Math.sin(now / 1000 * 0.4 + m.ph) * 6 * dt * m.z; }
      if (m.y < -10) Object.assign(m, this.spawn(false));
      const px = m.x - tilt.x * 26 * m.z, py = m.y - tilt.y * 18 * m.z;
      const h = Math.max(0, Math.min(1.6, ((px - tx) * bax + (py - ty) * bay) / bb));
      const dx = px - tx - bax * h, dy = py - ty - bay * h;
      const wid = (0.05 + 0.3 * h) * H;
      const inBeam = Math.max(0, 1 - Math.hypot(dx, dy) / wid) * Math.min(1, h / 0.35);
      const tw = 0.6 + 0.4 * Math.sin(now / 1000 * m.tw + m.ph);
      const a = (0.05 + inBeam * 0.75) * tw * (0.35 + m.z * 0.65);
      if (a < 0.02) continue;
      x.globalAlpha = a; x.fillStyle = inBeam > 0.2 ? '#ffe9bd' : '#cfe3e0';
      x.beginPath(); x.arc(px, py, m.r, 0, 6.283); x.fill();
    }
    x.globalAlpha = 1;
  },
};

/* ---------------- the orbit: all 20 cards spread, spin, and one flies out ---------------- */
const Ring = {
  el: $('#ring'), minis: [],
  ensure(tex) {
    if (!this.minis.length) for (let i = 0; i < N; i++) { const d = document.createElement('div'); d.className = 'mini'; this.el.append(d); this.minis.push(d); }
    if (tex) for (const m of this.minis) m.style.backgroundImage = `url(${tex})`;
  },
  play(target, intro) {
    this.ensure();
    const slot = el.slot.getBoundingClientRect();
    const mw = slot.width / 2, mh = slot.height / 2;
    this.el.style.setProperty('--mw', `${mw}px`); this.el.style.setProperty('--mh', `${mh}px`);
    const cx = slot.left + slot.width / 2, cy = slot.top + slot.height * 0.46;
    const small = Math.min(innerWidth * 0.125, 62) / mw;
    const R = Math.min(innerWidth * 0.43, 250);
    const step = (Math.PI * 2) / N;
    let endBase = Math.PI / 2 - target * step;
    const minTurn = (intro ? 1.25 : 1.75) * Math.PI * 2;
    while (endBase < minTurn) endBase += Math.PI * 2;
    const D = intro ? 2300 : 1900;
    const io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    this.el.hidden = false;
    let lastTick = 0;
    return new Promise((res) => {
      const t0 = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / D);
        const spread = easeOut(Math.min(1, t / 0.26));
        const base = endBase * io(Math.min(1, t / 0.74));
        const fly = io(Math.max(0, Math.min(1, (t - 0.7) / 0.3)));
        const fade = Math.max(0, Math.min(1, (t - 0.66) / 0.22));
        // a soft tick as each card passes the front, like a deck riffling
        const front = Math.floor((base - Math.PI / 2) / step);
        if (t < 0.74 && front !== lastTick) { lastTick = front; Sound.tick(); if (navigator.vibrate) buzz(2); }
        for (let i = 0; i < N; i++) {
          const m = this.minis[i];
          const a = base + i * step;
          const r = R * spread;
          let x = Math.cos(a) * r, z = Math.sin(a) * r, y = Math.sin(a) * r * 0.46 - (1 - spread) * 10;
          let s = small, depth = (Math.sin(a) + 1) / 2;
          let ry = -(((a - Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          if (ry < -Math.PI) ry += Math.PI * 2;
          let ryDeg = (ry * 180) / Math.PI, rx = 0, op = 1;
          if (i === target) {
            x *= 1 - fly; z *= 1 - fly; y = y * (1 - fly) + (slot.height * 0.04) * fly;
            s = small + (2 - small) * fly; ryDeg *= 1 - fly; rx = 360 * fly;
            depth = depth + (1 - depth) * fly;
          } else {
            op = 1 - fade;
          }
          if (intro) op *= Math.min(1, t / 0.08);
          m.style.transform = `translate3d(${cx + x - mw / 2}px, ${cy + y - mh / 2}px, ${z}px) rotateY(${ryDeg}deg) rotateX(${rx}deg) scale(${s})`;
          m.style.opacity = op;
          m.style.filter = `brightness(${(0.32 + 0.68 * depth).toFixed(3)})`;
        }
        if (t < 1) requestAnimationFrame(tick); else res();
      };
      requestAnimationFrame(tick);
    });
  },
  hide() { this.el.hidden = true; },
};

/* ---------------- tilt (pointer + gyroscope) ---------------- */
const tilt = { tx: 0, ty: 0, x: 0, y: 0, b0: null, g0: null, gyro: false };
if (finePointer) {
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = el.slot.getBoundingClientRect();
    tilt.tx = clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.9));
    tilt.ty = clamp((e.clientY - (r.top + r.height / 2)) / (r.height * 0.9));
  });
  document.addEventListener('pointerleave', () => { tilt.tx = 0; tilt.ty = 0; });
}
function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;
  tilt.gyro = true;
  if (tilt.b0 == null) { tilt.b0 = e.beta; tilt.g0 = e.gamma; }
  tilt.b0 += (e.beta - tilt.b0) * 0.006; tilt.g0 += (e.gamma - tilt.g0) * 0.006;
  tilt.tx = clamp((e.gamma - tilt.g0) / 16);
  tilt.ty = clamp((e.beta - tilt.b0) / 16);
}
addEventListener('deviceorientation', onOrient);
let askedMotion = false;
function requestMotion() {
  if (askedMotion) return; askedMotion = true;
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') D.requestPermission().catch(() => {});
}

/* ---------------- card content ---------------- */
const foil = new Foil(el.foil);
let done = state.revealed;
let busy = false;

function sizeClass(t) { const n = t.length; return n < 60 ? 's1' : n < 85 ? 's2' : n < 115 ? 's3' : n < 160 ? 's4' : 's5'; }
function setFace(i) {
  const q = QUOTES[i];
  el.num.textContent = roman(i + 1);
  el.quote.textContent = `\u201C${q.text}\u201D`;
  el.quote.className = `quote ${sizeClass(q.text)}`;
  el.author.textContent = q.author;
  el.source.textContent = q.source || '';
  el.source.hidden = !q.source;
  foil.numeral = roman(i + 1);
}
function setHint(text) {
  if (el.hint.textContent === text) return;
  el.hint.classList.add('swap');
  setTimeout(() => { el.hint.textContent = text; el.hint.classList.remove('swap'); }, reduceMotion ? 0 : 180);
}
/* ---------------- the dial the card stands on: one numeral per card ---------------- */
const Dial = {
  el: $('#dial'), texts: [], g: null, rot: 0,
  build() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-300 -300 600 600');
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'rot'); svg.append(g);
    const add = (tag, attrs, parent = g) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.append(n); return n; };
    for (const [r, f] of [[296, 0], [289, 1], [244, 0], [236, 1], [170, 1], [110, 0]]) add('circle', { r, class: f ? 'ln f' : 'ln' });
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2, long = i % 6 === 0, r0 = long ? 280 : 285;
      add('line', { x1: Math.cos(a) * r0, y1: Math.sin(a) * r0, x2: Math.cos(a) * 296, y2: Math.sin(a) * 296, class: 'tk' });
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      add('line', { x1: Math.cos(a) * 170, y1: Math.sin(a) * 170, x2: Math.cos(a) * 236, y2: Math.sin(a) * 236, class: 'ln f' });
    }
    for (let i = 0; i < N; i++) {
      const deg = 90 + i * (360 / N), a = (deg * Math.PI) / 180;
      const t = add('text', { x: 0, y: 0, transform: `translate(${(Math.cos(a) * 262).toFixed(1)} ${(Math.sin(a) * 262).toFixed(1)}) rotate(${deg - 90})` });
      t.textContent = roman(i + 1); this.texts.push(t);
    }
    this.g = g; this.el.append(svg);
  },
  sync(animate) {
    this.texts.forEach((t, i) => { t.classList.toggle('on', state.collected.includes(i)); t.classList.toggle('cur', i === state.current); });
    let target = -state.current * (360 / N);
    if (animate) { while (target > this.rot - 360) target -= 360; } else target = target;
    this.g.style.transition = animate ? '' : 'none';
    this.rot = target;
    this.g.style.transform = `rotate(${target}deg)`;
  },
};
Dial.build();

const dotsEl = $('#dots');
for (let i = 0; i < N; i++) dotsEl.append(document.createElement('i'));
function updateUI() {
  Dial.sync(false);
  [...dotsEl.children].forEach((d, i) => { d.classList.toggle('on', state.collected.includes(i)); d.classList.toggle('cur', i === state.current); });
  setHint(state.revealed ? `${state.collected.length} of ${N} collected` : (tilt.gyro || !finePointer ? 'Tilt your phone to catch the light' : 'Drag across the foil to scratch'));
  el.share.disabled = !state.revealed;
  el.card.classList.toggle('is-revealed', state.revealed);
  el.foil.setAttribute('aria-hidden', String(state.revealed));
  el.foil.tabIndex = state.revealed ? -1 : 0;
}

/* ---------------- scratching ---------------- */
let scratching = false, lastPt = null, lastMove = 0, lastCheck = 0, lastBuzz = 0, speed = 0, lastClient = [0, 0];

function toLocal(e) {
  const r = el.foil.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (foil.w / r.width), y: (e.clientY - r.top) * (foil.h / r.height) };
}
el.foil.addEventListener('pointerdown', (e) => {
  if (done || busy) return;
  e.preventDefault();
  try { el.foil.setPointerCapture(e.pointerId); } catch {}
  requestMotion();
  scratching = true; lastPt = toLocal(e); lastMove = performance.now(); lastClient = [e.clientX, e.clientY];
  foil.scratch(lastPt, lastPt);
  Sound.scratch(0.3);
});
el.foil.addEventListener('pointermove', (e) => {
  if (!scratching || done) return;
  const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [e];
  const now = performance.now();
  for (const ev of evs.length ? evs : [e]) {
    const p = toLocal(ev);
    const dx = p.x - lastPt.x, dy = p.y - lastPt.y, d = Math.hypot(dx, dy);
    if (d < 0.5) continue;
    foil.scratch(lastPt, p);
    // flakes peel off in the direction of travel
    const count = Math.min(5, Math.round(d / 5));
    const ux = dx / d, uy = dy / d;
    for (let k = 0; k < count; k++) {
      const t = Math.random();
      emit(ev.clientX - dx * t * 0.8 + rand(-8, 8), ev.clientY - dy * t * 0.8 + rand(-8, 8),
        ux * rand(60, 260) + rand(-90, 90), uy * rand(60, 260) + rand(-220, -40));
    }
    lastPt = p; lastClient = [ev.clientX, ev.clientY];
  }
  const dt = Math.max(1, now - lastMove); lastMove = now;
  const dist = Math.hypot(e.movementX || 0, e.movementY || 0);
  speed = speed * 0.7 + (dist / dt) * 0.3;
  Sound.scratch(speed);
  if (now - lastBuzz > 70) { buzz(4); lastBuzz = now; }
  if (now - lastCheck > 140) {
    lastCheck = now;
    if (foil.coverage() > THRESHOLD) complete(lastClient[0], lastClient[1]);
  }
});
function endScratch() {
  if (!scratching) return;
  scratching = false; Sound.scratchStop();
  if (!done && foil.coverage() > THRESHOLD) complete(lastClient[0], lastClient[1]);
}
el.foil.addEventListener('pointerup', endScratch);
el.foil.addEventListener('pointercancel', endScratch);
el.foil.addEventListener('keydown', (e) => {
  if (done || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  const r = el.foil.getBoundingClientRect();
  complete(r.left + r.width / 2, r.top + r.height / 2);
});

function burst(cx, cy) {
  const r = el.slot.getBoundingClientRect();
  // spark dust from the finger
  for (let i = 0; i < 90; i++) {
    const a = rand(0, Math.PI * 2), s = rand(160, 720);
    emit(cx, cy, Math.cos(a) * s, Math.sin(a) * s - 120, { shape: 'dot', r: rand(0.7, 2.1), g: 380, drag: 0.955, max: rand(0.7, 1.5), color: pick(['#fff3cf', '#f2d68f', '#e7c06d', '#ffffff']) });
  }
  // remaining foil shatters off the card edges
  for (let i = 0; i < 70; i++) {
    const side = Math.random();
    const x = r.left + Math.random() * r.width, y = r.top + Math.random() * r.height;
    const ax = (x - (r.left + r.width / 2)) / r.width, ay = (y - (r.top + r.height / 2)) / r.height;
    emit(x, y, ax * rand(300, 700), ay * rand(200, 500) - rand(100, 380), { r: rand(2, 5), max: rand(0.8, 1.4), g: 1200 + side * 300 });
  }
  const ccx = r.left + r.width / 2, ccy = r.top + r.height / 2;
  fx.rings.push({ x: ccx, y: ccy, r0: r.width * 0.45, r1: r.width * 1.25, squash: 1.35, t: 0, dur: 1.1, lw: 2, a: 0.55, color: '#f2d68f' });
  fx.rings.push({ x: ccx, y: ccy, r0: r.width * 0.4, r1: r.width * 0.95, squash: 1.35, t: -0.12, dur: 1.0, lw: 1, a: 0.35, color: '#bfe9dd' });
}

async function complete(sx, sy) {
  if (done) return;
  done = true; scratching = false; Sound.scratchStop();
  state.revealed = true;
  if (!state.collected.includes(state.current)) state.collected.push(state.current);
  save();
  const r = el.foil.getBoundingClientRect();
  const lx = (sx - r.left) * (foil.w / r.width), ly = (sy - r.top) * (foil.h / r.height);
  buzz([14, 50, 26]);
  Sound.chime();
  el.face.classList.remove('revealed'); void el.face.offsetWidth; el.face.classList.add('revealed');
  if (!reduceMotion) {
    burst(sx, sy);
    BG.pulse(r.left + r.width / 2, r.top + r.height / 2);
    el.slot.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.035)', offset: 0.35 }, { transform: 'scale(1)' }],
      { duration: 700, easing: 'cubic-bezier(.22,1,.36,1)' }
    );
    const t0 = performance.now(), dur = 560;
    await new Promise((res) => {
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        foil.wipe(lx, ly, easeOut(p));
        p < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    });
  }
  el.foil.classList.add('gone');
  updateUI();
}

/* ---------------- drawing a new card ---------------- */
async function drawNext() {
  if (busy) return; busy = true;
  el.draw.setAttribute('aria-busy', 'true');
  const prev = state.current;
  if (!state.revealed) state.deck.push(prev);
  let reshuffled = false;
  if (!state.deck.length) { state.deck = shuffled(prev); reshuffled = true; }
  state.current = state.deck.shift(); state.revealed = false; save();
  Sound.swish();
  buzz(8);
  if (!reduceMotion) {
    const exit = el.card.animate(
      [{ transform: getComputedStyle(el.card).transform, opacity: 1 },
       { transform: 'translate3d(-14%, -120%, 80px) rotate(-16deg) rotateX(28deg)', opacity: 0 }],
      { duration: 340, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }
    );
    await exit.finished;
    el.slot.classList.add('dealing');
    exit.cancel();
  }
  done = false;
  setFace(state.current);
  foil.paint(); foil.clear(); foil.render();
  el.foil.classList.remove('gone');
  el.face.classList.remove('revealed');
  updateUI();
  if (!reduceMotion) {
    Dial.sync(true);
    await Ring.play(state.current, false);
    await landCard();
  }
  el.draw.removeAttribute('aria-busy');
  if (reshuffled) toast(`Deck reshuffled. All ${N} cards are back in play.`);
  busy = false;
}
el.draw.addEventListener('click', drawNext);

async function landCard() {
  el.slot.classList.remove('dealing');
  Ring.hide();
  buzz(10);
  Sound.thump && Sound.thump();
  await el.slot.animate(
    [{ transform: 'scale(1.02)' }, { transform: 'scale(.995)', offset: 0.45 }, { transform: 'scale(1)' }],
    { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' }
  ).finished;
}

/* ---------------- share ---------------- */
el.share.addEventListener('click', async () => {
  if (!state.revealed) return;
  const q = QUOTES[state.current];
  const text = `\u201C${q.text}\u201D\n${q.author}${q.source ? `, ${q.source}` : ''}`;
  if (navigator.share) { try { await navigator.share({ text }); } catch {} return; }
  try { await navigator.clipboard.writeText(text); toast('Quote copied'); } catch { toast('Copy failed. Long-press the card text instead.'); }
});

/* ---------------- toast ---------------- */
let toastTimer;
function toast(msg) {
  el.toast.textContent = msg; el.toast.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2400);
}

/* ---------------- collection sheet ---------------- */
function renderList() {
  el.sheetCount.textContent = `${state.collected.length} of ${N} collected`;
  el.list.textContent = '';
  QUOTES.forEach((q, i) => {
    const li = document.createElement('li');
    const have = state.collected.includes(i);
    const row = document.createElement(have ? 'button' : 'div');
    row.className = `row${have ? '' : ' locked'}${i === state.current ? ' current' : ''}`;
    const rn = document.createElement('span'); rn.className = 'rn'; rn.textContent = roman(i + 1);
    const body = document.createElement('div');
    const rq = document.createElement('p'); rq.className = 'rq';
    rq.textContent = have ? `\u201C${q.text}\u201D` : 'Still under foil';
    body.append(rq);
    if (have) {
      const ra = document.createElement('p'); ra.className = 'ra'; ra.textContent = q.source ? `${q.author}, ${q.source}` : q.author; body.append(ra);
      row.setAttribute('aria-expanded', 'false');
      row.addEventListener('click', () => { const o = row.classList.toggle('open'); row.setAttribute('aria-expanded', String(o)); });
    }
    row.append(rn, body); li.append(row); el.list.append(li);
  });
}
let sheetOpen = false;
function openSheet() {
  if (sheetOpen) return; sheetOpen = true;
  renderList();
  el.sheet.hidden = false; el.scrim.hidden = false;
  el.sheet.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: reduceMotion ? 1 : 460, easing: 'cubic-bezier(.32,.72,0,1)' });
  el.scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'linear' });
  el.closeSheet.focus({ preventScroll: true });
}
async function closeSheet(fromY = 0) {
  if (!sheetOpen) return; sheetOpen = false;
  const a = el.sheet.animate([{ transform: `translateY(${fromY}px)` }, { transform: 'translateY(100%)' }], { duration: reduceMotion ? 1 : 280, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  el.scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' });
  await a.finished;
  el.sheet.hidden = true; el.scrim.hidden = true; el.sheet.style.transform = '';
  a.cancel(); el.scrim.getAnimations().forEach((x) => x.cancel());
  el.open.focus({ preventScroll: true });
}
el.open.addEventListener('click', openSheet);
el.closeSheet.addEventListener('click', () => closeSheet());
el.scrim.addEventListener('click', () => closeSheet());
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
// drag the sheet down to dismiss
(() => {
  let y0 = 0, dy = 0, t0 = 0, dragging = false;
  el.sheetHead.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    dragging = true; y0 = e.clientY; dy = 0; t0 = performance.now();
    el.sheetHead.setPointerCapture(e.pointerId);
  });
  el.sheetHead.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dy = Math.max(0, e.clientY - y0) + Math.min(0, e.clientY - y0) * 0.15;
    el.sheet.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (!dragging) return; dragging = false;
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > 110 || v > 0.6) closeSheet(dy);
    else {
      el.sheet.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)' });
      el.sheet.style.transform = '';
    }
  };
  el.sheetHead.addEventListener('pointerup', end);
  el.sheetHead.addEventListener('pointercancel', end);
})();

/* ---------------- install ---------------- */
let deferredInstall = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; el.install.hidden = false; });
addEventListener('appinstalled', () => { el.install.hidden = true; deferredInstall = null; toast('Installed. Open it from your home screen.'); });
el.install.addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice.catch(() => {});
  deferredInstall = null; el.install.hidden = true;
});

/* ---------------- main loop ---------------- */
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
  const k = 1 - Math.exp(-dt * (tilt.gyro ? 9 : 7));
  const damp = scratching ? 0.25 : 1;
  const nx = tilt.x + (tilt.tx * damp - tilt.x) * k, ny = tilt.y + (tilt.ty * damp - tilt.y) * k;
  if (Math.abs(nx - tilt.x) + Math.abs(ny - tilt.y) > 0.0004) {
    tilt.x = nx; tilt.y = ny;
    if (!reduceMotion) {
      const gx = tilt.x.toFixed(4);
      el.slot.style.setProperty('--tx', gx);
      el.slot.style.setProperty('--ty', tilt.y.toFixed(4));
      titleEl.style.setProperty('--gx', gx);
      el.draw.style.setProperty('--gx', gx);
    }
    foil.tilt.x = tilt.x; foil.tilt.y = tilt.y; foil.dirty = true;
  }
  if (foil.dirty && !el.foil.classList.contains('gone')) foil.render();
  BG.draw(now, tilt);
  Dust.draw(dt, now, tilt);
  fxStep(dt);
  requestAnimationFrame(frame);
}

/* ---------------- boot ---------------- */
const titleEl = $('.title');
function makeTextures() {
  // card back for the orbit: the same engraved foil without a numeral
  const keep = foil.numeral; foil.numeral = ''; foil.paint();
  const c = document.createElement('canvas'); c.width = Math.round(foil.w); c.height = Math.round(foil.h);
  const x = c.getContext('2d'); x.drawImage(foil.tex, 0, 0, c.width, c.height);
  x.globalCompositeOperation = 'color-dodge'; x.globalAlpha = 0.3;
  x.drawImage(foil.holo, foil.w * 0.3, foil.h * 0.2, foil.w, foil.h, 0, 0, c.width, c.height);
  Ring.ensure(c.toDataURL('image/jpeg', 0.86));
  foil.numeral = keep; foil.paint(); foil.render();
  // brushed gold for the primary button
  const b = document.createElement('canvas'); b.width = 640; b.height = 112;
  const y = b.getContext('2d');
  const g = y.createLinearGradient(0, 0, 640, 0);
  ['#8f6a2a', '#e9c97c', '#fff0c4', '#c9a457', '#f4dfa2', '#a77d33', '#e6c77a', '#fdebb8', '#9c7630'].forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
  y.fillStyle = g; y.fillRect(0, 0, 640, 112);
  for (let i = 0; i < 260; i++) {
    y.strokeStyle = Math.random() < 0.5 ? `rgba(255,248,225,${rand(0.05, 0.14)})` : `rgba(70,45,8,${rand(0.04, 0.1)})`;
    y.lineWidth = rand(0.5, 1.2); const yy = Math.random() * 112;
    y.beginPath(); y.moveTo(0, yy); y.lineTo(640, yy + rand(-1.5, 1.5)); y.stroke();
  }
  document.documentElement.style.setProperty('--goldtex', `url(${b.toDataURL('image/jpeg', 0.9)})`);
}
function layout() {
  fxResize(); BG.resize(); Dust.resize(); BG.aim();
  if (foil.resize()) { foil.render(); makeTextures(); }
  paintFaceBackground();
}
async function boot() {
  setFace(state.current);
  try { await Promise.race([document.fonts.load('600 40px Cormorant'), new Promise((r) => setTimeout(r, 1500))]); } catch {}
  BG.init();
  Dust.init();
  layout();
  if (state.revealed) { el.foil.classList.add('gone'); el.face.classList.add('revealed'); }
  updateUI();
  requestAnimationFrame(frame);
  // opening ritual: the deck spreads into its orbit and today's card comes out of it
  if (!state.revealed && !reduceMotion) {
    busy = true;
    el.slot.style.animation = 'none';
    el.slot.classList.add('dealing');
    await new Promise((r) => setTimeout(r, 350));
    await Ring.play(state.current, true);
    await landCard();
    busy = false;
  }
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(layout, 120); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();

if (location.hostname === '127.0.0.1') window.__oracle = { Ring, state, foil, BG, tilt, drawNext };

