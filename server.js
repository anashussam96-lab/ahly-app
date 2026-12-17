// سيرفر تطبيق "نسر الأهلي" — بيجمع الأخبار والمباريات والنتيجة المباشرة
// يشتغل على Node.js 18 أو أحدث، من غير أي مكتبات خارجية.
// التشغيل: node server.js  ثم افتح http://localhost:3000

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const MOCK = process.env.MOCK === '1';
const PUBLIC = path.join(__dirname, 'public');
const SOURCES = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8'));
const TEAM_ID = String(SOURCES.espnTeamId || '10207');
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const UA = 'Mozilla/5.0 (compatible; AhlyFanApp/1.0)';

// ---------- كاش بسيط في الذاكرة ----------
const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  try {
    const v = await fn();
    cache.set(key, { t: Date.now(), v });
    return v;
  } catch (e) {
    if (hit) return hit.v; // لو المصدر وقع رجّع آخر نسخة
    throw e;
  }
}

async function get(url, type = 'json') {
  if (MOCK) return mockGet(url, type);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar,en;q=0.8' }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return type === 'json' ? r.json() : r.text();
  } finally {
    clearTimeout(timer);
  }
}

// ---------- المباريات (ESPN) ----------
const LEAGUES_AR = {
  'egy.1': 'الدوري المصري',
  'egy.cup': 'كأس مصر',
  'egy.super_cup': 'السوبر المصري',
  'egy.league_cup': 'كأس الرابطة',
  'caf.champions': 'دوري أبطال أفريقيا',
  'caf.confed': 'الكونفدرالية الأفريقية',
  'caf.super_cup': 'السوبر الأفريقي',
  'fifa.cwc': 'كأس العالم للأندية',
  'fifa.intercontinental_cup': 'كأس القارات للأندية',
  'club.friendly': 'ودية',
};

function normEvent(ev) {
  const comp = ev.competitions?.[0] || {};
  const st = comp.status || ev.status || {};
  const teams = (comp.competitors || []).map(c => ({
    id: String(c.team?.id || c.id),
    name: c.team?.displayName || c.team?.location || '',
    short: c.team?.shortDisplayName || c.team?.abbreviation || '',
    logo: c.team?.logos?.[0]?.href || c.team?.logo || '',
    home: c.homeAway === 'home',
    score: c.score == null ? null : (typeof c.score === 'object' ? c.score.displayValue : String(c.score)),
    winner: !!c.winner,
    agg: c.score?.aggregateScore ?? null,
  })).sort((a, b) => (b.home ? 1 : 0) - (a.home ? 1 : 0));
  const slug = ev.league?.slug || ev.__slug || '';
  return {
    id: String(ev.id),
    date: ev.date,
    timeValid: ev.timeValid !== false && comp.timeValid !== false,
    league: slug,
    leagueAr: LEAGUES_AR[slug] || ev.league?.name || ev.season?.displayName || '',
    round: ev.seasonType?.name || '',
    leg: comp.leg?.displayValue || '',
    venue: comp.venue?.fullName || '',
    city: comp.venue?.address?.city || '',
    state: st.type?.state || 'pre', // pre | in | post
    statusName: st.type?.name || '',
    statusDetail: st.type?.shortDetail || '',
    clock: st.displayClock || '',
    period: st.period || 0,
    teams,
    note: (comp.notes || []).find(n => n.headline)?.headline || '',
    link: (ev.links || []).find(l => l.rel?.includes('summary') && l.rel?.includes('desktop'))?.href || '',
  };
}

async function teamSchedule(slug, fixture) {
  const url = `${ESPN}/${slug}/teams/${TEAM_ID}/schedule${fixture ? '?fixture=true' : ''}`;
  const j = await get(url);
  return (j.events || []).map(e => { if (!e.league) e.__slug = slug; return e; });
}

async function matches() {
  return cached('matches', 60_000, async () => {
    const slugs = ['all', ...(SOURCES.extraLeagues || [])];
    const jobs = [];
    for (const s of slugs) for (const f of [false, true]) jobs.push(teamSchedule(s, f).catch(() => []));
    const all = (await Promise.all(jobs)).flat();
    const byId = new Map();
    for (const e of all) if (!byId.has(String(e.id))) byId.set(String(e.id), normEvent(e));
    const list = [...byId.values()].sort((a, b) => new Date(a.date) - new Date(b.date));
    // تحديث النتيجة الحية من الـ scoreboard لو فيه ماتش شغال أو قريب
    const now = Date.now();
    const hot = list.filter(m => m.state === 'in' || (m.state === 'pre' && Math.abs(new Date(m.date) - now) < 3 * 3600e3));
    await Promise.all(hot.map(async m => {
      try {
        const { _summary, teams, ...rest } = await liveCore(m.league, m.id);
        Object.assign(m, rest);
        for (const t of teams || []) { const mt = m.teams.find(x => x.id === t.id); if (mt) mt.score = t.score; }
      } catch {}
    }));
    return list;
  });
}

async function liveCore(slug, id) {
  const j = await get(`${ESPN}/${slug}/summary?event=${id}`);
  const comp = j.header?.competitions?.[0] || {};
  const st = comp.status || {};
  const teams = (comp.competitors || []).map(c => ({
    id: String(c.team?.id || c.id),
    name: c.team?.displayName || '',
    short: c.team?.abbreviation || '',
    logo: c.team?.logos?.[0]?.href || c.team?.logo || '',
    home: c.homeAway === 'home',
    score: c.score ?? null,
    winner: !!c.winner,
  })).sort((a, b) => (b.home ? 1 : 0) - (a.home ? 1 : 0));
  return {
    state: st.type?.state || 'pre',
    statusName: st.type?.name || '',
    statusDetail: st.type?.shortDetail || '',
    clock: st.displayClock || '',
    period: st.period || 0,
    teams: teams.length ? teams : undefined,
    _summary: j,
  };
}

async function matchDetail(slug, id) {
  if (!/^\d+$/.test(id) || !/^[a-z0-9._]+$/.test(slug)) throw new Error('bad id');
  return cached(`m:${slug}:${id}`, 20_000, async () => {
    const core = await liveCore(slug, id);
    const j = core._summary; delete core._summary;
    const events = (j.keyEvents || []).map(k => ({
      type: k.type?.type || k.type?.text || '',
      text: k.type?.text || '',
      clock: k.clock?.displayValue || '',
      team: String(k.team?.id || ''),
      who: (k.participants || []).map(p => p.athlete?.displayName).filter(Boolean),
      scoring: !!k.scoringPlay,
    })).filter(k => k.clock || k.scoring);
    const stats = {};
    for (const t of j.boxscore?.teams || []) {
      for (const s of t.statistics || []) {
        (stats[s.name] ||= { label: s.label || s.name, v: {} }).v[String(t.team?.id)] = s.displayValue;
      }
    }
    const lineups = (j.rosters || []).map(r => ({
      team: String(r.team?.id || ''),
      formation: r.formation || '',
      players: (r.roster || []).filter(p => p.starter).map(p => ({ n: p.jersey || '', name: p.athlete?.displayName || '' })),
    }));
    return { id, league: slug, ...core, events, stats, lineups };
  });
}

// ---------- الأخبار (RSS) ----------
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
    let link = strip(tag(b, 'link')) || attr(b, 'link', 'href');
    const date = strip(tag(b, 'pubDate')) || strip(tag(b, 'published')) || strip(tag(b, 'updated'));
    let source = strip(tag(b, 'source')) || feed.name;
    // جوجل نيوز بيحط اسم المصدر في آخر العنوان: "العنوان - المصدر"
    if (feed.kind === 'google' && source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    const img = attr(b, 'media:thumbnail', 'url') || attr(b, 'media:content', 'url') || attr(b, 'enclosure', 'url') ||
      (decode(tag(b, 'description')).match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '';
    const desc = feed.kind === 'google' ? '' : strip(tag(b, 'description') || tag(b, 'media:description') || tag(b, 'summary')).slice(0, 240);
    if (!title || !link) continue;
    items.push({ title, link, date: date ? new Date(date).toISOString() : null, source, img, desc, platform: feed.platform || 'web' });
  }
  return items;
}

let ytChannel = null;
async function youtubeFeedUrl(handle) {
  if (ytChannel) return ytChannel;
  const html = await get(`https://www.youtube.com/${handle}`, 'text');
  const m = html.match(/"channelId":"(UC[\w-]{22})"/) || html.match(/channel_id=(UC[\w-]{22})/);
  if (!m) throw new Error('no channel id');
  return (ytChannel = `https://www.youtube.com/feeds/videos.xml?channel_id=${m[1]}`);
}

function googleNewsUrl(q, lang = 'ar') {
  const p = lang === 'ar' ? 'hl=ar&gl=EG&ceid=EG:ar' : 'hl=en-US&gl=US&ceid=US:en';
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${p}`;
}

function normTitle(t) { return t.replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 60); }

async function news() {
  return cached('news', 5 * 60_000, async () => {
    const feeds = [];
    for (const g of SOURCES.googleNews || []) feeds.push({ ...g, kind: 'google', url: googleNewsUrl(g.q, g.lang) });
    for (const f of SOURCES.rss || []) feeds.push({ ...f, kind: 'rss' });
    for (const f of SOURCES.facebookRss || []) feeds.push({ ...f, kind: 'rss', platform: 'facebook' });
    if (SOURCES.youtubeHandle) {
      try { feeds.push({ name: 'قناة الأهلي - يوتيوب', kind: 'rss', platform: 'youtube', url: await youtubeFeedUrl(SOURCES.youtubeHandle) }); } catch {}
    }
    const results = await Promise.all(feeds.map(async f => {
      try { return parseFeed(await get(f.url, 'text'), f).map(i => ({ ...i, platform: f.platform || i.platform })); }
      catch { return []; }
    }));
    const kw = (SOURCES.mustMatch || []).map(s => s.toLowerCase());
    const seen = new Set();
    const out = [];
    for (const it of results.flat().sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))) {
      const k = normTitle(it.title);
      if (seen.has(k)) continue;
      // فلتر: لازم الخبر يخص الأهلي (ما عدا يوتيوب وفيسبوك الرسميين)
      if (it.platform === 'web' && kw.length && !kw.some(w => (it.title + ' ' + it.desc).toLowerCase().includes(w))) continue;
      seen.add(k);
      out.push(it);
      if (out.length >= 150) break;
    }
    return { updated: new Date().toISOString(), items: out, pages: SOURCES.socialPages || [] };
  });
}

// ---------- صور الشعارات (بروكسي عشان الكاش) ----------
async function proxyImage(u, res) {
  if (!/^https:\/\/(a\.espncdn\.com|[\w-]+\.ytimg\.com|lh\d\.googleusercontent\.com)\//.test(u)) { res.writeHead(400); return res.end(); }
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
  res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'image/png', 'Cache-Control': 'public, max-age=86400' });
  res.end(Buffer.from(await r.arrayBuffer()));
}

// ---------- وضع التجربة بدون إنترنت ----------
function mockGet(url, type) {
  const dir = path.join(__dirname, 'test', 'fixtures');
  if (url.includes('/summary')) return JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8'));
  if (url.includes('/schedule')) {
    if (!url.includes('/all/')) return { events: [] };
    return JSON.parse(fs.readFileSync(path.join(dir, url.includes('fixture') ? 'fixtures.json' : 'results.json'), 'utf8'));
  }
  if (url.includes('youtube.com/@')) return '"channelId":"UCxxxxxxxxxxxxxxxxxxxxxx"';
  if (url.includes('youtube')) return fs.readFileSync(path.join(dir, 'youtube.xml'), 'utf8');
  if (url.includes('news.google')) return fs.readFileSync(path.join(dir, 'gnews.xml'), 'utf8');
  throw new Error('no mock');
}

// ---------- السيرفر ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/matches') return send(res, 200, { teamId: TEAM_ID, updated: new Date().toISOString(), matches: await matches() });
    if (u.pathname === '/api/news') return send(res, 200, await news());
    const m = u.pathname.match(/^\/api\/match\/([a-z0-9._]+)\/(\d+)$/);
    if (m) return send(res, 200, await matchDetail(m[1], m[2]));
    if (u.pathname === '/img' && MOCK) { res.writeHead(302, { Location: '/eagle.svg' }); return res.end(); }
    if (u.pathname === '/img') return await proxyImage(u.searchParams.get('u') || '', res);

    let file = path.normalize(path.join(PUBLIC, u.pathname === '/' ? 'index.html' : u.pathname));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    send(res, 502, { error: String(e.message || e) });
  }
});

server.listen(PORT, () => console.log(`نسر الأهلي شغال على http://localhost:${PORT}${MOCK ? ' (وضع التجربة)' : ''}`));
