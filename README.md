<p align="center">
  <img src="icon.png" width="128" alt="DB15 Channel Studio">
</p>

<h1 align="center">DB15 Channel Studio</h1>

<p align="center">
  <b>محرر قنوات أجهزة الاستقبال (ملفات db15) — يعمل محليًا بدون إنترنت</b><br>
  <sub>Offline editor for satellite-receiver channel files (db15)</sub>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.0.1-2563eb">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-0f9d6e">
  <img alt="platform" src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0f1c2e">
  <img alt="offline" src="https://img.shields.io/badge/works-offline-7c3aed">
</p>

---

## عن الأداة

أداة سطح مكتب تقرأ ملف قنوات الرسيفر (`db.bin` بصيغة **db15**)، تعرض كل الأقمار والترددات والقنوات،
تعدّلها وترتّبها، وتكتب الملف من جديد **بنفس الترميز الأصلي بايت ببايت** — بدون إنترنت وبدون رفع أي بيانات.

الملف الأصلي هو المرجع: أي بايت مش معروف بيتنقل زي ما هو، والكتابة بتتأكد بمطابقة كاملة مع الأصل قبل أي تعديل.

## صور

| القنوات (ثيم غامق) | المقارنة |
|---|---|
| ![channels](channels.png) | ![compare](compare.png) |

| قاعدة الترددات | أدوات وفحص الملف |
|---|---|
| ![freqdb](freqdb.png) | ![tools](tools.png) |

## المميزات

- 🧩 **قراءة وكتابة دقيقة** — إعادة كتابة الملف مطابقة 100% للأصل (0 بايت مختلف على ملف 124,940 بايت).
- 🗂 **ترتيب ذكي بالقالب** — فئات، تجميع العائلات (MBC، الحياة، ON، CBC، beIN…)، HD قبل SD، فئة أجنبي، واستثناءات.
- ✋ **ترتيب يدوي حر** — تحديد متعدد، سحب وإفلات، تثبيت قناة في مكانها.
- 📡 **مقارنة تلقائية** — ناقص / متغير / ميت / مكرر مقابل قاعدة ترددات مدمجة، مع مصدر كل رقم وتاريخ سحبه.
- 📊 **إكسل و CSV** — تصدير، تعديل بالجملة، واستيراد مع فحص الأعمدة ومعاينة الفروق قبل التطبيق.
- 🔀 **دمج ملفات** — افتح ملف db.bin تاني واعرض 3 قوايم للقنوات و3 للترددات: موجود / ناقص / مكرر.
- 🌗 **ثيم فاتح وغامق** واتجاهين للون، **عربي وإنجليزي** (RTL/LTR)، وأسماء القنوات لا تُترجم.
- 💾 **حفظ الجلسة** تلقائيًا في المتصفح، وعدّاد بايتات لكل اسم قناة.

## التحميل والتثبيت

نزّل من صفحة **Releases**:

| الملف | الاستخدام |
|---|---|
| `DB15ChannelStudio-Setup-1.0.1.exe` | مثبّت: Program Files، اختصار سطح المكتب وقائمة ابدأ، إزالة من Add/Remove Programs |
| `DB15ChannelStudio.exe` | نسخة portable بدون تثبيت |
| `SHA256SUMS.txt` | بصمات SHA-256 للملفين |

> يتطلب Windows 10/11 (64-bit). لا يحتاج .NET ولا WebView2 تثبيتًا إضافيًا.

## قبل / بعد التنظيف

| | قنوات | ترددات | الحجم |
|---|---|---|---|
| الملف الأصلي | 610 | 1,859 | 124,940 بايت |
| بعد التنظيف والترتيب | 474 | 1,862 | 112,536 بايت |

> التحقق على مستوى الملف فقط. جرّب على الرسيفر ومعك نسخة من الأصل.

## بنية المشروع

```
index.html                  الأداة كاملة (صفحة واحدة، بدون أي ملفات خارجية)
app.ico                     أيقونة التطبيق (7 مقاسات)
src/DB15ChannelStudio/      غلاف سطح المكتب (WinForms + WebView2)
installer/setup.iss         سكربت مثبّت Inno Setup
tools.zip                   سورس المحرك + قاعدة الترددات + الاختبارات
.github/workflows/build.yml بناء الـexe والمثبّت وإصدار Release على tag
```

## التشغيل من السورس

```bash
unzip tools.zip -d tools && cd tools
node build_page.js      # يبني index.html
node selftest.js        # اختبارات
```
ثم افتح `index.html` في المتصفح — أو شغّل `dotnet run --project src/DB15ChannelStudio`.

## الترخيص

MIT — راجع [LICENSE](LICENSE).

## التواصل

**محمد عاطف** · [ateflaw.com](https://ateflaw.com) · [ahkam.app](https://ahkam.app)

---

<details>
<summary><b>English</b></summary>

**DB15 Channel Studio** is a local, offline editor for satellite-receiver channel files (`db.bin`, db15 format).
It lists satellites, transponders and channels, lets you rename, reorder, delete and merge them, and writes the file
back in its original encoding **byte for byte** — no internet, no uploads.

- Byte-exact round trip (0 bytes differ on a 124,940-byte file).
- Order templates: categories, channel families (MBC, Al Hayah, ON, CBC, beIN…), HD before SD, a foreign category, per-channel exceptions.
- Automatic comparison against a bundled frequency database (missing / changed / dead / duplicate) with source and pull date.
- Excel/CSV export-import with column validation and a preview before applying.
- Merge a second `db.bin` with three explicit lists for channels and transponders.
- Light/dark themes, Arabic and English UI (RTL/LTR), session restore.

Download the installer or the portable exe from **Releases** (Windows 10/11 x64).
License: MIT. Developer: Mohamed Atef — [ateflaw.com](https://ateflaw.com) · [ahkam.app](https://ahkam.app).

</details>
