// tell-scan: rendered-page scan for AI tells, hard rejects, nested-corner mismatches,
// low contrast, and small targets. Complements craft-audit.mjs (static CSS).
// Usage in the Aside REPL:
//   const src = await fs.readFile('<skill>/scripts/tell-scan.js', 'utf8');
//   const report = await page.evaluate(src + '; tellScan()');
//   console.log(JSON.stringify(report, null, 1));
// Every hit is a lead, not a verdict: an existing product may have approved it.
function tellScan(opts = {}) {
  const max = opts.maxPerRule || 6;
  const out = {};
  const seen = new Set();
  const add = (rule, el, detail) => {
    // Report text-level rules once per block (a headline split into word spans counts once).
    const textRule = /serif|eyebrow|mono|dot-chain|contrast/.test(rule);
    const owner = (textRule && el.closest && el.closest('h1,h2,h3,h4,h5,h6,p,li,button,a,label,td,th')) || el;
    const key = rule + '|' + (owner === el ? '' : 'b:') + (owner.__tsid || (owner.__tsid = Math.random().toString(36).slice(2)));
    if (seen.has(key)) return;
    seen.add(key);
    if (owner !== el && owner.tagName !== 'A' && owner.tagName !== 'BUTTON') el = owner;
    out[rule] = out[rule] || { count: 0, hits: [] };
    out[rule].count++;
    if (out[rule].hits.length < max) out[rule].hits.push({ el: label(el), detail });
  };
  const label = (el) => {
    if (!el || !el.tagName) return '';
    const cls = [...el.classList].slice(0, 2).map((c) => '.' + c).join('');
    const txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls + (txt ? ` "${txt}"` : '');
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const px = (v) => parseFloat(v) || 0;
  // Any CSS color (rgb, oklch, color-mix, named) to {r,g,b,a} through a 1px canvas.
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (s) => {
    if (!s || s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    const m = s.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000'; ctx.fillStyle = s;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  };
  const firstFamily = (ff) => ff.split(',')[0].replace(/["']/g, '').trim();
  const isSerif = (ff) => { const f = firstFamily(ff); return !/sans|mono/i.test(f) && /serif|georgia|times|garamond|baskerville|playfair|fraunces|lora|merriweather|newsreader|cormorant|crimson|caslon|didot|bodoni|iowan/i.test(f); };
  const colorsIn = (img) => (img.match(/(rgba?|oklch|oklab|hsla?|color)\([^()]*(\([^()]*\)[^()]*)*\)|#[0-9a-f]{3,8}\b/gi) || []).map(rgba);
  const lum = ({ r, g, b }) => {
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null; // image or gradient: unknown
      const c = rgba(cs.backgroundColor);
      if (c && c.a >= 0.95) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const all = [...document.querySelectorAll('body *')].filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH'].includes(el.tagName.toUpperCase()));
  const interactive = 'a[href],button,[role="button"],input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';

  for (const el of all) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const fs = px(cs.fontSize);
    const ownText = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const isInteractive = el.matches(interactive);

    if (isInteractive && /(→|->|›)\s*$/.test((el.textContent || '').trim())) add('arrow-on-action', el, 'trailing arrow character');
    if (isInteractive && (el.textContent || '').trim()) {
      const last = [...el.childNodes].filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim())).pop();
      if (last && last.nodeType === 1 && last.tagName.toLowerCase() === 'svg') {
        const d = [...last.querySelectorAll('path,line,polyline')].map((p) => p.getAttribute('d') || p.getAttribute('points') || '').join(' ');
        const arrowish = /h1[0-9]|l\s*6\s*6|7\s*7-7\s*7|M\s*5\s*12|chevron|arrow/i.test(d + ' ' + (last.getAttribute('class') || ''));
        add(arrowish ? 'arrow-on-action' : 'trailing-icon-on-action', el, `trailing svg ${d.slice(0, 32)}`);
      }
    }
    if (ownText && (ownText.match(/ · /g) || []).length >= 2) add('dot-chain', el, 'three or more items chained with middle dots');
    if (ownText && cs.textTransform === 'uppercase' && fs < 14 && px(cs.letterSpacing) > 0.04 * fs && ownText.length < 40) add('caps-eyebrow', el, `uppercase ${fs}px, tracking ${cs.letterSpacing}`);
    if (ownText && /mono/i.test(cs.fontFamily) && !el.closest('code,pre,kbd,samp') && ownText.length < 40) add('mono-label', el, cs.fontFamily.split(',')[0]);
    if (ownText && fs >= 32 && (cs.fontStyle === 'italic' || isSerif(cs.fontFamily))) add('display-serif-or-italic', el, `${fs.toFixed(0)}px ${cs.fontStyle} ${firstFamily(cs.fontFamily)}`);
    if (/\ball\b/.test(cs.transitionProperty) && cs.transitionDuration.split(',').some((d) => px(d) > 0)) add('transition-all', el, `${cs.transitionProperty} ${cs.transitionDuration}`);

    if (cs.boxShadow && cs.boxShadow !== 'none') {
      for (const part of cs.boxShadow.split(/,(?![^(]*\))/)) {
        const c = colorsIn(part)[0];
        const nums = part.replace(/(rgba?|oklch|oklab|hsla?|color)\([^()]*(\([^()]*\)[^()]*)*\)|#[0-9a-f]{3,8}\b/gi, '').match(/-?\d*\.?\d+px/g) || [];
        const blur = px(nums[2]);
        const tinted = c && (Math.abs(c.r - c.g) > 24 || Math.abs(c.g - c.b) > 24);
        const zeroOffset = px(nums[0]) === 0 && px(nums[1]) === 0;
        if (!/inset/.test(part) && c && c.a > 0.15 && ((tinted && blur >= 12) || (zeroOffset && blur >= 16))) add('glow', el, part.trim());
        if (/inset/.test(part) && Math.abs(px(nums[0])) >= 2 && px(nums[1]) === 0 && blur === 0) add('side-stripe', el, part.trim());
      }
    }
    const bl = px(cs.borderLeftWidth);
    if (bl >= 2 && bl > px(cs.borderRightWidth) && bl > px(cs.borderTopWidth) && el.tagName !== 'BLOCKQUOTE') add('side-stripe', el, `border-left ${cs.borderLeftWidth} ${cs.borderLeftColor}`);
    if (/gradient\(/.test(cs.backgroundImage)) {
      const r = el.getBoundingClientRect();
      const cols = colorsIn(cs.backgroundImage);
      const visibleStop = cols.some((c) => c.a >= 0.12);
      const differs = cols.some((c) => cols.some((o) => Math.abs(c.r - o.r) + Math.abs(c.g - o.g) + Math.abs(c.b - o.b) > 24 || Math.abs(c.a - o.a) > 0.12));
      if (r.width * r.height > 40000 && visibleStop && differs) add('gradient-fill', el, cs.backgroundImage.slice(0, 80));
    }

    // Nested corners: a child sitting in this element's top-left corner region.
    const er0 = el.getBoundingClientRect();
    const R = Math.min(px(cs.borderTopLeftRadius), er0.width / 2, er0.height / 2); // a 999px pill is really h/2
    if (R > 0) {
      const er = er0;
      for (const ch of el.children) {
        if (!visible(ch)) continue;
        const ccs = getComputedStyle(ch);
        if (ccs.position === 'absolute' || ccs.position === 'fixed') continue;
        const cr = ch.getBoundingClientRect();
        const dl = cr.left - er.left, dt = cr.top - er.top;
        if (dl < 0 || dt < 0) continue;
        const d = Math.max(dl, dt);
        if (Math.abs(dl - dt) > 2 || d >= 2 * R) continue; // not sharing the corner, or too far to matter
        const hasSurface = (rgba(ccs.backgroundColor) || { a: 0 }).a > 0.05 || px(ccs.borderTopWidth) > 0 || ccs.backgroundImage !== 'none' || ch.tagName === 'IMG';
        if (!hasSurface) continue;
        const c = Math.min(px(ccs.borderTopLeftRadius), cr.width / 2, cr.height / 2);
        let lo, hi;
        if (d <= R / 2) { lo = hi = R - d; } else if (d <= 1.25 * R) { lo = hi = R / 2; } else { lo = R / 2; hi = Infinity; }
        if (c < lo - 1.5 || c > hi + 1.5) add('nested-radius', ch, `outer ${R}px, gap ${d.toFixed(1)}px, inner ${c}px, expected ${hi === Infinity ? '>= ' + lo : lo}px`);
      }
    }

    if (ownText && ownText.length > 1 && fs > 0) {
      const fg = rgba(cs.color);
      const bg = bgOf(el);
      if (fg && bg && fg.a > 0.5) {
        const L1 = lum(fg), L2 = lum(bg);
        const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        const large = fs >= 24 || (fs >= 18.66 && px(cs.fontWeight) >= 700);
        // Below ~1.3:1 the real background is almost always a pseudo-element or image the scan cannot see.
        if (ratio < 1.3) add('contrast-check-by-eye', el, `background not readable by scan (${ratio.toFixed(2)}:1)`);
        else if (ratio < (large ? 3 : 4.5)) add('low-contrast', el, `${ratio.toFixed(2)}:1 at ${fs.toFixed(0)}px`);
      }
    }

    // Skip fake controls inside non-interactive previews (pointer-events: none ancestors, e.g. scaled product demos).
    const inert = isInteractive && (() => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) if (getComputedStyle(n).pointerEvents === 'none' || n.inert || n.getAttribute('aria-hidden') === 'true') return true; return false; })();
    if (isInteractive && !inert) {
      const r = el.getBoundingClientRect();
      if (Math.min(r.width, r.height) < 24) add('target-under-24px', el, `${Math.round(r.width)}x${Math.round(r.height)}`);
      else if (Math.min(r.width, r.height) < 44) add('target-under-44px-touch', el, `${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  return { url: location.href, viewport: `${innerWidth}x${innerHeight}`, rules: out };
}
