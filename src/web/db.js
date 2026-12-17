/* Sunplus DK channel database (db15) reader/writer.
   Format confirmed against the user's db.bin: 24-byte header, 36-byte satellites,
   36-byte transponders, then TV channels and radio channels (92/96/100 bytes each).
   Unknown bytes are kept in each record's raw buffer and written back untouched. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DB15 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var HDR = 24, SAT = 36, TP = 36, SIZES = [92, 96, 100];

  function u8(b, o) { return b[o]; }
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function w8(b, o, v) { b[o] = v & 255; }
  function w16(b, o, v) { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; }
  function w32(b, o, v) { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255; b[o + 3] = (v >> 24) & 255; }

  /* ISO 8859-6 (the table the receiver uses when a name starts with 0x02). */
  var A2B = {'\u0621':0xC1,'\u0622':0xC2,'\u0623':0xC3,'\u0624':0xC4,'\u0625':0xC5,'\u0626':0xC6,'\u0627':0xC7,'\u0628':0xC8,'\u0629':0xC9,'\u062A':0xCA,'\u062B':0xCB,'\u062C':0xCC,'\u062D':0xCD,'\u062E':0xCE,'\u062F':0xCF,'\u0630':0xD0,'\u0631':0xD1,'\u0632':0xD2,'\u0633':0xD3,'\u0634':0xD4,'\u0635':0xD5,'\u0636':0xD6,'\u0637':0xD8,'\u0638':0xD9,'\u0639':0xDA,'\u063A':0xDB,'\u0640':0xDC,'\u0641':0xDD,'\u0642':0xDE,'\u0643':0xDF,'\u0644':0xE0,'\u0645':0xE1,'\u0646':0xE2,'\u0647':0xE3,'\u0648':0xE4,'\u0649':0xE5,'\u064A':0xE6,'\u064B':0xE7,'\u064C':0xE8,'\u064D':0xE9,'\u064E':0xEA,'\u064F':0xEB,'\u0650':0xEC,'\u0651':0xED,'\u0652':0xEE,'\u060C':0xAC,'\u061F':0xBF};
  var B2A = {}; Object.keys(A2B).forEach(function (k) { B2A[A2B[k]] = k; });

  function decodeText(raw, at, len) {
    var sel = 0, i = at, end = at + len;
    if (raw[i] < 0x20) { sel = raw[i]; i++; }
    var out = '';
    for (; i < end && raw[i] !== 0; i++) {
      var b = raw[i];
      if (sel === 0x02) out += (B2A[b] || String.fromCharCode(b));
      else out += String.fromCharCode(b);
    }
    return out;
  }

  /* Writes a name into a fixed field. Keeps the field's existing table selector when it still fits. */
  function encodeText(raw, at, len, text) {
    var sel = raw[at] < 0x20 ? raw[at] : 0;
    var bytes = [], i, c, arabic = false;
    for (i = 0; i < text.length; i++) if (text.charCodeAt(i) > 0x7F) { arabic = true; break; }
    if (arabic) {
      for (i = 0; i < text.length; i++) {
        c = text[i];
        if (c === ' ') bytes.push(0x20);
        else if (A2B[c]) bytes.push(A2B[c]);
        else return false;
      }
      sel = 0x02;
    } else {
      for (i = 0; i < text.length; i++) {
        c = text.charCodeAt(i);
        if (c < 0x20 || c > 0x7E) return false;
        bytes.push(c);
      }
      if (sel === 0x02) sel = 0;
    }
    var need = bytes.length + 1 + (sel ? 1 : 0);
    if (need > len) return false;
    var p = at;
    if (sel) { raw[p++] = sel; }
    for (i = 0; i < bytes.length; i++) raw[p++] = bytes[i];
    while (p < at + len) raw[p++] = 0;
    return true;
  }

  function sliceRaw(src, at, size) { return src.slice(at, at + size); }

  function parse(input) {
    var data = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (data.length < HDR) throw new Error('الملف أصغر من الهيدر.');
    if (!(data[0] === 0x64 && data[1] === 0x62 && data[2] === 0x31 && data[3] === 0x35))
      throw new Error('الملف مش db15 (أول 4 بايت لازم تكون db15).');
    var headerWord = u32(data, 4), tpCount = u32(data, 8), tvCount = u32(data, 12),
        radioCount = u32(data, 16), satCount = u32(data, 20);
    var fixed = HDR + satCount * SAT + tpCount * TP;
    var channels = tvCount + radioCount;
    var chanBytes = data.length - fixed;
    if (chanBytes < 0) throw new Error('حجم الملف أقل من الأجزاء الثابتة.');
    if (channels === 0) { if (chanBytes !== 0) throw new Error('في بايتات زيادة بعد القنوات.'); }
    else if (chanBytes % channels !== 0) throw new Error('حجم سجل القناة مش عدد صحيح (حجم الملف مش متوافق مع الأعداد).');
    var channelSize = channels === 0 ? 92 : chanBytes / channels;
    if (SIZES.indexOf(channelSize) < 0) throw new Error('حجم سجل القناة غير معروف: ' + channelSize);

    var db = { headerWord: headerWord, channelSize: channelSize, sats: [], tps: [], tv: [], radio: [] };
    var at = HDR, i;
    for (i = 0; i < satCount; i++, at += SAT) db.sats.push(makeSat(sliceRaw(data, at, SAT)));
    for (i = 0; i < tpCount; i++, at += TP) db.tps.push(makeTp(sliceRaw(data, at, TP)));
    for (i = 0; i < tvCount; i++, at += channelSize) db.tv.push(makeChan(sliceRaw(data, at, channelSize), false));
    for (i = 0; i < radioCount; i++, at += channelSize) db.radio.push(makeChan(sliceRaw(data, at, channelSize), true));
    return db;
  }

  function makeSat(raw) {
    return {
      raw: raw,
      get name() { return decodeText(raw, 4, 20); },
      set name(v) { encodeText(raw, 4, 20, v); },
      get position() { return u32(raw, 24); },
      get west() { return (raw[0] & 0x10) !== 0; },
      get lon() { return (this.west ? -1 : 1) * this.position / 10; },
      get lnbLow() { return u16(raw, 28); },
      get lnbHigh() { return u16(raw, 30); }
    };
  }

  function makeTp(raw) {
    return {
      raw: raw,
      get name() { return decodeText(raw, 0, 16); },
      set name(v) { encodeText(raw, 0, 16, v); },
      get freq() { return u16(raw, 16); },
      set freq(v) { w16(raw, 16, v); },
      get sr() { return u16(raw, 18); },
      set sr(v) { w16(raw, 18, v); },
      get satIdx() { return u16(raw, 20); },
      set satIdx(v) { w16(raw, 20, v); },
      get id() { return u16(raw, 22); },
      set id(v) { w16(raw, 22, v); },
      get pol() { return raw[24] === 1 ? 'H' : 'V'; },
      set pol(v) { w8(raw, 24, v === 'H' ? 1 : 0); }
    };
  }

  function makeChan(raw, isRadio) {
    return {
      raw: raw, isRadio: !!isRadio,
      get flags() { return raw[0]; },
      get kind() { return raw[1]; },
      get name() { return decodeText(raw, 2, 42); },
      set name(v) { encodeText(raw, 2, 42, v); },
      get tpIdx() { return u16(raw, 44); },
      set tpIdx(v) { w16(raw, 44, v); },
      get sid() { return u16(raw, 46); },
      set sid(v) { w16(raw, 46, v); },
      get tsid() { return u16(raw, 48); },
      set tsid(v) { w16(raw, 48, v); },
      get onid() { return u16(raw, 50); },
      set onid(v) { w16(raw, 50, v); },
      get fav() { return raw[52]; },
      set fav(v) { w8(raw, 52, v); },
      get scrambled() { return (raw[53] & 0x10) !== 0; },
      set scrambled(v) { raw[53] = v ? (raw[53] | 0x10) : (raw[53] & ~0x10); },
      get vpid() { return u16(raw, 56) & 0x1FFF; },
      get pcr() { return u16(raw, 80) & 0x1FFF; },
      get pmt() { return u16(raw, 82) & 0x1FFF; }
    };
  }

  function build(db) {
    var chanSize = db.channelSize;
    var n = HDR + db.sats.length * SAT + db.tps.length * TP + (db.tv.length + db.radio.length) * chanSize;
    var out = new Uint8Array(n);
    out[0] = 0x64; out[1] = 0x62; out[2] = 0x31; out[3] = 0x35;
    w32(out, 4, db.headerWord);
    w32(out, 8, db.tps.length);
    w32(out, 12, db.tv.length);
    w32(out, 16, db.radio.length);
    w32(out, 20, db.sats.length);
    var at = HDR, i;
    for (i = 0; i < db.sats.length; i++) { out.set(db.sats[i].raw, at); at += SAT; }
    for (i = 0; i < db.tps.length; i++) { out.set(db.tps[i].raw, at); at += TP; }
    for (i = 0; i < db.tv.length; i++) { out.set(db.tv[i].raw, at); at += chanSize; }
    for (i = 0; i < db.radio.length; i++) { out.set(db.radio[i].raw, at); at += chanSize; }
    return out;
  }

  /* A new transponder record copied from a template so unknown bytes stay plausible. */
  function newTp(template, name, freq, pol, sr, satIdx, id) {
    var raw = new Uint8Array(TP);
    if (template) raw.set(template.raw, 0);
    else { raw[25] = 1; raw[31] = 1; }
    var t = makeTp(raw);
    t.name = name; t.freq = freq; t.pol = pol; t.sr = sr; t.satIdx = satIdx; t.id = id;
    return t;
  }

  /* A new channel record copied from a template so unknown bytes stay plausible. */
  function newChan(template, o) {
    var size = template ? template.raw.length : 92;
    var raw = new Uint8Array(size);
    if (template) raw.set(template.raw, 0);
    var c = makeChan(raw, !!o.isRadio);
    c.name = o.name;
    c.tpIdx = o.tpIdx || 0;
    c.sid = o.sid || 0; c.tsid = o.tsid || 0; c.onid = o.onid || 0;
    c.fav = o.fav || 0;
    c.scrambled = !!o.scrambled;
    return c;
  }

  function makeSatFrom(raw) { return makeSat(raw instanceof Uint8Array ? raw : new Uint8Array(raw)); }
  function makeTpFrom(raw) { return makeTp(raw instanceof Uint8Array ? raw : new Uint8Array(raw)); }
  function makeChanFrom(raw, isRadio) { return makeChan(raw instanceof Uint8Array ? raw : new Uint8Array(raw), isRadio); }

  return { parse: parse, build: build, newTp: newTp, newChan: newChan, encodeText: encodeText, decodeText: decodeText,
           makeSatFrom: makeSatFrom, makeTpFrom: makeTpFrom, makeChanFrom: makeChanFrom,
           HDR: HDR, SAT: SAT, TP: TP };
});
