/* Node tests for the data layer: xlsx/csv round trip, import plans, merge plans. */
const fs = require('fs');
const path = require('path');
const DB15 = require('./db.js');
const DATA = require('./data.js');

let fails = 0;
function ok(cond, label, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra !== undefined ? '  [' + extra + ']' : ''));
  if (!cond) fails++;
}

(async function () {
  const file = process.argv[2] || '/downloads/db-d1c9940c-0889eb7c.bin';
  const buf = new Uint8Array(fs.readFileSync(file));
  const db = DB15.parse(buf);
  console.log('== base:', db.sats.length, 'sats,', db.tps.length, 'tps,', db.tv.length + db.radio.length, 'channels');

  /* --- 1. xlsx write + read back --- */
  const chRows = DATA.channelRows(db), tpRows = DATA.tpRows(db);
  const xlsx = DATA.buildXlsx([
    { name: 'القنوات', widths: DATA.CH_WIDTHS, rows: chRows },
    { name: 'الترددات', widths: DATA.TP_WIDTHS, rows: tpRows }
  ]);
  fs.writeFileSync('/tmp/export_test.xlsx', xlsx);
  console.log('xlsx bytes:', xlsx.length);

  const sheets = await DATA.readXlsx(xlsx);
  ok(sheets.length === 2, 'xlsx: sheet count 2', sheets.map(s => s.name).join(','));
  ok(sheets[0].name === 'القنوات' && sheets[1].name === 'الترددات', 'xlsx: sheet names keep Arabic');
  ok(sheets[0].rows.length === chRows.length, 'xlsx: channel row count matches', sheets[0].rows.length + '/' + chRows.length);
  ok(sheets[1].rows.length === tpRows.length, 'xlsx: tp row count matches', sheets[1].rows.length + '/' + tpRows.length);
  const back = sheets[0].rows;
  let cellDiff = 0;
  for (let r = 0; r < chRows.length; r++)
    for (let c = 0; c < chRows[r].length; c++) {
      const a = chRows[r][c] === '' || chRows[r][c] == null ? '' : String(chRows[r][c]);
      const b = back[r] && back[r][c] != null ? String(back[r][c]) : '';
      if (a !== b) { cellDiff++; if (cellDiff < 4) console.log('   diff r' + (r + 1) + 'c' + (c + 1), JSON.stringify(a), '!=', JSON.stringify(b)); }
    }
  ok(cellDiff === 0, 'xlsx: every cell reads back identical', cellDiff + ' diffs');
  ok(back[0][2] === 'الاسم' && back[0][1] === 'النوع', 'xlsx: header row intact');

  /* --- 2. csv round trip --- */
  const csv = DATA.buildCsv(chRows);
  const csvRows = DATA.parseCsv(csv);
  ok(csvRows.length === chRows.length, 'csv: row count', csvRows.length + '/' + chRows.length);
  let cDiff = 0;
  for (let r = 0; r < chRows.length; r++)
    for (let c = 0; c < chRows[r].length; c++) {
      const a = chRows[r][c] === '' || chRows[r][c] == null ? '' : String(chRows[r][c]);
      if (a !== String(csvRows[r][c] ?? '')) cDiff++;
    }
  ok(cDiff === 0, 'csv: every cell identical', cDiff + ' diffs');
  ok(csv.charCodeAt(0) === 0xFEFF, 'csv: starts with BOM (Excel reads Arabic)');
  ok(DATA.parseCsv('a;b;c\n1;2;3\n').length === 2, 'csv: semicolon delimiter detected');

  /* --- 3. import with no edits changes nothing --- */
  let plan = DATA.planChannelImport(db, chRows.map(r => r.slice()));
  ok(plan.missing.length === 0, 'import: required columns found', plan.found.join(','));
  ok(plan.total === chRows.length - 1, 'import: rows read', plan.total);
  ok(plan.changes.length === 0 && plan.adds.length === 0 && plan.deletes.length === 0 && plan.skipped.length === 0,
    'import: unchanged export produces zero changes',
    'chg ' + plan.changes.length + ' add ' + plan.adds.length + ' del ' + plan.deletes.length + ' skip ' + plan.skipped.length);

  /* --- 4. rename one channel through the sheet --- */
  const edited = chRows.map(r => r.slice());
  const before = DB15.build(db);
  edited[3][2] = 'قناة تجربة';
  plan = DATA.planChannelImport(db, edited);
  ok(plan.changes.length === 1 && plan.changes[0].changes[0].field === 'name', 'import: one rename detected');
  DATA.applyChannelImport(db, plan);
  ok(db.tv.concat(db.radio).some(c => c.name === 'قناة تجربة'), 'import: rename applied');
  ok(db.tv.length + db.radio.length === DB15.parse(DB15.build(db)).tv.length + DB15.parse(DB15.build(db)).radio.length, 'import: file still parses after rename');

  /* --- 5. bad name is refused, not silently mangled --- */
  const bad = chRows.map(r => r.slice());
  bad[4][2] = 'اسم طويل جدا جدا جدا جدا جدا جدا جدا جدا جدا جدا جدا جدا جدا';
  plan = DATA.planChannelImport(db, bad);
  ok(plan.skipped.length === 1, 'import: over-long name goes to skipped with a reason', plan.skipped[0] && plan.skipped[0].reason);

  /* --- 6. add and delete rows --- */
  const addRows = chRows.map(r => r.slice());
  const tp0 = db.tps[0];
  addRows.push(['', 'تلفزيون', 'قناة مضافة', tp0.freq, tp0.pol, tp0.sr, 4321, 1, 2, '', 'لا', '', '']);
  plan = DATA.planChannelImport(db, addRows);
  ok(plan.adds.length === 1, 'import: new channel row recognised');
  const n0 = db.tv.length;
  DATA.applyChannelImport(db, plan);
  ok(db.tv.length === n0 + 1, 'import: channel appended', db.tv.length + ' vs ' + n0);
  const added = db.tv[db.tv.length - 1];
  ok(added.name === 'قناة مضافة' && added.sid === 4321 && added.tpIdx === 0, 'import: new channel fields set',
    added.name + '/' + added.sid + '/' + added.tpIdx);

  const delRows = chRows.map(r => r.slice());
  delRows[5][11] = 'نعم';
  plan = DATA.planChannelImport(db, delRows);
  ok(plan.deletes.length === 1, 'import: delete flag recognised');
  const n1 = db.tv.length + db.radio.length;
  DATA.applyChannelImport(db, plan);
  ok(db.tv.length + db.radio.length === n1 - 1, 'import: channel deleted');

  /* --- 7. transponder sheet --- */
  const tpEdited = tpRows.map(r => r.slice());
  tpEdited[2][4] = 30000;
  plan = DATA.planTpImport(db, tpEdited);
  ok(plan.changes.length === 1 && plan.changes[0].changes[0].field === 'sr', 'tp import: SR change detected');
  DATA.applyTpImport(db, plan);
  ok(db.tps[1].sr === 30000, 'tp import: SR applied', db.tps[1].sr);

  const tpAdd = tpRows.map(r => r.slice());
  const usedFq = new Set(db.tps.map(t => t.freq + t.pol));
  let freeFq = 12699;
  while (usedFq.has(freeFq + 'V')) freeFq -= 1;
  tpAdd.push(['', 'شبكة جديدة', freeFq, 'V', 27500, '', '7W', 0, '', '']);
  plan = DATA.planTpImport(db, tpAdd);
  ok(plan.adds.length === 1 && plan.adds[0].satIdx === 0, 'tp import: new transponder resolved to 7W', JSON.stringify(plan.adds[0] || plan.skipped));
  const t0 = db.tps.length;
  DATA.applyTpImport(db, plan);
  ok(db.tps.length === t0 + 1, 'tp import: transponder appended');

  /* --- 8. merge with itself: everything is present, nothing added --- */
  const db2 = DB15.parse(buf);
  let mp = DATA.planMerge(db2, DB15.parse(buf));
  ok(mp.sats.missing.length === 0 && mp.tps.missing.length === 0 && mp.channels.missing.length === 0,
    'merge: same file adds nothing', JSON.stringify({ s: mp.sats.missing.length, t: mp.tps.missing.length, c: mp.channels.missing.length }));
  ok(mp.channels.present.length === db2.tv.length + db2.radio.length,
    'merge: every channel listed as present', mp.channels.present.length);
  ok(mp.channels.dup.length === 0 && mp.tps.dup.length === 0, 'merge: no duplicates with itself');

  /* --- 9. merge with an edited copy --- */
  const other = DB15.parse(buf);
  other.tv[7].name = 'قناة من ملف تاني';
  const db3 = DB15.parse(buf);
  mp = DATA.planMerge(db3, other);
  ok(mp.channels.missing.length === 1, 'merge: renamed channel listed as missing', mp.channels.missing.length);
  ok(mp.channels.present.length === db3.tv.length + db3.radio.length - 1, 'merge: the rest listed as present', mp.channels.present.length);
  const before3 = db3.tv.length;
  DATA.applyMerge(db3, mp);
  ok(db3.tv.length === before3 + 1, 'merge: channel appended');
  ok(DB15.parse(DB15.build(db3)).tv.length === db3.tv.length, 'merge: merged file parses back');
  const mergedTp = db3.tps[db3.tv[db3.tv.length - 1].tpIdx], srcTp = other.tps[other.tv[7].tpIdx];
  ok(mergedTp && mergedTp.freq === srcTp.freq && mergedTp.pol === srcTp.pol, 'merge: channel still points at the same frequency');

  /* --- 9b. unchecking a row keeps it out --- */
  const other2 = DB15.parse(buf);
  other2.tv[9].name = 'قناة متجاهلة';
  other2.tv[10].name = 'قناة مقبولة';
  const db4 = DB15.parse(buf);
  const mp2 = DATA.planMerge(db4, other2);
  mp2.channels.missing.forEach(x => { if (x.name === 'قناة متجاهلة') x.apply = false; });
  const n4 = db4.tv.length;
  DATA.applyMerge(db4, mp2);
  ok(db4.tv.length === n4 + 1 && !db4.tv.some(c => c.name === 'قناة متجاهلة'), 'merge: ignored row is skipped', db4.tv.length - n4);

  /* --- 10. clean file round trip --- */
  if (fs.existsSync(__dirname + '/db_clean.bin')) {
    const cb = new Uint8Array(fs.readFileSync(__dirname + '/db_clean.bin'));
    const cdb = DB15.parse(cb);
    const again = DB15.build(cdb);
    let d = 0; for (let i = 0; i < Math.max(again.length, cb.length); i++) if (again[i] !== cb[i]) d++;
    ok(d === 0, 'clean file: rebuild is byte identical', d + ' diffs');
    const p2 = DATA.planChannelImport(cdb, DATA.channelRows(cdb));
    ok(p2.changes.length === 0 && p2.adds.length === 0 && p2.skipped.length === 0, 'clean file: export/import is a no-op');
  }

  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(2); });
