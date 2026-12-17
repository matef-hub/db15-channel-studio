/* Round-trip and edit tests. Usage: node test.js /path/db.bin */
const fs = require('fs');
const DB15 = require('./db.js');
const path = process.argv[2];
let fail = 0;
function ok(cond, msg) { console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); if (!cond) fail++; }

const src = new Uint8Array(fs.readFileSync(path));
console.log('file', path, src.length, 'bytes');

// 1) parse
const db = DB15.parse(src);
console.log('headerWord', db.headerWord, 'sats', db.sats.length, 'tps', db.tps.length, 'tv', db.tv.length, 'radio', db.radio.length, 'chanSize', db.channelSize);

// 2) byte-identical round trip
const out = DB15.build(db);
ok(out.length === src.length, 'same length (' + out.length + ')');
let diffs = [];
for (let i = 0; i < Math.max(out.length, src.length); i++) if (out[i] !== src[i]) diffs.push(i);
ok(diffs.length === 0, 'byte-identical rewrite (' + diffs.length + ' bytes differ)');
if (diffs.length) {
  console.log('first diffs at', diffs.slice(0, 12).map(x => '0x' + x.toString(16)).join(' '));
}

// 3) field decode sanity
const s0 = db.sats[0];
console.log('sat0', s0.name, s0.lon.toFixed(1), s0.west ? 'W' : 'E', 'lnb', s0.lnbLow, s0.lnbHigh);
const used = {};
db.tv.concat(db.radio).forEach(c => used[c.tpIdx] = (used[c.tpIdx] || 0) + 1);
const top = Object.keys(used).sort((a, b) => used[b] - used[a])[0];
const t = db.tps[top];
console.log('biggest tp idx', top, t.freq, t.pol, t.sr, 'channels', used[top]);
console.log('scrambled channels', db.tv.concat(db.radio).filter(c => c.scrambled).length);

// 4) name edit keeps length and other bytes
const c = db.tv[0];
const before = c.raw.slice();
c.name = 'TEST NAME';
const after = c.raw.slice();
let nameDiff = 0, otherDiff = 0;
for (let i = 0; i < before.length; i++) {
  if (before[i] === after[i]) continue;
  if (i >= 2 && i < 44) nameDiff++; else otherDiff++;
}
ok(otherDiff === 0, 'rename touches only the name field (' + otherDiff + ' other bytes changed)');
ok(c.name === 'TEST NAME', 'rename reads back: ' + c.name);
c.name = DB15.decodeText(before, 2, 42);
ok(DB15.decodeText(c.raw, 2, 42) === DB15.decodeText(before, 2, 42), 'name restored');

// 5) rebuild after edit parses again
const out2 = DB15.build(db);
const db2 = DB15.parse(out2);
ok(db2.tv.length === db.tv.length && db2.tps.length === db.tps.length, 'edited file parses back');

// 6) add a transponder and a channel index remap check
const tpl = db.tps[0];
const nt = DB15.newTp(tpl, 'TESTTP', 12000, 'V', 27500, 0, db.tps.length);
db.tps.push(nt);
const out3 = DB15.build(db);
const db3 = DB15.parse(out3);
ok(db3.tps.length === db.tps.length, 'transponder appended (' + db3.tps.length + ')');
ok(db3.tps[db3.tps.length - 1].freq === 12000 && db3.tps[db3.tps.length - 1].pol === 'V', 'appended tp reads back');

console.log(fail ? ('\n' + fail + ' FAILED') : '\nALL PASS');
process.exit(fail ? 1 : 0);
