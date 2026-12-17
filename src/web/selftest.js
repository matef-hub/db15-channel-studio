/* Self-test on a synthetic database: no sample file needed, runs in CI. */
const DB15 = require('./db.js');
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++; };

function w32(b, o, v) { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255; b[o + 3] = (v >> 24) & 255; }
function w16(b, o, v) { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; }
function txt(b, o, n, s) { for (let i = 0; i < n; i++) b[o + i] = i < s.length ? s.charCodeAt(i) : 0; }

function sample() {
  const sats = 1, tps = 2, tv = 2, radio = 1, size = 92;
  const n = 24 + sats * 36 + tps * 36 + (tv + radio) * size;
  const b = new Uint8Array(n);
  b[0] = 0x64; b[1] = 0x62; b[2] = 0x31; b[3] = 0x35;
  w32(b, 4, 0x53); w32(b, 8, tps); w32(b, 12, tv); w32(b, 16, radio); w32(b, 20, sats);
  let at = 24;
  b[at] = 0x1e; b[at + 1] = 0x02; txt(b, at + 4, 20, 'TEST SAT'); w32(b, at + 24, 70); w16(b, at + 28, 9750); w16(b, at + 30, 10600); b[at + 32] = 0x11;
  at += 36;
  txt(b, at, 16, 'NET A'); w16(b, at + 16, 11747); w16(b, at + 18, 27500); w16(b, at + 20, 0); w16(b, at + 22, 0); b[at + 24] = 0; b[at + 25] = 1;
  at += 36;
  txt(b, at, 16, 'NET B'); w16(b, at + 16, 12000); w16(b, at + 18, 27500); w16(b, at + 20, 0); w16(b, at + 22, 1); b[at + 24] = 1; b[at + 25] = 1;
  at += 36;
  const chan = (at, name, tpIdx, sid, kind, scrambled) => {
    b[at] = 0; b[at + 1] = kind; txt(b, at + 2, 42, name);
    w16(b, at + 44, tpIdx); w16(b, at + 46, sid); w16(b, at + 48, 1); w16(b, at + 50, 1);
    b[at + 52] = 0; b[at + 53] = scrambled ? 0x10 : 0; w16(b, at + 56, 500); w16(b, at + 80, 500); w16(b, at + 82, 500);
  };
  chan(at, 'CH ONE', 0, 101, 1, 0); at += size;
  chan(at, 'CH TWO', 1, 102, 1, 1); at += size;
  chan(at, 'RADIO ONE', 1, 103, 2, 0);
  return b;
}

const src = sample();
const db = DB15.parse(src);
ok(db.sats.length === 1 && db.tps.length === 2 && db.tv.length === 2 && db.radio.length === 1, 'parses counts');
ok(db.sats[0].name === 'TEST SAT' && db.sats[0].lon === -7, 'satellite name and position');
ok(db.tps[1].freq === 12000 && db.tps[1].pol === 'H', 'transponder freq and polarity');
ok(db.tv[0].name === 'CH ONE' && db.tv[0].sid === 101 && !db.tv[0].scrambled, 'channel fields');
ok(db.tv[1].scrambled === true, 'scrambled flag read');
const out = DB15.build(db);
ok(out.length === src.length && out.every((v, i) => v === src[i]), 'byte-identical round trip');

const before = db.tv[0].raw.slice();
db.tv[0].name = 'RENAMED';
let other = 0;
for (let i = 0; i < before.length; i++) if (before[i] !== db.tv[0].raw[i] && (i < 2 || i >= 44)) other++;
ok(other === 0 && db.tv[0].name === 'RENAMED', 'rename touches name field only');

const t = DB15.newTp(db.tps[0], 'NEW TP', 12345, 'V', 27500, 0, 2);
db.tps.push(t);
const db2 = DB15.parse(DB15.build(db));
ok(db2.tps.length === 3 && db2.tps[2].freq === 12345 && db2.tps[2].pol === 'V', 'append transponder');
ok(db2.tv[0].name === 'RENAMED', 'edit survives rebuild');

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
