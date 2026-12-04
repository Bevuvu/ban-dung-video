/* Bàn dựng video — máy sáng tác nhạc nền và hiệu ứng âm thanh ngay trên máy.
   Không tải gì từ mạng, không dùng mẫu nhạc của ai: mọi nốt, mọi tiếng trống đều được tổng hợp bằng toán,
   nên đăng TikTok, Facebook, YouTube không lo bị bắt bản quyền.
   Nhạc được viết đúng độ dài video: chọn nhịp (BPM) sao cho phách mạnh rơi trúng các chỗ cắt cảnh,
   hợp âm cuối ngân đúng lúc video hết. */
(function (root) {
  'use strict';
  const SR = 44100, TAU = Math.PI * 2;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function rng(seed) { let s = (seed >>> 0) || 0x9e3779b9; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  /* ---------------- bộ lọc ---------------- */
  function biquad(type, f, Q, gainDb) {
    const w = TAU * Math.min(f, SR * .45) / SR, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * (Q || .707));
    let b0, b1, b2, a0, a1, a2; const A = Math.pow(10, (gainDb || 0) / 40);
    if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
    else { const sq = 2 * Math.sqrt(A) * al;
      if (type === 'ls') { b0 = A * ((A + 1) - (A - 1) * cs + sq); b1 = 2 * A * ((A - 1) - (A + 1) * cs); b2 = A * ((A + 1) - (A - 1) * cs - sq); a0 = (A + 1) + (A - 1) * cs + sq; a1 = -2 * ((A - 1) + (A + 1) * cs); a2 = (A + 1) + (A - 1) * cs - sq; }
      else { b0 = A * ((A + 1) + (A - 1) * cs + sq); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - sq); a0 = (A + 1) - (A - 1) * cs + sq; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - sq; } }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return function (a) { for (let i = 0; i < a.length; i++) { const x = a[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; a[i] = y; } return a; };
  }
  /* bộ lọc thay đổi tần số theo thời gian (quét): trả về lp, bp, hp */
  function SVF() { this.a = 0; this.b = 0; this.bp = 0; this.hp = 0; }
  SVF.prototype.step = function (x, f, q) {
    const g = Math.tan(Math.PI * Math.min(f, SR * .45) / SR), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    const v3 = x - this.b, v1 = a1 * this.a + a2 * v3, v2 = this.b + a2 * this.a + a3 * v3;
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.bp = v1; this.hp = x - k * v1 - v2; return v2;
  };
  const blep = (t, dt) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };
  function noiseGen(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; }; }

  /* ---------------- nhạc cụ (trả về tín hiệu mono, hoặc {L,R}) ---------------- */
  const INS = {};
  /* đàn điện Rhodes: FM, tiếng ấm, có tiếng "keng" nhẹ lúc gõ */
  INS.epiano = (f, dur, v) => {
    const n = Math.ceil((dur + .3) * SR), o = new Float32Array(n), w = TAU * f / SR, dec = 1 + f / 800, rs = dur * SR;
    let ph = 0, rel = 1; const rk = Math.exp(-14 / SR);
    for (let i = 0; i < n; i++) { const t = i / SR, I = (.2 + 1.3 * v) * Math.exp(-t * 4.5) + .22;
      if (i > rs) rel *= rk;
      o[i] = (Math.sin(ph + I * Math.sin(ph)) + .1 * v * Math.sin(ph * 14.02) * Math.exp(-t * 30)) * Math.exp(-t * dec) * (i < 90 ? i / 90 : 1) * rel * v; ph += w; }
    return o;
  };
  /* piano cơ: nhiều họa âm hơi lệch (như dây đàn thật), hai dây hơi lệch tạo độ "sống", tiếng búa gõ */
  INS.piano = (f, dur, v) => {
    const L = Math.min(dur + .4, 6), n = Math.ceil(L * SR), o = new Float32Array(n), B = .00022 * Math.sqrt(f / 262);
    const np = Math.max(3, Math.min(11, Math.floor(9000 / f))), br = .35 + .6 * v, fr = Math.pow(f / 262, .45);
    for (let k = 1; k <= np; k++) { const fk = f * k * Math.sqrt(1 + B * k * k); if (fk > 15000) break;
      const a = Math.pow(br, k - 1) / Math.pow(k, .85), d1 = (.75 + .32 * k) * fr, d2 = d1 * .16;
      const dets = k < 5 ? [-.0007, .0007] : [0];
      for (const dt of dets) { const w = TAU * fk * (1 + dt) / SR, c2 = 2 * Math.cos(w); let y1 = Math.sin(-w), y2 = Math.sin(-2 * w);
        let e1 = a * .6 / dets.length, e2 = a * .4 / dets.length; const m1 = Math.exp(-d1 / SR), m2 = Math.exp(-d2 / SR);
        for (let i = 0; i < n; i++) { const y = c2 * y1 - y2; y2 = y1; y1 = y; o[i] += y * (e1 + e2); e1 *= m1; e2 *= m2; } } }
    const nz = noiseGen(f * 7 | 0), hn = Math.round(.005 * SR); for (let i = 0; i < hn; i++) o[i] += nz() * .05 * v * (1 - i / hn);
    const rs = Math.round(dur * SR), rk = Math.exp(-10 / SR); let rg = 1;
    for (let i = 0; i < n; i++) { if (i < 60) o[i] *= i / 60; if (i >= rs) { rg *= rk; o[i] *= rg; } o[i] *= v * .55; }
    return o;
  };
  /* dây gảy (guitar mộc) theo thuật toán Karplus-Strong */
  INS.guitar = (f, dur, v, x) => {
    const n = Math.ceil(Math.min(dur + .5, 4.5) * SR), o = new Float32Array(n), P = SR / f - .5, N = Math.max(2, Math.floor(P)), fr = P - N, C = (1 - fr) / (1 + fr);
    const buf = new Float32Array(N), nz = noiseGen(f * 1000 + (x && x.seed || 0) | 0), bright = (x && x.bright) || (.35 + .5 * v); let lp = 0;
    for (let i = 0; i < N; i++) { lp += (nz() - lp) * bright; buf[i] = lp; }
    let mean = 0; for (let i = 0; i < N; i++) mean += buf[i]; mean /= N; for (let i = 0; i < N; i++) buf[i] -= mean;
    const damp = (x && x.damp) || .9965; let p = 0, ax = 0, ay = 0; const rs = dur * SR, rk = Math.exp(-7 / SR); let rg = 1;
    for (let i = 0; i < n; i++) { const a0 = buf[p], a1 = buf[p + 1 < N ? p + 1 : 0], m = (a0 + a1) * .5 * damp, y = C * m + ax - C * ay; ax = m; ay = y; buf[p] = y; p = p + 1 < N ? p + 1 : 0;
      if (i > rs) rg *= rk; o[i] = a0 * rg * v; }
    return o;
  };
  /* tiếng gảy điện tử (pluck): 2 sóng răng cưa, bộ lọc đóng nhanh */
  INS.synpluck = (f, dur, v, x) => {
    const n = Math.ceil((Math.min(dur, 1.2) + .25) * SR), o = new Float32Array(n), d1 = f * 1.006 / SR, d2 = f * .994 / SR, op = (x && x.open) || 1;
    let p1 = 0, p2 = .37, l1 = 0, l2 = 0, a = 0; const rs = dur * SR;
    for (let i = 0; i < n; i++) { const t = i / SR; if ((i & 15) === 0) { const fc = 250 + 4200 * op * Math.exp(-t * 14) * (.5 + .5 * v); a = Math.exp(-TAU * fc / SR); }
      p1 += d1; if (p1 >= 1) p1 -= 1; p2 += d2; if (p2 >= 1) p2 -= 1;
      const s = (2 * p1 - 1 - blep(p1, d1)) + (2 * p2 - 1 - blep(p2, d2));
      l1 = l1 * a + s * (1 - a); l2 = l2 * a + l1 * (1 - a);
      const e = Math.exp(-t * 4.2) * (i < 40 ? i / 40 : 1) * (i > rs ? Math.exp(-(i - rs) * 12 / SR) : 1); o[i] = l2 * e * v * .55; }
    return o;
  };
  /* chuông/ đàn phiến (glockenspiel) */
  INS.bell = (f, dur, v) => {
    const n = Math.ceil(Math.min(dur + 1.4, 3.2) * SR), o = new Float32Array(n), w = TAU * f / SR; let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR;
      o[i] = (Math.sin(ph) * Math.exp(-t * 2.4) + .32 * Math.sin(ph * 2.756) * Math.exp(-t * 6) + .12 * Math.sin(ph * 5.404) * Math.exp(-t * 11)) * (i < 30 ? i / 30 : 1) * v * .6; ph += w; }
    return o;
  };
  /* giai điệu điện tử sáng (lead) có rung tiếng */
  INS.lead = (f, dur, v) => {
    const n = Math.ceil((dur + .15) * SR), o = new Float32Array(n); let p = 0, q = .5, l1 = 0, l2 = 0; const a = Math.exp(-TAU * 3200 / SR), rs = dur * SR;
    for (let i = 0; i < n; i++) { const t = i / SR, vib = 1 + .005 * Math.sin(TAU * 5.5 * t) * clamp((t - .18) * 4, 0, 1), dt = f * vib / SR;
      p += dt; if (p >= 1) p -= 1; q += dt * 1.003; if (q >= 1) q -= 1;
      const saw = 2 * p - 1 - blep(p, dt), sq = (q < .5 ? 1 : -1) + blep(q, dt) - blep((q + .5) % 1, dt);
      l1 = l1 * a + (saw * .6 + sq * .4) * (1 - a); l2 = l2 * a + l1 * (1 - a);
      const e = Math.min(1, t / .012) * (.75 + .25 * Math.exp(-t * 6)) * (i > rs ? Math.exp(-(i - rs) * 18 / SR) : 1); o[i] = l2 * e * v * .4; }
    return o;
  };
  /* bè đệm (pad) và dàn dây (strings): nhiều sóng lệch nhau, tiếng rộng hai bên tai */
  function ensemble(f, dur, v, x) {
    const att = x.att, rel = x.rel, n = Math.ceil((dur + rel) * SR), L = new Float32Array(n), R = new Float32Array(n);
    const det = [-.006, -.002, .0025, .0065], ph = [.11, .53, .29, .81], a = Math.exp(-TAU * x.cut / SR); let l1 = 0, l2 = 0, r1 = 0, r2 = 0; const rs = dur * SR, rk = Math.exp(-3 / (rel * SR)); let rg = 1;
    for (let i = 0; i < n; i++) { const t = i / SR, vib = x.vib ? 1 + .0035 * Math.sin(TAU * 5.1 * t) * clamp((t - .3) * 2, 0, 1) : 1; let sl = 0, sr = 0;
      for (let k = 0; k < 4; k++) { const dt = f * (1 + det[k]) * vib / SR; ph[k] += dt; if (ph[k] >= 1) ph[k] -= 1; const s = 2 * ph[k] - 1 - blep(ph[k], dt); if (k & 1) sr += s; else sl += s; if (k === 1 || k === 2) { sl += s * .5; sr += s * .5; } }
      l1 = l1 * a + sl * (1 - a); l2 = l2 * a + l1 * (1 - a); r1 = r1 * a + sr * (1 - a); r2 = r2 * a + r1 * (1 - a);
      const e0 = t < att ? Math.sin(t / att * Math.PI / 2) : 1; if (i > rs) rg *= rk; const e = e0 * rg * v * .16; L[i] = l2 * e; R[i] = r2 * e; }
    return { L, R };
  }
  INS.pad = (f, dur, v) => ensemble(f, dur, v, { att: .7, rel: 1.3, cut: 1300 });
  INS.strings = (f, dur, v) => ensemble(f, dur, v, { att: .28, rel: .7, cut: 2600, vib: 1 });
  INS.stac = (f, dur, v) => ensemble(f, Math.min(dur, .18), v * 1.4, { att: .012, rel: .12, cut: 2200 });
  /* bass */
  INS.sub = (f, dur, v) => {
    const n = Math.ceil((dur + .06) * SR), o = new Float32Array(n), w = TAU * f / SR, rs = dur * SR; let ph = 0;
    for (let i = 0; i < n; i++) { const s = Math.sin(ph) + .22 * Math.sin(2 * ph) + .06 * Math.sin(3 * ph); ph += w;
      const e = Math.min(1, i / 180) * (i > rs ? Math.max(0, 1 - (i - rs) / (.06 * SR)) : 1); o[i] = Math.tanh(s * 1.3) * e * v * .55; }
    return o;
  };
  /* huýt sáo: sóng sin trong, vào nốt hơi luyến từ dưới lên, rung nhẹ, có hơi gió */
  INS.whistle = (f, dur, v, x) => {
    const n = Math.ceil((dur + .09) * SR), o = new Float32Array(n), nz = noiseGen((f * 13) | 0), bp = new SVF(), rs = dur * SR, sc = x && x.scoop != null ? x.scoop : .035; let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR, vb = Math.sin(TAU * 5.6 * t + 1.3) * clamp((t - .12) * 5, 0, 1), fi = f * (1 + .011 * vb) * (1 - sc * Math.exp(-t * 45)); ph += TAU * fi / SR;
      bp.step(nz(), fi, 5); const e = Math.min(1, t / .028) * (1 + .06 * vb) * (i > rs ? Math.exp(-(i - rs) / (.03 * SR)) : 1);
      o[i] = (Math.sin(ph) + .035 * Math.sin(2 * ph) + bp.bp * .3) * e * v * .5; }
    return o;
  };
  /* ukulele: dây gảy ngắn, sáng */
  INS.uke = (f, dur, v, x) => INS.guitar(f, dur, v, Object.assign({ bright: .6, damp: .9935 }, x || {}));
  INS.sawbass = (f, dur, v) => {
    const n = Math.ceil((dur + .05) * SR), o = new Float32Array(n), dt = f / SR, rs = dur * SR; let p = 0, l1 = 0, l2 = 0, a = 0, ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; if ((i & 15) === 0) a = Math.exp(-TAU * (160 + 1100 * Math.exp(-t * 16)) / SR);
      p += dt; if (p >= 1) p -= 1; ph += TAU * f / SR; const s = (2 * p - 1 - blep(p, dt)) * .7 + Math.sin(ph) * .6;
      l1 = l1 * a + s * (1 - a); l2 = l2 * a + l1 * (1 - a); const e = Math.min(1, i / 60) * (i > rs ? Math.max(0, 1 - (i - rs) / (.05 * SR)) : 1); o[i] = l2 * e * v * .7; }
    return o;
  };

  /* ---------------- nhạc cụ thu âm thật ----------------
     Tiếng đàn thật lấy từ bộ mẫu VSCO 2 Community Edition (Versilian Studios, giấy phép CC0 – dùng tự do,
     kể cả thương mại, không cần ghi công): piano, đàn hạc, chuông glockenspiel, marimba, xylophone,
     violin và cello gảy (pizzicato), lắc shaker, claves. Mỗi nốt được dịch cao độ từ mẫu gần nhất. */
  const KIT = { s: {}, ready: false, p: null };
  function setKit(obj) { for (const k in obj) KIT.s[k] = obj[k].slice().sort((a, b) => a.m - b.m); KIT.ready = Object.keys(KIT.s).length > 0; }
  function trimHead(d) { let pk = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
    const th = pk * .02; let i0 = 0; while (i0 < d.length && Math.abs(d[i0]) < th) i0++; i0 = Math.max(0, i0 - Math.round(.002 * SR)); return i0 ? d.subarray(i0) : d; }
  function loadKit(base) {
    if (KIT.ready) return Promise.resolve(true); if (KIT.p) return KIT.p;
    base = base || 'nhac/mau/';
    KIT.p = (async () => {
      const j = await (await fetch(base + 'kit.json')).json(), AC = root.OfflineAudioContext || root.webkitOfflineAudioContext, ac = new AC(1, SR, SR), out = {};
      const dec = ab => new Promise((ok, no) => { const r = ac.decodeAudioData(ab, ok, no); if (r && r.then) r.then(ok, no); });
      const jobs = []; for (const ins in j) for (const m of j[ins]) jobs.push(fetch(base + ins + '-' + m + '.mp3').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(dec).then(bf => { (out[ins] = out[ins] || []).push({ m, d: trimHead(bf.getChannelData(0)) }); }));
      await Promise.all(jobs); setKit(out); return true;
    })().catch(e => { KIT.p = null; if (root.console) console.warn('Không tải được bộ nhạc cụ thật, dùng tiếng tổng hợp', e); return false; });
    return KIT.p;
  }
  const SAMP = { piano: { rel: .3, lp: 1 }, harp: { rel: .35, lp: 1 }, glock: { rel: .5 }, xylo: { rel: .12 }, marimba: { rel: .2 }, pizz: { rel: .1 }, pizzlo: { rel: .12 }, shaker: { rel: .05 }, claves: { rel: .05 } };
  const SFB = { glock: 'bell', xylo: 'bell', marimba: 'bell', harp: 'guitar', pizz: 'guitar', pizzlo: 'guitar' }; /* khi chưa tải được mẫu */
  function sampled(ins, m, dur, v) {
    const set = KIT.s[ins]; let b = set[0];
    for (const s of set) { const d1 = Math.abs(s.m - m), d0 = Math.abs(b.m - m); if (d1 < d0 || (d1 === d0 && s.m > m)) b = s; }
    const r = Math.pow(2, (m - b.m) / 12), d = b.d, cf = SAMP[ins] || {}, rel = cf.rel || .12;
    const n = Math.max(2, Math.min(Math.floor((d.length - 2) / r), Math.ceil((dur + rel) * SR))), o = new Float32Array(n), rs = dur * SR, rk = Math.exp(-4.6 / (rel * SR));
    const a = cf.lp ? Math.exp(-TAU * (1400 + 11000 * v * v) / SR) : 0; let g = 1, lp = 0;
    for (let i = 0; i < n; i++) { const p = i * r, j = p | 0, f = p - j; let s = d[j] + (d[j + 1] - d[j]) * f;
      if (a) { lp = lp * a + s * (1 - a); s = lp; } if (i > rs) g *= rk; o[i] = s * g * v; }
    const fo = Math.min(n, 64); for (let i = 0; i < fo; i++) o[n - 1 - i] *= i / fo;
    return o;
  }

  /* ---------------- trống, bộ gõ ---------------- */
  const DR = {};
  DR.kick = (v, x) => { x = x || {}; const n = Math.round((x.len || .45) * SR), o = new Float32Array(n), nz = noiseGen(77); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR, f = (x.lo || 46) + (x.hi || 105) * Math.exp(-t * (x.sw || 30)); ph += TAU * f / SR;
      let s = Math.sin(ph) * Math.exp(-t * (x.dec || 8)); if (i < 100) s += nz() * (x.click || .2) * (1 - i / 100); if (x.drive) s = Math.tanh(s * x.drive) / Math.tanh(x.drive); o[i] = s * v; }
    return o; };
  DR.snare = (v, x) => { x = x || {}; const n = Math.round(.32 * SR), o = new Float32Array(n), nz = noiseGen(31); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (x.tone || 190) * (1 + .5 * Math.exp(-t * 40)) / SR; o[i] = nz() * Math.exp(-t * (x.dec || 15)) * .7 + Math.sin(ph) * Math.exp(-t * 28) * .55; }
    biquad('bp', x.bp || 2400, .55)(o); biquad('hp', 150, .7)(o); if (x.lp) biquad('lp', x.lp, .7)(o); for (let i = 0; i < n; i++) o[i] *= v * 1.7; return o; };
  DR.clap = (v) => { const n = Math.round(.3 * SR), o = new Float32Array(n), nz = noiseGen(5);
    for (let i = 0; i < n; i++) { const t = i / SR; let e = Math.exp(-t * 14) * .6; for (const d of [0, .011, .023]) if (t >= d && t < d + .009) e = Math.max(e, Math.exp(-(t - d) * 220)); o[i] = nz() * e; }
    biquad('bp', 1400, .9)(o); biquad('hp', 600, .7)(o); for (let i = 0; i < n; i++) o[i] *= v * 2.3; return o; };
  DR.hat = (v, x) => { const open = x && x.open, n = Math.round((open ? .42 : .07) * SR), o = new Float32Array(n), nz = noiseGen(open ? 91 : 19);
    const fr = [205.3, 304.4, 369.6, 522.7, 540, 800].map(f => f * 2.3 / SR), ph = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) { const t = i / SR; let m = 0; for (let k = 0; k < 6; k++) { ph[k] += fr[k]; if (ph[k] >= 1) ph[k] -= 1; m += ph[k] < .5 ? 1 : -1; }
      o[i] = (m * .12 + nz() * .55) * Math.exp(-t * (open ? 7 : 75)); }
    biquad('hp', 7200, .7)(o); biquad('hp', 7200, .7)(o); for (let i = 0; i < n; i++) o[i] *= v * 1.6; return o; };
  DR.shaker = (v) => { const n = Math.round(.12 * SR), o = new Float32Array(n), nz = noiseGen(55);
    for (let i = 0; i < n; i++) { const t = i / SR; o[i] = nz() * Math.min(1, t / .018) * Math.exp(-t * 38); } biquad('bp', 6500, 1.2)(o); for (let i = 0; i < n; i++) o[i] *= v * 1.6; return o; };
  DR.rim = (v) => { const n = Math.round(.08 * SR), o = new Float32Array(n); let ph = 0; const nz = noiseGen(9);
    for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * 1650 / SR; o[i] = (Math.sin(ph) * .6 + nz() * .4) * Math.exp(-t * 70); } biquad('hp', 400, .7)(o); for (let i = 0; i < n; i++) o[i] *= v; return o; };
  DR.taiko = (v) => { const n = Math.round(1.3 * SR), o = new Float32Array(n), nz = noiseGen(13); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (58 + 40 * Math.exp(-t * 18)) / SR; o[i] = Math.sin(ph) * Math.exp(-t * 3.2) + nz() * Math.exp(-t * 26) * .35; }
    biquad('lp', 1600, .7)(o); for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] * 1.6) * v * .9; return o; };
  DR.crash = (v) => { const n = Math.round(2.6 * SR), o = new Float32Array(n), nz = noiseGen(3);
    for (let i = 0; i < n; i++) { const t = i / SR; o[i] = nz() * Math.exp(-t * 1.5) * Math.min(1, t / .003); } biquad('hp', 3500, .6)(o); biquad('peak', 7000, 1, 4)(o); for (let i = 0; i < n; i++) o[i] *= v * .55; return o; };
  DR.boom = (v) => { const n = Math.round(3 * SR), o = new Float32Array(n), nz = noiseGen(17); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (34 + 60 * Math.exp(-t * 9)) / SR; o[i] = Math.sin(ph) * Math.exp(-t * 1.4) + nz() * Math.exp(-t * 9) * .4; }
    biquad('lp', 2200, .7)(o); for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] * 1.8) * v * .8; return o; };
  DR.revcym = (v, x) => { const L = (x && x.len) || 1.6, n = Math.round(L * SR), o = new Float32Array(n), nz = noiseGen(29);
    for (let i = 0; i < n; i++) { const t = i / SR; o[i] = nz() * Math.pow(t / L, 2.6); } biquad('hp', 4000, .7)(o); for (let i = 0; i < n; i++) o[i] *= v * .45; return o; };

  /* ---------------- hòa âm ---------------- */
  const SC = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], hminor: [0, 2, 3, 5, 7, 8, 11] };
  function chordOf(root, sc, deg, ext) { const st = [0, 2, 4]; if (ext >= 7) st.push(6); if (ext >= 9) st.push(8);
    return st.map(k => root + sc[(deg + k) % 7] + 12 * Math.floor((deg + k) / 7)); }
  /* xếp nốt hợp âm cho gần với hợp âm trước (chuyển giọng mượt) */
  function voice(notes, center, prev) {
    const pcs = notes.map(n => ((n % 12) + 12) % 12); let best = null, bs = Infinity;
    for (let r = 0; r < pcs.length; r++) { const v = []; let last = -99;
      for (let k = 0; k < pcs.length; k++) { let n = pcs[(r + k) % pcs.length]; while (n <= last) n += 12; v.push(n); last = n; }
      for (let sh = -36; sh <= 48; sh += 12) { const w = v.map(n => n + sh); const mid = (w[0] + w[w.length - 1]) / 2; let s = Math.abs(mid - center) * .6;
        if (prev) for (let k = 0; k < Math.min(prev.length, w.length); k++) s += Math.abs(w[k] - prev[k]);
        if (s < bs) { bs = s; best = w; } } }
    return best;
  }
  /* giai điệu: một ý nhạc 2 ô nhịp lặp lại có biến tấu, phách mạnh rơi vào nốt hợp âm */
  function melody(R, bars, chordAt, sc, root, lo, hi, rhy, startBar, endBar, density) {
    const ev = []; const scaleN = []; for (let m = lo - 12; m <= hi + 12; m++) if (sc.includes(((m - root) % 12 + 12) % 12)) scaleN.push(m);
    const near = (m, set) => { let b = set[0], d = 99; for (const s of set) { const dd = Math.abs(s - m); if (dd < d) { d = dd; b = s; } } return b; };
    const stepFrom = (m, k) => { let i = scaleN.indexOf(near(m, scaleN)); i = clamp(i + k, 0, scaleN.length - 1); return scaleN[i]; };
    let motif = null; let cur = Math.round((lo + hi) / 2);
    for (let b = startBar; b + 1 < endBar; b += 2) {
      const phrase = ((b - startBar) / 2) | 0, isB = phrase % 4 === 2, fresh = !motif || isB;
      if (fresh) { const notes = []; let m = cur; const r = rhy[(R() * rhy.length) | 0];
        for (const [st, ln] of r) { if (R() > density && notes.length) continue; const strong = st % 8 === 0;
          const ch = chordAt(b + (st >= 16 ? 1 : 0)).map(n => n % 12);
          const tones = []; for (let q = lo; q <= hi; q++) if (ch.includes(((q % 12) + 12) % 12)) tones.push(q);
          if (strong || R() < .35) m = near(m + ((R() * 5) | 0) - 2, tones); else m = stepFrom(m, R() < .5 ? -1 : 1);
          m = clamp(m, lo, hi); notes.push([st, ln, m]); }
        if (!isB) motif = notes;
        for (const [st, ln, m] of notes) ev.push({ bar: b + (st >= 16 ? 1 : 0), step: st % 16, len: ln, m, v: st % 8 === 0 ? .85 : .7 });
        cur = notes.length ? notes[notes.length - 1][2] : cur; }
      else { for (const [st, ln, m0] of motif) { const ch = chordAt(b + (st >= 16 ? 1 : 0)).map(n => n % 12);
          let m = m0; if (st % 8 === 0 && !ch.includes(((m % 12) + 12) % 12)) { const tones = []; for (let q = lo; q <= hi; q++) if (ch.includes(((q % 12) + 12) % 12)) tones.push(q); m = near(m, tones); }
          ev.push({ bar: b + (st >= 16 ? 1 : 0), step: st % 16, len: ln, m, v: st % 8 === 0 ? .85 : .7 }); } } }
    return ev;
  }
  const RHY = {
    hook: [[[0, 2], [3, 1], [4, 2], [6, 2], [8, 4], [14, 2], [16, 2], [19, 1], [20, 2], [22, 2], [24, 6]], [[0, 3], [3, 3], [6, 2], [8, 2], [10, 2], [12, 4], [16, 3], [19, 3], [22, 2], [24, 8]]],
    sparse: [[[0, 3], [3, 3], [6, 2], [8, 6], [16, 3], [19, 3], [22, 2], [24, 8]], [[2, 2], [4, 4], [10, 2], [12, 4], [18, 2], [20, 4], [26, 6]]],
    happy: [[[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4], [16, 2], [18, 2], [20, 4], [24, 8]], [[0, 2], [2, 2], [4, 2], [6, 2], [8, 6], [16, 2], [18, 2], [20, 2], [22, 2], [24, 8]]],
    slow: [[[0, 6], [6, 2], [8, 8], [16, 4], [20, 4], [24, 8]], [[0, 4], [4, 4], [8, 8], [16, 6], [22, 2], [24, 8]]],
    lofi: [[[2, 2], [4, 4], [10, 2], [12, 6], [18, 2], [20, 4], [26, 6]], [[0, 3], [3, 3], [8, 4], [16, 2], [18, 2], [20, 8]]],
    epic: [[[0, 8], [8, 8], [16, 6], [22, 2], [24, 8]], [[0, 6], [6, 2], [8, 8], [16, 8], [24, 8]]]
  };

  /* câu nhạc chủ đề viết sẵn (dễ nhớ): mỗi câu 4 ô nhịp trên 4 hợp âm, lặp lại 2 lần (lần sau đổi ô cuối).
     Nốt ghi [vị trí theo 1/16 ô nhịp, độ dài, bậc trong gam] — 0 = chủ âm (Đô), 7 = Đô cao, -2 = La thấp.
     Phách mạnh luôn rơi vào nốt của hợp âm. cad: 2 ô nhịp kết (hợp âm IV – V) dẫn về hợp âm chủ cuối bài. */
  const HOOKS = {
    vui: [
      { prog: [0, 5, 3, 4], A: [[[0, 2, 4], [2, 2, 4], [4, 2, 5], [6, 2, 4], [8, 4, 2], [14, 2, 0]], [[0, 3, 2], [3, 1, 1], [4, 4, 0], [10, 2, -2], [12, 4, 0]], [[0, 2, 5], [2, 2, 5], [4, 2, 7], [6, 2, 5], [8, 4, 3], [14, 2, 3]], [[0, 2, 4], [2, 2, 6], [4, 2, 8], [6, 2, 6], [8, 8, 4]]],
        end: [[0, 2, 6], [2, 2, 8], [4, 2, 6], [6, 2, 4], [8, 4, 1], [12, 4, -1]] },
      { prog: [0, 4, 5, 3], A: [[[0, 3, 7], [3, 3, 6], [6, 2, 4], [10, 2, 2], [12, 2, 4], [14, 2, 4]], [[0, 3, 6], [3, 3, 4], [6, 2, 1], [10, 2, 1], [12, 2, 4], [14, 2, 4]], [[0, 3, 7], [3, 3, 5], [6, 2, 2], [10, 2, 2], [12, 2, 3], [14, 2, 2]], [[0, 2, 3], [2, 2, 2], [4, 2, 3], [6, 2, 5], [8, 8, 4]]],
        end: [[0, 2, 3], [2, 2, 5], [4, 2, 7], [6, 2, 5], [8, 4, 3], [12, 4, 4]], cadV: [[0, 2, 4], [2, 2, 6], [4, 2, 8], [6, 2, 6], [8, 4, 4], [12, 4, 1]] },
      { prog: [0, 3, 0, 4], A: [[[0, 2, 0], [2, 2, 2], [4, 2, 4], [6, 2, 7], [8, 2, 6], [10, 2, 7], [12, 4, 4]], [[0, 2, 5], [2, 2, 3], [4, 2, 5], [6, 2, 7], [8, 4, 5], [12, 4, 3]], [[0, 2, 4], [2, 2, 2], [4, 2, 4], [6, 2, 7], [8, 2, 6], [10, 2, 4], [12, 4, 2]], [[0, 2, 1], [2, 2, 4], [4, 2, 6], [6, 2, 4], [8, 8, 1]]],
        end: [[0, 2, 1], [2, 2, 4], [4, 2, 6], [6, 2, 8], [8, 8, 6]] },
      { prog: [0, 4, 5, 3], A: [[[0, 2, 4], [2, 2, 4], [4, 4, 4], [8, 2, 2], [10, 2, 4], [12, 4, 5]], [[0, 2, 4], [2, 2, 4], [4, 4, 4], [8, 2, 1], [10, 2, 4], [12, 4, 6]], [[0, 2, 7], [2, 2, 7], [4, 4, 7], [8, 2, 5], [10, 2, 7], [12, 4, 9]], [[0, 2, 8], [2, 2, 7], [4, 2, 5], [6, 2, 3], [8, 8, 5]]],
        end: [[0, 2, 8], [2, 2, 7], [4, 2, 5], [6, 2, 7], [8, 4, 8], [12, 4, 9]], cadV: [[0, 2, 8], [2, 2, 6], [4, 2, 4], [6, 2, 6], [8, 8, 8]] }
    ],
    /* rón rén (gam thứ hòa âm): nốt ngắn nhón chân, đi lên rồi trượt về chủ âm */
    ron: [
      { prog: [0, 3, 4, 0], A: [[[0, 1, 0], [2, 1, 2], [4, 1, 4], [6, 1, 7], [8, 1, 6], [10, 1, 7], [12, 2, 4]], [[0, 1, 3], [2, 1, 5], [4, 1, 7], [6, 1, 5], [8, 2, 3], [12, 1, 2], [14, 1, 1]], [[0, 1, 1], [2, 1, 4], [4, 1, 6], [6, 1, 4], [8, 1, 1], [10, 1, -1], [12, 2, 1]], [[0, 2, 0], [4, 1, 4], [6, 1, 3], [8, 1, 2], [10, 1, 1], [12, 2, 0]]],
        end: [[0, 1, 0], [2, 1, 0], [4, 1, 0], [8, 2, 7], [12, 1, 4]], cadIV: [[0, 1, 3], [2, 1, 5], [4, 1, 7], [6, 1, 5], [8, 2, 3], [12, 1, 2], [14, 1, 1]], cadV: [[0, 1, 1], [2, 1, 4], [4, 1, 6], [6, 1, 4], [8, 1, 1], [10, 1, -1], [12, 2, 1]] },
      { prog: [0, 5, 3, 4], A: [[[0, 1, 4], [3, 1, 4], [4, 1, 2], [6, 1, 0], [8, 2, 4], [12, 1, 5], [14, 1, 4]], [[0, 1, 5], [3, 1, 5], [4, 1, 2], [6, 1, 0], [8, 2, 5], [12, 1, 7], [14, 1, 5]], [[0, 1, 3], [3, 1, 3], [4, 1, 5], [6, 1, 3], [8, 2, 0], [12, 1, 2], [14, 1, 3]], [[0, 1, 4], [2, 1, 6], [4, 1, 8], [6, 1, 6], [8, 1, 4], [10, 1, 1], [12, 2, -1]]],
        end: [[0, 1, 4], [2, 1, 4], [4, 1, 6], [6, 1, 6], [8, 1, 8], [10, 1, 8], [12, 2, 6]] }
    ],
    nhe: [
      { prog: [3, 4, 2, 5], A: [[[0, 6, 7], [6, 2, 5], [8, 4, 4], [12, 4, 5]], [[0, 6, 6], [6, 2, 4], [8, 8, 8]], [[0, 6, 6], [6, 2, 4], [8, 4, 2], [12, 4, 4]], [[0, 4, 7], [4, 4, 6], [8, 8, 5]]],
        end: [[0, 4, 5], [4, 4, 7], [8, 4, 9], [12, 4, 8]], cadIV: [[0, 6, 7], [6, 2, 5], [8, 4, 4], [12, 4, 3]], cadV: [[0, 6, 6], [6, 2, 4], [8, 4, 8], [12, 4, 6]] },
      { prog: [0, 4, 5, 3], A: [[[0, 4, 4], [4, 4, 2], [8, 6, 4], [14, 2, 5]], [[0, 4, 4], [4, 2, 1], [6, 2, 2], [8, 8, 1]], [[0, 4, 0], [4, 4, 2], [8, 6, 5], [14, 2, 4]], [[0, 4, 5], [4, 2, 3], [6, 2, 2], [8, 8, 0]]],
        end: [[0, 4, 5], [4, 4, 7], [8, 4, 5], [12, 4, 4]], cadV: [[0, 4, 4], [4, 4, 6], [8, 8, 1]] },
      { prog: [0, 5, 3, 4], A: [[[0, 2, 2], [2, 2, 4], [4, 8, 7], [12, 4, 6]], [[0, 8, 5], [8, 2, 4], [10, 2, 2], [12, 4, 0]], [[0, 2, 0], [2, 2, 3], [4, 8, 5], [12, 4, 4]], [[0, 8, 1], [8, 4, -1], [12, 4, 1]]],
        end: [[0, 4, 4], [4, 4, 1], [8, 4, -1], [12, 4, 4]], cadV: [[0, 4, 4], [4, 4, 1], [8, 8, -1]] }
    ]
  };

  /* ---------------- phong cách ---------------- */
  const STYLES = {
    vuinhon: { name: 'Vui nhộn bắt tai', bpm: [108, 120], sc: 'major', root: [62, 67], hooks: HOOKS.vui, rev: [.78, .45, .14], kit: 1, mix: { whistle: .335, pizzlo: 1.03, pizz: 2.14, uke: .785, marimba: 1.1, kick: .4, clap: 1.53, shaker: 3.67, claves: 2.19, xylo: 1.48 } },
    nhietdoi: { name: 'Marimba nhiệt đới', bpm: [100, 108], sc: 'major', root: [62, 67], hooks: HOOKS.vui, rev: [.8, .45, .16], side: .5, kit: 1, mix: { marimba: 1.15, whistle: .35, pizzlo: 1.02, kick: .355, clap: 1.55, shaker: 3.55, pad: .5, xylo: 2.56, glock: 1.1, revcym: .7 } },
    tinhnghich: { name: 'Rón rén tinh nghịch', bpm: [100, 112], sc: 'hminor', root: [62, 67], hooks: HOOKS.ron, rev: [.75, .5, .14], kit: 1, mix: { pizz: 4.7, pizzlo: 1.08, rim: 1.9, claves: 2.1, kick: .41, shaker: 3.8, xylo: 2.85 } },
    jazz: { name: 'Jazz quán ăn', bpm: [112, 126], sc: 'major', root: [60, 65], hooks: HOOKS.vui, ext: 7, swing: .3, rev: [.8, .45, .2], kit: 1, mix: { piano: .65, pizzlo: 1.27, hat: 2.3, rim: 2.9, shaker: 4, kick: .48 } },
    lofidan: { name: 'Lofi piano thư giãn', bpm: [72, 82], sc: 'major', root: [60, 65], hooks: HOOKS.nhe, ext: 7, swing: .22, rev: [.84, .45, .3], lp: 6800, crackle: 1, kit: 1, mix: { piano: .71, sub: .24, kick: .46, snare: 1.92, hat: 22, glock: 1.6 } },
    nhenhang: { name: 'Nhẹ nhàng trong trẻo', bpm: [78, 90], sc: 'major', root: [60, 65], hooks: HOOKS.nhe, ext: 7, rev: [.86, .4, .3], kit: 1, mix: { harp: 3.2, pad: .8, kick: .7, clap: 4.5, shaker: 4.8, glock: 2.57 } },
    lofi: { name: 'Lofi nhẹ nhàng', bpm: [72, 86], sc: 'major', swing: .2, root: [57, 64], progs: [[[1, 7], [4, 7], [0, 9], [5, 7]], [[0, 9], [5, 7], [1, 7], [4, 7]], [[3, 9], [2, 7], [1, 7], [4, 7]]], rev: [.82, .45, .3], lp: 7800, crackle: 1 },
    piano: { name: 'Piano tâm trạng', bpm: [62, 74], sc: 'major', root: [55, 62], progs: [[[5, 5], [3, 9], [0, 5], [4, 5]], [[0, 9], [4, 5], [5, 7], [3, 9]], [[5, 7], [4, 5], [3, 9], [4, 5]]], rev: [.88, .35, .42] },
    banhang: { name: 'Bán hàng sôi động', bpm: [118, 126], sc: 'major', root: [57, 62], progs: [[[0, 5], [4, 5], [5, 5], [3, 5]], [[5, 5], [3, 5], [0, 5], [4, 5]]], rev: [.78, .4, .18], side: 1 },
    congnghe: { name: 'Công nghệ hiện đại', bpm: [100, 112], sc: 'major', root: [57, 63], progs: [[[0, 9], [2, 7], [5, 7], [3, 9]], [[5, 7], [3, 9], [0, 9], [4, 9]]], rev: [.8, .4, .22], side: .6 },
    acoustic: { name: 'Vui tươi mộc mạc', bpm: [96, 108], sc: 'major', root: [55, 62], progs: [[[0, 5], [4, 5], [5, 5], [3, 5]], [[0, 5], [3, 5], [5, 5], [4, 5]]], rev: [.75, .45, .16] },
    dienanh: { name: 'Điện ảnh hùng tráng', bpm: [84, 96], sc: 'minor', root: [50, 57], progs: [[[0, 5], [5, 5], [2, 5], [6, 5]], [[0, 5], [3, 5], [5, 5], [4, 5]]], rev: [.9, .3, .32] }
  };

  /* chọn nhịp và độ lệch đầu bài để phách rơi trúng chỗ cắt cảnh */
  function fitTempo(st, D, cuts, R) {
    const [lo, hi] = st.bpm; let best = null, bs = -1;
    const cs = (cuts || []).filter(c => c > .3 && c < D - .5);
    for (let bpm = lo; bpm <= hi + 1e-6; bpm += .25) { const b = 60 / bpm;
      for (let ph = 0; ph < b * .75; ph += .01) { let s = 0;
        for (const c of cs) { const x = (c - ph) / (b / 2), k = Math.round(x), d = Math.abs(x - k) * b / 2, w = k % 2 === 0 ? (k % 8 === 0 ? 1.6 : 1) : .45; s += w * Math.exp(-d * d / (2 * .03 * .03)); }
        s += .25 * Math.exp(-ph * 4) + R() * .02;
        if (s > bs) { bs = s; best = { bpm, ph }; } } }
    if (!cs.length) best.bpm = Math.round(lo + (hi - lo) * (.35 + R() * .3));
    return best;
  }

  /* ---------------- trộn & hậu kỳ ---------------- */
  function reverb(L, R, room, damp, wet) {
    const n = L.length, oL = new Float32Array(n), oR = new Float32Array(n), cb = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], ap = [556, 441, 341, 225];
    for (let ch = 0; ch < 2; ch++) { const out = ch ? oR : oL, sp = ch ? 23 : 0;
      const bufs = cb.map(c => new Float32Array(c + sp)), idx = cb.map(() => 0), fs = cb.map(() => 0), abufs = ap.map(a => new Float32Array(a + sp)), aidx = ap.map(() => 0);
      for (let i = 0; i < n; i++) { const x = (L[i] + R[i]) * .015; let acc = 0;
        for (let k = 0; k < 8; k++) { const b = bufs[k], j = idx[k], y = b[j]; fs[k] = y * (1 - damp) + fs[k] * damp; b[j] = x + fs[k] * room; idx[k] = j + 1 < b.length ? j + 1 : 0; acc += y; }
        for (let k = 0; k < 4; k++) { const b = abufs[k], j = aidx[k], bv = b[j], o = -acc + bv; b[j] = acc + bv * .5; aidx[k] = j + 1 < b.length ? j + 1 : 0; acc = o; }
        out[i] = acc * wet; } }
    return [oL, oR];
  }
  function pingpong(L, R, dl, fb, mix) { const n = L.length, d = Math.round(dl * SR); if (d < 1) return; const bl = new Float32Array(d), br = new Float32Array(d); let j = 0;
    for (let i = 0; i < n; i++) { const yl = bl[j], yr = br[j]; bl[j] = L[i] + yr * fb; br[j] = R[i] * .3 + yl * fb; L[i] += yr * mix; R[i] += yl * mix; j = j + 1 < d ? j + 1 : 0; } }
  function limit(L, R, ceil) {
    const n = L.length, la = Math.round(.005 * SR), mx = new Float32Array(n), dq = new Int32Array(n + 1); let h = 0, t = 0;
    const pk = i => Math.max(Math.abs(L[i]), Math.abs(R[i]));
    for (let i = n - 1; i >= 0; i--) { while (t > h && pk(dq[t - 1]) <= pk(i)) t--; dq[t++] = i; while (dq[h] > i + la) h++; mx[i] = pk(dq[h]); }
    let g = 1; const at = Math.exp(-1 / (.0012 * SR)), rl = Math.exp(-1 / (.12 * SR));
    for (let i = 0; i < n; i++) { const want = mx[i] > ceil ? ceil / mx[i] : 1; g = want < g ? want + (g - want) * at : want + (g - want) * rl; if (g > want && mx[i] > ceil) g = Math.min(g, want * 1.0); L[i] *= g; R[i] *= g;
      if (L[i] > ceil) L[i] = ceil; else if (L[i] < -ceil) L[i] = -ceil; if (R[i] > ceil) R[i] = ceil; else if (R[i] < -ceil) R[i] = -ceil; }
  }
  function loud(L, R) { let s = 0, n = 0; const blk = 4410; const ms = [];
    for (let i = 0; i + blk <= L.length; i += blk) { let q = 0; for (let j = i; j < i + blk; j++) q += L[j] * L[j] + R[j] * R[j]; ms.push(q / (2 * blk)); }
    ms.sort((a, b) => b - a); const top = ms.slice(0, Math.max(1, Math.round(ms.length * .6))); for (const q of top) { s += q; n++; } return Math.sqrt(s / Math.max(1, n)); }

  /* ---------------- dựng bài ---------------- */
  function render(opt) {
    const st = STYLES[opt.style] || STYLES.lofi, D = Math.max(3, opt.dur || 30), N = Math.ceil(D * SR), R = rng((opt.seed || 1) * 2654435761);
    const fit = fitTempo(st, D, opt.cuts, R), bpm = fit.bpm, b = 60 / bpm, bar = 4 * b, ph = fit.ph;
    let K = Math.floor((D - 1.4 - ph) / bar); if (K < 1) K = 1; const F = ph + K * bar;
    const sc = SC[st.sc], root = st.root[0] + ((R() * (st.root[1] - st.root[0] + 1)) | 0), HK = st.hooks ? st.hooks[(R() * st.hooks.length) | 0] : null, prog = HK ? null : st.progs[(R() * st.progs.length) | 0];
    /* phong cách có câu chủ đề: hợp âm đi theo câu nhạc, 2 ô cuối là IV – V để kết tròn về hợp âm chủ */
    let mStart = 0; const hb = k => (((k - mStart) % 8) + 8) % 8, cadOn = k => HK && K - mStart >= 4 && k >= K - 2 && k < K;
    const hookDeg = k => cadOn(k) ? (k === K - 2 ? 3 : 4) : HK.prog[hb(k) % 4];
    const hookBar = k => { if (cadOn(k)) return k === K - 2 ? (HK.cadIV || HK.A[HK.prog.indexOf(3)]) : (HK.cadV || (HK.prog[3] === 4 ? HK.end : HK.A[HK.prog.indexOf(4)])); const h = hb(k); return h === 7 ? HK.end : HK.A[h % 4]; };
    const degM = d => root + sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
    const chordAt = k => { if (HK) return chordOf(root, sc, k >= K ? 0 : hookDeg(k), st.ext || 5); if (k >= K) return chordOf(root, sc, 0, st.sc === 'minor' ? 5 : 9); const p = prog[(((k - K) % prog.length) + prog.length) % prog.length]; return chordOf(root, sc, p[0], p[1]); };
    const degAt = k => k >= K ? 0 : HK ? hookDeg(k) : prog[(((k - K) % prog.length) + prog.length) % prog.length][0];
    const swing = st.swing || 0;
    const T = (k, beat) => { const e = beat * 2, i = Math.floor(e + 1e-6), odd = i % 2 === 1 && Math.abs(e - i) < 1e-6; return ph + (k * 4 + beat) * b + (odd ? swing * b / 2 : 0); };
    const intro = HK ? (K >= 4 && st !== STYLES.vuinhon ? 1 : 0) : K >= 7 ? (st === STYLES.piano ? 2 : 1) : 0, fillBar = K >= 4 ? K - 1 : -1;
    if (HK) mStart = intro; const hl = K - mStart, Bs = HK ? (hl >= 12 ? mStart + 8 : hl >= 7 ? mStart + 4 : hl >= 4 ? mStart + 2 : K) : K >= 6 ? Math.max(intro + 2, Math.round(K * .5)) : K;
    const E = []; /* sự kiện nốt */
    const add = (ins, m, t, dur, v, o) => { if (t < 0 || t > D) return; E.push(Object.assign({ ins, m, t: t + (R() - .5) * .008, dur, v: v * (.92 + R() * .16) }, o || {})); };
    const hit = (dr, t, v, o) => { if (t < 0 || t > D) return; E.push(Object.assign({ dr, t: t + (R() - .5) * .004, v: v * (.9 + R() * .2) }, o || {})); };
    const kicks = [];
    let prevV = null; const vc = k => { const v = voice(chordAt(k), opt.center || 62, prevV); prevV = v; return v; };
    const bassN = k => { let m = root + sc[degAt(k)] - 24; while (m > 47) m -= 12; while (m < 36) m += 12; return m; };
    const S = opt.style in STYLES ? opt.style : 'lofi';

    let prevU = null;
    for (let k = 0; k < K; k++) {
      const v = vc(k), bn = bassN(k), sec = k < intro ? 0 : k < Bs ? 1 : 2, en = [.55, .8, 1][sec];
      if (S === 'vuinhon') {
        const B = sec === 2;
        /* cello gảy "bùm" phách 1, 3 – violin gảy "chát" phách 2, 4 (kiểu nhạc nấu ăn tinh nghịch) */
        add('pizzlo', bn, T(k, 0), .9 * b, .95, { pan: -.12, rev: .08 }); add('pizzlo', bn + 7 > 52 ? bn - 5 : bn + 7, T(k, 2), .9 * b, .8, { pan: -.12, rev: .08 });
        if (B) add('pizzlo', bn + 12, T(k, 3.5), .4 * b, .45, { pan: -.12, rev: .08 });
        for (const bt of [1, 3]) for (const m of v) add('pizz', m, T(k, bt), .45 * b, (B ? .36 : .46) * en, { pan: (m - 62) / 18, rev: .12 });
        if (B) { /* ukulele quạt chả + marimba nảy phách lẻ */
          const cv = voice(chordAt(k), 67, prevU); prevU = cv; const uk = [cv[0], cv[1], cv[2], cv[0] + 12];
          for (const [bt, dir] of [[0, 1], [1, 1], [1.5, -1], [2.5, -1], [3, 1], [3.5, -1]]) { const ord = dir > 0 ? uk : uk.slice().reverse();
            ord.forEach((m, j) => add('uke', m, T(k, bt) + j * .01, .8 * b, (dir > 0 ? .42 : .28) * (1 - j * .05), { pan: .3, rev: .12 })); }
          const mv = voice(chordAt(k), 76, null); [mv[1], mv[2], mv[1], mv[0] + 12].forEach((m, e) => add('marimba', m, T(k, e + .5), .4 * b, .3, { pan: -.35, rev: .15 }));
          for (const bt of [1, 3]) hit('clap', T(k, bt), .5, { rev: .22, pan: -.05 }); }
        if (sec > 0) { for (const bt of B ? [0, 2, 2.5] : [0, 2]) { hit('kick', T(k, bt), B ? (bt === 2.5 ? .45 : .7) : .5, { x: { hi: 85, dec: 11, click: .08 }, lp: 3000 }); kicks.push(T(k, bt)); }
          if (!B) for (const bt of [1.5, 3.5]) add('claves', 1, T(k, bt), .2, .33, { pan: -.3, rev: .1 }); }
        for (let e = 0; e < 8; e++) add('shaker', 1 + ((e + k) % 4), T(k, e / 2), .2, (e % 2 ? .5 : .32) * en, { pan: .38 });
      } else if (S === 'nhietdoi') {
        const B = sec === 2, mv = voice(chordAt(k), 64, prevU); prevU = mv;
        for (let bt = 0; bt < 4; bt++) if (sec > 0 || bt % 2 === 0) { hit('kick', T(k, bt), B ? .8 : .55, { x: { hi: 90, dec: 10, click: .06 }, lp: 2600 }); kicks.push(T(k, bt)); }
        if (B) for (const bt of [1, 3]) hit('clap', T(k, bt), .5, { rev: .25 });
        for (let e = 0; e < 8; e++) add('shaker', 1 + ((e + k) % 4), T(k, e / 2), .2, (e % 2 ? .5 : .3) * en, { pan: .35 });
        for (const bt of [.5, 1.5, 2.5, 3, 3.5]) mv.forEach((m, j) => add('marimba', m, T(k, bt) + j * .004, .3 * b, (bt === 3 ? .3 : .42) * en, { pan: -.25 + j * .2, rev: .15 }));
        for (const [bt, o] of [[0, 0], [1.5, 0], [2, 0], [3.5, 12]]) add('pizzlo', bn + o, T(k, bt), .5 * b, .85, { pan: -.1, rev: .06 });
        if (B) for (const m of v) add('pad', m, T(k, 0), 4 * b, .22, { rev: .4, side: 1 });
        if (k === Bs - 1 && Bs < K) hit('revcym', T(k, 4) - 1.2, .5, { x: { len: 1.2 } });
      } else if (S === 'tinhnghich') {
        const B = sec === 2, nb = bassN(k + 1), app = k + 1 >= K ? bassN(K) + 1 : nb + (nb > bn ? -1 : 1);
        [bn, bn + 7, bn + 12, app].forEach((m, j) => add('pizzlo', m, T(k, j), .26 * b, j === 0 ? .95 : .75, { pan: -.15, rev: .1 }));
        for (const bt of [1.5, 3.5]) for (const m of v) add('pizz', m, T(k, bt), .2 * b, .4 * en, { pan: (m - 62) / 18, rev: .15 });
        if (sec > 0) { for (const bt of [1, 3]) hit('rim', T(k, bt), B ? .35 : .25, { pan: -.2, rev: .2 }); if (k % 2) add('claves', 1, T(k, 3.75), .2, .3, { pan: .3, rev: .1 }); }
        if (B) { for (const bt of [0, 2]) { hit('kick', T(k, bt), .45, { x: { hi: 70, dec: 12, click: .05 }, lp: 1800 }); kicks.push(T(k, bt)); } for (let e = 0; e < 4; e++) add('shaker', 1 + ((e + k) % 4), T(k, e + .5), .2, .3, { pan: .35 }); }
      } else if (S === 'jazz') {
        const B = sec === 2, ch = chordAt(k), third = ch[1] - ch[0], nb = bassN(k + 1), app = k + 1 >= K ? bassN(K) - 1 : nb + (nb > bn ? -1 : 1);
        [bn, bn + third, bn + 7, app].forEach((m, j) => add('pizzlo', m, T(k, j), .9 * b, j === 0 ? .95 : .8, { pan: -.15, rev: .1 }));
        const cv = voice(ch.slice(1), 64, prevU); prevU = cv;
        for (const [bt, dl, vv] of B ? [[0, .9, .4], [1.5, .5, .34], [3.5, .4, .3]] : [[0, .9, .36], [1.5, .5, .3]]) cv.forEach((m, j) => add('piano', m, T(k, bt) + j * .006, dl * b, vv * en, { pan: .2, rev: .35 }));
        if (sec > 0) { for (const bt of [0, 1, 1.5, 2, 3, 3.5]) hit('hat', T(k, bt), bt % 1 ? .16 : .26, { pan: .3, rev: .25 }); for (const bt of [1, 3]) hit('rim', T(k, bt), .2, { pan: -.25, rev: .25 });
          for (let e = 0; e < 4; e++) add('shaker', 1 + ((e + k) % 4), T(k, e), .2, .22, { pan: -.3 }); hit('kick', T(k, 0), .3, { x: { hi: 60, dec: 12, click: .02 }, lp: 1200 }); }
      } else if (S === 'lofidan') {
        const B = sec === 2, cv = voice(chordAt(k), 62, prevU); prevU = cv;
        for (const [bt, dl, vv] of [[0, 2.4, .42], [2.5, 1.4, .3]]) cv.forEach((m, j) => add('piano', m, T(k, bt) + j * .018, dl * b, vv * en, { pan: -.1 + j * .07, rev: .35 }));
        if (sec > 0) { add('sub', bn, T(k, 0), 1.6 * b, .75); add('sub', bn + (k % 2 ? 7 : 0), T(k, 2.5), 1.2 * b, .6);
          for (const bt of [0, 2.5]) { hit('kick', T(k, bt), .6, { x: { hi: 70, dec: 10, click: .05 }, lp: 2400 }); kicks.push(T(k, bt)); }
          for (const bt of [1, 3]) hit('snare', T(k, bt), .38, { x: { lp: 3000, bp: 1800 }, rev: .2 });
          for (let e = 0; e < 8; e++) hit('hat', T(k, e / 2), e % 2 ? .16 : .24, { pan: .25 }); if (B && k % 2) add('glock', degM(4) + 24, T(k, 3.5), .8, .25, { pan: .35, rev: .5 }); }
      } else if (S === 'nhenhang') {
        const B = sec === 2, lb = bn < 43 ? bn + 12 : bn, arp = [lb, lb + 7, v[0], v[1], v[2], v[1], v[0], lb + 7];
        for (let e = 0; e < 8; e++) add('piano', arp[e], T(k, e / 2), (e === 0 ? 3.9 : 1.6) * b, (e === 0 ? .42 : .26) * (B ? 1 : .9), { pan: -.18 + e * .03, rev: .4 });
        if (k === 0 || (k === Bs && Bs < K)) { /* đàn hạc lướt lên mở đoạn */
          const hv = voice(chordAt(k), 64, null), gl = []; for (let o = -12; o <= 12; o += 12) for (const m of hv) gl.push(m + o); gl.sort((x, y) => x - y);
          const t0 = k === 0 ? T(0, 0) : T(k, 0) - b * 1.5, st2 = (k === 0 ? b * 2 : b * 1.5) / gl.length; gl.forEach((m, j) => add('harp', m, t0 + j * st2, 2.2 * b, .3 + .25 * j / gl.length, { pan: -.3 + .6 * j / gl.length, rev: .5 })); }
        if (B) { const hv = voice(chordAt(k), 74, null); for (let e = 0; e < 4; e++) add('harp', hv[e % hv.length], T(k, e + .5), 1.4 * b, .26, { pan: .35, rev: .45 });
          for (const m of v) add('pad', m, T(k, 0), 4 * b, .2, { rev: .5 });
          for (const bt of [0, 2.5]) { hit('kick', T(k, bt), bt ? .3 : .45, { x: { hi: 60, dec: 12, click: .03 }, lp: 1500 }); kicks.push(T(k, bt)); }
          for (const bt of [1, 3]) hit('clap', T(k, bt), .24, { rev: .35, lp: 3800 });
          for (let e = 0; e < 8; e++) add('shaker', 1 + ((e + k) % 4), T(k, e / 2), .2, e % 2 ? .3 : .2, { pan: .35 }); }
      } else if (S === 'lofi') {
        for (const [bt, dl] of [[0, 2.4], [2.5, 1.6]]) for (const m of v) add('epiano', m, T(k, bt), dl * b, .5 * en, { pan: (m - 62) / 30, rev: .3 });
        if (sec > 0) { add('sub', bn, T(k, 0), 1.6 * b, .8); add('sub', bn + (k % 2 ? 7 : 0), T(k, 2.5), 1.2 * b, .65); }
        if (sec > 0) { for (const bt of [0, 2.5]) { hit('kick', T(k, bt), .62, { x: { hi: 70, dec: 10, click: .05 }, lp: 2500 }); kicks.push(T(k, bt)); }
          for (const bt of [1, 3]) hit('snare', T(k, bt), .4, { x: { lp: 3200, bp: 1800 }, rev: .2 });
          for (let e = 0; e < 8; e++) hit('hat', T(k, e / 2), e % 2 ? .18 : .28, { pan: .25 }); if (k % 2) hit('rim', T(k, 3.75), .18, { pan: -.3 }); }
      } else if (S === 'piano') {
        const arp = [v[0] - 12, v[0] - 5, v[0], v[1], v[2], v[1], v[0], v[0] - 5];
        for (let e = 0; e < 8; e++) add('piano', arp[e], T(k, e / 2), (e === 0 ? 4 : 1.2) * b, (e === 0 ? .62 : .42) * en, { pan: -.15, rev: .45 });
        if (k % 2 === 0 || sec === 2) for (const m of v.slice(1)) add('piano', m + 12, T(k, 0), 3.8 * b, .3 * en, { pan: .15, rev: .45 });
        if (sec === 2) for (const m of v) add('pad', m, T(k, 0), 4 * b, .55, { rev: .5 });
      } else if (S === 'banhang') {
        const four = sec === 2 || (sec === 1 && k >= intro + 1);
        if (sec > 0) for (let bt = 0; bt < 4; bt += four ? 1 : 2) { hit('kick', T(k, bt), .95, { x: { hi: 120, dec: 7, drive: 1.6, click: .25 } }); kicks.push(T(k, bt)); }
        if (sec > 0) for (const bt of [1, 3]) hit('clap', T(k, bt), .55, { rev: .2 });
        for (let e = 0; e < 4; e++) hit('hat', T(k, e + .5), sec ? .42 : .25, { x: { open: 1 }, pan: .15 });
        if (sec === 2) for (let s = 0; s < 16; s++) hit('hat', T(k, s / 4), s % 2 ? .12 : .2, { pan: -.2 });
        for (let e = 0; e < 8; e++) if (e % 2 === 1 || sec === 0) for (const m of v) add('synpluck', m, T(k, e / 2), .45 * b, .4 * en, { pan: (m - 62) / 25, rev: .18, side: 1, dly: 1 });
        if (sec > 0) for (let e = 0; e < 8; e++) if (e % 2) add('sawbass', bn, T(k, e / 2), .45 * b, .75, { side: 1 });
        if (sec === 2) for (const m of v) add('pad', m, T(k, 0), 4 * b, .4, { side: 1, rev: .3 });
        if (k === Bs) hit('crash', T(k, 0), .7, { rev: .3 });
        if (k === Bs - 1 && Bs < K) hit('revcym', T(k, 4) - 1.6, .7, { x: { len: 1.6 } });
      } else if (S === 'congnghe') {
        const arp = [v[0], v[1], v[2], v[v.length - 1] + 0, v[2], v[1]];
        for (let s = 0; s < 16; s++) if (sec > 0 || s % 2 === 0) add('synpluck', arp[s % arp.length] + (s >= 8 && sec === 2 ? 12 : 0), T(k, s / 4), .22 * b, (s % 4 === 0 ? .42 : .3) * en, { pan: s % 2 ? .35 : -.35, rev: .2, dly: 1, side: 1, x: { open: .7 } });
        add('sub', bn, T(k, 0), 1.9 * b, .75, { side: 1 }); add('sub', bn, T(k, 2.5), 1.4 * b, .6, { side: 1 });
        if (sec > 0) { for (const bt of [0, 1.75, 2.5]) { hit('kick', T(k, bt), bt ? .7 : .85, { x: { hi: 95, dec: 9, drive: 1.3 } }); kicks.push(T(k, bt)); }
          hit('clap', T(k, 2), .4, { rev: .25 }); for (let s = 0; s < 16; s++) if (s % 2 || sec === 2) hit('hat', T(k, s / 4), s % 4 === 2 ? .22 : .12, { pan: .3 }); }
        if (sec === 2) for (const m of v) add('pad', m, T(k, 0), 4 * b, .35, { rev: .35, side: 1 });
      } else if (S === 'acoustic') {
        const strum = [[0, 1, 1], [1, .5, -1], [1.5, .5, 1], [2.5, .5, -1], [3, .5, 1], [3.5, .5, -1]];
        const gv = [v[0] - 12, v[0] - 5, v[0], v[1], v[2], v[0] + 12];
        for (const [bt, dl, dir] of strum) { const ord = dir > 0 ? gv : gv.slice().reverse(); ord.forEach((m, j) => add('guitar', m, T(k, bt) + j * .011, (dl + .6) * b, (dir > 0 ? .5 : .32) * en * (1 - j * .04), { pan: -.2 + j * .08, rev: .18 })); }
        add('guitar', bn, T(k, 0), 1.8 * b, .7, { x: { bright: .3, damp: .997 } }); add('guitar', bn + 7, T(k, 2), 1.8 * b, .55, { x: { bright: .3, damp: .997 } });
        if (sec > 0) { for (const bt of [0, 2]) { hit('kick', T(k, bt), .55, { x: { hi: 70, dec: 12, click: .08 } }); kicks.push(T(k, bt)); }
          for (let e = 0; e < 8; e++) hit('shaker', T(k, e / 2), e % 2 ? .35 : .22, { pan: .4 }); }
        if (sec === 2) for (const bt of [1, 3]) hit('clap', T(k, bt), .45, { rev: .25 });
      } else if (S === 'dienanh') {
        for (let e = 0; e < 8; e++) add('stac', (e % 4 === 2 ? bn + 7 : bn) + 12, T(k, e / 2), .2 * b, (e % 2 ? .45 : .6) * en, { rev: .25 });
        for (const m of v) add('pad', m - 12, T(k, 0), 4 * b, .4 * en, { rev: .45 });
        add('sub', bn, T(k, 0), 3.8 * b, .55);
        if (sec === 2) { for (const m of v) add('strings', m + 12, T(k, 0), 4 * b, .5, { rev: .5 }); for (const bt of [0, 2, 3.5]) { hit('taiko', T(k, bt), bt === 3.5 ? .45 : .8, { rev: .35 }); kicks.push(T(k, bt)); } }
        else if (sec === 1 && k % 2 === 1) hit('taiko', T(k, 0), .5, { rev: .4 });
        if (k === fillBar && K > 3) hit('revcym', F - 1.8, .9, { x: { len: 1.8 } });
      }
      if (k === fillBar && (S === 'banhang' || S === 'congnghe')) { for (let s = 8; s < 16; s++) hit('snare', T(k, s / 4), .25 + .4 * (s - 8) / 8, { x: { bp: 2600 } }); hit('revcym', F - 1.5, .7, { x: { len: 1.5 } }); }
      if (k === fillBar && S === 'acoustic') for (const bt of [3, 3.25, 3.5, 3.75]) hit('clap', T(k, bt), .4);
    }
    /* giai điệu */
    const ring = D - F, fv = voice(chordAt(K), opt.center || 62, prevV), fb = bassN(K), gOct = root + 12 >= 76 ? 12 : 24;
    if (HK) {
      for (let k = mStart; k < K; k++) { const fill = (S === 'vuinhon' || S === 'nhietdoi') && k === Bs - 1 && Bs < K, inB = k >= Bs;
        for (const [s0, ln, d] of hookBar(k)) { if (fill && s0 >= 12) continue; const m = degM(d), t = T(k, s0 / 4), L = ln / 4 * b, vv = s0 % 8 === 0 ? .85 : s0 % 4 === 0 ? .76 : .66;
          if (S === 'vuinhon') { if (!inB) add('glock', m + gOct, t, Math.max(L, .45), vv * .8, { pan: .15, rev: .25 });
            else { add('whistle', m + 12, t, L * .9, vv * .9, { rev: .3, dly: 1 }); add('glock', m + gOct, t, Math.max(L, .45), vv * .42, { pan: .25, rev: .3 }); } }
          else if (S === 'nhietdoi') { if (!inB) add('xylo', m + 12, t, Math.max(L, .3), vv * .85, { pan: .1, rev: .22 });
            else { add('whistle', m + 12, t, L * .9, vv * .9, { rev: .3, dly: 1 }); add('xylo', m + 24, t, Math.max(L, .3), vv * .35, { pan: -.2, rev: .22 }); } }
          else if (S === 'tinhnghich') { add('pizz', m + 12, t, Math.min(L, .22), vv * .85, { pan: .12, rev: .18 }); if (inB) add('xylo', m + 24, t, .25, vv * .45, { pan: -.2, rev: .2 }); }
          else if (S === 'jazz') { add('piano', m + 12, t, L * .95 + .05, vv * .82, { pan: -.05, rev: .35 }); if (inB) add('piano', m + 24, t, L * .95 + .05, vv * .4, { pan: .05, rev: .35 }); }
          else { add('piano', m + 12, t, L * 1.05 + .12, vv * (inB ? .86 : .8), { pan: .12, rev: .45 }); if (inB && s0 % 4 === 0) add('glock', m + 24, t, .9, vv * .22, { pan: .3, rev: .5 }); } }
        if (fill) [4, 5, 6, 7].forEach((d, j) => add('xylo', degM(d) + 12, T(k, 3 + j / 4), .3, .5 + j * .08, { pan: -.2 + j * .1, rev: .2 })); }
    } else {
      const MEL = { lofi: ['epiano', 'lofi', .55, 72, 84], piano: ['piano', 'slow', .85, 71, 86], banhang: ['lead', 'hook', 1, 69, 84], congnghe: ['bell', 'sparse', .8, 74, 88], acoustic: ['bell', 'happy', .9, 76, 91], dienanh: ['strings', 'epic', 1, 67, 82] }[S];
      const ms = S === 'piano' ? intro + 1 : S === 'lofi' || S === 'dienanh' ? Bs : Math.max(intro, Math.min(Bs, intro + 2));
      if (K - ms >= 2) for (const n of melody(R, K, chordAt, sc, root, MEL[3], MEL[4], RHY[MEL[1]], ms, K, MEL[2]))
        add(MEL[0], n.m, T(n.bar, n.step / 4), n.len / 4 * b * (MEL[0] === 'lead' ? .9 : 1.1), n.v * ({ lead: .55, bell: .5, piano: .55, epiano: .45, strings: .45 }[MEL[0]]), { rev: .35, pan: .1, dly: S === 'congnghe' ? 1 : 0 });
    }
    /* hợp âm kết: ngân tới hết video */
    if (S === 'vuinhon') { const cv = voice(chordAt(K), 67, prevU), uk = [cv[0], cv[1], cv[2], cv[0] + 12];
      uk.forEach((m, j) => add('uke', m, F + j * .018, ring, .55, { pan: .25, rev: .2 })); add('pizzlo', fb, F, ring * .7, 1, { rev: .1 }); add('pizz', fb + 24, F, ring * .5, .5, { rev: .15 });
      add('glock', degM(7) + gOct, F, ring, .7, { pan: .2, rev: .35 }); add('glock', degM(4) + gOct, F + .07, ring, .45, { pan: .3, rev: .35 });
      add('xylo', degM(4) + 12, F - b / 2, .3, .6, { pan: -.15, rev: .2 }); add('xylo', degM(7) + 12, F, .6, .8, { pan: -.1, rev: .2 });
      hit('kick', F, .8, { x: { hi: 85, dec: 9, click: .1 }, lp: 3000 }); hit('clap', F, .55, { rev: .35 }); }
    else if (S === 'nhietdoi') { const mv = voice(chordAt(K), 70, null); mv.forEach((m, j) => add('marimba', m, F + j * .012, ring, .55, { pan: -.2 + j * .2, rev: .3 })); add('pizzlo', fb, F, ring * .6, 1, { rev: .1 });
      add('glock', degM(7) + gOct, F, ring, .55, { pan: .2, rev: .35 }); add('xylo', degM(4) + 12, F - b / 2, .3, .6, { rev: .2 }); add('xylo', degM(7) + 12, F, .6, .8, { rev: .2 });
      hit('kick', F, .8, { x: { hi: 90, dec: 9, click: .06 }, lp: 2600 }); hit('clap', F, .5, { rev: .35 }); fv.forEach(m => add('pad', m, F, ring, .2, { rev: .5 })); }
    else if (S === 'tinhnghich') { add('pizzlo', fb, F, .3, .8, { rev: .2 }); fv.forEach(m => add('pizz', m + 12, F, .25, .45, { rev: .3 })); add('xylo', degM(7) + 24, F, .3, .6, { rev: .3 });
      add('pizzlo', fb - 12 < 36 ? fb : fb - 12, F + b, .35, 1, { rev: .3 }); add('pizz', degM(0) + 12, F + b, .3, .6, { rev: .3 }); hit('kick', F + b, .45, { x: { hi: 70, dec: 12, click: .05 }, lp: 1800 }); }
    else if (S === 'jazz') { const cv = voice(chordAt(K), 64, null); [...cv, degM(8) + 12].forEach((m, j) => add('piano', m, F + j * .035, ring, .42, { rev: .45, pan: .2 })); add('pizzlo', fb, F, ring * .7, 1, { rev: .15 });
      add('piano', degM(7) + 24, F + b * .66, ring, .3, { rev: .5 }); hit('hat', F, .35, { x: { open: 1 }, rev: .4 }); }
    else if (S === 'lofidan') { fv.forEach((m, j) => add('piano', m, F + j * .03, ring, .45, { rev: .5 })); add('sub', fb, F, ring * .6, .5); add('glock', degM(7) + 24, F + b, ring, .3, { rev: .55, pan: .25 }); }
    else if (S === 'nhenhang') { fv.forEach(m => add('piano', m, F, ring, .45, { rev: .5 })); add('piano', fb < 43 ? fb + 12 : fb, F, ring, .5, { rev: .45 }); add('piano', degM(7) + 12, F, ring, .45, { rev: .5, pan: .1 });
      const hv = voice(chordAt(K), 70, null), hs = []; for (const o of [0, 12]) for (const m of hv) hs.push(m + o); hs.sort((x, y) => x - y);
      hs.forEach((m, j) => add('harp', m, F + j * b / 6, ring, .32, { pan: -.3 + .6 * j / hs.length, rev: .5 })); add('glock', degM(7) + 24, F + b, ring, .3, { pan: .25, rev: .55 });
      fv.forEach(m => add('pad', m, F, ring, .22, { rev: .5 })); }
    else { const FIN = { lofi: 'epiano', piano: 'piano', banhang: 'synpluck', congnghe: 'bell', acoustic: 'guitar', dienanh: 'strings' }[S];
      fv.forEach((m, j) => add(FIN, m, F + (S === 'acoustic' ? j * .02 : 0), ring, .55, { rev: .45, pan: (m - 62) / 30 })); }
    if (S === 'piano') add('piano', fb - 12 < 30 ? fb : fb - 12, F, ring, .5, { rev: .45 });
    if (S !== 'piano' && S !== 'acoustic' && !HK) add('sub', fb, F, ring * .7, .6);
    if (S === 'banhang' || S === 'congnghe' || S === 'piano' || S === 'lofi' || S === 'dienanh') fv.forEach(m => add('pad', m, F, ring, S === 'piano' ? .4 : .3, { rev: .5 }));
    if (S === 'banhang') { hit('crash', F, .75, { rev: .3 }); hit('kick', F, .9, { x: { hi: 120, dec: 6, drive: 1.6 } }); }
    if (S === 'dienanh') hit('boom', F, 1, { rev: .4 });
    if (S === 'acoustic') add('bell', root + 24 > 90 ? root + 12 : root + 24, F, ring, .45, { rev: .3 });
    if (S === 'lofi') add('sub', fb, F, ring * .6, .5);

    /* ---- tổng hợp âm thanh ---- */
    const mL = new Float32Array(N), mR = new Float32Array(N), sL = new Float32Array(N), sR = new Float32Array(N), vL = new Float32Array(N), vR = new Float32Array(N), dL = new Float32Array(N), dR = new Float32Array(N);
    const cache = new Map(), GAIN = { epiano: .9, piano: 1.2, guitar: .7, synpluck: .8, bell: .75, lead: .8, pad: 1, strings: 1, stac: 1.1, sub: 1, sawbass: .9 };
    const DG = { kick: 1, snare: .8, clap: .7, hat: .45, shaker: .5, rim: .6, taiko: 1, crash: .55, boom: 1, revcym: .8 };
    const SG = { piano: 3.6, glock: 1.6, xylo: .5, marimba: .5, harp: .5, pizz: .5, pizzlo: .5, shaker: .5, claves: .5 };
    Object.assign(GAIN, { whistle: 1, uke: .7 });
    function put(sig, t, g, pan, rv, side, dly, lp) {
      const i0 = Math.round(t * SR), isS = sig.L !== undefined, len = isS ? sig.L.length : sig.length, gl = Math.cos((clamp(pan || 0, -1, 1) + 1) * Math.PI / 4) * g * 1.414, gr = Math.sin((clamp(pan || 0, -1, 1) + 1) * Math.PI / 4) * g * 1.414;
      const TL = side ? sL : mL, TR = side ? sR : mR;
      for (let i = 0; i < len; i++) { const j = i0 + i; if (j < 0) continue; if (j >= N) break; const a = isS ? sig.L[i] : sig[i], c = isS ? sig.R[i] : sig[i];
        TL[j] += a * gl; TR[j] += c * gr; if (rv) { vL[j] += a * gl * rv; vR[j] += c * gr * rv; } if (dly) { dL[j] += a * gl * .5; dR[j] += c * gr * .5; } }
    }
    for (const e of E) {
      if (e.dr && opt.only && !opt.only.includes(e.dr)) continue;
      if (e.dr) { const key = e.dr + JSON.stringify(e.x || 0) + (e.lp || 0); let s = cache.get(key); if (!s) { s = DR[e.dr](1, e.x); if (e.lp) biquad('lp', e.lp, .7)(s); cache.set(key, s); }
        put(s, e.t, e.v * DG[e.dr] * ((st.mix && st.mix[e.dr]) || 1), e.pan || 0, e.rev || 0, false, false); continue; }
      const sk = e.ins === 'bell' && KIT.s.glock && !HK ? 'glock' : KIT.s[e.ins] ? e.ins : null, fb2 = SFB[e.ins], ins = sk || (INS[e.ins] ? e.ins : fb2);
      if (!sk && !INS[e.ins]) { if (e.ins === 'shaker' || e.ins === 'claves') { const k2 = e.ins === 'shaker' ? 'shaker' : 'rim'; let s = cache.get(k2); if (!s) { s = DR[k2](1); cache.set(k2, s); } put(s, e.t, e.v * DG[k2], e.pan || 0, e.rev || 0, false, false); } if (!ins) continue; }
      if (opt.only && !opt.only.includes(e.ins)) continue;
      const dq = Math.round(e.dur * 16) / 16, vq = Math.round(e.v * 10) / 10, key = (sk ? 'S:' + sk : ins) + '|' + e.m + '|' + dq + '|' + vq + JSON.stringify(e.x || 0);
      let s = cache.get(key); if (!s) { s = sk ? sampled(sk, e.m, Math.max(.05, dq), Math.max(.05, vq)) : INS[ins](mtof(e.m), Math.max(.05, dq), Math.max(.05, vq), e.x); cache.set(key, s); if (cache.size > 900) cache.delete(cache.keys().next().value); }
      put(s, e.t, (sk ? SG[sk] : GAIN[ins] || 1) * (e.v / Math.max(.05, vq)) * ((st.mix && st.mix[e.ins]) || 1), e.pan || 0, e.rev || 0, !!(e.side && st.side), !!e.dly);
    }
    /* nén theo trống (nhạc "thở" theo nhịp) */
    if (st.side) { const env = new Float32Array(N).fill(1), rl = .16 * SR, dp = .55 * st.side;
      for (const t of kicks) { const i0 = Math.round(t * SR); for (let i = 0; i < rl * 4 && i0 + i < N; i++) { const a = i < 220 ? i / 220 : 1, v = 1 - dp * a * Math.exp(-i / rl) - dp * (1 - a); if (i0 + i >= 0 && v < env[i0 + i]) env[i0 + i] = v; } }
      for (let i = 0; i < N; i++) { mL[i] += sL[i] * env[i]; mR[i] += sR[i] * env[i]; } }
    else for (let i = 0; i < N; i++) { mL[i] += sL[i]; mR[i] += sR[i]; }
    if (dL.some(x => x)) { pingpong(dL, dR, b * .75, .38, 1); for (let i = 0; i < N; i++) { mL[i] += dL[i] * .35; mR[i] += dR[i] * .35; } }
    const [rL, rR] = reverb(vL, vR, st.rev[0], st.rev[1], 1); for (let i = 0; i < N; i++) { mL[i] += rL[i] * st.rev[2] * 3; mR[i] += rR[i] * st.rev[2] * 3; }
    /* tiếng đĩa than lofi */
    if (st.crackle) { const nz = noiseGen(4242); const h = new Float32Array(N); for (let i = 0; i < N; i++) { h[i] = nz() * .006; if (nz() > .9993) h[i] += nz() * .2; } biquad('bp', 2500, .5)(h); for (let i = 0; i < N; i++) { mL[i] += h[i]; mR[i] += h[i]; } }
    biquad('hp', 32, .7)(mL); biquad('hp', 32, .7)(mR);
    if (st.lp) { biquad('lp', st.lp, .6)(mL); biquad('lp', st.lp, .6)(mR); }
    if (opt.raw) return { sr: SR, L: mL, R: mR, rms: loud(mL, mR) };
    const lv = loud(mL, mR), gn = lv > 0 ? Math.min(12, .14 / lv) : 1; for (let i = 0; i < N; i++) { mL[i] *= gn; mR[i] *= gn; }
    limit(mL, mR, .89);
    const fo = Math.round(Math.min(.5, ring * .3) * SR); for (let i = 0; i < fo; i++) { const g = Math.pow(i / fo, 1.5); mL[N - 1 - i] *= g; mR[N - 1 - i] *= g; }
    const fi = Math.round(.01 * SR); for (let i = 0; i < fi; i++) { mL[i] *= i / fi; mR[i] *= i / fi; }
    const beats = []; for (let k = 0; k <= K * 4; k++) beats.push(+(ph + k * b).toFixed(3));
    return { sr: SR, L: mL, R: mR, bpm, phase: ph, beats, final: F, key: root, name: st.name, ev: opt.debug ? E : undefined };
  }

  /* ---------------- hiệu ứng âm thanh ---------------- */
  /* trả về {L,R,peak}: peak = giây "chạm" của tiếng (để đặt trúng chỗ cắt) */
  function sfx(kind, o) {
    o = o || {}; const nz = noiseGen(o.seed || 7);
    const mk = s => { const n = Math.round(s * SR); return { L: new Float32Array(n), R: new Float32Array(n) }; };
    let out, peak = 0;
    if (kind === 'whoosh' || kind === 'swish' || kind === 'airy') {
      const L = kind === 'swish' ? .32 : kind === 'airy' ? 1.1 : (o.len || .7), pk = L * (kind === 'swish' ? .45 : .6), dir = o.pan || 0; out = mk(L); peak = pk;
      const f1 = new SVF(), f2 = new SVF(), lo = kind === 'airy' ? 500 : 350, hi = kind === 'swish' ? 7000 : kind === 'airy' ? 2600 : 4200;
      for (let i = 0; i < out.L.length; i++) { const t = i / SR, x = t < pk ? t / pk : 1 - (t - pk) / (L - pk), sh = Math.pow(clamp(x, 0, 1), kind === 'swish' ? 1.6 : 2.2);
        const fc = lo + (hi - lo) * sh, q = kind === 'airy' ? .8 : 1.6, s = nz(); f1.step(s, fc, q); f2.step(nz(), fc * 1.15, q);
        const a = sh * (kind === 'airy' ? .35 : .9), p = clamp(dir * (t / L * 2 - 1), -1, 1); out.L[i] = f1.bp * a * Math.cos((p + 1) * Math.PI / 4) * 1.4; out.R[i] = f2.bp * a * Math.sin((p + 1) * Math.PI / 4) * 1.4; }
    } else if (kind === 'zoom') { /* lao vào: tiếng dồn lên rồi "thụp" */
      const L = .75, pk = .5; out = mk(L); peak = pk; const f = new SVF(); let ph = 0;
      for (let i = 0; i < out.L.length; i++) { const t = i / SR, x = clamp(t / pk, 0, 1); f.step(nz(), 400 + 6000 * x * x, 1.4); ph += TAU * (200 + 900 * x * x) / SR;
        let s = t < pk ? (f.bp * .8 + Math.sin(ph) * .12) * x * x : 0; if (t >= pk) { const u = t - pk; s += Math.sin(TAU * (55 + 40 * Math.exp(-u * 30)) * u) * Math.exp(-u * 9) * .9 + nz() * Math.exp(-u * 40) * .3; }
        out.L[i] = s; out.R[i] = s; }
    } else if (kind === 'impact' || kind === 'boom') {
      const s = DR.boom(kind === 'impact' ? 1 : .8), k = DR.kick(.8, { hi: 140, dec: 6, drive: 2 }); out = mk(s.length / SR); peak = 0;
      for (let i = 0; i < s.length; i++) { const v = s[i] + (i < k.length ? k[i] * .7 : 0); out.L[i] = v; out.R[i] = v; }
      const [rl, rr] = reverb(out.L, out.R, .86, .4, 1); for (let i = 0; i < s.length; i++) { out.L[i] += rl[i] * 1.2; out.R[i] += rr[i] * 1.2; }
    } else if (kind === 'riser') {
      const L = o.len || 2, f = new SVF(); out = mk(L + .1); peak = L; let ph = 0;
      for (let i = 0; i < out.L.length; i++) { const t = i / SR, x = clamp(t / L, 0, 1); f.step(nz(), 300 + 7000 * x * x, 2); ph += TAU * (220 * Math.pow(4, x)) / SR;
        const s = (f.bp * .7 + Math.sin(ph) * .1 + Math.sin(ph * 1.5) * .05) * Math.pow(x, 2) * (t > L ? Math.max(0, 1 - (t - L) / .1) : 1); out.L[i] = s; out.R[i] = s * .9; }
    } else if (kind === 'ting' || kind === 'ding' || kind === 'shimmer' || kind === 'cash') {
      const L = kind === 'shimmer' ? 1.6 : kind === 'cash' ? 1.3 : 1.2; out = mk(L); peak = kind === 'shimmer' ? .6 : 0;
      const notes = kind === 'ting' ? [[0, 88], [.18, 88]] : kind === 'ding' ? [[0, 84], [.16, 79]] : kind === 'cash' ? [[0, 91], [.05, 96], [.09, 91]] : [];
      if (kind === 'shimmer') { const R2 = rng(o.seed || 3); for (let k = 0; k < 14; k++) notes.push([.1 + R2() * 1.0, [84, 88, 91, 93, 96, 100][(R2() * 6) | 0]]); }
      for (const [t0, m] of notes) { const s = INS.bell(mtof(m), .6, kind === 'shimmer' ? .35 : .7), i0 = Math.round(t0 * SR), p = kind === 'shimmer' ? (nz() * .8) : 0;
        for (let i = 0; i < s.length && i0 + i < out.L.length; i++) { out.L[i0 + i] += s[i] * (1 - p) * .9; out.R[i0 + i] += s[i] * (1 + p) * .9; } }
      if (kind === 'cash') { for (let i = 0; i < out.L.length; i++) { const t = i / SR; if (t > .12 && t < .7 && nz() > .985) { const v = nz() * .5 * Math.exp(-(t - .12) * 4); out.L[i] += v; out.R[i] += v * .7; } } }
      if (kind === 'shimmer') { const f = new SVF(); for (let i = 0; i < out.L.length; i++) { const t = i / SR; f.step(nz(), 5000, .7); const a = Math.sin(Math.PI * clamp(t / 1.4, 0, 1)) * .08; out.L[i] += f.bp * a; out.R[i] += f.bp * a; } }
    } else if (kind === 'pop') { out = mk(.25); let ph = 0; for (let i = 0; i < out.L.length; i++) { const t = i / SR; ph += TAU * (900 * Math.exp(-t * 25) + 180) / SR; const s = Math.sin(ph) * Math.exp(-t * 22) * .8; out.L[i] = s; out.R[i] = s; } }
    else if (kind === 'click') { out = mk(.06); for (let i = 0; i < out.L.length; i++) { const s = nz() * Math.exp(-i / SR * 120) * .7; out.L[i] = s; out.R[i] = s; } }
    else if (kind === 'shutter') { out = mk(.32); for (const [t0, a] of [[0, 1], [.11, .7]]) { const i0 = Math.round(t0 * SR); for (let i = 0; i < .07 * SR; i++) { const t = i / SR, s = (nz() * .7 + Math.sin(TAU * 3200 * t) * .3) * Math.exp(-t * 90) * a; out.L[i0 + i] += s; out.R[i0 + i] += s; } } biquad('hp', 900, .7)(out.L); biquad('hp', 900, .7)(out.R); }
    else if (kind === 'glitch') { out = mk(.42); const R2 = rng(o.seed || 9); let ph = 0, f = 400, hold = 0, crush = 8;
      for (let i = 0; i < out.L.length; i++) { if (i % 900 === 0) { f = 200 + R2() * 2400; crush = 4 + ((R2() * 12) | 0); } ph += f / SR; let s = (ph % 1 < .5 ? .5 : -.5); if (i % crush === 0) hold = s + nz() * .2; const g = Math.exp(-i / SR * 5) * (R2() > .02 ? 1 : 0); out.L[i] = hold * g * .55; out.R[i] = hold * g * .5; } }
    else { return sfx('click', o); }
    let pk2 = 0; for (let i = 0; i < out.L.length; i++) pk2 = Math.max(pk2, Math.abs(out.L[i]), Math.abs(out.R[i]));
    const gn = pk2 > 0 ? .85 / pk2 : 1; for (let i = 0; i < out.L.length; i++) { out.L[i] *= gn; out.R[i] *= gn; }
    return { sr: SR, L: out.L, R: out.R, peak };
  }

  /* WAV 16-bit stereo */
  function wav(L, R, sr) {
    const n = L.length, ch = R ? 2 : 1, buf = new ArrayBuffer(44 + n * 2 * ch), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2 * ch, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2 * ch, true); v.setUint16(32, 2 * ch, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2 * ch, true);
    let o = 44; for (let i = 0; i < n; i++) { v.setInt16(o, clamp(L[i], -1, 1) * 32767, true); o += 2; if (ch === 2) { v.setInt16(o, clamp(R[i], -1, 1) * 32767, true); o += 2; } }
    return buf;
  }
  root.NhacAI = { render, sfx, wav, limit, loadKit, setKit, kitReady: () => KIT.ready, styles: Object.keys(STYLES).map(k => ({ id: k, name: STYLES[k].name, bpm: STYLES[k].bpm, kit: !!STYLES[k].kit })), SR };
})(typeof window !== 'undefined' ? window : globalThis);
