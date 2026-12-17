/* Translation layer: Arabic is the source language of the UI text, English lives here.
   apply(lang) walks the rendered DOM once per render and swaps Arabic text for English.
   Channel names are data, never touched: only UI text nodes and a few attributes are translated. */
(function (root) {
  'use strict';
  var EN = {
    /* header + chrome */
    'فاتح': 'Light', 'غامق': 'Dark', 'تراجع': 'Undo', 'إعادة': 'Redo',
    'تنزيل db.bin': 'Download db.bin', ' — محرر قنوات db15': ' — db15 channel editor',
    'قاعدة الترددات: محدثة': 'Frequency DB updated', 'قاعدة الترددات محدثة:': 'Frequency DB updated:',
    'الملف:': 'File:', 'آخر تعديل على الملف:': 'File modified:', 'الملف': 'File',
    'قاعدة الترددات أقدم من الملف — محتاجة تحديث': 'Frequency DB is older than the file — needs an update',
    'الملف أقدم من قاعدة الترددات': 'File is older than the frequency DB',
    'القاعدة والملف في نفس اليوم': 'DB and file are from the same day',
    'مطابق للأصل بايت ببايت': 'Byte-identical to original', 'بايت مختلف عن الأصل': 'bytes differ from the original',
    'بايت': 'bytes', 'قمر': 'satellites', 'تلفزيون': 'TV', 'راديو': 'Radio', 'تردد': 'TP',
    /* tabs */
    'القنوات': 'Channels', 'الترددات': 'Transponders', 'المقارنة': 'Compare', 'الأقمار': 'Satellites',
    'استيراد وتصدير': 'Import & Export', 'أدوات': 'Tools',
    /* list toolbar */
    'ابحث باسم القناة…': 'Search channel name…', 'ترتيب حسب الفئة': 'Sort by category',
    'حذف المشفرة': 'Remove scrambled', 'حذف المكرر': 'Remove duplicates', 'حذف Test': 'Remove Test',
    'اسم القناة': 'Channel', 'النوع': 'Type', 'التردد': 'Frequency', 'الحالة': 'Status',
    'المفضلة': 'Favourite', 'الشبكة': 'Network', 'القطبية': 'Polarity', 'القمر': 'Satellite',
    'قنوات': 'Channels', 'الموقع': 'Position', 'مفتوحة': 'Free', 'مشفرة': 'Scrambled',
    'محددة': 'selected', 'لفوق': 'Up', 'لتحت': 'Down', 'تثبيت': 'Pin', 'حذف المحدد': 'Delete selected',
    'إلغاء التحديد': 'Clear selection', 'فوق': 'up', 'تحت': 'down', 'حذف': 'delete', 'تثبيت في المكان': 'pin in place',
    'Ctrl لتحديد أكتر من واحدة · Shift لتحديد مدى · أو اسحب الصفوف': 'Ctrl to multi-select · Shift for a range · or drag rows',
    /* summary + compare */
    'ملخص المقارنة': 'Comparison summary', 'ناقص عندك': 'Missing', 'متغير': 'Changed', 'ميت': 'Dead',
    'مكرر': 'Duplicate', 'قاعدة الترددات': 'Frequency DB', 'آخر مقارنة': 'Last compare',
    'مقارنة تردداتك بقاعدة الترددات': 'Your transponders vs the frequency DB', 'موقع': 'positions',
    'المقارنة بتشتغل تلقائي أول ما الملف يتحمل، وأوفلاين على القاعدة المحفوظة — مش بتيجي بيانات من الإنترنت وقت التشغيل.':
      'Comparison runs automatically when a file loads, offline against the bundled database — no data is fetched at runtime.',
    'إعادة المقارنة': 'Compare again', 'ترددات شغالة ومش عندك': "Active transponders you don't have",
    'ترددات في القاعدة ومش عندك': 'In the DB but missing from your file',
    'ترددات اتغيرت': 'Changed transponders', 'ترددات عندك وملهاش خدمات': 'Transponders with no services',
    'ترددات عندك مش في القاعدة — راجعها': 'Your transponders that are not in the DB — review',
    'كل تردداتك معروفة في القاعدة': 'All your transponders are known in the DB',
    'أضف للقاعدة (من ملفك)': 'Add to DB (from your file)',
    'سيبها — القاعدة هي الناقصة': 'Leave it — the DB is what is missing',
    'القرار': 'Decision', 'تعلّم تردداتي المشغولة': 'Learn my active TPs', 'مش في القاعدة': 'Not in DB',
    'راجع يدوي': 'Review manually',
    'قنوات مكررة في ملفك': 'Duplicate channels in your file', 'مفيش ترددات ناقصة': 'No missing transponders',
    'مفيش فروق': 'No differences', 'مفيش ترددات ميتة': 'No dead transponders', 'مفيش قنوات مكررة': 'No duplicate channels',
    'أضف': 'Add', 'صحّح': 'Fix', 'احذف التردد': 'Delete TP', 'احذف الزيادة': 'Remove extras',
    'النظام': 'System', 'خدمات': 'Services', 'عندك': 'Yours', 'الصح': 'Correct', 'الفرق': 'Δ',
    'عدد النسخ': 'Copies', 'قنواتك عليه': 'Your channels', 'نسخة مكررة': 'duplicates',
    /* import / export tab */
    'تصدير': 'Export', 'تنزيل Excel (xlsx)': 'Download Excel (xlsx)', 'تنزيل CSV': 'Download CSV',
    'استيراد من Excel / CSV': 'Import from Excel / CSV', 'دمج ملف قنوات تاني (db.bin)': 'Merge another channel file (db.bin)',
    'الجلسة': 'Session', 'احفظ الجلسة': 'Save session', 'استرجع آخر حفظ': 'Restore last save',
    'امسح المحفوظ': 'Clear saved', 'قالب الترتيب': 'Order template', 'تعديل القالب': 'Edit template',
    'طبّق على الملف': 'Apply to file', 'قالب جديد': 'New template', 'تصدير JSON': 'Export JSON',
    'استيراد JSON': 'Import JSON', 'حذف القالب': 'Delete template', 'شكل الواجهة': 'Appearance',
    'عن الملف': 'About the file', 'إضافة تردد': 'Add transponder', 'إضافة': 'Add',
    'اسم الشبكة': 'Network name', 'التردد MHz': 'Frequency MHz',
    'نزّل القنوات والترددات في ملف إكسل (شيتين)، عدّل براحتك، وارجع استورد. نفس الأعمدة بترجع زي ما هي.':
      'Download channels and transponders as an Excel file (two sheets), edit freely, then import it back. The same columns come back.',
    'اختار الملف أو اسحبه على الصفحة. بنفحص الأعمدة، ونعرض الفروق قبل أي تطبيق.':
      'Pick the file or drop it on the page. Columns are validated and differences shown before anything is applied.',
    'لازم يكون فيه عمود «الاسم» للقنوات، أو «التردد» + «القطبية» للترددات.':
      'It needs an «Name» column for channels, or «Frequency» + «Polarity» for transponders.',
    'افتح ملف db.bin تاني، ونعرض 3 قوايم للقنوات و3 للترددات: موجودة عندك، ناقصة عندك، مكررة — وتختار اللي يتضاف.':
      'Open a second db.bin and get three lists for channels and three for transponders: already yours, missing, duplicate — you choose what gets added.',
    'الحفظ بيحصل تلقائي في متصفحك (localStorage) ومفيش أي رفع لأي سيرفر. مساحة المتصفح محدودة، فبيتحفظ آخر جلسة واحدة.':
      'Saving happens automatically in your browser (localStorage), nothing is uploaded. Browser space is limited, so only the latest session is kept.',
    'حدد القواعد مرة واحدة: ترتيب الفئات، تجميع العائلات (MBC، الحياة، ON…)، فئة الأجنبي، والاستثناءات. القالب بيتحفظ في المتصفح وبيتطبق تلقائي على أي ملف بتفتحه.':
      'Set the rules once: category order, family grouping (MBC, Al Hayah, ON…), the foreign category, and exceptions. The template is stored in your browser and applies automatically to every file you open.',
    'الثيم الفاتح والغامق من الزرار اللي فوق جنب تراجع.': 'Light and dark themes are in the switch at the top next to Undo.',
    'التردد الجديد بيتضاف بنفس شكل السجلات الموجودة، وباقي الحقول بتتنسخ من تردد تاني على نفس القمر.':
      'A new transponder is added in the same shape as existing records; the remaining fields are copied from another transponder on the same satellite.',
    'الملف الناتج متحقق منه على مستوى الملف بس (مطابقة بايت ببايت للأصل قبل أي تعديل). لازم يتجرب على الرسيفر، ومعاك نسخة من الأصل، قبل الاعتماد عليه.':
      'The output file is verified at file level only (byte-identical round trip before any edit). Test it on the receiver, with a copy of the original, before relying on it.',
    'الهيدر': 'Header', 'الأقمار': 'Satellites', 'الترددات ': 'Transponders ',
    /* drop screen */
    'اسحب ملف db.bin هنا': 'Drop a db.bin file here',
    'أو اختار الملف من جهازك. تقدر تسحب كذا ملف مرة واحدة: أول ملف بيتفتح، والباقي بيتضاف كملفات دمج. كل حاجة بتشتغل محليًا: مفيش إنترنت، ومفيش رفع لأي مكان.':
      'Or pick the file from your device. You can drop several files at once: the first opens, the rest are queued for merging. Everything runs locally: no internet, no uploads.',
    'آخر جلسة محفوظة': 'Last saved session', 'استرجع الجلسة': 'Restore session', 'تجاهل': 'Ignore',
    'أفلت الملفات هنا': 'Drop the files here', 'db.bin للفتح أو الدمج · xlsx/csv للاستيراد': 'db.bin to open or merge · xlsx/csv to import',
    'يعمل أوفلاين': 'Works offline', 'مفيش تتبع ولا اتصال بأي سيرفر': 'No tracking, no server calls',
    /* modal chrome */
    'تطبيق': 'Apply', 'إلغاء': 'Cancel', 'إغلاق': 'Close', 'تم': 'Done', 'تحديد / إلغاء الكل': 'Select / clear all',
    'حفظ القالب': 'Save template', 'طبّق الترتيب': 'Apply order', 'طبّق الاستيراد': 'Apply import', 'طبّق الدمج': 'Apply merge',
    'احذف من عندي': 'Delete from mine', 'الاسم': 'Name', 'الصف': 'Row', 'السبب': 'Reason', 'الفئة': 'Category',
    'الترتيب الحالي': 'Current', 'الترتيب المقترح': 'Proposed', 'التغيير': 'Change', 'العدد': 'Count',
    'مطابق': 'Match', 'تحتاج مراجعة': 'Needs review', 'جديد': 'New', 'تعديل': 'Change', 'راجعها': 'Review',
    'ناقصة': 'Missing', 'موجودة': 'Present', 'مكررة': 'Duplicate',
    'لو طبّقت:': 'If applied:', 'بايت هتتغير · الحجم': 'bytes will change · size',
    /* import preview sections */
    'ترددات هتتضاف': 'Transponders to add', 'ترددات هتتعدل': 'Transponders to change',
    'ترددات هتتشال (وكل قنواتها)': 'Transponders to delete (with their channels)',
    'ترددات موجودة ومتطابقة': 'Transponders already matching', 'قنوات هتتضاف': 'Channels to add',
    'ناقصة عندك': 'Missing on your side', 'قنوات هتتعدل': 'Channels to change', 'قنوات هتتشال': 'Channels to delete',
    'صفوف متخطية': 'Skipped rows', 'قنوات موجودة ومتطابقة': 'Channels already matching',
    'مفيش ترددات جديدة': 'No new transponders', 'مفيش ترددات هتتعدل': 'No transponders to change',
    'مفيش حذف': 'Nothing to delete', 'مفيش قنوات جديدة': 'No new channels', 'مفيش تعديلات': 'No changes',
    'مفيش صفوف متخطية': 'No skipped rows', 'إضافة': 'add', 'حذف': 'delete', 'متطابقة': 'matching',
    'تردد موجود في الملف ومطابق للشيت — مش هيتغير.': 'transponders match the sheet and will not change.',
    'قناة موجودة في الملف ومطابقة للشيت — مش هتتغير.': 'channels match the sheet and will not change.',
    /* merge sections */
    'قنوات ناقصة عندك (هتتضاف)': 'Channels missing on your side (will be added)',
    'قنوات موجودة عندك': 'Channels you already have', 'قنوات مكررة': 'Duplicate channels',
    'ترددات ناقصة عندك (هتتضاف)': 'Transponders missing on your side (will be added)',
    'ترددات موجودة عندك': 'Transponders you already have', 'ترددات مكررة': 'Duplicate transponders',
    'تحديثات SR على تردداتك': 'SR updates on your transponders', 'أقمار ناقصة عندك': 'Satellites missing on your side',
    'مفيش قنوات ناقصة — كل قنوات الملف التاني موجودة عندك.': 'No missing channels — you already have every channel in the second file.',
    'مفيش قنوات مشتركة.': 'No shared channels.', 'مفيش تكرار جوه الملف التاني.': 'No duplicates inside the second file.',
    'مفيش ترددات ناقصة.': 'No missing transponders.', 'مفيش ترددات مشتركة.': 'No shared transponders.',
    'مفيش فروق SR.': 'No SR differences.', 'كل الأقمار موجودة.': 'All satellites are present.',
    'الشاشة دي بتقارنه بالملف المفتوح: الموجود عندك، الناقص عندك، والمكرر — للقنوات والترددات.':
      'This compares it with the open file: already yours, missing, and duplicate — for channels and transponders.',
    'الملف التاني فيه': 'The second file has', 'ناقص:': 'Missing:', 'موجود:': 'Present:', 'مكرر:': 'Duplicate:',
    /* order preview */
    'القنوات اللي هتتغير مكانها': 'Channels that will move', 'أول 15 قناة في الترتيب المقترح': 'First 15 channels in the proposed order',
    'الترتيب الحالي مطابق للقالب — مفيش أي تغيير.': 'The current order already matches the template — nothing to change.',
    'القالب بيتطبق تلقائي على أي ملف بتفتحه. راجع الفروق وبعدين طبّق — وفيه تراجع.':
      'The template applies automatically to every file you open. Review the differences, then apply — undo is available.',
    'معاينة الترتيب المقترح قبل التطبيق.': 'Preview of the proposed order before applying.',
    'ترتيب القنوات حسب القالب:': 'Channel order by template:', 'القالب:': 'Template:',
    'قناة هتتغير مكانها': 'channels will move', 'الترتيب مطابق أصلًا': 'Order already matches',
    /* profile editor */
    'القواعد بتتطبق تلقائي على أي ملف بتفتحه. القالب بيتحفظ في المتصفح، وتقدر تصدّره JSON وتشاركه.':
      'Rules apply automatically to every file you open. The template is saved in your browser and can be exported as JSON and shared.',
    'بعد الحفظ تقدر تطبّقه على الملف من زرار «طبّق على الملف».': 'After saving, apply it with the «Apply to file» button.',
    'اسم القالب': 'Template name', 'المفضلة في الأول': 'Favourites first',
    'تجميع العائلات (MBC، الحياة، ON…)': 'Group families (MBC, Al Hayah, ON…)',
    'فئة أجنبي للقنوات الغير عربية': 'Foreign category for non-Arabic channels',
    'الأجنبي قبل الراديو': 'Foreign before radio', 'ترتيب الفئات': 'Category order',
    'الفئة بتغلب اللغة: أجنبي وثائقي يروح وثائقي': 'Category beats language: a foreign documentary stays documentary',
    'العائلات اللي لقيتها في ملفك': 'Families found in your file', 'عائلة': 'families',
    'مفيش عائلات متكررة في الملف الحالي.': 'No repeated families in the current file.',
    'استثناءات: اسم القناة = الفئة': 'Exceptions: channel name = category',
    'لغة القناة: اسم القناة = أجنبي / عربي': 'Channel language: name = foreign / arabic',
    'قنوات في الأول (اسم في كل سطر)': 'Channels first (one name per line)',
    'مفيش قالب محفوظ بعد.': 'No saved template yet.', 'القالب النشط:': 'Active template:',
    'تجميع العائلات مفعّل': 'Family grouping on', 'تجميع العائلات مقفول': 'Family grouping off',
    'في الأول': 'first', 'زي ما هي': 'as is', 'فئة': 'categories',
    /* messages */
    'مفيش قالب محفوظ': 'No saved template', 'اتحفظ القالب': 'Template saved', 'اتحذف القالب': 'Template deleted',
    'مفيش قالب': 'No template', 'اعمل قالب الأول': 'Create a template first',
    'اتحفظت الجلسة': 'Session saved', 'مفيش جلسة محفوظة': 'No saved session', 'اترجعت الجلسة': 'Session restored',
    'اتمسح المحفوظ': 'Saved session cleared', 'مفيش حفظ لسه': 'Nothing saved yet', 'آخر حفظ': 'Last saved',
    'فيه جلسة محفوظة:': 'Saved session:', 'ملف بدون اسم': 'Untitled file',
    'اكتب التردد': 'Enter the frequency', 'مسح الجلسة المحفوظة من المتصفح؟': 'Clear the saved session from the browser?',
    'اتعملت المقارنة من جديد': 'Compared again', 'الترتيب مطابق للقالب:': 'Order already matches the template:',
    'اتطبق الاستيراد': 'Import applied', 'اتطبق الترتيب على': 'Order applied to', 'اتدمج': 'Merged', 'عنصر جديد': 'new items',
    'اتنزل ملف CSV': 'CSV file downloaded', 'معاينة الدمج': 'Preview merge', 'معاينة الاستيراد': 'Preview import',
    'إزالة': 'Remove', 'اتضاف التردد': 'Transponder added', 'اتشال التردد وكل قنواته': 'Transponder and its channels removed',
    'القناة اتفك تثبيتها': 'Channel unpinned', 'القناة اتثبتت في مكانها': 'Channel pinned in place',
    'الاسم مش اتكتب: طويل أو فيه حروف مش مدعومة': 'Name not saved: too long or unsupported characters',
    'مفيش قالب ترتيب — اعمل واحد من تبويب استيراد وتصدير': 'No order template — create one from the Import & Export tab',
    'اتفتح الملف:': 'File opened:', 'افتح ملف db.bin الأول': 'Open a db.bin file first',
    'افتح ملف db.bin الأول، وبعدها استورد ملف الإكسل أو CSV.': 'Open a db.bin file first, then import the Excel/CSV file.',
    'الملفات اتضافت في القائمة — افتح تبويب استيراد وتصدير': 'Files queued — open the Import & Export tab',
    'الملف مفيهوش شيتات.': 'The file has no sheets.', '(فاضي)': '(empty)',
    'ترددات هتتضاف': 'Transponders to add',
    'عن البرنامج': 'About', 'المطوّر': 'Developer', 'الوصف': 'Description', 'الترخيص': 'License',
    'تاريخ الإصدار': 'Release date', 'الريبو': 'Repository', 'الإصدار': 'Version',
    'أداة محلية تقرأ وتعدّل ملف قنوات أجهزة الاستقبال (db15) بدون إنترنت، وبتكتب الملف بنفس الترميز الأصلي بايت ببايت.':
      'A local tool that reads and edits satellite-receiver channel files (db15) offline, writing the file back in its original encoding, byte for byte.',
    'بتنظّم القنوات بالعائلات والفئات، وبتقارن تردداتك بقاعدة ترددات مدمجة، وتستورد وتصدّر إكسل.':
      'It orders channels by family and category, compares your transponders with a bundled database, and imports/exports Excel.',
    'فحص الملف قبل التسليم': 'Verify before delivery', 'افحص الملف': 'Verify file',
    'بيعيد قراءة الملف الناتج ويتأكد من الأعداد والمراجع وسلامة الحقول.': 'Re-reads the output file and checks counts, references and field integrity.',
    'المطابقة بايت ببايت بتثبت إننا مش بنفسد الملف — مش إن الرسيفر هيقبل ملف معدّل. خد نسخة من الأصل قبل أي تجربة، وخلي مسار رجوع.':
      'A byte-exact round trip proves we do not corrupt the file — not that the receiver accepts an edited one. Keep a copy of the original before any test, and keep a way back.'
  };

  /* templated messages: Arabic pattern -> English */
  var RULES = [
    [/^اتشال (\d+) قناة \((.+)\)$/, 'Removed $1 channels ($2)'],
    [/^اتشال (\d+) قناة مكررة$/, 'Removed $1 duplicate channels'],
    [/^اتشال (\d+) نسخة مكررة$/, 'Removed $1 duplicates'],
    [/^اتشال (\d+) قناة$/, 'Removed $1 channels'],
    [/^اتضاف التردد (\d+) (\w+)$/, 'Transponder $1 $2 added'],
    [/^اتثبتت (\d+) قناة$/, 'Pinned $1 channels'],
    [/^اتشالت (\d+) قناة$/, 'Removed $1 channels'],
    [/^حذف (\d+) قناة اسمها «(.+)» من الملف المفتوح\؟$/, 'Delete $1 channel(s) named «$2» from the open file?'],
    [/^حذف (\d+) قناة\؟$/, 'Delete $1 channels?'],
    [/^حذف القالب «(.+)»\؟$/, 'Delete the template «$1»?'],
    [/^حذف التردد (\d+) (\w+) وكل قنواته\؟$/, 'Delete transponder $1 $2 and all its channels?'],
    [/^(\d+) من (\d+)$/, '$1 of $2'],
    [/^(\d+) تردد من (\d+)$/, '$1 of $2 transponders'],
    [/^(\d+) محددة$/, '$1 selected'],
    [/^(\d+) قناة هتتغير مكانها$/, '$1 channels will move'],
    [/^اتطبق الترتيب على ([\d,]+) قناة$/, 'Order applied to $1 channels'],
    [/^اتنزل الملف \(([\d,]+) بايت\)$/, 'File downloaded ($1 bytes)'],
    [/^اتنزل ملف الإكسل \(([\d,]+) قناة\)$/, 'Excel file downloaded ($1 channels)'],
    [/^اتفتح الملف: ([\d,]+) بايت$/, 'File opened: $1 bytes'],
    [/^آخر مقارنة: (.+)$/, 'Last compare: $1'],
    [/^آخر حفظ: (.+)$/, 'Last saved: $1'],
    [/^استيراد من (.+)$/, 'Import from $1'],
    [/^دمج: (.+)$/, 'Merge: $1'],
    [/^ترتيب القنوات حسب القالب: (.+)$/, 'Channel order by template: $1'],
    [/^مش قادر أقرا الملف: (.+)$/, 'Cannot read the file: $1'],
    [/^مش قادر أفتح الملف: (.+)$/, 'Cannot open the file: $1'],
    [/^مش قادر أفتح الملف التاني: (.+)$/, 'Cannot open the second file: $1'],
    [/^مش قادر أحسب الفرق: (.+)$/, 'Cannot compute the difference: $1'],
    [/^مش قادر أحفظ القالب: (.+)$/, 'Cannot save the template: $1'],
    [/^مش قادر أحفظ الجلسة: (.+)$/, 'Cannot save the session: $1'],
    [/^ملف القالب مش JSON صالح: (.+)$/, 'Template file is not valid JSON: $1'],
    [/^الجلسة المحفوظة مش صالحة: (.+)$/, 'Saved session is not valid: $1'],
    [/^اتقري (\d+) شيت(.*)$/, 'Read $1 sheet(s)$2'],
    [/^(\d+) ملف db.bin · (\d+) ملف بيانات في القائمة$/, '$1 db.bin files · $2 data files queued'],
    [/^(\d+) قناة موجودة في الملف ومطابقة للشيت — مش هتتغير\.$/, '$1 channels match the sheet and will not change.'],
    [/^(\d+) تردد موجود في الملف ومطابق للشيت — مش هيتغير\.$/, '$1 transponders match the sheet and will not change.'],
    [/^و ([\d,]+) صف كمان مش معروضين — كلهم داخلين في الحساب\.$/, 'and $1 more rows not shown — all included in the numbers.'],
    [/^لو طبّقت: ([\d,]+) بايت هتتغير · الحجم ([\d,]+) بايت \((.+)\)$/, 'If applied: $1 bytes will change · size $2 bytes ($3)'],
    [/^(\d+) قناة هتتغير مكانها$/, '$1 channels will move']
  ];


  /* phrases that appear glued to numbers or symbols: longest first */
  var SUBST = [
    ['قاعدة الترددات: محدثة', 'Frequency DB updated'], ['قاعدة الترددات محدثة:', 'Frequency DB updated:'],
    ['آخر تعديل على الملف:', 'File modified:'], ['قاعدة الترددات:', 'Frequency DB:'], ['آخر مقارنة:', 'Last compare:'],
    ['إعادة المقارنة', 'Compare again'], ['محرر قنوات db15', 'db15 channel editor'],
    ['نسخة مكررة', 'duplicates'], ['عنصر جديد', 'new items'], ['حذف المحدد', 'Delete selected'],
    ['قنوات موجودة ومتطابقة', 'Channels already matching'],
    ['تلفزيون', 'TV'], ['راديو', 'Radio'], ['تردد', 'TP'], ['قمر', 'satellites'], ['بايت', 'bytes'],
    ['محددة', 'selected'], ['موقع', 'positions'], ['قناة', 'channels'], ['شيت', 'sheets'],
    ['فئة', 'categories'], ['عائلة', 'families'], ['الملف:', 'File:'],
    ['لفوق', 'Up'], ['لتحت', 'Down'], ['تثبيت', 'Pin'], ['تراجع', 'Undo'], ['إعادة', 'Redo']
  ].sort(function (a, b) { return b[0].length - a[0].length; });

  var lang = 'ar';
  function setLang(l) { lang = l === 'en' ? 'en' : 'ar'; }
  function getLang() { return lang; }

  var AR = /[\u0600-\u06FF]/;
  function tr(text) {
    if (lang !== 'en' || !text) return null;
    var key = text.trim();
    if (!key || !AR.test(key)) return null;
    if (Object.prototype.hasOwnProperty.call(EN, key)) {
      return text.replace(key, EN[key]);
    }
    for (var i = 0; i < RULES.length; i++) {
      var m = RULES[i][0].exec(key);
      if (m) {
        var out = RULES[i][1];
        for (var j = m.length - 1; j >= 1; j--) out = out.split('$' + j).join(m[j]);
        return text.replace(key, out);
      }
    }
    var s2 = key, hit = false;
    for (var k = 0; k < SUBST.length; k++) {
      if (s2.indexOf(SUBST[k][0]) >= 0) { s2 = s2.split(SUBST[k][0]).join(SUBST[k][1]); hit = true; }
    }
    if (hit) return text.replace(key, s2);
    return null;
  }

  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1 };
  function walk(node) {
    if (!node) return;
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n.nodeType === 3) {
        if (n.__ar === undefined) n.__ar = n.nodeValue;
        var out = tr(n.__ar);
        if (out !== null && n.nodeValue !== out) n.nodeValue = out;
      } else if (n.nodeType === 1 && !SKIP[n.tagName]) {
        walk(n);
      }
    }
  }
  function attrs(rootEl) {
    var list = (rootEl || document).querySelectorAll('[title],[placeholder]');
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      ['title', 'placeholder'].forEach(function (a) {
        if (!e.hasAttribute(a)) return;
        var key = '__' + a;
        if (e[key] === undefined) e[key] = e.getAttribute(a);
        var out = tr(e[key]);
        if (out !== null) e.setAttribute(a, out);
      });
    }
  }
  function apply(rootEl) {
    if (lang !== 'en') {
      /* restore Arabic if a previous pass translated */
      var all = (rootEl || document.body).querySelectorAll('*');
      for (var i = 0; i < all.length; i++) {
        var e = all[i];
        ['title', 'placeholder'].forEach(function (a) { if (e['__' + a] !== undefined) e.setAttribute(a, e['__' + a]); });
      }
      restoreText(rootEl || document.body);
      return;
    }
    walk(rootEl || document.body);
    attrs(rootEl || document.body);
  }
  function restoreText(node) {
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n.nodeType === 3) { if (n.__ar !== undefined) n.nodeValue = n.__ar; }
      else if (n.nodeType === 1 && !SKIP[n.tagName]) restoreText(n);
    }
  }

  var api = { apply: apply, setLang: setLang, getLang: getLang, tr: tr, EN: EN };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.I18N = api;
})(typeof self !== 'undefined' ? self : this);
