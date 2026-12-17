/* Node tests for the ordering engine: categories, families, language, profile order. */
const fs = require('fs');
const DB15 = require('./db.js');
const ORD = require('./order.js');

let fails = 0;
function ok(c, label, extra) { console.log((c ? 'PASS  ' : 'FAIL  ') + label + (extra !== undefined ? '  [' + extra + ']' : '')); if (!c) fails++; }

const db = DB15.parse(new Uint8Array(fs.readFileSync(process.argv[2] || '/downloads/db-d1c9940c-0889eb7c.bin')));
const chans = db.tv.concat(db.radio);

const fams = ORD.detectFamilies(chans);
const byKey = {}; fams.forEach(f => byKey[f.key] = f);
ok(fams.length >= 3, 'families detected', fams.length + ': ' + fams.slice(0, 6).map(f => f.label + '=' + f.count).join(', '));
ok(byKey.mbc && byKey.mbc.count >= 5, 'MBC family found', byKey.mbc && byKey.mbc.count);
ok(byKey.hayah && byKey.hayah.count >= 2, 'Al Hayah family found', byKey.hayah && byKey.hayah.count);
ok(fams.every(f => f.count >= 2), 'no single-channel families in the report');

ok(ORD.isForeign('BBC World News') === true, 'BBC World News is foreign');
ok(ORD.isForeign('BBC Arabic') === false, 'BBC Arabic stays arabic');
ok(ORD.isForeign('MBC 2') === false, 'MBC 2 is arabic');
ok(ORD.isForeign('قناة الناس') === false, 'arabic script is arabic');
ok(ORD.isForeign('BBC World News', { foreign: { bbcworldnews: false } }) === false, 'manual override wins');

const doc = { name: 'Nat Geo Wild', isRadio: false };
ok(ORD.categoryOf(doc) === 'وثائقي', 'foreign documentary is documentary', ORD.categoryOf(doc));

const prof = ORD.blankProfile('test');
const out = ORD.buildOrder(db.tv, prof, []);
ok(out.length === db.tv.length, 'order keeps every channel', out.length + '/' + db.tv.length);
const mbcPos = out.map((c, i) => [c, i]).filter(([c]) => ORD.familyOf(c.name) && ORD.familyOf(c.name).key === 'mbc').map(([, i]) => i);
ok(mbcPos.length >= 5 && mbcPos[mbcPos.length - 1] - mbcPos[0] === mbcPos.length - 1, 'MBC channels are adjacent', mbcPos.join(','));
const famKeyOf = c => { const f = ORD.familyOf(c.name); return f && byKey[f.key] && byKey[f.key].count > 1 ? 'FAM:' + f.key : null; };
const labels = out.map(c => famKeyOf(c) || ORD.categoryOf(c));
let splits = 0;
Object.keys(byKey).forEach(k => {
  const pos = labels.map((l, i) => l === 'FAM:' + k ? i : -1).filter(i => i >= 0);
  if (pos.length > 1 && pos[pos.length - 1] - pos[0] + 1 !== pos.length) splits++;
});
ok(splits === 0, 'no family split across the list', splits);
ok(ORD.categoryOf(out[0]) === 'قرآن ودين' || famKeyOf(out[0]) !== null, 'list starts with religion', out[0].name + ' / ' + ORD.categoryOf(out[0]));

const pinTarget = db.tv[3];
const out2 = ORD.buildOrder(db.tv, prof, [pinTarget]);
ok(out2[3] === pinTarget, 'pinned channel stays at its index');

const p2 = ORD.normalizeProfile({ name: 'x', families: { mbc: { enabled: false } } });
const out3 = ORD.buildOrder(db.tv, p2, []);
const mbc3 = out3.map((c, i) => [c, i]).filter(([c]) => ORD.familyOf(c.name) && ORD.familyOf(c.name).key === 'mbc').map(([, i]) => i);
ok(mbc3[mbc3.length - 1] - mbc3[0] !== mbc3.length - 1, 'switching a family off spreads it again', mbc3.join(','));

const norm = ORD.normalizeProfile(JSON.parse(JSON.stringify(prof)));
ok(norm.categories.length === ORD.CATS.length && norm.name === 'test', 'profile survives JSON round trip');

console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
process.exit(fails ? 1 : 0);
