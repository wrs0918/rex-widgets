// Rex 全局 VOD 资源模块（面向首页 TMDB 详情页）
// 纯明文本地导入，不含 18+ 源；支持电影、剧集、动漫与国内各平台综艺按片名 + 季 + 集/期身份自动匹配直链 m3u8

WidgetMetadata = {
  id: "custom.vod.global.stream",
  title: "全网VOD全局资源",
  description: "给首页 TMDB 榜单详情页提供全局在线播放源：并发检索厂长、百度、优质1080、金鹰、暴风、非凡、魔都 7 个实测高速+老片老番覆盖源，内置国内各平台综艺期身份（期号/日期/上中下/分段/正片与衍生）精准匹配。",
  author: "wrs0918",
  version: "1.4.0",
  requiredVersion: "0.0.1",
  site: "https://github.com/wrs0918/rex-widgets",
  detailCacheDuration: 0,
  globalParams: [
    {
      name: "enabledSources",
      title: "启用源（留空=全部）",
      type: "input",
      value: "",
      description: "逗号分隔：changzhang,baidu,yz1080,jinying,baofeng,feifan,modu；留空默认启用全部 7 个源"
    }
  ],
  modules: [
    {
      id: "loadResource",
      title: "全网VOD播放线路",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: []
    }
  ]
};

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// 按实测 TS 下载速度、真1080p画质、无广程度、老片老番存活率排序（不含 18+）
const VOD_SOURCES = [
  { id: "changzhang", name: "厂长资源", tag: "1080p·极速直连", api: "https://api.changzhang.tv/api.php/provide/vod", priority: 10 },
  { id: "baidu",      name: "百度资源", tag: "0插广·老片强",   api: "https://api.apibdzy.com/api.php/provide/vod",   priority: 9  },
  { id: "yz1080",     name: "优质1080", tag: "真1080p·老片全", api: "https://api.1080zyku.com/inc/apijson.php",      priority: 8  },
  { id: "jinying",    name: "金鹰资源", tag: "0插广·老片全",   api: "https://jyzyapi.com/provide/vod",               priority: 7  },
  { id: "baofeng",    name: "暴风资源", tag: "老片备用",       api: "https://bfzyapi.com/api.php/provide/vod",       priority: 6  },
  { id: "feifan",     name: "非凡资源", tag: "新片备用",       api: "https://api.ffzyapi.com/api.php/provide/vod",   priority: 5  },
  { id: "modu",       name: "魔都资源", tag: "动漫补全",       api: "https://www.mdzyapi.com/api.php/provide/vod",   priority: 4  }
];

const CN_NUM_MAP = {
  "零": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4,
  "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10,
  "十一": 11, "十二": 12, "十三": 13, "十四": 14, "十五": 15,
  "十六": 16, "十七": 17, "十八": 18, "十九": 19, "二十": 20
};

const BAD_TYPE_RE = /短剧|爽剧|脑洞|伦理|福利|写真|解说|预告|花絮|资讯|体育|足球|篮球/;
const BUNDLE_EP_RE = /第?\s*\d+\s*[-~—至]\s*\d+\s*[集话話期]/;
const VARIETY_TYPE_RE = /综艺|真人秀|脱口秀|晚会|演唱会/;
const NON_VARIETY_BAD_EP_RE = /预告|花絮|彩蛋|先导|pv|cm|sp|特辑|幕后|宣传|番外|切片|解说|reaction|抢先看|抢鲜/i;

// 识别剧名自身带有的独立版本后缀（如 TMDB 独立条目《后会友期 沉浸版》）
const TITLE_VERSION_SUFFIX_RE = /\s*(沉浸版|纯享版|会员版|加更版|加长版|精编版|精华版)\s*$/;

function cnToInt(str) {
  if (!str) return 0;
  const s = String(str).trim();
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (CN_NUM_MAP[s] !== undefined) return CN_NUM_MAP[s];
  if (s.startsWith("十") && s.length === 2 && CN_NUM_MAP[s[1]] !== undefined) {
    return 10 + CN_NUM_MAP[s[1]];
  }
  if (s.length === 2 && s[1] === "十" && CN_NUM_MAP[s[0]] !== undefined) {
    return CN_NUM_MAP[s[0]] * 10;
  }
  if (s.length === 3 && s[1] === "十" && CN_NUM_MAP[s[0]] !== undefined && CN_NUM_MAP[s[2]] !== undefined) {
    return CN_NUM_MAP[s[0]] * 10 + CN_NUM_MAP[s[2]];
  }
  return 0;
}

function intToCn(n) {
  const arr = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  if (n >= 1 && n <= 10) return arr[n];
  if (n > 10 && n < 20) return "十" + arr[n - 10];
  return String(n);
}

function normalizeTitle(str) {
  if (!str) return "";
  return String(str)
    .toLowerCase()
    .replace(/[！-～]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s:：·・\-—_\/\\,，.。!！?？()（）【】\[\]「」『』~～'"`+]/g, "");
}

function stripSeasonSuffix(title) {
  return String(title || "")
    .replace(/\s*第\s*[一二两三四五六七八九十\d]+\s*[季部期]\s*$/i, "")
    .replace(/\s*(?:season|s)\s*0*\d+\s*$/i, "")
    .trim();
}

function extractSeasonNumber(title) {
  const s = String(title || "");
  let m = s.match(/第\s*([一二两三四五六七八九十\d]+)\s*[季部]/);
  if (m) return cnToInt(m[1]);
  m = s.match(/(?:season|\bs)\s*0*(\d{1,2})\b/i);
  if (m) return parseInt(m[1], 10);
  return 0;
}

function detectCandidateSeason(rawName, ctx) {
  const explicit = extractSeasonNumber(rawName);
  if (explicit > 0) return explicit;
  // 识别“快乐老家2”“五十公里桃花坞6”“种地吧4”这类尾缀季号（排除4位年份，且要求原片名不以数字结尾）
  if (!/\d$/.test(ctx.normBase)) {
    const normVod = normalizeTitle(rawName);
    if (normVod.startsWith(ctx.normBase)) {
      const rest = normVod.slice(ctx.normBase.length);
      const m = rest.match(/^(\d{1,2})(?!\d)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n >= 2 && n <= 20) return n;
      }
    }
  }
  return 0;
}

function extractYear(raw) {
  if (!raw) return 0;
  const m = String(raw).match(/(19|20)\d{2}/);
  return m ? parseInt(m[0], 10) : 0;
}

function parsePlayGroups(vod) {
  const fromList = String(vod.vod_play_from || "").split("$$$");
  const urlList = String(vod.vod_play_url || "").split("$$$");
  const groups = [];
  for (let i = 0; i < urlList.length; i++) {
    const rawGroup = (urlList[i] || "").trim();
    if (!rawGroup) continue;
    const fromName = (fromList[i] || "").trim();
    const episodes = [];
    const parts = rawGroup.split("#");
    for (let j = 0; j < parts.length; j++) {
      const seg = parts[j].trim();
      if (!seg) continue;
      let label = "";
      let url = "";
      const dollarIdx = seg.indexOf("$");
      if (dollarIdx !== -1) {
        label = seg.slice(0, dollarIdx).trim();
        url = seg.slice(dollarIdx + 1).trim();
      } else {
        label = `第${j + 1}集`;
        url = seg;
      }
      if (/^https?:\/\/.+\.m3u8(\?.*)?$/i.test(url)) {
        episodes.push({ label, url, index: episodes.length + 1 });
      }
    }
    if (episodes.length > 0) {
      groups.push({ fromName, episodes });
    }
  }
  // 优先选名字带 m3u8 的分组，否则选集数最多的 m3u8 分组
  groups.sort((a, b) => {
    const aM = /m3u8/i.test(a.fromName) ? 1 : 0;
    const bM = /m3u8/i.test(b.fromName) ? 1 : 0;
    if (aM !== bM) return bM - aM;
    return b.episodes.length - a.episodes.length;
  });
  return groups;
}

// ---------- 日期工具 ----------

function extractDateYMD(text, fallbackYear) {
  const s = String(text || "");
  let m = s.match(/((?:19|20)\d{2})[-./年\s]?(\d{2})[-./月\s]?(\d{2})/);
  if (!m) {
    m = s.match(/((?:19|20)\d{2})[-./年](\d{1,2})[-./月](\d{1,2})/);
  }
  if (m) {
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return y * 10000 + mo * 100 + d;
    }
  }
  // 兼容 06-12 / 6月12日（爱奇艺/优酷常见月日格式）
  if (fallbackYear && fallbackYear >= 1990 && fallbackYear <= 2099) {
    m = s.match(/(?:^|[^\d])(\d{1,2})[-/.月](\d{1,2})日?(?:[^\d]|$)/);
    if (m) {
      const mo = parseInt(m[1], 10);
      const d = parseInt(m[2], 10);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return fallbackYear * 10000 + mo * 100 + d;
      }
    }
  }
  return 0;
}

function ymdToEpochDay(ymd) {
  if (!ymd || ymd < 19000101) return 0;
  const y = Math.floor(ymd / 10000);
  const m = Math.floor((ymd % 10000) / 100);
  const d = ymd % 100;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function isDateLabeledList(pool) {
  if (!pool || pool.length < 2) return false;
  let dated = 0;
  for (const ep of pool) {
    if (extractDateYMD(ep.label) > 0) dated++;
  }
  return dated >= Math.ceil(pool.length * 0.45);
}

// ---------- 国内各平台综艺期身份解析引擎 ----------
// 参考 wrs0918/forward-widgets (VodMax.js) 通用规则并适配 芒果/腾讯/爱奇艺/优酷/浙江/东方/CCTV/B站 命名规律：
// 1. 国内综艺不能把 TMDB 的 episode 顺序号当成平台“第几期”（例如《后会友期》E4 = 第3期下，E6 = 第4期下）
// 2. 上/中/下、多段 (一)(二)(三) 与 正片/加更/沉浸/纯享/超前/先导/花絮 身份必须严格对齐，不能互相冒充

// 截取综艺身份头部（冒号前 + 冒号后紧跟的明确短标签），防止剧情简介里的普通文字误判
function varietyIdentityHead(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  const colonIdx = s.search(/[：:]/);
  if (colonIdx === -1) return s;
  const before = s.slice(0, colonIdx).trim();
  const after = s.slice(colonIdx + 1).trim();
  // 冒号后只采纳开头的明确短身份词（例如 "06-12 第3期: 下"、"第1期: 加更版"）
  const afterTag = (after.match(/^(?:[(（]?[上中下][)）]?(?:集|期|篇)?|\([一二三四五1-5]\)|（[一二三四五1-5]）|加更(?:版)?|还有加更|特别加更|加料(?:版)?|沉浸(?:版)?(?:\s*[上中下])?|纯享(?:版)?|舞台纯享|超前(?:营业|企划|集结|彩蛋)?|抢鲜(?:版)?|会员(?:版)?|下饭(?:绝配)?(?:版)?|精华(?:版)?|先导(?:片)?(?:\s*[上中下])?|序(?:篇)?(?:\s*[·.]?\s*[上中下])?|花絮|彩蛋|预告|番外|特辑|周报|直播)(?:$|[\s,，。！？!?:：\-·()（）])/) || [])[0] || "";
  return afterTag ? `${before} ${afterTag}` : before;
}

function extractVarietyKind(text) {
  const head = varietyIdentityHead(text);
  if (!head) return "normal";
  if (/预告|宣传片|\bpv\b|\bcm\b|解说|reaction|速看|短视频|\bcut\b|剧透|看点|切片/i.test(head)) return "trailer";
  if (/沉浸(?:版|[上中下])|沉浸式/.test(head)) return "immersive";
  if (/纯享|舞台纯享|剧情纯享/.test(head)) return "pure";
  if (/加更|还有加更|特别加更|万事屋|加料|加长/.test(head)) return "plus";
  if (/超前|抢鲜|抢先看|提前看/.test(head)) return "early";
  if (/会员|vip|尊享|专享|下饭|精华版|浓缩版|精编|升级版/i.test(head)) return "member";
  if (/先导|序篇|(?:^|[\s\d期])序(?:[·.\s]|上|下|$)|特别企划|集结篇|线上集结|线下集结|第一课/.test(head)) return "pilot";
  if (/花絮|彩蛋|未播|幕后|采访|专访|悄悄话|周报|秘闻|吃瓜|电台|副本解锁|副本存档|存档中|补给站|直拍|饭拍|探班|复盘|后采|收工了|回顾|发布会|直播|聚会|番外|外传|特辑|熟人局|陪看|陪你看|大赏|名场面|vlog|彩排|立意片|档案|揭秘|高分|舞台(?!纯享)/i.test(head)) return "behind";
  return "normal";
}

function extractVarietyPart(text) {
  const head = varietyIdentityHead(text);
  if (!head) return "";
  // 排除“副本解锁中 / 存档中 / 补给站中 / 筹备中 / 进行中”等非中篇词，以及“上海”
  const cleaned = head
    .replace(/(?:副本解锁|副本存档|存档|补给站|进行|筹备|录制|加载|更新|连载)中/g, " ")
    .replace(/上海|线上|线下|上桌|出发/g, " ");

  // 1. 明确的括号或紧跟日期/期号/类型词的 上/中/下
  if (/[(（]\s*上\s*[)）]/.test(cleaned)) return "up";
  if (/[(（]\s*中\s*[)）]/.test(cleaned)) return "mid";
  if (/[(（]\s*下\s*[)）]/.test(cleaned)) return "down";

  if (/(?:第\s*[一二两三四五六七八九十\d]{1,3}\s*期|(?:19|20)\d{6}(?:期)?|\d{1,2}[-/.月]\d{1,2}日?|先导片?|序[·.]?|加更(?:版)?|沉浸(?:版)?|纯享(?:版)?|会员(?:版)?|特辑|\s)上(?:集|期|篇)?(?=$|[\s)）\],，。！？!?:：\-·\d])/.test(cleaned)) {
    return "up";
  }
  if (/(?:第\s*[一二两三四五六七八九十\d]{1,3}\s*期|(?:19|20)\d{6}(?:期)?|\d{1,2}[-/.月]\d{1,2}日?|先导片?|序[·.]?|加更(?:版)?|沉浸(?:版)?|纯享(?:版)?|会员(?:版)?|特辑|\s)中(?:集|期|篇)?(?=$|[\s)）\],，。！？!?:：\-·\d])/.test(cleaned)) {
    return "mid";
  }
  if (/(?:第\s*[一二两三四五六七八九十\d]{1,3}\s*期|(?:19|20)\d{6}(?:期)?|\d{1,2}[-/.月]\d{1,2}日?|先导片?|序[·.]?|加更(?:版)?|沉浸(?:版)?|纯享(?:版)?|会员(?:版)?|特辑|\s)下(?:集|期|篇)?(?=$|[\s)）\],，。！？!?:：\-·\d])/.test(cleaned)) {
    return "down";
  }

  // 2. 开头或结尾孤立的上/中/下（如 "沉默的三面羊I 下" / "20261105下"）
  if (/(?:^|\s)上(?:集|期|篇)?$/.test(cleaned)) return "up";
  if (/(?:^|\s)中(?:集|期|篇)?$/.test(cleaned)) return "mid";
  if (/(?:^|\s)下(?:集|期|篇)?$/.test(cleaned)) return "down";

  // 3. Part 1 / Part 2 / 上1 / 下2
  if (/\bpart\s*1\b/i.test(cleaned)) return "up";
  if (/\bpart\s*2\b/i.test(cleaned)) return "down";
  return "";
}

function extractVarietySegment(text) {
  const head = varietyIdentityHead(text);
  if (!head) return 0;
  // 匹配 (一)(二)(三)(四)(五) 或 (1)(2)(3)（如 喜剧之王单口季 第1期(二)）
  let m = head.match(/[(（]\s*([一二三四五六七八九十]|[1-9])\s*[)）]/);
  if (m) return cnToInt(m[1]);
  // 匹配 20260703-01 / 20260703-02 / 20260703-03
  m = head.match(/(?:19|20)\d{6}[-_]0*([1-9])(?=$|[^\d])/);
  if (m) return parseInt(m[1], 10);
  // 匹配 第20260703期1 / 第20260703期2 / 第20260703期3（非凡资源常见分段写法）
  m = head.match(/(?:19|20)\d{6}\s*期\s*0*([1-9])(?=$|[^\d])/);
  if (m) return parseInt(m[1], 10);
  // 匹配 20260703一 / 20260703二 / 20260703三（百度资源常见）
  m = head.match(/(?:19|20)\d{6}\s*([一二三四五])(?=$|[\s)）])/);
  if (m) return cnToInt(m[1]);
  // 匹配 上1 / 上2 / 下1 / 下2
  m = head.match(/上\s*([1-4])/);
  if (m) return parseInt(m[1], 10);
  m = head.match(/下\s*([1-4])/);
  if (m) return 2 + parseInt(m[1], 10);
  return 0;
}

function extractVarietyIssueNumber(text) {
  const head = varietyIdentityHead(text).replace(/(?:19|20)\d{6}/g, " ");
  // 匹配 "第3期" / "第03期" / "第十二期" / "第3案" / "第3集"
  let m = head.match(/第\s*0*([一二两三四五六七八九十\d]{1,3})\s*[期案集话話回]/);
  if (m) {
    const n = cnToInt(m[1]);
    if (n > 0 && n < 500) return n;
  }
  // 匹配无“第”字的 "03期" / "3期上"
  m = head.match(/(?:^|[^\d])0*(\d{1,3})\s*期/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0 && n < 500) return n;
  }
  return 0;
}

function extractVarietyTitleTokens(text) {
  const s = String(text || "")
    .replace(/(?:19|20)\d{6}/g, " ")
    .replace(/(?:19|20)\d{2}[-./年]\d{1,2}[-./月]\d{1,2}日?/g, " ")
    .replace(/\d{1,2}[-/.月]\d{1,2}日?/g, " ")
    .replace(/第\s*[一二两三四五六七八九十\d]{1,3}\s*[期案集话話回]/g, " ")
    .replace(/[(（]?[上中下][)）]?(?:集|期|篇)?/g, " ")
    .replace(/正片|完整版|沉浸版|加更版|加更|还有加更|特别加更|加料版|加长版|纯享版|纯享|会员版|尊享版|下饭版|下饭绝配版|精华版|浓缩版|精编|超前营业|超前企划|超前彩蛋|超前|抢鲜版|抢鲜|先导片|先导|序篇|花絮|彩蛋|预告|番外|外传|特辑|周报|秘闻|吃瓜|直播|聚会|发布会|专访|采访|直拍|回顾|电台/gi, " ")
    .replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, " ");
  const out = [];
  const seen = new Set();
  for (const tok of s.split(/\s+/)) {
    const t = tok.trim();
    if (t.length >= 2 && t.length <= 14 && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

function parseVarietyIdentity(text, fallbackYear) {
  const dateYmd = extractDateYMD(text, fallbackYear);
  return {
    dateYmd,
    dateDay: dateYmd > 0 ? ymdToEpochDay(dateYmd) : 0,
    issueNumber: extractVarietyIssueNumber(text),
    part: extractVarietyPart(text),
    segment: extractVarietySegment(text),
    kind: extractVarietyKind(text),
    titleTokens: extractVarietyTitleTokens(text)
  };
}

function tokenOverlapScore(reqTokens, candTokens) {
  if (!reqTokens.length || !candTokens.length) return 0;
  let score = 0;
  for (const rt of reqTokens) {
    if (candTokens.some(ct => ct.includes(rt) || rt.includes(ct))) {
      score += 25;
    }
  }
  return Math.min(score, 75);
}

function partOrderRank(label) {
  const id = parseVarietyIdentity(label, 0);
  if (id.segment > 0) return id.segment;
  if (id.part === "up") return 1;
  if (id.part === "mid") return 2;
  if (id.part === "down") return 3;
  return 0;
}

function isVarietySourceMatch(m, ctx) {
  if (VARIETY_TYPE_RE.test(String(m.vod.type_name || ""))) return true;
  if (VARIETY_TYPE_RE.test(ctx.rawTitle)) return true;
  if (isDateLabeledList(m.episodes)) return true;
  let varietyHints = 0;
  for (const ep of m.episodes.slice(0, 15)) {
    if (/第\s*\d+\s*期|加更|纯享|沉浸版|先导|超前|会员版|下饭版|[上下中](?:集|期|篇)?$/.test(ep.label)) {
      varietyHints++;
    }
  }
  return varietyHints >= 2;
}

function clusterDateEpisodes(pool) {
  const dated = [];
  for (const ep of pool) {
    const ymd = extractDateYMD(ep.label);
    if (ymd > 0) {
      dated.push({ ep, ymd, day: ymdToEpochDay(ymd) });
    }
  }
  if (!dated.length) return [];
  dated.sort((a, b) => {
    if (a.ymd !== b.ymd) return a.ymd - b.ymd;
    return partOrderRank(a.ep.label) - partOrderRank(b.ep.label);
  });

  const clusters = [];
  for (const item of dated) {
    const last = clusters[clusters.length - 1];
    if (!last || (item.day - last.startDay) > 3) {
      clusters.push({ startYmd: item.ymd, startDay: item.day, items: [item] });
    } else {
      last.items.push(item);
    }
  }
  return clusters;
}

function pickBestInCluster(items) {
  const sorted = items.slice().sort((a, b) => {
    if (a.ymd !== b.ymd) return a.ymd - b.ymd;
    const rDiff = partOrderRank(a.ep.label) - partOrderRank(b.ep.label);
    if (rDiff !== 0) return rDiff;
    return a.ep.label.length - b.ep.label.length;
  });
  return sorted[0].ep;
}

// 国内综艺专用选集核心：按「期身份（类型 + 上中下/分段 + 日期 + 期号 + 标题词）」精确评分并严格守门
function pickVarietyEpisode(episodes, ctx) {
  const pool = episodes.filter(ep => !BUNDLE_EP_RE.test(ep.label));
  if (!pool.length) return null;

  const req = ctx.varietyIdentity;
  const hasExplicitReq = Boolean(
    req && (req.dateDay > 0 || req.issueNumber > 0 || req.part || req.segment > 0 || req.kind !== "normal")
  );

  // 预先分析该源播放列表的整体特征
  const parsedList = pool.map(ep => ({ ep, id: parseVarietyIdentity(ep.label, ctx.year) }));
  const listHasDated = isDateLabeledList(pool);
  const listHasParts = parsedList.some(x => x.id.kind === (req ? req.kind : "normal") && Boolean(x.id.part));
  const listHasIssues = parsedList.some(x => x.id.kind === (req ? req.kind : "normal") && x.id.issueNumber > 0);

  // 如果我们拿到了明确的期身份（来自 TMDB 单集标题 / 真实播出日期 / 特别季身份）
  if (hasExplicitReq) {
    const reqKind = req.kind || "normal";
    const sameDayPair = ctx.sameDayCount === 2 && ctx.sameDayIndex >= 1 && !req.part && req.segment === 0;
    const impliedPart = sameDayPair ? (ctx.sameDayIndex === 1 ? "up" : "down") : "";
    const impliedSegment = (ctx.sameDayCount >= 2 && ctx.sameDayIndex >= 1 && !req.part && req.segment === 0) ? ctx.sameDayIndex : 0;

    let best = null;
    let bestScore = -9999;

    for (const item of parsedList) {
      const { ep, id } = item;

      // 1. 类型硬守门：正片绝不混入加更/沉浸/纯享/超前/会员/先导/花絮/预告；请求衍生时只匹配同类型
      if (id.kind !== reqKind) continue;

      let score = 0;

      // 2. 上/中/下 篇硬守门（彻底解决《后会友期》第3期下误配第3期上）
      if (req.part) {
        if (id.part === req.part) {
          score += 200;
        } else if (id.part && id.part !== req.part) {
          // 明确是相反篇（如请求“下”但候选标着“上”或“中”）-> 坚决淘汰，宁缺毋滥
          continue;
        } else if (listHasParts) {
          // 整个列表本身是分上/下的（例如有 20261029上 但没有下），不把无标记的疑似整期/错项冒充下篇
          // 但如果本日期确无任何带 part 的条目，允许极低分兜底；若本日期已有其他 part 条目则淘汰
          const sameDateHasOtherPart = req.dateDay > 0 && id.dateDay > 0 &&
            Math.abs(id.dateDay - req.dateDay) <= 1 &&
            parsedList.some(other =>
              other.id.kind === reqKind &&
              other.id.dateDay > 0 &&
              Math.abs(other.id.dateDay - req.dateDay) <= 1 &&
              Boolean(other.id.part)
            );
          if (sameDateHasOtherPart) continue;
          score -= 40;
        }
      } else if (impliedPart) {
        // 同日两集（如 E1=第1期、E2=第2期 同在 2026-10-22），对只标 上/下 不标期号的源（如优质1080）按同日序对齐
        if (id.part === impliedPart) score += 90;
        else if (id.part && id.part !== impliedPart) score -= 90;
      }

      // 3. 多段编号 (一)(二)(三) / -01/-02/-03 匹配
      if (req.segment > 0) {
        if (id.segment === req.segment) score += 180;
        else if (id.segment > 0 && id.segment !== req.segment) continue;
      } else if (impliedSegment > 0 && id.segment > 0 && !id.issueNumber) {
        if (id.segment === impliedSegment) score += 90;
        else score -= 90;
      }

      // 4. 期号匹配（第N期）
      let issueMatched = false;
      if (req.issueNumber > 0) {
        if (id.issueNumber === req.issueNumber) {
          score += 220;
          issueMatched = true;
        } else if (id.issueNumber > 0 && id.issueNumber !== req.issueNumber) {
          // 明确标着别的期号（如请求第3期，候选标着第4期）-> 坚决淘汰
          continue;
        }
      }

      // 5. 日期匹配（TMDB 真实单集首播日，允许 ±1~2 天跨零点/次日上线误差）
      let dateMatched = false;
      let dateDiff = 9999;
      if (req.dateDay > 0 && id.dateDay > 0) {
        dateDiff = Math.abs(id.dateDay - req.dateDay);
        if (dateDiff === 0) {
          score += 280;
          dateMatched = true;
        } else if (dateDiff === 1) {
          score += 200;
          dateMatched = true;
        } else if (dateDiff === 2) {
          score += 130;
          dateMatched = true;
        } else if (dateDiff <= 4 && issueMatched) {
          score += 60;
          dateMatched = true;
        } else if (dateDiff > 5) {
          // 候选日期离单集真实播出日差超过 5 天（如番外篇第4期在2个月后）-> 淘汰
          continue;
        } else {
          score -= 120;
        }
      }

      // 6. 标题关键词重叠（支持《大侦探》金鹰源“沉默的三面羊I 下”这类案名标签）
      const overlap = tokenOverlapScore(req.titleTokens, id.titleTokens);
      score += overlap;

      // 硬证据要求：至少命中「日期」「期号」「案名/标题词重叠」三者之一，防止仅靠 part 撞到别的周的“下”
      const hasAnchor = dateMatched || issueMatched || overlap >= 25;
      if (!hasAnchor) {
        // 特别季单集如果靠 kind 唯一命中（如整季仅1条先导片），允许放行
        if (!(reqKind !== "normal" && parsedList.filter(x => x.id.kind === reqKind).length <= 2)) {
          continue;
        }
      }

      // 若源有日期且请求有日期，但候选压根没日期且也没命中期号/标题，跳过
      if (listHasDated && req.dateDay > 0 && !dateMatched && !issueMatched && overlap < 25) {
        continue;
      }

      // 偏好更干净、优先带正片/精确匹配的标签
      if (!req.part && !impliedPart) {
        score -= partOrderRank(ep.label) * 3;
      }
      score -= Math.min(ep.label.length, 40) * 0.2;

      if (score > bestScore) {
        bestScore = score;
        best = ep;
      }
    }

    if (best && bestScore >= 120) {
      return best;
    }

    // 若本源在明确期身份下没有命中（例如该源漏更了“第3期下”或漏更当周正片），宁缺毋滥返回 null
    if (req.part || req.dateDay > 0 || reqKind !== "normal") {
      return null;
    }
  }

  // ---------- 无 TMDB 单集元信息时的通用兜底（仅 normal 正片池） ----------
  const normalPool = parsedList.filter(x => x.id.kind === "normal").map(x => x.ep);
  const fallbackPool = normalPool.length > 0 ? normalPool : pool;

  // 1. 精确期号匹配
  if (listHasIssues) {
    const exact = fallbackPool.filter(ep => extractVarietyIssueNumber(ep.label) === ctx.episode);
    if (exact.length > 0) {
      exact.sort((a, b) => {
        const rDiff = partOrderRank(a.label) - partOrderRank(b.label);
        if (rDiff !== 0) return rDiff;
        return a.label.length - b.label.length;
      });
      return exact[0];
    }
  }

  // 2. 日期播期聚类兜底（把同一周/3天内拆集合并为1期）
  if (isDateLabeledList(fallbackPool)) {
    const clusters = clusterDateEpisodes(fallbackPool);
    if (ctx.episode >= 1 && ctx.episode <= clusters.length) {
      return pickBestInCluster(clusters[ctx.episode - 1].items);
    }
  }

  // 3. 普通顺序兜底
  if (ctx.episode >= 1 && ctx.episode <= fallbackPool.length) {
    return fallbackPool[ctx.episode - 1];
  }
  return null;
}

// ---------- 普通电影 / 电视剧 / 动漫选集 ----------

function parseRegularEpisodeNum(label) {
  const s = String(label || "").trim();
  if (!s || NON_VARIETY_BAD_EP_RE.test(s) || BUNDLE_EP_RE.test(s)) return -1;
  let m = s.match(/第\s*0*(\d{1,4})\s*[集话話期回]/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0 && n < 2000) return n;
  }
  m = s.match(/(?:^|[^\d])(?:ep?|s\d+e)\s*0*(\d{1,4})(?:[^\d]|$)/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0 && n < 2000) return n;
  }
  if (/(?:19|20)\d{6}/.test(s)) return 0;
  m = s.match(/^0*(\d{1,4})\s*[集话話期回]?$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0 && n < 2000) return n;
  }
  return 0;
}

function pickRegularEpisode(episodes, isTV, targetEp) {
  if (!episodes || episodes.length === 0) return null;
  if (!isTV) {
    let best = null;
    let bestScore = -999;
    for (const ep of episodes) {
      if (NON_VARIETY_BAD_EP_RE.test(ep.label) || BUNDLE_EP_RE.test(ep.label)) continue;
      let sc = 0;
      const lb = ep.label.toLowerCase();
      if (/4k|2160/.test(lb)) sc += 30;
      else if (/蓝光|1080|bd/.test(lb)) sc += 25;
      else if (/hd|高清|超清|正片/.test(lb)) sc += 20;
      if (/中字|国语|双语|原声/.test(lb)) sc += 5;
      if (/tc|ts|抢先|枪版|cam/.test(lb)) sc -= 15;
      if (sc > bestScore) {
        bestScore = sc;
        best = ep;
      }
    }
    return best || episodes[0];
  }

  const valid = episodes.filter(ep => !NON_VARIETY_BAD_EP_RE.test(ep.label) && !BUNDLE_EP_RE.test(ep.label));
  const pool = valid.length > 0 ? valid : episodes.filter(ep => !BUNDLE_EP_RE.test(ep.label));
  if (!pool.length) return null;

  const exact = pool.find(ep => parseRegularEpisodeNum(ep.label) === targetEp);
  if (exact) return exact;

  if (targetEp >= 1 && targetEp <= pool.length) {
    const candidate = pool[targetEp - 1];
    const parsed = parseRegularEpisodeNum(candidate.label);
    if (parsed === 0 || parsed === targetEp) return candidate;
  }
  return null;
}

// ---------- 候选剧目打分 ----------

function scoreCandidate(vod, ctx, episodes) {
  const rawName = String(vod.vod_name || "").trim();
  const typeName = String(vod.type_name || "").trim();
  const vodYear = extractYear(vod.vod_year);
  const normVod = normalizeTitle(rawName);
  const normVodBase = normalizeTitle(stripSeasonSuffix(rawName));

  const exactBaseMatch = normVodBase === ctx.normBase || normVod === ctx.normQuery;
  const startsWithBase = normVod.startsWith(ctx.normBase);
  const containsBase = normVod.includes(ctx.normBase);
  if (!exactBaseMatch && !startsWithBase && !containsBase) return -999;

  let score = 0;

  if (BAD_TYPE_RE.test(typeName) && !/短剧/.test(ctx.rawTitle)) {
    score -= 100;
  }
  if (!exactBaseMatch && startsWithBase) {
    const tail = rawName.slice(ctx.baseTitle.length).trim();
    if (/^[之：:，,·]/.test(tail) && !/^第/.test(tail)) {
      score -= 60;
    }
  }

  if (exactBaseMatch) score += 60;
  else if (startsWithBase) score += 25;
  else score += 10;

  const lenDiff = Math.abs(normVodBase.length - ctx.normBase.length);
  score -= Math.min(lenDiff * 4, 40);

  const vodSeason = detectCandidateSeason(rawName, ctx);
  if (ctx.isTV) {
    if (ctx.season >= 2) {
      if (vodSeason === ctx.season) {
        score += 70;
      } else if (
        normVod === ctx.normBase + String(ctx.season) ||
        normVod === ctx.normBase + "第" + intToCn(ctx.season) + "季" ||
        normVod === ctx.normBase + "第" + ctx.season + "季"
      ) {
        score += 70;
      } else if (vodSeason > 0 && vodSeason !== ctx.season) {
        score -= 80;
      } else {
        score -= 50;
      }
    } else if (ctx.season === 1) {
      if (vodSeason === 1 || vodSeason === 0) score += 25;
      else if (vodSeason >= 2) score -= 80;
    }
    // 普通剧集要求至少能覆盖目标集数；综艺/特别季不强扣（因为综艺常拆上下或只收录部分）
    if (!VARIETY_TYPE_RE.test(typeName) && ctx.season > 0 && episodes.length < ctx.episode) {
      score -= 30;
    }
  } else {
    if (vodSeason >= 1) score -= 50;
    if (episodes.length > 6) score -= 45;
    if (/电影|动作片|喜剧片|爱情片|科幻片|恐怖片|剧情片|战争片|动画片|纪录片/.test(typeName)) {
      score += 20;
    }
  }

  if (ctx.year && vodYear) {
    const diff = Math.abs(ctx.year - vodYear);
    if (diff === 0) score += 20;
    else if (diff === 1) score += 10;
    else if (diff >= 3 && !ctx.isTV) score -= 25;
  }

  return score;
}

// ---------- 网络与 TMDB 辅助 ----------

function parseResponseJson(resp) {
  if (!resp) return null;
  const d = resp.data !== undefined ? resp.data : resp;
  if (typeof d === "string") {
    try {
      return JSON.parse(d);
    } catch (_) {
      return null;
    }
  }
  return typeof d === "object" ? d : null;
}

// 注意：Rex 使用 JavaScriptCore (JSContext) 沙箱，不提供 setTimeout；
// 请求超时由 Rex 原生 URLSession 统一控制，严禁在此调用 setTimeout。
async function fetchJson(url) {
  const resp = await Widget.http.get(url, {
    headers: {
      "User-Agent": UA,
      "Accept": "application/json, text/plain, */*"
    }
  });
  return parseResponseJson(resp);
}

async function querySource(src, keywords, ctx) {
  const allItems = [];
  const seenIds = new Set();

  for (const kw of keywords) {
    const url = `${src.api}?ac=detail&wd=${encodeURIComponent(kw)}`;
    try {
      const json = await fetchJson(url);
      const list = (json && Array.isArray(json.list)) ? json.list : [];
      for (const item of list) {
        const key = String(item.vod_id || item.vod_name || "");
        if (key && !seenIds.has(key)) {
          seenIds.add(key);
          allItems.push(item);
        }
      }
      if (allItems.length > 0) {
        const hasStrong = allItems.some(v => {
          const gs = parsePlayGroups(v);
          if (!gs.length) return false;
          return scoreCandidate(v, ctx, gs[0].episodes) >= (ctx.isTV && ctx.season >= 2 ? 100 : 60);
        });
        if (hasStrong) break;
      }
    } catch (err) {
      console.log(`[VOD全局资源] ${src.name} 请求异常:`, err && err.message ? err.message : String(err));
    }
  }

  let bestMatch = null;
  for (const vod of allItems) {
    const groups = parsePlayGroups(vod);
    if (!groups.length) continue;
    const episodes = groups[0].episodes;
    const score = scoreCandidate(vod, ctx, episodes);
    if (score < 20) continue;
    if (!bestMatch || score > bestMatch.score) {
      bestMatch = { src, vod, episodes, score };
    }
  }
  return bestMatch;
}

// 从 TMDB 季接口一次性获取当前单集的真实标题、真实首播日以及同日多集序位
async function resolveEpisodeMetaFromTmdb(tmdbId, baseTitle, season, episode) {
  if (typeof Widget === "undefined" || !Widget.tmdb || typeof Widget.tmdb.get !== "function") {
    return null;
  }
  try {
    let tid = "";
    if (tmdbId) {
      const m = String(tmdbId).match(/\d+/);
      if (m) tid = m[0];
    }
    if (!tid && baseTitle) {
      const searchRes = await Widget.tmdb.get("/search/tv", {
        params: { query: baseTitle, language: "zh-CN" }
      });
      const sd = parseResponseJson(searchRes);
      const results = (sd && Array.isArray(sd.results)) ? sd.results : [];
      if (results.length > 0) {
        const normTarget = normalizeTitle(baseTitle);
        const exact = results.find(r => normalizeTitle(r.name || r.original_name || "") === normTarget);
        tid = String((exact || results[0]).id || "");
      }
    }
    if (!tid) return null;

    // 优先查整季接口（Rex 打开详情页时已缓存，速度快且可同时计算同日连播集序）
    try {
      const seasonRes = await Widget.tmdb.get(`/tv/${tid}/season/${season}`, {
        params: { language: "zh-CN" }
      });
      const sd = parseResponseJson(seasonRes);
      const eps = (sd && Array.isArray(sd.episodes)) ? sd.episodes : [];
      const found = eps.find(e => Number(e.episode_number) === Number(episode));
      if (found) {
        const airDate = String(found.air_date || "").trim();
        const name = String(found.name || "").trim();
        let sameDayCount = 1;
        let sameDayIndex = 1;
        if (airDate) {
          const sameDay = eps
            .filter(e => String(e.air_date || "").trim() === airDate)
            .sort((a, b) => Number(a.episode_number) - Number(b.episode_number));
          sameDayCount = sameDay.length;
          const idx = sameDay.findIndex(e => Number(e.episode_number) === Number(episode));
          sameDayIndex = idx >= 0 ? idx + 1 : 1;
        }
        return { airDate, name, sameDayCount, sameDayIndex };
      }
    } catch (_) {}

    // 兜底查单集接口
    const epRes = await Widget.tmdb.get(`/tv/${tid}/season/${season}/episode/${episode}`, {
      params: { language: "zh-CN" }
    });
    const ed = parseResponseJson(epRes);
    if (ed) {
      return {
        airDate: String(ed.air_date || "").trim(),
        name: String(ed.name || "").trim(),
        sameDayCount: 1,
        sameDayIndex: 1
      };
    }
  } catch (_) {}
  return null;
}

async function resolveTitleFromTmdb(tmdbId, isTV) {
  if (!tmdbId || typeof Widget === "undefined" || !Widget.tmdb || typeof Widget.tmdb.get !== "function") {
    return "";
  }
  try {
    const path = `/${isTV ? "tv" : "movie"}/${tmdbId}`;
    const res = await Widget.tmdb.get(path, { params: { language: "zh-CN" } });
    const d = parseResponseJson(res);
    if (d && typeof d === "object") {
      return String(d.name || d.title || d.original_name || d.original_title || "").trim();
    }
  } catch (_) {}
  return "";
}

function buildSearchKeywords(ctx) {
  const list = [];
  const add = s => {
    const t = String(s || "").trim();
    if (t && !list.includes(t)) list.push(t);
  };

  if (ctx.isTV && ctx.season >= 2) {
    add(`${ctx.baseTitle}第${intToCn(ctx.season)}季`);
    add(`${ctx.baseTitle}${ctx.season}`);
  }
  add(ctx.baseTitle);
  if (/[\/:：·]/.test(ctx.baseTitle)) {
    const shortName = ctx.baseTitle.split(/[\/:：·]/)[0].trim();
    if (shortName.length >= 2) add(shortName);
  }
  return list.slice(0, 3);
}

// ---------- 主入口 ----------

async function loadResource(params) {
  const p = params || {};
  console.log("[VOD全局资源] 收到参数:", JSON.stringify(p));

  const hasSeasonParam = p.season !== undefined && p.season !== null && String(p.season).trim() !== "";
  const seasonNum = hasSeasonParam ? parseInt(p.season, 10) : 0;
  const episodeNum = parseInt(p.episode, 10) || 0;
  const isTV = p.type === "tv" || p.mediaType === "tv" || hasSeasonParam || episodeNum > 0;
  const season = isTV ? (hasSeasonParam && !isNaN(seasonNum) ? seasonNum : 1) : 0;
  const episode = isTV ? (episodeNum || 1) : 0;
  const year = extractYear(p.premiereDate || p.releaseDate || p.airDate || p.year);

  let rawTitle = String(p.seriesName || p.title || p.name || "").trim();
  if (!rawTitle && (p.tmdbId || p.tmdb_id)) {
    rawTitle = await resolveTitleFromTmdb(p.tmdbId || p.tmdb_id, isTV);
  }
  if (!rawTitle) {
    console.log("[VOD全局资源] 缺少片名参数 seriesName/title，跳过");
    return [];
  }

  // 检测剧名是否带独立版本后缀（如《后会友期 沉浸版》），同时把主标题提取出来搜源
  const versionMatch = rawTitle.match(TITLE_VERSION_SUFFIX_RE);
  const titleVersionTag = versionMatch ? versionMatch[1] : "";
  const titleWithoutVersion = versionMatch ? rawTitle.replace(TITLE_VERSION_SUFFIX_RE, "").trim() : rawTitle;

  const titleSeason = extractSeasonNumber(titleWithoutVersion);
  const baseTitle = stripSeasonSuffix(titleWithoutVersion) || titleWithoutVersion;
  const effectiveSeason = (isTV && season === 1 && titleSeason >= 2) ? titleSeason : season;

  // 注意：Rex 在剧集/综艺详情页传来的 params.episodeName 有时会退化成剧名本身，
  // 且 params.airDate 始终是整部剧的首播日（第1季第1集），切集时不会更新！
  const rawEpName = String(p.episodeName || p.episodeTitle || "").trim();
  const initialEpName = (rawEpName && normalizeTitle(rawEpName) !== normalizeTitle(rawTitle) && normalizeTitle(rawEpName) !== normalizeTitle(baseTitle))
    ? rawEpName
    : "";

  const ctx = {
    rawTitle,
    baseTitle,
    titleVersionTag,
    normQuery: normalizeTitle(titleWithoutVersion),
    normBase: normalizeTitle(baseTitle),
    isTV,
    season: effectiveSeason,
    episode,
    year,
    episodeName: initialEpName,
    episodeAirDate: p.episodeAirDate || "",
    sameDayCount: 1,
    sameDayIndex: 1,
    varietyIdentity: null
  };

  // 解析用户全局参数
  const filterRaw = String(p.enabledSources || "").trim();
  let activeSources = VOD_SOURCES;
  if (filterRaw) {
    const wanted = new Set(filterRaw.split(/[,，\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean));
    const filtered = VOD_SOURCES.filter(s => wanted.has(s.id));
    if (filtered.length > 0) activeSources = filtered;
  }

  const keywords = buildSearchKeywords(ctx);
  console.log(`[VOD全局资源] 搜索: title=${rawTitle} type=${isTV ? "tv" : "movie"} S${ctx.season}E${ctx.episode} keywords=${JSON.stringify(keywords)}`);

  const settled = await Promise.all(
    activeSources.map(src => querySource(src, keywords, ctx).catch(() => null))
  );
  const matchedSources = settled.filter(Boolean);

  // 判断是否为综艺（或第 0 季特别篇）—— 仅此时查询 TMDB 季接口补齐真实单集标题 + 首播日 + 同日集序
  const isVarietyShow = ctx.isTV && (
    ctx.season === 0 ||
    Boolean(ctx.titleVersionTag) ||
    matchedSources.some(m => isVarietySourceMatch(m, ctx))
  );

  if (isVarietyShow) {
    const tmdbMeta = await resolveEpisodeMetaFromTmdb(
      p.tmdbId || p.tmdb_id,
      ctx.rawTitle,
      ctx.season,
      ctx.episode
    );
    if (tmdbMeta) {
      if (tmdbMeta.name) ctx.episodeName = tmdbMeta.name;
      if (tmdbMeta.airDate) ctx.episodeAirDate = tmdbMeta.airDate;
      ctx.sameDayCount = tmdbMeta.sameDayCount || 1;
      ctx.sameDayIndex = tmdbMeta.sameDayIndex || 1;
    }
    // 合成权威综艺期身份（如：第3期下 + 2026-10-29 -> issue=3, part=down, date=20261029, kind=normal）
    const identitySourceText = [ctx.titleVersionTag, ctx.episodeName, ctx.episodeAirDate].filter(Boolean).join(" ");
    ctx.varietyIdentity = parseVarietyIdentity(identitySourceText, ctx.year);
    console.log(
      `[VOD全局资源] 综艺期身份: S${ctx.season}E${ctx.episode} name="${ctx.episodeName}" air="${ctx.episodeAirDate}" sameDay=${ctx.sameDayIndex}/${ctx.sameDayCount} ->`,
      JSON.stringify(ctx.varietyIdentity)
    );
  }

  const hits = [];
  for (const m of matchedSources) {
    const useVariety = isVarietyShow || isVarietySourceMatch(m, ctx);
    const ep = useVariety
      ? pickVarietyEpisode(m.episodes, ctx)
      : pickRegularEpisode(m.episodes, ctx.isTV, ctx.episode);
    if (ep) {
      hits.push({ src: m.src, vod: m.vod, ep, score: m.score });
    }
  }

  // 综合匹配度 + 源优先级排序
  hits.sort((a, b) => {
    if (Math.abs(b.score - a.score) >= 20) return b.score - a.score;
    return b.src.priority - a.src.priority;
  });

  const results = [];
  const seenUrls = new Set();
  for (const h of hits) {
    if (seenUrls.has(h.ep.url)) continue;
    seenUrls.add(h.ep.url);

    const metaParts = [h.vod.vod_name];
    if (h.vod.vod_year) metaParts.push(h.vod.vod_year);
    if (h.vod.vod_remarks) metaParts.push(h.vod.vod_remarks);
    metaParts.push(h.src.tag);

    results.push({
      name: `${h.src.name} · ${h.ep.label}`,
      description: metaParts.join(" · "),
      url: h.ep.url,
      customHeaders: {
        "User-Agent": UA
      }
    });
  }

  console.log(`[VOD全局资源] 命中 ${results.length} 条可用 m3u8 线路`);
  return results;
}
