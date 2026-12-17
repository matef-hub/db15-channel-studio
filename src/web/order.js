/* Ordering engine: categories, channel families, language, and order profiles.
   Pure functions, no DOM. Loaded before app.js in the page and used by the tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ORD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* الترتيب المعتمد: دين ← مصري ← دراما ← أفلام ← وثائقي ← منوعات ← أجنبي ← أخبار ← رياضة ← أطفال ← موسيقى ← راديو */
  var CATS = ['قرآن ودين', 'قنوات مصرية', 'دراما ومسلسلات', 'أفلام', 'وثائقي', 'منوعات/أخرى', 'أجنبي', 'أخبار', 'رياضة', 'أطفال', 'موسيقى وترفيه', 'راديو'];

  function norm(s) {
    return String(s == null ? '' : s).trim().toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[()\[\]:؟?*#]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function key(s) { return norm(s).replace(/[^a-z0-9\u0600-\u06FF]+/g, ''); }

  /* ---------- categories ---------- */
  var RULES = [
    ['قرآن ودين', /\b(quran|qur|holly|holy|sunnah|sunna|resala|risala|islam|islamic|dawa|dawah|ikhlas|ihsan|bible|church|aghapy|sat7|sat 7|noursat|karma|iman|haqq|sharia|mecca|madinah|haramain|zikr|azhar|azhari|fatwa|huda|manar|rahma|atheer|ateer|mishkat|nida|taqwa|rawhaniat|quds|masjid|hajj|bachaer|almahriah|mahdi|hussein|husseiniya|rawda|kawthar|sout al islam|sout alislam)\b/],
    ['أخبار', /\b(news|akhbar|ekhbar|ekhbariya|hadath|jazeera|arabiya|bbc|cnn|france 24|dw|rt|cnbc|alalam|mayadeen|press tv|trt|cgtn|i24|ghad|extra|qahera news|youm|alarab|nhk|bloomberg|cn arabia|asharq|mubasher|alekhbariya|alhurra|euronews)\b/],
    ['رياضة', /\b(sport|sports|kass|ahly|zamalek|ssc|beout|elheddaf|sport plus|ad sport|dubai sport|ksa sport|kuwait sport|iraqia sport|jordan sport)\b/],
    ['أفلام', /\b(cinema|movies|movie|aflam|film|films|cima|oscar|cine)\b/],
    ['دراما ومسلسلات', /\b(drama|mosalsalat|moslslat|hekayat|hekayh|hikayh|series|zaman|classic|thikrayat)\b/],
    ['أطفال', /\b(kids|kid|cartoon|toon|toons|nick|disney|spacetoon|majid|baraem|jeem|toyor|baby|coco|4kids|junior|moonbug)\b/],
    ['وثائقي', /\b(documentary|discovery|nat\s?geo|natgeo|national geographic|history|wathaeqya|docu)\b/],
    ['موسيقى وترفيه', /\b(music|mazzika|nogoum|tarab|clip|mega|hits|fm|muzik|mtv|8ball|wanasah|tarabiyat)\b/],
    ['قنوات مصرية', /\b(masr|misr|nile|cbc|dmc|nahar|sada|kahera|maspero|ten|mehwar|shams|panorama|oula|thanya|qanaat|egypt|egyptian|masriya|masryia|alnas|alhayah|elmehwar|cairo|masrawya|assema|alkahera|on e|on drama|on sport|ontime)\b/]
  ];
  var OVERRIDE = { 'mbc 1': 'منوعات/أخرى', 'mbc 2': 'أفلام', 'mbc 3': 'أطفال', 'mbc 4': 'منوعات/أخرى', 'mbc action': 'أفلام', 'mbc drama': 'دراما ومسلسلات', 'mbc masr': 'قنوات مصرية', 'mbc masr 2': 'قنوات مصرية', 'mbc masr hd': 'قنوات مصرية', 'mbc bollywood': 'أفلام', 'mbc 5': 'أفلام' };
  function categoryOf(c) {
    if (c.isRadio) return 'راديو';
    var n = ' ' + String(c.name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    for (var k in OVERRIDE) if (n.indexOf(' ' + k + ' ') >= 0) return OVERRIDE[k];
    for (var i = 0; i < RULES.length; i++) if (RULES[i][1].test(n)) return RULES[i][0];
    return 'منوعات/أخرى';
  }

  /* ---------- families ---------- */
  var FAMILIES = [
    ['mbc', 'MBC', /\bmbc\b/],
    ['hayah', 'الحياة', /\b(al\s?hayat?|hayat|alhayat?|al hayah)\b/],
    ['on', 'ON', /\b(on e|on drama|on sport|ontime|on tv|on\b)/],
    ['cbc', 'CBC', /\bcbc\b/],
    ['dmc', 'DMC', /\bdmc\b/],
    ['nahar', 'النهار', /\b(al\s?nahar|nahar)\b/],
    ['dream', 'دريم', /\bdream\b/],
    ['rotana', 'روتانا', /\brotana\b/],
    ['bein', 'beIN', /\bbe\s?in\b/],
    ['ssc', 'SSC', /\bssc\b/],
    ['osn', 'OSN', /\bosn\b/],
    ['dubai', 'دبي', /\bdubai\b/],
    ['ad', 'أبوظبي', /\b(ad sport|ad drama|abu\s?dhabi|ad\b)/],
    ['sky', 'Sky', /\bsky\b/],
    ['nile', 'نايل', /\bnile\b/],
    ['masr', 'مصر', /\b(masr|misr)\b/],
    ['alwan', 'ألوان', /\balwan\b/],
    ['sada', 'صدى', /\b(sada|sada el balad)\b/],
    ['ten', 'TEN', /\bten\b/],
    ['mehwar', 'المحور', /\b(mehwar|elmehwar)\b/],
    ['qana', 'قناة', /\b(qanaat|qanat)\b/]
  ];
  var STOP = ['tv', 'hd', 'sd', 'uhd', 'live', 'channel', 'ch', 'arabic', 'ar', 'the', 'al', 'el', 'new', 'plus', 'one', 'two', 'test', 'radio', 'fm', 'tv1'];

  function familyOf(name) {
    var n = ' ' + norm(name).replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ') + ' ';
    for (var i = 0; i < FAMILIES.length; i++) if (FAMILIES[i][2].test(n)) return { key: FAMILIES[i][0], label: FAMILIES[i][1] };
    return null;
  }
  /* quality: 3 = UHD/4K, 2 = FHD, 1 = HD, 0 = SD/unknown */
  function qualityOf(name) {
    var n = ' ' + norm(name).replace(/[^a-z0-9]+/g, ' ') + ' ';
    if (/\b(uhd|4k)\b/.test(n)) return 3;
    if (/\bfhd\b/.test(n) || /\bfull hd\b/.test(n)) return 2;
    if (/\bhd\b/.test(n)) return 1;
    return 0;
  }
  function baseName(name) { return norm(name).replace(/\b(uhd|4k|fhd|hd|sd)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
  var VARIANTS = { drama: 10, cinema: 20, movie: 21, movies: 21, aflam: 21, action: 30, series: 40, mosalsalat: 40, masr: 45, max: 50, bollywood: 60, kids: 70, sport: 80, news: 90, music: 100 };
  function variantSort(a, b, fam) {
    function v(name) {
      var n = ' ' + norm(name).replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ') + ' ';
      var num = /\b(\d{1,2})\b/.exec(n);
      var rank = 0;
      Object.keys(VARIANTS).forEach(function (w) { if (n.indexOf(' ' + w + ' ') >= 0 && (!rank || VARIANTS[w] < rank)) rank = VARIANTS[w]; });
      return { num: num ? +num[1] : (rank ? 0 : 99), rank: rank };
    }
    var x = v(a.name), y = v(b.name);
    if (x.num !== y.num) return x.num - y.num;
    if (x.rank !== y.rank) return x.rank - y.rank;
    var ab = baseName(a.name), bb = baseName(b.name);
    if (ab !== bb) return ab.localeCompare(bb, 'ar');
    var aq = qualityOf(a.name), bq = qualityOf(b.name);
    if (aq !== bq) return bq - aq;               /* HD before SD */
    return String(a.name).localeCompare(String(b.name), 'ar');
  }

  /* report of every family found in a list: {key,label,count,category,members} */
  function detectFamilies(channels) {
    var out = {};
    channels.forEach(function (c) {
      if (c.isRadio) return;
      var f = familyOf(c.name);
      if (!f) return;
      var g = out[f.key] = out[f.key] || { key: f.key, label: f.label, members: [] };
      g.members.push(c);
    });
    var list = Object.keys(out).map(function (k) {
      var g = out[k];
      g.count = g.members.length;
      g.category = modeCategory(g.members);
      g.members.sort(function (a, b) { return variantSort(a, b, g.key); });
      g.names = g.members.slice(0, 8).map(function (c) { return c.name; });
      return g;
    });
    list = list.filter(function (g) { return g.count >= 2; });
    list.sort(function (a, b) { return b.count - a.count; });
    return list;
  }
  function modeCategory(members) {
    var cnt = {};
    members.forEach(function (c) { var k = categoryOf(c); cnt[k] = (cnt[k] || 0) + 1; });
    var best = null, bn = -1;
    Object.keys(cnt).forEach(function (k) {
      if (cnt[k] > bn || (cnt[k] === bn && CATS.indexOf(k) < CATS.indexOf(best))) { best = k; bn = cnt[k]; }
    });
    return best || 'منوعات/أخرى';
  }

  /* ---------- language ---------- */
  var FOREIGN = /\b(bbc|cnn|dw|france\s?24|euronews|nhk|cgtn|rt|sky news|bloomberg|cnbc|tv5|rai|zdf|ard|jazeera english|al jazeera english|english|turkish|turk|kurdish|kurd|french|german|italian|spanish|africa|europe|usa|fox|abc|nbc|cbs|hbo|discovery|nat geo|national geographic|cartoon network|nickelodeon|mtv|vh1|eurosport|dazn|wwe|fight|box|premier|liga|serie a|bundesliga)\b/;
  function isForeign(name, profile) {
    var ov = (profile && profile.foreign) || {};
    var k = key(name);
    if (ov[k] === true || ov[k] === 'أجنبي' || ov[k] === 'foreign') return true;
    if (ov[k] === false || ov[k] === 'عربي' || ov[k] === 'arabic') return false;
    if (/[\u0600-\u06FF]/.test(name)) return false;
    var n = ' ' + norm(name).replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ') + ' ';
    if (/\barabic\b|\barabiya\b|\barabia\b/.test(n)) return false;
    return FOREIGN.test(n);
  }

  /* ---------- profiles ---------- */
  function blankProfile(name) {
    return { name: name || 'ترتيبي', version: 1, categories: CATS.slice(), favoritesFirst: true,
             radioLast: true, hdFirst: true, groupFamilies: true, families: {}, foreignGroup: true, foreignLast: true,
             pinnedFirst: [], exceptions: {}, foreign: {} };
  }
  function normalizeProfile(p) {
    var b = blankProfile(p && p.name);
    if (!p) return b;
    b.categories = (p.categories && p.categories.length) ? p.categories.slice() : b.categories;
    b.favoritesFirst = p.favoritesFirst !== false;
    b.radioLast = p.radioLast !== false;
    b.groupFamilies = p.groupFamilies !== false;
    b.hdFirst = p.hdFirst !== false;
    b.foreignGroup = p.foreignGroup !== false;
    b.foreignLast = p.foreignLast !== false;
    b.families = (p.families && typeof p.families === 'object') ? p.families : {};
    b.pinnedFirst = Array.isArray(p.pinnedFirst) ? p.pinnedFirst.slice() : [];
    b.exceptions = (p.exceptions && typeof p.exceptions === 'object') ? p.exceptions : {};
    b.foreign = (p.foreign && typeof p.foreign === 'object') ? p.foreign : {};
    return b;
  }

  /* Order one list (tv or radio). Pinned channels keep their exact index. */
  function buildOrder(list, profile, pinned) {
    profile = normalizeProfile(profile);
    pinned = pinned || [];
    var isPinned = {}, free = [];
    list.forEach(function (c, i) { if (pinned.indexOf(c) >= 0) isPinned[i] = 1; else free.push(c); });

    var exc = {};
    Object.keys(profile.exceptions || {}).forEach(function (k) { exc[key(k)] = profile.exceptions[k]; });
    /* category wins over language: a foreign documentary stays documentary.
       Only channels with no content category of their own land in أجنبي. */
    function catOf(c) {
      var e = exc[key(c.name)];
      if (e) return e;
      var cat = categoryOf(c);
      if (profile.foreignGroup && cat === 'منوعات/أخرى' && isForeign(c.name, profile)) return 'أجنبي';
      return cat;
    }

    var fams = {}, famCfg = profile.families || {};
    if (profile.groupFamilies) {
      free.forEach(function (c) {
        var f = familyOf(c.name);
        if (!f) return;
        var cfg = famCfg[f.key];
        if (cfg && cfg.enabled === false) return;
        (fams[f.key] = fams[f.key] || { key: f.key, label: f.label, members: [] }).members.push(c);
      });
    }
    var blocks = [], inBlock = [];
    Object.keys(fams).forEach(function (k) {
      var g = fams[k];
      if (g.members.length < 2) return;
      g.members.sort(function (a, b) { return variantSort(a, b, k); });
      g.members.forEach(function (c) { inBlock.push(c); });
      blocks.push({ type: 'family', key: k, label: g.label, members: g.members, category: modeCategory(g.members),
        foreign: false, order: famCfg[k] && typeof famCfg[k].order === 'number' ? famCfg[k].order : 500 });
    });
    free.forEach(function (c) {
      if (inBlock.indexOf(c) >= 0) return;
      var cat = catOf(c);
      blocks.push({ type: 'single', members: [c], category: cat, foreign: cat === 'أجنبي', label: String(c.name), order: 500 });
    });

    var pinList = (profile.pinnedFirst || []).map(key);
    function sortKeyOf(b) {
      var p = -1;
      b.members.forEach(function (c) { var i = pinList.indexOf(key(c.name)); if (i >= 0 && (p < 0 || i < p)) p = i; });
      var fav = 0;
      if (profile.favoritesFirst) fav = b.members.some(function (c) { return c.fav; }) ? 0 : 1;
      var fo = (profile.foreignGroup && b.foreign && profile.foreignLast) ? 1 : 0;
      var ci = CATS.indexOf(b.category); if (ci < 0) ci = 900;
      var q = 0;
      if (profile.hdFirst) {
        q = b.members.reduce(function (m, c) { return Math.max(m, qualityOf(c.name)); }, 0);
        q = -q;                                   /* higher quality first */
      }
      return { p: p < 0 ? 1 : 0, pi: p < 0 ? 0 : p, fo: fo, fav: fav, ci: ci, ord: b.order, q: q, label: b.label };
    }
    blocks.forEach(function (b) { b.k = sortKeyOf(b); });
    blocks.sort(function (x, y) {
      var a = x.k, b = y.k;
      if (a.p !== b.p) return a.p - b.p;
      if (a.pi !== b.pi) return a.pi - b.pi;
      if (a.fo !== b.fo) return a.fo - b.fo;
      if (a.fav !== b.fav) return a.fav - b.fav;
      if (a.ci !== b.ci) return a.ci - b.ci;
      if (a.ord !== b.ord) return a.ord - b.ord;
      if (a.q !== b.q) return a.q - b.q;
      return a.label.localeCompare(b.label, 'ar');
    });
    var flat = [];
    blocks.forEach(function (b) { b.members.forEach(function (c) { flat.push(c); }); });

    var out = [], k = 0;
    for (var i = 0; i < list.length; i++) out.push(isPinned[i] ? list[i] : flat[k++]);
    return out;
  }

  function propose(db, profile, pinned) {
    return { tv: buildOrder(db.tv, profile, pinned), radio: buildOrder(db.radio, profile, pinned) };
  }

  return { CATS: CATS, norm: norm, key: key, categoryOf: categoryOf, familyOf: familyOf,
           detectFamilies: detectFamilies, modeCategory: modeCategory, isForeign: isForeign,
           variantSort: variantSort, qualityOf: qualityOf, baseName: baseName, blankProfile: blankProfile, normalizeProfile: normalizeProfile,
           buildOrder: buildOrder, propose: propose };
});
