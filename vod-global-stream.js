// Rex 全局 VOD 资源模块（面向首页 TMDB 详情页）
// 纯明文本地导入，不含 18+ 源；支持电影、剧集、动漫按片名 + 季 + 集自动匹配 HLS 线路

WidgetMetadata = {
  id: "custom.vod.global.stream",
  title: "全网VOD全局资源",
  description: "给首页 TMDB 榜单详情页提供全局在线播放源：并发检索厂长、百度、优质1080、金鹰、暴风、非凡、魔都 7 个实测高速+老片老番覆盖源，自动匹配季集并返回直链 m3u8。",
  author: "wrs0918",
  version: "1.3.1",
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
  "十一": 11, "十二": 12, "十三": 13, "十四": 14, "十五": 15
};

const BAD_TYPE_RE = /短剧|爽剧|脑洞|伦理|福利|写真|解说|预告|花絮|资讯|体育|足球|篮球/;
const BAD_EP_RE = /预告|花絮|彩蛋|先导|pv|cm|sp|特辑|幕后|宣传|纯享|加更|精编|熟人局|陪看|超前|reaction|衍生|直播|发布会|档案|直拍|专访|立意片|悄悄话|尊享|剧透|看点|抢先看|彩排|vlog|饭拍|未播|会员|加长|升级|切片|舞台|探班|番外|揭秘|陪你看|高分|沉浸版|收工了|后采|复盘|企划|加料|周报|秘闻|营业|吃瓜|聚会/i;
const BUNDLE_EP_RE = /第?\s*\d+\s*[-~—至]\s*\d+\s*[集话話期]/;

function cnToInt(str) {
  if (!str) return 0;
  const s = String(str).trim();
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (CN_NUM_MAP[s] !== undefined) return CN_NUM_MAP[s];
  if (s.startsWith("十") && s.length === 2 && CN_NUM_MAP[s[1]] !== undefined) {
    return 10 + CN_NUM_MAP[s[1]];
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
  // 识别“快乐老家2”“歌手2”这类紧跟主片名后的单/双位季号（排除4位年份如 2024，且要求原片名不以数字结尾）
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

function extractDateYMD(label) {
  const m = String(label || "").match(/((?:19|20)\d{2})[-./]?(\d{2})[-./]?(\d{2})/);
  if (!m) return 0;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return 0;
  return y * 10000 + mo * 100 + d;
}

function ymdToEpochDay(ymd) {
  if (!ymd || ymd < 19000101) return 0;
  const y = Math.floor(ymd / 10000);
  const m = Math.floor((ymd % 10000) / 100);
  const d = ymd % 100;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function partOrderRank(label) {
  const s = String(label || "");
  if (/下|\(二\)|（二）|\(2\)/.test(s)) return 2;
  if (/\(三\)|（三）|\(3\)/.test(s)) return 3;
  if (/\(四\)|（四）|\(4\)/.test(s)) return 4;
  if (/\(五\)|（五）|\(5\)/.test(s)) return 5;
  if (/\(六\)|（六）|\(6\)/.test(s)) return 6;
  if (/上2|下2/.test(s)) return 2;
  if (/上1|上|\(一\)|（一）|\(1\)/.test(s)) return 1;
  return 0;
}

function isDateLabeledList(pool) {
  if (!pool || pool.length < 2) return false;
  let dated = 0;
  for (const ep of pool) {
    if (extractDateYMD(ep.label) > 0) dated++;
  }
  return dated >= Math.ceil(pool.length * 0.5);
}

function clusterDateEpisodes(pool) {
  // 按日期升序，把同一天或相邻 <= 3 天的连续拆集（上/下/(一)/(二)/次日下集）聚合成同一个“播期”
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
    // 同一播期组内优先最早首播日（正片首播日，避免挑到周末加更/收工篇），同日再按 正片 > 上/(一) > 下/(二)
    if (a.ymd !== b.ymd) return a.ymd - b.ymd;
    const rDiff = partOrderRank(a.ep.label) - partOrderRank(b.ep.label);
    if (rDiff !== 0) return rDiff;
    return a.ep.label.length - b.ep.label.length;
  });
  return sorted[0].ep;
}

function parseEpisodeNum(label) {
  const s = String(label || "").trim();
  if (!s || BAD_EP_RE.test(s) || BUNDLE_EP_RE.test(s)) return -1;
  // 先匹配明确的 "第N集/期/话"（排除8位日期如 第20240510期）
  let m = s.match(/第\s*0*(\d{1,4})\s*[集话話期回]/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0 && n < 2000) return n;
  }
  // 匹配 "20260703第1期(一)" 这类日期+期号混合标签
  m = s.match(/(?:19|20)\d{6}.*?第\s*0*(\d{1,3})\s*[集话話期回]/);
  if (m) return parseInt(m[1], 10);
  // 匹配 EP01 / E01 / S01E01
  m = s.match(/(?:^|[^\d])(?:ep?|s\d+e)\s*0*(\d{1,4})(?:[^\d]|$)/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0 && n < 2000) return n;
  }
  // 纯8位日期（如 20240815、20250711上）返回 0，交由日期匹配/播期聚类处理
  if (/(?:19|20)\d{6}/.test(s)) return 0;
  m = s.match(/^0*(\d{1,4})\s*[集话話期回]?$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0 && n < 2000) return n;
  }
  return 0;
}

function pickEpisode(episodes, isTV, targetEp, airDate) {
  if (!episodes || episodes.length === 0) return null;
  if (!isTV) {
    // 电影：优先蓝光/4K/1080P/HD/正片/国语/中字，避开 TC/枪版/预告
    let best = null;
    let bestScore = -999;
    for (const ep of episodes) {
      if (BAD_EP_RE.test(ep.label) || BUNDLE_EP_RE.test(ep.label)) continue;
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

  // 剧集/动漫/综艺：先剔除花絮/纯享/加更/直拍/发布会/短剧合集
  const valid = episodes.filter(ep => !BAD_EP_RE.test(ep.label) && !BUNDLE_EP_RE.test(ep.label));
  const pool = valid.length > 0 ? valid : episodes.filter(ep => !BUNDLE_EP_RE.test(ep.label));
  if (!pool.length) return null;

  const isDated = isDateLabeledList(pool);
  const targetYmd = airDate ? extractDateYMD(airDate) : 0;
  const targetDay = targetYmd > 0 ? ymdToEpochDay(targetYmd) : 0;

  // 1. 综艺精确播出日期匹配（最高优先级：来自 TMDB 单集 air_date，±2 天窗口防跨零点/次日上线）
  if (targetDay > 0 && isDated) {
    const near = [];
    for (const ep of pool) {
      const ymd = extractDateYMD(ep.label);
      if (ymd > 0) {
        const diff = Math.abs(ymdToEpochDay(ymd) - targetDay);
        if (diff <= 2) {
          near.push({ ep, ymd, diff });
        }
      }
    }
    if (near.length > 0) {
      near.sort((a, b) => {
        if (a.diff !== b.diff) return a.diff - b.diff;
        const aExact = parseEpisodeNum(a.ep.label) === targetEp ? 0 : 1;
        const bExact = parseEpisodeNum(b.ep.label) === targetEp ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const rDiff = partOrderRank(a.ep.label) - partOrderRank(b.ep.label);
        if (rDiff !== 0) return rDiff;
        return a.ep.label.length - b.ep.label.length;
      });
      return near[0].ep;
    }
  }

  // 2. 精确集号/期号匹配（如 第02集 / 20260501第2期）
  // 如果已知单集播出日期，则过滤掉日期相差超过 14 天的同名衍生期号（如“番外篇第4期”被标成“20260912第4期”）
  const exactMatches = pool.filter(ep => {
    if (parseEpisodeNum(ep.label) !== targetEp) return false;
    if (targetDay > 0 && isDated) {
      const ymd = extractDateYMD(ep.label);
      if (ymd > 0 && Math.abs(ymdToEpochDay(ymd) - targetDay) > 14) return false;
    }
    return true;
  });
  if (exactMatches.length > 0) {
    exactMatches.sort((a, b) => {
      const rDiff = partOrderRank(a.label) - partOrderRank(b.label);
      if (rDiff !== 0) return rDiff;
      return a.label.length - b.label.length;
    });
    return exactMatches[0];
  }

  // 3. 日期型综艺播期聚类兜底（把同一周/3天内的 上/下/(一)/(二) 合并为一期，彻底避免切第2/3集还在第一期日期）
  if (isDated) {
    // 若已从 TMDB 拿到单集精确首播日，且前面 ±2 天与精确期号均未命中，
    // 放宽到 ±4 天尝试一次；若该源仍无当期片源（即该源漏更了这一期），宁缺毋滥，避免返回错期的视频
    if (targetDay > 0) {
      let bestRelaxed = null;
      let bestDiff = 999;
      for (const ep of pool) {
        const ymd = extractDateYMD(ep.label);
        if (ymd > 0) {
          const diff = Math.abs(ymdToEpochDay(ymd) - targetDay);
          if (diff <= 4 && diff < bestDiff) {
            bestDiff = diff;
            bestRelaxed = ep;
          }
        }
      }
      return bestRelaxed;
    }
    const clusters = clusterDateEpisodes(pool);
    if (targetEp >= 1 && targetEp <= clusters.length) {
      return pickBestInCluster(clusters[targetEp - 1].items);
    }
  }

  // 4. 普通顺序列表兜底
  if (targetEp >= 1 && targetEp <= pool.length) {
    const candidate = pool[targetEp - 1];
    const parsed = parseEpisodeNum(candidate.label);
    if (parsed === 0 || parsed === targetEp) return candidate;
  }
  return null;
}

function scoreCandidate(vod, ctx, episodes) {
  const rawName = String(vod.vod_name || "").trim();
  const typeName = String(vod.type_name || "").trim();
  const vodYear = extractYear(vod.vod_year);
  const normVod = normalizeTitle(rawName);
  const normVodBase = normalizeTitle(stripSeasonSuffix(rawName));

  // 必须至少包含规范化后的主片名（或高度重叠）
  const exactBaseMatch = normVodBase === ctx.normBase || normVod === ctx.normQuery;
  const startsWithBase = normVod.startsWith(ctx.normBase);
  const containsBase = normVod.includes(ctx.normBase);
  if (!exactBaseMatch && !startsWithBase && !containsBase) return -999;

  let score = 0;

  // 屏蔽短剧/解说/预告误匹配（除非搜索词本身含短剧）
  if (BAD_TYPE_RE.test(typeName) && !/短剧/.test(ctx.rawTitle)) {
    score -= 100;
  }
  // 防止《庆余年之xxx》衍生短剧误匹配《庆余年》
  if (!exactBaseMatch && startsWithBase) {
    const tail = rawName.slice(ctx.baseTitle.length).trim();
    if (/^[之：:，,·]/.test(tail) && !/^第/.test(tail)) {
      score -= 60;
    }
  }

  // 标题匹配度
  if (exactBaseMatch) score += 60;
  else if (startsWithBase) score += 25;
  else score += 10;

  // 标题长度差惩罚（越干净越精准）
  const lenDiff = Math.abs(normVodBase.length - ctx.normBase.length);
  score -= Math.min(lenDiff * 4, 40);

  // 季数匹配（极其关键：处理 第二季 / 第三季 / 快乐老家2）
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
        // 没写季数的条目通常是第一季；目标 >= 2 季时大幅降权，避免第一季混入第二季线路
        score -= 50;
      }
    } else {
      // 目标第 1 季
      if (vodSeason === 1 || vodSeason === 0) score += 25;
      else if (vodSeason >= 2) score -= 80;
    }
    // 剧集要求至少能覆盖目标集数
    if (episodes.length < ctx.episode) {
      score -= 30;
    }
  } else {
    // 电影：排除明显季播剧或超多集剧集
    if (vodSeason >= 1) score -= 50;
    if (episodes.length > 6) score -= 45;
    if (/电影|动作片|喜剧片|爱情片|科幻片|恐怖片|剧情片|战争片|动画片|纪录片/.test(typeName)) {
      score += 20;
    }
  }

  // 年份加成
  if (ctx.year && vodYear) {
    const diff = Math.abs(ctx.year - vodYear);
    if (diff === 0) score += 20;
    else if (diff === 1) score += 10;
    else if (diff >= 3 && !ctx.isTV) score -= 25;
  }

  return score;
}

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

// 注意：Rex 使用 JavaScriptCore (JSContext) 沙箱，不提供浏览器 setTimeout；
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
      // 如果第一个关键词已经找到高置信匹配，就不发第二次请求以提速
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

async function resolveEpisodeAirDateFromTmdb(tmdbId, baseTitle, season, episode) {
  if (typeof Widget === "undefined" || !Widget.tmdb || typeof Widget.tmdb.get !== "function") {
    return "";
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
    if (!tid) return "";

    // 优先查整季接口（Rex 进入详情页时已缓存该季数据，速度快且稳定）
    try {
      const seasonRes = await Widget.tmdb.get(`/tv/${tid}/season/${season}`, {
        params: { language: "zh-CN" }
      });
      const sd = parseResponseJson(seasonRes);
      const eps = (sd && Array.isArray(sd.episodes)) ? sd.episodes : [];
      const found = eps.find(e => Number(e.episode_number) === Number(episode));
      if (found && found.air_date) {
        return String(found.air_date).trim();
      }
    } catch (_) {}

    // 兜底查单集接口
    const epRes = await Widget.tmdb.get(`/tv/${tid}/season/${season}/episode/${episode}`, {
      params: { language: "zh-CN" }
    });
    const ed = parseResponseJson(epRes);
    if (ed && ed.air_date) {
      return String(ed.air_date).trim();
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
    // 第2季及以上优先搜带季名的词（同时覆盖“第N季”和“快乐老家2”写法）
    add(`${ctx.baseTitle}第${intToCn(ctx.season)}季`);
    add(`${ctx.baseTitle}${ctx.season}`);
  }
  add(ctx.baseTitle);
  // 处理含斜杠/冒号的标题（如 乱马1/2 -> 乱马，进击的巨人：最终季 -> 进击的巨人）
  if (/[\/:：·]/.test(ctx.baseTitle)) {
    const shortName = ctx.baseTitle.split(/[\/:：·]/)[0].trim();
    if (shortName.length >= 2) add(shortName);
  }
  return list.slice(0, 3);
}

async function resolveTitleFromTmdb(tmdbId, isTV) {
  if (!tmdbId || typeof Widget === "undefined" || !Widget.tmdb || typeof Widget.tmdb.get !== "function") {
    return "";
  }
  try {
    const path = `/${isTV ? "tv" : "movie"}/${tmdbId}`;
    const res = await Widget.tmdb.get(path, { params: { language: "zh-CN" } });
    const d = res && res.data ? res.data : res;
    if (d && typeof d === "object") {
      return String(d.name || d.title || d.original_name || d.original_title || "").trim();
    }
  } catch (_) {}
  return "";
}

async function loadResource(params) {
  const p = params || {};
  console.log("[VOD全局资源] 收到参数:", JSON.stringify(p));

  const seasonNum = parseInt(p.season, 10) || 0;
  const episodeNum = parseInt(p.episode, 10) || 0;
  const isTV = p.type === "tv" || p.mediaType === "tv" || seasonNum > 0 || episodeNum > 0;
  const season = isTV ? (seasonNum || 1) : 0;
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

  // 如果剧名里本身已经带了季数（如从外部传入），拆出纯净主标题
  const titleSeason = extractSeasonNumber(rawTitle);
  const baseTitle = stripSeasonSuffix(rawTitle) || rawTitle;
  const effectiveSeason = (isTV && season <= 1 && titleSeason >= 2) ? titleSeason : season;

  // 注意：Rex 在剧集/综艺详情页传入的 params.airDate 是“整部剧的首播日（即第1季第1集日期）”，
  // 切到第2/3/4集时 params.airDate 依然保持第1集日期！因此绝不能直接拿 p.airDate 当单集播出日，
  // 单集播出日统一通过 TMDB 季/集接口实时查询。
  const ctx = {
    rawTitle,
    baseTitle,
    normQuery: normalizeTitle(rawTitle),
    normBase: normalizeTitle(baseTitle),
    isTV,
    season: effectiveSeason,
    episode,
    year,
    episodeAirDate: p.episodeAirDate || ""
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

  // 如果检测到是日期型综艺列表，按需从 TMDB 查该单集精确首播日期（仅综艺触发，剧集/动漫零开销）
  if (ctx.isTV && !ctx.episodeAirDate && matchedSources.some(m => isDateLabeledList(m.episodes))) {
    const tmdbAirDate = await resolveEpisodeAirDateFromTmdb(
      p.tmdbId || p.tmdb_id,
      ctx.baseTitle,
      ctx.season,
      ctx.episode
    );
    if (tmdbAirDate) {
      ctx.episodeAirDate = tmdbAirDate;
      console.log(`[VOD全局资源] TMDB 单集播期锚定: S${ctx.season}E${ctx.episode} -> ${tmdbAirDate}`);
    }
  }

  const hits = [];
  for (const m of matchedSources) {
    const ep = pickEpisode(m.episodes, ctx.isTV, ctx.episode, ctx.episodeAirDate);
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
