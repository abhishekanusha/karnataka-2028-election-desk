/* Karnataka 2028 Election Intelligence Desk — React 18 + ECharts + Leaflet GeoJSON SPA */
(function () {
  const { createElement: h, useState, useEffect, useRef, useMemo, useCallback } = React;

  // Crisp monochrome inline SVG icons (Lucide-style, zero emojis)
  const ICONS = {
    overview: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
    map: 'M9 3L3 6v15l6-3 6 3 6-3V3l-6 3-6-3zm0 2.2l6 3v10.6l-6-3V5.2z',
    mlas: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
    bayes: 'M3 17l6-6 4 4 8-8m0 0h-5m5 0v5',
    quant: 'M4 20h16M7 16v-5m5 5V6m5 10v-8',
    sharing: 'M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4',
    news: 'M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2M7 8h6M7 12h6M7 16h4',
    roadmap: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
    ops: 'M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z',
    search: 'M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 110-15 7.5 7.5 0 010 15z',
    sun: 'M12 3v2m0 14v2m9-9h-2M5 12H3m15.36-6.36l-1.41 1.41M7.05 16.95l-1.41 1.41m12.72 0l-1.41-1.41M7.05 7.05L5.64 5.64M12 8a4 4 0 100 8 4 4 0 000-8z',
    moon: 'M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z',
    refresh: 'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15',
    download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4m4-5l5 5 5-5m-5 5V3',
    close: 'M18 6L6 18M6 6l12 12',
  };

  function Icon({ name, stroke = true, className = 'w-4 h-4' }) {
    const d = ICONS[name] || ICONS.ops;
    const isFilled = name === 'overview' || name === 'mlas';
    return h('svg', { viewBox: '0 0 24 24', className, fill: isFilled && !stroke ? 'currentColor' : 'none', stroke: isFilled && !stroke ? 'none' : 'currentColor', strokeWidth: isFilled && !stroke ? 0 : 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d }));
  }

  function partyColor(party, partyColors) {
    if (partyColors && partyColors[party]) return partyColors[party];
    if (party === 'BJP') return '#f97316';
    if (party === 'Congress' || party === 'INC') return '#3b82f6';
    if (party === 'JD(S)') return '#10b981';
    return '#64748b';
  }

  function EChart({ option, height = 270, theme = 'dark', className = '' }) {
    const ref = useRef(null);
    const chartRef = useRef(null);
    useEffect(() => {
      if (!ref.current || !window.echarts) return;
      const inst = echarts.init(ref.current, null, { renderer: 'canvas' });
      chartRef.current = inst;
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => inst.resize()) : null;
      if (ro) ro.observe(ref.current);
      const onResize = () => inst.resize();
      window.addEventListener('resize', onResize);
      return () => {
        window.removeEventListener('resize', onResize);
        if (ro) ro.disconnect();
        inst.dispose();
        chartRef.current = null;
      };
    }, []);
    useEffect(() => {
      if (!chartRef.current || !option) return;
      const light = theme === 'light';
      const fg = light ? '#11161d' : '#f3f6fb';
      const muted = light ? '#5d6673' : '#8492a6';
      const split = light ? '#e6e1d7' : '#1b2332';
      const axisLine = light ? '#cfc8ba' : '#263145';
      const themed = Object.assign({
        backgroundColor: 'transparent',
        animationDuration: 320,
        textStyle: { color: fg, fontFamily: 'Inter, sans-serif' },
        tooltip: {
          backgroundColor: light ? '#ffffff' : '#0b0f16',
          borderColor: light ? '#cfc8ba' : '#2d394f',
          textStyle: { color: fg, fontSize: 12 },
        },
      }, option);
      if (option.tooltip) {
        themed.tooltip = Object.assign({
          backgroundColor: light ? '#ffffff' : '#0b0f16',
          borderColor: light ? '#cfc8ba' : '#2d394f',
          textStyle: { color: fg, fontSize: 12 },
        }, option.tooltip);
      }
      if (themed.legend) themed.legend = Object.assign({ textStyle: { color: muted, fontSize: 11 } }, themed.legend);
      const fixAxis = (ax) => Object.assign({
        axisLabel: { color: muted, fontSize: 10.5 },
        nameTextStyle: { color: muted, fontSize: 10.5 },
        axisLine: { lineStyle: { color: axisLine } },
        splitLine: { lineStyle: { color: split } },
      }, ax, ax.axisLabel ? { axisLabel: Object.assign({ color: muted, fontSize: 10.5 }, ax.axisLabel) } : {});
      if (themed.xAxis) themed.xAxis = Array.isArray(themed.xAxis) ? themed.xAxis.map(fixAxis) : fixAxis(themed.xAxis);
      if (themed.yAxis) themed.yAxis = Array.isArray(themed.yAxis) ? themed.yAxis.map(fixAxis) : fixAxis(themed.yAxis);
      chartRef.current.setOption(themed, true);
    }, [option, theme]);
    return h('div', { ref, className: `w-full ${className}`, style: { height: `${height}px` } });
  }

  function KpiCell({ label, value, sub, tone }) {
    const color = tone === 'good' ? '#10b981' : tone === 'bad' ? '#f43f5e' : tone === 'warn' ? '#f59e0b' : tone === 'accent' ? '#f97316' : tone === 'info' ? '#3b82f6' : 'var(--text)';
    return h('div', { className: 'kpi-cell' },
      h('div', { className: 'eyebrow' }, label),
      h('div', { className: 'kpi-value', style: { color } }, value),
      sub && h('div', { className: 'kpi-sub' }, sub)
    );
  }

  function getInitials(name) {
    if (!name) return '?';
    const parts = String(name).replace(/[^a-zA-Z\s.]/g, '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return parts.length === 1 ? parts[0].slice(0, 2).toUpperCase() : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function Avatar({ photo, name, color = '#475569', lg = false }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => { setFailed(false); }, [photo]);
    if (photo && !failed) {
      return h('img', {
        src: photo,
        alt: name || 'Candidate portrait',
        loading: 'lazy',
        referrerPolicy: 'no-referrer',
        onError: () => setFailed(true),
        className: lg ? 'mla-avatar-lg' : 'mla-avatar',
      });
    }
    return h('div', {
      className: lg ? 'mla-initials-lg' : 'mla-initials',
      style: { background: color },
    }, getInitials(name));
  }

  function seatMatchesQuery(s, ql) {
    if (!ql) return true;
    const contestedStr = Object.values(s.contested || {}).join(' ').toLowerCase();
    return (
      s.name.toLowerCase().includes(ql) ||
      String(s.ac_no).includes(ql) ||
      s.district.toLowerCase().includes(ql) ||
      (s.pc_name || '').toLowerCase().includes(ql) ||
      (s.winner_name || '').toLowerCase().includes(ql) ||
      (s.runner_up_name || '').toLowerCase().includes(ql) ||
      contestedStr.includes(ql)
    );
  }

  // Exact 224-seat Vidhana Soudha Parliamentary Hemicycle coordinates
  const HEMICYCLE_COORDS = (() => {
    const rows = [19, 23, 27, 32, 36, 41, 46]; // Sum = exactly 224
    const pts = [];
    const cx = 310, cy = 278;
    const rMin = 104, rStep = 24;
    rows.forEach((count, ri) => {
      const r = rMin + ri * rStep;
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.5 : i / (count - 1);
        const angle = Math.PI - t * Math.PI; // pi (left) -> 0 (right)
        pts.push({
          x: cx + r * Math.cos(angle),
          y: cy - r * Math.sin(angle),
          angle,
          r,
        });
      }
    });
    // Sort left-to-right wedge order so party blocks render cleanly
    pts.sort((a, b) => (b.angle - a.angle) || (a.r - b.r));
    return pts;
  })();

  function HemicycleChart({ seats, mode = 'projected', filteredIds, selectedAc, onSelectSeat, partyColors }) {
    const [hover, setHover] = useState(null);

    const ordered = useMemo(() => {
      const arr = [...seats];
      const rankFn = (s) => {
        if (mode === 'tier') {
          const order = { first: 0, second: 1, defend: 2, third: 3, long: 4 };
          return order[s.tier_key] ?? 5;
        }
        // Projected / Winner parliamentary seating: BJP -> JD(S) -> Gains -> Ind/Oth -> Congress
        if (mode === 'projected') {
          if (s.ours_base && s.winner === 'BJP') return 0;
          if (s.ours_base && s.winner === 'JD(S)') return 1;
          if (s.flip_gain) return 2;
          if (s.winner !== 'Congress' && !s.projected_ours) return 3;
          if (s.flip_loss) return 4;
          return 5;
        }
        if (s.winner_2023 === 'BJP') return 0;
        if (s.winner_2023 === 'JD(S)') return 1;
        if (s.winner_2023 !== 'Congress') return 2;
        return 3;
      };
      arr.sort((a, b) => (rankFn(a) - rankFn(b)) || (a.margin_pct - b.margin_pct));
      return arr;
    }, [seats, mode]);

    const colorOf = (s) => {
      if (mode === 'tier') return s.tier_color;
      if (mode === 'projected') {
        if (s.flip_gain) return '#facc15';
        if (s.flip_loss) return '#f43f5e';
        return partyColor(s.winner, partyColors);
      }
      return partyColor(s.winner_2023, partyColors);
    };

    const active = hover || ordered.find((x) => x.ac_no === selectedAc) || null;
    const allianceCount = seats.filter((s) => s.projected_ours).length;

    return h('div', { className: 'w-full' },
      h('svg', { viewBox: '0 0 620 296', className: 'w-full h-auto block select-none' },
        // Majority 113 vertical guideline at exact center
        h('line', { x1: 310, y1: 18, x2: 310, y2: 274, stroke: 'var(--border-strong)', strokeDasharray: '4 4', strokeWidth: 1.5 }),
        h('text', { x: 310, y: 12, textAnchor: 'middle', fill: 'var(--muted)', fontSize: 10, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }, '113 MAJORITY'),
        ordered.map((s, idx) => {
          const p = HEMICYCLE_COORDS[idx];
          if (!p) return null;
          const dim = filteredIds && filteredIds.size < seats.length && !filteredIds.has(s.ac_no);
          const sel = selectedAc === s.ac_no;
          return h('circle', {
            key: s.ac_no,
            cx: p.x.toFixed(1),
            cy: p.y.toFixed(1),
            r: sel ? 7.2 : 6.2,
            fill: colorOf(s),
            className: `hemi-seat ${dim ? 'dim' : ''} ${sel ? 'sel' : ''}`,
            onMouseEnter: () => setHover(s),
            onMouseLeave: () => setHover(null),
            onClick: () => onSelectSeat(s),
          });
        }),
        // Center House summary inside arc
        h('text', { x: 310, y: 224, textAnchor: 'middle', fill: 'var(--text)', fontSize: 38, fontFamily: 'Space Grotesk, sans-serif', fontWeight: 700 }, `${allianceCount}`),
        h('text', { x: 310, y: 244, textAnchor: 'middle', fill: 'var(--muted)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 },
          allianceCount >= 113 ? `ALLIANCE +${allianceCount - 113} MAJORITY` : `ALLIANCE · ${113 - allianceCount} SHORT OF 113`),
        h('text', { x: 310, y: 263, textAnchor: 'middle', fill: 'var(--dim)', fontSize: 10, fontFamily: 'Inter, sans-serif' }, '224-Seat Vidhana Soudha Hemicycle')
      ),
      h('div', { className: 'mt-2 px-3 py-2 rounded-md border text-xs flex flex-wrap items-center justify-between gap-2 min-h-[34px]', style: { borderColor: 'var(--border)', background: 'var(--surface-2)' } },
        active
          ? h(React.Fragment, null,
              h('span', { className: 'truncate' },
                h('span', { className: 'font-mono text-orange-400 mr-2 font-semibold' }, `#${active.ac_no}`),
                h('strong', null, active.name),
                h('span', { className: 'ml-2', style: { color: 'var(--muted)' } }, `${active.winner_name || active.winner_2023} (${active.winner_2023}) vs ${active.runner_up_name || active.runner_up}`)
              ),
              h('span', { className: 'font-mono text-[11px] shrink-0', style: { color: 'var(--muted)' } }, `${active.margin_pct.toFixed(1)}% top-2 · ${active.win_prob.toFixed(0)}% odds · Click to inspect`)
            )
          : h('span', { style: { color: 'var(--muted)' } }, 'Hover or click any of the 224 hemicycle seats to inspect MLA profile, vote split, and live district news.')
      )
    );
  }

  function SeatDrawer({ seat, onClose, partyColors, theme, onCompare }) {
    const [seatNews, setSeatNews] = useState([]);
    const [loadingNews, setLoadingNews] = useState(false);
    useEffect(() => {
      if (!seat) return;
      setLoadingNews(true);
      fetch(`/api/seat-news?district=${encodeURIComponent(seat.district)}&name=${encodeURIComponent(seat.name)}`)
        .then((r) => r.json())
        .then((d) => { setSeatNews(d.items || []); setLoadingNews(false); })
        .catch(() => setLoadingNews(false));
    }, [seat]);
    if (!seat) return null;
    const hasTotal = seat.winner_pct != null && seat.runner_up_pct != null && seat.others_pct != null;
    const wPct = hasTotal ? seat.winner_pct : (seat.top2_total ? (100 * seat.winner_votes / seat.top2_total) : 50);
    const rPct = hasTotal ? seat.runner_up_pct : (100 - wPct);
    const oPct = hasTotal ? seat.others_pct : 0;
    const wColor = partyColor(seat.winner_2023, partyColors);
    const rColor = partyColor(seat.runner_up, partyColors);
    const barSeries = [
      { name: `${seat.winner_2023} (${wPct.toFixed(1)}%)`, type: 'bar', stack: 'v', barWidth: 20, color: wColor, data: [Number(wPct.toFixed(1))], label: { show: wPct >= 14, position: 'inside', formatter: '{c}%', color: '#fff', fontSize: 10 } },
      { name: `${seat.runner_up} (${rPct.toFixed(1)}%)`, type: 'bar', stack: 'v', barWidth: 20, color: rColor, data: [Number(rPct.toFixed(1))], label: { show: rPct >= 14, position: 'inside', formatter: '{c}%', color: '#fff', fontSize: 10 } },
    ];
    if (hasTotal && oPct > 0.1) {
      barSeries.push({ name: `Others (${oPct.toFixed(1)}%)`, type: 'bar', stack: 'v', barWidth: 20, color: '#64748b', data: [Number(oPct.toFixed(1))], label: { show: oPct >= 12, position: 'inside', formatter: '{c}%', color: '#fff', fontSize: 10 } });
    }
    const barOpt = {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 2, right: 2, top: 4, bottom: 26 },
      xAxis: { type: 'value', max: 100, show: false },
      yAxis: { type: 'category', data: ['Share'], show: false },
      legend: { bottom: 0, itemWidth: 9, itemHeight: 9, textStyle: { fontSize: 10 } },
      series: barSeries,
    };
    const contestedEntries = Object.entries(seat.contested || {});
    return h('div', { className: 'fixed inset-0 z-50 flex justify-end', style: { background: 'rgba(2,6,23,0.62)' }, onClick: onClose },
      h('div', { className: 'panel-drawer w-full max-w-md h-full overflow-y-auto p-5 fade-in', onClick: (e) => e.stopPropagation() },
        h('div', { className: 'flex items-start justify-between gap-3 pb-4 border-b', style: { borderColor: 'var(--border)' } },
          h('div', null,
            h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, `AC #${seat.ac_no} · ${seat.district}${seat.pc_name ? ` · ${seat.pc_name} LS` : ''}`),
            h('h2', { className: 'font-display text-2xl font-bold mt-1' }, seat.name),
            h('div', { className: 'text-xs mt-1 font-mono', style: { color: 'var(--muted)' } }, `${seat.region}${seat.area_sqkm ? ` · ${seat.area_sqkm} km²` : ''}${seat.turnout_pct != null ? ` · ${seat.turnout_pct.toFixed(1)}% turnout` : ''}`)
          ),
          h('button', { onClick: onClose, className: 'btn-ghost p-1.5', title: 'Close' }, h(Icon, { name: 'close', className: 'w-4 h-4' }))
        ),
        h('div', { className: 'flex flex-wrap items-center gap-1.5 mt-3' },
          h('span', { className: 'badge text-white', style: { background: seat.tier_color } }, seat.tier_label),
          h('span', { className: 'badge', style: { borderColor: 'var(--border-strong)', color: 'var(--text-2)' } }, `Partner: ${seat.partner}`),
          seat.plurality_win && h('span', { className: 'badge', style: { borderColor: '#d97706', color: '#f59e0b', background: 'rgba(245,158,11,0.1)' } }, '<50% Plurality'),
          seat.spoiler_risk && h('span', { className: 'badge', style: { borderColor: '#7c3aed', color: '#a78bfa', background: 'rgba(124,58,237,0.12)' } }, '3-Way Close'),
          seat.flip_gain && h('span', { className: 'badge', style: { borderColor: '#eab308', color: '#facc15', background: 'rgba(234,179,8,0.12)' } }, 'Projected Gain'),
          seat.flip_loss && h('span', { className: 'badge', style: { borderColor: '#f43f5e', color: '#fb7185', background: 'rgba(244,63,94,0.12)' } }, 'At Risk')
        ),
        (seat.winner_name || seat.runner_up_name) && h('div', { className: 'space-y-2 mt-4' },
          h('div', { className: 'panel-inset p-3 flex items-center gap-3' },
            h(Avatar, { photo: seat.winner_photo, name: seat.winner_name, color: wColor, lg: true }),
            h('div', { className: 'min-w-0 flex-1' },
              h('div', { className: 'flex items-center justify-between gap-2' },
                h('span', { className: 'eyebrow', style: { color: '#10b981' } }, '2023 Elected MLA'),
                seat.winner_wiki && h('a', { href: seat.winner_wiki, target: '_blank', rel: 'noreferrer', className: 'font-mono text-[10px] text-blue-400 hover:underline' }, 'Wikipedia ↗')
              ),
              h('div', { className: 'font-display text-base font-bold truncate' }, seat.winner_name || '—'),
              h('div', { className: 'text-xs flex items-center gap-2 mt-0.5' },
                h('span', { className: 'badge text-white', style: { background: wColor } }, seat.winner_2023),
                h('span', { className: 'font-mono', style: { color: 'var(--muted)' } }, `${seat.winner_votes.toLocaleString('en-IN')} votes${seat.winner_pct != null ? ` (${seat.winner_pct.toFixed(1)}%)` : ''}`)
              )
            )
          ),
          h('div', { className: 'panel-inset p-3 flex items-center gap-3' },
            h(Avatar, { photo: seat.runner_up_photo, name: seat.runner_up_name, color: rColor, lg: false }),
            h('div', { className: 'min-w-0 flex-1' },
              h('div', { className: 'flex items-center justify-between gap-2' },
                h('span', { className: 'eyebrow' }, '2023 Runner-Up'),
                seat.runner_up_wiki && h('a', { href: seat.runner_up_wiki, target: '_blank', rel: 'noreferrer', className: 'font-mono text-[10px] text-blue-400 hover:underline' }, 'Wikipedia ↗')
              ),
              h('div', { className: 'font-semibold text-sm truncate' }, seat.runner_up_name || '—'),
              h('div', { className: 'text-xs flex items-center gap-2 mt-0.5' },
                h('span', { className: 'badge text-white', style: { background: rColor } }, seat.runner_up),
                h('span', { className: 'font-mono', style: { color: 'var(--muted)' } }, `${seat.runner_up_votes.toLocaleString('en-IN')} votes${seat.runner_up_pct != null ? ` (${seat.runner_up_pct.toFixed(1)}%)` : ''}`)
              )
            )
          )
        ),
        h('div', { className: 'kpi-strip mt-4', style: { gridTemplateColumns: '1fr 1fr' } },
          h(KpiCell, { label: 'MC Win Odds', value: `${seat.win_prob.toFixed(1)}%`, tone: seat.win_prob >= 60 ? 'good' : seat.win_prob >= 40 ? 'warn' : 'bad' }),
          h(KpiCell, { label: 'Majority Leverage', value: `${seat.leverage > 0 ? '+' : ''}${seat.leverage.toFixed(1)}`, sub: 'pts to P(113+)', tone: 'info' }),
          h(KpiCell, { label: 'True / Top-2 Gap', value: `${seat.true_margin_pct != null ? seat.true_margin_pct.toFixed(1) : seat.margin_pct.toFixed(1)}`, sub: `${seat.margin_pct.toFixed(1)} pts top-2` }),
          h(KpiCell, { label: 'ENP Floor', value: seat.enp_floor != null ? seat.enp_floor.toFixed(2) : '—', sub: `${seat.others_pct != null ? seat.others_pct.toFixed(1) + '% Others' : '—'}` })
        ),
        h('div', { className: 'mt-4' },
          h('div', { className: 'eyebrow mb-1' }, `Total Vote Share · Margin ${seat.vote_margin.toLocaleString('en-IN')} votes`),
          h(EChart, { option: barOpt, height: 84, theme })
        ),
        onCompare && h('button', { onClick: () => onCompare(seat), className: 'btn-ghost w-full justify-center mt-2' }, 'Open in Head-to-Head Seat Duel →'),
        contestedEntries.length > 0 && h('div', { className: 'panel-inset p-3.5 mt-4' },
          h('div', { className: 'eyebrow mb-2' }, '2023 Major Party Nominees'),
          h('div', { className: 'space-y-1.5 text-xs' },
            contestedEntries.map(([party, cand]) =>
              h('div', { key: party, className: 'flex items-center justify-between gap-2' },
                h('span', { className: 'badge text-white', style: { background: partyColor(party, partyColors) } }, party),
                h('span', { className: 'truncate font-medium' }, cand || '—')
              )
            )
          )
        ),
        seat.by_election_lost_2024 && h('div', { className: 'mt-3 p-3 rounded-md border text-xs', style: { borderColor: '#d97706', background: 'rgba(245,158,11,0.1)', color: '#fbbf24' } }, h('strong', null, '2024 By-Election: '), seat.by_election_note),
        seat.winner_2018 && h('div', { className: 'panel-inset p-3 mt-3 flex items-center justify-between gap-2 text-xs' },
          h('div', null,
            h('div', { className: 'eyebrow' }, '2018 → 2023 History'),
            h('div', { className: 'mt-0.5 font-mono' }, `2018: ${seat.winner_2018}${seat.winner_name_2018 ? ` (${seat.winner_name_2018})` : ''} · ${seat.margin_pct_2018 != null ? seat.margin_pct_2018.toFixed(1) + '%' : '—'}`)
          ),
          h('span', { className: 'badge text-white shrink-0', style: { background: seat.flipped_18_23 ? '#f59e0b' : '#475569' } }, seat.flipped_18_23 ? `FLIP: ${seat.flip_path_18_23}` : 'HELD')
        ),
        seat.third_or_lower && h('div', { className: 'mt-3 p-3 rounded-md border text-xs', style: { borderColor: '#3b82f6', background: 'rgba(59,130,246,0.1)', color: '#93c5fd' } }, 'Alliance placed 3rd or lower here; actual gap exceeds top-2 margin.'),
        h('div', { className: 'panel-inset p-3.5 mt-4' },
          h('div', { className: 'eyebrow mb-2', style: { color: 'var(--accent)' } }, 'Campaign Playbook'),
          h('ul', { className: 'text-xs space-y-1.5 list-disc pl-4 leading-relaxed', style: { color: 'var(--text-2)' } },
            h('li', null, h('strong', null, 'Action: '), seat.action),
            h('li', null, h('strong', null, 'Message: '), seat.region_message),
            h('li', null, h('strong', null, 'Proof needed: '), seat.region_proof)
          )
        ),
        h('div', { className: 'panel-inset p-3.5 mt-3' },
          h('div', { className: 'eyebrow mb-1', style: { color: '#10b981' } }, 'Constituency Budget Allocation'),
          seat.spent_cr != null
            ? h('div', { className: 'text-xs font-mono' }, `Rs ${seat.spent_cr.toFixed(1)} Cr used / Rs ${seat.allocated_cr.toFixed(1)} Cr (${((100 * seat.spent_cr) / seat.allocated_cr).toFixed(1)}%)`)
            : h('div', { className: 'text-xs', style: { color: 'var(--muted)' } }, `Rs ${seat.allocated_cr.toFixed(0)} Cr baseline (MLALAD + 2025-26 special grant). Actual spent awaits official upload.`)
        ),
        h('div', { className: 'panel-inset p-3.5 mt-3' },
          h('div', { className: 'eyebrow mb-2', style: { color: '#3b82f6' } }, `Live Headlines · ${seat.district}`),
          loadingNews
            ? h('div', { className: 'text-xs', style: { color: 'var(--muted)' } }, 'Matching collected news...')
            : seatNews.length === 0
              ? h('div', { className: 'text-xs', style: { color: 'var(--muted)' } }, 'No collected headlines mention this seat yet. Use Sync News in the top bar.')
              : h('div', { className: 'space-y-2' },
                  seatNews.map((n, idx) =>
                    h('a', { key: idx, href: n.url, target: '_blank', rel: 'noreferrer', className: 'block p-2 rounded border transition text-xs hover:border-blue-500/60', style: { borderColor: 'var(--border)' } },
                      h('div', { className: 'font-medium leading-snug' }, n.title),
                      h('div', { className: 'font-mono text-[10px] mt-1 text-blue-400' }, `${n.publisher}${n.published ? ` · ${n.published}` : ''} ↗`)
                    )
                  )
                )
        ),
        h(DrawerFieldNoteEditor, { seat })
      )
    );
  }

  function DrawerFieldNoteEditor({ seat }) {
    const fn = seat.field_note || {};
    const [status, setStatus] = useState(fn.status || 'Scouting');
    const [readiness, setReadiness] = useState(fn.readiness != null ? fn.readiness : 5);
    const [boothCov, setBoothCov] = useState(fn.booth_cov_pct != null ? fn.booth_cov_pct : 0);
    const [owner, setOwner] = useState(fn.owner || '');
    const [notes, setNotes] = useState(fn.notes || '');
    const [msg, setMsg] = useState('');
    useEffect(() => {
      const f = seat.field_note || {};
      setStatus(f.status || 'Scouting');
      setReadiness(f.readiness != null ? f.readiness : 5);
      setBoothCov(f.booth_cov_pct != null ? f.booth_cov_pct : 0);
      setOwner(f.owner || '');
      setNotes(f.notes || '');
      setMsg('');
    }, [seat.ac_no, seat.field_note]);
    const save = () => {
      setMsg('Saving...');
      fetch('/api/field-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ac_no: seat.ac_no, status, readiness, booth_cov_pct: boothCov, owner, notes, caste_note: (seat.field_note && seat.field_note.caste_note) || '' }),
      }).then((r) => r.json()).then((d) => setMsg(d.ok ? `Saved ✓ (${d.updated_at.slice(11, 16)} UTC)` : `Error: ${d.error}`)).catch(() => setMsg('Error'));
    };
    return h('div', { className: 'panel-inset p-3.5 mt-3 space-y-2' },
      h('div', { className: 'eyebrow', style: { color: '#f59e0b' } }, 'Field Readiness Note (SQLite WAL)'),
      h('div', { className: 'grid grid-cols-2 gap-2' },
        h('select', { value: status, onChange: (e) => setStatus(e.target.value), className: 'ctrl-select text-[11px]' },
          ['Unassigned', 'Scouting', 'Ground Team Active', 'Candidate Finalized', 'Lock / Defend'].map((st) => h('option', { key: st, value: st }, st))
        ),
        h('input', { value: owner, onChange: (e) => setOwner(e.target.value), placeholder: 'Owner name', className: 'ctrl-input text-[11px]' }),
        h('div', null,
          h('div', { className: 'text-[10px] font-mono mb-0.5', style: { color: 'var(--muted)' } }, `Ready: ${readiness}/10`),
          h('input', { type: 'range', className: 'desk-range', min: 1, max: 10, value: readiness, onChange: (e) => setReadiness(parseInt(e.target.value, 10)) })
        ),
        h('div', null,
          h('div', { className: 'text-[10px] font-mono mb-0.5', style: { color: 'var(--muted)' } }, `Booths: ${boothCov}%`),
          h('input', { type: 'range', className: 'desk-range', min: 0, max: 100, step: 5, value: boothCov, onChange: (e) => setBoothCov(parseInt(e.target.value, 10)) })
        )
      ),
      h('textarea', { value: notes, onChange: (e) => setNotes(e.target.value), rows: 2, placeholder: 'Log local issues, rebel risk, or ground action...', className: 'ctrl-input w-full text-[11px]' }),
      h('div', { className: 'flex items-center justify-between gap-2' },
        h('button', { onClick: save, className: 'btn-primary py-1 text-[11px]' }, 'Save Field Note'),
        msg && h('span', { className: 'font-mono text-[10px] text-emerald-400' }, msg)
      )
    );
  }

  function CommandPalette({ open, onClose, seats, onPickSeat }) {
    const [q, setQ] = useState('');
    useEffect(() => { if (open) setQ(''); }, [open]);
    if (!open) return null;
    const ql = q.trim().toLowerCase();
    const matches = seats.filter((s) => seatMatchesQuery(s, ql)).slice(0, 14);
    return h('div', { className: 'fixed inset-0 z-50 flex items-start justify-center pt-20 px-4', style: { background: 'rgba(2,6,23,0.68)' }, onClick: onClose },
      h('div', { className: 'panel w-full max-w-xl p-3 fade-in', onClick: (e) => e.stopPropagation() },
        h('div', { className: 'flex items-center gap-2 px-2 pb-2 border-b', style: { borderColor: 'var(--border)' } },
          h(Icon, { name: 'search', className: 'w-4 h-4 text-slate-400' }),
          h('input', { autoFocus: true, value: q, onChange: (e) => setQ(e.target.value), placeholder: 'Jump to seat, AC #, district, Lok Sabha PC, MLA, or nominee...', className: 'w-full bg-transparent text-sm outline-none', style: { color: 'var(--text)' } }),
          h('span', { className: 'font-mono text-[10px] px-1.5 py-0.5 rounded border', style: { borderColor: 'var(--border)', color: 'var(--muted)' } }, 'ESC')
        ),
        h('div', { className: 'mt-2 max-h-80 overflow-y-auto space-y-0.5' },
          matches.map((s) =>
            h('button', {
              key: s.ac_no,
              onClick: () => { onPickSeat(s); onClose(); },
              className: 'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded text-left text-xs transition hover:bg-white/5',
            },
              h('span', { className: 'min-w-0 truncate' },
                h('span', { className: 'font-mono text-orange-400 mr-2 font-semibold' }, `#${s.ac_no}`),
                h('strong', null, s.name),
                h('span', { className: 'ml-2', style: { color: 'var(--muted)' } }, `${s.winner_name || s.winner_2023} · ${s.district}`)
              ),
              h('span', { className: 'badge text-white shrink-0', style: { background: s.tier_color } }, s.tier_label)
            )
          )
        )
      )
    );
  }

  function App() {
    const [tab, setTab] = useState('overview');
    const [theme, setTheme] = useState('dark');
    const [swing, setSwing] = useState(0);
    const [adjustBy, setAdjustBy] = useState(true);
    const [hemiMode, setHemiMode] = useState('projected');
    const [regionFilter, setRegionFilter] = useState('');
    const [partnerFilter, setPartnerFilter] = useState('All');
    const [searchQ, setSearchQ] = useState('');
    const [selectedSeat, setSelectedSeat] = useState(null);
    const [duelPair, setDuelPair] = useState([173, 184]);
    const [cmdOpen, setCmdOpen] = useState(false);

    const [wrData, setWrData] = useState(null);
    const [mapData, setMapData] = useState(null);
    const [geoAc, setGeoAc] = useState(null);
    const [geoDist, setGeoDist] = useState(null);
    const [mapMode, setMapMode] = useState('winner');
    const [mapPcFilter, setMapPcFilter] = useState('');
    const [showDistricts, setShowDistricts] = useState(true);

    const [bayesParams, setBayesParams] = useState({ prior_mean: 0.0, prior_sd: 3.5, poll_swing: 2.5, n: 1500, bias: 0.0, deff: 1.5, rho: 0.6, adjust_by: true });
    const [bayesData, setBayesData] = useState(null);
    const [quantParams, setQuantParams] = useState({ swing: 1.5, inc: 0, blr: 0, rho: 0.6, bjp_pen: 0.5, jds_pen: 0.5, budget: 250, adjust_by: true });
    const [quantData, setQuantData] = useState(null);
    const [ssParams, setSsParams] = useState({ target: 75, strategy: 'old_mysuru', adjust_by: true });
    const [ssData, setSsData] = useState(null);
    const [newsSim, setNewsSim] = useState(0.35);
    const [newsData, setNewsData] = useState(null);
    const [spendData, setSpendData] = useState([]);
    const [diagRho, setDiagRho] = useState(0.6);
    const [diagData, setDiagData] = useState(null);
    const [auditData, setAuditData] = useState(null);
    const [histData, setHistData] = useState(null);
    const [fieldData, setFieldData] = useState(null);
    const [briefData, setBriefData] = useState(null);
    const [calData, setCalData] = useState(null);
    const [opsNote, setOpsNote] = useState('');
    const [syncing, setSyncing] = useState(false);
    const [syncNote, setSyncNote] = useState('');

    useEffect(() => {
      document.documentElement.classList.toggle('light', theme === 'light');
    }, [theme]);

    useEffect(() => {
      const onKey = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdOpen((o) => !o); }
        if (e.key === 'Escape') { setCmdOpen(false); setSelectedSeat(null); }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []);

    useEffect(() => {
      const t = setTimeout(() => {
        fetch(`/api/war-room?swing=${swing}&adjust_by=${adjustBy}`).then((r) => r.json()).then(setWrData);
      }, 140);
      return () => clearTimeout(t);
    }, [swing, adjustBy]);

    useEffect(() => {
      if (tab !== 'history') return;
      if (!histData) fetch('/api/history-summary').then((r) => r.json()).then(setHistData);
    }, [tab, histData]);

    const reloadFieldNotes = () => fetch('/api/field-notes').then((r) => r.json()).then(setFieldData);
    useEffect(() => {
      if (tab === 'field_ops') reloadFieldNotes();
    }, [tab]);

    useEffect(() => {
      if (tab !== 'briefing') return;
      fetch(`/api/briefing?swing=${swing}&adjust_by=${adjustBy}`).then((r) => r.json()).then(setBriefData);
    }, [tab, swing, adjustBy]);

    useEffect(() => {
      if (tab !== 'calibration' && tab !== 'bayes') return;
      if (!calData) fetch('/api/calibration').then((r) => r.json()).then(setCalData);
    }, [tab, calData]);

    useEffect(() => {
      if (tab !== 'map') return;
      fetch(`/api/map?swing=${swing}&adjust_by=${adjustBy}`).then((r) => r.json()).then(setMapData);
      if (!geoAc) fetch('/api/geojson/ac').then((r) => r.json()).then(setGeoAc);
      if (!geoDist) fetch('/api/geojson/districts').then((r) => r.json()).then(setGeoDist);
    }, [tab, swing, adjustBy, geoAc, geoDist]);

    useEffect(() => {
      if (tab !== 'bayes') return;
      const qs = new URLSearchParams(bayesParams).toString();
      fetch(`/api/bayesian?${qs}`).then((r) => r.json()).then(setBayesData);
    }, [tab, bayesParams]);

    useEffect(() => {
      if (tab !== 'quant') return;
      const qs = new URLSearchParams(quantParams).toString();
      fetch(`/api/quant?${qs}`).then((r) => r.json()).then(setQuantData);
    }, [tab, quantParams]);

    useEffect(() => {
      if (tab !== 'sharing') return;
      const qs = new URLSearchParams(ssParams).toString();
      fetch(`/api/seat-sharing?${qs}`).then((r) => r.json()).then(setSsData);
    }, [tab, ssParams]);

    useEffect(() => {
      if (tab !== 'news') return;
      fetch(`/api/news?sim=${newsSim}`).then((r) => r.json()).then(setNewsData);
    }, [tab, newsSim]);

    useEffect(() => {
      if (tab !== 'roadmap') return;
      fetch('/api/spending').then((r) => r.json()).then((d) => setSpendData(d.rows || []));
    }, [tab]);

    useEffect(() => {
      if (tab !== 'ops') return;
      fetch(`/api/diagnostics?rho=${diagRho}`).then((r) => r.json()).then(setDiagData);
      fetch('/api/audit').then((r) => r.json()).then(setAuditData);
    }, [tab, diagRho]);

    const runAudit = () => {
      setOpsNote('Running invariants...');
      fetch('/api/audit').then((r) => r.json()).then((d) => { setAuditData(d); setOpsNote(`Audit: ${d.passed}/${d.total} PASS (${d.duration_ms} ms)`); });
      fetch(`/api/diagnostics?rho=${diagRho}`).then((r) => r.json()).then(setDiagData);
    };
    const clearCache = () => {
      fetch('/api/ops/clear-cache', { method: 'POST' }).then((r) => r.json()).then((d) => {
        setOpsNote(`Cleared ${d.cleared} TTL cache entries`);
        fetch(`/api/diagnostics?rho=${diagRho}`).then((r) => r.json()).then(setDiagData);
      });
    };

    const syncLiveNews = () => {
      setSyncing(true);
      setSyncNote('');
      fetch('/api/news/refresh', { method: 'POST' })
        .then((r) => r.json())
        .then((d) => {
          setSyncNote(`+${d.added} (${d.total})`);
          fetch(`/api/war-room?swing=${swing}&adjust_by=${adjustBy}`).then((r) => r.json()).then(setWrData);
          if (tab === 'news') fetch(`/api/news?sim=${newsSim}`).then((r) => r.json()).then(setNewsData);
          setSyncing(false);
        })
        .catch(() => { setSyncNote('Retry'); setSyncing(false); });
    };

    const filteredIds = useMemo(() => {
      if (!wrData) return new Set();
      const ql = searchQ.trim().toLowerCase();
      return new Set(
        wrData.seats
          .filter((s) => (!regionFilter || s.region === regionFilter) && (partnerFilter === 'All' || s.partner === partnerFilter) && seatMatchesQuery(s, ql))
          .map((s) => s.ac_no)
      );
    }, [wrData, regionFilter, partnerFilter, searchQ]);

    const downloadCsv = (rows, filename) => {
      if (!rows.length) return;
      const safeCell = (val) => {
        const s = String(val ?? '');
        const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
        return JSON.stringify(neutralized);
      };
      const cols = Object.keys(rows[0]);
      const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => safeCell(r[c])).join(','))].join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = filename;
      a.click();
    };

    const [savedScenarios, setSavedScenarios] = useState(() => {
      try { return JSON.parse(localStorage.getItem('ka2028_scenarios') || '[]'); } catch { return []; }
    });
    const saveCurrentScenario = () => {
      if (!wrData) return;
      const entry = {
        id: Date.now(),
        label: `${swing > 0 ? '+' : ''}${swing.toFixed(1)} pts${adjustBy ? ' (2024)' : ' (2023)'}`,
        swing, adjustBy,
        proj: wrData.projected_seats, pMaj: wrData.p_majority, gains: wrData.gains, losses: wrData.losses,
      };
      const next = [entry, ...savedScenarios.filter((x) => x.label !== entry.label)].slice(0, 5);
      setSavedScenarios(next);
      try { localStorage.setItem('ka2028_scenarios', JSON.stringify(next)); } catch {}
    };
    const deleteScenario = (id) => {
      const next = savedScenarios.filter((x) => x.id !== id);
      setSavedScenarios(next);
      try { localStorage.setItem('ka2028_scenarios', JSON.stringify(next)); } catch {}
    };

    const navGroups = [
      { label: 'Command', items: [['overview', 'Overview', 'overview'], ['map', 'Choropleth Map', 'map'], ['mlas', 'MLAs & Duel', 'mlas'], ['history', 'History 18→23', 'roadmap']] },
      { label: 'Modeling', items: [['calibration', 'Empirical Lab', 'quant'], ['bayes', 'Bayesian Lab', 'bayes'], ['quant', 'Quant & Budget', 'quant'], ['sharing', 'Seat Sharing', 'sharing']] },
      { label: 'Operations', items: [['field_ops', 'Field Ops & Hub', 'mlas'], ['briefing', 'Briefing Deck', 'news'], ['news', 'News & NLP', 'news'], ['roadmap', 'Roadmap', 'roadmap'], ['ops', 'System & Ops', 'ops']] },
    ];
    const pageTitles = {
      overview: 'War Room Overview',
      map: '224-AC Choropleth Map',
      mlas: 'MLAs, Contestant Duel & Post-Mortem',
      history: '2018 → 2023 Real Swing & Flip Ledger',
      calibration: 'Empirical 2018→2023 Calibration & LORO CV',
      bayes: 'Bayesian Poll Updater & Backtest',
      quant: 'Monte Carlo & Budget Optimizer',
      sharing: 'BJP–JD(S) Seat-Sharing Desk',
      field_ops: 'SQLite Field Ops & CSV Upload Hub',
      briefing: 'Executive Briefing Deck (Print / PDF)',
      news: 'Live News & NLP Intelligence',
      roadmap: '2027–2028 Roadmap & Playbooks',
      ops: 'System Telemetry & Audit',
    };

    if (!wrData) {
      return h('div', { className: 'min-h-screen flex items-center justify-center' },
        h('div', { className: 'panel p-8 text-center' },
          h('div', { className: 'eyebrow mb-2', style: { color: 'var(--accent)' } }, 'Initializing Engine'),
          h('div', { className: 'font-display text-xl font-bold' }, 'Karnataka 2028 Election Desk'),
          h('div', { className: 'text-xs mt-1.5 font-mono', style: { color: 'var(--muted)' } }, 'Loading 224 seats · GeoJSON · Cholesky MC...')
        )
      );
    }

    const partyCounts = wrData.seats.reduce((acc, s) => {
      acc[s.winner] = (acc[s.winner] || 0) + 1;
      return acc;
    }, {});
    const bjpProj = wrData.seats.filter((s) => s.projected_ours && (s.partner === 'BJP' || s.winner === 'BJP')).length;
    const jdsProj = wrData.projected_seats - bjpProj;
    const incProj = wrData.seats.filter((s) => !s.projected_ours && s.winner === 'Congress').length;
    const othProj = Math.max(0, 224 - wrData.projected_seats - incProj);

    const closest10 = wrData.seats.filter((s) => !s.ours_base && !s.third_or_lower).sort((a, b) => a.margin_pct - b.margin_pct).slice(0, 10).reverse();

    const needleOpt = {
      series: [{
        type: 'gauge',
        startAngle: 180,
        endAngle: 0,
        center: ['50%', '72%'],
        radius: '108%',
        min: 0,
        max: 100,
        splitNumber: 4,
        axisLine: { lineStyle: { width: 12, color: [[0.35, '#f43f5e'], [0.65, '#f59e0b'], [1, '#10b981']] } },
        pointer: { length: '62%', width: 4, itemStyle: { color: theme === 'light' ? '#11161d' : '#f3f6fb' } },
        anchor: { show: true, size: 9, itemStyle: { color: '#f97316' } },
        axisTick: { show: false },
        splitLine: { length: 10, lineStyle: { color: theme === 'light' ? '#818b98' : '#475569', width: 1.5 } },
        axisLabel: { distance: 16, fontSize: 10, color: theme === 'light' ? '#5d6673' : '#8492a6', formatter: (v) => (v === 0 || v === 50 || v === 100 ? `${v}%` : '') },
        title: { offsetCenter: [0, '-18%'], fontSize: 10, color: theme === 'light' ? '#5d6673' : '#8492a6', fontFamily: 'JetBrains Mono' },
        detail: { valueAnimation: true, offsetCenter: [0, '20%'], fontSize: 28, fontWeight: 700, fontFamily: 'Space Grotesk', color: wrData.p_majority >= 50 ? '#10b981' : '#f97316', formatter: '{value}%' },
        data: [{ value: wrData.p_majority, name: 'P(113+)' }],
      }],
    };

    const swingCurveOpt = {
      tooltip: { trigger: 'axis' },
      legend: { top: 0 },
      grid: { left: 8, right: 14, top: 30, bottom: 24, containLabel: true },
      xAxis: { type: 'category', data: wrData.curve.swings.map((v) => `${v > 0 ? '+' : ''}${v}`), axisLabel: { interval: 7 } },
      yAxis: { type: 'value', min: 20, max: 190 },
      series: [
        { name: '2023 baseline', type: 'line', smooth: false, showSymbol: false, color: '#f97316', lineStyle: { width: 2 }, areaStyle: { opacity: 0.08 }, data: wrData.curve.c2023,
          markLine: { symbol: 'none', label: { formatter: '{b}', fontSize: 10 }, data: [{ yAxis: 113, name: '113', lineStyle: { color: '#10b981', type: 'dashed', width: 1.5 } }, { xAxis: `${swing > 0 ? '+' : ''}${swing}`, name: 'Now', lineStyle: { color: '#3b82f6', type: 'dotted', width: 1.5 } }] } },
        { name: '2024 adjusted', type: 'line', smooth: false, showSymbol: false, color: '#3b82f6', lineStyle: { width: 1.8, type: 'dashed' }, data: wrData.curve.c2024 },
      ],
    };

    const closestOpt = {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 6, right: 32, top: 8, bottom: 16, containLabel: true },
      xAxis: { type: 'value', max: Math.ceil(Math.max(2, ...closest10.map((s) => s.margin_pct))) + 0.5 },
      yAxis: { type: 'category', data: closest10.map((s) => `#${s.ac_no} ${s.name}`), axisLabel: { fontSize: 10.5 } },
      series: [{ type: 'bar', barWidth: 13, label: { show: true, position: 'right', formatter: '{c}%', fontSize: 10 }, data: closest10.map((s) => ({ value: s.margin_pct, itemStyle: { color: s.partner === 'JD(S)' ? '#10b981' : '#f97316' } })) }],
    };

    const openDuel = (s) => {
      setDuelPair((prev) => [s.ac_no, prev[0] === s.ac_no ? prev[1] : prev[0]]);
      setSelectedSeat(null);
      setTab('mlas');
    };

    return h('div', { className: 'desk-shell' },
      // Fixed Editorial Left Navigation Rail
      h('aside', { className: 'desk-sidebar' },
        h('div', { className: 'px-4 py-4 border-b flex items-center gap-2.5', style: { borderColor: 'var(--border)' } },
          h('div', { className: 'w-8 h-8 rounded-md flex items-center justify-center font-display text-sm font-bold text-white', style: { background: 'var(--accent)' } }, 'KA'),
          h('div', { className: 'leading-tight min-w-0' },
            h('div', { className: 'font-display text-sm font-bold tracking-tight truncate' }, 'Karnataka 2028'),
            h('div', { className: 'font-mono text-[9.5px] uppercase tracking-widest', style: { color: 'var(--muted)' } }, 'Election Desk v4')
          )
        ),
        h('nav', { className: 'sidebar-nav-wrap flex-1 overflow-y-auto px-3 py-3 space-y-4' },
          navGroups.map((grp) =>
            h('div', { key: grp.label, className: 'space-y-0.5' },
              h('div', { className: 'sidebar-group-label eyebrow px-2.5 pb-1' }, grp.label),
              grp.items.map(([id, lbl, ic]) =>
                h('button', { key: id, onClick: () => setTab(id), className: `nav-item ${tab === id ? 'active' : ''}` },
                  h(Icon, { name: ic, stroke: id !== 'overview' && id !== 'mlas', className: 'w-4 h-4' }),
                  lbl
                )
              )
            )
          )
        ),
        h('div', { className: 'sidebar-footer px-4 py-3 border-t text-[11px] font-mono space-y-1', style: { borderColor: 'var(--border)', color: 'var(--muted)' } },
          h('div', { className: 'flex items-center gap-2' }, h('span', { className: 'live-dot live-pulse' }), h('span', null, '224 AC · 28 LS · LIVE')),
          h('div', { style: { color: 'var(--dim)' } }, `${wrData.news_items} articles · 14 feeds`),
          h('div', { style: { color: 'var(--dim)' } }, 'ECI / Wiki baseline')
        )
      ),

      // Main workspace
      h('div', { className: 'desk-main' },
        // Clean compact command topbar
        h('header', { className: 'desk-topbar' },
          h('div', { className: 'flex items-center gap-2.5 min-w-0' },
            h('span', { className: 'eyebrow hidden sm:inline', style: { color: 'var(--accent)' } }, 'DESK'),
            h('span', { className: 'text-slate-600 hidden sm:inline' }, '/'),
            h('h1', { className: 'font-display text-base font-bold truncate' }, pageTitles[tab] || 'Overview')
          ),
          h('div', { className: 'flex items-center gap-2 shrink-0' },
            h('div', { className: 'hidden xl:flex items-center gap-2.5 px-3 py-1 rounded-md border', style: { borderColor: 'var(--border)', background: 'var(--surface)' } },
              h('span', { className: 'eyebrow' }, 'Swing'),
              h('input', { type: 'range', className: 'desk-range w-24', min: -10, max: 10, step: 0.5, value: swing, onChange: (e) => setSwing(parseFloat(e.target.value)) }),
              h('span', { className: 'font-mono text-[11px] font-bold tabular w-11 text-right', style: { color: swing > 0 ? '#10b981' : swing < 0 ? '#f43f5e' : 'var(--accent)' } }, `${swing > 0 ? '+' : ''}${swing.toFixed(1)}`),
              h('label', { className: 'flex items-center gap-1.5 text-[11px] cursor-pointer pl-2 border-l', style: { borderColor: 'var(--border)', color: 'var(--muted)' } },
                h('input', { type: 'checkbox', checked: adjustBy, onChange: (e) => setAdjustBy(e.target.checked), className: 'accent-orange-500 w-3.5 h-3.5' }),
                '2024'
              )
            ),
            h('button', { onClick: () => setCmdOpen(true), className: 'btn-ghost hidden sm:inline-flex' },
              h(Icon, { name: 'search', className: 'w-3.5 h-3.5' }),
              'Search',
              h('kbd', { className: 'font-mono text-[9.5px] px-1 rounded border ml-1', style: { borderColor: 'var(--border-strong)', color: 'var(--muted)' } }, 'Ctrl+K')
            ),
            h('button', { onClick: syncLiveNews, disabled: syncing, className: 'btn-primary' },
              h(Icon, { name: 'refresh', className: `w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}` }),
              h('span', { className: 'hidden sm:inline' }, syncing ? 'Syncing...' : (syncNote || 'Sync News'))
            ),
            h('button', { onClick: () => setTheme(theme === 'dark' ? 'light' : 'dark'), className: 'btn-ghost p-1.5', title: 'Toggle light/dark theme' },
              h(Icon, { name: theme === 'dark' ? 'sun' : 'moon', className: 'w-4 h-4' })
            )
          )
        ),

        // Subtle live broadcast ticker
        h('div', { className: 'ticker-bar' },
          h('div', { className: 'ticker-track' },
            [0, 1].flatMap((dup) => [
              h('span', { key: `${dup}-a`, style: { color: 'var(--accent)' } }, `BASELINE ${wrData.base_seats}/224`),
              h('span', { key: `${dup}-b`, style: { color: '#10b981' } }, `TARGET 113 (${wrData.need_seats} NEEDED)`),
              h('span', { key: `${dup}-c`, style: { color: 'var(--text-2)' } }, `SWING ${swing > 0 ? '+' : ''}${swing.toFixed(1)} PTS → ${wrData.projected_seats} SEATS (${wrData.gains}↑ ${wrData.losses}↓)`),
              h('span', { key: `${dup}-d`, style: { color: '#3b82f6' } }, `CHOLESKY P(113+): ${wrData.p_majority}%`),
              h('span', { key: `${dup}-e`, style: { color: 'var(--muted)' } }, `2023 HELD: INC ${partyCounts.Congress || 0} · BJP ${partyCounts.BJP || 0} · JD(S) ${partyCounts['JD(S)'] || 0}`),
              h('span', { key: `${dup}-f`, style: { color: 'var(--muted)' } }, `GEOJSON: 224 AC POLYGONS · 28 LOK SABHA PCs`),
            ])
          )
        ),

        h('main', { className: 'p-4 md:p-6 max-w-[1460px] w-full mx-auto space-y-5' },
          // ==================== OVERVIEW: HEMICYCLE + NEEDLE + MATRIX ====================
          tab === 'overview' && h(React.Fragment, null,
            // Compact hairline KPI strip
            h('div', { className: 'kpi-strip fade-in' },
              h(KpiCell, { label: 'Baseline Held', value: `${wrData.base_seats}`, sub: adjustBy ? '2024 by-poll adjusted' : '2023 general result' }),
              h(KpiCell, { label: 'Projected Seats', value: `${wrData.projected_seats}`, sub: `${wrData.gains} gains · ${wrData.losses} at risk`, tone: wrData.projected_seats >= 113 ? 'good' : 'accent' }),
              h(KpiCell, { label: 'Gap to 113', value: wrData.projected_seats >= 113 ? `+${wrData.projected_seats - 113}` : `-${113 - wrData.projected_seats}`, sub: wrData.projected_seats >= 113 ? 'Majority cushion' : 'Seats short', tone: wrData.projected_seats >= 113 ? 'good' : 'bad' }),
              h(KpiCell, { label: 'Swing to 113', value: wrData.req_swing != null ? `${wrData.req_swing}` : 'N/A', sub: 'Uniform top-2 pts', tone: 'info' }),
              h(KpiCell, { label: 'P(Majority 113+)', value: `${wrData.p_majority}%`, sub: '1,500 Cholesky runs', tone: wrData.p_majority >= 50 ? 'good' : 'warn' })
            ),

            // Saved Scenario Snapshots strip (localStorage)
            h('div', { className: 'panel px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs' },
              h('span', { className: 'eyebrow mr-1' }, 'Scenarios'),
              h('button', { onClick: saveCurrentScenario, className: 'chip active' }, '+ Snapshot Current'),
              savedScenarios.length === 0
                ? h('span', { className: 'font-mono text-[11px]', style: { color: 'var(--dim)' } }, 'Save swing scenarios here to compare projections side by side.')
                : savedScenarios.map((sc) => h('span', { key: sc.id, className: 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono text-[11px] cursor-pointer hover:border-orange-500', style: { borderColor: 'var(--border-strong)', background: 'var(--surface-2)' }, onClick: () => { setSwing(sc.swing); setAdjustBy(sc.adjustBy); } },
                    h('span', { className: 'font-bold' }, sc.label),
                    h('span', { style: { color: sc.proj >= 113 ? '#10b981' : '#f97316' } }, `${sc.proj} seats`),
                    h('span', { style: { color: 'var(--muted)' } }, `(${sc.pMaj}%)`),
                    h('button', { onClick: (e) => { e.stopPropagation(); deleteScenario(sc.id); }, className: 'ml-1 opacity-60 hover:opacity-100' }, '×')
                  ))
            ),

            // Mobile/tablet swing bar
            h('div', { className: 'panel p-3 flex xl:hidden flex-wrap items-center gap-4' },
              h('div', { className: 'flex-1 min-w-[180px]' },
                h('div', { className: 'flex justify-between text-xs mb-1' }, h('span', { className: 'eyebrow' }, 'Uniform swing'), h('span', { className: 'font-mono font-bold text-orange-400' }, `${swing > 0 ? '+' : ''}${swing.toFixed(1)} pts`)),
                h('input', { type: 'range', className: 'desk-range', min: -10, max: 10, step: 0.5, value: swing, onChange: (e) => setSwing(parseFloat(e.target.value)) })
              ),
              h('label', { className: 'flex items-center gap-2 text-xs cursor-pointer' },
                h('input', { type: 'checkbox', checked: adjustBy, onChange: (e) => setAdjustBy(e.target.checked), className: 'accent-orange-500 w-3.5 h-3.5' }),
                '2024 by-polls (-2)'
              )
            ),

            // Hero Row: 224-Seat Vidhana Soudha Hemicycle + Majority Needle
            h('div', { className: 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch' },
              h('div', { className: 'xl:col-span-8 panel p-5 flex flex-col justify-between' },
                h('div', { className: 'flex flex-wrap items-center justify-between gap-2 mb-3' },
                  h('div', null,
                    h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Parliamentary Projection'),
                    h('h2', { className: 'font-display text-lg font-bold' }, 'Vidhana Soudha 224-Seat Hemicycle')
                  ),
                  h('div', { className: 'seg' },
                    [['projected', 'Projected'], ['winner', '2023 Held'], ['tier', 'Priority']].map(([k, lbl]) =>
                      h('button', { key: k, onClick: () => setHemiMode(k), className: `seg-btn ${hemiMode === k ? 'active' : ''}` }, lbl)
                    )
                  )
                ),
                h(HemicycleChart, { seats: wrData.seats, mode: hemiMode, filteredIds, selectedAc: selectedSeat && selectedSeat.ac_no, onSelectSeat: setSelectedSeat, partyColors: wrData.party_colors }),
                h('div', { className: 'flex flex-wrap items-center gap-4 mt-3 text-[11px] font-mono', style: { color: 'var(--muted)' } },
                  (hemiMode === 'tier'
                    ? wrData.tiers.map((t) => [t.label, t.color])
                    : [['BJP', '#f97316'], ['JD(S)', '#10b981'], ['Flip Gain', '#facc15'], ['At Risk', '#f43f5e'], ['Congress', '#3b82f6'], ['Ind/Oth', '#64748b']]
                  ).map(([lbl, clr]) => h('span', { key: lbl, className: 'inline-flex items-center gap-1.5' }, h('span', { className: 'w-2.5 h-2.5 rounded-full inline-block', style: { background: clr } }), lbl))
                )
              ),
              h('div', { className: 'xl:col-span-4 panel p-5 flex flex-col justify-between gap-4' },
                h('div', null,
                  h('div', { className: 'eyebrow' }, 'Correlated Forecast Dial'),
                  h('h2', { className: 'font-display text-lg font-bold' }, 'Majority Odds Needle'),
                  h(EChart, { option: needleOpt, height: 196, theme })
                ),
                h('div', { className: 'space-y-2.5 pt-3 border-t', style: { borderColor: 'var(--border)' } },
                  h('div', { className: 'flex items-center justify-between text-[11px] font-mono' },
                    h('span', { style: { color: 'var(--muted)' } }, 'SEAT BALANCE · 224 TOTAL'),
                    h('span', { className: 'text-emerald-400 font-semibold' }, 'TARGET 113')
                  ),
                  h('div', { className: 'relative h-4 w-full rounded overflow-hidden flex', style: { background: 'var(--border)' } },
                    h('div', { style: { width: `${(100 * bjpProj) / 224}%`, background: '#f97316' }, title: `BJP est. ${bjpProj}` }),
                    h('div', { style: { width: `${(100 * jdsProj) / 224}%`, background: '#10b981' }, title: `JD(S) est. ${jdsProj}` }),
                    h('div', { style: { width: `${(100 * othProj) / 224}%`, background: '#64748b' }, title: `Oth/Ind ${othProj}` }),
                    h('div', { style: { width: `${(100 * incProj) / 224}%`, background: '#3b82f6' }, title: `Congress ${incProj}` }),
                    h('div', { className: 'absolute top-0 bottom-0 w-0.5 bg-white', style: { left: '50.45%' } })
                  ),
                  h('div', { className: 'grid grid-cols-3 gap-2 text-xs font-mono' },
                    h('div', { className: 'panel-inset px-2.5 py-2' }, h('div', { className: 'text-[10px]', style: { color: '#f97316' } }, 'ALLIANCE'), h('div', { className: 'font-bold text-sm mt-0.5' }, `${wrData.projected_seats}`)),
                    h('div', { className: 'panel-inset px-2.5 py-2' }, h('div', { className: 'text-[10px]', style: { color: '#3b82f6' } }, 'CONGRESS'), h('div', { className: 'font-bold text-sm mt-0.5' }, `${incProj}`)),
                    h('div', { className: 'panel-inset px-2.5 py-2' }, h('div', { className: 'text-[10px]', style: { color: 'var(--muted)' } }, 'OTH / IND'), h('div', { className: 'font-bold text-sm mt-0.5' }, `${othProj}`))
                  ),
                  h('div', { className: 'flex gap-2 pt-1' },
                    h('button', { onClick: () => setTab('map'), className: 'btn-primary flex-1 justify-center' }, 'Open 224-AC Map →'),
                    h('button', { onClick: () => setTab('bayes'), className: 'btn-ghost flex-1 justify-center' }, 'Bayesian Lab')
                  )
                )
              )
            ),

            // Second Row: Regional Battleground Matrix + Trajectory + Closest 10
            h('div', { className: 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-start' },
              h('div', { className: 'xl:col-span-6 panel p-5' },
                h('div', { className: 'flex flex-wrap items-center justify-between gap-2 mb-3' },
                  h('div', null,
                    h('div', { className: 'eyebrow' }, 'Regional Tile Matrix'),
                    h('h3', { className: 'font-display text-base font-bold' }, `224 Seats · ${filteredIds.size} Highlighted`)
                  ),
                  h('div', { className: 'flex flex-wrap gap-1.5' },
                    h('select', { value: regionFilter, onChange: (e) => setRegionFilter(e.target.value), className: 'ctrl-select' },
                      h('option', { value: '' }, 'All regions'),
                      wrData.regions.map((rg) => h('option', { key: rg.name, value: rg.name }, rg.name))
                    ),
                    h('select', { value: partnerFilter, onChange: (e) => setPartnerFilter(e.target.value), className: 'ctrl-select' },
                      ['All', 'BJP', 'JD(S)', 'To be decided'].map((pt) => h('option', { key: pt, value: pt }, pt === 'All' ? 'All partners' : pt))
                    ),
                    h('input', { value: searchQ, onChange: (e) => setSearchQ(e.target.value), placeholder: 'Filter...', className: 'ctrl-input w-28' })
                  )
                ),
                h('div', { className: 'space-y-3' },
                  wrData.regions.map((rg) => {
                    const rSeats = wrData.seats.filter((s) => s.region === rg.name);
                    return h('div', { key: rg.name, className: 'flex flex-col sm:flex-row sm:items-start gap-2' },
                      h('div', { className: 'w-40 shrink-0 leading-tight pt-0.5' },
                        h('div', { className: 'text-xs font-semibold truncate' }, rg.name),
                        h('div', { className: 'font-mono text-[10px]', style: { color: 'var(--muted)' } }, `${rg.projected}/${rg.total} proj · ${rg.win_first} close`)
                      ),
                      h('div', { className: 'flex flex-wrap gap-1' },
                        rSeats.map((s) => {
                          const bg = hemiMode === 'tier' ? s.tier_color : hemiMode === 'projected' ? (s.flip_gain ? '#facc15' : s.flip_loss ? '#f43f5e' : partyColor(s.winner, wrData.party_colors)) : partyColor(s.winner_2023, wrData.party_colors);
                          const cls = ['seat-tile', s.flip_gain ? 'gain' : '', s.flip_loss ? 'loss' : '', selectedSeat && selectedSeat.ac_no === s.ac_no ? 'selected' : '', !filteredIds.has(s.ac_no) ? 'dimmed' : ''].join(' ');
                          return h('button', {
                            key: s.ac_no,
                            className: cls,
                            style: { background: bg },
                            title: `#${s.ac_no} ${s.name} · ${s.winner_name || s.winner} (${s.margin_pct}% top-2)`,
                            onClick: () => setSelectedSeat(s),
                          });
                        })
                      )
                    );
                  })
                )
              ),
              h('div', { className: 'xl:col-span-3 panel p-5' },
                h('div', { className: 'eyebrow' }, 'Elasticity'),
                h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Uniform Swing Curve'),
                h(EChart, { option: swingCurveOpt, height: 245, theme })
              ),
              h('div', { className: 'xl:col-span-3 panel p-5' },
                h('div', { className: 'eyebrow' }, 'Targets'),
                h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Top 10 Closest Flips'),
                h(EChart, { option: closestOpt, height: 245, theme })
              )
            )
          ),

          // ==================== REAL 224-AC CHOROPLETH MAP ====================
          tab === 'map' && h(ChoroplethMapView, {
            mapData, geoAc, geoDist, mapMode, setMapMode, mapPcFilter, setMapPcFilter,
            showDistricts, setShowDistricts, swing, setSwing, adjustBy, setAdjustBy, theme,
            onSelectAc: (ac) => { const found = wrData.seats.find((x) => x.ac_no === ac); if (found) setSelectedSeat(found); },
          }),

          // ==================== MLAs, FORENSICS & HEAD-TO-HEAD DUEL ====================
          tab === 'mlas' && h(MlaDirectoryView, {
            seats: wrData.seats, regions: wrData.regions, partyColors: wrData.party_colors, theme,
            duelPair, setDuelPair, onSelectSeat: setSelectedSeat, onExportCsv: downloadCsv,
          }),

          // ==================== BAYESIAN POLL UPDATER & BACKTEST ====================
          tab === 'bayes' && h(BayesianLabView, { bayesParams, setBayesParams, bayesData, theme }),

          // ==================== QUANT & BUDGET OPTIMIZER ====================
          tab === 'quant' && h(React.Fragment, null,
            h('div', { className: 'panel p-5 fade-in' },
              h('div', { className: 'eyebrow mb-1', style: { color: 'var(--accent)' } }, 'Cholesky Hierarchical MC & Concave Optimizer'),
              h('div', { className: 'grid grid-cols-2 md:grid-cols-4 gap-4 mt-3' },
                [
                  ['swing', 'Statewide swing (pts)', -8, 8, 0.5],
                  ['inc', 'Anti-incumbency (pts)', -3, 5, 0.5],
                  ['blr', 'Bengaluru Δ (pts)', -5, 5, 0.5],
                  ['rho', 'Regional corr (ρ)', 0, 0.9, 0.05],
                  ['bjp_pen', 'BJP→JD(S) drag', 0, 4, 0.25],
                  ['jds_pen', 'JD(S)→BJP drag', 0, 4, 0.25],
                  ['budget', 'Budget (₹ Cr)', 50, 800, 25],
                ].map(([k, lbl, mn, mx, st]) =>
                  h('div', { key: k },
                    h('div', { className: 'flex justify-between text-[11px] mb-1.5' }, h('span', { style: { color: 'var(--muted)' } }, lbl), h('span', { className: 'font-mono font-bold tabular', style: { color: 'var(--accent)' } }, quantParams[k])),
                    h('input', { type: 'range', className: 'desk-range', min: mn, max: mx, step: st, value: quantParams[k], onChange: (e) => setQuantParams((p) => Object.assign({}, p, { [k]: parseFloat(e.target.value) })) })
                  )
                ),
                h('label', { className: 'flex items-center gap-2 text-xs self-end pb-1 cursor-pointer' },
                  h('input', { type: 'checkbox', checked: quantParams.adjust_by, onChange: (e) => setQuantParams((p) => Object.assign({}, p, { adjust_by: e.target.checked })), className: 'accent-orange-500 w-3.5 h-3.5' }),
                  'Apply 2024 by-polls'
                )
              )
            ),
            !quantData
              ? h('div', { className: 'panel p-10 text-center text-xs font-mono', style: { color: 'var(--muted)' } }, 'Running 3,000 Cholesky simulations & water-filling optimizer...')
              : h(React.Fragment, null,
                h('div', { className: 'kpi-strip' },
                  h(KpiCell, { label: 'P(Majority 113+)', value: `${quantData.p_maj}%`, sub: `P(120+): ${quantData.p_120}%`, tone: quantData.p_maj >= 50 ? 'good' : 'warn' }),
                  h(KpiCell, { label: 'Median Seats', value: `${quantData.quantiles.p50}`, sub: `90% CI: ${quantData.quantiles.p5}–${quantData.quantiles.p95}`, tone: 'info' }),
                  h(KpiCell, { label: 'Optimal E[Seats]', value: `${quantData.opt.exp_optimal}`, sub: `+${(quantData.opt.exp_optimal - quantData.opt.exp_equal).toFixed(1)} vs equal split`, tone: 'good' }),
                  h(KpiCell, { label: 'Seats Funded', value: `${quantData.opt.seats_funded}/224`, sub: `Tier rule: ${quantData.opt.exp_tier}` })
                ),
                h('div', { className: 'grid grid-cols-1 lg:grid-cols-2 gap-4' },
                  h('div', { className: 'panel p-5' },
                    h('div', { className: 'eyebrow' }, 'Posterior Predictive'),
                    h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Seat Distribution (3,000 Runs)'),
                    h(EChart, { height: 260, theme, option: { tooltip: { trigger: 'axis' }, grid: { left: 10, right: 14, top: 18, bottom: 24, containLabel: true }, xAxis: { type: 'category', data: quantData.hist.x.map(String) }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: quantData.hist.y.map((v, i) => ({ value: v, itemStyle: { color: quantData.hist.x[i] >= 113 ? '#10b981' : '#f97316' } })) }] } })
                  ),
                  h('div', { className: 'panel p-5' },
                    h('div', { className: 'eyebrow' }, 'Parameter Attribution'),
                    h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Sensitivity Tornado (Δ P(113+) pts)'),
                    h(EChart, { height: 260, theme, option: { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, legend: { top: 0 }, grid: { left: 8, right: 18, top: 32, bottom: 18, containLabel: true }, xAxis: { type: 'value' }, yAxis: { type: 'category', data: quantData.tornado.map((t) => t.lever) }, series: [{ name: 'Downside', type: 'bar', color: '#f43f5e', data: quantData.tornado.map((t) => t.low_delta) }, { name: 'Upside', type: 'bar', color: '#10b981', data: quantData.tornado.map((t) => t.high_delta) }] } })
                  ),
                  h('div', { className: 'panel p-5' },
                    h('div', { className: 'eyebrow' }, 'Resource Curve'),
                    h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Budget Frontier (₹ Cr → E[Seats])'),
                    h(EChart, { height: 245, theme, option: { tooltip: { trigger: 'axis' }, grid: { left: 8, right: 14, top: 18, bottom: 24, containLabel: true }, xAxis: { type: 'category', data: quantData.opt.frontier.map((f) => `₹${f.budget_cr}`) }, yAxis: { type: 'value', scale: true }, series: [{ type: 'line', smooth: true, color: '#10b981', areaStyle: { opacity: 0.1 }, data: quantData.opt.frontier.map((f) => f.expected_seats) }] } })
                  ),
                  h('div', { className: 'panel p-5' },
                    h('div', { className: 'eyebrow' }, 'Coalition Tradeoff'),
                    h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Pareto Seat-Sharing Frontier'),
                    h(EChart, { height: 245, theme, option: { tooltip: { trigger: 'axis' }, legend: { top: 0 }, grid: { left: 8, right: 18, top: 32, bottom: 24, containLabel: true }, xAxis: { type: 'category', data: quantData.pareto.map((p) => String(p.jds_seats)) }, yAxis: [{ type: 'value', scale: true }, { type: 'value', min: 0, max: 100 }], series: [{ name: 'E[Wins]', type: 'line', smooth: true, yAxisIndex: 0, color: '#3b82f6', data: quantData.pareto.map((p) => p.expected_wins) }, { name: 'P(113+)%', type: 'line', smooth: true, yAxisIndex: 1, color: '#10b981', data: quantData.pareto.map((p) => p.p_majority) }] } })
                  )
                ),
                h('div', { className: 'grid grid-cols-1 lg:grid-cols-2 gap-4' },
                  h('div', { className: 'panel p-5 overflow-x-auto' },
                    h('h3', { className: 'font-display text-base font-bold mb-3' }, 'Top 15 Kingmaker Leverage Seats'),
                    h('table', { className: 'data-table' },
                      h('thead', null, h('tr', null, h('th', null, 'Seat'), h('th', null, 'Region'), h('th', null, 'Win %'), h('th', null, 'Leverage'))),
                      h('tbody', null, quantData.kingmakers.map((k) => h('tr', { key: k.ac_no, className: 'cursor-pointer', onClick: () => { const f = wrData.seats.find((x) => x.ac_no === k.ac_no); if (f) setSelectedSeat(f); } }, h('td', null, h('strong', null, `#${k.ac_no} ${k.constituency}`)), h('td', { style: { color: 'var(--muted)' } }, k.region), h('td', { className: 'font-mono' }, `${k.win_prob}%`), h('td', { className: 'font-mono text-blue-400 font-semibold' }, `+${k.leverage} pts`))))
                    )
                  ),
                  h('div', { className: 'panel p-5 overflow-x-auto' },
                    h('h3', { className: 'font-display text-base font-bold mb-3' }, 'Top 15 Optimal Spend Allocations'),
                    h('table', { className: 'data-table' },
                      h('thead', null, h('tr', null, h('th', null, 'Seat'), h('th', null, 'Partner'), h('th', null, '₹ Cr'), h('th', null, 'Lift'))),
                      h('tbody', null, quantData.opt.top_roi.map((r) => h('tr', { key: r.ac_no, className: 'cursor-pointer', onClick: () => { const f = wrData.seats.find((x) => x.ac_no === r.ac_no); if (f) setSelectedSeat(f); } }, h('td', null, h('strong', null, `#${r.ac_no} ${r.constituency}`)), h('td', null, r.partner), h('td', { className: 'font-mono text-orange-400 font-semibold' }, `₹${r.alloc_cr}`), h('td', { className: 'font-mono text-emerald-400' }, `+${r.lift_pts}%`))))
                    )
                  )
                )
              )
          ),

          // ==================== SEAT SHARING ====================
          tab === 'sharing' && h(React.Fragment, null,
            h('div', { className: 'panel p-5 fade-in flex flex-wrap items-center justify-between gap-4' },
              h('div', null,
                h('div', { className: 'eyebrow', style: { color: '#10b981' } }, 'Coalition Negotiation Desk'),
                h('h2', { className: 'font-display text-xl font-bold mt-0.5' }, 'BJP–JD(S) Seat-Sharing Simulator')
              ),
              h('div', { className: 'flex flex-wrap items-center gap-3' },
                h('div', { className: 'w-44' },
                  h('div', { className: 'flex justify-between text-[11px] mb-1' }, h('span', { style: { color: 'var(--muted)' } }, 'JD(S) target'), h('span', { className: 'font-mono font-bold text-emerald-400' }, `${ssParams.target}`)),
                  h('input', { type: 'range', className: 'desk-range', min: 46, max: 90, step: 1, value: ssParams.target, onChange: (e) => setSsParams((p) => Object.assign({}, p, { target: parseInt(e.target.value, 10) })) })
                ),
                h('select', { value: ssParams.strategy, onChange: (e) => setSsParams((p) => Object.assign({}, p, { strategy: e.target.value })), className: 'ctrl-select' },
                  h('option', { value: 'old_mysuru' }, 'Old Mysuru first'),
                  h('option', { value: 'weak_bjp' }, 'Weakest BJP losses'),
                  h('option', { value: 'open_first' }, 'Open seats first')
                ),
                ssData && h('button', { onClick: () => downloadCsv(ssData.swaps, `swaps_jds_${ssData.target}.csv`), className: 'btn-primary' }, h(Icon, { name: 'download', className: 'w-3.5 h-3.5' }), 'Export CSV')
              )
            ),
            ssData && h(React.Fragment, null,
              h('div', { className: 'kpi-strip' },
                h(KpiCell, { label: 'BJP Contested', value: `${ssData.bjp}`, sub: `${ssData.bjp - 170} vs base`, tone: 'accent' }),
                h(KpiCell, { label: 'JD(S) Contested', value: `${ssData.jds}`, sub: `+${ssData.jds - 46} vs base`, tone: 'good' }),
                h(KpiCell, { label: 'Open / Undecided', value: `${ssData.open}`, tone: 'info' }),
                h(KpiCell, { label: 'Reassigned Swaps', value: `${ssData.swaps_count}`, sub: ssParams.strategy })
              ),
              h('div', { className: 'panel p-5' },
                h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Regional Allocation Matrix'),
                h(EChart, { height: 270, theme, option: { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, legend: { top: 0 }, grid: { left: 10, right: 16, top: 32, bottom: 16, containLabel: true }, xAxis: { type: 'value' }, yAxis: { type: 'category', data: ssData.regional.map((r) => r.region) }, series: [{ name: 'BJP', type: 'bar', stack: 's', color: '#f97316', data: ssData.regional.map((r) => r.BJP) }, { name: 'JD(S)', type: 'bar', stack: 's', color: '#10b981', data: ssData.regional.map((r) => r['JD(S)']) }, { name: 'Open', type: 'bar', stack: 's', color: '#64748b', data: ssData.regional.map((r) => r['To be decided']) }] } })
              ),
              h('div', { className: 'panel p-5 overflow-x-auto' },
                h('h3', { className: 'font-display text-base font-bold mb-3' }, `Candidate Swap Constituencies (${ssData.swaps.length})`),
                h('table', { className: 'data-table' },
                  h('thead', null, h('tr', null, h('th', null, 'Seat'), h('th', null, 'District'), h('th', null, 'Region'), h('th', null, 'Holder'), h('th', null, 'Margin'), h('th', null, 'Transition'))),
                  h('tbody', null, ssData.swaps.map((s) => h('tr', { key: s.ac_no }, h('td', null, h('strong', null, `#${s.ac_no} ${s.constituency}`)), h('td', null, s.district), h('td', { style: { color: 'var(--muted)' } }, s.region), h('td', null, s.effective_winner), h('td', { className: 'font-mono' }, `${s.top2_margin_pct.toFixed(1)}%`), h('td', { className: 'font-mono text-emerald-400 text-xs font-semibold' }, `${s.partner} → ${s.sim_partner}`))))
                )
              )
            )
          ),

          // ==================== NEWS & NLP ====================
          tab === 'news' && h(React.Fragment, null,
            h('div', { className: 'panel p-5 fade-in flex flex-wrap items-center justify-between gap-4' },
              h('div', null,
                h('div', { className: 'eyebrow', style: { color: '#3b82f6' } }, '14 Regional & Kannada RSS Feeds · TF-IDF & Lexicon'),
                h('h2', { className: 'font-display text-xl font-bold mt-0.5' }, 'Real-Time Media Intelligence')
              ),
              h('div', { className: 'flex flex-wrap items-center gap-3' },
                h('div', { className: 'w-44' },
                  h('div', { className: 'flex justify-between text-[11px] mb-1' }, h('span', { style: { color: 'var(--muted)' } }, 'Similarity cutoff'), h('span', { className: 'font-mono font-bold text-orange-400' }, newsSim.toFixed(2))),
                  h('input', { type: 'range', className: 'desk-range', min: 0.15, max: 0.80, step: 0.05, value: newsSim, onChange: (e) => setNewsSim(parseFloat(e.target.value)) })
                ),
                h('button', { onClick: syncLiveNews, disabled: syncing, className: 'btn-primary' }, syncing ? 'Syncing...' : 'Sync 14 Feeds')
              )
            ),
            newsData && h(React.Fragment, null,
              h('div', { className: 'kpi-strip' },
                h(KpiCell, { label: 'Media Heat', value: `${newsData.heat_index}/100`, sub: `${newsData.n24 || 0} in 24h`, tone: newsData.heat_index >= 60 ? 'bad' : 'warn' }),
                h(KpiCell, { label: 'Articles', value: `${newsData.total}`, sub: `${newsData.news_count || 0} news · ${newsData.yt_count || 0} YT`, tone: 'info' }),
                h(KpiCell, { label: 'Clusters', value: `${newsData.clusters.length}`, sub: `Cosine ≥ ${newsSim.toFixed(2)}`, tone: 'good' }),
                h(KpiCell, { label: 'Publishers', value: `${newsData.publisher_count || 0}`, sub: 'Distinct outlets' }),
                h(KpiCell, { label: 'Z-Score Surges', value: `${newsData.anomalies.filter((a) => (a.status || '').startsWith('Surge')).length}`, sub: 'Topic spikes', tone: 'bad' })
              ),
              newsData.briefing_bullets && newsData.briefing_bullets.length > 0 && h('div', { className: 'panel p-4 border-l-2', style: { borderLeftColor: '#10b981' } },
                h('div', { className: 'eyebrow mb-2', style: { color: '#10b981' } }, 'Automated Situation Brief'),
                h('ul', { className: 'grid grid-cols-1 md:grid-cols-2 gap-1.5 text-xs list-disc pl-4 leading-relaxed', style: { color: 'var(--text-2)' } }, newsData.briefing_bullets.map((b, i) => h('li', { key: i }, b)))
              ),
              h('div', { className: 'grid grid-cols-1 lg:grid-cols-12 gap-4' },
                h('div', { className: 'lg:col-span-7 panel p-5' },
                  h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Issue × Party Co-Occurrence Network'),
                  h(EChart, { height: 340, theme, option: { tooltip: { trigger: 'item' }, legend: { top: 0, data: ['Party', 'Issue'] }, series: [{ type: 'graph', layout: 'force', roam: true, draggable: true, categories: [{ name: 'Party', itemStyle: { color: '#f97316' } }, { name: 'Issue', itemStyle: { color: '#3b82f6' } }], label: { show: true, position: 'right', color: theme === 'light' ? '#11161d' : '#f3f6fb', fontSize: 11 }, force: { repulsion: 260, edgeLength: [70, 140] }, data: newsData.nodes, links: newsData.links, emphasis: { focus: 'adjacency' } }] } })
                ),
                h('div', { className: 'lg:col-span-5 panel p-5' },
                  h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Per-Party Aspect Sentiment'),
                  h(EChart, { height: 210, theme, option: { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, legend: { top: 0 }, grid: { left: 8, right: 14, top: 30, bottom: 18, containLabel: true }, xAxis: { type: 'category', data: newsData.aspect.map((a) => a.party) }, yAxis: { type: 'value', max: 100 }, series: [{ name: 'Positive', type: 'bar', stack: 's', color: '#10b981', data: newsData.aspect.map((a) => a.positive_pct) }, { name: 'Neutral', type: 'bar', stack: 's', color: '#64748b', data: newsData.aspect.map((a) => a.neutral_pct) }, { name: 'Critical', type: 'bar', stack: 's', color: '#f43f5e', data: newsData.aspect.map((a) => a.critical_pct) }] } }),
                  h('table', { className: 'data-table mt-3' },
                    h('thead', null, h('tr', null, h('th', null, 'Party'), h('th', null, 'Mentions'), h('th', null, 'Mean (-1..1)'))),
                    h('tbody', null, newsData.aspect.map((a) => h('tr', { key: a.party }, h('td', null, h('strong', null, a.party)), h('td', { className: 'font-mono' }, a.mentions), h('td', { className: `font-mono font-semibold ${a.mean_sentiment >= 0 ? 'text-emerald-400' : 'text-rose-400'}` }, `${a.mean_sentiment > 0 ? '+' : ''}${a.mean_sentiment}`))))
                  )
                )
              ),
              h('div', { className: 'grid grid-cols-1 lg:grid-cols-3 gap-4' },
                h('div', { className: 'panel p-5' },
                  h('h3', { className: 'font-display text-sm font-bold mb-2' }, 'Regional News Heat'),
                  h(EChart, { height: 225, theme, option: { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, grid: { left: 8, right: 24, top: 8, bottom: 16, containLabel: true }, xAxis: { type: 'value' }, yAxis: { type: 'category', data: (newsData.regional_heat || []).map((r) => r.region) }, series: [{ type: 'bar', label: { show: true, position: 'right' }, data: (newsData.regional_heat || []).map((r) => ({ value: r.mentions, itemStyle: { color: r.color } })) }] } })
                ),
                h('div', { className: 'panel p-5' },
                  h('h3', { className: 'font-display text-sm font-bold mb-2' }, 'Top Leaders Mentioned'),
                  h(EChart, { height: 225, theme, option: { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, grid: { left: 8, right: 24, top: 8, bottom: 16, containLabel: true }, xAxis: { type: 'value' }, yAxis: { type: 'category', data: (newsData.leaders || []).map((l) => l.name).reverse() }, series: [{ type: 'bar', color: '#f97316', label: { show: true, position: 'right' }, data: (newsData.leaders || []).map((l) => l.mentions).reverse() }] } })
                ),
                h('div', { className: 'panel p-5' },
                  h('h3', { className: 'font-display text-sm font-bold mb-2' }, 'Publisher Spread'),
                  h(EChart, { height: 225, theme, option: { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, grid: { left: 8, right: 24, top: 8, bottom: 16, containLabel: true }, xAxis: { type: 'value' }, yAxis: { type: 'category', data: (newsData.publishers || []).map((p) => p.name).reverse(), axisLabel: { fontSize: 10 } }, series: [{ type: 'bar', color: '#3b82f6', label: { show: true, position: 'right' }, data: (newsData.publishers || []).map((p) => p.articles).reverse() }] } })
                )
              ),
              h('div', { className: 'panel p-5 overflow-x-auto' },
                h('h3', { className: 'font-display text-base font-bold mb-3' }, 'Deduplicated Story Clusters'),
                h('table', { className: 'data-table' },
                  h('thead', null, h('tr', null, h('th', null, 'Lead Headline'), h('th', null, 'Articles'), h('th', null, 'Issues'), h('th', null, 'Link'))),
                  h('tbody', null, newsData.clusters.slice(0, 16).map((c) => h('tr', { key: c.cluster_id }, h('td', null, c.lead_headline), h('td', { className: 'font-mono text-orange-400 font-semibold' }, c.articles), h('td', { className: 'text-xs', style: { color: 'var(--muted)' } }, c.issues), h('td', null, h('a', { href: c.sample_url, target: '_blank', rel: 'noreferrer', className: 'text-blue-400 hover:underline text-xs font-mono' }, 'Open ↗')))))
                )
              )
            )
          ),

          // ==================== ROADMAP ====================
          tab === 'roadmap' && h(React.Fragment, null,
            h('div', { className: 'panel p-5' },
              h('div', { className: 'eyebrow', style: { color: '#10b981' } }, '2027–2028 Execution'),
              h('h2', { className: 'font-display text-lg font-bold mb-2' }, 'Calendar to May 2028'),
              h(EChart, { height: 255, theme, option: { tooltip: { trigger: 'item', formatter: '{b}' }, grid: { left: 10, right: 20, top: 12, bottom: 24, containLabel: true }, xAxis: { type: 'time', min: '2026-12-20', max: '2028-06-10' }, yAxis: { type: 'category', data: wrData.calendar.map((c) => c.phase).reverse() }, series: [{ type: 'lines', coordinateSystem: 'cartesian2d', lineStyle: { width: 16, opacity: 0.95, cap: 'butt' }, data: wrData.calendar.map((c) => ({ name: `${c.phase} (${c.window}): ${c.goal}`, coords: [[c.start, c.phase], [c.end, c.phase]], lineStyle: { color: c.color } })) }] } })
            ),
            h('div', { className: 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3' },
              wrData.regions.map((rg) => h('div', { key: rg.name, className: 'panel p-4 border-l-2', style: { borderLeftColor: rg.color } },
                h('div', { className: 'flex justify-between font-mono text-[10px] mb-1' }, h('span', { style: { color: rg.color } }, `${rg.held}/${rg.total} HELD`), h('span', { style: { color: 'var(--muted)' } }, `${rg.win_first} CLOSE`)),
                h('div', { className: 'font-display text-sm font-bold' }, rg.name),
                h('p', { className: 'text-xs mt-1 leading-relaxed', style: { color: 'var(--text-2)' } }, rg.message),
                h('p', { className: 'text-[11px] mt-2 pt-2 border-t', style: { borderColor: 'var(--border)', color: 'var(--muted)' } }, `Proof: ${rg.proof}`)
              ))
            ),
            h('div', { className: 'grid grid-cols-1 md:grid-cols-2 gap-3' },
              wrData.counter_moves.map((cm) => h('div', { key: cm.topic, className: 'panel p-4 border-l-2', style: { borderLeftColor: cm.color === 'red' ? '#f43f5e' : cm.color === 'green' ? '#10b981' : cm.color === 'violet' ? '#8b5cf6' : cm.color === 'blue' ? '#3b82f6' : '#f97316' } },
                h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, cm.topic),
                h('div', { className: 'font-display text-sm font-bold mt-1' }, cm.move),
                h('div', { className: 'text-xs mt-1', style: { color: 'var(--text-2)' } }, h('strong', null, 'Response: '), cm.answer),
                h('div', { className: 'text-[11px] mt-1.5', style: { color: 'var(--muted)' } }, `Prepare: ${cm.prepare}`)
              ))
            ),
            spendData.length > 0 && h('div', { className: 'panel p-5' },
              h('h3', { className: 'font-display text-base font-bold mb-2' }, 'State Budget Planned vs Revised / Spent (₹ Cr)'),
              h(EChart, { height: 270, theme, option: { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, legend: { top: 0 }, grid: { left: 10, right: 16, top: 32, bottom: 26, containLabel: true }, xAxis: { type: 'category', data: spendData.map((r) => r.topic), axisLabel: { interval: 0, rotate: 12 } }, yAxis: { type: 'value' }, series: [{ name: 'Planned', type: 'bar', color: '#3b82f6', data: spendData.map((r) => r.planned_cr) }, { name: 'Revised / Spent', type: 'bar', color: '#f97316', data: spendData.map((r) => r.later_cr) }] } })
            )
          ),

          // ==================== EMPIRICAL 2018 -> 2023 CALIBRATION ====================
          tab === 'calibration' && h(EmpiricalLabView, {
            calData,
            theme,
            onSelectAc: (ac) => { const found = wrData.seats.find((x) => x.ac_no === ac); if (found) setSelectedSeat(found); },
            onApplyToBayes: (rho) => { setBayesParams((p) => Object.assign({}, p, { rho })); setTab('bayes'); },
          }),

          // ==================== 2018 -> 2023 REAL HISTORY ====================
          tab === 'history' && h(History2018View, { histData, theme, onSelectAc: (ac) => { const found = wrData.seats.find((x) => x.ac_no === ac); if (found) setSelectedSeat(found); } }),

          // ==================== FIELD OPS & CSV UPLOAD HUB ====================
          tab === 'field_ops' && h(FieldOpsHubView, { seats: wrData.seats, fieldData, reloadFieldNotes, onRefreshWarRoom: () => fetch(`/api/war-room?swing=${swing}&adjust_by=${adjustBy}`).then((r) => r.json()).then(setWrData) }),

          // ==================== EXECUTIVE BRIEFING DECK (PRINT / PDF) ====================
          tab === 'briefing' && h(BriefingDeckView, { briefData, swing, adjustBy }),

          // ==================== SYSTEM & OPS ====================
          tab === 'ops' && h(React.Fragment, null,
            h('div', { className: 'panel p-5 fade-in flex flex-wrap items-center justify-between gap-4' },
              h('div', null,
                h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Telemetry · Prometheus · GZip · Rate Limit · Data Audit'),
                h('h2', { className: 'font-display text-xl font-bold mt-0.5' }, 'System Health & Validation Ledger'),
                opsNote && h('div', { className: 'font-mono text-[11px] text-emerald-400 mt-1' }, opsNote)
              ),
              h('div', { className: 'flex flex-wrap items-center gap-2.5' },
                h('div', { className: 'w-40' },
                  h('div', { className: 'flex justify-between text-[11px] mb-1' }, h('span', { style: { color: 'var(--muted)' } }, 'ρ matrix'), h('span', { className: 'font-mono font-bold text-orange-400' }, diagRho.toFixed(2))),
                  h('input', { type: 'range', className: 'desk-range', min: 0, max: 0.9, step: 0.05, value: diagRho, onChange: (e) => setDiagRho(parseFloat(e.target.value)) })
                ),
                h('button', { onClick: runAudit, className: 'btn-primary' }, 'Run Live Audit'),
                h('button', { onClick: clearCache, className: 'btn-ghost' }, 'Flush Cache'),
                h('a', { href: '/api/metrics', target: '_blank', rel: 'noreferrer', className: 'btn-ghost' }, '/api/metrics ↗'),
                h('a', { href: '/api/openapi.json', target: '_blank', rel: 'noreferrer', className: 'btn-ghost' }, 'OpenAPI 3.1 ↗')
              )
            ),
            diagData && h(React.Fragment, null,
              h('div', { className: 'kpi-strip' },
                h(KpiCell, { label: 'API p50 Latency', value: `${diagData.latency_p50_ms} ms`, sub: `${diagData.samples} requests`, tone: 'good' }),
                h(KpiCell, { label: 'API p95 Latency', value: `${diagData.latency_p95_ms} ms`, sub: `5xx errors: ${diagData.errors_5xx || 0}`, tone: 'info' }),
                h(KpiCell, { label: 'TTL Cache Hit', value: `${diagData.cache_hit_rate}%`, sub: `${diagData.cache_entries || 0} keys live`, tone: 'accent' }),
                h(KpiCell, { label: 'SQLite Store', value: `${diagData.db_size_kb} KB`, sub: `mode=${diagData.wal_mode || 'wal'} · ${diagData.news_rows} rows` }),
                h(KpiCell, { label: 'Uptime / λmin', value: `${Math.round(diagData.uptime_s || 0)}s`, sub: `PD λ=${diagData.min_eigenvalue}`, tone: 'good' })
              ),
              auditData && h('div', { className: 'panel p-5 overflow-x-auto' },
                h('div', { className: 'flex items-center justify-between mb-3' },
                  h('h3', { className: 'font-display text-base font-bold' }, `Automated Data-Integrity Audit (${auditData.passed}/${auditData.total} PASS)`),
                  h('span', { className: 'badge text-white', style: { background: auditData.all_ok ? '#10b981' : '#f43f5e' } }, `${auditData.duration_ms} ms`)
                ),
                h('table', { className: 'data-table' },
                  h('thead', null, h('tr', null, h('th', null, 'Invariant'), h('th', null, 'Status'), h('th', null, 'Detail'))),
                  h('tbody', null, auditData.checks.map((c) => h('tr', { key: c.check },
                    h('td', { className: 'font-medium' }, c.check),
                    h('td', null, h('span', { className: 'badge text-white', style: { background: c.status === 'PASS' ? '#10b981' : '#f43f5e' } }, c.status)),
                    h('td', { className: 'font-mono text-xs', style: { color: 'var(--muted)' } }, c.detail)
                  )))
                )
              ),
              h('div', { className: 'grid grid-cols-1 lg:grid-cols-12 gap-4' },
                h('div', { className: 'lg:col-span-6 panel p-5' },
                  h('h3', { className: 'font-display text-base font-bold mb-2' }, `6×6 Cholesky Regional Correlation (ρ = ${diagData.corr_rho.toFixed(2)})`),
                  h(EChart, { height: 320, theme, option: {
                    tooltip: { position: 'top' },
                    grid: { left: 10, right: 20, top: 14, bottom: 72, containLabel: true },
                    xAxis: { type: 'category', data: diagData.regions, axisLabel: { rotate: 20, fontSize: 10 } },
                    yAxis: { type: 'category', data: diagData.regions, axisLabel: { fontSize: 10 } },
                    visualMap: { min: 0, max: 1, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#151c28', '#2563eb', '#10b981', '#f97316'] } },
                    series: [{ type: 'heatmap', label: { show: true, color: '#fff', fontSize: 11 }, data: diagData.corr_matrix.flatMap((row, y) => row.map((v, x) => [x, y, v])) }],
                  } })
                ),
                h('div', { className: 'lg:col-span-6 panel p-5' },
                  h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Per-Endpoint Latency Telemetry (p50 vs p95 ms)'),
                  diagData.endpoints && diagData.endpoints.length > 0
                    ? h(EChart, { height: 320, theme, option: {
                        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                        legend: { top: 0 },
                        grid: { left: 10, right: 16, top: 32, bottom: 18, containLabel: true },
                        xAxis: { type: 'value', name: 'ms' },
                        yAxis: { type: 'category', data: diagData.endpoints.slice(0, 10).map((e) => e.path).reverse(), axisLabel: { fontSize: 10 } },
                        series: [
                          { name: 'p50 ms', type: 'bar', color: '#10b981', data: diagData.endpoints.slice(0, 10).map((e) => e.p50_ms).reverse() },
                          { name: 'p95 ms', type: 'bar', color: '#f97316', data: diagData.endpoints.slice(0, 10).map((e) => e.p95_ms).reverse() },
                        ],
                      } })
                    : h('div', { className: 'text-xs font-mono pt-8 text-center', style: { color: 'var(--muted)' } }, 'No API route samples yet.')
                )
              ),
              h('div', { className: 'grid grid-cols-1 md:grid-cols-3 gap-3 text-xs' },
                [
                  ['Hardening', 'GZip ≥500 B · X-Request-ID · nosniff · DENY · 10s RSS Rate Limit'],
                  ['Spatial Layers', '224 ECI AC Polygons · 28 LS PCs · 30 District Overlay'],
                  ['Architecture Note', 'Single-node Starlette/Uvicorn ASGI + SQLite WAL (Docker ready)'],
                ].map(([k, v]) => h('div', { key: k, className: 'panel-inset p-3' },
                  h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, k),
                  h('div', { className: 'mt-0.5', style: { color: 'var(--text-2)' } }, v)
                ))
              )
            )
          )
        )
      ),

      h(SeatDrawer, { seat: selectedSeat, onClose: () => setSelectedSeat(null), partyColors: wrData.party_colors, theme, onCompare: openDuel }),
      h(CommandPalette, { open: cmdOpen, onClose: () => setCmdOpen(false), seats: wrData.seats, onPickSeat: setSelectedSeat })
    );
  }

  // ==================== REAL 224-AC GEOJSON CHOROPLETH MAP ====================
  function ChoroplethMapView({ mapData, geoAc, geoDist, mapMode, setMapMode, mapPcFilter, setMapPcFilter, showDistricts, setShowDistricts, swing, setSwing, adjustBy, setAdjustBy, theme, onSelectAc }) {
    const mapDivRef = useRef(null);
    const mapInstRef = useRef(null);
    const acLayerRef = useRef(null);
    const distLayerRef = useRef(null);
    const tileRef = useRef(null);
    const fittedPcRef = useRef('__init__');

    const pcNames = useMemo(() => {
      if (!mapData) return [];
      return Array.from(new Set(mapData.seats.map((s) => s.pc_name).filter(Boolean))).sort();
    }, [mapData]);

    useEffect(() => {
      if (!mapDivRef.current || !window.L) return;
      const map = L.map(mapDivRef.current, { zoomControl: true, preferCanvas: true }).setView([15.0, 76.2], 7);
      mapInstRef.current = map;
      return () => { map.remove(); mapInstRef.current = null; };
    }, []);

    useEffect(() => {
      const map = mapInstRef.current;
      if (!map || !window.L) return;
      if (tileRef.current) map.removeLayer(tileRef.current);
      const url = theme === 'light'
        ? 'https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png';
      tileRef.current = L.tileLayer(url, { attribution: '© OpenStreetMap © CARTO · AC Boundaries: HindustanTimesLabs/ECI', maxZoom: 14, opacity: 0.7 }).addTo(map);
    }, [theme]);

    const colorFor = useCallback((s) => {
      if (!s) return '#334155';
      if (mapMode === 'winner') return s.party_color;
      if (mapMode === 'swing') return s.flip_gain ? '#facc15' : s.flip_loss ? '#f43f5e' : s.ours_base ? '#f97316' : '#334155';
      if (mapMode === 'margin') {
        const m = s.true_margin_pct != null ? s.true_margin_pct : s.margin_pct;
        if (s.ours_base) return m >= 20 ? '#c2410c' : m >= 10 ? '#ea580c' : m >= 5 ? '#f97316' : '#fdba74';
        if (s.winner === 'Congress') return m >= 20 ? '#1d4ed8' : m >= 10 ? '#2563eb' : m >= 5 ? '#3b82f6' : '#93c5fd';
        return '#64748b';
      }
      if (mapMode === 'turnout') {
        const t = s.turnout_pct || 70;
        return t >= 82 ? '#059669' : t >= 75 ? '#10b981' : t >= 68 ? '#34d399' : t >= 60 ? '#f59e0b' : '#f43f5e';
      }
      if (mapMode === 'hist') {
        if (!s.flipped_18_23) return '#334155';
        if (s.winner === 'Congress') return '#3b82f6';
        if (s.winner === 'BJP') return '#f97316';
        if (s.winner === 'JD(S)') return '#10b981';
        return '#a855f7';
      }
      // others fragmentation
      const o = s.others_pct || 0;
      return o >= 25 ? '#7c3aed' : o >= 15 ? '#a855f7' : o >= 8 ? '#6366f1' : '#334155';
    }, [mapMode]);

    useEffect(() => {
      const map = mapInstRef.current;
      if (!map || !geoAc || !mapData || !window.L) return;
      if (acLayerRef.current) map.removeLayer(acLayerRef.current);
      const seatByAc = new Map(mapData.seats.map((s) => [s.ac_no, s]));
      const layer = L.geoJSON(geoAc, {
        style: (feat) => {
          const ac = feat.properties && feat.properties.ac_no;
          const s = seatByAc.get(ac);
          const inPc = !mapPcFilter || (s && s.pc_name === mapPcFilter);
          const isFlip = s && (s.flip_gain || s.flip_loss) && mapMode === 'swing';
          return {
            fillColor: colorFor(s),
            fillOpacity: inPc ? (isFlip ? 0.92 : 0.78) : 0.12,
            color: isFlip ? '#ffffff' : (theme === 'light' ? '#ffffff' : '#0b0f16'),
            weight: isFlip ? 2.2 : 0.7,
            opacity: inPc ? 0.9 : 0.25,
          };
        },
        onEachFeature: (feat, lyr) => {
          const ac = feat.properties && feat.properties.ac_no;
          const s = seatByAc.get(ac);
          if (!s) return;
          lyr.bindTooltip(
            `<b>#${s.ac_no} ${s.name}</b> <span style="opacity:.7">(${s.pc_name || s.district})</span><br/>` +
            `${s.winner_name ? `${s.winner_name} (${s.winner})` : s.winner}${s.runner_up_name ? ` vs ${s.runner_up_name}` : ''}<br/>` +
            `True gap: <b>${s.true_margin_pct != null ? s.true_margin_pct.toFixed(1) : s.margin_pct.toFixed(1)} pts</b> · Turnout: <b>${s.turnout_pct != null ? s.turnout_pct.toFixed(1) : '—'}%</b><br/>` +
            `Others: ${s.others_pct != null ? s.others_pct.toFixed(1) : '—'}% · ${s.area_sqkm || '—'} km²`,
            { sticky: true }
          );
          lyr.on('mouseover', function () { this.setStyle({ weight: 2, color: '#facc15' }); this.bringToFront(); });
          lyr.on('mouseout', function () { layer.resetStyle(this); });
          lyr.on('click', () => onSelectAc(s.ac_no));
        },
      }).addTo(map);
      acLayerRef.current = layer;

      if (fittedPcRef.current !== mapPcFilter) {
        fittedPcRef.current = mapPcFilter;
        if (mapPcFilter) {
          const pts = geoAc.features.filter((f) => {
            const s = seatByAc.get(f.properties.ac_no);
            return s && s.pc_name === mapPcFilter;
          });
          if (pts.length) map.fitBounds(L.geoJSON({ type: 'FeatureCollection', features: pts }).getBounds(), { padding: [30, 30] });
        } else {
          map.fitBounds(layer.getBounds(), { padding: [12, 12] });
        }
      }
    }, [geoAc, mapData, mapMode, mapPcFilter, theme, colorFor, onSelectAc]);

    useEffect(() => {
      const map = mapInstRef.current;
      if (!map || !window.L) return;
      if (distLayerRef.current) { map.removeLayer(distLayerRef.current); distLayerRef.current = null; }
      if (showDistricts && geoDist) {
        distLayerRef.current = L.geoJSON(geoDist, {
          interactive: false,
          style: { fill: false, color: theme === 'light' ? '#11161d' : '#e2e8f0', weight: 1.15, opacity: 0.45, dashArray: '3 3' },
        }).addTo(map);
      }
    }, [showDistricts, geoDist, theme]);

    const legendItems = mapMode === 'winner'
      ? [['Congress', '#3b82f6'], ['BJP', '#f97316'], ['JD(S)', '#10b981'], ['Ind / Oth', '#64748b']]
      : mapMode === 'margin'
        ? [['Alliance +20+', '#c2410c'], ['+10–20', '#ea580c'], ['<5', '#fdba74'], ['INC <5', '#93c5fd'], ['INC +10–20', '#2563eb'], ['INC +20+', '#1d4ed8']]
        : mapMode === 'turnout'
          ? [['≥82%', '#059669'], ['75–82%', '#10b981'], ['68–75%', '#34d399'], ['60–68%', '#f59e0b'], ['<60%', '#f43f5e']]
          : mapMode === 'others'
            ? [['≥25%', '#7c3aed'], ['15–25%', '#a855f7'], ['8–15%', '#6366f1'], ['<8%', '#334155']]
            : mapMode === 'hist'
              ? [['Flipped → INC', '#3b82f6'], ['Flipped → BJP', '#f97316'], ['Flipped → JD(S)', '#10b981'], ['Held Same Party', '#334155']]
              : [['Flip Gain', '#facc15'], ['At Risk', '#f43f5e'], ['Alliance Held', '#f97316'], ['Opposition', '#334155']];

    return h(React.Fragment, null,
      h('div', { className: 'panel p-4 fade-in flex flex-wrap items-center justify-between gap-3' },
        h('div', null,
          h('div', { className: 'eyebrow', style: { color: '#3b82f6' } }, 'Official Polygon Boundaries · 224 Assembly Constituencies'),
          h('h2', { className: 'font-display text-lg font-bold' }, 'Karnataka Choropleth Explorer')
        ),
        h('div', { className: 'flex flex-wrap items-center gap-2.5' },
          h('select', { value: mapPcFilter, onChange: (e) => setMapPcFilter(e.target.value), className: 'ctrl-select' },
            h('option', { value: '' }, 'All 28 Lok Sabha PCs'),
            pcNames.map((p) => h('option', { key: p, value: p }, `${p} LS`))
          ),
          h('label', { className: 'flex items-center gap-1.5 text-xs cursor-pointer', style: { color: 'var(--muted)' } },
            h('input', { type: 'checkbox', checked: showDistricts, onChange: (e) => setShowDistricts(e.target.checked), className: 'accent-orange-500 w-3.5 h-3.5' }),
            'District lines'
          ),
          h('div', { className: 'seg' },
            [['winner', 'Winner'], ['margin', 'Margin'], ['turnout', 'Turnout'], ['others', 'Frag'], ['hist', '18→23'], ['swing', 'Flips']].map(([k, lbl]) =>
              h('button', { key: k, onClick: () => setMapMode(k), className: `seg-btn ${mapMode === k ? 'active' : ''}` }, lbl)
            )
          )
        )
      ),
      h('div', { className: 'panel p-2.5 relative' },
        (!geoAc || !mapData) && h('div', { className: 'absolute inset-0 z-20 flex items-center justify-center font-mono text-xs', style: { color: 'var(--muted)', background: 'var(--surface)' } }, 'Loading 224 official constituency polygons...'),
        h('div', { ref: mapDivRef, style: { height: '610px', width: '100%' } }),
        h('div', { className: 'flex flex-wrap items-center justify-between gap-2 px-2 pt-2.5 text-[11px] font-mono', style: { color: 'var(--muted)' } },
          h('div', { className: 'flex flex-wrap items-center gap-3' },
            legendItems.map(([lbl, clr]) => h('span', { key: lbl, className: 'inline-flex items-center gap-1.5' }, h('span', { className: 'w-3 h-2.5 rounded-sm inline-block', style: { background: clr } }), lbl))
          ),
          h('span', null, 'District overlay: 30 pre-Vijayanagara districts · Click any polygon for MLA drawer')
        )
      )
    );
  }

  // ==================== BAYESIAN POLL UPDATER & BACKTEST LAB ====================
  function BayesianLabView({ bayesParams, setBayesParams, bayesData, theme }) {
    return h(React.Fragment, null,
      h('div', { className: 'panel p-5 fade-in' },
        h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Normal–Normal Conjugate Model · Posterior Predictive MC · Brier Calibration'),
        h('h2', { className: 'font-display text-xl font-bold mt-0.5' }, 'Hierarchical Bayesian Poll Updater'),
        h('div', { className: 'grid grid-cols-2 md:grid-cols-4 gap-4 mt-4' },
          [
            ['poll_swing', 'New poll swing (pts)', -8, 8, 0.5],
            ['n', 'Poll sample size (n)', 300, 5000, 100],
            ['bias', 'House bias adj (pts)', -3, 3, 0.25],
            ['deff', 'Design effect (DEFF)', 1.0, 2.5, 0.1],
            ['prior_mean', 'Prior mean (pts)', -4, 4, 0.5],
            ['prior_sd', 'Prior SD (pts)', 1.0, 6.0, 0.25],
            ['rho', 'Regional corr (ρ)', 0.0, 0.9, 0.05],
          ].map(([k, lbl, mn, mx, st]) =>
            h('div', { key: k },
              h('div', { className: 'flex justify-between text-[11px] mb-1.5' }, h('span', { style: { color: 'var(--muted)' } }, lbl), h('span', { className: 'font-mono font-bold tabular', style: { color: 'var(--accent)' } }, bayesParams[k])),
              h('input', { type: 'range', className: 'desk-range', min: mn, max: mx, step: st, value: bayesParams[k], onChange: (e) => setBayesParams((p) => Object.assign({}, p, { [k]: parseFloat(e.target.value) })) })
            )
          ),
          h('label', { className: 'flex items-center gap-2 text-xs self-end pb-1 cursor-pointer' },
            h('input', { type: 'checkbox', checked: bayesParams.adjust_by, onChange: (e) => setBayesParams((p) => Object.assign({}, p, { adjust_by: e.target.checked })), className: 'accent-orange-500 w-3.5 h-3.5' }),
            '2024 by-polls'
          )
        )
      ),
      !bayesData
        ? h('div', { className: 'panel p-10 text-center text-xs font-mono', style: { color: 'var(--muted)' } }, 'Updating conjugate posterior & running 400-election calibration backtest...')
        : h(React.Fragment, null,
          h('div', { className: 'kpi-strip' },
            h(KpiCell, { label: 'Posterior Mean', value: `${bayesData.bayes.post_mean > 0 ? '+' : ''}${bayesData.bayes.post_mean}`, sub: `95% CI: ${bayesData.bayes.ci95_low} to ${bayesData.bayes.ci95_high}`, tone: 'accent' }),
            h(KpiCell, { label: 'Poll Weight', value: `${bayesData.bayes.poll_weight_pct}%`, sub: `Poll MoE ±${bayesData.bayes.poll_moe95} pts`, tone: 'info' }),
            h(KpiCell, { label: 'Posterior P(113+)', value: `${bayesData.posterior_mc.p_maj}%`, sub: `E[Seats]: ${bayesData.posterior_mc.mean_seats}`, tone: bayesData.posterior_mc.p_maj >= 50 ? 'good' : 'warn' }),
            h(KpiCell, { label: 'Tipping Seat #113', value: `#${bayesData.tipping.tipping_seat.ac_no}`, sub: `${bayesData.tipping.tipping_seat.constituency} (${bayesData.tipping.tipping_seat.win_prob}%)` }),
            h(KpiCell, { label: 'Brier Score', value: `${bayesData.calibration.brier_hierarchical}`, sub: `vs naive ${bayesData.calibration.brier_naive}`, tone: 'good' })
          ),
          h('div', { className: 'grid grid-cols-1 lg:grid-cols-12 gap-4' },
            h('div', { className: 'lg:col-span-7 panel p-5' },
              h('div', { className: 'eyebrow' }, 'Exact Conjugate Densities'),
              h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Prior vs Poll Likelihood vs Posterior Swing PDF'),
              h(EChart, { height: 270, theme, option: {
                tooltip: { trigger: 'axis' },
                legend: { top: 0 },
                grid: { left: 8, right: 14, top: 32, bottom: 26, containLabel: true },
                xAxis: { type: 'category', data: bayesData.bayes.curves.x.map(String), name: 'Swing (pts)', nameLocation: 'middle', nameGap: 18, axisLabel: { interval: 19 } },
                yAxis: { type: 'value', name: 'Density' },
                series: [
                  { name: 'Prior', type: 'line', showSymbol: false, color: '#64748b', lineStyle: { type: 'dashed', width: 1.8 }, data: bayesData.bayes.curves.prior },
                  { name: 'Poll Likelihood', type: 'line', showSymbol: false, color: '#3b82f6', lineStyle: { width: 2 }, data: bayesData.bayes.curves.likelihood },
                  { name: 'Posterior', type: 'line', showSymbol: false, color: '#f97316', lineStyle: { width: 2.5 }, areaStyle: { opacity: 0.14 }, data: bayesData.bayes.curves.posterior },
                ],
              } })
            ),
            h('div', { className: 'lg:col-span-5 panel p-5' },
              h('div', { className: 'eyebrow' }, 'Decomposition'),
              h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Baseline → Posterior Seat Bridge'),
              h(EChart, { height: 270, theme, option: {
                tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                grid: { left: 8, right: 14, top: 18, bottom: 28, containLabel: true },
                xAxis: { type: 'category', data: bayesData.waterfall.map((w) => w.step), axisLabel: { fontSize: 10, interval: 0, rotate: 10 } },
                yAxis: { type: 'value', min: 50, max: 145 },
                series: [{ type: 'bar', barWidth: 32, label: { show: true, position: 'top', fontSize: 11 }, data: bayesData.waterfall.map((w) => ({ value: w.value, itemStyle: { color: w.type === 'base' ? '#64748b' : w.type === 'target' ? '#10b981' : w.delta >= 0 ? '#f97316' : '#f43f5e' } })) }],
              } })
            )
          ),
          h('div', { className: 'grid grid-cols-1 lg:grid-cols-2 gap-4' },
            h('div', { className: 'panel p-5' },
              h('div', { className: 'eyebrow', style: { color: '#f43f5e' } }, 'Stress Test'),
              h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Leave-One-Region-Out (-3 pt Shock → Δ P(113+))'),
              h(EChart, { height: 255, theme, option: {
                tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                grid: { left: 8, right: 32, top: 12, bottom: 18, containLabel: true },
                xAxis: { type: 'value', name: 'Δ pts' },
                yAxis: { type: 'category', data: bayesData.loro.map((r) => r.region) },
                series: [{ type: 'bar', barWidth: 16, label: { show: true, position: 'left', formatter: '{c}', fontSize: 10 }, data: bayesData.loro.map((r) => ({ value: r.delta_p_maj, itemStyle: { color: '#f43f5e' } })) }],
              } })
            ),
            h('div', { className: 'panel p-5' },
              h('div', { className: 'eyebrow', style: { color: '#10b981' } }, `In-Silico Reliability · ${bayesData.calibration.eval_runs} Runs`),
              h('h3', { className: 'font-display text-base font-bold mb-2' }, '10-Bin Calibration Curve (Predicted vs Observed)'),
              h(EChart, { height: 255, theme, option: {
                tooltip: { trigger: 'axis' },
                legend: { top: 0 },
                grid: { left: 8, right: 14, top: 30, bottom: 26, containLabel: true },
                xAxis: { type: 'category', data: bayesData.calibration.reliability.map((b) => b.bin), axisLabel: { fontSize: 9.5, rotate: 18 } },
                yAxis: { type: 'value', min: 0, max: 100, name: '%' },
                series: [
                  { name: 'Predicted %', type: 'line', color: '#3b82f6', lineStyle: { type: 'dashed' }, data: bayesData.calibration.reliability.map((b) => b.pred_pct) },
                  { name: 'Observed %', type: 'line', smooth: true, symbolSize: 8, color: '#10b981', data: bayesData.calibration.reliability.map((b) => b.obs_pct) },
                ],
              } })
            )
          ),
          h('div', { className: 'panel p-5 overflow-x-auto' },
            h('h3', { className: 'font-display text-base font-bold mb-3' }, 'Tipping-Point Constituency Window (Ranks #107–#120)'),
            h('table', { className: 'data-table' },
              h('thead', null, h('tr', null, h('th', null, 'Rank'), h('th', null, 'Constituency'), h('th', null, 'Region'), h('th', null, 'Win Prob'), h('th', null, 'Role'))),
              h('tbody', null, bayesData.tipping.window.map((r) => h('tr', { key: r.ac_no, style: r.rank === 113 ? { background: 'rgba(249,115,22,0.14)' } : {} },
                h('td', { className: 'font-mono font-bold' }, `#${r.rank}`),
                h('td', null, h('strong', null, `#${r.ac_no} ${r.constituency}`)),
                h('td', { style: { color: 'var(--muted)' } }, r.region),
                h('td', { className: 'font-mono text-emerald-400 font-semibold' }, `${r.win_prob}%`),
                h('td', null, r.rank === 113 ? h('span', { className: 'badge text-white', style: { background: '#f97316' } }, 'TIPPING SEAT') : (r.ours_base ? 'Held' : 'Pickup'))
              )))
            )
          )
        )
    );
  }

  // ==================== MLAs, CANDIDATES, FORENSICS & DEEP HEAD-TO-HEAD DUEL ====================
  function enrichForensics(s) {
    const w = s.winner_pct, r = s.runner_up_pct, o = s.others_pct;
    const hhi = (w != null && r != null && o != null) ? Math.round(w * w + r * r + o * o) : null;
    const estTotal = (w != null && w > 0) ? Math.round(s.winner_votes / (w / 100)) : s.top2_total;
    const votesToFlip = Math.floor((s.vote_margin || 0) / 2) + 1;
    const density = (s.area_sqkm && s.area_sqkm > 0 && estTotal) ? Math.round(estTotal / s.area_sqkm) : null;
    const gap = s.true_margin_pct != null ? s.true_margin_pct : s.margin_pct;
    const breakeven = (o != null && o > 0.2) ? (100 * gap) / o : null;
    const enp = s.enp_floor != null ? s.enp_floor : (hhi ? Number((10000 / hhi).toFixed(2)) : null);
    return { hhi, estTotal, votesToFlip, density, breakeven, enp, gap };
  }

  function MlaDirectoryView({ seats, regions, partyColors, theme, duelPair, setDuelPair, onSelectSeat, onExportCsv }) {
    const [q, setQ] = useState('');
    const [region, setRegion] = useState('');
    const [pcFilter, setPcFilter] = useState('');
    const [party, setParty] = useState('');
    const [chip, setChip] = useState('all');
    const [sortBy, setSortBy] = useState('ac_no');
    const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'
    const [showAll, setShowAll] = useState(false);

    // Contestant-vs-Contestant Duel state (defaults to SAME seat: #173 Jayanagar Winner vs Losing Runner-Up!)
    const [seatAId, setSeatAId] = useState(duelPair[0] || 173);
    const [seatBId, setSeatBId] = useState(duelPair[0] || 173);
    const [idxA, setIdxA] = useState(0); // 0 = 2023 Winner
    const [idxB, setIdxB] = useState(1); // 1 = 2023 Runner-Up (losing candidate!)
    useEffect(() => {
      if (duelPair && duelPair[0]) {
        setSeatAId(duelPair[0]);
        setSeatBId(duelPair[0]);
        setIdxA(0);
        setIdxB(1);
      }
    }, [duelPair[0]]);
    const [localSwing, setLocalSwing] = useState(0);
    const [sentWeight, setSentWeight] = useState(1.5);
    const [opinionAdj, setOpinionAdj] = useState(0);
    const [sigmaTemp, setSigmaTemp] = useState(4.0);
    const [sentData, setSentData] = useState(null);
    const [commLabelA, setCommLabelA] = useState('');
    const [commLabelB, setCommLabelB] = useState('');

    // Editable Indian-election caste/community bloc simulator (starts at 0% — zero fabricated caste data!)
    const BLOC_NAMES = ['Lingayat', 'Vokkaliga', 'Kuruba / OBC', 'SC', 'ST', 'Muslim / Minority', 'Other / Gen'];
    const blankBlocs = () => BLOC_NAMES.map((name) => ({ name, share: 0, turnout: 1.0, suppA: 35, suppB: 35 }));
    const [blocs, setBlocs] = useState(blankBlocs);
    const [isHypothetical, setIsHypothetical] = useState(false);

    const enrichedSeats = useMemo(() => seats.map((s) => Object.assign({}, s, { _f: enrichForensics(s) })), [seats]);
    const seatA = enrichedSeats.find((s) => s.ac_no === seatAId) || enrichedSeats[0];
    const seatB = enrichedSeats.find((s) => s.ac_no === seatBId) || seatA;

    const listA = useMemo(() => (seatA.contestants && seatA.contestants.length) ? seatA.contestants : [{ role: '2023 Winner', party: seatA.winner_2023, name: seatA.winner_name, votes: seatA.winner_votes, pct: seatA.winner_pct, photo: seatA.winner_photo, wiki: seatA.winner_wiki }], [seatA]);
    const listB = useMemo(() => (seatB.contestants && seatB.contestants.length) ? seatB.contestants : [{ role: '2023 Runner-Up', party: seatB.runner_up, name: seatB.runner_up_name, votes: seatB.runner_up_votes, pct: seatB.runner_up_pct, photo: seatB.runner_up_photo, wiki: seatB.runner_up_wiki }], [seatB]);

    const candA = listA[Math.min(idxA, listA.length - 1)] || listA[0];
    const candB = listB[Math.min(idxB, listB.length - 1)] || listB[0];

    // Fetch live news sentiment for BOTH exact contestants
    useEffect(() => {
      if (!candA || !candB) return;
      setSentData(null);
      const qs = new URLSearchParams({
        name_a: candA.name || '', party_a: candA.party || '', district_a: seatA.district || '',
        name_b: candB.name || '', party_b: candB.party || '', district_b: seatB.district || '',
      }).toString();
      fetch(`/api/contestant-sentiment?${qs}`).then((r) => r.json()).then(setSentData).catch(() => {});
    }, [candA.name, candA.party, seatA.district, candB.name, candB.party, seatB.district]);

    // Caste/Community bloc arithmetic (strictly user-entered; 0 if unentered)
    const casteCalc = useMemo(() => {
      const totalShare = blocs.reduce((a, b) => a + (Number(b.share) || 0), 0);
      const weighted = blocs.map((b) => {
        const effW = (Number(b.share) || 0) * (Number(b.turnout) || 1.0);
        const sA = Math.max(0, Math.min(100, Number(b.suppA) || 0));
        const sB = Math.max(0, Math.min(100 - sA, Number(b.suppB) || 0));
        const sO = Math.max(0, 100 - sA - sB);
        return { name: b.name, effW, sA, sB, sO, vA: (effW * sA) / 100, vB: (effW * sB) / 100, vO: (effW * sO) / 100, lev10: effW * 0.1 };
      });
      const sumW = weighted.reduce((a, b) => a + b.effW, 0);
      const totA = sumW > 0 ? (100 * weighted.reduce((a, b) => a + b.vA, 0)) / sumW : 0;
      const totB = sumW > 0 ? (100 * weighted.reduce((a, b) => a + b.vB, 0)) / sumW : 0;
      const netDelta = sumW > 0 ? (totA - totB) : 0;
      const topLev = [...weighted].sort((a, b) => b.lev10 - a.lev10)[0];
      return { totalShare: Number(totalShare.toFixed(1)), weighted, sumW, totA, totB, netDelta, topLev };
    }, [blocs]);

    // Technical Likelihood-to-Win Projection (Logistic / Sigmoid Vote-Share Model)
    const proj = useMemo(() => {
      const hasA = candA.pct != null;
      const hasB = candB.pct != null;
      const pctA = hasA ? candA.pct : 0;
      const pctB = hasB ? candB.pct : 0;
      const baseGap = (hasA && hasB) ? (pctA - pctB) : (hasA ? pctA - 12 : (hasB ? 12 - pctB : 0));
      const sentDeltaRaw = sentData ? (sentData.a.mean - sentData.b.mean) : 0;
      const sentShift = sentWeight * sentDeltaRaw;
      const casteShift = casteCalc.sumW > 0 ? (casteCalc.netDelta * 0.35) : 0; // conservative blend weight when field estimates entered
      const netMargin = baseGap + localSwing + sentShift + opinionAdj + casteShift;
      const pA = 100 / (1 + Math.exp(-netMargin / Math.max(1.0, sigmaTemp)));
      const pB = 100 - pA;
      const favored = pA >= 50 ? candA : candB;
      const favPct = Math.max(pA, pB);
      const tier = favPct >= 85 ? 'SAFE' : favPct >= 68 ? 'LIKELY' : favPct >= 56 ? 'LEAN' : 'TOSS-UP';
      return { baseGap, hasBothPct: hasA && hasB, sentDeltaRaw, sentShift, casteShift, netMargin, pA, pB, favored, favPct, tier };
    }, [candA, candB, sentData, sentWeight, localSwing, opinionAdj, casteCalc, sigmaTemp]);

    const stats = useMemo(() => {
      const turnouts = enrichedSeats.map((s) => s.turnout_pct).filter((v) => v != null);
      const others = enrichedSeats.map((s) => s.others_pct).filter((v) => v != null);
      const hhis = enrichedSeats.map((s) => s._f.hhi).filter((v) => v != null);
      const wPhotos = enrichedSeats.filter((s) => s.winner_photo).length;
      const rPhotos = enrichedSeats.filter((s) => s.runner_up_photo).length;
      const plurality = enrichedSeats.filter((s) => s.plurality_win).length;
      const spoilers = enrichedSeats.filter((s) => s.spoiler_risk).length;
      const tossups = enrichedSeats.filter((s) => s.true_margin_pct != null && s.true_margin_pct < 5).length;
      const ultraTight = enrichedSeats.filter((s) => s.vote_margin < 2500).length;
      const highEnp = enrichedSeats.filter((s) => s._f.enp != null && s._f.enp >= 2.5).length;
      const frag3 = enrichedSeats.filter((s) => s.others_pct != null && s.others_pct >= 15).length;
      const scCount = enrichedSeats.filter((s) => s.reservation === 'SC').length;
      const stCount = enrichedSeats.filter((s) => s.reservation === 'ST').length;
      const pairs = enrichedSeats.filter((s) => s.turnout_pct != null && s.true_margin_pct != null);
      let slope = 0, intercept = 0, rVal = 0;
      if (pairs.length > 2) {
        const n = pairs.length;
        const mx = pairs.reduce((a, b) => a + b.turnout_pct, 0) / n;
        const my = pairs.reduce((a, b) => a + b.true_margin_pct, 0) / n;
        const num = pairs.reduce((a, b) => a + (b.turnout_pct - mx) * (b.true_margin_pct - my), 0);
        const dx = pairs.reduce((a, b) => a + (b.turnout_pct - mx) ** 2, 0);
        const dy = pairs.reduce((a, b) => a + (b.true_margin_pct - my) ** 2, 0);
        slope = dx ? num / dx : 0;
        intercept = my - slope * mx;
        rVal = (dx && dy) ? num / Math.sqrt(dx * dy) : 0;
      }
      return {
        avgTurnout: turnouts.length ? turnouts.reduce((a, b) => a + b, 0) / turnouts.length : 0,
        minTurnout: turnouts.length ? Math.min(...turnouts) : 0,
        maxTurnout: turnouts.length ? Math.max(...turnouts) : 0,
        avgOthers: others.length ? others.reduce((a, b) => a + b, 0) / others.length : 0,
        avgHhi: hhis.length ? Math.round(hhis.reduce((a, b) => a + b, 0) / hhis.length) : 0,
        wPhotos, rPhotos, plurality, spoilers, tossups, ultraTight, highEnp, frag3, scCount, stCount,
        ols: { slope, intercept, rVal, r2: rVal * rVal },
      };
    }, [enrichedSeats]);

    const partyList = useMemo(() => Array.from(new Set(enrichedSeats.map((s) => s.winner_2023))).sort(), [enrichedSeats]);
    const pcList = useMemo(() => Array.from(new Set(enrichedSeats.map((s) => s.pc_name).filter(Boolean))).sort(), [enrichedSeats]);

    const filtered = useMemo(() => {
      const ql = q.trim().toLowerCase();
      const rows = enrichedSeats.filter((s) => {
        if (region && s.region !== region) return false;
        if (pcFilter && s.pc_name !== pcFilter) return false;
        if (party && s.winner_2023 !== party) return false;
        if (chip === 'photos' && !s.winner_photo) return false;
        if (chip === 'sc' && s.reservation !== 'SC') return false;
        if (chip === 'st' && s.reservation !== 'ST') return false;
        if (chip === 'plurality' && !s.plurality_win) return false;
        if (chip === 'tossups' && !(s.true_margin_pct != null && s.true_margin_pct < 5)) return false;
        if (chip === 'tight' && !(s.vote_margin < 2500)) return false;
        if (chip === 'enp' && !(s._f.enp != null && s._f.enp >= 2.5)) return false;
        if (chip === 'spoiler' && !s.spoiler_risk) return false;
        if (chip === 'frag' && !(s.others_pct != null && s.others_pct >= 15)) return false;
        return seatMatchesQuery(s, ql);
      });
      rows.sort((a, b) => {
        if (sortBy === 'turnout_desc') return (b.turnout_pct || 0) - (a.turnout_pct || 0);
        if (sortBy === 'turnout_asc') return (a.turnout_pct || 999) - (b.turnout_pct || 999);
        if (sortBy === 'margin_asc') return (a._f.gap ?? 999) - (b._f.gap ?? 999);
        if (sortBy === 'flip_asc') return (a._f.votesToFlip || 999999) - (b._f.votesToFlip || 999999);
        if (sortBy === 'others_desc') return (b.others_pct || 0) - (a.others_pct || 0);
        if (sortBy === 'enp_desc') return (b._f.enp || 0) - (a._f.enp || 0);
        if (sortBy === 'hhi_asc') return (a._f.hhi || 99999) - (b._f.hhi || 99999);
        if (sortBy === 'density_desc') return (b._f.density || 0) - (a._f.density || 0);
        if (sortBy === 'odds_desc') return (b.win_prob || 0) - (a.win_prob || 0);
        return a.ac_no - b.ac_no;
      });
      return rows;
    }, [enrichedSeats, q, region, pcFilter, party, chip, sortBy]);

    const visible = showAll ? filtered : filtered.slice(0, viewMode === 'table' ? 100 : 60);

    const loadSameSeatDuel = (ac, pAIdx = 0, pBIdx = 1) => {
      setSeatAId(ac); setSeatBId(ac); setIdxA(pAIdx); setIdxB(pBIdx);
      setDuelPair([ac, ac]);
    };

    const loadHypotheticalBlocs = () => {
      setIsHypothetical(true);
      setBlocs([
        { name: 'Lingayat', share: 17, turnout: 1.05, suppA: 60, suppB: 25 },
        { name: 'Vokkaliga', share: 15, turnout: 1.02, suppA: 28, suppB: 52 },
        { name: 'Kuruba / OBC', share: 24, turnout: 0.98, suppA: 34, suppB: 48 },
        { name: 'SC', share: 17, turnout: 1.04, suppA: 30, suppB: 55 },
        { name: 'ST', share: 7, turnout: 0.96, suppA: 35, suppB: 45 },
        { name: 'Muslim / Minority', share: 13, turnout: 1.00, suppA: 12, suppB: 75 },
        { name: 'Other / Gen', share: 7, turnout: 0.92, suppA: 55, suppB: 30 },
      ]);
    };

    const exportBlankCasteSheet = () => {
      const rows = enrichedSeats.map((s) => ({
        ac_no: s.ac_no, constituency: s.name, district: s.district, reservation_eci: s.reservation || 'GEN',
        winner_2023: s.winner_name, runner_up_2023: s.runner_up_name,
        lingayat_pct: '', vokkaliga_pct: '', obc_kuruba_pct: '', sc_pct: '', st_pct: '', minority_pct: '', other_pct: '',
        mla_community_verified: '', runner_up_community_verified: '', survey_source_note: '',
      }));
      onExportCsv(rows, 'karnataka_224_caste_field_sheet_blank.csv');
    };

    // Charts: Attribution Waterfall + Sigmoid Curve + Caste Bloc Contribution
    const waterfallOpt = useMemo(() => {
      const steps = [
        { name: '2023 Base Gap', v: Number(proj.baseGap.toFixed(2)), c: '#64748b' },
        { name: 'Local Swing', v: Number(localSwing.toFixed(2)), c: localSwing >= 0 ? '#10b981' : '#f43f5e' },
        { name: 'News Sentiment', v: Number(proj.sentShift.toFixed(2)), c: proj.sentShift >= 0 ? '#3b82f6' : '#f43f5e' },
        { name: 'Opinion Adj', v: Number(opinionAdj.toFixed(2)), c: opinionAdj >= 0 ? '#f59e0b' : '#f43f5e' },
        { name: 'Caste Model', v: Number(proj.casteShift.toFixed(2)), c: '#a855f7' },
        { name: 'Net Margin', v: Number(proj.netMargin.toFixed(2)), c: proj.netMargin >= 0 ? '#f97316' : '#3b82f6' },
      ];
      return {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        grid: { left: 8, right: 12, top: 20, bottom: 26, containLabel: true },
        xAxis: { type: 'category', data: steps.map((s) => s.name), axisLabel: { fontSize: 9.5, interval: 0, rotate: 12 } },
        yAxis: { type: 'value', name: 'pts (A − B)' },
        series: [{ type: 'bar', barWidth: 26, label: { show: true, position: 'top', fontSize: 10, formatter: '{c}' }, data: steps.map((s) => ({ value: s.v, itemStyle: { color: s.c } })) }],
      };
    }, [proj, localSwing, opinionAdj]);

    const sigmoidOpt = useMemo(() => {
      const xs = [];
      const ys = [];
      for (let sh = -12; sh <= 12; sh += 1) {
        xs.push(`${sh > 0 ? '+' : ''}${sh}`);
        const m = (proj.netMargin - opinionAdj) + sh;
        ys.push(Number((100 / (1 + Math.exp(-m / Math.max(1.0, sigmaTemp)))).toFixed(1)));
      }
      return {
        tooltip: { trigger: 'axis', formatter: (pts) => `Opinion ${pts[0].axisValue} pts<br/>P(${candA.name} wins): <b>${pts[0].value}%</b>` },
        grid: { left: 8, right: 14, top: 18, bottom: 26, containLabel: true },
        xAxis: { type: 'category', data: xs, name: 'Opinion Shift (pts)', nameLocation: 'middle', nameGap: 18, axisLabel: { interval: 3 } },
        yAxis: { type: 'value', min: 0, max: 100, name: 'P(A %)' },
        series: [{
          type: 'line', smooth: true, showSymbol: false, color: '#f97316', lineStyle: { width: 2.2 }, areaStyle: { opacity: 0.12 }, data: ys,
          markLine: { symbol: 'none', lineStyle: { type: 'dashed', color: '#10b981' }, label: { formatter: '{b}', fontSize: 9.5 }, data: [{ yAxis: 50, name: '50%' }, { xAxis: `${Math.round(opinionAdj) > 0 ? '+' : ''}${Math.round(opinionAdj)}`, name: 'Now' }] },
        }],
      };
    }, [proj, opinionAdj, sigmaTemp, candA.name]);

    const blocBarOpt = useMemo(() => ({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { top: 0 },
      grid: { left: 8, right: 14, top: 30, bottom: 18, containLabel: true },
      xAxis: { type: 'value', name: 'Vote pts' },
      yAxis: { type: 'category', data: casteCalc.weighted.map((b) => b.name).reverse(), axisLabel: { fontSize: 10 } },
      series: [
        { name: `${candA.name.split(' ')[0]} (A)`, type: 'bar', stack: 'b', color: '#f97316', data: casteCalc.weighted.map((b) => Number(b.vA.toFixed(2))).reverse() },
        { name: `${candB.name.split(' ')[0]} (B)`, type: 'bar', stack: 'b', color: '#3b82f6', data: casteCalc.weighted.map((b) => Number(b.vB.toFixed(2))).reverse() },
        { name: 'Others/Split', type: 'bar', stack: 'b', color: '#64748b', data: casteCalc.weighted.map((b) => Number(b.vO.toFixed(2))).reverse() },
      ],
    }), [casteCalc, candA.name, candB.name]);

    // 4-Chart Forensic Suite
    const scatterOpt = useMemo(() => {
      const byParty = {};
      enrichedSeats.forEach((s) => {
        if (s.turnout_pct == null || s.true_margin_pct == null) return;
        const p = s.winner_2023;
        if (!byParty[p]) byParty[p] = [];
        byParty[p].push({ value: [s.turnout_pct, s.true_margin_pct], name: `#${s.ac_no} ${s.name} · ${s.winner_name}` });
      });
      const x1 = Math.floor(stats.minTurnout), x2 = Math.ceil(stats.maxTurnout);
      return {
        tooltip: { trigger: 'item', formatter: (pt) => pt.seriesType === 'line' ? `OLS fit (r = ${stats.ols.rVal.toFixed(3)}, R² = ${stats.ols.r2.toFixed(3)})` : `<b>${pt.name}</b><br/>Turnout: ${pt.value[0]}%<br/>True gap: ${pt.value[1]} pts` },
        legend: { top: 0 },
        grid: { left: 10, right: 14, top: 32, bottom: 26, containLabel: true },
        xAxis: { type: 'value', name: 'Turnout %', nameLocation: 'middle', nameGap: 18, min: Math.max(40, x1 - 2), max: Math.min(95, x2 + 2) },
        yAxis: { type: 'value', name: 'Gap (pts)', min: 0 },
        series: [
          ...Object.entries(byParty).map(([p, pts]) => ({ name: p, type: 'scatter', symbolSize: 6.5, color: partyColor(p, partyColors), itemStyle: { color: partyColor(p, partyColors), opacity: 0.85 }, data: pts })),
          { name: `OLS (R²=${stats.ols.r2.toFixed(2)})`, type: 'line', showSymbol: false, color: '#facc15', lineStyle: { width: 1.8, type: 'dashed', color: '#facc15' }, data: [[x1, Number((stats.ols.slope * x1 + stats.ols.intercept).toFixed(2))], [x2, Number((stats.ols.slope * x2 + stats.ols.intercept).toFixed(2))]] },
        ],
      };
    }, [enrichedSeats, stats, partyColors]);

    const hhiOpt = useMemo(() => {
      const pts = enrichedSeats.filter((s) => s._f.hhi != null && s.true_margin_pct != null);
      const byGroup = { 'INC': [], 'BJP': [], 'JD(S)': [], 'Oth': [] };
      pts.forEach((s) => {
        const g = s.winner_2023 === 'Congress' ? 'INC' : s.winner_2023 === 'BJP' ? 'BJP' : s.winner_2023 === 'JD(S)' ? 'JD(S)' : 'Oth';
        byGroup[g].push({ value: [s._f.hhi, s.true_margin_pct], name: `#${s.ac_no} ${s.name} (ENP ${s._f.enp})` });
      });
      return {
        tooltip: { trigger: 'item', formatter: (pt) => `<b>${pt.name}</b><br/>HHI Floor: ${pt.value[0]}<br/>True Gap: ${pt.value[1]} pts` },
        legend: { top: 0 },
        grid: { left: 10, right: 16, top: 32, bottom: 26, containLabel: true },
        xAxis: { type: 'value', name: 'HHI Floor (lower = fragmented)', nameLocation: 'middle', nameGap: 18, min: 2000, max: 6800 },
        yAxis: { type: 'value', name: 'Gap (pts)', min: 0 },
        series: [
          ...[['INC', '#3b82f6'], ['BJP', '#f97316'], ['JD(S)', '#10b981'], ['Oth', '#64748b']].map(([g, c]) => ({
            name: g, type: 'scatter', symbolSize: 6.5, color: c, itemStyle: { color: c, opacity: 0.85 }, data: byGroup[g],
            markLine: g === 'INC' ? { symbol: 'none', silent: true, lineStyle: { type: 'dashed', color: '#8492a6', width: 1 }, label: { fontSize: 9, color: '#8492a6', formatter: '{b}' }, data: [{ xAxis: 4000, name: 'ENP 2.5' }, { yAxis: 5, name: '5-pt Toss-up' }] } : undefined,
          })),
        ],
      };
    }, [enrichedSeats]);

    const topFragOpt = useMemo(() => {
      const top12 = [...enrichedSeats].filter((s) => s.others_pct != null).sort((a, b) => b.others_pct - a.others_pct).slice(0, 12).reverse();
      return {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 0 },
        grid: { left: 8, right: 14, top: 32, bottom: 16, containLabel: true },
        xAxis: { type: 'value', max: 100 },
        yAxis: { type: 'category', data: top12.map((s) => `#${s.ac_no} ${s.name}`), axisLabel: { fontSize: 10 } },
        series: [
          { name: 'Winner', type: 'bar', stack: 'v', color: '#3b82f6', data: top12.map((s) => s.winner_pct) },
          { name: 'Runner-Up', type: 'bar', stack: 'v', color: '#f97316', data: top12.map((s) => s.runner_up_pct) },
          { name: 'Others', type: 'bar', stack: 'v', color: '#a855f7', data: top12.map((s) => s.others_pct) },
        ],
      };
    }, [enrichedSeats]);

    const lsRollupOpt = useMemo(() => {
      const map = {};
      enrichedSeats.forEach((s) => {
        const pc = s.pc_name || 'Other';
        if (!map[pc]) map[pc] = { pc, INC: 0, BJP: 0, JDS: 0, Oth: 0, total: 0 };
        if (s.winner_2023 === 'Congress') map[pc].INC++;
        else if (s.winner_2023 === 'BJP') map[pc].BJP++;
        else if (s.winner_2023 === 'JD(S)') map[pc].JDS++;
        else map[pc].Oth++;
        map[pc].total++;
      });
      const rows = Object.values(map).sort((a, b) => (b.INC - a.INC) || a.pc.localeCompare(b.pc)).reverse();
      return {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 0 },
        grid: { left: 8, right: 12, top: 30, bottom: 16, containLabel: true },
        xAxis: { type: 'value', max: 10, interval: 2 },
        yAxis: { type: 'category', data: rows.map((r) => r.pc), axisLabel: { fontSize: 9.5 } },
        series: [
          { name: 'INC', type: 'bar', stack: 'pc', color: '#3b82f6', data: rows.map((r) => r.INC) },
          { name: 'BJP', type: 'bar', stack: 'pc', color: '#f97316', data: rows.map((r) => r.BJP) },
          { name: 'JD(S)', type: 'bar', stack: 'pc', color: '#10b981', data: rows.map((r) => r.JDS) },
          { name: 'Oth', type: 'bar', stack: 'pc', color: '#64748b', data: rows.map((r) => r.Oth) },
        ],
      };
    }, [enrichedSeats]);

    const contestantPanel = (side, seat, setSeat, list, cIdx, setCIdx, cand, commLabel, setCommLabel, sentObj) => {
      const clr = partyColor(cand.party, partyColors);
      const accent = side === 'A' ? '#f97316' : '#3b82f6';
      const scopeLabel = !sentObj ? 'loading...' : sentObj.scope === 'direct' ? 'direct name' : sentObj.scope === 'district_party' ? 'district+party' : sentObj.scope === 'party_state' ? 'state party avg' : 'no hits';
      return h('div', { className: 'panel-inset p-3.5 space-y-2.5' },
        h('div', { className: 'flex items-center gap-1.5' },
          h('span', { className: 'badge text-white shrink-0', style: { background: accent } }, `CAND ${side}`),
          h('select', { value: seat.ac_no, onChange: (e) => { const v = parseInt(e.target.value, 10); setSeat(v); setCIdx(side === 'A' ? 0 : 1); }, className: 'ctrl-select flex-1 min-w-0' },
            enrichedSeats.map((x) => h('option', { key: x.ac_no, value: x.ac_no }, `#${x.ac_no} ${x.name}${x.reservation !== 'GEN' ? ` (${x.reservation})` : ''}`))
          )
        ),
        h('select', { value: Math.min(cIdx, list.length - 1), onChange: (e) => setCIdx(parseInt(e.target.value, 10)), className: 'ctrl-select w-full' },
          list.map((c, i) => h('option', { key: `${c.party}-${i}`, value: i }, `${c.role}: ${c.name} (${c.party}${c.pct != null ? ` · ${c.pct.toFixed(1)}%` : ' · votes N/A'})`))
        ),
        h('div', { className: 'flex items-center gap-3' },
          h(Avatar, { photo: cand.photo, name: cand.name, color: clr, lg: true }),
          h('div', { className: 'min-w-0 flex-1' },
            h('div', { className: 'flex items-center justify-between gap-1' },
              h('span', { className: 'font-display text-base font-bold truncate' }, cand.name || '—'),
              cand.wiki && h('a', { href: cand.wiki, target: '_blank', rel: 'noreferrer', className: 'font-mono text-[10px] text-blue-400 hover:underline shrink-0' }, 'Bio ↗')
            ),
            h('div', { className: 'flex flex-wrap items-center gap-1.5 mt-0.5' },
              h('span', { className: 'badge text-white', style: { background: clr } }, cand.party),
              h('span', { className: 'badge', style: { borderColor: 'var(--border-strong)', color: 'var(--text-2)' } }, cand.role),
              h('span', { className: 'badge', style: { borderColor: 'var(--border)', color: 'var(--muted)' } }, seat.reservation || 'GEN')
            ),
            h('div', { className: 'font-mono text-[11px] mt-1', style: { color: 'var(--muted)' } },
              cand.votes != null ? `${cand.votes.toLocaleString('en-IN')} votes (${cand.pct != null ? cand.pct.toFixed(2) + '%' : '—'})` : '3rd+ place (exact votes await full ECI CSV)'
            )
          )
        ),
        h('div', { className: 'flex items-center gap-2' },
          h('span', { className: 'text-[10px] font-mono shrink-0', style: { color: 'var(--muted)' } }, 'Field caste note:'),
          h('input', { value: commLabel, onChange: (e) => setCommLabel(e.target.value), placeholder: 'Unverified — enter manually', className: 'ctrl-input flex-1 py-1 text-[11px]' })
        ),
        sentObj && h('div', { className: 'p-2.5 rounded border space-y-1.5 text-[11px]', style: { borderColor: 'var(--border)', background: 'var(--surface)' } },
          h('div', { className: 'flex items-center justify-between font-mono' },
            h('span', { style: { color: 'var(--muted)' } }, `SENTIMENT (${scopeLabel})`),
            h('span', { className: `font-bold ${sentObj.mean > 0.05 ? 'text-emerald-400' : sentObj.mean < -0.05 ? 'text-rose-400' : 'text-slate-400'}` }, `${sentObj.mean > 0 ? '+' : ''}${sentObj.mean} (${sentObj.mentions} hits)`)
          ),
          h('div', { className: 'flex gap-2 text-[10px] font-mono', style: { color: 'var(--muted)' } },
            h('span', { className: 'text-emerald-400' }, `+${sentObj.pos} pos`),
            h('span', null, `${sentObj.neu} neu`),
            h('span', { className: 'text-rose-400' }, `${sentObj.neg} crit`)
          ),
          sentObj.headlines && sentObj.headlines.length > 0 && h('div', { className: 'space-y-1 pt-1 border-t', style: { borderColor: 'var(--border)' } },
            sentObj.headlines.slice(0, 2).map((hl, k) => h('a', { key: k, href: hl.url, target: '_blank', rel: 'noreferrer', className: 'block truncate text-[10.5px] text-blue-400 hover:underline' }, `${hl.title} ↗`))
          )
        )
      );
    };

    const exportRows = () => filtered.map((s) => ({
      ac_no: s.ac_no, constituency: s.name, reservation: s.reservation || 'GEN', district: s.district, pc_name: s.pc_name, area_sqkm: s.area_sqkm,
      region: s.region, turnout_pct: s.turnout_pct, est_total_votes: s._f.estTotal, vote_density_km2: s._f.density,
      winner_2023_party: s.winner_2023, winner_name: s.winner_name, winner_pct: s.winner_pct, winner_votes: s.winner_votes,
      runner_up_party: s.runner_up, runner_up_name: s.runner_up_name, runner_up_pct: s.runner_up_pct, runner_up_votes: s.runner_up_votes,
      others_pct: s.others_pct, true_margin_pct: s._f.gap, votes_to_flip: s._f.votesToFlip, enp_floor: s._f.enp,
      hhi_floor: s._f.hhi, plurality_win: s.plurality_win, win_prob: s.win_prob,
      bjp_nominee: (s.contested || {}).BJP || '', inc_nominee: (s.contested || {}).INC || '', jds_nominee: (s.contested || {})['JD(S)'] || '',
    }));

    return h(React.Fragment, null,
      h('div', { className: 'kpi-strip fade-in' },
        h(KpiCell, { label: 'Portraits', value: `${stats.wPhotos}/224`, sub: `+${stats.rPhotos} runner-up`, tone: 'info' }),
        h(KpiCell, { label: 'Reservation (ECI)', value: `${stats.scCount} SC · ${stats.stCount} ST`, sub: `${224 - stats.scCount - stats.stCount} General seats`, tone: 'accent' }),
        h(KpiCell, { label: 'Mean Turnout', value: `${stats.avgTurnout.toFixed(1)}%`, sub: `${stats.minTurnout.toFixed(1)}–${stats.maxTurnout.toFixed(1)}%`, tone: 'good' }),
        h(KpiCell, { label: 'Plurality (<50%)', value: `${stats.plurality}`, sub: `${stats.highEnp} seats ENP ≥2.5`, tone: 'warn' }),
        h(KpiCell, { label: 'Toss-Ups (<5 pts)', value: `${stats.tossups}`, sub: `${stats.ultraTight} under 2,500 votes`, tone: 'bad' })
      ),

      // ==================== CONTESTANT vs CONTESTANT DUEL + SENTIMENT + OPINION MODEL ====================
      h('div', { className: 'panel p-4 md:p-5 space-y-4' },
        h('div', { className: 'flex flex-wrap items-center justify-between gap-3' },
          h('div', null,
            h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Pick ANY Contestant vs ANY Losing / Rival Contestant · Live Sentiment & Sigmoid Model'),
            h('h2', { className: 'font-display text-lg font-bold' }, 'Contestant Head-to-Head & Likelihood to Win')
          ),
          h('div', { className: 'flex flex-wrap items-center gap-1.5' },
            [
              ['Jayanagar #1v#2', () => loadSameSeatDuel(173, 0, 1)],
              ['Varuna #1v#2', () => loadSameSeatDuel(219, 0, 1)],
              ['Kanakapura #1v#2', () => loadSameSeatDuel(184, 0, 1)],
              ['Nippani #1v#2', () => loadSameSeatDuel(1, 0, 1)],
              ['Match Seat B=A', () => { setSeatBId(seatA.ac_no); setIdxB(idxA === 0 ? 1 : 0); }],
              ['Swap A↔B', () => { const ts = seatAId, ti = idxA; setSeatAId(seatBId); setIdxA(idxB); setSeatBId(ts); setIdxB(ti); }],
            ].map(([lbl, fn]) => h('button', { key: lbl, onClick: fn, className: 'chip' }, lbl)),
            h('button', { onClick: () => onExportCsv(exportRows(), 'karnataka_2023_candidates_forensics.csv'), className: 'btn-primary ml-1' }, h(Icon, { name: 'download', className: 'w-3.5 h-3.5' }), 'CSV')
          )
        ),

        // Verdict banner + live win odds split bar
        h('div', { className: 'panel-inset p-3.5 space-y-2' },
          h('div', { className: 'flex flex-wrap items-center justify-between gap-2' },
            h('div', { className: 'flex items-center gap-2.5' },
              h('span', { className: 'badge text-white', style: { background: proj.tier === 'TOSS-UP' ? '#f59e0b' : (proj.pA >= 50 ? '#f97316' : '#3b82f6') } }, proj.tier),
              h('span', { className: 'font-display text-base font-bold' }, `Likely to Win: ${proj.favored.name} (${proj.favored.party}) — ${proj.favPct.toFixed(1)}%`)
            ),
            h('span', { className: 'font-mono text-xs', style: { color: 'var(--muted)' } },
              `Projected Margin: ${proj.netMargin > 0 ? '+' : ''}${proj.netMargin.toFixed(2)} pts (A − B)${!proj.hasBothPct ? ' · *3rd+ vote % est.' : ''}`
            )
          ),
          h('div', { className: 'relative h-4 w-full rounded overflow-hidden flex', style: { background: 'var(--border)' } },
            h('div', { style: { width: `${proj.pA}%`, background: '#f97316', transition: 'width 0.25s ease' } }),
            h('div', { style: { width: `${proj.pB}%`, background: '#3b82f6', transition: 'width 0.25s ease' } }),
            h('div', { className: 'absolute top-0 bottom-0 w-0.5 bg-white', style: { left: '50%' } })
          ),
          h('div', { className: 'flex justify-between font-mono text-[11px]' },
            h('span', { style: { color: '#f97316' } }, `A: ${candA.name} · ${proj.pA.toFixed(1)}%`),
            h('span', { style: { color: '#3b82f6' } }, `B: ${candB.name} · ${proj.pB.toFixed(1)}%`)
          )
        ),

        h('div', { className: 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-start' },
          h('div', { className: 'xl:col-span-4' }, contestantPanel('A', seatA, setSeatAId, listA, idxA, setIdxA, candA, commLabelA, setCommLabelA, sentData && sentData.a)),
          h('div', { className: 'xl:col-span-4 panel-inset p-3.5 space-y-3' },
            h('div', { className: 'eyebrow text-center' }, 'Model Drivers & Opinion Controls'),
            [
              ['Local / Party Swing (A−B)', localSwing, setLocalSwing, -10, 10, 0.5, 'pts'],
              ['Live News Sentiment Weight (β)', sentWeight, setSentWeight, 0, 4, 0.25, '×'],
              ['Field Opinion / Survey Shift (A−B)', opinionAdj, setOpinionAdj, -10, 10, 0.5, 'pts'],
              ['Race Volatility Scale (τ)', sigmaTemp, setSigmaTemp, 2, 8, 0.5, 'pts'],
            ].map(([lbl, val, setter, mn, mx, st, unit]) =>
              h('div', { key: lbl },
                h('div', { className: 'flex justify-between text-[11px] mb-1 font-mono' },
                  h('span', { style: { color: 'var(--muted)' } }, lbl),
                  h('span', { className: 'font-bold', style: { color: 'var(--accent)' } }, `${val > 0 && unit === 'pts' && lbl !== 'Race Volatility Scale (τ)' ? '+' : ''}${val} ${unit}`)
                ),
                h('input', { type: 'range', className: 'desk-range', min: mn, max: mx, step: st, value: val, onChange: (e) => setter(parseFloat(e.target.value)) })
              )
            ),
            h('div', { className: 'pt-2 border-t text-[10.5px] font-mono leading-relaxed', style: { borderColor: 'var(--border)', color: 'var(--muted)' } },
              `P(A wins) = σ((${proj.baseGap.toFixed(1)} base ${localSwing >= 0 ? '+' : ''}${localSwing.toFixed(1)} sw ${proj.sentShift >= 0 ? '+' : ''}${proj.sentShift.toFixed(2)} sent ${opinionAdj >= 0 ? '+' : ''}${opinionAdj.toFixed(1)} op ${proj.casteShift >= 0 ? '+' : ''}${proj.casteShift.toFixed(2)} caste) / ${sigmaTemp.toFixed(1)})`
            )
          ),
          h('div', { className: 'xl:col-span-4' }, contestantPanel('B', seatB, setSeatBId, listB, idxB, setIdxB, candB, commLabelB, setCommLabelB, sentData && sentData.b))
        ),

        h('div', { className: 'grid grid-cols-1 lg:grid-cols-2 gap-4' },
          h('div', { className: 'panel-inset p-3.5' },
            h('div', { className: 'eyebrow mb-1' }, 'Factor Attribution (A − B Margin Pts)'),
            h(EChart, { option: waterfallOpt, height: 225, theme })
          ),
          h('div', { className: 'panel-inset p-3.5' },
            h('div', { className: 'eyebrow mb-1' }, 'Win Probability Sensitivity vs Opinion Shift'),
            h(EChart, { option: sigmoidOpt, height: 225, theme })
          )
        ),

        // Post-Mortem: Why Winner Won / Loser Lost & Actionable Flip Blueprint
        (() => {
          const s = seatA;
          const gap = s._f.gap || 0;
          const oPct = s.others_pct || 0;
          const be = s._f.breakeven;
          const flipVotes = s._f.votesToFlip;
          const estElectors = (s.turnout_pct && s.turnout_pct > 0 && s._f.estTotal) ? Math.round(s._f.estTotal / (s.turnout_pct / 100)) : null;
          const unpolled = estElectors ? Math.max(0, estElectors - s._f.estTotal) : null;
          const perBoothApprox = Math.max(1, Math.round(flipVotes / 240));
          const lostTargets = enrichedSeats.filter((x) => !x.ours_base).sort((a, b) => a.vote_margin - b.vote_margin).slice(0, 8);
          return h('div', { className: 'panel-inset p-4 border-l-2 space-y-3', style: { borderLeftColor: '#10b981' } },
            h('div', { className: 'flex flex-wrap items-center justify-between gap-2' },
              h('div', null,
                h('div', { className: 'eyebrow', style: { color: '#10b981' } }, `Post-Mortem & Win-Back Blueprint · AC #${s.ac_no} ${s.name}`),
                h('h3', { className: 'font-display text-sm font-bold mt-0.5' }, `Why ${s.winner_name || s.winner_2023} Won vs ${s.runner_up_name || s.runner_up} Lost — & How to Flip`)
              ),
              h('span', { className: 'badge text-white', style: { background: s.tier_color } }, s.tier_label)
            ),
            h('div', { className: 'grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs leading-relaxed' },
              h('div', { className: 'p-3 rounded border space-y-1.5', style: { borderColor: 'var(--border)', background: 'var(--surface)' } },
                h('div', { className: 'eyebrow', style: { color: '#f97316' } }, 'Diagnosis (Strictly from 2023 Results)'),
                h('ul', { className: 'list-disc pl-4 space-y-1', style: { color: 'var(--text-2)' } },
                  h('li', null, h('strong', null, 'Vote-split factor: '), oPct >= gap
                    ? `Others polled ${oPct.toFixed(1)}% vs a ${gap.toFixed(1)}-pt gap — consolidating ${be != null ? be.toFixed(0) : '—'}% of Others alone flips the seat.`
                    : `Margin (${gap.toFixed(1)} pts) exceeded Others (${oPct.toFixed(1)}%) — winning requires pulling votes directly from ${s.winner_2023}.`),
                  h('li', null, h('strong', null, 'Mandate depth: '), s.plurality_win
                    ? `Plurality win (${s.winner_pct != null ? s.winner_pct.toFixed(1) : '—'}% < 50%) — combined opposition out-polled the winner.`
                    : `Majority win (${s.winner_pct != null ? s.winner_pct.toFixed(1) : '—'}% ≥ 50%) — entrenched incumbent requires sustained narrative shift.`),
                  unpolled != null && h('li', null, h('strong', null, 'Unpolled turnout pool: '), `~${unpolled.toLocaleString('en-IN')} registered voters stayed home (${s.turnout_pct.toFixed(1)}% turnout) — ${s.vote_margin < unpolled ? 'turnout expansion alone exceeds the raw margin.' : 'direct swing from the winner bloc is also required.'}`),
                  s.third_or_lower && h('li', null, h('strong', null, 'Alliance placement: '), 'Placed 3rd or lower in 2023; rebuild booth-level candidate structure first.'),
                  s.by_election_lost_2024 && h('li', null, h('strong', null, '2024 By-Election Shift: '), s.by_election_note)
                )
              ),
              h('div', { className: 'p-3 rounded border space-y-1.5', style: { borderColor: 'var(--border)', background: 'var(--surface)' } },
                h('div', { className: 'eyebrow', style: { color: '#10b981' } }, 'What Must Be True to Win Next Time'),
                h('ul', { className: 'list-disc pl-4 space-y-1', style: { color: 'var(--text-2)' } },
                  h('li', null, h('strong', null, 'Switch target: '), `${flipVotes.toLocaleString('en-IN')} direct flips (≈${perBoothApprox} votes/booth across ~240 est. booths*).`),
                  h('li', null, h('strong', null, 'Priority action: '), s.action),
                  h('li', null, h('strong', null, 'Core message: '), s.region_message),
                  h('li', null, h('strong', null, 'Proof to collect: '), s.region_proof),
                  h('li', null, h('strong', null, 'Partner & funds: '), `${s.partner} lead · Rs ${s.allocated_cr} Cr baseline scheme pool (verify actual spend).`)
                )
              )
            ),
            h('div', { className: 'flex flex-wrap items-center gap-1.5 pt-1' },
              h('span', { className: 'eyebrow mr-1' }, 'Closest lost seats:'),
              lostTargets.map((t) => h('button', { key: t.ac_no, onClick: () => loadSameSeatDuel(t.ac_no, 0, 1), className: `chip ${seatAId === t.ac_no && seatBId === t.ac_no ? 'active' : ''}` }, `#${t.ac_no} ${t.name} (${t.vote_margin.toLocaleString('en-IN')})`))
            ),
            h('div', { className: 'font-mono text-[10px]', style: { color: 'var(--dim)' } }, '*240 booths/AC is an illustrative Karnataka average — upload exact ECI Form-20 booth CSV for booth-level targets.')
          );
        })()
      ),

      // ==================== CASTE & COMMUNITY BLOC SIMULATOR (TRANSPARENT / EDITABLE) ====================
      h('div', { className: 'panel p-4 md:p-5 space-y-4' },
        h('div', { className: 'flex flex-wrap items-start justify-between gap-3' },
          h('div', null,
            h('div', { className: 'flex items-center gap-2' },
              h('span', { className: 'badge text-white', style: { background: '#d97706' } }, 'NO OFFICIAL ECI CASTE VOTES'),
              h('span', { className: 'eyebrow' }, 'Editable Indian Election Arithmetic')
            ),
            h('h2', { className: 'font-display text-lg font-bold mt-1' }, 'Caste / Community Bloc Vote-Equation Simulator'),
            h('p', { className: 'text-xs mt-0.5 max-w-3xl', style: { color: 'var(--muted)' } },
              'ECI does not publish constituency-level caste voter counts or individual MLA caste declarations (outside SC/ST reserved seats). Enter your own field-survey shares below to feed community arithmetic straight into the Win Probability model above.'
            )
          ),
          h('div', { className: 'flex flex-wrap gap-1.5' },
            h('button', { onClick: loadHypotheticalBlocs, className: 'btn-ghost' }, 'Load Hypothetical Example'),
            h('button', { onClick: () => { setIsHypothetical(false); setBlocs(blankBlocs()); }, className: 'btn-ghost' }, 'Reset Blank'),
            h('button', { onClick: exportBlankCasteSheet, className: 'btn-primary' }, h(Icon, { name: 'download', className: 'w-3.5 h-3.5' }), 'Blank 224 CSV')
          )
        ),

        isHypothetical && h('div', { className: 'p-2.5 rounded border text-xs font-mono', style: { borderColor: '#d97706', background: 'rgba(245,158,11,0.1)', color: '#fbbf24' } },
          'HYPOTHETICAL ILLUSTRATION LOADED — Generic example numbers to demonstrate FPTP coalition math. NOT actual constituency caste data.'
        ),

        h('div', { className: 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-start' },
          h('div', { className: 'xl:col-span-7 overflow-x-auto' },
            h('table', { className: 'data-table' },
              h('thead', null, h('tr', null,
                h('th', null, 'Community Bloc'), h('th', null, 'Share %'), h('th', null, 'Turnout×'),
                h('th', { style: { color: '#f97316' } }, 'A %'), h('th', { style: { color: '#3b82f6' } }, 'B %'), h('th', null, 'Split/Oth')
              )),
              h('tbody', null, blocs.map((b, bi) => {
                const upd = (k, val) => setBlocs((prev) => prev.map((row, i) => i === bi ? Object.assign({}, row, { [k]: val }) : row));
                const sOth = Math.max(0, 100 - (Number(b.suppA) || 0) - (Number(b.suppB) || 0));
                return h('tr', { key: b.name },
                  h('td', { className: 'font-medium whitespace-nowrap' }, b.name),
                  h('td', null, h('input', { type: 'number', min: 0, max: 100, step: 1, value: b.share, onChange: (e) => upd('share', parseFloat(e.target.value) || 0), className: 'ctrl-input w-16 py-1 font-mono' })),
                  h('td', null, h('input', { type: 'number', min: 0.6, max: 1.3, step: 0.05, value: b.turnout, onChange: (e) => upd('turnout', parseFloat(e.target.value) || 1.0), className: 'ctrl-input w-16 py-1 font-mono' })),
                  h('td', null, h('input', { type: 'number', min: 0, max: 100, step: 5, value: b.suppA, onChange: (e) => upd('suppA', parseFloat(e.target.value) || 0), className: 'ctrl-input w-16 py-1 font-mono' })),
                  h('td', null, h('input', { type: 'number', min: 0, max: 100, step: 5, value: b.suppB, onChange: (e) => upd('suppB', parseFloat(e.target.value) || 0), className: 'ctrl-input w-16 py-1 font-mono' })),
                  h('td', { className: 'font-mono text-xs', style: { color: 'var(--muted)' } }, `${sOth.toFixed(0)}%`)
                );
              }))
            ),
            h('div', { className: 'flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono mt-2 px-1', style: { color: casteCalc.totalShare === 100 ? '#10b981' : 'var(--muted)' } },
              h('span', null, `Sum of entered shares: ${casteCalc.totalShare}%${casteCalc.totalShare === 0 ? ' (enter values or click Hypothetical Example)' : casteCalc.totalShare === 100 ? ' ✓' : ' (target 100%)'}`),
              h('span', null, casteCalc.sumW > 0 ? `Net Bloc Margin: ${casteCalc.totA.toFixed(1)}% vs ${casteCalc.totB.toFixed(1)}% (${casteCalc.netDelta >= 0 ? '+' : ''}${casteCalc.netDelta.toFixed(1)} pts)` : 'Inactive until shares > 0')
            )
          ),
          h('div', { className: 'xl:col-span-5 space-y-3' },
            h('div', { className: 'panel-inset p-3' },
              h('div', { className: 'eyebrow mb-1' }, 'Turnout-Weighted Vote Contribution by Bloc'),
              h(EChart, { option: blocBarOpt, height: 215, theme })
            ),
            h('div', { className: 'panel-inset p-3.5 space-y-1.5 text-xs', style: { color: 'var(--text-2)' } },
              h('div', { className: 'eyebrow', style: { color: '#10b981' } }, 'How Caste & FPTP Math Works in Indian Elections'),
              h('ul', { className: 'list-disc pl-4 space-y-1 text-[11.5px] leading-relaxed' },
                h('li', null, h('strong', null, 'Plurality threshold: '), 'In 3-way contests, 36–42% often wins — no single caste dominates most seats alone.'),
                h('li', null, h('strong', null, 'Turnout weighting: '), 'A smaller community with 1.08× turnout beats a larger one at 0.88× (effective weight = share × turnout).'),
                h('li', null, h('strong', null, 'Coalition & split-vote effect: '), 'Umbrella coalitions combine multiple blocs; a strong rebel candidate from the same bloc splits votes and flips seats.'),
                casteCalc.sumW > 0 && casteCalc.topLev && h('li', null, h('strong', null, 'Top swing bloc (current input): '), `${casteCalc.topLev.name} (+10% shift ≈ ${casteCalc.topLev.lev10.toFixed(2)} pts net gain).`)
              )
            )
          )
        )
      ),

      // ==================== 4-PANEL FORENSICS SUITE ====================
      h('div', { className: 'grid grid-cols-1 lg:grid-cols-2 gap-4' },
        h('div', { className: 'panel p-5' },
          h('div', { className: 'eyebrow', style: { color: '#f59e0b' } }, `OLS · r = ${stats.ols.rVal.toFixed(3)} · R² = ${stats.ols.r2.toFixed(3)}`),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Turnout % vs True Margin % (224 Seats)'),
          h(EChart, { option: scatterOpt, height: 245, theme })
        ),
        h('div', { className: 'panel p-5' },
          h('div', { className: 'eyebrow', style: { color: '#3b82f6' } }, 'Concentration vs Competitiveness'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, 'HHI Floor vs True Margin Quadrants'),
          h(EChart, { option: hhiOpt, height: 245, theme })
        ),
        h('div', { className: 'panel p-5' },
          h('div', { className: 'eyebrow', style: { color: '#a855f7' } }, 'Multi-Cornered Vote Splitting'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Top 12 Split-Vote Races'),
          h(EChart, { option: topFragOpt, height: 270, theme })
        ),
        h('div', { className: 'panel p-5' },
          h('div', { className: 'eyebrow', style: { color: '#10b981' } }, '2023 Assembly Seats Inside Each PC'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, '28 Lok Sabha Parliamentary Roll-Up'),
          h(EChart, { option: lsRollupOpt, height: 390, theme })
        )
      ),

      // ==================== FILTER & VIEW CONTROLS ====================
      h('div', { className: 'panel p-3.5 space-y-2.5' },
        h('div', { className: 'flex flex-wrap items-center gap-2' },
          h('input', { value: q, onChange: (e) => { setQ(e.target.value); setShowAll(false); }, placeholder: 'Search MLA, runner-up, nominee, LS PC, district, or AC #...', className: 'ctrl-input flex-1 min-w-[200px]' }),
          h('select', { value: region, onChange: (e) => { setRegion(e.target.value); setShowAll(false); }, className: 'ctrl-select' },
            h('option', { value: '' }, 'All regions'),
            regions.map((rg) => h('option', { key: rg.name, value: rg.name }, rg.name))
          ),
          h('select', { value: pcFilter, onChange: (e) => { setPcFilter(e.target.value); setShowAll(false); }, className: 'ctrl-select' },
            h('option', { value: '' }, 'All 28 LS PCs'),
            pcList.map((p) => h('option', { key: p, value: p }, `${p} LS`))
          ),
          h('select', { value: party, onChange: (e) => { setParty(e.target.value); setShowAll(false); }, className: 'ctrl-select' },
            h('option', { value: '' }, 'All winners'),
            partyList.map((p) => h('option', { key: p, value: p }, p))
          ),
          h('select', { value: sortBy, onChange: (e) => setSortBy(e.target.value), className: 'ctrl-select' },
            [
              ['ac_no', 'Sort: AC #'], ['flip_asc', 'Fewest votes to flip'], ['margin_asc', 'Closest true gap'],
              ['turnout_desc', 'Highest turnout'], ['turnout_asc', 'Lowest turnout'], ['others_desc', 'Highest Others %'],
              ['enp_desc', 'Highest ENP floor'], ['hhi_asc', 'Lowest HHI (most open)'], ['density_desc', 'Highest vote density'], ['odds_desc', 'Highest MC win odds'],
            ].map(([k, lbl]) => h('option', { key: k, value: k }, lbl))
          ),
          h('div', { className: 'seg' },
            [['cards', 'Cards'], ['table', 'Table']].map(([k, lbl]) => h('button', { key: k, onClick: () => setViewMode(k), className: `seg-btn ${viewMode === k ? 'active' : ''}` }, lbl))
          )
        ),
        h('div', { className: 'flex flex-wrap items-center justify-between gap-2' },
          h('div', { className: 'flex flex-wrap gap-1.5' },
            [
              ['all', `All (${seats.length})`], ['photos', `Photos (${stats.wPhotos})`],
              ['sc', `SC (${stats.scCount})`], ['st', `ST (${stats.stCount})`],
              ['tight', `<2.5k (${stats.ultraTight})`], ['tossups', `<5 pts (${stats.tossups})`],
              ['plurality', `<50% (${stats.plurality})`], ['enp', `ENP ≥2.5 (${stats.highEnp})`], ['frag', `Others ≥15% (${stats.frag3})`],
            ].map(([k, lbl]) => h('button', { key: k, onClick: () => { setChip(k); setShowAll(false); }, className: `chip ${chip === k ? 'active' : ''}` }, lbl))
          ),
          h('span', { className: 'font-mono text-[11px]', style: { color: 'var(--muted)' } }, `${visible.length} / ${filtered.length} seats`)
        )
      ),

      // ==================== CARDS OR FORENSIC TABLE ====================
      viewMode === 'cards'
        ? h('div', { className: 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3' },
            visible.map((s) => {
              const wc = partyColor(s.winner_2023, partyColors);
              const rc = partyColor(s.runner_up, partyColors);
              return h('div', { key: s.ac_no, onClick: () => onSelectSeat(s), className: 'panel mla-card p-3.5 border-l-2', style: { borderLeftColor: wc } },
                h('div', { className: 'flex items-start gap-3' },
                  h(Avatar, { photo: s.winner_photo, name: s.winner_name, color: wc }),
                  h('div', { className: 'min-w-0 flex-1' },
                    h('div', { className: 'flex items-center justify-between gap-2' },
                      h('span', { className: 'font-mono text-[10px] font-semibold truncate', style: { color: 'var(--accent)' } }, `#${s.ac_no} ${s.name}${s.reservation !== 'GEN' ? ` (${s.reservation})` : ''}`),
                      h('span', { className: 'badge text-white shrink-0', style: { background: wc } }, s.winner_2023)
                    ),
                    h('div', { className: 'font-display text-sm font-bold truncate mt-0.5' }, s.winner_name || '—'),
                    h('div', { className: 'text-[11px] truncate', style: { color: 'var(--muted)' } }, `vs ${s.runner_up_name || '—'} (${s.runner_up})`)
                  )
                ),
                h('div', { className: 'share-bar mt-2.5' },
                  h('div', { style: { width: `${s.winner_pct || 50}%`, background: wc } }),
                  h('div', { style: { width: `${s.runner_up_pct || 45}%`, background: rc } }),
                  h('div', { style: { width: `${s.others_pct || 5}%`, background: '#64748b' } })
                ),
                h('div', { className: 'grid grid-cols-3 gap-1 text-[10px] font-mono mt-2', style: { color: 'var(--muted)' } },
                  h('span', null, `FLIP ${s._f.votesToFlip.toLocaleString('en-IN')}`),
                  h('span', { className: 'text-center' }, `HHI ${s._f.hhi || '—'}`),
                  h('span', { className: 'text-right' }, `ENP ${s._f.enp != null ? s._f.enp.toFixed(2) : '—'}`)
                ),
                h('div', { className: 'flex items-center justify-between gap-1 mt-2' },
                  h('div', { className: 'flex flex-wrap items-center gap-1 min-w-0' },
                    h('span', { className: 'badge', style: { borderColor: 'var(--border)', color: 'var(--muted)' } }, s.pc_name || s.district),
                    s.reservation !== 'GEN' && h('span', { className: 'badge', style: { color: '#38bdf8', background: 'rgba(56,189,248,0.12)' } }, s.reservation),
                    s.plurality_win && h('span', { className: 'badge', style: { color: '#f59e0b', background: 'rgba(245,158,11,0.1)' } }, '<50%'),
                    s.by_election_lost_2024 && h('span', { className: 'badge', style: { color: '#fb7185', background: 'rgba(244,63,94,0.12)' } }, '2024')
                  ),
                  h('button', { onClick: (e) => { e.stopPropagation(); loadSameSeatDuel(s.ac_no, 0, 1); }, className: 'px-2 py-0.5 rounded font-mono text-[9.5px] border hover:border-orange-500 shrink-0', style: { borderColor: seatAId === s.ac_no && seatBId === s.ac_no ? '#f97316' : 'var(--border)', color: seatAId === s.ac_no && seatBId === s.ac_no ? '#f97316' : 'var(--muted)' } }, 'Duel #1v#2')
                )
              );
            })
          )
        : h('div', { className: 'panel p-4 overflow-x-auto' },
            h('table', { className: 'data-table' },
              h('thead', null, h('tr', null,
                h('th', null, 'AC / Seat'), h('th', null, 'Res'), h('th', null, 'LS PC'), h('th', null, '2023 MLA'),
                h('th', null, 'Turn %'), h('th', null, 'Win %'), h('th', null, 'Gap'), h('th', null, 'Oth %'),
                h('th', null, 'ENP'), h('th', null, 'To Flip'), h('th', null, 'Duel')
              )),
              h('tbody', null, visible.map((s) => h('tr', { key: s.ac_no, className: 'cursor-pointer', onClick: () => onSelectSeat(s) },
                h('td', null, h('strong', null, `#${s.ac_no} ${s.name}`)),
                h('td', { className: 'font-mono text-[10px]' }, s.reservation || 'GEN'),
                h('td', { style: { color: 'var(--muted)' } }, s.pc_name || s.district),
                h('td', null, h('span', { className: 'badge text-white mr-1.5', style: { background: partyColor(s.winner_2023, partyColors) } }, s.winner_2023 === 'Congress' ? 'INC' : s.winner_2023), s.winner_name || '—'),
                h('td', { className: 'font-mono' }, s.turnout_pct != null ? s.turnout_pct.toFixed(1) : '—'),
                h('td', { className: 'font-mono' }, s.winner_pct != null ? s.winner_pct.toFixed(1) : '—'),
                h('td', { className: 'font-mono font-semibold' }, s._f.gap != null ? s._f.gap.toFixed(1) : '—'),
                h('td', { className: 'font-mono text-violet-400' }, s.others_pct != null ? s.others_pct.toFixed(1) : '—'),
                h('td', { className: 'font-mono' }, s._f.enp != null ? s._f.enp.toFixed(2) : '—'),
                h('td', { className: 'font-mono text-orange-400 font-semibold' }, s._f.votesToFlip.toLocaleString('en-IN')),
                h('td', { onClick: (e) => e.stopPropagation() },
                  h('button', { onClick: () => loadSameSeatDuel(s.ac_no, 0, 1), className: 'px-2 py-0.5 rounded font-mono text-[9.5px] border hover:border-orange-500', style: { borderColor: 'var(--border)', color: 'var(--muted)' } }, '#1v#2')
                )
              )))
            )
          ),

      filtered.length > visible.length && h('div', { className: 'flex justify-center pt-1' },
        h('button', { onClick: () => setShowAll(true), className: 'btn-ghost px-5 py-2' }, `Show all ${filtered.length} constituencies`)
      ),

      h('p', { className: 'text-[11px] font-mono text-center pt-2', style: { color: 'var(--dim)' } },
        'Transparency note: ECI does not publish constituency-level caste vote counts or individual MLA caste labels (only SC/ST reservation). Sentiment scores use English/Kannada lexicon matching on collected headlines (scope labeled explicitly). Verify official counts & 2024 by-polls (#83, #185) against ECI.'
      )
    );
  }

  // ==================== 2018 -> 2023 REAL HISTORY & FLIP LEDGER ====================
  function History2018View({ histData, theme, onSelectAc }) {
    const [q, setQ] = useState('');
    const [pathFilter, setPathFilter] = useState('');
    if (!histData) return h('div', { className: 'panel p-10 text-center font-mono text-xs', style: { color: 'var(--muted)' } }, 'Loading verified 2018 → 2023 Assembly transitions...');
    const pColor = (nm) => nm.includes('BJP') ? '#f97316' : nm.includes('Congress') ? '#3b82f6' : nm.includes('JD(S)') ? '#10b981' : '#64748b';
    const sankeyOpt = {
      tooltip: { trigger: 'item', triggerOn: 'mousemove' },
      series: [{
        type: 'sankey',
        emphasis: { focus: 'adjacency' },
        nodeAlign: 'justify',
        lineStyle: { color: 'source', curveness: 0.5, opacity: 0.42 },
        label: { color: theme === 'light' ? '#11161d' : '#f3f6fb', fontSize: 11 },
        data: histData.sankey.nodes.map((n) => ({ name: n.name, itemStyle: { color: pColor(n.name) } })),
        links: histData.sankey.links,
      }],
    };
    const regOpt = {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { top: 0 },
      grid: { left: 8, right: 14, top: 32, bottom: 26, containLabel: true },
      xAxis: { type: 'category', data: histData.regional.map((r) => r.region.replace(' / ', '/')), axisLabel: { fontSize: 10, interval: 0, rotate: 12 } },
      yAxis: { type: 'value' },
      series: [
        { name: '2018 INC', type: 'bar', color: '#93c5fd', data: histData.regional.map((r) => r.inc18) },
        { name: '2023 INC', type: 'bar', color: '#2563eb', data: histData.regional.map((r) => r.inc23) },
        { name: '2018 BJP', type: 'bar', color: '#fdba74', data: histData.regional.map((r) => r.bjp18) },
        { name: '2023 BJP', type: 'bar', color: '#ea580c', data: histData.regional.map((r) => r.bjp23) },
      ],
    };
    const paths = Array.from(new Set(histData.flips.map((f) => `${f.from_2018} → ${f.to_2023}`))).sort();
    const ql = q.trim().toLowerCase();
    const rows = histData.flips.filter((f) => (!pathFilter || `${f.from_2018} → ${f.to_2023}` === pathFilter) && (!ql || f.name.toLowerCase().includes(ql) || f.district.toLowerCase().includes(ql) || String(f.ac_no).includes(ql)));

    return h(React.Fragment, null,
      h('div', { className: 'kpi-strip fade-in' },
        h(KpiCell, { label: '2018 → 2023 Flips', value: `${histData.total_flipped}/224`, sub: `${Math.round(100 * histData.total_flipped / 224)}% turnover`, tone: 'accent' }),
        h(KpiCell, { label: 'Held Same Party', value: `${histData.held}`, sub: '2018 = 2023 winner', tone: 'good' }),
        h(KpiCell, { label: 'Congress Swing', value: `${histData.tally_2023.Congress - histData.tally_2018.Congress > 0 ? '+' : ''}${histData.tally_2023.Congress - histData.tally_2018.Congress}`, sub: `${histData.tally_2018.Congress} → ${histData.tally_2023.Congress}`, tone: 'info' }),
        h(KpiCell, { label: 'BJP Swing', value: `${histData.tally_2023.BJP - histData.tally_2018.BJP}`, sub: `${histData.tally_2018.BJP} → ${histData.tally_2023.BJP}`, tone: 'bad' }),
        h(KpiCell, { label: 'JD(S) Swing', value: `${histData.tally_2023['JD(S)'] - histData.tally_2018['JD(S)']}`, sub: `${histData.tally_2018['JD(S)']} → ${histData.tally_2023['JD(S)']}`, tone: 'warn' })
      ),
      h('div', { className: 'grid grid-cols-1 xl:grid-cols-12 gap-4' },
        h('div', { className: 'xl:col-span-6 panel p-5' },
          h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Real Seat Transition Flow · Wikipedia 2018 vs 2023'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, '2018 → 2023 Seat Flow (Sankey)'),
          h(EChart, { option: sankeyOpt, height: 310, theme })
        ),
        h('div', { className: 'xl:col-span-6 panel p-5' },
          h('div', { className: 'eyebrow', style: { color: '#3b82f6' } }, 'Regional Anti-Incumbency Shift'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, '2018 vs 2023 Seats by Region'),
          h(EChart, { option: regOpt, height: 310, theme })
        )
      ),
      h('div', { className: 'panel p-5 overflow-x-auto' },
        h('div', { className: 'flex flex-wrap items-center justify-between gap-2 mb-3' },
          h('h3', { className: 'font-display text-base font-bold' }, `Seat-Level Transition Matrix (224 Total)`),
          h('span', { className: 'font-mono text-[10.5px]', style: { color: 'var(--muted)' } }, 'Rows: 2018 winner · Columns: 2023 winner')
        ),
        h('table', { className: 'data-table' },
          h('thead', null, h('tr', null, h('th', null, '2018 Winner'), h('th', null, '→ BJP'), h('th', null, '→ Congress'), h('th', null, '→ JD(S)'), h('th', null, '→ Other'))),
          h('tbody', null, histData.matrix.map((m) => h('tr', { key: m.from },
            h('td', { className: 'font-bold' }, m.from),
            h('td', { className: 'font-mono' }, m.BJP),
            h('td', { className: 'font-mono' }, m.Congress),
            h('td', { className: 'font-mono' }, m['JD(S)']),
            h('td', { className: 'font-mono' }, m.Other)
          )))
        )
      ),
      h('div', { className: 'panel p-5 space-y-3 overflow-x-auto' },
        h('div', { className: 'flex flex-wrap items-center justify-between gap-2' },
          h('h3', { className: 'font-display text-base font-bold' }, `All ${rows.length} Flipped Constituencies (2018 → 2023)`),
          h('div', { className: 'flex flex-wrap gap-2' },
            h('select', { value: pathFilter, onChange: (e) => setPathFilter(e.target.value), className: 'ctrl-select' },
              h('option', { value: '' }, 'All transitions'),
              paths.map((p) => h('option', { key: p, value: p }, p))
            ),
            h('input', { value: q, onChange: (e) => setQ(e.target.value), placeholder: 'Filter flipped seat...', className: 'ctrl-input w-44' })
          )
        ),
        h('table', { className: 'data-table' },
          h('thead', null, h('tr', null, h('th', null, 'AC / Seat'), h('th', null, 'Region'), h('th', null, 'Transition'), h('th', null, '2018 Winner'), h('th', null, '18 Margin'), h('th', null, '23 Margin'))),
          h('tbody', null, rows.map((f) => h('tr', { key: f.ac_no, className: 'cursor-pointer', onClick: () => onSelectAc(f.ac_no) },
            h('td', null, h('strong', null, `#${f.ac_no} ${f.name}`), h('span', { className: 'ml-1.5 text-[11px]', style: { color: 'var(--muted)' } }, f.district)),
            h('td', { style: { color: 'var(--muted)' } }, f.region),
            h('td', { className: 'font-mono text-xs font-semibold text-amber-400' }, `${f.from_2018} → ${f.to_2023}`),
            h('td', null, f.winner_2018_name || '—'),
            h('td', { className: 'font-mono' }, f.margin_pct_2018 != null ? `${f.margin_pct_2018.toFixed(1)}%` : '—'),
            h('td', { className: 'font-mono text-emerald-400' }, `${f.margin_pct_2023.toFixed(1)}%`)
          )))
        )
      )
    );
  }

  // ==================== SQLITE FIELD OPS & CSV UPLOAD HUB ====================
  function FieldOpsHubView({ seats, fieldData, reloadFieldNotes, onRefreshWarRoom }) {
    const [acNo, setAcNo] = useState(173);
    const [status, setStatus] = useState('Ground Team Active');
    const [readiness, setReadiness] = useState(6);
    const [boothCov, setBoothCov] = useState(40);
    const [casteNote, setCasteNote] = useState('');
    const [owner, setOwner] = useState('');
    const [notes, setNotes] = useState('');
    const [saveMsg, setSaveMsg] = useState('');

    const [dataset, setDataset] = useState('constituency_budgets');
    const [uploadMsg, setUploadMsg] = useState('');
    const [previewRows, setPreviewRows] = useState([]);
    const [compData, setCompData] = useState(null);

    useEffect(() => {
      fetch('/api/data-completeness').then((r) => r.json()).then(setCompData).catch(() => {});
    }, [fieldData, uploadMsg]);

    // Pre-fill existing saved SQLite field note when changing constituency
    useEffect(() => {
      const existing = ((fieldData && fieldData.items) || []).find((x) => x.ac_no === acNo);
      if (existing) {
        setStatus(existing.status || 'Scouting');
        setReadiness(existing.readiness != null ? existing.readiness : 5);
        setBoothCov(existing.booth_cov_pct != null ? existing.booth_cov_pct : 0);
        setCasteNote(existing.caste_note || '');
        setOwner(existing.owner || '');
        setNotes(existing.notes || '');
      } else {
        setStatus('Scouting');
        setReadiness(5);
        setBoothCov(0);
        setCasteNote('');
        setOwner('');
        setNotes('');
      }
      setSaveMsg('');
    }, [acNo, fieldData]);

    const saveNote = () => {
      setSaveMsg('Saving to SQLite...');
      fetch('/api/field-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ac_no: acNo, status, readiness, booth_cov_pct: boothCov, caste_note: casteNote, owner, notes }),
      })
        .then((r) => r.json())
        .then((d) => {
          setSaveMsg(d.ok ? `Saved AC #${d.ac_no} (${d.updated_at})` : `Error: ${d.error}`);
          if (d.ok) reloadFieldNotes();
        })
        .catch(() => setSaveMsg('Network error'));
    };

    const handleFile = (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        setUploadMsg('Validating schema...');
        fetch('/api/data/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataset, csv_text: String(reader.result || '') }),
        })
          .then((r) => r.json())
          .then((d) => {
            if (d.ok) {
              setUploadMsg(`✓ Loaded ${d.rows} rows into ${d.saved_as}`);
              setPreviewRows(d.preview || []);
              onRefreshWarRoom();
            } else {
              setUploadMsg(`✗ ${d.error}`);
              setPreviewRows([]);
            }
          })
          .catch(() => setUploadMsg('✗ Upload failed'));
      };
      reader.readAsText(file);
    };

    const items = (fieldData && fieldData.items) || [];
    const seatLookup = new Map(seats.map((s) => [s.ac_no, s]));

    return h(React.Fragment, null,
      h('div', { className: 'kpi-strip fade-in' },
        h(KpiCell, { label: 'Seats Logged', value: `${items.length}/224`, sub: 'Persisted in SQLite WAL', tone: 'accent' }),
        h(KpiCell, { label: 'Avg Readiness', value: `${fieldData ? fieldData.avg_readiness : 0}/10`, sub: 'Ground team score', tone: 'info' }),
        h(KpiCell, { label: 'Avg Booth Coverage', value: `${fieldData ? fieldData.avg_booth_cov : 0}%`, sub: 'Across logged ACs', tone: 'good' }),
        h(KpiCell, { label: 'Datasets Ready', value: compData ? `${compData.ready_count}/${compData.total}` : '—', sub: 'Upload gaps below' })
      ),
      compData && h('div', { className: 'panel p-4' },
        h('div', { className: 'eyebrow mb-2.5', style: { color: '#10b981' } }, 'Data Completeness Ledger — Every Filled vs Blank Slot'),
        h('div', { className: 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2' },
          compData.items.map((it) => h('div', { key: it.key, className: 'panel-inset p-2.5 flex items-start justify-between gap-2 text-xs' },
            h('div', { className: 'min-w-0' },
              h('div', { className: 'font-semibold truncate' }, it.label),
              h('div', { className: 'font-mono text-[10px] mt-0.5', style: { color: 'var(--muted)' } }, `${it.coverage} · ${it.source}`)
            ),
            h('span', { className: 'badge text-white shrink-0', style: { background: it.ready ? '#10b981' : '#d97706' } }, it.ready ? 'READY' : 'BLANK')
          ))
        )
      ),
      h('div', { className: 'grid grid-cols-1 xl:grid-cols-12 gap-4' },
        h('div', { className: 'xl:col-span-6 panel p-5 space-y-3' },
          h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'SQLite-Backed Campaign Tracker (Persistent)'),
          h('h3', { className: 'font-display text-base font-bold' }, 'Log Constituency Field Note & Booth Readiness'),
          h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' },
            h('select', { value: acNo, onChange: (e) => setAcNo(parseInt(e.target.value, 10)), className: 'ctrl-select sm:col-span-2' },
              seats.map((s) => h('option', { key: s.ac_no, value: s.ac_no }, `#${s.ac_no} ${s.name} (${s.district})`))
            ),
            h('select', { value: status, onChange: (e) => setStatus(e.target.value), className: 'ctrl-select' },
              ['Unassigned', 'Scouting', 'Ground Team Active', 'Candidate Finalized', 'Lock / Defend'].map((st) => h('option', { key: st, value: st }, st))
            ),
            h('input', { value: owner, onChange: (e) => setOwner(e.target.value), placeholder: 'Coordinator / Owner name', className: 'ctrl-input' }),
            h('div', null,
              h('div', { className: 'flex justify-between text-[11px] font-mono mb-1' }, h('span', { style: { color: 'var(--muted)' } }, 'Readiness'), h('span', { className: 'font-bold text-orange-400' }, `${readiness}/10`)),
              h('input', { type: 'range', className: 'desk-range', min: 1, max: 10, value: readiness, onChange: (e) => setReadiness(parseInt(e.target.value, 10)) })
            ),
            h('div', null,
              h('div', { className: 'flex justify-between text-[11px] font-mono mb-1' }, h('span', { style: { color: 'var(--muted)' } }, 'Booth Cov %'), h('span', { className: 'font-bold text-emerald-400' }, `${boothCov}%`)),
              h('input', { type: 'range', className: 'desk-range', min: 0, max: 100, step: 5, value: boothCov, onChange: (e) => setBoothCov(parseInt(e.target.value, 10)) })
            ),
            h('input', { value: casteNote, onChange: (e) => setCasteNote(e.target.value), placeholder: 'Verified field community / bloc notes', className: 'ctrl-input sm:col-span-2' }),
            h('textarea', { value: notes, onChange: (e) => setNotes(e.target.value), rows: 3, placeholder: 'Local issues, rebel risks, candidate feedback, booth gaps...', className: 'ctrl-input sm:col-span-2' })
          ),
          h('div', { className: 'flex items-center justify-between gap-2' },
            h('button', { onClick: saveNote, className: 'btn-primary' }, 'Save to SQLite'),
            saveMsg && h('span', { className: 'font-mono text-[11px] text-emerald-400' }, saveMsg)
          )
        ),
        h('div', { className: 'xl:col-span-6 panel p-5 space-y-3' },
          h('div', { className: 'eyebrow', style: { color: '#3b82f6' } }, 'Live Schema-Validated CSV Ingestion'),
          h('h3', { className: 'font-display text-base font-bold' }, 'Upload Official ECI / Budget / Demographic CSV'),
          h('select', { value: dataset, onChange: (e) => setDataset(e.target.value), className: 'ctrl-select w-full' },
            h('option', { value: 'constituency_budgets' }, 'constituency_budgets.csv (requires: ac_no, mlalad_allocated_cr, special_grant_cr, spent_cr)'),
            h('option', { value: 'demographics' }, 'demographics.csv (requires: ac_no + any verified bloc columns)'),
            h('option', { value: 'results' }, 'results.csv (requires: ac_no, party, votes)')
          ),
          h('label', { className: 'block p-6 rounded-lg border-2 border-dashed text-center cursor-pointer transition hover:border-orange-500', style: { borderColor: 'var(--border-strong)', background: 'var(--surface-2)' } },
            h('input', { type: 'file', accept: '.csv,text/csv', onChange: handleFile, className: 'hidden' }),
            h('div', { className: 'font-display text-sm font-bold' }, 'Click to select a CSV file'),
            h('div', { className: 'text-[11px] font-mono mt-1', style: { color: 'var(--muted)' } }, 'Validates required columns, saves to core/, clears TTL cache immediately')
          ),
          uploadMsg && h('div', { className: `font-mono text-xs ${uploadMsg.startsWith('✓') ? 'text-emerald-400' : 'text-rose-400'}` }, uploadMsg),
          previewRows.length > 0 && h('div', { className: 'overflow-x-auto max-h-40' },
            h('table', { className: 'data-table' },
              h('thead', null, h('tr', null, Object.keys(previewRows[0]).map((c) => h('th', { key: c }, c)))),
              h('tbody', null, previewRows.map((r, i) => h('tr', { key: i }, Object.keys(previewRows[0]).map((c) => h('td', { key: c, className: 'font-mono text-[11px]' }, String(r[c]))))))
            )
          )
        )
      ),
      h('div', { className: 'panel p-5 overflow-x-auto' },
        h('h3', { className: 'font-display text-base font-bold mb-3' }, `Saved Constituency Field Records (${items.length})`),
        items.length === 0
          ? h('div', { className: 'text-xs font-mono py-4', style: { color: 'var(--muted)' } }, 'No field notes saved yet. Use the form above to record your first constituency update.')
          : h('table', { className: 'data-table' },
              h('thead', null, h('tr', null, h('th', null, 'Seat'), h('th', null, 'Status'), h('th', null, 'Ready'), h('th', null, 'Booth %'), h('th', null, 'Owner'), h('th', null, 'Notes'), h('th', null, 'Updated'))),
              h('tbody', null, items.map((it) => {
                const s = seatLookup.get(it.ac_no);
                return h('tr', { key: it.ac_no },
                  h('td', null, h('strong', null, `#${it.ac_no} ${s ? s.name : ''}`)),
                  h('td', null, h('span', { className: 'badge', style: { borderColor: 'var(--border-strong)', color: 'var(--text-2)' } }, it.status)),
                  h('td', { className: 'font-mono text-orange-400 font-semibold' }, `${it.readiness}/10`),
                  h('td', { className: 'font-mono text-emerald-400' }, `${it.booth_cov_pct}%`),
                  h('td', null, it.owner || '—'),
                  h('td', { className: 'text-xs max-w-xs truncate', style: { color: 'var(--muted)' }, title: it.notes }, it.notes || it.caste_note || '—'),
                  h('td', { className: 'font-mono text-[10px]', style: { color: 'var(--dim)' } }, it.updated_at)
                );
              }))
            )
      )
    );
  }

  // ==================== EXECUTIVE BRIEFING DECK (PRINT / PDF) ====================
  function BriefingDeckView({ briefData }) {
    if (!briefData) return h('div', { className: 'panel p-10 text-center font-mono text-xs', style: { color: 'var(--muted)' } }, 'Compiling executive war-room briefing...');
    const downloadHtml = () => {
      const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
      const rows = briefData.top_targets.map((t) => `<tr><td>#${esc(t.ac_no)} ${esc(t.name)}</td><td>${esc(t.district)}</td><td>${esc(t.winner)}</td><td>${esc(t.vote_margin)}</td><td>${esc(t.margin_pct)}%</td><td>${esc(t.partner)}</td></tr>`).join('');
      const bullets = briefData.briefing_bullets.map((b) => `<li>${esc(b)}</li>`).join('');
      const heads = briefData.top_headlines.map((n) => `<li><a href="${esc(n.url)}" rel="noreferrer">${esc(n.title)}</a> (${esc(n.publisher)})</li>`).join('');
      const html = `<!doctype html><html><head><meta charset="utf-8"/><title>Karnataka 2028 Briefing</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:920px;margin:28px auto;color:#111;line-height:1.45}h1{margin:4px 0}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #d4d4d8;padding:6px 8px;text-align:left;font-size:12px}th{background:#f4f4f5}.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:14px 0}.card{border:1px solid #d4d4d8;padding:10px;border-radius:6px}.v{font-size:22px;font-weight:700}</style></head><body><div>KARNATAKA 2028 ELECTION DESK · ${briefData.generated_at}</div><h1>Alliance Path to 113 Seats</h1><p>Scenario: ${briefData.swing > 0 ? '+' : ''}${briefData.swing} pts · ${briefData.adjust_by ? '2024 By-Poll Adjusted' : '2023 Base'}</p><div class="grid"><div class="card"><div>Baseline</div><div class="v">${briefData.base_seats}</div></div><div class="card"><div>Projected</div><div class="v">${briefData.projected_seats}</div></div><div class="card"><div>P(113+)</div><div class="v">${briefData.p_majority}%</div></div><div class="card"><div>18→23 Flips</div><div class="v">${briefData.flips_2018_2023}</div></div><div class="card"><div>Media Heat</div><div class="v">${briefData.news_heat}/100</div></div></div><h3>Situation Brief</h3><ul>${bullets}</ul><h3>Top 10 Flip Targets</h3><table><thead><tr><th>Seat</th><th>District</th><th>Holder</th><th>Vote Gap</th><th>Top-2 %</th><th>Partner</th></tr></thead><tbody>${rows}</tbody></table><h3>Latest Source-Linked Headlines</h3><ul>${heads}</ul></body></html>`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      a.download = 'karnataka_2028_executive_briefing.html';
      a.click();
    };
    return h('div', { className: 'space-y-4 fade-in' },
      h('div', { className: 'panel p-5 flex flex-wrap items-center justify-between gap-3 no-print' },
        h('div', null,
          h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Presentation-Ready One-Pager · Print to PDF or Share HTML'),
          h('h2', { className: 'font-display text-lg font-bold' }, 'Executive War-Room Briefing Deck')
        ),
        h('div', { className: 'flex gap-2' },
          h('button', { onClick: downloadHtml, className: 'btn-ghost' }, 'Download HTML'),
          h('button', { onClick: () => window.print(), className: 'btn-primary' }, 'Print / Save as PDF')
        )
      ),
      h('div', { className: 'panel p-6 md:p-8 space-y-5' },
        h('div', { className: 'flex flex-wrap items-end justify-between gap-2 pb-4 border-b', style: { borderColor: 'var(--border-strong)' } },
          h('div', null,
            h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Karnataka 2028 Assembly · Confidential Strategy Brief'),
            h('h1', { className: 'font-display text-2xl md:text-3xl font-bold mt-1' }, 'Alliance Path to 113 Seats — Live Snapshot')
          ),
          h('div', { className: 'font-mono text-xs text-right', style: { color: 'var(--muted)' } },
            h('div', null, `Generated: ${briefData.generated_at}`),
            h('div', null, `Scenario: ${briefData.swing > 0 ? '+' : ''}${briefData.swing} pts · ${briefData.adjust_by ? '2024 By-Poll Adj.' : '2023 Base'}`)
          )
        ),
        h('div', { className: 'kpi-strip' },
          h(KpiCell, { label: 'Baseline', value: `${briefData.base_seats}`, sub: `${briefData.need_seats} short of 113` }),
          h(KpiCell, { label: 'Projected', value: `${briefData.projected_seats}`, sub: `${briefData.gains} gains · ${briefData.losses} risk`, tone: briefData.projected_seats >= 113 ? 'good' : 'accent' }),
          h(KpiCell, { label: 'P(Majority 113+)', value: `${briefData.p_majority}%`, sub: `Swing to 113: ${briefData.req_swing} pts`, tone: briefData.p_majority >= 50 ? 'good' : 'warn' }),
          h(KpiCell, { label: '2018→2023 Flips', value: `${briefData.flips_2018_2023}`, sub: 'Volatile battlegrounds', tone: 'info' }),
          h(KpiCell, { label: 'Media Heat / Notes', value: `${briefData.news_heat}/100`, sub: `${briefData.field_notes_logged} field logs` })
        ),
        h('div', { className: 'grid grid-cols-1 lg:grid-cols-2 gap-4' },
          h('div', { className: 'panel-inset p-4 space-y-2' },
            h('div', { className: 'eyebrow', style: { color: '#10b981' } }, 'Live Media Situation Brief'),
            h('ul', { className: 'list-disc pl-4 space-y-1.5 text-xs leading-relaxed', style: { color: 'var(--text-2)' } },
              briefData.briefing_bullets.map((b, i) => h('li', { key: i }, b))
            )
          ),
          h('div', { className: 'panel-inset p-4 space-y-2' },
            h('div', { className: 'eyebrow', style: { color: '#3b82f6' } }, 'Latest Source-Linked Headlines'),
            h('ul', { className: 'space-y-1.5 text-xs' },
              briefData.top_headlines.map((n, i) => h('li', { key: i }, h('a', { href: n.url, target: '_blank', rel: 'noreferrer', className: 'text-blue-400 hover:underline' }, n.title), h('span', { className: 'font-mono text-[10px] ml-1.5', style: { color: 'var(--muted)' } }, `(${n.publisher})`)))
            )
          )
        ),
        h('div', null,
          h('div', { className: 'eyebrow mb-2', style: { color: 'var(--accent)' } }, 'Top 10 Closest Opposition Flip Targets'),
          h('table', { className: 'data-table' },
            h('thead', null, h('tr', null, h('th', null, 'AC / Seat'), h('th', null, 'District'), h('th', null, 'Holder'), h('th', null, 'Vote Gap'), h('th', null, 'Top-2 %'), h('th', null, 'Partner'))),
            h('tbody', null, briefData.top_targets.map((t) => h('tr', { key: t.ac_no },
              h('td', null, h('strong', null, `#${t.ac_no} ${t.name}`)),
              h('td', null, t.district),
              h('td', null, t.winner),
              h('td', { className: 'font-mono' }, t.vote_margin.toLocaleString('en-IN')),
              h('td', { className: 'font-mono text-orange-400 font-semibold' }, `${t.margin_pct}%`),
              h('td', null, t.partner)
            )))
          )
        ),
        h('div', { className: 'font-mono text-[10px] pt-2 border-t', style: { borderColor: 'var(--border)', color: 'var(--dim)' } },
          'Sources: 2018 & 2023 Assembly results (Wikipedia), 224 AC polygons (HindustanTimesLabs/ECI), live RSS pool. Verify final official figures, Form-26 affidavits, and spending against ECI before publication.'
        )
      )
    );
  }

  // ==================== EMPIRICAL 2018 -> 2023 CALIBRATION LAB ====================
  function EmpiricalLabView({ calData, theme, onSelectAc, onApplyToBayes }) {
    if (!calData) return h('div', { className: 'panel p-10 text-center font-mono text-xs', style: { color: 'var(--muted)' } }, 'Running ANOVA variance decomposition, IRLS logistic regression & LORO CV...');
    const vc = calData.variance_components;
    const lg = calData.logistic;
    const retOpt = {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { top: 0 },
      grid: { left: 8, right: 16, top: 32, bottom: 20, containLabel: true },
      xAxis: { type: 'category', data: calData.retention.map((r) => `${r.party} (${r.seats_2018})`) },
      yAxis: { type: 'value', max: 100, name: 'Retention %' },
      series: [{
        name: 'Held in 2023 %', type: 'bar', barWidth: 42,
        label: { show: true, position: 'top', formatter: '{c}%', fontSize: 11 },
        data: calData.retention.map((r) => ({ value: r.retention_pct, itemStyle: { color: r.party === 'BJP' ? '#f97316' : r.party === 'Congress' ? '#3b82f6' : '#10b981' } })),
      }],
    };
    const rocOpt = {
      tooltip: { trigger: 'item', formatter: (pt) => `FPR: ${pt.value[0]} · TPR: ${pt.value[1]}` },
      legend: { top: 0 },
      grid: { left: 8, right: 16, top: 32, bottom: 28, containLabel: true },
      xAxis: { type: 'value', min: 0, max: 1, name: 'False Positive Rate', nameLocation: 'middle', nameGap: 20 },
      yAxis: { type: 'value', min: 0, max: 1, name: 'True Positive Rate' },
      series: [
        { name: `LORO CV ROC (AUC=${lg.loro_auc})`, type: 'line', smooth: false, showSymbol: false, color: '#f97316', lineStyle: { width: 2.5 }, areaStyle: { opacity: 0.14 }, data: lg.roc_curve },
        { name: 'Random (0.50)', type: 'line', showSymbol: false, color: '#64748b', lineStyle: { type: 'dashed', width: 1.5 }, data: [[0, 0], [1, 1]] },
      ],
    };
    const regOpt = {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { top: 0 },
      grid: { left: 8, right: 16, top: 32, bottom: 26, containLabel: true },
      xAxis: { type: 'category', data: calData.regional.map((r) => r.region.replace(' / ', '/')), axisLabel: { fontSize: 10, interval: 0, rotate: 12 } },
      yAxis: [{ type: 'value', name: 'Mean Δ (pts)' }, { type: 'value', name: 'SD (pts)' }],
      series: [
        { name: 'Mean Swing (pts)', type: 'bar', yAxisIndex: 0, data: calData.regional.map((r) => ({ value: r.mean_alliance_swing, itemStyle: { color: r.mean_alliance_swing >= 0 ? '#10b981' : '#f43f5e' } })) },
        { name: 'Within-Region SD', type: 'line', yAxisIndex: 1, symbolSize: 8, color: '#3b82f6', data: calData.regional.map((r) => r.sd_alliance_swing) },
      ],
    };
    return h(React.Fragment, null,
      h('div', { className: 'panel p-5 fade-in flex flex-wrap items-center justify-between gap-3' },
        h('div', null,
          h('div', { className: 'eyebrow', style: { color: 'var(--accent)' } }, 'Real 2018 → 2023 Empirical Fit · ANOVA Variance Components · IRLS L2-Logistic · LORO CV'),
          h('h2', { className: 'font-display text-xl font-bold mt-0.5' }, 'Empirical Model Calibration Lab'),
          h('p', { className: 'text-xs mt-1 max-w-3xl', style: { color: 'var(--muted)' } }, calData.note)
        ),
        h('button', { onClick: () => onApplyToBayes(vc.recommended_rho), className: 'btn-primary' }, `Apply Empirical ρ=${vc.recommended_rho} to Bayes →`)
      ),
      h('div', { className: 'kpi-strip' },
        h(KpiCell, { label: 'Paired Seats', value: `${calData.n_paired}`, sub: `Mean Δ: ${vc.mean_alliance_swing_pts} pts` }),
        h(KpiCell, { label: 'σ_region / σ_seat', value: `${vc.sigma_region_pts} / ${vc.sigma_seat_pts}`, sub: 'ANOVA pts (vs 2.4 / 3.0 default)', tone: 'accent' }),
        h(KpiCell, { label: 'ICC (Regional Share)', value: `${vc.icc}`, sub: `${Math.round((1 - vc.icc) * 100)}% variance is local`, tone: 'info' }),
        h(KpiCell, { label: 'Seat Elasticity', value: `${vc.elasticity_seats_per_pt}`, sub: 'Seats flipped / 1-pt swing', tone: 'good' }),
        h(KpiCell, { label: 'LORO AUC / Acc', value: `${lg.loro_auc}`, sub: `${lg.loro_acc_pct}% acc · BSS ${lg.brier_skill_score}`, tone: 'warn' })
      ),
      h('div', { className: 'grid grid-cols-1 lg:grid-cols-3 gap-4' },
        h('div', { className: 'panel p-5' },
          h('div', { className: 'eyebrow' }, 'Incumbency Reality (2018 → 2023)'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Party Seat Retention Rate'),
          h(EChart, { option: retOpt, height: 245, theme })
        ),
        h('div', { className: 'panel p-5' },
          h('div', { className: 'eyebrow' }, 'Strict Out-of-Sample Evaluation'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Leave-One-Region-Out ROC Curve'),
          h(EChart, { option: rocOpt, height: 245, theme })
        ),
        h('div', { className: 'panel p-5' },
          h('div', { className: 'eyebrow' }, 'Heteroskedasticity Across Regions'),
          h('h3', { className: 'font-display text-base font-bold mb-2' }, 'Mean Swing & SD by Region'),
          h(EChart, { option: regOpt, height: 245, theme })
        )
      ),
      h('div', { className: 'grid grid-cols-1 lg:grid-cols-12 gap-4' },
        h('div', { className: 'lg:col-span-7 panel p-5 overflow-x-auto' },
          h('div', { className: 'eyebrow mb-1', style: { color: '#3b82f6' } }, 'Pure NumPy IRLS (Newton-Raphson, L2 = 1.0)'),
          h('h3', { className: 'font-display text-base font-bold mb-3' }, '2018 → 2023 Logistic Coefficients & Odds Ratios'),
          h('table', { className: 'data-table' },
            h('thead', null, h('tr', null, h('th', null, 'Feature'), h('th', null, 'β'), h('th', null, 'SE'), h('th', null, 'z-stat'), h('th', null, 'Odds Ratio'), h('th', null, 'p<0.05'))),
            h('tbody', null, lg.coefs.map((c) => h('tr', { key: c.key },
              h('td', { className: 'font-medium' }, c.feature),
              h('td', { className: 'font-mono' }, c.beta.toFixed(4)),
              h('td', { className: 'font-mono', style: { color: 'var(--muted)' } }, c.se.toFixed(4)),
              h('td', { className: 'font-mono font-semibold' }, c.z_stat.toFixed(2)),
              h('td', { className: 'font-mono text-orange-400' }, c.odds_ratio.toFixed(3)),
              h('td', null, c.significant ? h('span', { className: 'badge text-white', style: { background: '#10b981' } }, 'SIG') : h('span', { className: 'badge', style: { borderColor: 'var(--border)', color: 'var(--dim)' } }, 'NS'))
            )))
          )
        ),
        h('div', { className: 'lg:col-span-5 panel p-5 overflow-x-auto' },
          h('div', { className: 'eyebrow mb-1' }, `Global Brier ${lg.loro_brier} vs Baseline ${lg.baseline_brier}`),
          h('h3', { className: 'font-display text-base font-bold mb-3' }, 'Per-Region LORO CV Folds'),
          h('table', { className: 'data-table' },
            h('thead', null, h('tr', null, h('th', null, 'Held-Out Region'), h('th', null, 'n'), h('th', null, 'Acc %'), h('th', null, 'Brier'))),
            h('tbody', null, lg.folds.map((f) => h('tr', { key: f.region },
              h('td', { className: 'font-medium' }, f.region),
              h('td', { className: 'font-mono' }, f.n),
              h('td', { className: 'font-mono text-emerald-400' }, `${f.acc_pct}%`),
              h('td', { className: 'font-mono', style: { color: 'var(--muted)' } }, f.brier.toFixed(4))
            )))
          )
        )
      ),
      h('div', { className: 'panel p-5 overflow-x-auto' },
        h('div', { className: 'eyebrow mb-1', style: { color: 'var(--accent)' } }, 'Defections, Candidate Churn & Local Waves'),
        h('h3', { className: 'font-display text-base font-bold mb-3' }, 'Biggest 2018 → 2023 Constituency Swing Outliers'),
        h('table', { className: 'data-table' },
          h('thead', null, h('tr', null, h('th', null, 'AC / Seat'), h('th', null, 'Region'), h('th', null, '2018 → 2023'), h('th', null, '18 %'), h('th', null, '23 %'), h('th', null, 'Swing (pts)'), h('th', null, 'MLA Changed'))),
          h('tbody', null, calData.outliers.map((o) => h('tr', { key: o.ac_no, className: 'cursor-pointer', onClick: () => onSelectAc(o.ac_no) },
            h('td', null, h('strong', null, `#${o.ac_no} ${o.constituency}`)),
            h('td', { style: { color: 'var(--muted)' } }, o.region),
            h('td', { className: 'font-mono text-xs' }, `${o.winner_2018} → ${o.winner_2023}`),
            h('td', { className: 'font-mono' }, `${o.margin_2018}%`),
            h('td', { className: 'font-mono' }, `${o.margin_2023}%`),
            h('td', { className: `font-mono font-bold ${o.alliance_swing >= 0 ? 'text-emerald-400' : 'text-rose-400'}` }, `${o.alliance_swing > 0 ? '+' : ''}${o.alliance_swing}`),
            h('td', { className: 'font-mono text-xs' }, o.candidate_changed ? 'YES' : 'NO')
          )))
        )
      )
    );
  }

  ReactDOM.createRoot(document.getElementById('root')).render(h(App));
})();
