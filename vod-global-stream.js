// Rex 全局 VOD 资源模块（面向首页 TMDB 详情页）
// 纯明文本地导入，不含 18+ 源；支持电影、剧集、动漫按片名 + 季 + 集自动匹配 HLS 线路

WidgetMetadata = {
  id: "custom.vod.global.stream",
  title: "全网VOD全局资源",
  description: "给首页 TMDB 榜单详情页提供全局在线播放源：并发检索厂长、百度、优质1080、金鹰、暴风、非凡、魔都 7 个实测高速+老片老番覆盖源，自动匹配季集并返回直链 m3u8。",
  author: "wrs0918",
  version: "1.2.1",
  requiredVersion: "0.0.1",
  site: "https://github.com/wrs0918/rex-widgets",
  detailCacheDuration: 300,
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
      cacheDuration: 300,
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
const BAD_EP_RE = /预告|花絮|彩蛋|先导|pv|cm|sp|特辑|幕后|宣传|纯享|加更|精编|熟人局|陪看|超前|reaction|衍生|直播独家/i;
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
  // 纯8位日期（如 20240815、20250711上）返回 0，交由日期/顺序兜底处理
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

  // 剧集/动漫/综艺：先剔除花絮/纯享/加更/短剧合集(第1-20集)
  const valid = episodes.filter(ep => !BAD_EP_RE.test(ep.label) && !BUNDLE_EP_RE.test(ep.label));
  const pool = valid.length > 0 ? valid : episodes.filter(ep => !BUNDLE_EP_RE.test(ep.label));
  if (!pool.length) return null;

  // 1. 精确集号/期号匹配（若拆成上下集，优先选“上”或“(一)”或无后缀正片）
  const exactMatches = pool.filter(ep => parseEpisodeNum(ep.label) === targetEp);
  if (exactMatches.length > 0) {
    exactMatches.sort((a, b) => {
      const aRank = /下|\(二\)|（二）|\(三\)/.test(a.label) ? 2 : (/上|\(一\)|（一）/.test(a.label) ? 1 : 0);
      const bRank = /下|\(二\)|（二）|\(三\)/.test(b.label) ? 2 : (/上|\(一\)|（一）/.test(b.label) ? 1 : 0);
      return aRank - bRank;
    });
    return exactMatches[0];
  }

  // 2. 综艺日期匹配（若传入了该期播出日期 YYYY-MM-DD）
  if (airDate) {
    const ymd = String(airDate).replace(/[^0-9]/g, "").slice(0, 8);
    if (ymd.length === 8) {
      const byDate = pool.find(ep => ep.label.includes(ymd));
      if (byDate) return byDate;
    }
  }

  // 3. 日期型/顺序型兜底：若该列表是日期型综艺（parseEpisodeNum===0），按播出顺序取第 targetEp 期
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

  // 季数匹配（极其关键：处理 第二季 / 第三季）
  const vodSeason = extractSeasonNumber(rawName);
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

  let bestResult = null;
  for (const vod of allItems) {
    const groups = parsePlayGroups(vod);
    if (!groups.length) continue;
    const episodes = groups[0].episodes;
    const score = scoreCandidate(vod, ctx, episodes);
    if (score < 20) continue;
    const ep = pickEpisode(episodes, ctx.isTV, ctx.episode, ctx.airDate);
    if (!ep) continue;
    if (!bestResult || score > bestResult.score) {
      bestResult = { src, vod, ep, score };
    }
  }
  return bestResult;
}

function buildSearchKeywords(ctx) {
  const list = [];
  const add = s => {
    const t = String(s || "").trim();
    if (t && !list.includes(t)) list.push(t);
  };

  if (ctx.isTV && ctx.season >= 2) {
    // 第2季及以上优先搜带季名的词，避免某些站默认只返回前20条里没有新季
    add(`${ctx.baseTitle}第${intToCn(ctx.season)}季`);
    add(`${ctx.baseTitle} 第${ctx.season}季`);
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
  const year = extractYear(p.premiereDate || p.releaseDate || p.year);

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

  const ctx = {
    rawTitle,
    baseTitle,
    normQuery: normalizeTitle(rawTitle),
    normBase: normalizeTitle(baseTitle),
    isTV,
    season: effectiveSeason,
    episode,
    year,
    airDate: p.airDate || p.episodeAirDate || ""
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

  const hits = settled.filter(Boolean);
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
