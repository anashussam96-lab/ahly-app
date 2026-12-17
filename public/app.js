{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOC = 'ar-EG-u-nu-latn';
const img = u => u ? esc(u) : 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const logo = t => t.id === TEAM ? 'logo-sm.png?v=5' : img(t.logo);
const E = self.AhlyESPN;

const AR = {
  'Al Ahly': 'الأهلي', 'Zamalek': 'الزمالك', 'Pyramids FC': 'بيراميدز', 'Pyramids': 'بيراميدز', 'Al Masry': 'المصري',
  'Ismaily': 'الإسماعيلي', 'Ismaily SC': 'الإسماعيلي', 'Future FC': 'فيوتشر', 'Modern Sport FC': 'مودرن سبورت', 'Smouha': 'سموحة', 'Smouha SC': 'سموحة',
  'ENPPI': 'إنبي', 'Al Ittihad Alexandria': 'الاتحاد السكندري', 'Ittihad Alexandria': 'الاتحاد السكندري', 'National Bank of Egypt': 'البنك الأهلي',
  'Ceramica Cleopatra': 'سيراميكا كليوباترا', 'El Gouna': 'الجونة', 'ZED FC': 'زد', 'Pharco': 'فاركو', 'Tala\'ea El Gaish': 'طلائع الجيش',
  'El Mokawloon': 'المقاولون العرب', 'Arab Contractors': 'المقاولون العرب', 'Ghazl El Mahalla': 'غزل المحلة', 'Petrojet': 'بتروجت', 'Haras El Hodood': 'حرس الحدود',
  'El Geish': 'طلائع الجيش', 'Wadi Degla': 'وادي دجلة', 'Kahraba Ismailia': 'كهرباء الإسماعيلية', 'El Ismaily': 'الإسماعيلي', 'Misr Lel Makkasa': 'مصر للمقاصة',
  'Raja Casablanca': 'الرجاء', 'Wydad Casablanca': 'الوداد', 'Wydad AC': 'الوداد', 'Esperance de Tunis': 'الترجي', 'Espérance de Tunis': 'الترجي',
  'Mamelodi Sundowns': 'صن داونز', 'Simba SC': 'سيمبا', 'Young Africans': 'يانج أفريكانز', 'CR Belouizdad': 'شباب بلوزداد', 'TP Mazembe': 'مازيمبي',
  'Al Hilal Omdurman': 'الهلال السوداني', 'Al Merreikh': 'المريخ', 'Orlando Pirates': 'أورلاندو بايرتس', 'RS Berkane': 'نهضة بركان', 'Club Africain': 'الأفريقي',
  'Barcelona': 'برشلونة', 'Real Madrid': 'ريال مدريد', 'Inter Miami': 'إنتر ميامي', 'Palmeiras': 'بالميراس', 'FC Porto': 'بورتو',
  'Kitara FC': 'كيتارا', 'ASKO Kara': 'أسكو كارا', 'CD Primeiro de Agosto': 'بريميرو دي أجوستو',
};
const tn = t => AR[t?.name] || t?.name || '';

let TEAM = '10207', MATCHES = [], NEWS = { items: [], pages: [] }, DETAILS = {}, MODE = null, TEAMDATA = null;
let seg = 'next', comp = 'all', src = 'all', q = '';
let openMatch = null, lastScores = {};
let notify = false;
try { notify = localStorage.getItem('ahly-notify') === '1'; } catch {}

// ---------- أدوات ----------
const fmtDay = d => new Date(d).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = d => new Date(d).toLocaleTimeString(LOC, { hour: 'numeric', minute: '2-digit' });
const fmtMonth = d => new Date(d).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
function ago(d) {
  if (!d) return '';
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return 'دلوقتي';
  if (s < 3600) return `من ${Math.round(s / 60)} دقيقة`;
  if (s < 86400) return `من ${Math.round(s / 3600)} ساعة`;
  if (s < 7 * 86400) return `من ${Math.round(s / 86400)} يوم`;
  return fmtDay(d);
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 4500);
}
async function getJSON(p) {
  const r = await fetch(p, { cache: 'no-store' });
  if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw new Error(r.status);
  return r.json();
}
// بيشتغل مع السيرفر (api/...) أو كموقع ثابت على GitHub Pages (data/*.json)
async function api(name) {
  if (MODE !== 'static') {
    try { const d = await getJSON(`api/${name}`); MODE = 'server'; return d; }
    catch (e) { if (MODE === 'server') throw e; }
  }
  const d = await getJSON(`data/${name}.json?t=${Date.now()}`);
  MODE = 'static';
  return d;
}
// تفاصيل ماتش: من السيرفر، أو من ESPN مباشرة، أو من آخر نسخة محفوظة
async function matchDetail(m) {
  if (!m.league) throw new Error('official only');
  if (MODE === 'server') return getJSON(`api/match/${encodeURIComponent(m.league)}/${encodeURIComponent(m.id)}`);
  try { return E.parseSummary(await getJSON(`${E.ESPN}/${m.league}/summary?event=${m.id}`), m.id, m.league); }
  catch { if (DETAILS[m.id]) return DETAILS[m.id]; throw new Error('no detail'); }
}
const ahly = m => m.teams.find(t => t.id === TEAM);
const opp = m => m.teams.find(t => t.id !== TEAM);
function result(m) {
  const a = ahly(m), o = opp(m);
  if (!a || !o || m.state !== 'post') return '';
  const x = +a.score, y = +o.score;
  if (a.winner || x > y) return 'w';
  if (o.winner || y > x) return 'l';
  return 'd';
}
const RES_AR = { w: 'ف', d: 'ت', l: 'خ' };
function statusAr(m) {
  if (m.state === 'in') {
    if (/HALFTIME|HALF_TIME/.test(m.statusName)) return 'استراحة';
    if (/PENALT|SHOOTOUT/.test(m.statusName)) return 'ركلات ترجيح';
    return m.clock ? '\u2066' + m.clock + '\u2069' : 'مباشر';
  }
  if (m.state === 'post') {
    if (/POSTPONED/.test(m.statusName)) return 'تأجلت';
    if (/CANCEL/.test(m.statusName)) return 'اتلغت';
    if (/AET|EXTRA/.test(m.statusName)) return 'بعد الوقت الإضافي';
    if (/PEN/.test(m.statusName)) return 'بعد ركلات الترجيح';
    return 'انتهت';
  }
  const t = Date.now() - new Date(m.date);
  if (t > 0 && t < 130 * 60e3) return 'جارية الآن';
  return m.timeValid ? fmtTime(m.date) : 'الموعد لسه';
}

// ---------- الهيرو ----------
function heroMatch() {
  const live = MATCHES.find(m => m.state === 'in');
  if (live) return live;
  const now = Date.now();
  const recent = MATCHES.filter(m => m.state === 'post' && now - new Date(m.date) < 3 * 3600e3).pop();
  return recent || MATCHES.find(m => m.state === 'pre' && new Date(m.date) > now - 3 * 3600e3) || MATCHES.filter(m => m.state === 'post').pop();
}

function boardHTML(m, big) {
  const [h, a] = m.teams;
  if (!h || !a) return '';
  const mid = m.state === 'pre'
    ? `<div class="kick">${m.timeValid ? fmtTime(m.date) : '--:--'}</div><span class="pill">${esc(fmtDay(m.date))}</span>`
    : `<div class="score"><span>${esc(h.score ?? 0)}</span><span>-</span><span>${esc(a.score ?? 0)}</span></div>${m.state === 'in'
      ? `<span class="pill live"><i></i>${esc(statusAr(m))}</span>`
      : `<span class="pill">${esc(statusAr(m))}</span>`}`;
  return `<div class="board">
    <div class="tm"><img src="${logo(h)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">${esc(tn(h))}</div>
    <div class="mid">${mid}</div>
    <div class="tm"><img src="${logo(a)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">${esc(tn(a))}</div>
  </div>
  <div class="meta"><span>${esc(m.leagueAr)}</span>${m.leg ? `<span>${m.leg === '1st Leg' ? 'الذهاب' : m.leg === '2nd Leg' ? 'العودة' : esc(m.leg)}</span>` : ''}${m.venue ? `<span>${esc(m.venue)}</span>` : ''}</div>`;
}

function renderHero() {
  const m = heroMatch();
  const box = $('#heroBox');
  if (!m) { box.innerHTML = '<p class="meta">مفيش مباريات متاحة دلوقتي.</p>'; return; }
  box.innerHTML = boardHTML(m) +
    (m.state === 'pre' ? '<div class="count" id="count"></div>' : '') +
    `<div class="cta"><button type="button" data-open="${esc(m.id)}">${m.state === 'in' ? 'تابع الماتش لحظة بلحظة' : m.state === 'pre' ? 'تفاصيل الماتش' : 'ملخص الماتش'}</button></div>`;
  if (m.state === 'pre') tick(m.date);
}
function tick(d) {
  clearInterval(tick.h);
  const go = () => {
    const el = $('#count'); if (!el) return clearInterval(tick.h);
    let s = Math.max(0, (new Date(d) - Date.now()) / 1000);
    const parts = [[Math.floor(s / 86400), 'يوم'], [Math.floor(s % 86400 / 3600), 'ساعة'], [Math.floor(s % 3600 / 60), 'دقيقة'], [Math.floor(s % 60), 'ثانية']];
    el.innerHTML = parts.map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><small>${l}</small></div>`).join('');
  };
  go(); tick.h = setInterval(go, 1000);
}

// ---------- صفوف المباريات ----------
function rowHTML(m) {
  const r = result(m);
  const badge = m.state === 'in' ? `<span class="res live">${esc(statusAr(m))}</span>`
    : r ? `<span class="res ${r}" title="${r === 'w' ? 'فوز' : r === 'd' ? 'تعادل' : 'خسارة'}">${RES_AR[r]}</span>`
    : `<span class="res time">${esc(statusAr(m))}</span>`;
  const team = t => `<div class="t ${t.id === TEAM ? 'ahly' : ''}"><img src="${logo(t)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span>${esc(tn(t))}</span>${m.state !== 'pre' ? `<span>${esc(t.score ?? '')}</span>` : ''}</div>`;
  return `<button type="button" class="mrow" data-open="${esc(m.id)}">
    <div class="when"><b>${esc(fmtDay(m.date))}</b>${m.state === 'pre' && m.timeValid ? esc(fmtTime(m.date)) : ''}</div>
    <div class="vs">${m.teams.map(team).join('')}<div class="comp">${esc(m.leagueAr)}</div></div>
    ${badge}
  </button>`;
}

function renderHome() {
  const now = Date.now();
  const next = MATCHES.filter(m => m.state !== 'post' && new Date(m.date) > now - 3 * 3600e3).slice(0, 3);
  const past = MATCHES.filter(m => m.state === 'post').reverse();
  $('#homeNext').innerHTML = next.map(rowHTML).join('') || '<div class="empty">مفيش مباريات متحددة لسه.</div>';
  $('#homeLast').innerHTML = past.slice(0, 3).map(rowHTML).join('');
  $('#form').innerHTML = past.slice(0, 5).reverse().map(m => { const r = result(m); return r ? `<span class="res ${r}">${RES_AR[r]}</span>` : ''; }).join('');
}

function renderMatches() {
  const now = Date.now();
  let list = seg === 'next'
    ? MATCHES.filter(m => m.state !== 'post' && new Date(m.date) > now - 3 * 3600e3)
    : MATCHES.filter(m => m.state === 'post').reverse();
  const comps = [...new Set((seg === 'next' ? list : MATCHES).map(m => m.leagueAr))];
  $('#compFilter').innerHTML = [['all', 'كل البطولات'], ...comps.map(c => [c, c])]
    .map(([v, l]) => `<button type="button" data-comp="${esc(v)}" class="${comp === v ? 'on' : ''}">${esc(l)}</button>`).join('');
  if (comp !== 'all') list = list.filter(m => m.leagueAr === comp);
  let html = '', mon = '';
  for (const m of list) {
    const mm = fmtMonth(m.date);
    if (mm !== mon) { html += `<div class="month">${esc(mm)}</div>`; mon = mm; }
    html += rowHTML(m);
  }
  $('#matchList').innerHTML = html || '<div class="empty">مفيش مباريات هنا.</div>';
}

// ---------- الأخبار ----------
const PLAT = { all: 'الكل', official: 'الموقع الرسمي', web: 'المواقع', youtube: 'يوتيوب', facebook: 'فيسبوك' };
function newsHTML(n) {
  return `<a class="nitem" href="#article-${esc(n.id)}">
    <div><h4>${esc(n.title)}</h4>${n.desc ? `<p>${esc(n.desc)}</p>` : ''}
    <div class="src"><span class="tag ${esc(n.platform)}">${esc(PLAT[n.platform] || n.platform)}</span>${esc(n.source)} · ${esc(ago(n.date))}</div></div>
    ${n.img ? `<img src="${esc(n.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
  </a>`;
}
function renderNews() {
  const plats = ['all', ...['official', 'web', 'youtube', 'facebook'].filter(p => NEWS.items.some(n => n.platform === p))];
  const srcs = [...new Set(NEWS.items.filter(n => n.platform === 'web').map(n => n.source))].slice(0, 10);
  $('#srcFilter').innerHTML = [...plats.map(p => [p, PLAT[p] || p]), ...srcs.map(s => ['s:' + s, s])]
    .map(([v, l]) => `<button type="button" data-src="${esc(v)}" class="${src === v ? 'on' : ''}">${esc(l)}</button>`).join('');
  let list = NEWS.items;
  if (src.startsWith('s:')) list = list.filter(n => n.source === src.slice(2));
  else if (src !== 'all') list = list.filter(n => n.platform === src);
  if (q) list = list.filter(n => (n.title + ' ' + n.desc + ' ' + n.source).includes(q));
  $('#newsList').innerHTML = list.map(newsHTML).join('') || '<div class="empty">مفيش أخبار بالشكل ده.</div>';
  $('#homeNews').innerHTML = NEWS.items.slice(0, 8).map(newsHTML).join('') || '<div class="empty">الأخبار مش متاحة دلوقتي.</div>';
  $('#newsUpdated').textContent = NEWS.updated ? `آخر تحديث: ${ago(NEWS.updated)}` : '';
  const ICON = { facebook: '#1877f2', x: '#000', instagram: '#d62976', youtube: '#e62117', web: '#C8102E' };
  $('#pageList').innerHTML = (NEWS.pages || []).map(p => `<a href="${esc(p.url)}" target="_blank" rel="noopener"><span class="tag" style="background:${ICON[p.platform] || '#555'}">${esc(p.platform)}</span>${esc(p.name)}</a>`).join('');
}

// ---------- صفحة الخبر ----------
const OK_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'A', 'IMG']);
function clean(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const walk = el => {
    for (const ch of [...el.children]) {
      walk(ch);
      if (!OK_TAGS.has(ch.tagName)) { ch.replaceWith(...ch.childNodes); continue; }
      const href = ch.getAttribute('href'), src = ch.getAttribute('src');
      for (const a of [...ch.attributes]) ch.removeAttribute(a.name);
      if (ch.tagName === 'A' && /^https?:/.test(href || '')) { ch.setAttribute('href', href); ch.setAttribute('target', '_blank'); ch.setAttribute('rel', 'noopener'); }
      if (ch.tagName === 'IMG') { if (/^https:/.test(src || '')) { ch.setAttribute('src', src); ch.setAttribute('loading', 'lazy'); } else ch.remove(); }
    }
  };
  const root = doc.body.firstElementChild;
  walk(root);
  return root.innerHTML.replace(/(<p>\s*(<br>)?\s*<\/p>\s*)+/g, '');
}
function ytId(u) { const m = String(u).match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/); return m ? m[1] : ''; }
function renderArticle(id) {
  const n = NEWS.items.find(x => x.id === id);
  const box = $('#artBody');
  if (!n) { box.innerHTML = NEWS.items.length ? '<div class="empty">الخبر ده مش موجود دلوقتي.</div>' : '<div class="skeleton tall"></div>'; return; }
  const yt = n.platform === 'youtube' && ytId(n.link);
  let body = '';
  if (yt) body = `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(yt)}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="${esc(n.title)}"></iframe></div>${n.desc ? `<div class="body"><p>${esc(n.desc)}</p></div>` : ''}`;
  else if (n.content) body = `${n.img ? `<img class="cover" src="${esc(n.img)}" alt="" referrerpolicy="no-referrer">` : ''}<div class="body">${clean(n.content)}</div>`;
  else body = `${n.img ? `<img class="cover" src="${esc(n.img)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${n.desc ? `<div class="body"><p>${esc(n.desc)}</p></div>` : ''}
    <div class="note">${esc(n.source)} مش بيسمح بعرض الخبر كامل جوه تطبيقات تانية، فلازم يتفتح على موقعهم.</div>`;
  box.innerHTML = `<h1>${esc(n.title)}</h1>
    <div class="src"><span class="tag ${esc(n.platform)}">${esc(PLAT[n.platform] || n.platform)}</span>${esc(n.source)} · ${esc(ago(n.date))}</div>
    ${body}
    <a class="open" href="${esc(n.link)}" target="_blank" rel="noopener">${n.content || yt ? 'افتح الخبر على الموقع' : 'اقرا الخبر كامل على ' + esc(n.source.split(' · ')[0])}</a>`;
}
$('#backBtn').addEventListener('click', () => { if (history.length > 1 && route.inApp) history.back(); else location.hash = '#news'; });

// ---------- الفريق ----------
const GROUPS = [['حراس المرمى', /حارس/], ['الدفاع', /مدافع|ظهير/], ['الوسط', /وسط/], ['الهجوم', /مهاجم|جناح/]];
function renderTeam() {
  if (!TEAMDATA) return;
  const ps = TEAMDATA.players || [];
  const used = new Set();
  let html = '';
  for (const [title, re] of [...GROUPS, ['لاعبين آخرين', /./]]) {
    const list = ps.filter(p => !used.has(p) && re.test(p.position));
    list.forEach(p => used.add(p));
    if (!list.length) continue;
    html += `<div class="pos">${title} <span class="muted small">(${list.length})</span></div><div class="squad">${list.map(p => `<div class="pl"><img src="${img(p.image)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer"><b>${esc(p.name)}</b><span>${esc(p.position)}</span></div>`).join('')}</div>`;
  }
  $('#squad').innerHTML = html || '<div class="empty">قائمة اللعيبة مش متاحة دلوقتي.</div>';
  $('#trophies').innerHTML = (TEAMDATA.trophies || []).slice().sort((a, b) => b.count - a.count).map(t => `<div class="tr"><img src="${img(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"><b>${esc(t.count)}</b><span>${esc(t.title)}</span></div>`).join('');
}
async function loadTeam() {
  try { TEAMDATA = await api('team'); renderTeam(); }
  catch { $('#squad').innerHTML = '<div class="empty">قائمة اللعيبة مش متاحة دلوقتي.</div>'; }
}

// ---------- تفاصيل الماتش ----------
const EV = {
  goal: 'هدف', 'goal---header': 'هدف', 'own-goal': 'هدف عكسي', 'penalty---scored': 'هدف من ضربة جزاء', 'penalty---missed': 'ضربة جزاء ضايعة',
  'yellow-card': 'كارت أصفر', 'red-card': 'كارت أحمر', substitution: 'تغيير', 'kickoff': 'بداية الماتش', halftime: 'نهاية الشوط الأول',
  'start-2nd-half': 'بداية الشوط الثاني', 'end-regular-time': 'نهاية الوقت الأصلي', 'full-time': 'نهاية الماتش',
};
const ICONS = { goal: '⚽', 'own-goal': '⚽', 'penalty---scored': '⚽', 'yellow-card': '🟨', 'red-card': '🟥', substitution: '🔁' };
const STATS_AR = { possessionPct: 'الاستحواذ %', totalShots: 'التسديدات', shotsOnTarget: 'على المرمى', wonCorners: 'الركنيات', foulsCommitted: 'الأخطاء', offsides: 'التسلل', yellowCards: 'كروت صفرا', redCards: 'كروت حمرا', saves: 'تصديات' };

async function showMatch(id, quiet) {
  const m = MATCHES.find(x => x.id === id);
  if (!m) return;
  openMatch = id;
  const dlg = $('#sheet');
  if (!quiet) {
    $('#sheetBody').innerHTML = `<div class="hero"><div class="wrap">${boardHTML(m)}</div></div><div class="sec"><div class="skeleton"></div></div>`;
    if (!dlg.open) dlg.showModal();
  }
  let d;
  try { d = await matchDetail(m); }
  catch { if (!quiet) $('#sheetBody .sec').innerHTML = `<div class="empty">${m.league ? 'التفاصيل مش متاحة دلوقتي.' : 'تفاصيل الماتش ده (الأهداف والتشكيل) مش متاحة، النتيجة بتتحدث من موقع الأهلي الرسمي.'} ${m.link ? `<a href="${esc(m.link)}" target="_blank" rel="noopener">افتح على ESPN</a>` : `<a href="https://www.alahlyegypt.com/ar/football/results" target="_blank" rel="noopener">صفحة النتائج في الموقع الرسمي</a>`}</div>`; return; }
  if (openMatch !== id) return;
  const mm = { ...m, ...d, teams: d.teams || m.teams };
  const [h, a] = mm.teams;
  const evs = (d.events || []).filter(e => ICONS[e.type] || /goal|card|penalty|half|full/.test(e.type));
  const stats = Object.entries(d.stats || {}).filter(([k]) => STATS_AR[k]).map(([k, s]) => {
    const x = parseFloat(s.v[h.id]) || 0, y = parseFloat(s.v[a.id]) || 0, t = x + y || 1;
    return `<div class="stat"><div class="lbl"><span>${esc(s.v[h.id] ?? 0)}</span><span>${STATS_AR[k]}</span><span>${esc(s.v[a.id] ?? 0)}</span></div>
      <div class="bar2"><i style="width:${x / t * 100}%"></i><i style="width:${y / t * 100}%"></i></div></div>`;
  }).join('');
  const lu = (d.lineups || []).filter(l => l.players.length);
  $('#sheetBody').innerHTML = `<div class="hero"><div class="wrap">${boardHTML(mm)}</div></div>
    <div class="sec">
      <h2>أحداث الماتش</h2>
      ${evs.length ? `<ul class="tl">${evs.map(e => `<li class="${e.team && e.team !== h.id ? 'away' : ''}"><b><bdi dir="ltr">${esc(e.clock)}</bdi></b><span>${ICONS[e.type] || ''} ${esc(EV[e.type] || e.text)}${e.who.length ? ' — ' + esc(e.who.join('، ')) : ''}${e.team ? ` <span class="muted">(${esc(tn(mm.teams.find(t => t.id === e.team)))})</span>` : ''}</span></li>`).join('')}</ul>`
        : `<div class="empty">${mm.state === 'pre' ? 'الماتش لسه مابدأش.' : 'مفيش أحداث مسجلة.'}</div>`}
      ${stats ? `<h2>الإحصائيات</h2><div class="stat"><div class="lbl"><span>${esc(tn(h))}</span><span></span><span>${esc(tn(a))}</span></div></div>${stats}` : ''}
      ${lu.length === 2 ? `<h2>التشكيل الأساسي</h2><div class="lineups">${lu.map(l => `<div><b>${esc(tn(mm.teams.find(t => t.id === l.team)))}</b> <span class="muted">${esc(l.formation)}</span><ol>${l.players.map(p => `<li>${esc(p.n)} ${esc(p.name)}</li>`).join('')}</ol></div>`).join('')}</div>` : ''}
      ${m.link ? `<p class="small muted"><a href="${esc(m.link)}" target="_blank" rel="noopener">التفاصيل الكاملة على ESPN</a></p>` : ''}
    </div>`;
}

// ---------- تنبيهات الأهداف ----------
function checkGoals() {
  for (const m of MATCHES.filter(x => x.state === 'in' || x.state === 'post')) {
    const key = m.teams.map(t => t.score).join('-');
    const prev = lastScores[m.id];
    lastScores[m.id] = key;
    if (prev === undefined || prev === key || m.state !== 'in') continue;
    const [h, a] = m.teams;
    const msg = `جووووول! ${tn(h)} ${h.score} - ${a.score} ${tn(a)}`;
    toast(msg);
    try { navigator.vibrate?.([200, 100, 200]); } catch {}
    if (notify && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('نسر الأهلي', { body: msg, icon: 'logo-sm.png?v=5', tag: 'goal-' + m.id }); } catch {}
    }
  }
}
function paintNotif() {
  const b = $('#notifBtn');
  b.classList.toggle('on', notify);
  b.title = notify ? 'التنبيهات شغالة' : 'تنبيهات الأهداف';
}
$('#notifBtn').addEventListener('click', async () => {
  if (!notify && 'Notification' in window && Notification.permission !== 'granted') {
    try { await Notification.requestPermission(); } catch {}
  }
  notify = !notify;
  try { localStorage.setItem('ahly-notify', notify ? '1' : '0'); } catch {}
  paintNotif();
  toast(notify ? 'هنبلغك بكل هدف طول ما التطبيق مفتوح' : 'التنبيهات اتقفلت');
});

// ---------- تحميل البيانات ----------
async function loadMatches() {
  try {
    const d = await api('matches');
    TEAM = d.teamId; MATCHES = d.matches; DETAILS = d.details || {};
    if (MODE === 'static') await refreshLive();
    checkGoals(); renderHero(); renderHome(); renderMatches();
    if (openMatch && $('#sheet').open) showMatch(openMatch, true);
  } catch {
    if (!MATCHES.length) $('#heroBox').innerHTML = '<p class="meta">مش قادرين نجيب المباريات دلوقتي، هنحاول تاني.</p>';
  }
  const live = MATCHES.some(m => m.state === 'in');
  const soon = MATCHES.some(m => m.state === 'pre' && new Date(m.date) - Date.now() < 30 * 60e3 && new Date(m.date) > Date.now() - 3 * 3600e3);
  clearTimeout(loadMatches.h);
  loadMatches.h = setTimeout(loadMatches, live ? 20e3 : soon ? 60e3 : 5 * 60e3);
}
// على GitHub Pages: النتيجة المباشرة بتتجاب من ESPN على طول من الموبايل
async function refreshLive() {
  const now = Date.now();
  const hot = MATCHES.filter(m => m.state === 'in' || (m.state === 'pre' && new Date(m.date) - now < 15 * 60e3 && now - new Date(m.date) < 4 * 3600e3));
  await Promise.all(hot.map(async m => {
    try {
      const s = E.parseSummary(await getJSON(`${E.ESPN}/${m.league}/summary?event=${m.id}`), m.id, m.league);
      Object.assign(m, { state: s.state, statusName: s.statusName, clock: s.clock });
      for (const t of s.teams || []) { const mt = m.teams.find(x => x.id === t.id); if (mt) mt.score = t.score; }
    } catch {}
  }));
}
async function loadNews() {
  try { NEWS = await api('news'); renderNews(); const h = location.hash.slice(1); if (h.startsWith('article-')) renderArticle(h.slice(8)); }
  catch { $('#homeNews').innerHTML = '<div class="empty">الأخبار مش متاحة دلوقتي.</div>'; }
  setTimeout(loadNews, 5 * 60e3);
}

// ---------- التنقل ----------
function route() {
  const h = location.hash.slice(1);
  const art = h.startsWith('article-') ? h.slice(8) : '';
  const v = art ? 'article' : ['home', 'matches', 'news', 'team', 'pages'].includes(h) ? h : 'home';
  if (art) renderArticle(art);
  document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== v);
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (v === 'article' ? 'news' : v)));
  window.scrollTo(0, 0);
  requestAnimationFrame(() => window.scrollTo(0, 0));
}
addEventListener('hashchange', () => { route.inApp = true; route(); });

document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'); if (o) return showMatch(o.dataset.open);
  const s = e.target.closest('[data-seg]');
  if (s) { seg = s.dataset.seg; comp = 'all'; document.querySelectorAll('[data-seg]').forEach(b => b.classList.toggle('on', b === s)); return renderMatches(); }
  const c = e.target.closest('[data-comp]'); if (c) { comp = c.dataset.comp; return renderMatches(); }
  const r = e.target.closest('[data-src]'); if (r) { src = r.dataset.src; return renderNews(); }
});
$('#q').addEventListener('input', e => { q = e.target.value.trim(); renderNews(); });
$('#closeSheet').addEventListener('click', () => $('#sheet').close());
$('#sheet').addEventListener('close', () => { openMatch = null; });
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') e.target.close(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadMatches(); });

// الشريط العلوي والسفلي يختفوا مع السكرول لتحت ويرجعوا مع السكرول لفوق
{
  let lastY = scrollY, acc = 0;
  // شريط الساعة بياخد لون الهيدر، ولما الهيدر يختفي بياخد لون الصفحة فيبان شفاف
  const meta = document.getElementById('themeColor');
  const setBars = show => {
    document.body.classList.toggle('hide-bars', !show);
    meta.content = show ? '#C8102E' : getComputedStyle(document.body).backgroundColor;
  };
  addEventListener('scroll', () => {
    const y = scrollY, d = y - lastY;
    lastY = y;
    if (y < 80) { setBars(true); acc = 0; return; }
    acc = Math.sign(d) === Math.sign(acc) ? acc + d : d;
    if (acc > 24) setBars(false);
    else if (acc < -24) setBars(true);
  }, { passive: true });
  addEventListener('hashchange', () => setBars(true));
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

paintNotif(); route(); loadMatches(); loadNews(); loadTeam();
}
