/* Bàn dựng video — Phòng thu giọng của anh.
   1) Thu từng câu mẫu ngay trên điện thoại / máy tính, tự kiểm tra rè, nhỏ, ồn, đọc lệch câu.
   2) Xuất bộ dữ liệu (wavs + metadata.csv) để huấn luyện giọng riêng chạy ngay trong app (Piper),
      hoặc một mẫu giọng ngắn để nhân bản nhanh (ElevenLabs, VieNeu-TTS).
   3) Dùng giọng đó để lồng tiếng: giọng huấn luyện riêng (miễn phí, không cần mạng), ElevenLabs (cần khóa API),
      hoặc máy chủ VieNeu-TTS chạy trên máy tính của anh.
   Mọi bản thu chỉ nằm trong máy anh (IndexedDB riêng), không tự gửi đi đâu. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), SR = 44100, TARGET = 20 * 60;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmtT = s => { s = Math.round(s); return Math.floor(s / 60) + ' phút ' + String(s % 60).padStart(2, '0') + ' giây'; };
  const pref = (k, v) => { try { if (v === undefined) { const s = localStorage.getItem('bdv-g-' + k); return s == null ? null : JSON.parse(s); } localStorage.setItem('bdv-g-' + k, JSON.stringify(v)); } catch (e) { return null; } };
  let API = { toast: t => console.log(t), saveBlob: null };

  /* ---------- kho riêng cho giọng (không dính bản nháp dự án) ---------- */
  let DBP = null;
  function db() { if (DBP) return DBP; DBP = new Promise((res, rej) => { const r = indexedDB.open('ban-dung-giong', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('takes', { keyPath: 'id' }); d.createObjectStore('raw', { keyPath: 'id' }); d.createObjectStore('kv'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return DBP; }
  async function tx(store, mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store); let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
  const getAll = st => tx(st, 'readonly', s => s.getAll());
  const put = (st, v, k) => tx(st, 'readwrite', s => k === undefined ? s.put(v) : s.put(v, k));
  const del = (st, k) => tx(st, 'readwrite', s => s.delete(k));
  const kvGet = k => tx('kv', 'readonly', s => s.get(k));

  /* ---------- xử lý âm thanh ---------- */
  let AC = null; const ac = () => AC || (AC = new (window.AudioContext || window.webkitAudioContext)());
  async function resample(x, from, to) { if (from === to) return x; const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, n = Math.max(1, Math.round(x.length * to / from)), oc = new OAC(1, n, to), b = oc.createBuffer(1, x.length, from); b.copyToChannel(x, 0); const s = oc.createBufferSource(); s.buffer = b; s.connect(oc.destination); s.start(); return (await oc.startRendering()).getChannelData(0).slice(); }
  /* cắt khoảng lặng hai đầu, lọc tiếng ù, đo chất lượng, chuẩn hóa âm lượng */
  async function processTake(blob, text) {
    const ab = await ac().decodeAudioData(await blob.arrayBuffer()); const sr = ab.sampleRate, n = ab.length; let x = new Float32Array(n);
    for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / ab.numberOfChannels; }
    let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
    { const a = Math.exp(-2 * Math.PI * 70 / sr); let y1 = 0, x1 = 0; for (let i = 0; i < n; i++) { const y = a * (y1 + x[i] - x1); x1 = x[i]; y1 = y; x[i] = y; } }
    const fl = Math.round(sr * .02), fr = []; for (let i = 0; i + fl <= n; i += fl) { let s = 0; for (let j = i; j < i + fl; j++) s += x[j] * x[j]; fr.push(Math.sqrt(s / fl)); }
    if (!fr.length) throw new Error('bản thu quá ngắn');
    const so = [...fr].sort((a, b) => a - b), noise = Math.max(1e-5, so[Math.floor(so.length * .1)]), speech = so[Math.floor(so.length * .9)], thr = Math.max(noise * 3.5, speech * .06);
    let a0 = fr.findIndex(v => v > thr), a1 = fr.length - 1 - [...fr].reverse().findIndex(v => v > thr);
    if (a0 < 0) throw new Error('không nghe thấy tiếng nói');
    const s0 = Math.max(0, (a0 - 8) * fl), s1 = Math.min(n, (a1 + 10) * fl); x = x.slice(s0, s1);
    let pk2 = 0; for (const v of x) pk2 = Math.max(pk2, Math.abs(v)); const g = pk2 > 0 ? .7 / pk2 : 1; for (let i = 0; i < x.length; i++) x[i] *= g;
    const fd = Math.round(sr * .01); for (let i = 0; i < fd && i < x.length; i++) { x[i] *= i / fd; x[x.length - 1 - i] *= i / fd; }
    const y = await resample(x, sr, SR), dur = y.length / SR, snr = 20 * Math.log10(speech / noise), words = String(text || '').trim().split(/\s+/).filter(Boolean).length, rate = words / Math.max(.3, dur - .3);
    const warn = []; if (peak >= .985) warn.push('bị rè (to quá, lùi xa mic một chút)'); if (peak < .05) warn.push('nhỏ quá (lại gần mic hơn)');
    if (snr < 28) warn.push('phòng hơi ồn (' + Math.round(snr) + ' dB)'); if (words && (rate < 1.2 || rate > 7.5)) warn.push('hình như đọc chưa khớp câu');
    const pcm = new Int16Array(y.length); for (let i = 0; i < y.length; i++) pcm[i] = Math.max(-1, Math.min(1, y[i])) * 32767;
    return { pcm, dur, peak: +peak.toFixed(3), snr: Math.round(snr), warn };
  }
  const f32 = p => { const o = new Float32Array(p.length); for (let i = 0; i < p.length; i++) o[i] = p[i] / 32768; return o; };
  function wav16(x, sr) { const n = x.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, x instanceof Int16Array ? x[i] : Math.max(-1, Math.min(1, x[i])) * 32767, true); return new Uint8Array(b); }

  /* ---------- ZIP (không nén) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) { const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    for (const f of files) { const nm = enc.encode(f.name), d = f.data instanceof Uint8Array ? f.data : enc.encode(f.data), crc = crc32(d), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(h.buffer), nm, d);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cen.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + d.length; }
    const cs = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'application/zip' }); }

  /* ---------- thu âm ---------- */
  let stream = null, mrec = null, chunks = [], an = null, raf = 0, recOn = false, lastBlob = null, lastRes = null, idx = pref('idx') || 0, custom = '';
  async function micOn() { if (stream) return; stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    const src = ac().createMediaStreamSource(stream); an = ac().createAnalyser(); an.fftSize = 1024; src.connect(an); meter(); }
  function micOff() { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; an = null; }
  function meter() { const d = new Float32Array(1024), el = $('#gMeter'); const loop = () => { if (!an) return; an.getFloatTimeDomainData(d); let p = 0; for (const v of d) p = Math.max(p, Math.abs(v));
      if (el) { el.style.width = Math.min(100, p * 100) + '%'; el.style.background = p > .95 ? '#ff3b30' : p > .08 ? '#2fbf71' : '#f2b600'; } raf = requestAnimationFrame(loop); }; loop(); }
  const curText = () => custom || (window.GIONG_CAU || [])[idx % (window.GIONG_CAU || ['']).length] || '';
  async function recToggle() {
    if (recOn) { recOn = false; const b = await new Promise(r => { mrec.onstop = () => r(new Blob(chunks, { type: mrec.mimeType || 'audio/webm' })); mrec.stop(); }); lastBlob = b; ui(); await check(); return; }
    try { await micOn(); } catch (e) { return say('Chưa mở được micro: ' + (e && e.message || e) + '. Anh cho phép trang dùng micro rồi bấm lại.'); }
    if (ac().state === 'suspended') await ac().resume();
    const mt = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', ''].find(m => !m || (window.MediaRecorder && MediaRecorder.isTypeSupported(m)));
    mrec = new MediaRecorder(stream, mt ? { mimeType: mt, audioBitsPerSecond: 256000 } : undefined); chunks = []; mrec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    mrec.start(); recOn = true; lastRes = null; ui(); say('Đang thu… đọc câu ở trên rồi bấm “Dừng”.');
  }
  async function check() { try { lastRes = await processTake(lastBlob, curText());
      say(lastRes.warn.length ? '⚠ ' + lastRes.warn.join(', ') + '. Nên thu lại, hoặc bấm “Giữ” nếu anh thấy vẫn ổn.' : '✓ Tốt: rõ, không rè, độ ồn ' + lastRes.snr + ' dB. Bấm “Giữ” để lưu.');
      if (!lastRes.warn.length && pref('auto')) await keep(); } catch (e) { lastRes = null; say('Bản thu lỗi: ' + (e && e.message || e) + '. Anh thu lại nhé.'); } ui(); }
  async function keep() { if (!lastRes) return; const id = 't' + Date.now().toString(36); await put('takes', { id, idx: custom ? -1 : idx, text: curText(), pcm: lastRes.pcm, sr: SR, dur: lastRes.dur, q: { peak: lastRes.peak, snr: lastRes.snr, warn: lastRes.warn }, ts: Date.now() });
    lastRes = null; lastBlob = null; if (custom) { custom = ''; const t = $('#gCustom'); if (t) t.value = ''; } else { idx++; pref('idx', idx); } say('Đã lưu. Câu tiếp theo:'); await refresh(); }
  function play(pcm) { const x = f32(pcm), b = ac().createBuffer(1, x.length, SR); b.copyToChannel(x, 0); const s = ac().createBufferSource(); s.buffer = b; s.connect(ac().destination); if (ac().state === 'suspended') ac().resume(); s.start(); }

  /* ---------- giao diện ---------- */
  function say(t) { const e = $('#gMsg'); if (e) e.textContent = t; }
  let TAKES = [];
  async function refresh() { try { TAKES = (await getAll('takes')).sort((a, b) => a.ts - b.ts); } catch (e) { TAKES = []; } ui(); }
  function ui() {
    const d = $('#gDlg'); if (!d) return; const tot = TAKES.reduce((a, t) => a + t.dur, 0), list = window.GIONG_CAU || [];
    $('#gStat').textContent = `Đã thu ${TAKES.length} câu · ${fmtT(tot)}` + (tot < 60 ? ' · cần ít nhất 1 phút để nhân bản nhanh' : tot < TARGET ? ` · nên thu đủ 20 phút để huấn luyện giọng riêng (còn ${fmtT(TARGET - tot)})` : ' · đủ để huấn luyện giọng riêng ✓');
    $('#gBar').style.width = Math.min(100, tot / TARGET * 100) + '%';
    $('#gNo').textContent = custom ? 'Câu của anh' : `Câu ${idx % list.length + 1}/${list.length}`; $('#gText').textContent = curText();
    $('#gRec').textContent = recOn ? '■ Dừng' : '● Thu'; $('#gRec').classList.toggle('rec', !recOn); $('#gPlay').disabled = !lastRes; $('#gKeep').disabled = !lastRes || recOn;
    $('#gList').innerHTML = TAKES.slice(-40).reverse().map(t => `<div class="row gtk"><button class="b sm" data-g="play" data-id="${t.id}">▶</button><span class="hint" style="flex:1">${esc(t.text)} <i>(${t.dur.toFixed(1)}s${t.q.warn && t.q.warn.length ? ', ⚠' : ''})</i></span><button class="b sm dan" data-g="del" data-id="${t.id}">Xóa</button></div>`).join('') || '<p class="hint">Chưa có câu nào.</p>';
    const k = pref('el-key'), vid = pref('el-voice');
    $('#gElKey').value = k || ''; $('#gElVoice').value = vid || ''; $('#gElModel').value = pref('el-model') || 'eleven_v4';
    $('#gSrv').value = pref('srv') || 'http://localhost:8000'; $('#gSrvVoice').value = pref('srv-voice') || '';
    kvGet('mine-cfg').then(c => { const e = $('#gMine'); if (e) e.textContent = c ? `Đã nạp giọng riêng: ${c.dataset || c.voice_name || 'giọng của anh'} (${c.audio && c.audio.sample_rate || 22050} Hz). Chọn “Giọng của anh (huấn luyện riêng)” ở ô lồng tiếng để dùng.` : 'Chưa nạp giọng huấn luyện riêng.'; }).catch(() => {});
  }
  function build() {
    if ($('#gDlg')) return; const d = document.createElement('dialog'); d.id = 'gDlg'; d.className = 'gdlg';
    d.innerHTML = `<form method="dialog" class="row" style="justify-content:space-between"><h2 style="margin:0">🎙 Phòng thu giọng của anh</h2><button class="b sm">Đóng</button></form>
<p class="hint">Mẹo: phòng yên tĩnh (tắt quạt, điều hòa), miệng cách mic 15–20 cm, đọc tự nhiên như lúc quay clip. Mỗi câu thu xong app tự kiểm tra rè, nhỏ, ồn. Bản thu chỉ nằm trong máy anh.</p>
<div class="gbar"><i id="gBar"></i></div><p class="hint" id="gStat"></p>
<div class="gcard"><div class="row" style="justify-content:space-between"><b id="gNo"></b><span class="row"><button class="b sm" type="button" data-g="prev">← Câu trước</button><button class="b sm" type="button" data-g="next">Câu khác →</button></span></div>
<p id="gText" class="gtext"></p><div class="gmeter"><i id="gMeter"></i></div>
<div class="row"><button class="b rec" type="button" id="gRec" data-g="rec">● Thu</button><button class="b" type="button" id="gPlay" data-g="replay">▶ Nghe lại</button><button class="b pri" type="button" id="gKeep" data-g="keep">✓ Giữ</button></div>
<label class="chk"><input type="checkbox" id="gAuto">Câu nào đạt thì tự lưu và sang câu kế (thu liền tay)</label>
<p class="hint" id="gMsg">Bấm “● Thu”, đọc câu ở trên, rồi bấm “■ Dừng”.</p></div>
<label class="f"><span>Hoặc đọc lời của anh (lời quảng cáo, lời kể anh hay dùng)</span><textarea id="gCustom" rows="2" placeholder="Gõ đúng câu anh sẽ đọc, rồi bấm Thu"></textarea></label>
<div class="row"><label class="b sm">Thêm file ghi âm có sẵn<input type="file" id="gRaw" accept="audio/*,video/*" multiple hidden></label><span class="hint">Ghi âm dài bằng điện thoại cũng được; sổ huấn luyện sẽ tự chép lời.</span></div>
<h3>Xuất dữ liệu giọng</h3>
<div class="row"><button class="b pri" type="button" data-g="zip">Tải bộ dữ liệu huấn luyện (.zip)</button><button class="b" type="button" data-g="sample">Tải mẫu giọng ngắn (.wav)</button></div>
<p class="hint">Bộ dữ liệu dùng để huấn luyện giọng riêng (hướng dẫn trong file HUONG-DAN.txt nằm trong .zip). Mẫu ngắn khoảng 1–2 phút dùng cho ElevenLabs hoặc VieNeu-TTS.</p>
<h3>Cách 1: Giọng huấn luyện riêng (miễn phí, chạy ngay trong app, không cần mạng)</h3>
<div class="row"><label class="b">Nạp giọng đã huấn luyện (.onnx và .onnx.json)<input type="file" id="gModel" accept=".onnx,.json,application/json,application/octet-stream" multiple hidden></label><button class="b sm dan" type="button" data-g="mineDel">Gỡ</button></div>
<p class="hint" id="gMine"></p>
<h3>Cách 2: Nhân bản nhanh qua ElevenLabs (giọng giống nhất, cần mạng, có phí)</h3>
<label class="f"><span>Khóa API ElevenLabs (chỉ lưu trên máy này)</span><input type="password" id="gElKey" autocomplete="off" placeholder="sk_..."></label>
<div class="two"><label class="f"><span>Mô hình</span><select id="gElModel"><option value="eleven_v4">Eleven v4 (giống giọng nhất)</option><option value="eleven_v3">Eleven v3</option><option value="eleven_flash_v2_5">Flash v2.5 (nhanh, rẻ)</option></select></label><label class="f"><span>Mã giọng (voice ID)</span><input id="gElVoice" placeholder="tự điền sau khi tạo"></label></div>
<div class="row"><button class="b pri" type="button" data-g="elMake">Tạo giọng từ bản thu</button><button class="b" type="button" data-g="elTest">Nghe thử</button></div>
<h3>Cách 3: Máy chủ VieNeu-TTS trên máy tính (miễn phí, nhân bản từ 3–8 giây)</h3>
<div class="two"><label class="f"><span>Địa chỉ máy chủ</span><input id="gSrv" placeholder="http://localhost:8000"></label><label class="f"><span>Tên giọng trên máy chủ</span><input id="gSrvVoice" placeholder="giong-anh"></label></div>
<div class="row"><button class="b" type="button" data-g="srvTest">Nghe thử</button></div>
<h3>Các câu đã thu</h3><div id="gList"></div>`;
    document.body.appendChild(d);
    d.addEventListener('click', async e => { const b = e.target.closest('[data-g]'); if (!b) return; const a = b.dataset.g, L = (window.GIONG_CAU || []).length || 1;
      try {
        if (a === 'rec') await recToggle();
        else if (a === 'replay' && lastRes) play(lastRes.pcm);
        else if (a === 'keep') await keep();
        else if (a === 'next') { custom = ''; idx = (idx + 1) % L; pref('idx', idx); lastRes = null; ui(); }
        else if (a === 'prev') { custom = ''; idx = (idx - 1 + L) % L; pref('idx', idx); lastRes = null; ui(); }
        else if (a === 'play') { const t = TAKES.find(x => x.id === b.dataset.id); if (t) play(t.pcm); }
        else if (a === 'del') { await del('takes', b.dataset.id); await refresh(); }
        else if (a === 'zip') await exportZip(b);
        else if (a === 'sample') await exportSample();
        else if (a === 'mineDel') { await del('kv', 'mine-model'); await del('kv', 'mine-cfg'); dispatchEvent(new Event('giong-model')); ui(); API.toast('Đã gỡ giọng huấn luyện riêng'); }
        else if (a === 'elMake') await elMake(b);
        else if (a === 'elTest') await test('eleven');
        else if (a === 'srvTest') await test('server');
      } catch (er) { say('Lỗi: ' + (er && er.message || er)); API.toast('Lỗi: ' + (er && er.message || er)); } });
    d.addEventListener('close', () => { if (recOn) { recOn = false; try { mrec.stop(); } catch (e) {} } micOff(); });
    $('#gAuto').checked = !!pref('auto'); $('#gAuto').addEventListener('change', e => pref('auto', e.target.checked));
    $('#gCustom').addEventListener('input', e => { custom = e.target.value.trim(); lastRes = null; ui(); });
    $('#gElKey').addEventListener('change', e => pref('el-key', e.target.value.trim()));
    $('#gElVoice').addEventListener('change', e => pref('el-voice', e.target.value.trim()));
    $('#gElModel').addEventListener('change', e => pref('el-model', e.target.value));
    $('#gSrv').addEventListener('change', e => pref('srv', e.target.value.trim()));
    $('#gSrvVoice').addEventListener('change', e => pref('srv-voice', e.target.value.trim()));
    $('#gRaw').addEventListener('change', async e => { let n = 0; for (const f of e.target.files) { await put('raw', { id: 'r' + Date.now().toString(36) + n, name: f.name, blob: f, ts: Date.now() }); n++; } e.target.value = ''; say(`Đã thêm ${n} file ghi âm. Chúng sẽ nằm trong thư mục raw/ của bộ dữ liệu.`); });
    $('#gModel').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; const m = fs.find(f => /\.onnx$/i.test(f.name)), j = fs.find(f => /\.json$/i.test(f.name));
      if (!m || !j) return say('Cần chọn cùng lúc 2 file: giọng .onnx và file cấu hình .onnx.json (giữ phím Ctrl để chọn cả hai, trên iPhone chọn nhiều file).');
      let cfg; try { cfg = JSON.parse(await j.text()); } catch (er) { return say('File .json không đọc được'); }
      await put('kv', await m.arrayBuffer(), 'mine-model'); await put('kv', cfg, 'mine-cfg'); dispatchEvent(new Event('giong-model')); setEngine('mine'); ui(); API.toast('Đã nạp giọng của anh. Ô lồng tiếng đã chuyển sang giọng này.'); });
  }

  /* ---------- xuất dữ liệu ---------- */
  async function exportZip(btn) {
    await refresh(); if (!TAKES.length) return say('Chưa có câu nào để xuất. Anh thu vài câu trước.');
    const old = btn.textContent; btn.disabled = true; const files = [], meta = [];
    try { let k = 0; for (const t of TAKES) { k++; if (k % 10 === 0) { btn.textContent = `Đang đóng gói ${k}/${TAKES.length}…`; await new Promise(r => setTimeout(r, 0)); }
        const nm = 'anh_' + String(k).padStart(4, '0') + '.wav', y = await resample(f32(t.pcm), t.sr || SR, 22050); files.push({ name: 'wavs/' + nm, data: wav16(y, 22050) }); meta.push(nm + '|' + t.text.replace(/[|\n]/g, ' ').trim()); }
      const raws = await getAll('raw').catch(() => []); for (const r of raws) files.push({ name: 'raw/' + r.name.replace(/[\\/:*?"<>|]/g, '_'), data: new Uint8Array(await r.blob.arrayBuffer()) });
      const tot = TAKES.reduce((a, t) => a + t.dur, 0);
      files.unshift({ name: 'metadata.csv', data: meta.join('\n') + '\n' }, { name: 'HUONG-DAN.txt', data: GUIDE(TAKES.length, tot, raws.length) });
      const z = zip(files), name = 'giong-anh-' + new Date().toISOString().slice(0, 10) + '.zip';
      await saveAny(z, name); say(`Đã xuất ${TAKES.length} câu (${fmtT(tot)})${raws.length ? ` và ${raws.length} file ghi âm` : ''}: ${name}`);
    } finally { btn.disabled = false; btn.textContent = old; } }
  async function bestSample(maxSec) { await refresh(); const ok = TAKES.filter(t => !(t.q.warn || []).length).sort((a, b) => (b.q.snr || 0) - (a.q.snr || 0)); const pick = []; let s = 0;
    for (const t of ok.length ? ok : TAKES) { if (s > maxSec) break; pick.push(t); s += t.dur + .35; }
    const n = Math.round(s * SR), x = new Float32Array(n + SR); let o = 0; for (const t of pick) { const y = f32(t.pcm); x.set(y, o); o += y.length + Math.round(.35 * SR); } return x.subarray(0, Math.max(1, o)); }
  async function exportSample() { if (!TAKES.length) await refresh(); if (!TAKES.length) return say('Chưa có câu nào. Anh thu khoảng 15–20 câu (1–2 phút) trước.');
    const x = await bestSample(100); await saveAny(new Blob([wav16(x, SR)], { type: 'audio/wav' }), 'mau-giong-anh.wav');
    const one = TAKES.filter(t => t.dur >= 3 && t.dur <= 9 && !(t.q.warn || []).length).sort((a, b) => b.q.snr - a.q.snr)[0];
    if (one) await saveAny(new Blob([wav16(f32(one.pcm), SR)], { type: 'audio/wav' }), 'mau-giong-anh-8-giay.wav');
    say(`Đã xuất mẫu giọng ${Math.round(x.length / SR)} giây` + (one ? ' và một câu 3–8 giây (cho VieNeu-TTS).' : '.')); }
  async function saveAny(blob, name) { if (API.saveBlob) { const r = await API.saveBlob(blob, name, name.split('.').pop()); if (r !== 'fail') return r; }
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  const GUIDE = (n, tot, raw) => `BỘ DỮ LIỆU GIỌNG CỦA ANH — từ app Bàn dựng video
=====================================================
${n} câu đã kiểm tra, tổng ${fmtT(tot)}${raw ? `, kèm ${raw} file ghi âm thô trong thư mục raw/` : ''}.
Định dạng: wavs/*.wav (22050 Hz, mono, 16-bit) + metadata.csv (tên_file|lời đọc) — chuẩn LJSpeech, dùng được cho Piper, VieNeu-TTS, F5-TTS, Coqui.

CÁCH HUẤN LUYỆN GIỌNG RIÊNG CHẠY NGAY TRONG APP (miễn phí):
1. Mở sổ huấn luyện trên Google Colab:
   https://colab.research.google.com/github/Bevuvu/ban-dung-video/blob/main/huan-luyen-giong/HuanLuyenGiong.ipynb
2. Menu Thời gian chạy > Thay đổi loại thời gian chạy > chọn GPU T4 > Lưu.
3. Bấm chạy lần lượt từng ô, khi được hỏi thì tải file .zip này lên.
4. Chạy xong sẽ tải về 2 file: vi_VN-giong-anh-medium.onnx và .onnx.json.
5. Trong app: Âm thanh > Phòng thu giọng > "Nạp giọng đã huấn luyện", chọn cả 2 file.
Càng nhiều câu càng giống: tối thiểu 10 phút, tốt nhất 20–40 phút.

CÁCH NHÂN BẢN NHANH (không cần huấn luyện):
- ElevenLabs: dùng file mau-giong-anh.wav (nút "Tải mẫu giọng ngắn" trong app), hoặc bấm "Tạo giọng từ bản thu" ngay trong app.
- VieNeu-TTS (miễn phí, chạy trên máy tính Windows): dùng file mau-giong-anh-8-giay.wav làm giọng mẫu.
`;

  /* ---------- các cách đọc ---------- */
  const ENG = [['piper', 'Giọng AI có sẵn (miễn phí)'], ['mine', 'Giọng anh – huấn luyện riêng'], ['eleven', 'Giọng anh – ElevenLabs'], ['server', 'Giọng anh – VieNeu trên máy tính']];
  const engine = () => pref('engine') || 'piper';
  function setEngine(v) { pref('engine', v); for (const s of document.querySelectorAll('.vEng')) s.value = v; }
  async function elMake(btn) {
    const key = ($('#gElKey').value || '').trim(); if (!key) return say('Anh dán khóa API ElevenLabs vào ô trên trước (lấy ở elevenlabs.io > Developers > API Keys).');
    pref('el-key', key); await refresh(); const tot = TAKES.reduce((a, t) => a + t.dur, 0); if (tot < 45) return say(`Mới thu ${Math.round(tot)} giây. Thu thêm cho đủ khoảng 1–2 phút rồi tạo giọng.`);
    const x = await bestSample(110), fd = new FormData(); fd.append('name', 'Giọng anh — Bàn dựng video'); fd.append('description', 'Giọng tiếng Việt của chủ kênh, thu bằng app Bàn dựng video');
    fd.append('files', new Blob([wav16(x, SR)], { type: 'audio/wav' }), 'mau-giong-anh.wav'); fd.append('remove_background_noise', 'false');
    const old = btn.textContent; btn.disabled = true; btn.textContent = 'Đang gửi mẫu giọng…';
    try { const r = await fetch('https://api.elevenlabs.io/v1/voices/add', { method: 'POST', headers: { 'xi-api-key': key }, body: fd }); const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((j.detail && (j.detail.message || j.detail)) || ('lỗi ' + r.status));
      pref('el-voice', j.voice_id); $('#gElVoice').value = j.voice_id; setEngine('eleven'); say('Đã tạo giọng trên ElevenLabs. Ô lồng tiếng đã chuyển sang giọng này. Bấm “Nghe thử”.');
    } catch (e) { say('Chưa tạo được giọng: ' + (e && e.message || e) + '. Gói miễn phí có thể không cho nhân bản giọng; gói Starter (5 USD/tháng) có quyền dùng thương mại.'); }
    finally { btn.disabled = false; btn.textContent = old; } }
  async function speak(text, rate, eng) {
    eng = eng || engine();
    if (eng === 'eleven') { const key = pref('el-key'), vid = pref('el-voice'), model = pref('el-model') || 'eleven_v4'; if (!key || !vid) throw new Error('chưa cài ElevenLabs (mở Phòng thu giọng để dán khóa và tạo giọng)');
      const body = { text, model_id: model, language_code: 'vi', voice_settings: { stability: .5, similarity_boost: .9, style: 0, use_speaker_boost: true, speed: Math.max(.7, Math.min(1.2, rate || 1)) } };
      const go = b => fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vid)}?output_format=mp3_44100_128`, { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, body: JSON.stringify(b) });
      let r = await go(body); if (r.status === 400 || r.status === 422) { delete body.language_code; r = await go(body); }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error('ElevenLabs: ' + ((j.detail && (j.detail.message || j.detail.status)) || r.status)); }
      return new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }); }
    if (eng === 'server') { const base = (pref('srv') || 'http://localhost:8000').replace(/\/+$/, ''), voice = pref('srv-voice') || undefined;
      const r = await fetch(base + '/v1/audio/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'vieneu', input: text, voice, response_format: 'wav', speed: rate || 1 }) });
      if (!r.ok) throw new Error('máy chủ giọng trả lỗi ' + r.status); return new Blob([await r.arrayBuffer()], { type: r.headers.get('content-type') || 'audio/wav' }); }
    throw new Error('cách đọc không hợp lệ'); }
  async function test(eng) { say('Đang đọc thử…'); const b = await speak('Xin chào cả nhà, đây là giọng của mình trong app Bàn dựng video.', 1, eng); const u = URL.createObjectURL(b), a = new Audio(u); a.onended = () => URL.revokeObjectURL(u); await a.play(); say('Đang phát giọng thử.'); }
  async function mineModel() { try { const m = await kvGet('mine-model'), c = await kvGet('mine-cfg'); return m && c ? { model: m, cfg: c } : null; } catch (e) { return null; } }

  window.GiongAnh = {
    init(api) { API = Object.assign(API, api || {});
      for (const s of document.querySelectorAll('.vEng')) { s.innerHTML = ENG.map(e => `<option value="${e[0]}">${e[1]}</option>`).join(''); s.value = engine(); s.addEventListener('change', e => setEngine(e.target.value)); } },
    open() { build(); const d = $('#gDlg'); if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); } refresh(); },
    engine, setEngine, speak, mineModel,
    label: e => (ENG.find(x => x[0] === (e || engine())) || ENG[0])[1]
  };
})();
