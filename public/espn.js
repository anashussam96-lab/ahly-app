// تحويل بيانات ESPN لشكل بسيط — نفس الكود شغال في السيرفر وفي المتصفح
(function (root) {
  const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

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

  const byHome = (a, b) => (b.home ? 1 : 0) - (a.home ? 1 : 0);

  function normEvent(ev) {
    const comp = ev.competitions?.[0] || {};
    const st = comp.status || ev.status || {};
    const teams = (comp.competitors || []).map(c => ({
      id: String(c.team?.id || c.id),
      name: c.team?.displayName || c.team?.location || '',
      logo: c.team?.logos?.[0]?.href || c.team?.logo || '',
      home: c.homeAway === 'home',
      score: c.score == null ? null : (typeof c.score === 'object' ? c.score.displayValue : String(c.score)),
      winner: !!c.winner,
    })).sort(byHome);
    const slug = ev.league?.slug || ev.__slug || '';
    return {
      id: String(ev.id),
      date: ev.date,
      timeValid: ev.timeValid !== false && comp.timeValid !== false,
      league: slug,
      leagueAr: LEAGUES_AR[slug] || ev.league?.name || ev.season?.displayName || '',
      leg: comp.leg?.displayValue || '',
      venue: comp.venue?.fullName || '',
      state: st.type?.state || 'pre',
      statusName: st.type?.name || '',
      clock: st.displayClock || '',
      teams,
      link: (ev.links || []).find(l => l.rel?.includes('summary') && l.rel?.includes('desktop'))?.href || '',
    };
  }

  // ملخص الماتش: النتيجة الحالية + الأحداث + الإحصائيات + التشكيل
  function parseSummary(j, id, slug) {
    const comp = j.header?.competitions?.[0] || {};
    const st = comp.status || {};
    const teams = (comp.competitors || []).map(c => ({
      id: String(c.team?.id || c.id),
      name: c.team?.displayName || '',
      logo: c.team?.logos?.[0]?.href || c.team?.logo || '',
      home: c.homeAway === 'home',
      score: c.score ?? null,
      winner: !!c.winner,
    })).sort(byHome);
    const events = (j.keyEvents || []).map(k => ({
      type: k.type?.type || k.type?.text || '',
      text: k.type?.text || '',
      clock: k.clock?.displayValue || '',
      team: String(k.team?.id || ''),
      who: (k.participants || []).map(p => p.athlete?.displayName).filter(Boolean),
    })).filter(k => k.clock);
    const stats = {};
    for (const t of j.boxscore?.teams || []) {
      for (const s of t.statistics || []) {
        (stats[s.name] ||= { v: {} }).v[String(t.team?.id)] = s.displayValue;
      }
    }
    const lineups = (j.rosters || []).map(r => ({
      team: String(r.team?.id || ''),
      formation: r.formation || '',
      players: (r.roster || []).filter(p => p.starter).map(p => ({ n: p.jersey || '', name: p.athlete?.displayName || '' })),
    }));
    return {
      id: String(id), league: slug,
      state: st.type?.state || 'pre', statusName: st.type?.name || '', clock: st.displayClock || '',
      teams: teams.length ? teams : undefined,
      events, stats, lineups,
    };
  }

  const api = { ESPN, LEAGUES_AR, normEvent, parseSummary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AhlyESPN = api;
})(typeof self !== 'undefined' ? self : this);
