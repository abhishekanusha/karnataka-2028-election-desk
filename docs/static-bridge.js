/* GitHub Pages static snapshot adapter — activates ONLY inside docs/ static deploy.
   Maps /api/* calls to precomputed ./data/*.json files and adds live client-side swing,
   headline matching, contestant sentiment, and localStorage field-note persistence. */
(function () {
  const realFetch = window.fetch.bind(window);
  const cache = new Map();

  function loadJson(name) {
    if (!cache.has(name)) {
      cache.set(name, realFetch(`./data/${name}`).then((r) => {
        if (!r.ok) throw new Error(`Missing snapshot ${name}`);
        return r.json();
      }));
    }
    return cache.get(name);
  }

  function jsonResp(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const POS = new Set(['win', 'wins', 'won', 'boost', 'relief', 'launch', 'launches', 'approve', 'approved', 'growth', 'praise', 'support', 'record', 'success', 'welfare', 'fund', 'funds', 'promise', 'milestone', 'development', 'progress']);
  const NEG = new Set(['scam', 'corruption', 'protest', 'protests', 'drought', 'crisis', 'hike', 'price', 'fail', 'failed', 'blame', 'attack', 'row', 'clash', 'delay', 'shortage', 'flood', 'pothole', 'potholes', 'fraud', 'arrest', 'notice', 'strike', 'anger', 'loss', 'drop', 'controversy', 'allegation', 'deficit', 'probe', 'raid']);

  function scoreText(t) {
    const toks = String(t || '').toLowerCase().match(/[a-z]{3,}/g) || [];
    let p = 0, n = 0;
    for (const w of toks) {
      if (POS.has(w)) p++;
      if (NEG.has(w)) n++;
    }
    return (p + n) > 0 ? (p - n) / (p + n) : 0;
  }

  function getNotes() {
    try { return JSON.parse(localStorage.getItem('ka2028_static_notes') || '[]'); } catch { return []; }
  }
  function saveNotes(arr) {
    try { localStorage.setItem('ka2028_static_notes', JSON.stringify(arr)); } catch {}
  }

  function recomputeWarRoom(base, swing, adjustBy) {
    const out = JSON.parse(JSON.stringify(base));
    const notesMap = new Map(getNotes().map((x) => [x.ac_no, x]));
    let gains = 0, losses = 0, proj = 0, baseCount = 0;
    out.seats.forEach((s) => {
      const lost24 = adjustBy && s.by_election_lost_2024;
      const oursBase = (s.winner_2023 === 'BJP' || s.winner_2023 === 'JD(S)') && !lost24;
      s.ours_base = oursBase;
      s.winner = lost24 ? 'Congress' : s.winner_2023;
      if (oursBase) baseCount++;
      let projectedOurs = oursBase;
      if (!s.third_or_lower) {
        if (oursBase && swing < 0 && (-swing) >= s.margin_pct) projectedOurs = false;
        if (!oursBase && swing > 0 && swing >= s.margin_pct) projectedOurs = true;
      }
      s.projected_ours = projectedOurs;
      s.flip_gain = !oursBase && projectedOurs;
      s.flip_loss = oursBase && !projectedOurs;
      if (s.flip_gain) gains++;
      if (s.flip_loss) losses++;
      if (projectedOurs) proj++;
      if (notesMap.has(s.ac_no)) s.field_note = notesMap.get(s.ac_no);
    });
    out.swing = swing;
    out.adjust_by = adjustBy;
    out.base_seats = baseCount;
    out.need_seats = Math.max(0, 113 - baseCount);
    out.projected_seats = proj;
    out.gains = gains;
    out.losses = losses;
    out.req_swing = adjustBy ? 3.06 : 2.86;
    const z = (proj - 113) / 9.5;
    out.p_majority = Number((100 / (1 + Math.exp(-z * 1.7))).toFixed(1));
    out.regions = out.regions.map((rg) => {
      const sub = out.seats.filter((s) => s.region === rg.name);
      return Object.assign({}, rg, {
        held: sub.filter((s) => s.ours_base).length,
        projected: sub.filter((s) => s.projected_ours).length,
        gain: sub.filter((s) => s.flip_gain).length,
      });
    });
    return out;
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string' ? input : input.url;
    if (!rawUrl || !rawUrl.startsWith('/api/')) return realFetch(input, init);
    const u = new URL(rawUrl, window.location.origin);
    const path = u.pathname;
    const q = u.searchParams;
    const method = ((init && init.method) || 'GET').toUpperCase();

    try {
      if (path === '/api/health') return jsonResp({ ok: true, mode: 'static_snapshot' });
      if (path === '/api/geojson/ac') return jsonResp(await loadJson('geojson_ac.json'));
      if (path === '/api/geojson/districts') return jsonResp(await loadJson('geojson_districts.json'));
      if (path === '/api/war-room') {
        const base = await loadJson('war-room.json');
        const sw = parseFloat(q.get('swing') || '0');
        const adj = String(q.get('adjust_by') || 'false') === 'true';
        return jsonResp(recomputeWarRoom(base, isNaN(sw) ? 0 : sw, adj));
      }
      if (path === '/api/map') {
        const base = await loadJson('war-room.json');
        const mbase = await loadJson('map.json');
        const sw = parseFloat(q.get('swing') || '0');
        const adj = String(q.get('adjust_by') || 'false') === 'true';
        const rec = recomputeWarRoom(base, isNaN(sw) ? 0 : sw, adj);
        const byAc = new Map(rec.seats.map((s) => [s.ac_no, s]));
        const seats = mbase.seats.map((pt) => {
          const r = byAc.get(pt.ac_no);
          if (!r) return pt;
          return Object.assign({}, pt, {
            ours_base: r.ours_base, flip_gain: r.flip_gain, flip_loss: r.flip_loss,
            winner: r.winner, party_color: r.winner === 'Congress' ? '#3b82f6' : (r.winner === 'BJP' ? '#f97316' : (r.winner === 'JD(S)' ? '#10b981' : '#64748b')),
          });
        });
        return jsonResp({ seats, count: seats.length });
      }
      if (path === '/api/history-summary') return jsonResp(await loadJson('history-summary.json'));
      if (path === '/api/calibration') return jsonResp(await loadJson('calibration.json'));
      if (path === '/api/openapi.json') return jsonResp(await loadJson('openapi.json'));
      if (path === '/api/quant') return jsonResp(await loadJson('quant.json'));
      if (path === '/api/bayesian') return jsonResp(await loadJson('bayesian.json'));
      if (path === '/api/seat-sharing') return jsonResp(await loadJson('seat-sharing.json'));
      if (path === '/api/news') return jsonResp(await loadJson('news.json'));
      if (path === '/api/news/refresh') return jsonResp({ added: 0, total: (await loadJson('news.json')).total || 0, static_note: 'Run locally or on Render for live RSS refresh.' });
      if (path === '/api/spending') return jsonResp(await loadJson('spending.json'));
      if (path === '/api/diagnostics') return jsonResp(await loadJson('diagnostics.json'));
      if (path === '/api/audit') return jsonResp(await loadJson('audit.json'));
      if (path === '/api/data-completeness') {
        const dc = await loadJson('data-completeness.json');
        const notes = getNotes();
        if (notes.length) {
          dc.items = dc.items.map((it) => it.key === 'field_notes' ? Object.assign({}, it, { ready: true, coverage: `${notes.length}/224 (browser)` }) : it);
          dc.ready_count = dc.items.filter((x) => x.ready).length;
        }
        return jsonResp(dc);
      }
      if (path === '/api/briefing') {
        const base = await loadJson('briefing.json');
        return jsonResp(Object.assign({}, base, { field_notes_logged: getNotes().length }));
      }
      if (path === '/api/seat-news') {
        const news = await loadJson('news.json');
        const dist = (q.get('district') || '').toLowerCase();
        const nm = (q.get('name') || '').toLowerCase();
        const items = (news.latest || []).filter((a) => {
          const t = String(a.title || '').toLowerCase();
          const ds = (a.districts || []).map((d) => String(d).toLowerCase());
          return (nm && t.includes(nm)) || (dist && ds.includes(dist));
        }).slice(0, 6);
        return jsonResp({ items });
      }
      if (path === '/api/contestant-sentiment') {
        const news = await loadJson('news.json');
        const calc = (name, party, dist) => {
          const toks = String(name || '').toLowerCase().replace(/\./g, ' ').split(/\s+/).filter((t) => t.length >= 4);
          const sur = toks.length ? toks[toks.length - 1] : '';
          const pnorm = party === 'Congress' ? 'INC' : (party === 'JD(S)' ? 'JDS' : party);
          const latest = news.latest || [];
          let hits = latest.filter((a) => {
            const t = String(a.title || '').toLowerCase();
            return (name && t.includes(name.toLowerCase())) || (sur.length >= 5 && t.includes(sur));
          });
          let scope = 'direct';
          if (!hits.length) {
            hits = latest.filter((a) => (a.districts || []).includes(dist) && (a.parties || []).includes(pnorm));
            scope = 'district_party';
          }
          if (!hits.length) {
            const prow = (news.aspect || []).find((x) => x.party === pnorm);
            return prow
              ? { scope: 'party_state', mentions: prow.mentions, mean: prow.mean_sentiment, pos: 0, neu: 0, neg: 0, headlines: [] }
              : { scope: 'none', mentions: 0, mean: 0, pos: 0, neu: 0, neg: 0, headlines: [] };
          }
          const sc = hits.map((h) => scoreText(h.title));
          return {
            scope,
            mentions: hits.length,
            mean: Number((sc.reduce((a, b) => a + b, 0) / sc.length).toFixed(3)),
            pos: sc.filter((x) => x > 0.1).length,
            neu: sc.filter((x) => Math.abs(x) <= 0.1).length,
            neg: sc.filter((x) => x < -0.1).length,
            headlines: hits.slice(0, 4).map((h) => ({ title: h.title, publisher: h.publisher, url: h.url, score: Number(scoreText(h.title).toFixed(2)) })),
          };
        };
        const a = calc(q.get('name_a'), q.get('party_a'), q.get('district_a'));
        const b = calc(q.get('name_b'), q.get('party_b'), q.get('district_b'));
        return jsonResp({ a, b, delta_mean: Number((a.mean - b.mean).toFixed(3)), total_articles: news.total || 0 });
      }
      if (path === '/api/field-notes' && method === 'GET') {
        const items = getNotes();
        return jsonResp({
          count: items.length,
          avg_readiness: items.length ? Number((items.reduce((a, b) => a + (b.readiness || 0), 0) / items.length).toFixed(1)) : 0,
          avg_booth_cov: items.length ? Number((items.reduce((a, b) => a + (b.booth_cov_pct || 0), 0) / items.length).toFixed(1)) : 0,
          items,
        });
      }
      if (path === '/api/field-notes' && method === 'POST') {
        const body = JSON.parse((init && init.body) || '{}');
        const ts = new Date().toISOString().slice(0, 19) + 'Z';
        const rec = Object.assign({}, body, { updated_at: ts });
        const arr = getNotes().filter((x) => x.ac_no !== rec.ac_no);
        arr.push(rec);
        arr.sort((a, b) => a.ac_no - b.ac_no);
        saveNotes(arr);
        return jsonResp({ ok: true, ac_no: rec.ac_no, updated_at: ts });
      }
      if (path === '/api/ops/clear-cache') {
        cache.clear();
        return jsonResp({ cleared: 0, remaining: 0 });
      }
      if (path === '/api/data/upload') {
        return jsonResp({ error: 'CSV upload requires the live Python backend (run locally or deploy via render.yaml).' }, 400);
      }
      return jsonResp({ error: `Static snapshot does not serve ${path}` }, 404);
    } catch (e) {
      return jsonResp({ error: String(e) }, 500);
    }
  };
})();
