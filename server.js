// نسر الأهلي — بيجمع الأخبار والمباريات والنتيجة المباشرة
// Node.js 18+ ومن غير أي مكتبات.
//   node server.js        يشغّل سيرفر على http://localhost:3000
//   node server.js build  يكتب البيانات في public/data (ده اللي GitHub بيشغّله كل 10 دقايق)

const http = require('http');
const fs = require('fs');
const path = require('path');
const { ESPN, normEvent, parseSummary } = require('./public/espn.js');

const PORT = process.env.PORT || 3000;
const MOCK = process.env.MOCK === '1';
const PUBLIC = path.join(__dirname, 'public');
const SOURCES = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8'));
const TEAM_ID = String(SOURCES.espnTeamId || '10207');
const UA = 'Mozilla/5.0 (compatible; AhlyFanApp/1.0)';

// ---------- كاش بسيط ----------
const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  try {
    const v = await fn();
    cache.set(key, { t: Date.now(), v });
    return v;
  } catch (e) {
    if (hit) return hit.v;
    throw e;
  }
}

async function get(url, type = 'json', headers = {}) {
  if (MOCK) return mockGet(url, type);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar,en;q=0.8', ...headers }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return type === 'json' ? r.json() : r.text();
  } finally {
    clearTimeout(timer);
  }
}

// ---------- موقع الأهلي الرسمي ----------
const OFFICIAL = 'https://board.alahlyegypt.com/api';
const OFFICIAL_SITE = 'https://www.alahlyegypt.com';
const offGet = p => get(OFFICIAL + p, 'json', { 'X-localization': 'ar', Accept: 'application/json' });
const COMP_AR = { 'الدوري العام': 'الدوري المصري', 'الدوري الممتاز': 'الدوري المصري', 'كأس الكونفدرالية': 'الكونفدرالية الأفريقية' };

// الموقع بيكتب المواعيد بتوقيت القاهرة
function cairoISO(d, t = '00:00:00') {
  const guess = new Date(`${d}T${t.slice(0, 8)}Z`);
  if (isNaN(guess)) return null;
  const o = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(guess).map(x => [x.type, x.value]));
  const off = Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute) - guess.getTime();
  return new Date(guess.getTime() - off).toISOString();
}

function officialMatch(m) {
  const [hs, as] = String(m.score || '').split('-').map(x => x.trim());
  const played = hs !== undefined && hs !== '' && as !== undefined && as !== '';
  const team = (name, logo, home, score) => ({ id: name.trim() === 'الأهلي' ? TEAM_ID : 'o:' + name.trim(), name: name.trim(), logo, home, score: played ? score : null, winner: false });
  const date = cairoISO(m.date, m.time || '00:00:00');
  return {
    id: 'o' + (m.date || '').replace(/-/g, '') + (m.time || '').slice(0, 2),
    date, timeValid: !!m.time, league: '', leagueAr: COMP_AR[m.competition] || m.competition || '',
    leg: '', venue: '', state: played ? 'post' : 'pre', statusName: played ? 'STATUS_FULL_TIME' : '', clock: '',
    teams: [team(m.home_team, m.home_logo, true, hs), team(m.away_team, m.away_logo, false, as)], link: '', source: 'official',
  };
}

async function officialMatches() {
  const flat = d => Object.values(d?.matches || {}).flatMap(byMonth => Object.values(byMonth || {}).flat());
  const [sch, res] = await Promise.all([offGet('/results/matches-schedule').catch(() => ({})), offGet('/results/seasons').catch(() => ({}))]);
  return [...flat(res), ...flat(sch)].map(officialMatch).filter(m => m.date);
}

// بيانات صفحات Next.js مخزنة جوه self.__next_f.push(...)
function nextPayload(html) {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
    try { out += JSON.parse('"' + m[1] + '"'); } catch {}
  }
  return out;
}
function jsonArrayAfter(text, key) {
  const i = text.indexOf(`"${key}":[`);
  if (i < 0) return [];
  let depth = 0, inStr = false, esc = false, start = text.indexOf('[', i);
  for (let j = start; j < text.length; j++) {
    const c = text[j];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') { depth--; if (depth === 0) { try { return JSON.parse(text.slice(start, j + 1)); } catch { return []; } } }
  }
  return [];
}

async function team() {
  return cached('team', 30 * 60_000, async () => {
    const html = await get(`${OFFICIAL_SITE}/ar/football/first-team`, 'text');
    const pay = nextPayload(html);
    const players = jsonArrayAfter(pay, 'players').map(p => ({ id: p.id, slug: p.slug, name: String(p.name || '').replace(/\s+/g, ' ').trim(), position: p.position || '', image: p.image || '' }));
    const trophies = jsonArrayAfter(pay, 'trophies').map(t => ({ title: t.title, count: t.count, image: t.image || '' }));
    if (!players.length) throw new Error('no players');
    return { updated: new Date().toISOString(), players, trophies };
  });
}

async function officialNews() {
  const d = await offGet(`/news/search?q=${encodeURIComponent('الأهلي')}&page=1&limit=40`);
  return (d.news || []).map(n => ({
    title: n.title, link: `${OFFICIAL_SITE}/ar/news/article/${encodeURIComponent(n.slug)}`,
    date: n.published_at ? cairoISO(...String(n.published_at).split(' ')) : null,
    source: 'الموقع الرسمي للأهلي' + (n.category?.title ? ' · ' + n.category.title : ''),
    img: n.image || '', desc: String(n.intro || '').replace(/\u200f/g, '').slice(0, 240), platform: 'official',
    content: String(n.content || '').replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '').slice(0, 20000),
  }));
}

// ---------- المباريات ----------
async function teamSchedule(slug, fixture) {
  const j = await get(`${ESPN}/${slug}/teams/${TEAM_ID}/schedule${fixture ? '?fixture=true' : ''}`);
  return (j.events || []).map(e => { if (!e.league) e.__slug = slug; return e; });
}

async function summary(slug, id) {
  return parseSummary(await get(`${ESPN}/${slug}/summary?event=${id}`), id, slug);
}

async function matches() {
  return cached('matches', 60_000, async () => {
    const jobs = [];
    for (const s of ['all', ...(SOURCES.extraLeagues || [])]) for (const f of [false, true]) jobs.push(teamSchedule(s, f).catch(() => []));
    const byId = new Map();
    for (const e of (await Promise.all(jobs)).flat()) if (!byId.has(String(e.id))) byId.set(String(e.id), normEvent(e));
    const espn = [...byId.values()];
    // دمج مع الموقع الرسمي: الأسماء والشعارات العربي ومباريات الدوري والكأس
    const official = await officialMatches().catch(() => []);
    const used = new Set();
    for (const o of official) {
      // نفس البطولة وأقرب تاريخ (ESPN أحياناً بيكتب مواعيد مبدئية)
      const e = espn.filter(x => !used.has(x) && x.leagueAr === o.leagueAr && Math.abs(new Date(x.date) - new Date(o.date)) < 5 * 86400e3)
        .sort((x, y) => Math.abs(new Date(x.date) - new Date(o.date)) - Math.abs(new Date(y.date) - new Date(o.date)))[0];
      if (!e) continue;
      used.add(e);
      if (e.state === 'pre') { e.date = o.date; e.timeValid = o.timeValid; }
      for (const ot of o.teams) {
        const et = e.teams.find(t => t.home === ot.home);
        if (et) { et.name = ot.name; if (ot.logo) et.logo = ot.logo; if (e.state === 'pre' && ot.score != null) et.score = ot.score; }
      }
      if (e.state === 'pre' && o.state === 'post') e.state = 'post';
      o.merged = true;
    }
    const list = [...espn, ...official.filter(o => !o.merged)].sort((a, b) => new Date(a.date) - new Date(b.date));
    const now = Date.now();
    const hot = list.filter(m => m.league && (m.state === 'in' || (m.state === 'pre' && Math.abs(new Date(m.date) - now) < 3 * 3600e3)));
    await Promise.all(hot.map(async m => {
      try {
        const s = await summary(m.league, m.id);
        Object.assign(m, { state: s.state, statusName: s.statusName, clock: s.clock });
        for (const t of s.teams || []) { const mt = m.teams.find(x => x.id === t.id); if (mt) mt.score = t.score; }
      } catch {}
    }));
    return list;
  });
}

// ---------- الأخبار ----------
function decode(s = '') {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&');
}
const strip = s => decode(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? m[1] : ''; };
const attr = (x, t, a) => { const m = x.match(new RegExp(`<${t}[^>]*\\s${a}="([^"]*)"`, 'i')); return m ? decode(m[1]) : ''; };

function parseFeed(xml, feed) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    let title = strip(tag(b, 'title'));
    const link = strip(tag(b, 'link')) || attr(b, 'link', 'href');
    const date = strip(tag(b, 'pubDate')) || strip(tag(b, 'published')) || strip(tag(b, 'updated'));
    const source = strip(tag(b, 'source')) || feed.name;
    if (feed.kind === 'google' && source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    const img = attr(b, 'media:thumbnail', 'url') || attr(b, 'media:content', 'url') || attr(b, 'enclosure', 'url') ||
      (decode(tag(b, 'description')).match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '';
    const desc = feed.kind === 'google' ? '' : strip(tag(b, 'description') || tag(b, 'media:description') || tag(b, 'summary')).slice(0, 240);
    if (!title || !link) continue;
    const content = feed.platform === 'facebook' ? decode(tag(b, 'description')).replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '').slice(0, 20000) : '';
    const d = date ? new Date(date) : null;
    items.push({ title, link, date: d && !isNaN(d) ? d.toISOString() : null, source, img, desc, platform: feed.platform || 'web', ...(content ? { content } : {}) });
  }
  return items;
}

async function youtubeFeedUrl(handle) {
  const html = await get(`https://www.youtube.com/${handle}`, 'text');
  const m = html.match(/"channelId":"(UC[\w-]{22})"/) || html.match(/channel_id=(UC[\w-]{22})/);
  if (!m) throw new Error('no channel id');
  return `https://www.youtube.com/feeds/videos.xml?channel_id=${m[1]}`;
}

function googleNewsUrl(q, lang = 'ar') {
  const p = lang === 'ar' ? 'hl=ar&gl=EG&ceid=EG:ar' : 'hl=en-US&gl=US&ceid=US:en';
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${p}`;
}

function idOf(s) {
  let h = 5381;
  for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

async function news() {
  return cached('news', 5 * 60_000, async () => {
    const feeds = [];
    for (const g of SOURCES.googleNews || []) feeds.push({ ...g, kind: 'google', url: googleNewsUrl(g.q, g.lang) });
    for (const f of SOURCES.rss || []) feeds.push({ ...f, kind: 'rss' });
    for (const f of SOURCES.facebookRss || []) feeds.push({ ...f, kind: 'rss', platform: 'facebook' });
    if (SOURCES.youtubeHandle) {
      try { feeds.push({ name: 'قناة الأهلي - يوتيوب', kind: 'rss', platform: 'youtube', url: await youtubeFeedUrl(SOURCES.youtubeHandle) }); } catch {}
    }
    const results = [await officialNews().catch(() => [])];
    results.push(...await Promise.all(feeds.map(async f => {
      try { const r = parseFeed(await get(f.url, 'text'), f).map(i => ({ ...i, platform: f.platform || i.platform })); console.log(`feed ${f.name}: ${r.length}`); return r; }
      catch (e) { console.log(`feed ${f.name}: failed ${e.message}`); return []; }
    })));
    const kw = (SOURCES.mustMatch || []).map(s => s.toLowerCase());
    const seen = new Set();
    const out = [];
    let webCount = 0;
    for (const it of results.flat().sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))) {
      const k = it.title.replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 60);
      if (seen.has(k)) continue;
      if (it.platform === 'web' && kw.length && !kw.some(w => (it.title + ' ' + it.desc).toLowerCase().includes(w))) continue;
      seen.add(k);
      it.id = idOf(it.link);
      if (it.platform === 'web' && webCount >= 150) continue;
      if (it.platform === 'web') webCount++;
      out.push(it);
    }
    return { updated: new Date().toISOString(), items: out, pages: SOURCES.socialPages || [] };
  });
}

// ---------- وضع التجربة ----------
function mockGet(url) {
  const dir = path.join(__dirname, 'test', 'fixtures');
  const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
  if (url.includes('/summary')) return JSON.parse(read('summary.json'));
  if (url.includes('/schedule')) return url.includes('/all/') ? JSON.parse(read(url.includes('fixture') ? 'fixtures.json' : 'results.json')) : { events: [] };
  if (url.includes('youtube.com/@')) return '"channelId":"UCxxxxxxxxxxxxxxxxxxxxxx"';
  if (url.includes('youtube')) return read('youtube.xml');
  if (url.includes('news.google')) return read('gnews.xml');
  throw new Error('no mock');
}

// ---------- build: ملفات ثابتة لـ GitHub Pages ----------
async function build() {
  const out = path.join(PUBLIC, 'data');
  fs.mkdirSync(out, { recursive: true });
  const ms = await matches();
  const details = {};
  for (const m of ms.filter(x => x.state === 'in' || (x.state === 'post' && Date.now() - new Date(x.date) < 6 * 3600e3))) {
    try { details[m.id] = await summary(m.league, m.id); } catch {}
  }
  const n = await news();
  try { fs.writeFileSync(path.join(out, 'team.json'), JSON.stringify(await team())); } catch (e) { console.log('team failed', e.message); }
  fs.writeFileSync(path.join(out, 'matches.json'), JSON.stringify({ teamId: TEAM_ID, updated: new Date().toISOString(), matches: ms, details }));
  fs.writeFileSync(path.join(out, 'news.json'), JSON.stringify(n));
  console.log(`matches: ${ms.length}, news: ${n.items.length}, details: ${Object.keys(details).length}`);
  if (!ms.length && !n.items.length) process.exit(1);
}

// ---------- السيرفر ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const send = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

function serve() {
  http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    try {
      if (u.pathname === '/api/matches') return send(res, 200, { teamId: TEAM_ID, updated: new Date().toISOString(), matches: await matches() });
      if (u.pathname === '/api/news') return send(res, 200, await news());
      if (u.pathname === '/api/team') return send(res, 200, await team());
      const m = u.pathname.match(/^\/api\/match\/([a-z0-9._]+)\/(\d+)$/);
      if (m) return send(res, 200, await cached(`m:${m[1]}:${m[2]}`, 20_000, () => summary(m[1], m[2])));
      let file = path.normalize(path.join(PUBLIC, u.pathname === '/' ? 'index.html' : u.pathname));
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        if (u.pathname.startsWith('/data/')) return send(res, 404, { error: 'not found' });
        file = path.join(PUBLIC, 'index.html');
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      send(res, 502, { error: String(e.message || e) });
    }
  }).listen(PORT, () => console.log(`نسر الأهلي شغال على http://localhost:${PORT}${MOCK ? ' (وضع التجربة)' : ''}`));
}

if (process.argv[2] === 'build') build();
else serve();
