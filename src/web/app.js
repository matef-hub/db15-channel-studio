/* UI for the db15 editor. Runs fully offline: no network, no external files. */
(function () {
  'use strict';
  var db = null, original = null, outName = 'db-new.bin';
  var undoStack = [], redoStack = [], filter = '';
  var meta = { name: '', modified: null };
  var lastCmp = null, cmpAt = null;
  var sel = [], anchor = null, pinned = [];
  var queue = { merge: [], imp: [] };
  var dragFrom = null;

  function el(id) { return document.getElementById(id); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function bytesFmt(n) { return n < 1024 ? n + ' بايت' : (n / 1024).toFixed(1) + ' ك.ب'; }
  function dstr(ms) {
    if (!ms) return '—';
    var d = new Date(ms), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function dnum(ms) { var d = new Date(ms); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function toast(msg) {
    var t = el('toast'); t.textContent = msg; t.classList.add('on');
    if (window.I18N) I18N.apply(t);
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }

  /* ---------- snapshots ---------- */
  function snap() {
    return { headerWord: db.headerWord, channelSize: db.channelSize,
      sats: db.sats.map(function (s) { return s.raw.slice(); }),
      tps: db.tps.map(function (t) { return t.raw.slice(); }),
      tv: db.tv.map(function (c) { return c.raw.slice(); }),
      radio: db.radio.map(function (c) { return c.raw.slice(); }) };
  }
  function bytesOfState(s) {
    function w32(b, o, v) { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255; b[o + 3] = (v >> 24) & 255; }
    var size = s.channelSize;
    var n = 24 + s.sats.length * 36 + s.tps.length * 36 + (s.tv.length + s.radio.length) * size;
    var out = new Uint8Array(n), at = 24, i;
    out[0] = 0x64; out[1] = 0x62; out[2] = 0x31; out[3] = 0x35;
    w32(out, 4, s.headerWord); w32(out, 8, s.tps.length); w32(out, 12, s.tv.length);
    w32(out, 16, s.radio.length); w32(out, 20, s.sats.length);
    for (i = 0; i < s.sats.length; i++) { out.set(s.sats[i], at); at += 36; }
    for (i = 0; i < s.tps.length; i++) { out.set(s.tps[i], at); at += 36; }
    for (i = 0; i < s.tv.length; i++) { out.set(s.tv[i], at); at += size; }
    for (i = 0; i < s.radio.length; i++) { out.set(s.radio[i], at); at += size; }
    return out;
  }
  function pushUndo() { undoStack.push(snap()); if (undoStack.length > 40) undoStack.shift(); redoStack.length = 0; }
  function applySnap(s) { db = DB15.parse(bytesOfState(s)); sel = []; renderAll(); }
  function diffCount(a, b) { var n = Math.max(a.length, b.length), d = 0; for (var i = 0; i < n; i++) if (a[i] !== b[i]) d++; return d; }

  /* ---------- categories + order profiles ---------- */
  var ORDER = ORD.CATS;
  function categoryOf(c) { return ORD.categoryOf(c); }
  function normName(s) { return DATA.normName(s); }
  /* HD and SD of the same channel are two legitimate copies, so quality is part of the identity */
  function qualityOf(name) { return window.ORD ? ORD.qualityOf(name) : 0; }
  function dupKeyOf(name) { return normName(name) + '|q' + qualityOf(name); }

  var PROF_KEY = 'scs.profiles.v1';
  function readProfiles() {
    try {
      var raw = localStorage.getItem(PROF_KEY);
      if (!raw) return { active: -1, list: [] };
      var o = JSON.parse(raw);
      if (!o || !o.list || !o.list.length) return { active: -1, list: [] };
      o.list = o.list.map(function (p) { return ORD.normalizeProfile(p); });
      if (typeof o.active !== 'number' || o.active < 0 || o.active >= o.list.length) o.active = 0;
      return o;
    } catch (e) { return { active: -1, list: [] }; }
  }
  function writeProfiles(p) {
    try { localStorage.setItem(PROF_KEY, JSON.stringify(p)); return true; }
    catch (e) { toast('مش قادر أحفظ القالب: مساحة المتصفح اتملت'); return false; }
  }
  function activeProfile() { var p = readProfiles(); return p.active >= 0 ? p.list[p.active] : null; }
  function proposeOrder(d, profile) { return ORD.propose(d, profile, pinned); }
  function movedCount(cur, next) { var n = 0; cur.forEach(function (c, i) { if (next.indexOf(c) !== i) n++; }); return n; }

  /* ---------- operations ---------- */
  function allChannels() { return db.tv.concat(db.radio); }
  function removeChannels(test, label) {
    pushUndo();
    var before = db.tv.length + db.radio.length;
    db.tv = db.tv.filter(function (c) { return !test(c); });
    db.radio = db.radio.filter(function (c) { return !test(c); });
    sel = [];
    renderAll(); toast('اتشال ' + (before - db.tv.length - db.radio.length) + ' قناة (' + label + ')');
  }
  function payTps() {
    var pay = {};
    db.tps.forEach(function (t, i) {
      if ((t.freq === 11054 && t.pol === 'H') || (t.freq === 12245 && t.pol === 'V') || (t.freq === 12111 && t.pol === 'H')) pay[i] = 1;
    });
    return pay;
  }
  function opRemoveScrambled() { var pay = payTps(); removeChannels(function (c) { return c.scrambled || pay[c.tpIdx]; }, 'مشفرة'); }
  function opRemoveTest() { removeChannels(function (c) { var n = c.name.trim().toLowerCase(); return n === 'test' || n === ''; }, 'Test'); }
  function opRemoveDup() {
    pushUndo(); var seen = {};
    function keep(c) { var k = dupKeyOf(c.name); if (!normName(c.name) || normName(c.name) === 'test') return true; if (seen[k]) return false; seen[k] = 1; return true; }
    var b = db.tv.length + db.radio.length;
    db.tv = db.tv.filter(keep); db.radio = db.radio.filter(keep);
    sel = []; renderAll(); toast('اتشال ' + (b - db.tv.length - db.radio.length) + ' قناة مكررة');
  }
  function opSort() {
    var profile = activeProfile();
    if (!profile) { toast('مفيش قالب ترتيب — اعمل واحد من تبويب استيراد وتصدير'); return; }
    previewOrder(profile, true);
  }
  function moveChannel(c, dir) {
    var arr = c.isRadio ? db.radio : db.tv, i = arr.indexOf(c), j = i + dir;
    if (j < 0 || j >= arr.length) return;
    pushUndo(); arr.splice(i, 1); arr.splice(j, 0, c); renderAll();
  }
  function deleteChannel(c) {
    pushUndo(); var arr = c.isRadio ? db.radio : db.tv; arr.splice(arr.indexOf(c), 1);
    sel = sel.filter(function (x) { return x !== c; }); renderAll();
  }
  function deleteTp(i) {
    pushUndo(); db.tps.splice(i, 1);
    db.tv = db.tv.filter(function (c) { return c.tpIdx !== i; });
    db.radio = db.radio.filter(function (c) { return c.tpIdx !== i; });
    allChannels().forEach(function (c) { if (c.tpIdx > i) c.tpIdx = c.tpIdx - 1; });
    renderAll(); toast('اتشال التردد وكل قنواته');
  }
  function addTp(name, freq, pol, sr, satIdx) {
    pushUndo();
    var tpl = db.tps.filter(function (t) { return t.satIdx === satIdx; })[0] || db.tps[db.tps.length - 1];
    db.tps.push(DB15.newTp(tpl, name, freq, pol, sr, satIdx, db.tps.length));
    renderAll(); toast('اتضاف التردد ' + freq + ' ' + pol);
  }
  function moveBlock(list, idxs, target) {
    var moving = idxs.map(function (i) { return list[i]; });
    var rest = list.filter(function (_, i) { return idxs.indexOf(i) < 0; });
    var before = 0;
    idxs.forEach(function (i) { if (i < target) before++; });
    var at = Math.max(0, Math.min(rest.length, target - before));
    rest.splice.apply(rest, [at, 0].concat(moving));
    return rest;
  }
  function moveSelection(dir) {
    if (!sel.length) return;
    pushUndo();
    [db.tv, db.radio].forEach(function (arr) {
      var idxs = [];
      sel.forEach(function (c) { var i = arr.indexOf(c); if (i >= 0) idxs.push(i); });
      if (!idxs.length) return;
      idxs.sort(function (a, b) { return a - b; });
      var target = dir < 0 ? Math.max(0, idxs[0] - 1) : Math.min(arr.length, idxs[idxs.length - 1] + 2);
      var out = moveBlock(arr, idxs, target);
      arr.length = 0;
      out.forEach(function (c) { arr.push(c); });
    });
    renderAll();
  }
  function togglePin(c) {
    var i = pinned.indexOf(c);
    if (i >= 0) pinned.splice(i, 1); else pinned.push(c);
    renderChannels(); toast(i >= 0 ? 'القناة اتفك تثبيتها' : 'القناة اتثبتت في مكانها');
  }
  function deleteSelection() {
    if (!sel.length) return;
    pushUndo();
    var set = sel.slice();
    db.tv = db.tv.filter(function (c) { return set.indexOf(c) < 0; });
    db.radio = db.radio.filter(function (c) { return set.indexOf(c) < 0; });
    var n = set.length; sel = []; renderAll(); toast('اتشال ' + n + ' قناة');
  }
  function selectRange(list, a, b) {
    var i = list.indexOf(a), j = list.indexOf(b);
    if (i < 0 || j < 0) return;
    if (i > j) { var t = i; i = j; j = t; }
    sel = list.slice(i, j + 1);
  }

  function ICO(n){return '<svg class="ico" aria-hidden="true"><use href="#i-'+n+'"/></svg>';}

  /* ---------- user DB: transponders learned from the loaded file ---------- */
  var USERDB_KEY = 'db15.userdb.v1';
  function loadUserDb() {
    try { var s = localStorage.getItem(USERDB_KEY); if (s) return JSON.parse(s) || { positions: {} }; } catch (e) {}
    return { positions: {} };
  }
  function saveUserDb(u) { try { localStorage.setItem(USERDB_KEY, JSON.stringify(u)); } catch (e) {} }
  function userDbRows() {
    var u = loadUserDb(), out = [];
    Object.keys(u.positions || {}).forEach(function (k) {
      (u.positions[k] || []).forEach(function (t) { out.push({ key: k, tp: t }); });
    });
    return out;
  }
  function learnTp(posKey, tp, nCh) {
    if (!posKey) return null;
    var u = loadUserDb();
    u.positions = u.positions || {};
    var list = u.positions[posKey] = u.positions[posKey] || [];
    var hit = null;
    list.forEach(function (t) { if (t.freq === tp.freq && t.pol === tp.pol) hit = t; });
    if (!hit) { hit = { freq: tp.freq, pol: tp.pol, sr: tp.sr, n: nCh, src: 'file', added: dstr(Date.now()) }; list.push(hit); }
    else { hit.sr = tp.sr; hit.n = nCh; hit.src = 'file'; }
    saveUserDb(u);
    return hit;
  }

  /* ---------- compare ---------- */
  function computeCompare() {
    var DB = window.FREQDB || { positions: [], generated: '' };
    var counts = {}; allChannels().forEach(function (c) { counts[c.tpIdx] = (counts[c.tpIdx] || 0) + 1; });
    var all = db.tps.map(function (t, i) { return { i: i, t: t, n: counts[i] || 0 }; });

    /* a user TP belongs to the position of its own satellite, not to every position within 1.2° */
    function posOf(u) {
      var s = db.sats[u.t.satIdx]; if (!s) return null;
      var best = null, bd = 9e9;
      DB.positions.forEach(function (p) { var d = Math.abs(s.lon - p.lon); if (d < bd) { bd = d; best = p; } });
      return bd <= 0.35 ? best : null;
    }
    function isFeed(sr) { return !!sr && sr < 10000; }
    function srClose(a, b) { if (!a || !b) return true; return Math.abs(a - b) <= Math.max(400, Math.round(b * 0.03)); }
    function pairOk(u, d) {
      if (u.t.pol !== d.pol) return false;
      if (Math.abs(u.t.freq - d.freq) > 3) return false;
      /* a 27500 TP never stands in for a 2270 feed TP: that is what produced absurd SR fixes */
      if (isFeed(u.t.sr) !== isFeed(d.sr)) return false;
      return true;
    }

    var learned = userDbRows();
    var miss = [], chg = [], review = [], dead = [], minor = 0, active = 0, usedU = {}, usedD = {}, withChAll = {};

    DB.positions.forEach(function (pos) {
      var here = all.filter(function (u) { return posOf(u) === pos; });
      var withCh = here.filter(function (u) { return u.n > 0; });
      if (!withCh.length) return;
      active++;
      withCh.forEach(function (u) { withChAll[u.i] = u; });

      var extra = learned.filter(function (r) { return r.key === pos.key; }).map(function (r) {
        return { freq: r.tp.freq, pol: r.tp.pol, sr: r.tp.sr, fec: '', system: '', provider: 'من ملفك', n: r.tp.n || 0, src: 'file' };
      });
      var rows = pos.tps.concat(extra);

      /* one-to-one: score every allowed pair, cheapest first, each TP used once */
      var pairs = [];
      rows.forEach(function (d, di) {
        here.forEach(function (u) {
          if (!pairOk(u, d)) return;
          var score = Math.abs(u.t.freq - d.freq) * 100 + (srClose(u.t.sr, d.sr) ? 0 : 40) + (u.n > 0 ? 0 : 6);
          pairs.push({ d: d, di: di, u: u, dfq: d.freq - u.t.freq, dsr: (d.sr || 0) - (u.t.sr || 0), score: score });
        });
      });
      pairs.sort(function (a, b) { return a.score - b.score; });
      pairs.forEach(function (p) {
        if (usedU[p.u.i] || usedD[pos.key + ':' + p.di]) return;
        usedU[p.u.i] = 1; usedD[pos.key + ':' + p.di] = 1;
        p.pos = pos;
        if (Math.abs(p.dsr) > 100) {
          /* the DB row lists no services while his TP carries some: ask for a look, never auto-fix */
          if (p.u.n > 0 && !p.d.n) review.push(p); else chg.push(p);
        } else if (Math.abs(p.dfq) >= 1) minor++;
      });
      rows.forEach(function (d, di) {
        if (usedD[pos.key + ':' + di]) return;
        if (!d.n) return;
        if (isFeed(d.sr)) return;
        miss.push({ pos: pos, d: d });
      });
    });

    /* second pass: a TP his file pins to the wrong satellite still belongs somewhere.
       Only a tight match counts here (±2 MHz, SR close) and it is flagged as cross-position. */
    Object.keys(withChAll).forEach(function (k) {
      var u = withChAll[k];
      if (usedU[u.i]) return;
      var own = posOf(u), best = null, bd = 9e9;
      DB.positions.forEach(function (pos) {
        if (pos === own) return;
        pos.tps.forEach(function (d) {
          if (d.pol !== u.t.pol) return;
          var df = Math.abs(u.t.freq - d.freq);
          if (df > 2) return;
          if (isFeed(u.t.sr) !== isFeed(d.sr)) return;
          if (!srClose(u.t.sr, d.sr)) return;
          if (df < bd) { bd = df; best = { d: d, pos: pos, u: u, dfq: d.freq - u.t.freq, dsr: (d.sr || 0) - (u.t.sr || 0), cross: pos.key }; }
        });
      });
      if (best) {
        usedU[u.i] = 1;
        if (Math.abs(best.dsr) > 100) chg.push(best); else minor++;
      } else {
        dead.push({ pos: own, u: u });
      }
    });

    return { miss: miss, chg: chg, review: review, dead: dead, minor: minor, active: active, generated: DB.generated || '', at: Date.now() };
  }
  function dupGroups() {
    var g = {};
    allChannels().forEach(function (c) { var k = dupKeyOf(c.name); if (!normName(c.name)) return; (g[k] = g[k] || []).push(c); });
    var out = [];
    Object.keys(g).forEach(function (k) { if (g[k].length > 1) out.push(g[k]); });
    out.sort(function (a, b) { return b.length - a.length; });
    return out;
  }

  /* ---------- rendering ---------- */
  /* name field: 42 bytes, minus the 0x02 table byte and the terminator */
  function hasArabic(t) { return /[\u0600-\u06FF]/.test(t); }
  function nameLimit(t) { return hasArabic(t) ? 40 : 41; }
  function nameBytes(t) { return String(t).length; }
  function cutName(t, lim) {
    var out = String(t);
    while (out.length > lim) out = out.slice(0, -1);
    return out.replace(/\s+$/, '');
  }
  function nbData(inp, nb) {
    if (!nb) return;
    var v = inp.value, lim = nameLimit(v), n = nameBytes(v);
    nb.textContent = n + '/' + lim;
    nb.classList.toggle('over', n > lim);
    nb.classList.toggle('near', n > lim - 6 && n <= lim);
  }

  function paintSelection() {
    Array.prototype.forEach.call(document.querySelectorAll('#chbody tr'), function (tr) {
      var name = tr.getAttribute('data-name');
      tr.classList.toggle('sel', !!name && sel.some(function (c) { return c.name === name && tr.getAttribute('data-kind') === (c.isRadio ? 'r' : 't'); }));
    });
    renderSelBar();
  }
  function renderSelBar() {
    var bar = el('selBar');
    if (!bar) return;
    if (!sel.length) { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    el('selN').textContent = sel.length + ' محددة';
  }
  function renderChannels() {
    var list = allChannels().filter(function (c) { return !filter || c.name.toLowerCase().indexOf(filter) >= 0; });
    var frag = document.createDocumentFragment();
    list.forEach(function (c) {
      var arr = c.isRadio ? db.radio : db.tv;
      var pos = arr.indexOf(c) + 1;
      var t = db.tps[c.tpIdx], tr = document.createElement('tr');
      tr.draggable = true;
      tr.setAttribute('data-name', c.name);
      tr.setAttribute('data-kind', c.isRadio ? 'r' : 't');
      if (sel.indexOf(c) >= 0) tr.classList.add('sel');
      if (pinned.indexOf(c) >= 0) tr.classList.add('pin');
      tr.innerHTML = '<td class="num pos">' + pos + '</td>' +
        '<td class="namecell"><input class="nm" value="' + esc(c.name) + '"><span class="nb"></span></td>' +
        '<td>' + (c.isRadio ? '<span class="tag vio">راديو</span>' : '<span class="tag">تلفزيون</span>') + '</td>' +
        '<td class="mono">' + (t ? t.freq + ' ' + t.pol : '—') + '</td>' +
        '<td>' + (c.scrambled ? '<span class="tag red">مشفرة</span>' : '<span class="tag grn">مفتوحة</span>') + '</td>' +
        '<td class="num">' + (c.fav || '') + '</td>' +
        '<td class="act"><button data-a="up" title="حرّك لفوق">' + ICO('up') + '</button>' +
        '<button data-a="down" title="حرّك لتحت">' + ICO('down') + '</button>' +
        '<button data-a="pin" title="ثبّت القناة في مكانها">' + (pinned.indexOf(c) >= 0 ? ICO('star') : ICO('star')) + '</button>' +
        '<button data-a="del" class="danger" title="احذف القناة">' + ICO('trash') + '</button></td>';
      var inp = tr.querySelector('.nm'), nb = tr.querySelector('.nb');
      nbData(inp, nb);
      inp.addEventListener('input', function () { nbData(inp, nb); });
      inp.addEventListener('change', function () {
        pushUndo();
        var want = inp.value, lim = nameLimit(want);
        if (nameBytes(want) > lim) { want = cutName(want, lim); toast('الاسم اتقص عند ' + lim + ' حرف (حد الخانة)'); }
        c.name = want;
        inp.value = c.name; inp.setAttribute('value', c.name); nbData(inp, nb);
        renderStats(); scheduleSave();
      });
      tr.querySelector('[data-a=up]').onclick = function (e) { e.stopPropagation(); moveChannel(c, -1); };
      tr.querySelector('[data-a=down]').onclick = function (e) { e.stopPropagation(); moveChannel(c, 1); };
      tr.querySelector('[data-a=pin]').onclick = function (e) { e.stopPropagation(); togglePin(c); };
      tr.querySelector('[data-a=del]').onclick = function (e) { e.stopPropagation(); deleteChannel(c); };
      tr.addEventListener('click', function (e) {
        if (/INPUT|BUTTON/.test(e.target.tagName)) return;
        if (e.shiftKey && anchor) selectRange(list, anchor, c);
        else if (e.ctrlKey || e.metaKey) {
          var i = sel.indexOf(c);
          if (i >= 0) sel.splice(i, 1); else sel.push(c);
          anchor = c;
        } else { sel = [c]; anchor = c; }
        paintSelection();
      });
      tr.addEventListener('dragstart', function (e) {
        if (sel.indexOf(c) < 0) { sel = [c]; anchor = c; paintSelection(); }
        dragFrom = { c: c };
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', c.name); } catch (x) { }
      });
      tr.addEventListener('dragover', function (e) {
        if (!dragFrom || dragFrom.c.isRadio !== c.isRadio) return;
        e.preventDefault();
        var r = tr.getBoundingClientRect();
        var after = (e.clientY - r.top) > r.height / 2;
        tr.classList.toggle('drop-after', after);
        tr.classList.toggle('drop-before', !after);
      });
      tr.addEventListener('dragleave', function () { tr.classList.remove('drop-after', 'drop-before'); });
      tr.addEventListener('drop', function (e) {
        e.preventDefault();
        var after = tr.classList.contains('drop-after');
        tr.classList.remove('drop-after', 'drop-before');
        if (!dragFrom || dragFrom.c.isRadio !== c.isRadio) return;
        var idxs = sel.map(function (x) { return arr.indexOf(x); }).filter(function (i) { return i >= 0; }).sort(function (a, b) { return a - b; });
        if (!idxs.length) return;
        var target = arr.indexOf(c) + (after ? 1 : 0);
        pushUndo();
        var out = moveBlock(arr, idxs, target);
        arr.length = 0;
        out.forEach(function (x) { arr.push(x); });
        renderAll();
      });
      frag.appendChild(tr);
    });
    var host = el('chbody'); host.innerHTML = ''; host.appendChild(frag);
    el('chcount').textContent = fmt(list.length) + ' / ' + fmt(db.tv.length + db.radio.length);
    renderSelBar();
  }
  function renderTps() {
    var counts = {}; allChannels().forEach(function (c) { counts[c.tpIdx] = (counts[c.tpIdx] || 0) + 1; });
    var frag = document.createDocumentFragment();
    db.tps.forEach(function (t, i) {
      if (!counts[i]) return;
      var sat = db.sats[t.satIdx], tr = document.createElement('tr');
      tr.innerHTML = '<td class="num">' + i + '</td><td>' + esc(t.name) + '</td>' +
        '<td><input class="fq mono" value="' + t.freq + '"></td><td class="mono">' + t.pol + '</td>' +
        '<td><input class="sr mono" value="' + t.sr + '"></td>' +
        '<td>' + (sat ? esc(sat.name) : t.satIdx) + '</td><td class="num">' + counts[i] + '</td>' +
        '<td class="act"><button data-a="del" class="danger" title="احذف التردد">'+ICO('trash')+'</button></td>';
      tr.querySelector('.fq').addEventListener('change', function (e) {
        var v = parseInt(e.target.value, 10); if (!v) { e.target.value = t.freq; return; } pushUndo(); t.freq = v; renderAll();
      });
      tr.querySelector('.sr').addEventListener('change', function (e) {
        var v = parseInt(e.target.value, 10); if (!v) { e.target.value = t.sr; return; } pushUndo(); t.sr = v; renderAll();
      });
      tr.querySelector('[data-a=del]').onclick = function () { if (confirm('حذف التردد ' + t.freq + ' ' + t.pol + ' وكل قنواته؟')) deleteTp(i); };
      frag.appendChild(tr);
    });
    var host = el('tpbody'); host.innerHTML = ''; host.appendChild(frag);
    el('tpcount').textContent = '— ' + fmt(Object.keys(counts).length) + ' / ' + fmt(db.tps.length);
  }
  function renderSats() {
    var tpc = {}, chc = {};
    db.tps.forEach(function (t) { tpc[t.satIdx] = (tpc[t.satIdx] || 0) + 1; });
    allChannels().forEach(function (c) { var s = db.tps[c.tpIdx]; if (s) chc[s.satIdx] = (chc[s.satIdx] || 0) + 1; });
    el('satbody').innerHTML = db.sats.map(function (s, i) {
      return '<tr><td class="num">' + i + '</td><td>' + esc(s.name) + '</td><td class="mono">' + Math.abs(s.lon).toFixed(1) + '°' + (s.west ? 'W' : 'E') + '</td>' +
        '<td class="mono">' + s.lnbLow + ' / ' + s.lnbHigh + '</td><td class="num">' + (tpc[i] || 0) + '</td><td class="num">' + (chc[i] || 0) + '</td></tr>';
    }).join('');
  }
  function renderCompare(force) {
    var r = force || !lastCmp ? computeCompare() : lastCmp;
    lastCmp = r; cmpAt = r.at;
    var groups = dupGroups(), dupExtra = 0;
    groups.forEach(function (g) { dupExtra += g.length - 1; });
    el('dbdate').textContent = r.generated ? '— قاعدة الترددات: محدثة ' + r.generated : '';
    el('footdb').textContent = r.generated ? 'قاعدة الترددات محدثة: ' + r.generated : '';
    el('cmpWhen').textContent = 'آخر مقارنة: ' + dstr(r.at) + ' · ' + r.active + ' موقع';
    el('cMiss').textContent = r.miss.length;
    el('cChg').textContent = r.chg.length;
    el('cDead').textContent = r.dead.length;
    el('cDup').textContent = dupExtra;
    el('missBody').innerHTML = r.miss.length ? r.miss.map(function (x, k) {
      return '<tr><td class="mono">' + x.d.freq + ' ' + x.d.pol + '</td><td>' + (x.d.system || '—') + '</td><td class="mono">' + (x.d.sr || '') + ' ' + (x.d.fec || '') + '</td><td class="wrap">' + esc(x.d.provider || '') + '</td><td class="num">' + x.d.n + '</td><td class="count">' + esc(posSrc(x.pos.key)) + '</td><td><button class="primary" data-add="' + k + '">أضف</button></td></tr>';
    }).join('') : '<tr><td colspan="7" class="empty">مفيش ترددات ناقصة</td></tr>';
    var chgRows = r.chg.map(function (x, k) {
      return '<tr><td class="mono">' + x.u.t.freq + ' ' + x.u.t.pol + '</td><td class="mono">' + x.d.freq + ' ' + x.d.pol + (x.cross ? ' <span class="count">(' + x.cross + ')</span>' : '') + '</td><td class="mono">' + (x.dfq > 0 ? '+' : '') + x.dfq + '</td><td class="mono">' + x.u.t.sr + ' → ' + x.d.sr + '</td><td><button data-fix="' + k + '">صحّح</button></td></tr>';
    }).concat((r.review || []).map(function (x) {
      return '<tr><td class="mono">' + x.u.t.freq + ' ' + x.u.t.pol + '</td><td class="mono">' + x.d.freq + ' ' + x.d.pol + '</td><td class="mono">' + (x.dfq > 0 ? '+' : '') + x.dfq + '</td><td class="mono">' + x.u.t.sr + ' → ' + x.d.sr + '</td><td class="count">راجع يدوي — عندك ' + x.u.n + ' قناة على التردد ده والقاعدة مفيهاش خدمات عليه، فمش أكيد إنه نفس التردد</td></tr>';
    }));
    el('chgBody').innerHTML = chgRows.length ? chgRows.join('') : '<tr><td colspan="5" class="empty">مفيش فروق</td></tr>';
    if (el('cRev')) el('cRev').textContent = (r.review || []).length;
    el('deadBody').innerHTML = r.dead.length ? r.dead.map(function (x, k) {
      var n = db.tv.concat(db.radio).filter(function (c) { return c.tpIdx === x.u.i; }).length;
      return '<tr><td class="mono">' + x.u.t.freq + ' ' + x.u.t.pol + '</td><td>' + (x.pos ? x.pos.key : '—') + '</td><td class="num">' + n + '</td>' +
        '<td>' + (n > 0 ? '<button data-learn="' + k + '">أضف للقاعدة (من ملفك)</button> <span class="count">سيبها — القاعدة هي الناقصة</span>' : '<button class="danger" data-del="' + k + '">احذف التردد</button>') + '</td></tr>';
    }).join('') : '<tr><td colspan="4" class="empty">كل تردداتك معروفة في القاعدة</td></tr>';
    el('dupBody').innerHTML = groups.length ? groups.slice(0, 200).map(function (g, k) {
      var tps = g.map(function (c) { var t = db.tps[c.tpIdx]; return t ? t.freq + ' ' + t.pol : '—'; }).join(' · ');
      return '<tr><td class="wrap">' + esc(g[0].name) + '</td><td class="num">' + g.length + '</td><td class="mono wrap">' + esc(tps) + '</td><td><button class="danger" data-dedup="' + k + '">احذف الزيادة</button></td></tr>';
    }).join('') : '<tr><td colspan="4" class="empty">مفيش قنوات مكررة</td></tr>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-add]'), function (b) {
      b.onclick = function () {
        var x = r.miss[+b.dataset.add], idx = 0, best = 9e9;
        db.sats.forEach(function (s, k) { var d = Math.abs(s.lon - x.pos.lon); if (d < best) { best = d; idx = k; } });
        addTp(x.d.provider || 'New TP', x.d.freq, x.d.pol, x.d.sr || 27500, idx);
        renderCompare(true);
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-fix]'), function (b) {
      b.onclick = function () { var x = r.chg[+b.dataset.fix]; pushUndo(); x.u.t.freq = x.d.freq; x.u.t.sr = x.d.sr || x.u.t.sr; renderAll(); };
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-learn]'), function (b) {
      b.onclick = function () {
        var x = r.dead[+b.dataset.learn];
        var n = db.tv.concat(db.radio).filter(function (c) { return c.tpIdx === x.u.i; }).length;
        learnTp(x.pos ? x.pos.key : null, x.u.t, n);
        renderCompare(true);
        toast('اتضاف للقاعدة المحلية: ' + x.u.t.freq + ' ' + x.u.t.pol + ' · مصدره ملفك');
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-del]'), function (b) {
      b.onclick = function () { var x = r.dead[+b.dataset.del]; if (confirm('حذف التردد ' + x.u.t.freq + ' ' + x.u.t.pol + ' وكل قنواته؟')) { deleteTp(x.u.i); renderCompare(true); } };
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-dedup]'), function (b) {
      b.onclick = function () {
        var g = groups[+b.dataset.dedup];
        pushUndo();
        g.slice(1).forEach(function (c) { var arr = c.isRadio ? db.radio : db.tv; var i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1); });
        renderAll(); toast('اتشال ' + (g.length - 1) + ' نسخة مكررة');
      };
    });
    renderSummary();
  }
  function renderSummary() {
    var r = lastCmp || computeCompare();
    var groups = dupGroups(), dupExtra = 0;
    groups.forEach(function (g) { dupExtra += g.length - 1; });
    function item(label, n, tone, tab) {
      return '<div class="item" data-goto="' + tab + '"><span>' + label + '</span><b class="tag ' + tone + '">' + fmt(n) + '</b></div>';
    }
    el('summary').innerHTML = '<span class="lbl">ملخص المقارنة</span>' +
      item('ناقص عندك', r.miss.length, r.miss.length ? 'amb' : 'grn', 'compare') +
      item('متغير', r.chg.length, r.chg.length ? 'amb' : 'grn', 'compare') +
      item('مش في القاعدة', r.dead.length, r.dead.length ? 'amb' : 'grn', 'compare') +
      item('مكرر', dupExtra, dupExtra ? 'red' : 'grn', 'compare') +
      '<span class="chip violet">قاعدة الترددات: ' + (r.generated || '—') + '</span>' +
      '<span class="chip gray">آخر مقارنة: ' + dstr(r.at) + '</span>';
    Array.prototype.forEach.call(el('summary').querySelectorAll('[data-goto]'), function (x) {
      x.onclick = function () { showTab(x.getAttribute('data-goto')); };
    });
  }
  var POS_SRC = { '7W': /nilesat|7 west/i, '8W': /8 west/i, '13E': /hotbird/i, '26E': /badr/i, '9E': /9b/i, '4.8E': /astra/i };
  function posSources(key) {
    var f = window.FREQDB || { sources: [] };
    var re = POS_SRC[key];
    return (f.sources || []).filter(function (s) { return re && re.test(s.page || ''); });
  }
  function posSrc(key) {
    var list = posSources(key);
    if (!list.length) return '';
    return list.map(function (s) { return s.name + ' · ' + s.page + ' · ' + s.pulled; }).join(' | ');
  }
  function renderFreqTab() {
    var f = window.FREQDB || { positions: [], sources: [], generated: '' };
    var host = el('fdbBody');
    if (!host) return;
    var totalTp = 0, totalCh = 0;
    host.innerHTML = f.positions.map(function (p) {
      var ch = p.tps.reduce(function (a, t) { return a + (t.n || 0); }, 0);
      totalTp += p.tps.length; totalCh += ch;
      var src = posSources(p.key);
      var links = src.length ? src.map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.name + ' · ' + s.page) + '</a>'; }).join('<br>') : '—';
      var dates = src.map(function (s) { return s.pulled; }).filter(Boolean);
      var uniq = dates.filter(function (d, i) { return dates.indexOf(d) === i; }).join(' · ') || '—';
      return '<tr><td><b>' + esc(p.key) + '</b></td><td class="mono">' + Math.abs(p.lon).toFixed(1) + '°' + (p.lon < 0 ? 'W' : 'E') + '</td>' +
        '<td class="num">' + fmt(p.tps.length) + '</td><td class="num">' + fmt(ch) + '</td><td class="wrap">' + links + '</td><td class="mono">' + esc(uniq) + '</td></tr>';
    }).join('');
    el('fdbSum').innerHTML = '<span class="chip violet">آخر تحديث للقاعدة: ' + (f.generated || '—') + '</span>' +
      '<span class="chip">' + fmt(f.positions.length) + ' موقع</span>' +
      '<span class="chip gray">' + fmt(totalTp) + ' تردد</span>' +
      '<span class="chip gray">' + fmt(totalCh) + ' قناة</span>' +
      '<span class="chip gray">' + fmt((f.sources || []).length) + ' مصدر</span>';
    el('fdbWhen').textContent = 'آخر سحب: ' + (f.generated || '—');
  }
  /* re-read what we are about to hand over and check counts, references and field sanity */
  function verifyDb(d) {
    var bytes = DB15.build(d), out = DB15.parse(bytes), issues = [];
    var exp = 24 + out.sats.length * 36 + out.tps.length * 36 + (out.tv.length + out.radio.length) * out.channelSize;
    if (bytes.length !== exp) issues.push('حجم الملف مش مطابق للحساب: ' + bytes.length + ' ≠ ' + exp);
    if (out.tv.length !== d.tv.length || out.radio.length !== d.radio.length || out.tps.length !== d.tps.length || out.sats.length !== d.sats.length)
      issues.push('أعداد السجلات اتغيرت بعد إعادة القراءة');
    var badTp = 0, badSat = 0, badName = 0, dup = 0;
    out.tv.concat(out.radio).forEach(function (c) {
      if (c.tpIdx >= out.tps.length) badTp++;
      if (!c.name) badName++;
    });
    out.tps.forEach(function (t) { if (t.satIdx >= out.sats.length) badSat++; });
    var seen = {};
    out.tv.concat(out.radio).forEach(function (c) { var k = dupKeyOf(c.name); if (!normName(c.name)) return; if (seen[k]) dup++; seen[k] = 1; });
    if (badTp) issues.push(badTp + ' قناة بتشاور على تردد مش موجود');
    if (badSat) issues.push(badSat + ' تردد بيشاور على قمر مش موجود');
    if (badName) issues.push(badName + ' قناة من غير اسم');
    return { bytes: bytes.length, sats: out.sats.length, tps: out.tps.length, tv: out.tv.length, radio: out.radio.length,
      dup: dup, issues: issues };
  }
  function runVerify() {
    var r = verifyDb(db), host = el('verifyOut');
    if (!host) return;
    var okAll = !r.issues.length;
    host.innerHTML = '<div class="kv"><b>الحجم</b><span>' + fmt(r.bytes) + ' بايت</span></div>' +
      '<div class="kv"><b>السجلات بعد إعادة القراءة</b><span>' + fmt(r.sats) + ' قمر · ' + fmt(r.tps) + ' تردد · ' + fmt(r.tv) + ' تلفزيون · ' + fmt(r.radio) + ' راديو</span></div>' +
      '<div class="kv"><b>مراجع سليمة</b><span>كل قناة بتشاور على تردد موجود، وكل تردد على قمر موجود</span></div>' +
      '<div class="kv"><b>التكرار</b><span>' + fmt(r.dup) + ' نسخة مكررة (HD/SD مش بيتحسبوا تكرار)</span></div>' +
      '<div class="kv"><b>النتيجة</b><span>' + (okAll ? '<span class="tag grn">سليم على مستوى الملف</span>' : '<span class="tag red">' + esc(r.issues.join(' · ')) + '</span>') + '</span></div>';
    toast(okAll ? 'الفحص تمام: الملف بيتقرا وأرقامه متسقة' : 'الفحص لقى مشاكل — شوف النتيجة تحت');
  }
  function renderStats() {
    var cur = DB15.build(db), changed = original ? diffCount(cur, original) : 0;
    el('stats').innerHTML =
      '<span class="chip">' + fmt(db.tv.length) + ' تلفزيون</span>' +
      '<span class="chip">' + fmt(db.radio.length) + ' راديو</span>' +
      '<span class="chip gray">' + fmt(db.tps.length) + ' تردد</span>' +
      '<span class="chip gray">' + fmt(db.sats.length) + ' قمر</span>' +
      (original ? '<span class="chip ' + (changed ? 'warn' : 'gray') + '">' + (changed ? fmt(changed) + ' بايت مختلف عن الأصل' : 'مطابق للأصل بايت ببايت') + '</span>' : '') +
      '<span class="chip gray">' + fmt(cur.length) + ' بايت</span>' +
      (sel.length ? '<span class="chip">' + sel.length + ' محددة</span>' : '');
  }
  function renderMeta() {
    var dbDate = (window.FREQDB && window.FREQDB.generated) || '';
    var h = '<span class="chip violet">قاعدة الترددات: محدثة ' + (dbDate || '—') + '</span>';
    if (meta.name) h += '<span class="chip gray">الملف: ' + esc(meta.name) + '</span>';
    if (meta.modified) h += '<span class="chip gray">آخر تعديل على الملف: ' + dstr(meta.modified) + '</span>';
    if (meta.modified && dbDate) {
      var f = dnum(meta.modified), d = parseInt(String(dbDate).replace(/-/g, ''), 10);
      if (d < f) h += '<span class="chip warn">قاعدة الترددات أقدم من الملف — محتاجة تحديث</span>';
      else if (d > f) h += '<span class="chip gray">الملف أقدم من قاعدة الترددات</span>';
      else h += '<span class="chip grn">القاعدة والملف في نفس اليوم</span>';
    }
    el('meta').innerHTML = h;
  }
  function renderAll() {
    if (!db) return;
    renderChannels(); renderTps(); renderSats(); renderCompare(); renderStats(); renderMeta(); renderFreqTab();
    if (window.I18N) I18N.apply();
    el('satSel').innerHTML = db.sats.map(function (s, i) { return '<option value="' + i + '">' + i + ' — ' + esc(s.name) + '</option>'; }).join('');
    scheduleSave();
  }
  var TABS = { file: ['data', 'tools'], review: ['compare', 'tps'], channels: ['channels'], db: ['freqdb', 'sats'] };
  function showTab(name) {
    var pages = TABS[name] || [name];
    document.querySelectorAll('.tab').forEach(function (x) { x.classList.toggle('on', x.dataset.tab === name); });
    document.querySelectorAll('.page').forEach(function (x) { x.classList.add('hidden'); });
    pages.forEach(function (p) { var n = el('page-' + p); if (n) n.classList.remove('hidden'); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- modal ---------- */
  var mstate = null;
  function closeModal() { el('modal').classList.add('hidden'); mstate = null; }
  function openModal(cfg) {
    cfg.disabled = {};
    if (cfg.build) {
      cfg.plan = cfg.build(db);
      if (cfg.walk) cfg.walk(cfg.plan, function (e, k) { if (e.apply === false) cfg.disabled[k] = 1; });
    }
    mstate = cfg;
    el('mtitle').textContent = cfg.title;
    el('msub').innerHTML = cfg.sub || '';
    el('modal').classList.remove('hidden');
    drawModal();
  }
  function drawModal() {
    var cfg = mstate; if (!cfg) return;
    if (cfg.custom) { drawCustom(cfg); return; }
    if (!cfg._secs) cfg._secs = cfg.sections(cfg.plan);
    var body = el('mbody'); body.innerHTML = '';
    var anyRows = cfg._secs.some(function (s) { return s.items.length; });
    cfg._secs.forEach(function (s, si) {
      if (anyRows && !s.items.length) return;
      var wrap = document.createElement('div'); wrap.className = 'sect';
      var head = document.createElement('div'); head.className = 'sh';
      head.innerHTML = '<h4>' + esc(s.title) + '</h4><span class="n">' + fmt(s.items.length) + '</span>' +
        (s.tone ? '<span class="tag ' + s.tone + '">' + esc(s.badge || '') + '</span>' : '') +
        (s.items.length && s.toggleable ? '<button class="all" data-sec="' + si + '">تحديد / إلغاء الكل</button>' : '');
      wrap.appendChild(head);
      if (s.note) { var nt = document.createElement('div'); nt.className = 'note'; nt.textContent = s.note; wrap.appendChild(nt); }
      if (s.items.length) {
        var tb = document.createElement('table'); tb.className = 'mtable';
        var hasAct = s.items.some(function (x) { return x.actLabel; });
        tb.innerHTML = '<thead><tr><th class="cb"></th>' + s.head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + (hasAct ? '<th></th>' : '') + '</tr></thead>';
        var tbody = document.createElement('tbody');
        s.items.slice(0, 250).forEach(function (it, ii) {
          var tr = document.createElement('tr');
          if (it.apply === false && s.toggleable !== false) tr.className = 'off';
          var cb = (s.toggleable === false) ? '<td class="cb"></td>'
            : '<td class="cb"><input type="checkbox" data-sec="' + si + '" data-i="' + ii + '"' + (it.apply === false ? '' : ' checked') + '></td>';
          tr.innerHTML = cb + it.cells.map(function (c) {
            if (c && typeof c === 'object') return '<td' + (c.cls ? ' class="' + c.cls + '"' : '') + '>' + c.html + '</td>';
            return '<td>' + esc(c == null ? '' : c) + '</td>';
          }).join('') + (hasAct ? '<td>' + (it.actLabel ? '<button class="mini" data-act="' + si + ':' + ii + '">' + esc(it.actLabel) + '</button>' : '') + '</td>' : '');
          tbody.appendChild(tr);
        });
        tb.appendChild(tbody);
        wrap.appendChild(tb);
        if (s.items.length > 250) {
          var mo = document.createElement('div'); mo.className = 'note';
          mo.textContent = 'و ' + fmt(s.items.length - 250) + ' صف كمان مش معروضين — كلهم داخلين في الحساب.';
          wrap.appendChild(mo);
        }
      } else if (s.emptyText) {
        var em = document.createElement('div'); em.className = 'empty'; em.textContent = s.emptyText; wrap.appendChild(em);
      }
      body.appendChild(wrap);
    });
    Array.prototype.forEach.call(body.querySelectorAll('input[type=checkbox]'), function (cb) {
      cb.addEventListener('change', function () {
        var s = cfg._secs[+cb.dataset.sec], it = s.items[+cb.dataset.i];
        it.apply = cb.checked;
        if (it._k) { if (cb.checked) delete cfg.disabled[it._k]; else cfg.disabled[it._k] = 1; }
        drawModal();
      });
    });
    Array.prototype.forEach.call(body.querySelectorAll('button.all'), function (b) {
      b.addEventListener('click', function () {
        var s = cfg._secs[+b.dataset.sec];
        var anyOn = s.items.some(function (x) { return x.apply !== false; });
        s.items.forEach(function (x) {
          x.apply = !anyOn;
          if (x._k) { if (!anyOn) delete cfg.disabled[x._k]; else cfg.disabled[x._k] = 1; }
        });
        drawModal();
      });
    });
    el('msum').innerHTML = cfg.summary ? cfg.summary(cfg.plan) : '';
    el('mfoot').innerHTML = '<button class="primary" id="mApply">' + esc(cfg.applyLabel || 'تطبيق') + '</button>' +
      '<button id="mCancel">إلغاء</button><span class="spacer"></span><span class="fnote" id="mDelta"></span>';
    el('mApply').onclick = function () {
      if (!cfg.plan) return;
      cfg.apply(db, cfg.plan);
      closeModal();
      renderAll();
    };
    el('mCancel').onclick = closeModal;
    if (cfg.deltaText) el('mDelta').innerHTML = cfg.deltaText(cfg);
    if (window.I18N) I18N.apply(el('modal'));
  }
  function measure(cfg) {
    var clone = DB15.parse(DB15.build(db));
    var p = cfg.build(clone);
    if (cfg.walk) cfg.walk(p, function (e, k) { if (cfg.disabled[k]) e.apply = false; });
    cfg.apply(clone, p);
    var out = DB15.build(clone), cur = DB15.build(db);
    return { bytes: out.length, delta: out.length - cur.length, changed: diffCount(out, cur) };
  }
  function deltaText(cfg) {
    try {
      var m = measure(cfg);
      return 'لو طبّقت: <span class="delta">' + fmt(m.changed) + '</span> بايت هتتغير · الحجم ' + fmt(m.bytes) + ' بايت (' + (m.delta >= 0 ? '+' : '') + fmt(m.delta) + ')';
    } catch (e) { return 'مش قادر أحسب الفرق: ' + e.message; }
  }

  /* ---------- order preview ---------- */
  function previewOrder(profile, auto) {
    var next = proposeOrder(db, profile);
    var moved = 0;
    db.tv.forEach(function (c, i) { if (next.tv.indexOf(c) !== i) moved++; });
    db.radio.forEach(function (c, i) { if (next.radio.indexOf(c) !== i) moved++; });
    var rows = [];
    var curPos = {};
    allChannels().forEach(function (c) { curPos[c] = (c.isRadio ? db.radio : db.tv).indexOf(c) + 1; });
    next.tv.concat(next.radio).forEach(function (c, i) {
      var isR = c.isRadio, newPos = (isR ? next.radio : next.tv).indexOf(c) + 1, old = curPos[c];
      if (newPos !== old) rows.push({ c: c, old: old, nw: newPos, cat: categoryOf(c), isR: isR });
    });
    openModal({
      title: 'ترتيب القنوات حسب القالب: ' + profile.name,
      sub: auto ? 'القالب بيتطبق تلقائي على أي ملف بتفتحه. راجع الفروق وبعدين طبّق — وفيه تراجع.' :
        'معاينة الترتيب المقترح قبل التطبيق.',
      build: function () { return { next: next }; },
      sections: function () {
        return [
          { title: 'القنوات اللي هتتغير مكانها', tone: moved ? 'amb' : 'grn', badge: moved ? 'تحتاج مراجعة' : 'مطابق',
            head: ['الاسم', 'الفئة', 'الترتيب الحالي', 'الترتيب المقترح'],
            items: rows.map(function (r) {
              return { cells: [r.c.name, r.cat, r.old, { html: '<b>' + r.nw + '</b>', cls: 'num' }] };
            }),
            emptyText: 'الترتيب الحالي مطابق للقالب — مفيش أي تغيير.' },
          { title: 'أول 15 قناة في الترتيب المقترح', head: ['#', 'الاسم', 'الفئة'],
            items: next.tv.slice(0, 15).map(function (c, i) { return { cells: [i + 1, c.name, categoryOf(c)] }; }) }
        ];
      },
      summary: function () {
        return '<span class="chip ' + (moved ? 'warn' : 'grn') + '">' + fmt(moved) + ' قناة هتتغير مكانها</span>' +
          '<span class="chip gray">' + fmt(next.tv.length) + ' تلفزيون</span><span class="chip gray">' + fmt(next.radio.length) + ' راديو</span>' +
          '<span class="chip">القالب: ' + esc(profile.name) + '</span>';
      },
      applyLabel: 'طبّق الترتيب',
      apply: function (d, p) {
        if (moved) pushUndo();
        d.tv = p.next.tv; d.radio = p.next.radio;
        toast(moved ? 'اتطبق الترتيب على ' + fmt(moved) + ' قناة' : 'الترتيب مطابق أصلًا');
      }
    });
  }

  /* ---------- import from xlsx / csv ---------- */
  function walkImport(plan, prefix, cb) {
    ['deletes', 'changes', 'adds', 'skipped'].forEach(function (list) {
      (plan[list] || []).forEach(function (e, i) { e._k = prefix + ':' + list + ':' + i; cb(e, e._k); });
    });
  }
  function detectTables(tables) {
    var out = [];
    tables.forEach(function (t) {
      var rows = t.rows || [];
      if (!rows.length) return;
      var ch = DATA.mapHeaders(rows[0], DATA.CH_COLS), tp = DATA.mapHeaders(rows[0], DATA.TP_COLS);
      if (!ch.missing.length) out.push({ kind: 'channels', name: t.name, rows: rows });
      else if (!tp.missing.length) out.push({ kind: 'tps', name: t.name, rows: rows });
      else out.push({ kind: 'unknown', name: t.name, rows: rows, headers: rows[0] });
    });
    return out;
  }
  function openImportPreview(tables, fileName) {
    var found = detectTables(tables);
    var usable = found.filter(function (t) { return t.kind !== 'unknown'; });
    if (!usable.length) {
      var hdr = (found[0] && found[0].headers || []).filter(function (x) { return String(x).trim(); });
      alert('مفيش شيت فيه الأعمدة المطلوبة.\nالأعمدة اللي لقيتها: ' + (hdr.join(' · ') || '(فاضي)') +
        '\nالمطلوب: «الاسم» للقنوات، أو «التردد» + «القطبية» للترددات.');
      return;
    }
    var chTable = usable.filter(function (t) { return t.kind === 'channels'; })[0];
    var tpTable = usable.filter(function (t) { return t.kind === 'tps'; })[0];
    var ignored = found.filter(function (t) { return t.kind === 'unknown'; }).map(function (t) { return t.name; });
    function build(d) {
      return {
        ch: chTable ? DATA.planChannelImport(d, chTable.rows) : null,
        tps: tpTable ? DATA.planTpImport(d, tpTable.rows) : null
      };
    }
    openModal({
      title: 'استيراد من ' + fileName,
      sub: 'اتقري ' + usable.length + ' شيت' + (ignored.length ? ' · اتجاهل: ' + esc(ignored.join('، ')) : '') + '. راجع الفروق وبعدين طبّق.',
      build: build,
      walk: function (p, cb) {
        if (p.ch) walkImport(p.ch, 'ch', cb);
        if (p.tps) walkImport(p.tps, 'tp', cb);
      },
      sections: function (p) {
        var secs = [];
        if (p.tps) {
          secs.push({ title: 'ترددات هتتضاف', tone: 'grn', badge: 'جديد', head: ['الشبكة', 'التردد', 'القطبية', 'SR', 'القمر'], toggleable: true,
            items: p.tps.adds.map(function (a) { return Object.assign(a, { cells: [a.name, a.freq, a.pol, a.sr, (db.sats[a.satIdx] || {}).name || a.satIdx] }); }),
            emptyText: 'مفيش ترددات جديدة' });
          secs.push({ title: 'ترددات هتتعدل', tone: 'amb', badge: 'تعديل', head: ['التردد', 'التغيير'], toggleable: true,
            items: p.tps.changes.map(function (x) { return Object.assign(x, { cells: [x.freq + ' ' + x.pol, x.changes.map(function (c) { return c.label + ': ' + c.from + ' ← ' + c.to; }).join(' · ')] }); }),
            emptyText: 'مفيش ترددات هتتعدل' });
          secs.push({ title: 'ترددات هتتشال (وكل قنواتها)', tone: 'red', badge: 'حذف', head: ['التردد', 'قنوات'], toggleable: true,
            items: p.tps.deletes.map(function (x) { return Object.assign(x, { cells: [x.freq + ' ' + x.pol, x.n] }); }),
            emptyText: 'مفيش حذف' });
          secs.push({ title: 'ترددات موجودة ومتطابقة', head: ['العدد'], toggleable: false, items: [],
            note: fmt(p.tps.present) + ' تردد موجود في الملف ومطابق للشيت — مش هيتغير.' });
        }
        if (p.ch) {
          secs.push({ title: 'قنوات هتتضاف', tone: 'grn', badge: 'ناقصة عندك', head: ['الاسم', 'التردد', 'SID', 'النوع'], toggleable: true,
            items: p.ch.adds.map(function (a) { return Object.assign(a, { cells: [a.name, a.freq + ' ' + a.pol, a.sid, a.isRadio ? 'راديو' : 'تلفزيون'] }); }),
            emptyText: 'مفيش قنوات جديدة' });
          secs.push({ title: 'قنوات هتتعدل', tone: 'amb', badge: 'تعديل', head: ['الاسم', 'التغيير'], toggleable: true,
            items: p.ch.changes.map(function (x) { return Object.assign(x, { cells: [x.name, x.changes.map(function (c) { return c.label + ': ' + c.from + ' ← ' + c.to; }).join(' · ')] }); }),
            emptyText: 'مفيش تعديلات' });
          secs.push({ title: 'قنوات هتتشال', tone: 'red', badge: 'حذف', head: ['الاسم'], toggleable: true,
            items: p.ch.deletes.map(function (x) { return Object.assign(x, { cells: [x.name] }); }),
            emptyText: 'مفيش حذف' });
          secs.push({ title: 'صفوف متخطية', tone: 'amb', badge: 'راجعها', head: ['الصف', 'الاسم', 'السبب'], toggleable: false,
            items: p.ch.skipped.map(function (x) { return { cells: [x.row, x.name || '—', x.reason] }; }),
            emptyText: 'مفيش صفوف متخطية' });
          secs.push({ title: 'قنوات موجودة ومتطابقة', head: [], toggleable: false, items: [],
            note: fmt(p.ch.present) + ' قناة موجودة في الملف ومطابقة للشيت — مش هتتغير.' });
        }
        return secs;
      },
      summary: function (p) {
        function n(x, f) { return p[x] ? p[x][f].length : 0; }
        return '<span class="chip grn">' + fmt(n('ch', 'adds') + n('tps', 'adds')) + ' إضافة</span>' +
          '<span class="chip warn">' + fmt(n('ch', 'changes') + n('tps', 'changes')) + ' تعديل</span>' +
          '<span class="chip red">' + fmt(n('ch', 'deletes') + n('tps', 'deletes')) + ' حذف</span>' +
          '<span class="chip gray">' + fmt((p.ch ? p.ch.present : 0) + (p.tps ? p.tps.present : 0)) + ' متطابقة</span>' +
          '<span class="chip violet">قاعدة الترددات: ' + ((window.FREQDB && window.FREQDB.generated) || '—') + '</span>';
      },
      applyLabel: 'طبّق الاستيراد',
      deltaText: function (cfg) { return deltaText(cfg); },
      apply: function (d, p) {
        pushUndo();
        if (p.tps) DATA.applyTpImport(d, p.tps);
        if (p.ch) DATA.applyChannelImport(d, p.ch);
        toast('اتطبق الاستيراد');
      }
    });
  }
  function handleDataFile(file) {
    var ext = (file.name.split('.').pop() || '').toLowerCase();
    var r = new FileReader();
    r.onload = function () {
      try {
        if (ext === 'csv' || ext === 'txt') {
          var txt = new TextDecoder('utf-8').decode(new Uint8Array(r.result));
          openImportPreview([{ name: file.name, rows: DATA.parseCsv(txt) }], file.name);
        } else {
          DATA.readXlsx(new Uint8Array(r.result)).then(function (sheets) {
            if (!sheets.length) { alert('الملف مفيهوش شيتات.'); return; }
            openImportPreview(sheets.map(function (s) { return { name: s.name, rows: s.rows }; }), file.name);
          }).catch(function (e) { alert('مش قادر أقرا الملف: ' + e.message); });
        }
      } catch (e) { alert('مش قادر أقرا الملف: ' + e.message); }
    };
    r.readAsArrayBuffer(file);
  }

  /* ---------- merge another db.bin ---------- */
  function walkMerge(plan, cb) {
    plan.sats.missing.forEach(function (e, i) { e._k = 'sat:' + i; cb(e, e._k); });
    plan.tps.missing.forEach(function (e, i) { e._k = 'tpm:' + i; cb(e, e._k); });
    plan.tps.updates.forEach(function (e, i) { e._k = 'tpsr:' + i; cb(e, e._k); });
    plan.channels.missing.forEach(function (e, i) { e._k = 'chm:' + i; cb(e, e._k); });
    plan.channels.dup.forEach(function (e, i) { e._k = 'chd:' + i; cb(e, e._k); });
  }
  function openMerge(other, name) {
    var opCount = other.tv.length + other.radio.length;
    openModal({
      title: 'دمج: ' + name,
      sub: 'الملف التاني فيه ' + fmt(other.tv.length) + ' تلفزيون و' + fmt(other.radio.length) + ' راديو و' + fmt(other.tps.length) + ' تردد. ' +
        'الشاشة دي بتقارنه بالملف المفتوح: الموجود عندك، الناقص عندك، والمكرر — للقنوات والترددات.',
      build: function (d) { return DATA.planMerge(d, other); },
      walk: walkMerge,
      sections: function (p) {
        return [
          { title: 'قنوات ناقصة عندك (هتتضاف)', tone: 'grn', badge: 'ناقصة', head: ['الاسم', 'التردد', 'SID', 'النوع'], toggleable: true,
            items: p.channels.missing.map(function (x) {
              return Object.assign(x, { cells: [x.name, x.freq + ' ' + x.pol, x.sid, x.isRadio ? 'راديو' : 'تلفزيون'],
                actLabel: 'تجاهل', act: function () { x.apply = false; this.disabled = true; } });
            }),
            emptyText: 'مفيش قنوات ناقصة — كل قنوات الملف التاني موجودة عندك.' },
          { title: 'قنوات موجودة عندك', tone: 'gray', badge: 'موجودة', head: ['الاسم', 'التردد', 'SID'], toggleable: false,
            limit: 40, items: p.channels.present.map(function (x) {
              return Object.assign(x, { cells: [x.name, x.freq + ' ' + x.pol, x.sid], actLabel: 'احذف من عندي',
                act: function () { removeByName(x.name); } });
            }),
            emptyText: 'مفيش قنوات مشتركة.' },
          { title: 'قنوات مكررة', tone: 'red', badge: 'مكررة', head: ['الاسم', 'التردد', 'SID'], toggleable: true,
            limit: 60, items: p.channels.dup.map(function (x) { return Object.assign(x, { cells: [x.name, x.freq + ' ' + x.pol, x.sid] }); }),
            emptyText: 'مفيش تكرار جوه الملف التاني.' },
          { title: 'ترددات ناقصة عندك (هتتضاف)', tone: 'grn', badge: 'ناقصة', head: ['الشبكة', 'التردد', 'القطبية', 'SR', 'القمر'], toggleable: true,
            items: p.tps.missing.map(function (x) { return Object.assign(x, { cells: [x.name, x.freq, x.pol, x.sr, x.satName] }); }),
            emptyText: 'مفيش ترددات ناقصة.' },
          { title: 'ترددات موجودة عندك', tone: 'gray', badge: 'موجودة', head: ['الشبكة', 'التردد', 'SR', 'القمر'], toggleable: false,
            limit: 40, items: p.tps.present.map(function (x) { return Object.assign(x, { cells: [x.name, x.freq + ' ' + x.pol, x.sr, x.satName] }); }),
            emptyText: 'مفيش ترددات مشتركة.' },
          { title: 'ترددات مكررة', tone: 'red', badge: 'مكررة', head: ['الشبكة', 'التردد', 'SR', 'القمر'], toggleable: true,
            items: p.tps.dup.map(function (x) { return Object.assign(x, { cells: [x.name, x.freq + ' ' + x.pol, x.sr, x.satName] }); }),
            emptyText: 'مفيش تكرار جوه الملف التاني.' },
          { title: 'تحديثات SR على تردداتك', tone: 'amb', badge: 'تعديل', head: ['التردد', 'عندك', 'الصح'], toggleable: true,
            items: p.tps.updates.map(function (x) { return Object.assign(x, { cells: [x.freq + ' ' + x.pol, x.from, x.to] }); }),
            emptyText: 'مفيش فروق SR.' },
          { title: 'أقمار ناقصة عندك', tone: 'grn', badge: 'جديد', head: ['القمر', 'الموقع'], toggleable: true,
            items: p.sats.missing.map(function (x) { return Object.assign(x, { cells: [x.name, Math.abs(x.lon).toFixed(1) + '°' + (x.lon < 0 ? 'W' : 'E')] }); }),
            emptyText: 'كل الأقمار موجودة.' }
        ];
      },
      summary: function (p) {
        return '<span class="chip grn">ناقص: ' + fmt(p.channels.missing.length) + ' قناة · ' + fmt(p.tps.missing.length) + ' تردد</span>' +
          '<span class="chip gray">موجود: ' + fmt(p.channels.present.length) + ' قناة · ' + fmt(p.tps.present.length) + ' تردد</span>' +
          '<span class="chip red">مكرر: ' + fmt(p.channels.dup.length) + ' قناة · ' + fmt(p.tps.dup.length) + ' تردد</span>' +
          '<span class="chip violet">قاعدة الترددات: ' + ((window.FREQDB && window.FREQDB.generated) || '—') + '</span>';
      },
      applyLabel: 'طبّق الدمج',
      deltaText: function (cfg) { return deltaText(cfg); },
      apply: function (d, p) {
        pushUndo();
        var n = DATA.applyMerge(d, p);
        toast('اتدمج ' + fmt(n) + ' عنصر جديد');
      }
    });
  }
  function removeByName(name) {
    var target = allChannels().filter(function (c) { return c.name === name; });
    if (!target.length) return;
    if (!confirm('حذف ' + target.length + ' قناة اسمها «' + name + '» من الملف المفتوح؟')) return;
    pushUndo();
    db.tv = db.tv.filter(function (c) { return target.indexOf(c) < 0; });
    db.radio = db.radio.filter(function (c) { return target.indexOf(c) < 0; });
    closeModal(); renderAll(); toast('اتشالت ' + target.length + ' قناة');
  }
  function openMergeFile(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var other = DB15.parse(new Uint8Array(r.result));
        openMerge(other, file.name);
      } catch (e) { alert('مش قادر أفتح الملف التاني: ' + e.message); }
    };
    r.readAsArrayBuffer(file);
  }

  /* ---------- custom modal body (profile editor) ---------- */
  function drawCustom(cfg) {
    el('mbody').innerHTML = cfg.custom();
    if (cfg.after) cfg.after();
    el('msum').innerHTML = cfg.summary ? cfg.summary() : '';
    el('mfoot').innerHTML = '<button class="primary" id="mApply">' + esc(cfg.applyLabel || 'تم') + '</button>' +
      '<button id="mCancel">إغلاق</button><span class="spacer"></span><span class="fnote">' + (cfg.footNote || '') + '</span>';
    el('mApply').onclick = function () { if (cfg.apply) cfg.apply(); closeModal(); };
    el('mCancel').onclick = closeModal;
    if (window.I18N) I18N.apply(el('modal'));
  }

  /* ---------- order profile editor ---------- */
  var pf = null, pfIdx = -1;
  function familyReport() { return db ? ORD.detectFamilies(db.tv.concat(db.radio)) : []; }
  function openProfileEditor() {
    var store = readProfiles();
    if (store.active < 0) { store.list.push(ORD.blankProfile('ترتيبي')); store.active = 0; writeProfiles(store); }
    pfIdx = store.active;
    pf = JSON.parse(JSON.stringify(store.list[pfIdx]));
    pf = ORD.normalizeProfile(pf);
    openModal({
      title: 'قالب الترتيب',
      sub: 'القواعد بتتطبق تلقائي على أي ملف بتفتحه. القالب بيتحفظ في المتصفح، وتقدر تصدّره JSON وتشاركه.',
      custom: function () { return profileForm(); },
      after: function () { bindProfileForm(); },
      applyLabel: 'حفظ القالب',
      footNote: 'بعد الحفظ تقدر تطبّقه على الملف من زرار «طبّق على الملف».',
      apply: function () { saveProfile(); toast('اتحفظ القالب'); }
    });
  }
  function profileForm() {
    var fams = familyReport();
    var cats = pf.categories.map(function (c, i) {
      return '<div class="prow"><span class="pn">' + (i + 1) + '</span><span class="pl">' + esc(c) + '</span>' +
        '<button class="mini" data-pf="catup:' + i + '">▲</button><button class="mini" data-pf="catdown:' + i + '">▼</button></div>';
    }).join('');
    var famHtml = fams.map(function (f, i) {
      var cfg = pf.families[f.key] || {};
      var on = cfg.enabled !== false;
      var ord = typeof cfg.order === 'number' ? cfg.order : 500 + i;
      return '<div class="prow' + (on ? '' : ' off') + '"><input type="checkbox" data-pf="famtog:' + f.key + '"' + (on ? ' checked' : '') + '>' +
        '<span class="pl"><b>' + esc(f.label) + '</b> <span class="cnt">' + f.count + ' قناة · ' + esc(f.category) + '</span></span>' +
        '<span class="names">' + esc((f.names || []).join('، ')) + '</span>' +
        '<button class="mini" data-pf="famup:' + f.key + '">▲</button><button class="mini" data-pf="famdown:' + f.key + '">▼</button>' +
        '<span class="pn">' + ord + '</span></div>';
    }).join('');
    function lines(o) { return Object.keys(o || {}).map(function (k) { return k + ' = ' + o[k]; }).join('\n'); }
    return '<div class="pform">' +
      '<div class="prow"><span class="pl">اسم القالب</span><input id="pName" value="' + esc(pf.name) + '" style="flex:1"></div>' +
      '<div class="pflags">' +
        flag('pFav', pf.favoritesFirst, 'المفضلة في الأول') +
        flag('pFam', pf.groupFamilies, 'تجميع العائلات (MBC، الحياة، ON…)') +
        flag('pHD', pf.hdFirst, 'HD الأول جوه كل فئة وعيلة (HD قبل SD)') +
        flag('pFor', pf.foreignGroup, 'فئة أجنبي للقنوات الغير عربية') +
        flag('pForLast', pf.foreignLast, 'الأجنبي قبل الراديو') +
      '</div>' +
      '<h4>ترتيب الفئات <span class="cnt">الفئة بتغلب اللغة: أجنبي وثائقي يروح وثائقي</span></h4><div class="plist">' + cats + '</div>' +
      '<h4>العائلات اللي لقيتها في ملفك <span class="cnt">' + fams.length + ' عائلة</span></h4>' +
      (fams.length ? '<div class="plist">' + famHtml + '</div>' : '<div class="note">مفيش عائلات متكررة في الملف الحالي.</div>') +
      '<h4>استثناءات: اسم القناة = الفئة</h4><textarea id="pExc" rows="3">' + esc(lines(pf.exceptions)) + '</textarea>' +
      '<h4>لغة القناة: اسم القناة = أجنبي / عربي</h4><textarea id="pForeign" rows="2">' + esc(lines(pf.foreign)) + '</textarea>' +
      '<h4>قنوات في الأول (اسم في كل سطر)</h4><textarea id="pPin" rows="2">' + esc((pf.pinnedFirst || []).join('\n')) + '</textarea>' +
      '</div>';
  }
  function flag(id, on, label) {
    return '<label class="fchk"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + esc(label) + '</label>';
  }
  function readTextLines(id, asBool) {
    var out = {};
    String(el(id).value || '').split('\n').forEach(function (line) {
      var i = line.indexOf('=');
      if (i < 0) return;
      var k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
      if (!k || !v) return;
      out[k] = asBool ? (/^(أجنبي|foreign|yes|1|نعم)$/i.test(v) ? true : /^(عربي|arabic|no|0|لا)$/i.test(v) ? false : v) : v;
    });
    return out;
  }
  function bindProfileForm() {
    Array.prototype.forEach.call(el('mbody').querySelectorAll('[data-pf]'), function (b) {
      var act = b.getAttribute('data-pf');
      if (b.type === 'checkbox') {
        b.onchange = function () { applyPf(act, b.checked); };
      } else {
        b.onclick = function () { applyPf(act); };
      }
    });
  }
  function applyPf(act, val) {
    var p = act.split(':'), what = p[0], arg = p[1];
    if (what === 'catup' || what === 'catdown') {
      var i = +arg, j = what === 'catup' ? i - 1 : i + 1;
      if (j < 0 || j >= pf.categories.length) return;
      var t = pf.categories[i]; pf.categories[i] = pf.categories[j]; pf.categories[j] = t;
    } else if (what === 'famtog') {
      pf.families[arg] = pf.families[arg] || {};
      pf.families[arg].enabled = !!val;
    } else if (what === 'famup' || what === 'famdown') {
      var fams = familyReport(), keys = fams.map(function (f) { return f.key; });
      var idx = keys.indexOf(arg), jdx = what === 'famup' ? idx - 1 : idx + 1;
      if (jdx < 0 || jdx >= keys.length) return;
      keys.forEach(function (k, n) { pf.families[k] = pf.families[k] || {}; pf.families[k].order = n * 10; });
      var a = pf.families[keys[idx]].order, b = pf.families[keys[jdx]].order;
      pf.families[keys[idx]].order = b; pf.families[keys[jdx]].order = a;
    }
    syncProfileForm();
    drawModal();
  }
  function syncProfileForm() {
    if (el('pName')) pf.name = el('pName').value.trim() || 'ترتيبي';
    if (el('pFav')) pf.favoritesFirst = el('pFav').checked;
    if (el('pFam')) pf.groupFamilies = el('pFam').checked;
    if (el('pHD')) pf.hdFirst = el('pHD').checked;
    if (el('pFor')) pf.foreignGroup = el('pFor').checked;
    if (el('pForLast')) pf.foreignLast = el('pForLast').checked;
    if (el('pExc')) pf.exceptions = readTextLines('pExc', false);
    if (el('pForeign')) pf.foreign = readTextLines('pForeign', true);
    if (el('pPin')) pf.pinnedFirst = String(el('pPin').value || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function saveProfile() {
    syncProfileForm();
    var store = readProfiles();
    if (pfIdx < 0 || pfIdx >= store.list.length) { store.list.push(pf); store.active = store.list.length - 1; }
    else { store.list[pfIdx] = pf; store.active = pfIdx; }
    writeProfiles(store);
    renderProfileCard();
  }
  function renderProfileCard() {
    var store = readProfiles();
    var host = el('profInfo');
    if (!host) return;
    if (store.active < 0) {
      host.innerHTML = '<span class="count">مفيش قالب محفوظ بعد.</span>';
      return;
    }
    var p = store.list[store.active];
    host.innerHTML = '<span class="chip">القالب النشط: ' + esc(p.name) + '</span>' +
      '<span class="chip gray">' + p.categories.length + ' فئة</span>' +
      '<span class="chip gray">' + (p.groupFamilies ? 'تجميع العائلات مفعّل' : 'تجميع العائلات مقفول') + '</span>' +
      '<span class="chip ' + (p.favoritesFirst ? 'grn' : 'gray') + '">المفضلة ' + (p.favoritesFirst ? 'في الأول' : 'زي ما هي') + '</span>';
  }
  function exportProfile() {
    var store = readProfiles();
    if (store.active < 0) { toast('مفيش قالب محفوظ'); return; }
    var p = store.list[store.active];
    var txt = JSON.stringify(p, null, 2);
    downloadBlob(new TextEncoder().encode(txt), 'order-profile-' + (p.name || 'profile') + '.json', 'application/json');
  }
  function importProfile(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var o = JSON.parse(String(r.result));
        var list = Array.isArray(o) ? o : [o];
        var store = readProfiles();
        list.forEach(function (x) { store.list.push(ORD.normalizeProfile(x)); });
        store.active = store.list.length - 1;
        writeProfiles(store); renderProfileCard();
        toast('اتضاف ' + list.length + ' قالب');
      } catch (e) { alert('ملف القالب مش JSON صالح: ' + e.message); }
    };
    r.readAsText(file);
  }

  /* ---------- session ---------- */
  var SESS_KEY = 'scs.session.v1';
  var saveTimer = null;
  function b64(u8) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }
  function unb64(str) {
    var bin = atob(str), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function saveSession(silent) {
    if (!db) return false;
    try {
      localStorage.setItem(SESS_KEY, JSON.stringify({
        v: 1, name: meta.name, modified: meta.modified, savedAt: Date.now(), outName: outName,
        current: b64(DB15.build(db)), original: original ? b64(original) : null
      }));
      renderSessInfo();
      if (!silent) toast('اتحفظت الجلسة');
      return true;
    } catch (e) {
      if (!silent) toast('مش قادر أحفظ الجلسة: مساحة المتصفح مش كفاية');
      return false;
    }
  }
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { saveSession(true); }, 1200); }
  function readSession() {
    try { var raw = localStorage.getItem(SESS_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function restoreSession() {
    var o = readSession();
    if (!o) { toast('مفيش جلسة محفوظة'); return false; }
    try {
      original = o.original ? unb64(o.original) : null;
      db = DB15.parse(unb64(o.current));
      meta.name = o.name || ''; meta.modified = o.modified || null;
      outName = o.outName || 'db-new.bin';
      undoStack = []; redoStack = []; sel = []; pinned = [];
      showWorkspace(); renderAll();
      toast('اترجعت الجلسة' + (o.name ? ': ' + o.name : ''));
      return true;
    } catch (e) { alert('الجلسة المحفوظة مش صالحة: ' + e.message); return false; }
  }
  function renderSessInfo() {
    var o = readSession();
    var host = el('sessInfo');
    if (!host) return;
    host.textContent = o ? 'آخر حفظ: ' + dstr(o.savedAt) + (o.name ? ' · ' + o.name : '') : 'مفيش حفظ لسه';
  }

  /* ---------- file io ---------- */
  function showWorkspace() { el('drop').classList.add('hidden'); el('workspace').classList.remove('hidden'); }
  function downloadBlob(bytes, name, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: mime || 'application/octet-stream' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 8000);
  }
  function loadBytes(buf, name, modified) {
    original = new Uint8Array(buf);
    db = DB15.parse(original);
    meta.name = name || 'db.bin';
    meta.modified = modified || null;
    outName = (name || 'db.bin').replace(/\.bin$/i, '') + '-new.bin';
    undoStack = []; redoStack = []; sel = []; pinned = []; lastCmp = null;
    showWorkspace();
    renderAll();
    toast('اتفتح الملف: ' + fmt(original.length) + ' بايت');
    setTimeout(autoOrder, 60);
  }
  function openFile(file) {
    var r = new FileReader();
    r.onload = function () {
      try { loadBytes(r.result, file.name, file.lastModified); }
      catch (e) { alert('مش قادر أفتح الملف: ' + e.message); }
    };
    r.readAsArrayBuffer(file);
  }
  function autoOrder() {
    var profile = activeProfile();
    if (!profile) return;
    var next = proposeOrder(db, profile);
    var moved = movedCount(db.tv, next.tv) + movedCount(db.radio, next.radio);
    if (!moved) { toast('الترتيب مطابق للقالب: ' + profile.name); return; }
    previewOrder(profile, true);
  }
  function download() {
    var bytes = DB15.build(db);
    downloadBlob(bytes, outName);
    toast('اتنزل الملف (' + fmt(bytes.length) + ' بايت)');
  }
  function exportXlsx() {
    var bytes = DATA.buildXlsx([
      { name: 'القنوات', widths: DATA.CH_WIDTHS, rows: DATA.channelRows(db) },
      { name: 'الترددات', widths: DATA.TP_WIDTHS, rows: DATA.tpRows(db) }
    ]);
    downloadBlob(bytes, (meta.name || 'db').replace(/\.bin$/i, '') + '-channels.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('اتنزل ملف الإكسل (' + fmt(db.tv.length + db.radio.length) + ' قناة)');
  }
  function exportCsv() {
    var csv = DATA.buildCsv(DATA.channelRows(db));
    downloadBlob(new TextEncoder().encode(csv), (meta.name || 'db').replace(/\.bin$/i, '') + '-channels.csv', 'text/csv;charset=utf-8');
    toast('اتنزل ملف CSV');
  }

  /* ---------- queue + drag & drop ---------- */
  function renderQueue() {
    var host = el('queueMerge');
    if (!host) return;
    var rows = '';
    queue.merge.forEach(function (f, i) {
      rows += '<div class="qrow"><span class="nm2">' + esc(f.name) + '</span><span class="sz">' + bytesFmt(f.size) + '</span>' +
        '<span class="spacer"></span><button class="mini" data-q="m' + i + '">معاينة الدمج</button>' +
        '<button class="mini" data-q="mx' + i + '">إزالة</button></div>';
    });
    queue.imp.forEach(function (f, i) {
      rows += '<div class="qrow"><span class="nm2">' + esc(f.name) + '</span><span class="sz">' + bytesFmt(f.size) + '</span>' +
        '<span class="spacer"></span><button class="mini" data-q="i' + i + '">معاينة الاستيراد</button>' +
        '<button class="mini" data-q="ix' + i + '">إزالة</button></div>';
    });
    host.innerHTML = rows || '';
    Array.prototype.forEach.call(host.querySelectorAll('[data-q]'), function (b) {
      b.onclick = function () {
        var a = b.getAttribute('data-q');
        if (a[0] === 'm' && a[1] === 'x') { queue.merge.splice(+a.slice(2), 1); renderQueue(); return; }
        if (a[0] === 'i' && a[1] === 'x') { queue.imp.splice(+a.slice(2), 1); renderQueue(); return; }
        if (a[0] === 'm') { openMergeFile(queue.merge[+a.slice(1)]); return; }
        if (a[0] === 'i') { handleDataFile(queue.imp[+a.slice(1)]); return; }
      };
    });
    var info = el('mergeInfo');
    if (info) info.textContent = (queue.merge.length || queue.imp.length) ? (queue.merge.length + ' ملف db.bin · ' + queue.imp.length + ' ملف بيانات في القائمة') : '';
  }
  function handleFiles(files) {
    var bins = [], datas = [];
    Array.prototype.forEach.call(files, function (f) {
      var n = (f.name || '').toLowerCase();
      if (/\.bin$/.test(n)) bins.push(f);
      else if (/\.(xlsx|xlsm|csv|txt)$/.test(n)) datas.push(f);
    });
    if (!db) {
      if (bins.length) openFile(bins.shift());
      else if (datas.length) { alert('افتح ملف db.bin الأول، وبعدها استورد ملف الإكسل أو CSV.'); return; }
    }
    bins.forEach(function (f) { queue.merge.push(f); });
    datas.forEach(function (f) { queue.imp.push(f); });
    renderQueue();
    if (!db) return;
    if (bins.length === 1 && !datas.length) openMergeFile(queue.merge[queue.merge.length - 1]);
    else if (datas.length === 1 && !bins.length) handleDataFile(queue.imp[queue.imp.length - 1]);
    else if (bins.length || datas.length) { toast('الملفات اتضافت في القائمة — افتح تبويب استيراد وتصدير'); showTab('data'); }
  }
  var dragDepth = 0;
  function bindDrop() {
    ['dragenter', 'dragover'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') < 0) return;
        e.preventDefault();
        if (ev === 'dragenter') dragDepth++;
        el('dropOverlay').classList.remove('hidden');
      });
    });
    document.addEventListener('dragleave', function (e) {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) el('dropOverlay').classList.add('hidden');
    });
    document.addEventListener('drop', function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      dragDepth = 0;
      el('dropOverlay').classList.add('hidden');
      handleFiles(e.dataTransfer.files);
    });
  }

  /* ---------- init ---------- */
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('scs.theme', t); } catch (e) { }
    if (el('btnThemeLight')) el('btnThemeLight').classList.toggle('on', t !== 'dark');
    if (el('btnThemeDark')) el('btnThemeDark').classList.toggle('on', t === 'dark');
  }
  function setLang(l) {
    if (!window.I18N) return;
    I18N.setLang(l);
    document.documentElement.setAttribute('lang', l);
    document.documentElement.setAttribute('dir', l === 'en' ? 'ltr' : 'rtl');
    try { localStorage.setItem('scs.lang', l); } catch (e) { }
    if (el('langSel')) el('langSel').value = l;
    if (db) renderAll(); else I18N.apply();
  }
  function setDir(d) {
    document.body.setAttribute('data-dir', d);
    try { localStorage.setItem('scs.dir', d); } catch (e) { }
    if (el('dirSel')) el('dirSel').value = d;
  }
  function init() {
    bindDrop();
    var th = 'light', dr = 'a';
    try { th = localStorage.getItem('scs.theme') || 'light'; dr = localStorage.getItem('scs.dir') || 'a'; } catch (e) { }
    setTheme(th); setDir(dr);
    var lg = 'ar';
    try { lg = localStorage.getItem('scs.lang') || ((String(navigator.language || 'ar').toLowerCase().indexOf('ar') === 0) ? 'ar' : 'en'); } catch (e) { }
    setLang(lg);
    if (el('langSel')) el('langSel').onchange = function () { setLang(this.value); };
    if (el('btnThemeLight')) el('btnThemeLight').onclick = function () { setTheme('light'); };
    if (el('btnThemeDark')) el('btnThemeDark').onclick = function () { setTheme('dark'); };
    if (el('dirSel')) el('dirSel').onchange = function () { setDir(this.value); };
    el('file').addEventListener('change', function () { if (this.files.length) handleFiles(this.files); this.value = ''; });
    el('impFile').addEventListener('change', function () {
      if (this.files.length) { if (el('impFileName')) el('impFileName').textContent = this.files[0].name; handleDataFile(this.files[0]); }
      this.value = '';
    });
    el('mergeFile').addEventListener('change', function () {
      if (!this.files.length) return;
      var f = this.files[0];
      if (!db) { toast('افتح ملف db.bin الأول'); return; }
      if (el('mergeFileName')) el('mergeFileName').textContent = f.name;
      queue.merge.push(f); renderQueue(); openMergeFile(f); this.value = '';
    });
    el('search').addEventListener('input', function (e) { filter = e.target.value.toLowerCase(); renderChannels(); });
    el('btnScr').onclick = opRemoveScrambled;
    el('btnTest').onclick = opRemoveTest;
    el('btnDup').onclick = opRemoveDup;
    el('btnSort').onclick = opSort;
    el('btnSave').onclick = download;
    el('btnUndo').onclick = function () { if (!undoStack.length) return; redoStack.push(snap()); applySnap(undoStack.pop()); toast('تراجع'); };
    el('btnRedo').onclick = function () { if (!redoStack.length) return; undoStack.push(snap()); applySnap(redoStack.pop()); toast('إعادة'); };
    el('btnRecompare').onclick = function () { renderCompare(computeCompare()); toast('اتعملت المقارنة من جديد'); };
    if (el('btnLearnAll')) el('btnLearnAll').onclick = function () {
      var r = lastCmp || computeCompare();
      var n = 0;
      r.dead.forEach(function (x) {
        var c = db.tv.concat(db.radio).filter(function (ch) { return ch.tpIdx === x.u.i; }).length;
        if (c > 0 && x.pos) { learnTp(x.pos.key, x.u.t, c); n++; }
      });
      renderCompare(true);
      toast(n ? ('اتعلم ' + n + ' تردد من ملفك في القاعدة المحلية') : 'مفيش ترددات جديدة تتعلم');
    };
    el('btnAdd').onclick = function () {
      var name = el('nName').value || 'New TP', freq = parseInt(el('nFreq').value, 10), sr = parseInt(el('nSR').value, 10) || 27500;
      if (!freq) { alert('اكتب التردد'); return; }
      addTp(name, freq, el('nPol').value, sr, parseInt(el('satSel').value, 10) || 0);
    };
    if (el('btnVerify')) el('btnVerify').onclick = runVerify;
    el('btnXlsx').onclick = exportXlsx;
    el('btnCsv').onclick = exportCsv;
    el('btnSessSave').onclick = function () { saveSession(false); };
    el('btnSessRestore').onclick = restoreSession;
    el('btnSessClear').onclick = function () {
      if (!confirm('مسح الجلسة المحفوظة من المتصفح؟')) return;
      try { localStorage.removeItem(SESS_KEY); } catch (e) { }
      renderSessInfo(); toast('اتمسح المحفوظ');
    };
    if (el('btnProfEdit')) el('btnProfEdit').onclick = openProfileEditor;
    if (el('btnProfApply')) el('btnProfApply').onclick = function () {
      var p = activeProfile();
      if (!p) { toast('اعمل قالب الأول'); return; }
      previewOrder(p, false);
    };
    if (el('btnProfExport')) el('btnProfExport').onclick = exportProfile;
    if (el('btnProfImport')) el('btnProfImport').onchange = function () { if (this.files[0]) importProfile(this.files[0]); this.value = ''; };
    if (el('btnProfNew')) el('btnProfNew').onclick = function () {
      var store = readProfiles();
      store.list.push(ORD.blankProfile('قالب ' + (store.list.length + 1)));
      store.active = store.list.length - 1;
      writeProfiles(store); renderProfileCard(); openProfileEditor();
    };
    if (el('btnProfDelete')) el('btnProfDelete').onclick = function () {
      var store = readProfiles();
      if (store.active < 0) { toast('مفيش قالب'); return; }
      if (!confirm('حذف القالب «' + store.list[store.active].name + '»؟')) return;
      store.list.splice(store.active, 1);
      store.active = store.list.length ? 0 : -1;
      writeProfiles(store); renderProfileCard(); toast('اتحذف القالب');
    };
    el('mclose').onclick = closeModal;
    el('modal').addEventListener('click', function (e) { if (e.target === el('modal')) closeModal(); });
    el('mbody').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b || !mstate || !mstate._secs) return;
      var parts = b.getAttribute('data-act').split(':');
      var sec = mstate._secs[+parts[0]], it = sec && sec.items[+parts[1]];
      if (it && it.act) { it.act(); if (mstate) drawModal(); }
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.onclick = function () { showTab(b.dataset.tab); };
    });
    if (el('btnSelUp')) el('btnSelUp').onclick = function () { moveSelection(-1); };
    if (el('btnSelDown')) el('btnSelDown').onclick = function () { moveSelection(1); };
    if (el('btnSelPin')) el('btnSelPin').onclick = function () { sel.forEach(function (c) { if (pinned.indexOf(c) < 0) pinned.push(c); }); renderChannels(); toast('اتثبتت ' + sel.length + ' قناة'); };
    if (el('btnSelDel')) el('btnSelDel').onclick = function () { if (sel.length && confirm('حذف ' + sel.length + ' قناة؟')) deleteSelection(); };
    if (el('btnSelNone')) el('btnSelNone').onclick = function () { sel = []; renderChannels(); };
    var sess = readSession();
    if (sess) {
      el('restoreBox').classList.remove('hidden');
      el('restTitle').textContent = 'فيه جلسة محفوظة: ' + (sess.name || 'ملف بدون اسم');
      el('restSub').textContent = 'آخر حفظ ' + dstr(sess.savedAt) + ' · ' + bytesFmt(sess.current ? Math.round(sess.current.length * 0.75) : 0);
      el('btnRestore').onclick = restoreSession;
      el('btnRestoreDrop').onclick = function () { el('restoreBox').classList.add('hidden'); };
    }
    renderProfileCard();
    renderSessInfo();
    el('footdb').textContent = (window.FREQDB && window.FREQDB.generated) ? 'قاعدة الترددات محدثة: ' + window.FREQDB.generated : '';
  }
  window.__loadBytes = function (buf, name, mod) { try { loadBytes(buf, name, mod); } catch (e) { alert(e.message); } };
  window.__app = {
    loadBytes: loadBytes, openImportPreview: openImportPreview, openMerge: openMerge,
    openProfileEditor: openProfileEditor, previewOrder: previewOrder, showTab: showTab,
    state: function () { return { db: db, meta: meta, sel: sel }; },
    data: function () { return DATA; }, ord: function () { return ORD; },
    setProfile: function (p) { var st = readProfiles(); st.list = [ORD.normalizeProfile(p)]; st.active = 0; writeProfiles(st); renderProfileCard(); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
