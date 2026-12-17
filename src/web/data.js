/* Data interchange for the db15 editor: xlsx/csv export-import and db.bin merge.
   No external libraries, no network. Runs in the browser and in Node (for tests).
   Everything here only reads/writes records through DB15, so unknown bytes stay intact. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./db.js'));
  else root.DATA = factory(root.DB15);
})(typeof self !== 'undefined' ? self : this, function (DB15) {
  'use strict';

  /* ================= zip / xlsx ================= */
  var CRC = (function () {
    var t = new Uint32Array(256), c, i, k;
    for (i = 0; i < 256; i++) { c = i; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
    return t;
  })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function enc(s) { return new TextEncoder().encode(s); }
  function dec(u8) { return new TextDecoder('utf-8').decode(u8); }
  function dosTime(d) {
    function dosTime(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
             date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
  }

  /* stored (uncompressed) zip — Excel opens it fine and it needs no compressor. */
  function buildZip(files) {
    var chunks = [], central = [], offset = 0, dt = dosTime(new Date());
    files.forEach(function (f) {
      var nameBytes = enc(f.name), crc = crc32(f.data), size = f.data.length;
      var lh = new Uint8Array(30 + nameBytes.length), dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true); dv.setUint16(10, dt.time, true); dv.setUint16(12, dt.date, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, size, true); dv.setUint32(22, size, true);
      dv.setUint16(26, nameBytes.length, true); dv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      chunks.push(lh, f.data);
      var cd = new Uint8Array(46 + nameBytes.length), cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
      cv.setUint16(12, dt.time, true); cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, size, true); cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += lh.length + size;
    });
    var cdSize = 0; central.forEach(function (c) { cdSize += c.length; });
    var eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    var out = new Uint8Array(offset + cdSize + 22), p = 0;
    chunks.forEach(function (c) { out.set(c, p); p += c.length; });
    central.forEach(function (c) { out.set(c, p); p += c.length; });
    out.set(eocd, p);
    return out;
  }

  function readZip(bytes) {
    var eocd = -1, i;
    for (i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--)
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) { eocd = i; break; }
    if (eocd < 0) throw new Error('الملف مش zip/xlsx صالح.');
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), out = {};
    for (i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = dec(bytes.subarray(p + 46, p + 46 + nlen));
      var lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true);
      var start = lho + 30 + lnlen + lelen;
      out[name] = { method: method, data: bytes.subarray(start, start + csize) };
      p += 46 + nlen + elen + clen;
    }
    return out;
  }

  function inflate(data) {
    if (typeof DecompressionStream !== 'undefined') {
      var ds = new DecompressionStream('deflate-raw');
      var w = ds.writable.getWriter();
      w.write(data); w.close();
      return new Response(ds.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }
    if (typeof require === 'function') {
      var z = require('zlib');
      return Promise.resolve(new Uint8Array(z.inflateRawSync(data)));
    }
    return Promise.reject(new Error('المتصفح ده مش بيفك ضغط xlsx — صدّر CSV بدلًا منه.'));
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function unesc(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); }).replace(/&amp;/g, '&');
  }
  function colRef(n) { var s = ''; n++; while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; var s = m[1], n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n - 1; }

  /* sheets: [{name, widths:[..], rows:[[cell,..],..]}] — first row is the header. */
  function buildXlsx(sheets) {
    function sheetXml(sh) {
      var out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'];
      if (sh.widths && sh.widths.length) {
        out.push('<cols>');
        sh.widths.forEach(function (w, i) { out.push('<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'); });
        out.push('</cols>');
      }
      out.push('<sheetData>');
      sh.rows.forEach(function (row, ri) {
        out.push('<row r="' + (ri + 1) + '">');
        row.forEach(function (v, ci) {
          if (v === null || v === undefined || v === '') return;
          var ref = colRef(ci) + (ri + 1);
          if (typeof v === 'number' && isFinite(v)) out.push('<c r="' + ref + '"><v>' + v + '</v></c>');
          else out.push('<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>');
        });
        out.push('</row>');
      });
      out.push('</sheetData></worksheet>');
      return out.join('');
    }
    var files = [
      { name: '[Content_Types].xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>') },
      { name: '_rels/.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>') },
      { name: 'xl/workbook.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map(function (s, i) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') +
        '</sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>') },
      { name: 'xl/styles.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border/></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
        '</styleSheet>') }
    ];
    sheets.forEach(function (s, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: enc(sheetXml(s)) }); });
    return buildZip(files);
  }

  function parseSheetRows(xml, shared) {
    var rows = [], pos = 0, guard = 0;
    while (guard++ < 200000) {
      var rs = xml.indexOf('<row', pos); if (rs < 0) break;
      var rtagEnd = xml.indexOf('>', rs); if (rtagEnd < 0) break;
      var rtag = xml.slice(rs, rtagEnd + 1);
      var rself = /\/>$/.test(rtag);
      var rend = rself ? rtagEnd + 1 : xml.indexOf('</row>', rtagEnd);
      if (rend < 0) break;
      var inner = rself ? '' : xml.slice(rtagEnd + 1, rend);
      var rnum = parseInt((/ r="(\d+)"/.exec(rtag) || [])[1], 10);
      var cells = [], cp = 0, g2 = 0;
      while (g2++ < 5000) {
        var cs = inner.indexOf('<c ', cp); if (cs < 0) { cs = inner.indexOf('<c>', cp); }
        if (cs < 0) break;
        var ctagEnd = inner.indexOf('>', cs); if (ctagEnd < 0) break;
        var ctag = inner.slice(cs, ctagEnd + 1);
        var cself = /\/>$/.test(ctag);
        var cend = cself ? ctagEnd + 1 : inner.indexOf('</c>', ctagEnd);
        if (cend < 0) break;
        var body = cself ? '' : inner.slice(ctagEnd + 1, cend);
        var ref = (/ r="([A-Z]+\d+)"/.exec(ctag) || [])[1];
        var t = (/ t="([^"]+)"/.exec(ctag) || [])[1];
        var val = '';
        if (t === 'inlineStr') { var mi = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body); val = mi ? unesc(mi[1]) : ''; }
        else if (t === 's') { var mv = /<v>([\s\S]*?)<\/v>/.exec(body); val = mv ? (shared[+mv[1]] || '') : ''; }
        else { var mv2 = /<v>([\s\S]*?)<\/v>/.exec(body); if (mv2) val = unesc(mv2[1]); }
        var ci = ref ? colIndex(ref) : cells.length;
        if (ci < 0) ci = cells.length;
        cells[ci] = val;
        cp = cend + 4;
      }
      var ri = (isNaN(rnum) ? rows.length : rnum - 1);
      rows[ri] = cells;
      pos = rend + 6;
    }
    for (var i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    return rows;
  }

  /* -> Promise<[{name, rows}]> */
  function readXlsx(bytes) {
    var files, shared = [];
    try { files = readZip(bytes); } catch (e) { return Promise.reject(e); }
    var jobs = [];
    if (files['xl/sharedStrings.xml']) jobs.push(inflateEntry(files['xl/sharedStrings.xml']).then(function (txt) {
      var re = /<si>([\s\S]*?)<\/si>/g, m;
      while ((m = re.exec(txt))) {
        var parts = [], re2 = /<t[^>]*>([\s\S]*?)<\/t>/g, m2;
        while ((m2 = re2.exec(m[1]))) parts.push(unesc(m2[1]));
        shared.push(parts.join(''));
      }
    }));
    return Promise.all(jobs).then(function () {
      var names = [], rels = {};
      var wb = files['xl/workbook.xml'];
      return Promise.all([
        wb ? inflateEntry(wb) : Promise.resolve(''),
        files['xl/_rels/workbook.xml.rels'] ? inflateEntry(files['xl/_rels/workbook.xml.rels']) : Promise.resolve('')
      ]).then(function (r) {
        var wbTxt = r[0], relTxt = r[1], m;
        var reR = /<Relationship\b[^>]*>/g;
        while ((m = reR.exec(relTxt))) {
          var id = (/Id="([^"]+)"/.exec(m[0]) || [])[1], tg = (/Target="([^"]+)"/.exec(m[0]) || [])[1];
          if (id && tg) rels[id] = tg.replace(/^\.?\//, '').replace(/^xl\//, '');
        }
        var reS = /<sheet\b[^>]*\/?>/g, order = [];
        while ((m = reS.exec(wbTxt))) {
          var nm = (/name="([^"]*)"/.exec(m[0]) || [])[1], rid = (/r:id="([^"]+)"/.exec(m[0]) || [])[1];
          order.push({ name: nm ? unesc(nm) : 'Sheet' + (order.length + 1), target: rid && rels[rid] ? 'xl/' + rels[rid] : null });
        }
        if (!order.length) {
          Object.keys(files).forEach(function (k) { if (/^xl\/worksheets\/sheet\d+\.xml$/.test(k)) order.push({ name: k.replace(/.*\//, '').replace('.xml', ''), target: k }); });
          order.sort(function (a, b) { return a.target < b.target ? -1 : 1; });
        }
        return Promise.all(order.map(function (s) {
          var entry = files[s.target] || files['xl/worksheets/sheet1.xml'];
          return entry ? inflateEntry(entry).then(function (txt) { return { name: s.name, rows: parseSheetRows(txt, shared) }; }) : null;
        }));
      }).then(function (list) { return list.filter(Boolean); });
    });
  }

  function inflateEntry(e) {
    if (e.method === 0) return Promise.resolve(dec(e.data));
    return inflate(e.data).then(dec);
  }

  /* ================= csv ================= */
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function buildCsv(rows) { return '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
  function parseCsv(text) {
    text = String(text).replace(/^\ufeff/, '');
    var firstLine = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n'));
    var delim = ',';
    if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) delim = ';';
    else if ((firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length) delim = '\t';
    var rows = [], row = [], cell = '', i = 0, q = false;
    while (i < text.length) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i += 2; continue; } q = false; i++; continue; }
        cell += ch; i++; continue;
      }
      if (ch === '"') { q = true; i++; continue; }
      if (ch === delim) { row.push(cell); cell = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; continue; }
      cell += ch; i++;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  /* ================= columns ================= */
  function norm(s) {
    return String(s == null ? '' : s).trim().toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[()\[\]:؟?*#]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function normName(s) { return norm(s).replace(/\b(hd|sd|uhd)\b/g, ' ').replace(/[^a-z0-9\u0600-\u06FF]+/g, ''); }
  function num(v) { if (v === '' || v == null) return null; var n = parseFloat(String(v).replace(/[^\d.\-]/g, '')); return isNaN(n) ? null : n; }
  function truthy(v) {
    var s = norm(v);
    return ['نعم', 'اه', 'أه', 'ايوه', 'ايوا', 'yes', 'y', 'true', '1', 'x', '✓', 'صح', 'حذف', 'delete'].indexOf(s) >= 0;
  }

  var CH_COLS = [
    { key: 'key', label: 'المفتاح', aliases: ['المفتاح', 'key', 'id', 'الرقم'] },
    { key: 'kind', label: 'النوع', aliases: ['النوع', 'type', 'نوع'] },
    { key: 'name', label: 'الاسم', aliases: ['الاسم', 'اسم القناة', 'name', 'channel', 'القناة'], required: true },
    { key: 'freq', label: 'التردد', aliases: ['التردد', 'frequency', 'freq', 'التردد mhz'] },
    { key: 'pol', label: 'القطبية', aliases: ['القطبية', 'pol', 'polarization', 'الاستقطاب'] },
    { key: 'sr', label: 'SR', aliases: ['sr', 'معدل الترميز', 'symbol rate'] },
    { key: 'sid', label: 'SID', aliases: ['sid'] },
    { key: 'tsid', label: 'TSID', aliases: ['tsid'] },
    { key: 'onid', label: 'ONID', aliases: ['onid'] },
    { key: 'fav', label: 'المفضلة', aliases: ['المفضلة', 'fav', 'favorite', 'المفضل'] },
    { key: 'scr', label: 'مشفرة', aliases: ['مشفرة', 'scrambled', 'مشفر', 'pay'] },
    { key: 'del', label: 'حذف', aliases: ['حذف', 'delete', 'مسح', 'حذف؟'] },
    { key: 'note', label: 'ملاحظة', aliases: ['ملاحظة', 'notes', 'note', 'تعليق'] }
  ];
  var TP_COLS = [
    { key: 'key', label: 'المفتاح', aliases: ['المفتاح', 'key', 'id', 'الرقم'] },
    { key: 'name', label: 'الشبكة', aliases: ['الشبكة', 'network', 'اسم الشبكة', 'name'] },
    { key: 'freq', label: 'التردد', aliases: ['التردد', 'frequency', 'freq'], required: true },
    { key: 'pol', label: 'القطبية', aliases: ['القطبية', 'pol', 'polarization', 'الاستقطاب'], required: true },
    { key: 'sr', label: 'SR', aliases: ['sr', 'معدل الترميز', 'symbol rate'] },
    { key: 'sat', label: 'القمر', aliases: ['القمر', 'satellite', 'sat'] },
    { key: 'pos', label: 'الموقع', aliases: ['الموقع', 'position', 'pos'] },
    { key: 'nch', label: 'عدد القنوات', aliases: ['عدد القنوات', 'channels', 'قنوات'] },
    { key: 'del', label: 'حذف', aliases: ['حذف', 'delete', 'مسح'] },
    { key: 'note', label: 'ملاحظة', aliases: ['ملاحظة', 'notes', 'note'] }
  ];

  function mapHeaders(headerRow, spec) {
    var map = {}, found = [], missing = [];
    var aliasIndex = {};
    spec.forEach(function (c) { c.aliases.forEach(function (a) { aliasIndex[norm(a)] = c.key; }); });
    (headerRow || []).forEach(function (h, i) {
      var k = aliasIndex[norm(h)];
      if (k && map[k] === undefined) { map[k] = i; found.push(k); }
    });
    spec.forEach(function (c) { if (c.required && map[c.key] === undefined) missing.push(c.label); });
    return { map: map, missing: missing, found: found };
  }

  /* ================= keys ================= */
  function chKeyBase(c, tp) {
    return (c.isRadio ? 'R' : 'T') + '-' + c.sid + '-' + c.tsid + '-' + c.onid + '-' + (tp ? tp.freq + tp.pol : '0');
  }
  function keyList(db) {
    var used = {}, out = [];
    db.tv.concat(db.radio).forEach(function (c) {
      var base = chKeyBase(c, db.tps[c.tpIdx]), k = base, n = 1;
      while (used[k]) { n++; k = base + '#' + n; }
      used[k] = 1;
      out.push({ c: c, key: k });
    });
    return out;
  }
  function tpKeyList(db) {
    var used = {}, out = [];
    db.tps.forEach(function (t) {
      var base = 'P-' + t.freq + t.pol, k = base, n = 1;
      while (used[k]) { n++; k = base + '#' + n; }
      used[k] = 1;
      out.push({ t: t, key: k });
    });
    return out;
  }

  /* ================= export rows ================= */
  function channelRows(db) {
    var rows = [CH_COLS.map(function (c) { return c.label; })];
    keyList(db).forEach(function (x) {
      var c = x.c, tp = db.tps[c.tpIdx];
      rows.push([x.key, c.isRadio ? 'راديو' : 'تلفزيون', c.name, tp ? tp.freq : '', tp ? tp.pol : '',
        tp ? tp.sr : '', c.sid, c.tsid, c.onid, c.fav || '', c.scrambled ? 'نعم' : 'لا', '', '']);
    });
    return rows;
  }
  function tpRows(db) {
    var counts = {};
    db.tv.concat(db.radio).forEach(function (c) { counts[c.tpIdx] = (counts[c.tpIdx] || 0) + 1; });
    var rows = [TP_COLS.map(function (c) { return c.label; })];
    tpKeyList(db).forEach(function (x) {
      var t = x.t, sat = db.sats[t.satIdx];
      rows.push([x.key, t.name, t.freq, t.pol, t.sr, sat ? sat.name : '', sat ? (Math.abs(sat.lon) + (sat.west ? 'W' : 'E')) : '',
        counts[db.tps.indexOf(t)] || 0, '', '']);
    });
    return rows;
  }
  var CH_WIDTHS = [22, 10, 34, 9, 8, 8, 8, 8, 8, 9, 8, 7, 20];
  var TP_WIDTHS = [14, 22, 9, 8, 8, 22, 9, 10, 7, 20];

  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
             date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
  }

  /* stored (uncompressed) zip — Excel opens it fine and it needs no compressor. */
  function buildZip(files) {
    var chunks = [], central = [], offset = 0, dt = dosTime(new Date());
    files.forEach(function (f) {
      var nameBytes = enc(f.name), crc = crc32(f.data), size = f.data.length;
      var lh = new Uint8Array(30 + nameBytes.length), dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true); dv.setUint16(10, dt.time, true); dv.setUint16(12, dt.date, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, size, true); dv.setUint32(22, size, true);
      dv.setUint16(26, nameBytes.length, true); dv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      chunks.push(lh, f.data);
      var cd = new Uint8Array(46 + nameBytes.length), cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
      cv.setUint16(12, dt.time, true); cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, size, true); cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += lh.length + size;
    });
    var cdSize = 0; central.forEach(function (c) { cdSize += c.length; });
    var eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    var out = new Uint8Array(offset + cdSize + 22), p = 0;
    chunks.forEach(function (c) { out.set(c, p); p += c.length; });
    central.forEach(function (c) { out.set(c, p); p += c.length; });
    out.set(eocd, p);
    return out;
  }

  function readZip(bytes) {
    var eocd = -1, i;
    for (i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--)
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) { eocd = i; break; }
    if (eocd < 0) throw new Error('الملف مش zip/xlsx صالح.');
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), out = {};
    for (i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = dec(bytes.subarray(p + 46, p + 46 + nlen));
      var lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true);
      var start = lho + 30 + lnlen + lelen;
      out[name] = { method: method, data: bytes.subarray(start, start + csize) };
      p += 46 + nlen + elen + clen;
    }
    return out;
  }

  function inflate(data) {
    if (typeof DecompressionStream !== 'undefined') {
      var ds = new DecompressionStream('deflate-raw');
      var w = ds.writable.getWriter();
      w.write(data); w.close();
      return new Response(ds.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }
    if (typeof require === 'function') {
      var z = require('zlib');
      return Promise.resolve(new Uint8Array(z.inflateRawSync(data)));
    }
    return Promise.reject(new Error('المتصفح ده مش بيفك ضغط xlsx — صدّر CSV بدلًا منه.'));
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function unesc(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); }).replace(/&amp;/g, '&');
  }
  function colRef(n) { var s = ''; n++; while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; var s = m[1], n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n - 1; }

  /* sheets: [{name, widths:[..], rows:[[cell,..],..]}] — first row is the header. */
  function buildXlsx(sheets) {
    function sheetXml(sh) {
      var out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'];
      if (sh.widths && sh.widths.length) {
        out.push('<cols>');
        sh.widths.forEach(function (w, i) { out.push('<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'); });
        out.push('</cols>');
      }
      out.push('<sheetData>');
      sh.rows.forEach(function (row, ri) {
        out.push('<row r="' + (ri + 1) + '">');
        row.forEach(function (v, ci) {
          if (v === null || v === undefined || v === '') return;
          var ref = colRef(ci) + (ri + 1);
          if (typeof v === 'number' && isFinite(v)) out.push('<c r="' + ref + '"><v>' + v + '</v></c>');
          else out.push('<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>');
        });
        out.push('</row>');
      });
      out.push('</sheetData></worksheet>');
      return out.join('');
    }
    var files = [
      { name: '[Content_Types].xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>') },
      { name: '_rels/.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>') },
      { name: 'xl/workbook.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map(function (s, i) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') +
        '</sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>') },
      { name: 'xl/styles.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border/></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
        '</styleSheet>') }
    ];
    sheets.forEach(function (s, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: enc(sheetXml(s)) }); });
    return buildZip(files);
  }

  function parseSheetRows(xml, shared) {
    var rows = [], pos = 0, guard = 0;
    while (guard++ < 200000) {
      var rs = xml.indexOf('<row', pos); if (rs < 0) break;
      var rtagEnd = xml.indexOf('>', rs); if (rtagEnd < 0) break;
      var rtag = xml.slice(rs, rtagEnd + 1);
      var rself = /\/>$/.test(rtag);
      var rend = rself ? rtagEnd + 1 : xml.indexOf('</row>', rtagEnd);
      if (rend < 0) break;
      var inner = rself ? '' : xml.slice(rtagEnd + 1, rend);
      var rnum = parseInt((/ r="(\d+)"/.exec(rtag) || [])[1], 10);
      var cells = [], cp = 0, g2 = 0;
      while (g2++ < 5000) {
        var cs = inner.indexOf('<c ', cp); if (cs < 0) { cs = inner.indexOf('<c>', cp); }
        if (cs < 0) break;
        var ctagEnd = inner.indexOf('>', cs); if (ctagEnd < 0) break;
        var ctag = inner.slice(cs, ctagEnd + 1);
        var cself = /\/>$/.test(ctag);
        var cend = cself ? ctagEnd + 1 : inner.indexOf('</c>', ctagEnd);
        if (cend < 0) break;
        var body = cself ? '' : inner.slice(ctagEnd + 1, cend);
        var ref = (/ r="([A-Z]+\d+)"/.exec(ctag) || [])[1];
        var t = (/ t="([^"]+)"/.exec(ctag) || [])[1];
        var val = '';
        if (t === 'inlineStr') { var mi = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body); val = mi ? unesc(mi[1]) : ''; }
        else if (t === 's') { var mv = /<v>([\s\S]*?)<\/v>/.exec(body); val = mv ? (shared[+mv[1]] || '') : ''; }
        else { var mv2 = /<v>([\s\S]*?)<\/v>/.exec(body); if (mv2) val = unesc(mv2[1]); }
        var ci = ref ? colIndex(ref) : cells.length;
        if (ci < 0) ci = cells.length;
        cells[ci] = val;
        cp = cend + 4;
      }
      var ri = (isNaN(rnum) ? rows.length : rnum - 1);
      rows[ri] = cells;
      pos = rend + 6;
    }
    for (var i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    return rows;
  }

  /* -> Promise<[{name, rows}]> */
  function readXlsx(bytes) {
    var files, shared = [];
    try { files = readZip(bytes); } catch (e) { return Promise.reject(e); }
    var jobs = [];
    if (files['xl/sharedStrings.xml']) jobs.push(inflateEntry(files['xl/sharedStrings.xml']).then(function (txt) {
      var re = /<si>([\s\S]*?)<\/si>/g, m;
      while ((m = re.exec(txt))) {
        var parts = [], re2 = /<t[^>]*>([\s\S]*?)<\/t>/g, m2;
        while ((m2 = re2.exec(m[1]))) parts.push(unesc(m2[1]));
        shared.push(parts.join(''));
      }
    }));
    return Promise.all(jobs).then(function () {
      var names = [], rels = {};
      var wb = files['xl/workbook.xml'];
      return Promise.all([
        wb ? inflateEntry(wb) : Promise.resolve(''),
        files['xl/_rels/workbook.xml.rels'] ? inflateEntry(files['xl/_rels/workbook.xml.rels']) : Promise.resolve('')
      ]).then(function (r) {
        var wbTxt = r[0], relTxt = r[1], m;
        var reR = /<Relationship\b[^>]*>/g;
        while ((m = reR.exec(relTxt))) {
          var id = (/Id="([^"]+)"/.exec(m[0]) || [])[1], tg = (/Target="([^"]+)"/.exec(m[0]) || [])[1];
          if (id && tg) rels[id] = tg.replace(/^\.?\//, '').replace(/^xl\//, '');
        }
        var reS = /<sheet\b[^>]*\/?>/g, order = [];
        while ((m = reS.exec(wbTxt))) {
          var nm = (/name="([^"]*)"/.exec(m[0]) || [])[1], rid = (/r:id="([^"]+)"/.exec(m[0]) || [])[1];
          order.push({ name: nm ? unesc(nm) : 'Sheet' + (order.length + 1), target: rid && rels[rid] ? 'xl/' + rels[rid] : null });
        }
        if (!order.length) {
          Object.keys(files).forEach(function (k) { if (/^xl\/worksheets\/sheet\d+\.xml$/.test(k)) order.push({ name: k.replace(/.*\//, '').replace('.xml', ''), target: k }); });
          order.sort(function (a, b) { return a.target < b.target ? -1 : 1; });
        }
        return Promise.all(order.map(function (s) {
          var entry = files[s.target] || files['xl/worksheets/sheet1.xml'];
          return entry ? inflateEntry(entry).then(function (txt) { return { name: s.name, rows: parseSheetRows(txt, shared) }; }) : null;
        }));
      }).then(function (list) { return list.filter(Boolean); });
    });
  }

  function inflateEntry(e) {
    if (e.method === 0) return Promise.resolve(dec(e.data));
    return inflate(e.data).then(dec);
  }

  /* ================= csv ================= */
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function buildCsv(rows) { return '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
  function parseCsv(text) {
    text = String(text).replace(/^\ufeff/, '');
    var firstLine = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n'));
    var delim = ',';
    if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) delim = ';';
    else if ((firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length) delim = '\t';
    var rows = [], row = [], cell = '', i = 0, q = false;
    while (i < text.length) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i += 2; continue; } q = false; i++; continue; }
        cell += ch; i++; continue;
      }
      if (ch === '"') { q = true; i++; continue; }
      if (ch === delim) { row.push(cell); cell = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; continue; }
      cell += ch; i++;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  /* ================= columns ================= */
  function norm(s) {
    return String(s == null ? '' : s).trim().toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[()\[\]:؟?*#]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function normName(s) { return norm(s).replace(/\b(hd|sd|uhd)\b/g, ' ').replace(/[^a-z0-9\u0600-\u06FF]+/g, ''); }
  function num(v) { if (v === '' || v == null) return null; var n = parseFloat(String(v).replace(/[^\d.\-]/g, '')); return isNaN(n) ? null : n; }
  function truthy(v) {
    var s = norm(v);
    return ['نعم', 'اه', 'أه', 'ايوه', 'ايوا', 'yes', 'y', 'true', '1', 'x', '✓', 'صح', 'حذف', 'delete'].indexOf(s) >= 0;
  }

  var CH_COLS = [
    { key: 'key', label: 'المفتاح', aliases: ['المفتاح', 'key', 'id', 'الرقم'] },
    { key: 'kind', label: 'النوع', aliases: ['النوع', 'type', 'نوع'] },
    { key: 'name', label: 'الاسم', aliases: ['الاسم', 'اسم القناة', 'name', 'channel', 'القناة'], required: true },
    { key: 'freq', label: 'التردد', aliases: ['التردد', 'frequency', 'freq', 'التردد mhz'] },
    { key: 'pol', label: 'القطبية', aliases: ['القطبية', 'pol', 'polarization', 'الاستقطاب'] },
    { key: 'sr', label: 'SR', aliases: ['sr', 'معدل الترميز', 'symbol rate'] },
    { key: 'sid', label: 'SID', aliases: ['sid'] },
    { key: 'tsid', label: 'TSID', aliases: ['tsid'] },
    { key: 'onid', label: 'ONID', aliases: ['onid'] },
    { key: 'fav', label: 'المفضلة', aliases: ['المفضلة', 'fav', 'favorite', 'المفضل'] },
    { key: 'scr', label: 'مشفرة', aliases: ['مشفرة', 'scrambled', 'مشفر', 'pay'] },
    { key: 'del', label: 'حذف', aliases: ['حذف', 'delete', 'مسح', 'حذف؟'] },
    { key: 'note', label: 'ملاحظة', aliases: ['ملاحظة', 'notes', 'note', 'تعليق'] }
  ];
  var TP_COLS = [
    { key: 'key', label: 'المفتاح', aliases: ['المفتاح', 'key', 'id', 'الرقم'] },
    { key: 'name', label: 'الشبكة', aliases: ['الشبكة', 'network', 'اسم الشبكة', 'name'] },
    { key: 'freq', label: 'التردد', aliases: ['التردد', 'frequency', 'freq'], required: true },
    { key: 'pol', label: 'القطبية', aliases: ['القطبية', 'pol', 'polarization', 'الاستقطاب'], required: true },
    { key: 'sr', label: 'SR', aliases: ['sr', 'معدل الترميز', 'symbol rate'] },
    { key: 'sat', label: 'القمر', aliases: ['القمر', 'satellite', 'sat'] },
    { key: 'pos', label: 'الموقع', aliases: ['الموقع', 'position', 'pos'] },
    { key: 'nch', label: 'عدد القنوات', aliases: ['عدد القنوات', 'channels', 'قنوات'] },
    { key: 'del', label: 'حذف', aliases: ['حذف', 'delete', 'مسح'] },
    { key: 'note', label: 'ملاحظة', aliases: ['ملاحظة', 'notes', 'note'] }
  ];

  function mapHeaders(headerRow, spec) {
    var map = {}, found = [], missing = [];
    var aliasIndex = {};
    spec.forEach(function (c) { c.aliases.forEach(function (a) { aliasIndex[norm(a)] = c.key; }); });
    (headerRow || []).forEach(function (h, i) {
      var k = aliasIndex[norm(h)];
      if (k && map[k] === undefined) { map[k] = i; found.push(k); }
    });
    spec.forEach(function (c) { if (c.required && map[c.key] === undefined) missing.push(c.label); });
    return { map: map, missing: missing, found: found };
  }

  /* ================= keys ================= */
  function chKeyBase(c, tp) {
    return (c.isRadio ? 'R' : 'T') + '-' + c.sid + '-' + c.tsid + '-' + c.onid + '-' + (tp ? tp.freq + tp.pol : '0');
  }
  function keyList(db) {
    var used = {}, out = [];
    db.tv.concat(db.radio).forEach(function (c) {
      var base = chKeyBase(c, db.tps[c.tpIdx]), k = base, n = 1;
      while (used[k]) { n++; k = base + '#' + n; }
      used[k] = 1;
      out.push({ c: c, key: k });
    });
    return out;
  }
  function tpKeyList(db) {
    var used = {}, out = [];
    db.tps.forEach(function (t) {
      var base = 'P-' + t.freq + t.pol, k = base, n = 1;
      while (used[k]) { n++; k = base + '#' + n; }
      used[k] = 1;
      out.push({ t: t, key: k });
    });
    return out;
  }

  /* ================= export rows ================= */
  function channelRows(db) {
    var rows = [CH_COLS.map(function (c) { return c.label; })];
    keyList(db).forEach(function (x) {
      var c = x.c, tp = db.tps[c.tpIdx];
      rows.push([x.key, c.isRadio ? 'راديو' : 'تلفزيون', c.name, tp ? tp.freq : '', tp ? tp.pol : '',
        tp ? tp.sr : '', c.sid, c.tsid, c.onid, c.fav || '', c.scrambled ? 'نعم' : 'لا', '', '']);
    });
    return rows;
  }
  function tpRows(db) {
    var counts = {};
    db.tv.concat(db.radio).forEach(function (c) { counts[c.tpIdx] = (counts[c.tpIdx] || 0) + 1; });
    var rows = [TP_COLS.map(function (c) { return c.label; })];
    tpKeyList(db).forEach(function (x) {
      var t = x.t, sat = db.sats[t.satIdx];
      rows.push([x.key, t.name, t.freq, t.pol, t.sr, sat ? sat.name : '', sat ? (Math.abs(sat.lon) + (sat.west ? 'W' : 'E')) : '',
        counts[db.tps.indexOf(t)] || 0, '', '']);
    });
    return rows;
  }
  var CH_WIDTHS = [22, 10, 34, 9, 8, 8, 8, 8, 8, 9, 8, 7, 20];
  var TP_WIDTHS = [14, 22, 9, 8, 8, 22, 9, 10, 7, 20];

  /* ================= import: channels ================= */
  function planChannelImport(db, rows) {
    var table = rows.slice(), header = table.shift() || [];
    var hm = mapHeaders(header, CH_COLS), plan = {
      type: 'channels', missing: hm.missing, found: hm.found,
      changes: [], adds: [], deletes: [], skipped: [], present: 0, total: 0, header: header
    };
    if (hm.missing.length) return plan;
    var byKey = {}, keys = keyList(db);
    keys.forEach(function (x) { byKey[x.key] = x.c; });
    var byName = {};
    db.tv.concat(db.radio).forEach(function (c) { var n = normName(c.name); if (n) (byName[n] = byName[n] || []).push(c); });
    var tpIndex = {};
    db.tps.forEach(function (t, i) { if (tpIndex[t.freq + t.pol] === undefined) tpIndex[t.freq + t.pol] = i; });
    var seenTarget = {}, seenAdd = {};
    var take = function (r, k) { var i = hm.map[k]; return i === undefined ? '' : (r[i] === undefined ? '' : r[i]); };

    table.forEach(function (r, ri) {
      if (!r || !r.length || r.every(function (v) { return v === '' || v == null; })) return;
      plan.total++;
      var rowNo = ri + 2;
      var key = String(take(r, 'key')).trim();
      var name = String(take(r, 'name')).trim();
      var kindTxt = norm(take(r, 'kind'));
      var isRadio = kindTxt.indexOf('راديو') >= 0 || kindTxt.indexOf('radio') >= 0;
      var target = key && byKey[key] ? byKey[key] : null;
      if (!target && name) {
        var cand = byName[normName(name)];
        if (cand && cand.length === 1) target = cand[0];
      }
      var freq = num(take(r, 'freq')), pol = String(take(r, 'pol')).trim().toUpperCase().charAt(0);
      var sr = num(take(r, 'sr')), fav = num(take(r, 'fav')), scrTxt = take(r, 'scr'), delTxt = take(r, 'del');

      var uid = target ? 't' + db.tv.indexOf(target) + ':' + db.radio.indexOf(target) : '';
      if (truthy(delTxt)) {
        if (target && !seenTarget[uid]) {
          seenTarget[uid] = 1;
          plan.deletes.push({ row: rowNo, c: target, name: target.name, apply: true });
        } else plan.skipped.push({ row: rowNo, name: name, reason: 'مطلوب حذفها بس مش موجودة في الملف' });
        return;
      }
      if (!name) { plan.skipped.push({ row: rowNo, name: '', reason: 'من غير اسم' }); return; }
      if (!DB15.encodeText(new Uint8Array(42), 2, 42, name))
        { plan.skipped.push({ row: rowNo, name: name, reason: 'الاسم طويل أو فيه حروف مش مدعومة' }); return; }

      if (!target) {
        if (!freq || !(pol === 'H' || pol === 'V')) { plan.skipped.push({ row: rowNo, name: name, reason: 'قناة جديدة لازم يكون معاها التردد والقطبية' }); return; }
        var tpi = tpIndex[freq + pol];
        if (tpi === undefined) { plan.skipped.push({ row: rowNo, name: name, reason: 'التردد ' + freq + ' ' + pol + ' مش موجود — ضيفه في شيت الترددات الأول' }); return; }
        var sidV = num(take(r, 'sid')) || 0, addKey = normName(name) + '|' + sidV + '|' + tpi;
        if (seenAdd[addKey]) { plan.skipped.push({ row: rowNo, name: name, reason: 'مكررة جوه نفس الشيت' }); return; }
        seenAdd[addKey] = 1;
        plan.adds.push({ row: rowNo, name: name, isRadio: isRadio, tpIdx: tpi, freq: freq, pol: pol,
          sid: sidV, tsid: num(take(r, 'tsid')) || 0, onid: num(take(r, 'onid')) || 0,
          fav: fav === null ? 0 : fav, scrambled: truthy(scrTxt), apply: true });
        return;
      }
      if (seenTarget[uid]) { plan.skipped.push({ row: rowNo, name: name, reason: 'القناة دي متكررة أكتر من مرة في الشيت' }); return; }
      seenTarget[uid] = 1;
      var changes = [];
      if (name !== String(target.name).replace(/\s+$/, '')) changes.push({ field: 'name', label: 'الاسم', from: target.name, to: name });
      if (fav !== null && fav !== target.fav) changes.push({ field: 'fav', label: 'المفضلة', from: target.fav, to: fav });
      if (scrTxt !== '' && truthy(scrTxt) !== target.scrambled) changes.push({ field: 'scr', label: 'مشفرة', from: target.scrambled ? 'نعم' : 'لا', to: truthy(scrTxt) ? 'نعم' : 'لا' });
      if (freq && pol && (pol === 'H' || pol === 'V')) {
        var cur = db.tps[target.tpIdx];
        if (!cur || cur.freq !== freq || cur.pol !== pol) {
          var ni = tpIndex[freq + pol];
          if (ni === undefined) plan.skipped.push({ row: rowNo, name: name, reason: 'التردد ' + freq + ' ' + pol + ' مش موجود — ضيفه في شيت الترددات الأول' });
          else changes.push({ field: 'tp', label: 'التردد', from: cur ? cur.freq + ' ' + cur.pol : '—', to: freq + ' ' + pol, tpIdx: ni });
        }
      }
      if (changes.length) plan.changes.push({ row: rowNo, c: target, name: name, changes: changes, apply: true });
      else plan.present++;
    });
    return plan;
  }

  function applyChannelImport(db, plan) {
    var done = 0;
    plan.deletes.forEach(function (d) {
      if (d.apply === false) return;
      var arr = d.c.isRadio ? db.radio : db.tv, i = arr.indexOf(d.c);
      if (i >= 0) { arr.splice(i, 1); done++; }
    });
    plan.changes.forEach(function (x) {
      if (x.apply === false) return;
      x.changes.forEach(function (ch) {
        if (ch.field === 'name') x.c.name = ch.to;
        else if (ch.field === 'fav') x.c.fav = ch.to;
        else if (ch.field === 'scr') x.c.scrambled = !!ch.to;
        else if (ch.field === 'tp') x.c.tpIdx = ch.tpIdx;
      });
      done++;
    });
    plan.adds.forEach(function (a) {
      if (a.apply === false) return;
      var tpl = (a.isRadio ? db.radio : db.tv).filter(function (c) { return c.tpIdx === a.tpIdx; })[0] || (a.isRadio ? db.radio : db.tv)[0] || db.tv[0] || db.radio[0];
      if (!tpl) return;
      var c = DB15.newChan(tpl, { name: a.name, tpIdx: a.tpIdx, sid: a.sid, tsid: a.tsid, onid: a.onid, fav: a.fav, scrambled: a.scrambled });
      (a.isRadio ? db.radio : db.tv).push(c);
      done++;
    });
    return done;
  }

  /* ================= import: transponders ================= */
  function planTpImport(db, rows) {
    var table = rows.slice(), header = table.shift() || [];
    var hm = mapHeaders(header, TP_COLS), plan = {
      type: 'tps', missing: hm.missing, found: hm.found, changes: [], adds: [], deletes: [], skipped: [],
      present: 0, total: 0, header: header
    };
    if (hm.missing.length) return plan;
    var byKey = {};
    tpKeyList(db).forEach(function (x) { byKey[x.key] = x.t; });
    var byFq = {};
    db.tps.forEach(function (t) { if (byFq[t.freq + t.pol] === undefined) byFq[t.freq + t.pol] = t; });
    var counts = {};
    db.tv.concat(db.radio).forEach(function (c) { counts[c.tpIdx] = (counts[c.tpIdx] || 0) + 1; });
    var seen = {}, seenAdd = {};
    var take = function (r, k) { var i = hm.map[k]; return i === undefined ? '' : (r[i] === undefined ? '' : r[i]); };
    function satFrom(r) {
      var pos = num(String(take(r, 'pos')));
      var west = /w/i.test(String(take(r, 'pos')));
      if (pos !== null) {
        var best = -1, bd = 9e9;
        db.sats.forEach(function (s, i) { var d = Math.abs(Math.abs(s.lon) - Math.abs(pos)); if (d < bd) { bd = d; best = i; } });
        if (best >= 0 && bd < 0.6) return best;
      }
      var nm = norm(take(r, 'sat'));
      if (nm) { var f = -1; db.sats.forEach(function (s, i) { if (f < 0 && norm(s.name).indexOf(nm) >= 0) f = i; }); if (f >= 0) return f; }
      return null;
    }
    table.forEach(function (r, ri) {
      if (!r || !r.length || r.every(function (v) { return v === '' || v == null; })) return;
      plan.total++;
      var rowNo = ri + 2;
      var key = String(take(r, 'key')).trim();
      var freq = num(take(r, 'freq')), pol = String(take(r, 'pol')).trim().toUpperCase().charAt(0);
      var sr = num(take(r, 'sr')), nm = String(take(r, 'name')).trim();
      var target = key && byKey[key] ? byKey[key] : (freq && pol ? byFq[freq + pol] : null);
      var tid = target ? 't' + db.tps.indexOf(target) : '';
      if (truthy(take(r, 'del'))) {
        if (target && !seen[tid]) {
          seen[tid] = 1;
          plan.deletes.push({ row: rowNo, t: target, freq: target.freq, pol: target.pol, n: counts[db.tps.indexOf(target)] || 0, apply: true });
        } else plan.skipped.push({ row: rowNo, freq: freq, reason: 'مطلوب حذفه بس مش موجود' });
        return;
      }
      if (!target) {
        if (!freq || !(pol === 'H' || pol === 'V')) { plan.skipped.push({ row: rowNo, freq: freq, reason: 'تردد جديد لازم يكون معاه التردد والقطبية' }); return; }
        if (byFq[freq + pol] || seenAdd[freq + pol]) { plan.skipped.push({ row: rowNo, freq: freq, reason: 'مكرر: ' + freq + ' ' + pol + ' موجود أصلًا' }); return; }
        var sat = satFrom(r);
        if (sat === null) { plan.skipped.push({ row: rowNo, freq: freq, reason: 'مش عارف القمر — اكتب القمر أو الموقع' }); return; }
        seenAdd[freq + pol] = 1;
        plan.adds.push({ row: rowNo, name: nm || 'New TP', freq: freq, pol: pol, sr: sr || 27500, satIdx: sat, apply: true });
        return;
      }
      if (seen[tid]) { plan.skipped.push({ row: rowNo, freq: freq, reason: 'التردد ده متكرر أكتر من مرة في الشيت' }); return; }
      seen[tid] = 1;
      var changes = [];
      if (nm && nm !== String(target.name).replace(/\s+$/, '')) changes.push({ field: 'name', label: 'الشبكة', from: target.name, to: nm });
      if (freq && freq !== target.freq) changes.push({ field: 'freq', label: 'التردد', from: target.freq, to: freq });
      if (pol && pol !== target.pol) changes.push({ field: 'pol', label: 'القطبية', from: target.pol, to: pol });
      if (sr && sr !== target.sr) changes.push({ field: 'sr', label: 'SR', from: target.sr, to: sr });
      if (changes.length) plan.changes.push({ row: rowNo, t: target, freq: target.freq, pol: target.pol, changes: changes, apply: true });
      else plan.present++;
    });
    return plan;
  }

  function applyTpImport(db, plan) {
    var done = 0;
    plan.deletes.filter(function (d) { return d.apply !== false; })
      .sort(function (a, b) { return db.tps.indexOf(b.t) - db.tps.indexOf(a.t); }).forEach(function (d) {
      var i = db.tps.indexOf(d.t);
      if (i < 0) return;
      db.tv = db.tv.filter(function (c) { return c.tpIdx !== i; });
      db.radio = db.radio.filter(function (c) { return c.tpIdx !== i; });
      db.tv.concat(db.radio).forEach(function (c) { if (c.tpIdx > i) c.tpIdx = c.tpIdx - 1; });
      db.tps.splice(i, 1); done++;
    });
    plan.changes.forEach(function (x) {
      if (x.apply === false) return;
      x.changes.forEach(function (ch) {
        if (ch.field === 'name') x.t.name = ch.to;
        else if (ch.field === 'freq') x.t.freq = ch.to;
        else if (ch.field === 'pol') x.t.pol = ch.to;
        else if (ch.field === 'sr') x.t.sr = ch.to;
      });
      done++;
    });
    plan.adds.forEach(function (a) {
      if (a.apply === false) return;
      var tpl = db.tps.filter(function (t) { return t.satIdx === a.satIdx; })[0] || db.tps[db.tps.length - 1];
      db.tps.push(DB15.newTp(tpl, a.name, a.freq, a.pol, a.sr, a.satIdx, db.tps.length));
      done++;
    });
    return done;
  }

  /* ================= merge another db.bin ================= */
  /* Three explicit lists for channels and for transponders: present / missing / duplicate.
     Every entry carries .apply so the preview can switch a row off before applying. */
  function planMerge(db, other) {
    var plan = {
      satMap: {}, sats: { present: 0, missing: [] },
      tpMap: {}, tps: { present: [], missing: [], dup: [], updates: [] },
      channels: { present: [], missing: [], dup: [] },
      otherTv: other.tv.length, otherRadio: other.radio.length
    };
    other.sats.forEach(function (s, i) {
      var found = -1, j;
      for (j = 0; j < db.sats.length && found < 0; j++)
        if (normName(db.sats[j].name) === normName(s.name) && Math.abs(db.sats[j].lon - s.lon) < 0.06) found = j;
      if (found < 0) for (j = 0; j < db.sats.length && found < 0; j++)
        if (Math.abs(db.sats[j].lon - s.lon) < 0.06 && (!normName(db.sats[j].name) || !normName(s.name))) found = j;
      if (found < 0) for (j = 0; j < db.sats.length && found < 0; j++)
        if (normName(s.name) && normName(db.sats[j].name) === normName(s.name)) found = j;
      if (found >= 0) { plan.satMap[i] = { dbIdx: found, isNew: false }; plan.sats.present++; }
      else {
        plan.satMap[i] = { dbIdx: -1, isNew: true, newIdx: plan.sats.missing.length };
        plan.sats.missing.push({ idx: i, name: s.name, lon: s.lon, raw: s.raw, apply: true });
      }
    });
    var tpSeen = {};
    other.tps.forEach(function (t, i) {
      var m = plan.satMap[t.satIdx];
      var satIdx = m ? (m.isNew ? -1 - m.newIdx : m.dbIdx) : 0;
      var found = -1;
      if (satIdx >= 0) db.tps.forEach(function (d, j) { if (found < 0 && d.satIdx === satIdx && d.freq === t.freq && d.pol === t.pol) found = j; });
      var satName = satIdx >= 0 && db.sats[satIdx] ? db.sats[satIdx].name : (m && m.isNew ? plan.sats.missing[m.newIdx].name : '');
      var item = { idx: i, name: t.name, freq: t.freq, pol: t.pol, sr: t.sr, satIdx: satIdx, satName: satName, raw: t.raw, apply: true };
      var dupKey = satIdx + '|' + t.freq + t.pol;
      if (found >= 0) {
        plan.tpMap[i] = { dbIdx: found, isNew: false };
        plan.tps.present.push(item);
        if (db.tps[found].sr !== t.sr) plan.tps.updates.push({ idx: found, freq: db.tps[found].freq, pol: db.tps[found].pol, from: db.tps[found].sr, to: t.sr, apply: true });
      } else if (tpSeen[dupKey]) {
        plan.tpMap[i] = { dbIdx: -1, isNew: true, newIdx: plan.tps.missing.length };
        item.apply = false;
        plan.tps.dup.push(item);
        plan.tps.missing.push({ idx: i, name: t.name, freq: t.freq, pol: t.pol, sr: t.sr, satIdx: satIdx, satName: satName, raw: t.raw, apply: false });
      } else {
        tpSeen[dupKey] = 1;
        plan.tpMap[i] = { dbIdx: -1, isNew: true, newIdx: plan.tps.missing.length };
        plan.tps.missing.push(item);
      }
    });
    var have = {}, inPlan = {};
    db.tv.concat(db.radio).forEach(function (c) {
      var tp = db.tps[c.tpIdx];
      have[normName(c.name) + '|' + c.sid + '|' + c.tsid + '|' + c.onid + '|' + (tp ? tp.freq + tp.pol : '')] = 1;
    });
    function add(list, isRadio) {
      list.forEach(function (c) {
        var m = plan.tpMap[c.tpIdx];
        if (!m) return;
        var tp = other.tps[c.tpIdx];
        var item = { c: c, isRadio: isRadio, name: c.name, sid: c.sid, tsid: c.tsid, onid: c.onid,
          freq: tp ? tp.freq : 0, pol: tp ? tp.pol : '', apply: true };
        var k = normName(c.name) + '|' + c.sid + '|' + c.tsid + '|' + c.onid + '|' + (tp ? tp.freq + tp.pol : '');
        if (have[k]) { item.apply = false; plan.channels.present.push(item); return; }
        if (inPlan[k]) { item.apply = false; plan.channels.dup.push(item); return; }
        inPlan[k] = 1;
        plan.channels.missing.push(item);
      });
    }
    add(other.tv, false); add(other.radio, true);
    return plan;
  }

  function applyMerge(db, plan) {
    var add = 0;
    plan.sats.missing.forEach(function (s) { s.finalIdx = s.apply !== false ? db.sats.length + add++ : -1; });
    plan.sats.missing.forEach(function (s) { if (s.finalIdx >= 0) db.sats.push(DB15.makeSatFrom(s.raw.slice())); });
    function satFinal(oi) { var m = plan.satMap[oi]; if (!m) return -1; return m.isNew ? plan.sats.missing[m.newIdx].finalIdx : m.dbIdx; }

    plan.tps.updates.forEach(function (u) { if (u.apply !== false && db.tps[u.idx]) db.tps[u.idx].sr = u.to; });
    var tadd = 0;
    plan.tps.missing.forEach(function (t) {
      var sat = satFinal(t.idx);
      t._satFinal = sat;
      t.finalIdx = (t.apply !== false && sat >= 0) ? db.tps.length + tadd++ : -1;
    });
    plan.tps.missing.forEach(function (t) {
      if (t.finalIdx < 0) return;
      var rec = DB15.makeTpFrom(t.raw.slice());
      rec.satIdx = t._satFinal;
      rec.id = db.tps.length;
      db.tps.push(rec);
    });
    function tpFinal(oi) { var m = plan.tpMap[oi]; if (!m) return -1; return m.isNew ? plan.tps.missing[m.newIdx].finalIdx : m.dbIdx; }

    plan.channels.missing.forEach(function (a) {
      if (a.apply === false) return;
      var tpIdx = tpFinal(a.c.tpIdx);
      if (tpIdx < 0) return;
      var c = DB15.makeChanFrom(a.c.raw.slice(), a.isRadio);
      c.tpIdx = tpIdx;
      (a.isRadio ? db.radio : db.tv).push(c);
    });
    return countMerge(plan);
  }

  function countMerge(plan) {
    var n = 0;
    plan.sats.missing.forEach(function (s) { if (s.finalIdx === undefined ? s.apply !== false : s.finalIdx >= 0) n++; });
    plan.tps.missing.forEach(function (t) { if (t.finalIdx === undefined ? t.apply !== false : t.finalIdx >= 0) n++; });
    plan.channels.missing.forEach(function (c) { if (c.apply !== false) n++; });
    return n;
  }

  return {
    buildXlsx: buildXlsx, readXlsx: readXlsx, buildCsv: buildCsv, parseCsv: parseCsv, buildZip: buildZip, readZip: readZip,
    channelRows: channelRows, tpRows: tpRows, CH_COLS: CH_COLS, TP_COLS: TP_COLS,
    CH_WIDTHS: CH_WIDTHS, TP_WIDTHS: TP_WIDTHS,
    mapHeaders: mapHeaders, norm: norm, normName: normName, truthy: truthy,
    planChannelImport: planChannelImport, applyChannelImport: applyChannelImport,
    planTpImport: planTpImport, applyTpImport: applyTpImport,
    planMerge: planMerge, applyMerge: applyMerge, chKeyBase: chKeyBase
  };
});
