# DB15 Channel Studio

**DB15 Channel Studio** — محرر قنوات أجهزة الاستقبال (ملفات db15) يعمل محليًا بدون إنترنت.

أداة محلية تقرأ وتعدّل ملف قنوات أجهزة الاستقبال (db15) بدون إنترنت، وبتكتب الملف بنفس الترميز الأصلي بايت ببايت.
بتنظّم القنوات بالعائلات والفئات، وبتقارن تردداتك بقاعدة ترددات مدمجة، وتستورد وتصدّر إكسل.

**المطوّر:** محمد عاطف — [ateflaw.com](https://ateflaw.com) · [ahkam.app](https://ahkam.app)
**الترخيص:** MIT · **الإصدار:** 1.0.0 · **التاريخ:** 2026-12-17

---

**DB15 Channel Studio** — a local, offline editor for satellite-receiver channel files (db15).

A local tool that reads and edits satellite-receiver channel files (db15) offline, writing the file back in its
original encoding, byte for byte. It orders channels by family and category, compares your transponders with a
bundled database, and imports/exports Excel.

**Developer:** Mohamed Atef — [ateflaw.com](https://ateflaw.com) · [ahkam.app](https://ahkam.app)
**License:** MIT · **Version:** 1.0.0 · **Date:** 2026-12-17

---

# Sunplus Channel Studio

محرر قنوات لرسيفرات Sunplus DK (ملفات `*_db.bin` بهيدر `db15`). بيشتغل أوفلاين بالكامل:
صفحة واحدة + محرّك ملف واحد، ومن غير أي اتصال بالإنترنت.

**A single-page, offline editor for Sunplus DK channel databases (`db15`).**

---

## What it does

- Opens the receiver's `*_db.bin` (92 / 96 / 100-byte channel records) and writes it back **byte for byte**.
- Channels: rename, reorder, delete, search, favourite group, scrambled flag.
- Transponders: edit frequency / symbol rate, delete a transponder with its channels, add a new one.
- Satellites: list with position and LNB.
- Clean-up buttons: remove scrambled, duplicates, and `Test` placeholders.
- Sort by category (religious, news, Egyptian, sport, drama, movies, kids, documentary, general, music, radio).
- **Compare my transponders**: offline comparison against a shipped frequency database
  (missing / changed / dead), with one-click "add" and "fix".
- Undo / redo, and a live counter of how many bytes differ from the file you opened.

## Safety

The writer is verified at **file level only**: opening and re-saving an untouched database
produces an identical file (0 bytes differ). Every unknown field is kept in the record's raw
bytes and written back untouched. Loading a database onto a receiver is always the user's step:
keep a copy of the original file before writing anything to the box.

## Database format

| Part | Size | Fields |
| --- | --- | --- |
| Header | 24 | `db15`, word, transponder count, TV count, radio count, satellite count |
| Satellite | 36 | flags (bit `0x10` = west), name[20], position, LNB low, LNB high, options |
| Transponder | 36 | name[16], frequency, symbol rate, satellite index, transponder id, polarization (0=V, 1=H) |
| Channel | 92 / 96 / 100 | flags, kind (1 TV, 2 radio), name[42], transponder index, SID, TSID, ONID, favourite group, service flags (`0x10` = scrambled), definition, video PID, stream types, audio PIDs, PCR, PMT |

## Frequency database

`tools/freqdb.json` ships with the app, so the comparison works with no internet.
It is built from LyngSat pages; every position in the file records its source URL and the pull
date, and the date is shown in the app. The app never scrapes LyngSat at runtime: their pages are
HTML with no API, and runtime scraping would be fragile and could get blocked.

Refresh it manually and review the diff before committing:

```bash
node scripts/refresh-freqdb.js     # needs internet, writes tools/freqdb.json
git diff tools/freqdb.json
```

## Build

```bash
# single-file page (tools/*.js -> app/index.html)
cd tools && node build_page.js

# windows exe (WebView2 wrapper, self-contained, single file)
dotnet publish src/ChannelStudio.Desktop/ChannelStudio.Desktop.csproj -c Release -r win-x64 -o dist
```

`dist/SunplusChannelStudio.exe` is a self-contained win-x64 single file. It uses the WebView2
runtime that ships with Windows 10/11 (Edge). The page is embedded in the exe and written to
`%LOCALAPPDATA%\SunplusChannelStudio\index.html` at start-up; downloads go to the user's
`Downloads` folder.

CI: `.github/workflows/build.yml` builds the page, runs the self-test, publishes the exe on
`windows-latest`, and uploads it as an artifact. A GitHub Release is created only when a `v*`
tag is pushed.

## Tests

```bash
cd tools
node selftest.js            # synthetic database, no sample needed
node test.js /path/db.bin   # round-trip + edit tests against a real file
```

## License

MIT.

## Features

- **Byte-exact writer.** `db.js` parses the db15 file and writes it back byte-for-byte; unknown bytes stay in each record's raw buffer. `tools/test.js` asserts a 0-byte diff on a real 124,940-byte file.
- **Channels** reorder (drag, multi-select, move up/down, pin in place), rename, delete, add transponder, remove scrambled / duplicate / test channels.
- **Order templates** (`order.js`): category order, family grouping (MBC, Al Hayah, ON, CBC, beIN, …), HD-before-SD inside each category and family, a foreign category, per-channel exceptions, stored in `localStorage` and exportable as JSON. Applied automatically when a file opens, always behind a preview.
- **Compare** against a bundled frequency database (`tools/freqdb.json`, generated from LyngSat by `scripts/refresh-freqdb.js`): missing / changed / dead transponders and duplicate channels, with the DB pull date shown in the header.
- **Excel/CSV** export and import (`data.js`): channels and transponders, column validation, per-row preview and a live byte-delta before applying. XLSX is read and written without any library (zip + sheet XML).
- **Merge** a second `db.bin`: three explicit lists for channels and for transponders (already yours / missing / duplicate).
- **Session** save and restore in `localStorage`.
- **Arabic and English UI** (`i18n.js`), RTL/LTR, light and dark themes, two accent directions. Channel names are never translated.
