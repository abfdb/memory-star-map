(function () {
  'use strict';

  const DATA = window.__KG_DATA__;
  if (!DATA) {
    document.body.innerHTML = '<div style="padding:32px;color:#fff">原型数据没有加载成功。</div>';
    return;
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const DESIGN_DIRECTION = window.__MG_DIRECTION__ || '';
  const FONT = window.__MG_FONT__ || '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif';
  const MONO = window.__MG_MONO__ || '"Cascadia Code", "SFMono-Regular", Consolas, monospace';
  const PROJECT_LABELS_NAKED = window.__MG_LABEL_STYLE__ === 'naked' || DESIGN_DIRECTION === 'observatory';
  const PROJECT_LABEL_META_VISIBLE = window.__MG_LABEL_META__ !== 'hidden';
  const STARFIELD_STRENGTH = (() => {
    const value = Number(window.__MG_STARFIELD__);
    return Number.isFinite(value) ? clamp(value, 0.2, 1.8) : 1;
  })();
  const VOLUMETRIC_MODULE = window.MemoryGalaxyVolume || null;
  const VOLUMETRIC_MATH = VOLUMETRIC_MODULE && VOLUMETRIC_MODULE.math ? VOLUMETRIC_MODULE.math : null;
  const VOLUMETRIC_3D = Boolean(window.__MG_VOLUMETRIC_3D__) && Boolean(VOLUMETRIC_MATH);
  const DSH_EMBEDDED = new URLSearchParams(window.location.search).has('embed');
  const STARFIELD_LOOK = window.MemoryStarfieldLook || null;
  const STARFIELD_CANVAS = window.MemoryStarfieldCanvas || null;
  const C_STARFIELD = Boolean(VOLUMETRIC_3D && STARFIELD_LOOK && STARFIELD_CANVAS);
  const VOLUME_CAMERA_DISTANCE = VOLUMETRIC_MODULE && Number.isFinite(Number(VOLUMETRIC_MODULE.CAMERA_DISTANCE))
    ? Number(VOLUMETRIC_MODULE.CAMERA_DISTANCE)
    : 2.4;
  const REDUCED_MOTION_QUERY = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let reducedMotion = Boolean(REDUCED_MOTION_QUERY && REDUCED_MOTION_QUERY.matches);

  const ICONS = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.2 4.2"></path></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="4"></circle><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"></path></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 15.3A8.3 8.3 0 0 1 8.7 3.8 8.4 8.4 0 1 0 20.2 15.3Z"></path></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.2V4.8h5.4"></path><path d="M5.2 5.8a7.6 7.6 0 1 1-1 8.5"></path></svg>',
  };

  const sessionByIndex = new Map(DATA.sessions.map((session) => [session.index, session]));
  const docById = DATA.docs;

  let groupById = new Map();
  let activeGroups = [];
  let groupStarsMap = new Map();
  let groupStarSetMap = new Map();
  let galaxyPairMap = new Map();
  let edgeStatsByGroup = new Map();
  let galaxyLinks = [];
  let linksByGroup = new Map();
  let docsByGroup = new Map();
  let timeView = {
    active: false,
    sessionIndexes: new Set(),
    docIds: new Set(),
    starIds: new Set(),
    edges: [],
    sessionCount: DATA.sessions.length,
    docCount: DATA.docs.length,
    starCount: DATA.stars.length,
  };
  const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const SEARCH_DOCS_LIMIT = 40;
  const state = {
    layer: 'overview',
    focusGroup: null,
    selectedStar: null,
    query: '',
    scope: 'all',
    sort: 'relevance',
    theme: 'dark',
    hoverGalaxy: null,
    hoverCoreStar: null,
    hoverNode: null,
    hoverEdge: null,
    hoverStartedAt: 0,
    search: null,
    readerDoc: null,
    refreshing: false,
    leftCollapsed: false,
    rightCollapsed: false,
    time: { from: '', to: '', basis: 'started', grain: 'day' },
  };

  function localDayStart(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
    if (!match) return null
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return null
    return date.getTime()
  }

  function localDayEnd(value) {
    const start = localDayStart(value)
    if (start == null) return null
    const date = new Date(start)
    date.setDate(date.getDate() + 1)
    return date.getTime() - 1
  }

  function localDateValue(ms) {
    const date = new Date(ms)
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  }

  function sessionTimeMs(session, basis = state.time.basis) {
    return Number(basis === 'updated' ? session.updatedMs : session.startedMs)
  }

  function timeFilterActive() {
    return Boolean(state.time.from || state.time.to)
  }

  function timeDomain(basis = state.time.basis) {
    let min = Infinity
    let max = -Infinity
    for (const session of DATA.sessions) {
      const value = sessionTimeMs(session, basis)
      if (!Number.isFinite(value) || value <= 0) continue
      if (value < min) min = value
      if (value > max) max = value
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null
    return { minMs: min, maxMs: max, minDate: localDateValue(min), maxDate: localDateValue(max) }
  }

  function rebuildDerivedData() {
    const fromMs = localDayStart(state.time.from)
    const toMs = localDayEnd(state.time.to)
    const active = fromMs != null || toMs != null
    const includedSessions = new Set()
    const sessionCountsByGroup = new Map()
    for (const session of DATA.sessions) {
      if (active) {
        const value = sessionTimeMs(session)
        if (!Number.isFinite(value) || value <= 0) continue
        if (fromMs != null && value < fromMs) continue
        if (toMs != null && value > toMs) continue
      }
      includedSessions.add(session.index)
      sessionCountsByGroup.set(session.groupId, (sessionCountsByGroup.get(session.groupId) || 0) + 1)
    }

    const docs = DATA.docs.filter((doc) => includedSessions.has(doc.sessionIndex))
    const starIds = new Set()
    if (!active) {
      DATA.stars.forEach((star) => starIds.add(star.id))
    } else {
      for (const doc of docs) for (const starId of doc.topics || []) if (DATA.stars[starId]) starIds.add(starId)
      for (const session of DATA.sessions) {
        if (!includedSessions.has(session.index)) continue
        for (const starId of session.starIds || []) if (DATA.stars[starId]) starIds.add(starId)
      }
    }

    const visibleStars = DATA.stars.filter((star) => starIds.has(star.id))
    const visibleStarCounts = new Map()
    for (const star of visibleStars) visibleStarCounts.set(star.groupId, (visibleStarCounts.get(star.groupId) || 0) + 1)
    groupById = new Map()
    activeGroups = []
    for (const group of DATA.groups) {
      const starCount = visibleStarCounts.get(group.id) || 0
      if (starCount <= 0) continue
      const viewGroup = { ...group, starCount, sessionCount: sessionCountsByGroup.get(group.id) || 0 }
      groupById.set(group.id, viewGroup)
      activeGroups.push(viewGroup)
    }
    activeGroups.sort((a, b) => b.starCount - a.starCount || b.sessionCount - a.sessionCount)
    groupStarsMap = new Map(activeGroups.map((group) => [
      group.id,
      visibleStars.filter((star) => star.groupId === group.id).sort((a, b) => b.weight - a.weight),
    ]))
    groupStarSetMap = new Map(activeGroups.map((group) => [
      group.id,
      new Set((groupStarsMap.get(group.id) || []).map((star) => star.id)),
    ]))

    galaxyPairMap = new Map()
    edgeStatsByGroup = new Map(activeGroups.map((group) => [group.id, { inside: 0, cross: 0 }]))
    const visibleEdges = DATA.edges.filter((edge) => starIds.has(edge.source) && starIds.has(edge.target))
    for (const edge of visibleEdges) {
      const source = DATA.stars[edge.source]
      const target = DATA.stars[edge.target]
      if (!source || !target) continue
      if (source.groupId === target.groupId) {
        const stat = edgeStatsByGroup.get(source.groupId)
        if (stat) stat.inside += 1
        continue
      }
      const key = pairKey(source.groupId, target.groupId)
      let pair = galaxyPairMap.get(key)
      if (!pair) {
        pair = { a: [source.groupId, target.groupId].sort()[0], b: [source.groupId, target.groupId].sort()[1], sum: 0, count: 0 }
        galaxyPairMap.set(key, pair)
      }
      pair.sum += edge.weight
      pair.count += 1
      const sourceStat = edgeStatsByGroup.get(source.groupId)
      const targetStat = edgeStatsByGroup.get(target.groupId)
      if (sourceStat) sourceStat.cross += 1
      if (targetStat) targetStat.cross += 1
    }
    galaxyLinks = [...galaxyPairMap.values()].sort((a, b) => b.sum - a.sum)
    linksByGroup = new Map(activeGroups.map((group) => [group.id, []]))
    for (const link of galaxyLinks) {
      linksByGroup.get(link.a)?.push(link)
      linksByGroup.get(link.b)?.push(link)
    }
    for (const links of linksByGroup.values()) links.sort((a, b) => b.sum - a.sum)

    docsByGroup = new Map(activeGroups.map((group) => [group.id, []]))
    for (const doc of docs) {
      const seenGroups = new Set()
      for (const starId of doc.topics) {
        const star = DATA.stars[starId]
        if (!star || seenGroups.has(star.groupId)) continue
        seenGroups.add(star.groupId)
        docsByGroup.get(star.groupId)?.push(doc)
      }
    }
    for (const docsInGroup of docsByGroup.values()) docsInGroup.sort((a, b) => b.timeMs - a.timeMs)

    timeView = {
      active,
      sessionIndexes: includedSessions,
      docIds: new Set(docs.map((doc) => doc.id)),
      starIds,
      edges: visibleEdges,
      sessionCount: includedSessions.size,
      docCount: docs.length,
      starCount: visibleStars.length,
    }
  }

  rebuildDerivedData()

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function fmtNum(value) {
    return Number(value || 0).toLocaleString('zh-CN');
  }

  function fmtDateShort(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '—';
    const date = new Date(ms);
    return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function fmtDateTime(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '—';
    const date = new Date(ms);
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function hexToRgb(hex) {
    const value = String(hex || '').replace('#', '');
    if (value.length === 3) {
      return [parseInt(value[0] + value[0], 16), parseInt(value[1] + value[1], 16), parseInt(value[2] + value[2], 16)];
    }
    if (value.length >= 6) {
      return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
    }
    return [123, 176, 255];
  }

  function rgba(color, alpha) {
    if (typeof color === 'string' && color.startsWith('#')) {
      const [r, g, b] = hexToRgb(color);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    if (typeof color === 'string' && color.startsWith('rgb')) {
      const match = color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
      if (match) return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})`;
    }
    return color;
  }

  function mixColors(a, b) {
    const left = hexToRgb(a);
    const right = hexToRgb(b);
    return `rgb(${Math.round((left[0] + right[0]) / 2)}, ${Math.round((left[1] + right[1]) / 2)}, ${Math.round((left[2] + right[2]) / 2)})`;
  }

  function seededRandom(seed) {
    let current = seed >>> 0;
    return function random() {
      current += 0x6D2B79F5;
      let t = current;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(value) {
    let hash = 2166136261;
    const text = String(value);
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function hash01(value, salt = '') {
    return (hashString(String(value) + salt) % 100000) / 100000;
  }

  const SEGMENTER = typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
    : null;

  function queryTerms(raw) {
    const query = raw.trim().toLowerCase();
    if (!query) return [];
    const terms = new Set([query]);
    for (const part of query.split(/\s+/)) if (part) terms.add(part);
    if (SEGMENTER) {
      for (const segment of SEGMENTER.segment(query)) {
        if (!segment.isWordLike) continue;
        const term = segment.segment.toLowerCase();
        if (term.length >= 2) terms.add(term);
      }
    }
    return [...terms].filter(Boolean).sort((a, b) => b.length - a.length);
  }

  function countOccurrences(haystack, needle) {
    if (!needle) return 0;
    let count = 0;
    let at = 0;
    while ((at = haystack.indexOf(needle, at)) !== -1) {
      count += 1;
      at += needle.length;
    }
    return count;
  }

  function highlightText(text, terms) {
    const source = String(text ?? '');
    const usable = [...new Set((terms || []).filter(Boolean))].sort((a, b) => b.length - a.length);
    if (!usable.length) return escapeHtml(source);
    const pattern = new RegExp('(' + usable.map(escapeRegExp).join('|') + ')', 'gi');
    return source.split(pattern).map((part, index) => (index % 2 === 1 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part))).join('');
  }

  function highlightMultiline(text, terms) {
    return String(text ?? '').split('\n').map((line) => highlightText(line, terms)).join('<br>');
  }

  function roleLabel(role) {
    return role === 'User' ? '我' : 'Agent';
  }

  // ---------------------------------------------------------------------------
  // Search
  // ---------------------------------------------------------------------------

  function normalizeScope() {
    if (state.layer === 'overview') {
      state.scope = 'all';
      return;
    }
    if (!state.focusGroup || !groupById.has(state.focusGroup)) state.scope = 'all';
    if (state.scope === 'star' && state.selectedStar == null) state.scope = 'galaxy';
    if (state.scope === 'galaxy' && !state.focusGroup) state.scope = 'all';
  }

  function recomputeSearch() {
    normalizeScope();
    const raw = state.query.trim();
    const terms = raw ? queryTerms(raw) : [];
    const detail = state.layer === 'detail';
    const effectiveScope = detail ? state.scope : 'all';
    const galaxy = detail && (effectiveScope === 'galaxy' || effectiveScope === 'star') ? state.focusGroup : null;
    const starId = detail && effectiveScope === 'star' && state.selectedStar != null ? state.selectedStar : null;
    const galaxyStarSet = galaxy ? groupStarSetMap.get(galaxy) : null;

    let starPool = DATA.stars.filter((star) => timeView.starIds.has(star.id));
    let docPool = DATA.docs.filter((doc) => timeView.docIds.has(doc.id));
    if (starId != null) {
      docPool = docPool.filter((doc) => doc.topics.includes(starId));
      starPool = [];
    } else if (galaxy != null) {
      docPool = docPool.filter((doc) => doc.topics.some((topic) => galaxyStarSet?.has(topic)));
      starPool = starPool.filter((star) => star.groupId === galaxy);
    }

    let starHits = [];
    if (raw && starId == null) {
      const query = raw.toLowerCase();
      starHits = starPool.map((star) => {
        const label = star.label.toLowerCase();
        const haystack = label + ' ' + star.aliases.join(' ').toLowerCase();
        let score = 0;
        if (label === query) score += 100;
        else if (label.includes(query)) score += 40;
        for (const term of terms) {
          if (haystack.includes(term)) score += term === query ? 20 : 8;
        }
        if (!score) return null;
        return { star, score };
      }).filter(Boolean).sort((a, b) => b.score - a.score || b.star.weight - a.star.weight).slice(0, 8);
    }

    let entries = [];
    if (raw) {
      entries = docPool.map((doc) => {
        const session = sessionByIndex.get(doc.sessionIndex);
        const body = ((doc.snippet || '') + ' ' + (doc.text || '')).toLowerCase();
        const title = (session && session.title ? session.title : '').toLowerCase();
        let score = 0;
        for (const term of terms) {
          score += countOccurrences(body, term);
          if (title.includes(term)) score += 2;
        }
        if (!score) return null;
        return { doc, session, score };
      }).filter(Boolean).sort((a, b) => {
        if (state.sort === 'date') return b.doc.timeMs - a.doc.timeMs || b.score - a.score;
        return b.score - a.score || b.doc.timeMs - a.doc.timeMs;
      });
    } else if (starId != null || galaxy != null) {
      entries = docPool.map((doc) => ({ doc, session: sessionByIndex.get(doc.sessionIndex), score: 1 }))
        .sort((a, b) => b.doc.timeMs - a.doc.timeMs);
    }

    const totalDocs = entries.length;
    state.search = {
      raw,
      terms,
      scope: effectiveScope,
      galaxy,
      star: starId,
      starHits,
      docs: entries.slice(0, SEARCH_DOCS_LIMIT),
      totalDocs,
      active: Boolean(raw) || (detail && effectiveScope !== 'all'),
    };
  }

  // ---------------------------------------------------------------------------
  // Shared HTML fragments
  // ---------------------------------------------------------------------------

  function resultCard(entry, terms) {
    const doc = entry.doc;
    const session = entry.session || sessionByIndex.get(doc.sessionIndex);
    const title = session ? session.title : '未知会话';
    return `<button class="result-card" type="button" data-action="open-doc" data-doc="${doc.id}">
      <span class="result-top">
        <span class="role-badge ${doc.role === 'User' ? 'user' : 'agent'}">${roleLabel(doc.role)}</span>
        <span class="result-date">${fmtDateShort(doc.timeMs)}</span>
        <span class="result-title">${escapeHtml(title)}</span>
      </span>
      <span class="result-snippet">${highlightText(doc.snippet || doc.text, terms)}</span>
    </button>`;
  }

  function starRankRow(star, withGroup = false) {
    const selected = state.selectedStar === star.id && state.layer === 'detail';
    return `<button class="rank-row${selected ? ' selected' : ''}" type="button" data-action="select-star" data-star="${star.id}">
      <span class="rank-num">${String(star.id + 1).padStart(2, '0')}</span>
      <span class="dot" style="--dot-color:${star.color}"></span>
      <span class="rank-label">${escapeHtml(star.label)}${withGroup ? `<em class="rank-group">${escapeHtml(star.groupLabel)}</em>` : ''}</span>
      <span class="rank-meta">${fmtNum(star.sessionCount)} 会话</span>
    </button>`;
  }

  function galaxyRow(group) {
    const stars = groupStarsMap.get(group.id) || [];
    const core = stars.slice(0, 3).map((star) => star.label).join(' · ');
    return `<button class="galaxy-row" type="button" data-action="drill-down" data-group="${escapeHtml(group.id)}">
      <span class="dot" style="--dot-color:${group.color}"></span>
      <span class="galaxy-row-main">
        <strong>${escapeHtml(group.label)}</strong>
        <small>${escapeHtml(core || '暂无核心主题')}</small>
      </span>
      <span class="galaxy-row-meta">${group.starCount} 星体<br>${fmtNum(group.sessionCount)} 会话</span>
    </button>`;
  }

  function relatedRowsHtml(star) {
    const related = star.related
      .filter((relation) => timeView.starIds.has(relation.id))
      .slice(0, 6)
      .map((relation) => ({ ...relation, star: DATA.stars[relation.id] }))
      .filter((relation) => relation.star);
    if (!related.length) return '<div class="rail-empty">暂时没有达到展示阈值的关联星体。</div>';
    return related.map((relation) => `<button class="related-row" type="button" data-action="select-star" data-star="${relation.id}" title="关联度 ${relation.weight.toFixed(2)} · 共现 ${fmtNum(relation.cooccur)} 条消息">
      <span class="dot" style="--dot-color:${relation.star.color}"></span>
      <span class="related-label">${escapeHtml(relation.star.label)}${relation.star.groupId !== star.groupId ? `<em>${escapeHtml(relation.star.groupLabel)}</em>` : ''}</span>
      <span class="related-bar"><i style="width:${Math.max(5, Math.min(100, relation.weight * 100)).toFixed(1)}%"></i></span>
      <span class="related-value">${relation.weight.toFixed(2)}</span>
    </button>`).join('');
  }

  // ---------------------------------------------------------------------------
  // Right rail
  // ---------------------------------------------------------------------------

  function overviewDetailHtml() {
    return `<div class="rail-scroll">
      <div class="rail-head"><div class="rail-kicker">星图总览</div><div class="rail-meta">${activeGroups.length} 个项目星系</div></div>
      <h2 class="detail-title">记忆星图</h2>
      <p class="rail-hint" style="margin-top:8px">先看每个项目星系的整体轮廓，再点击任意星系，下钻到它的关键词星体。</p>
      <div class="metrics" style="margin-top:12px">
        <div class="metric"><b>${fmtNum(DATA.meta.sessions)}</b><span>会话</span></div>
        <div class="metric"><b>${fmtNum(DATA.meta.messages)}</b><span>消息</span></div>
        <div class="metric"><b>${fmtNum(DATA.meta.topics)}</b><span>关键词星体</span></div>
        <div class="metric"><b>${fmtNum(activeGroups.length)}</b><span>项目星系</span></div>
      </div>
      <div class="section-line"></div>
      <div class="rail-subhead"><span>怎么探索</span><span>总览 → 下钻</span></div>
      <div class="detail-note" style="margin-top:0;border-top:0;padding-top:0">星系的发光大小对应星体规模；星系之间的弧线表示跨项目关联。拖拽任意星系可以调整它的 3D 倾角与方位，右键恢复初始视角。</div>
      <div class="detail-note">点击星系或其中的核心星体进入下钻层：组内关联用实线，跨项目关联用虚线；外围的小星体是其他项目的关联主题，点击可跳转。</div>
      <div class="detail-note">数据仅在本机读取与展示。搜索与时间筛选只过滤当前视图，不会修改原始会话；也可通过适配器接入自己的会话来源。</div>
    </div>`;
  }

  function galaxyDetailHtml(groupId) {
    const group = groupById.get(groupId);
    if (!group) return overviewDetailHtml();
    const stars = groupStarsMap.get(groupId) || [];
    const stat = edgeStatsByGroup.get(groupId) || { inside: 0, cross: 0 };
    const links = linksByGroup.get(groupId) || [];
    const docs = (docsByGroup.get(groupId) || []).slice(0, 4);
    const coreStars = stars.slice(0, 6);
    let html = '<div class="rail-scroll">';
    html += `<div class="rail-head"><div class="rail-kicker">星系档案</div><div class="rail-meta">${fmtNum(group.sessionCount)} 个会话</div></div>`;
    html += `<div class="star-hero">
      ${C_SEMANTIC_NODE_ENCODING ? '' : `<div class="star-orb galaxy-orb" style="--orb-color:${group.color}"></div>`}
      <div class="star-hero-copy">
        <h2 class="detail-title">${escapeHtml(group.label)}</h2>
        <div class="chips">
          <span class="chip"><span class="dot" style="--dot-color:${group.color}"></span>${group.starCount} 颗关键词星体</span>
          <span class="chip subtle">${fmtNum(group.sessionCount)} 个会话</span>
        </div>
      </div>
    </div>`;
    html += `<div class="metrics">
      <div class="metric"><b>${commonCount(stars.length)}</b><span>关键词星体</span></div>
      <div class="metric"><b>${fmtNum(group.sessionCount)}</b><span>项目会话</span></div>
      <div class="metric"><b>${fmtNum(stat.inside)}</b><span>组内关联</span></div>
      <div class="metric"><b>${fmtNum(stat.cross)}</b><span>跨项目关联</span></div>
    </div>`;
    html += '<div class="section-line"></div>';
    html += `<div class="rail-subhead"><span>核心星体</span><span>按权重</span></div>`;
    html += coreStars.length ? coreStars.map((star) => starRankRow(star)).join('') : '<div class="rail-empty">这个星系暂时没有核心星体。</div>';
    if (stars.length > coreStars.length) {
      html += `<div class="rail-hint" style="margin-top:6px">星系内还有 ${stars.length - coreStars.length} 颗星体，可在星图或左侧列表继续探索。</div>`;
    }
    html += `<div class="rail-subhead"><span>跨项目关联</span><span>${links.length} 个星系</span></div>`;
    if (links.length) {
      html += '<div class="keyword-chips">';
      for (const link of links) {
        const other = groupById.get(link.a === groupId ? link.b : link.a);
        if (!other) continue;
        html += `<span class="chip" title="累计关联度 ${link.sum.toFixed(2)}"><span class="dot" style="--dot-color:${other.color}"></span>${escapeHtml(other.label)} · ${link.count} 条</span>`;
      }
      html += '</div>';
    } else {
      html += '<div class="rail-empty">没有识别到跨项目关联。</div>';
    }
    html += `<div class="rail-subhead"><span>最近对话</span><span>按日期</span></div>`;
    html += docs.length ? docs.map((doc) => resultCard({ doc, session: sessionByIndex.get(doc.sessionIndex) }, [])).join('') : '<div class="rail-empty">这个星系暂时没有示例对话。</div>';
    html += C_SEMANTIC_NODE_ENCODING
      ? '<div class="detail-note">点击星体查看详情；点击空白处返回星系概览。关系边严格按需显示：空闲时不显示，悬停或选中星体查看一跳关联（实线 = 组内、虚线 = 跨项目；外围星体可点击跳转）。</div>'
      : '<div class="detail-note">点击核心星体或星图中的星体查看详情；点击空白处回到星系概览。跨项目虚线指向外围星体，点击它们可跳转到对方星系。</div>';
    html += '</div>';
    return html;
  }

  function commonCount(value) {
    return fmtNum(value);
  }

  function starDetailHtml(star) {
    const docs = star.docIds
      .map((id) => docById[id])
      .filter((doc) => doc && timeView.docIds.has(doc.id))
      .sort((a, b) => b.timeMs - a.timeMs)
      .slice(0, 4);
    const highlightTerms = [star.label, ...star.aliases];
    let html = '<div class="rail-scroll">';
    html += `<div class="rail-head"><div class="rail-kicker">星体档案</div><div class="rail-meta">权重排名 #${star.id + 1}</div></div>`;
    html += `<div class="star-hero">
      ${C_SEMANTIC_NODE_ENCODING ? '' : `<div class="star-orb" style="--orb-color:${star.color}"></div>`}
      <div class="star-hero-copy">
        <h2 class="detail-title">${escapeHtml(star.label)}</h2>
        <div class="chips">
          <span class="chip"><span class="dot" style="--dot-color:${star.color}"></span>${escapeHtml(star.groupLabel)}</span>
          <span class="chip subtle">最近出现 ${fmtDateShort(star.lastMs)}</span>
        </div>
      </div>
    </div>`;
    html += `<div class="metrics">
      <div class="metric"><b>${fmtNum(star.sessionCount)}</b><span>覆盖会话</span></div>
      <div class="metric"><b>${fmtNum(star.messageCount)}</b><span>命中消息</span></div>
      <div class="metric"><b>${fmtNum(star.occurrences)}</b><span>累计出现</span></div>
      <div class="metric"><b>${star.weight.toFixed(2)}</b><span>星体权重</span></div>
    </div>`;
    html += '<div class="section-line"></div>';
    html += `<div class="rail-subhead"><span>关联星体</span><span>${star.related.filter((relation) => timeView.starIds.has(relation.id)).length} 条</span></div>`;
    html += relatedRowsHtml(star);
    html += `<div class="rail-subhead"><span>命中对话</span><span>按日期</span></div>`;
    html += docs.length
      ? docs.map((doc) => resultCard({ doc, session: sessionByIndex.get(doc.sessionIndex) }, highlightTerms)).join('')
      : '<div class="rail-empty">这个星体暂时没有示例对话。</div>';
    html += `<div class="detail-note">${C_SEMANTIC_NODE_ENCODING
      ? '星体亮度表示星体权重；星体大小表示命中消息数（对数归一化）。空闲时不显示关系边；悬停或选中星体时显示一跳关联，移出后边会淡出。'
      : '星体大小由会话覆盖与消息命中共同计算；'}关联度 = 两颗星体在同一批消息中的共现强度（0–1）。点击对话可打开阅读器并定位命中消息。</div>`;
    html += '</div>';
    return html;
  }

  const RAIL_INFO = {
    left: {
      stateKey: 'leftCollapsed',
      workspaceClass: 'is-left-collapsed',
      innerId: 'leftRailInner',
      reopenId: 'leftRailReopen',
      action: 'toggle-left-rail',
      expandTitle: '展开左侧栏',
      collapseTitle: '收起左侧栏',
      chevron: '‹',
      reopenChevron: '›',
      storageKey: 'mg-layered-left-collapsed',
    },
    right: {
      stateKey: 'rightCollapsed',
      workspaceClass: 'is-right-collapsed',
      innerId: 'rightRailInner',
      reopenId: 'rightRailReopen',
      action: 'toggle-right-rail',
      expandTitle: '展开右侧栏',
      collapseTitle: '收起右侧栏',
      chevron: '›',
      reopenChevron: '‹',
      storageKey: 'mg-layered-right-collapsed',
    },
  };

  function applyRailState(side) {
    const info = RAIL_INFO[side];
    const collapsed = Boolean(state[info.stateKey]);
    const rail = side === 'left' ? $('#leftRail') : $('#rightRail');
    if (!rail) return;
    rail.classList.toggle('is-collapsed', collapsed);
    $('#workspace')?.classList.toggle(info.workspaceClass, collapsed);
    const reopen = $('#' + info.reopenId);
    if (reopen) {
      reopen.setAttribute('aria-expanded', String(!collapsed));
      reopen.title = info.expandTitle;
      reopen.setAttribute('aria-label', info.expandTitle);
    }
    rail.querySelectorAll('.rail-collapse-btn').forEach((button) => {
      button.setAttribute('aria-expanded', String(!collapsed));
      button.title = info.collapseTitle;
      button.setAttribute('aria-label', info.collapseTitle);
    });
  }

  function decorateRail(rail, side) {
    const info = RAIL_INFO[side];
    const head = rail.querySelector('.rail-head');
    if (!head || head.querySelector('.rail-collapse-btn')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rail-collapse-btn';
    button.dataset.action = info.action;
    button.setAttribute('aria-controls', info.innerId);
    button.innerHTML = `<span aria-hidden="true">${info.chevron}</span>`;
    head.appendChild(button);
    applyRailState(side);
  }

  function toggleRail(side, moveFocus = true) {
    const info = RAIL_INFO[side];
    state[info.stateKey] = !state[info.stateKey];
    applyRailState(side);
    try {
      window.localStorage.setItem(info.storageKey, state[info.stateKey] ? '1' : '0');
    } catch (error) {
      // private context
    }
    if (moveFocus) {
      window.requestAnimationFrame(() => {
        const target = state[info.stateKey]
          ? $('#' + info.reopenId)
          : (side === 'left' ? $('#leftRail') : $('#rightRail'))?.querySelector('.rail-collapse-btn');
        target?.focus({ preventScroll: true });
      });
    }
  }

  function renderRightRail() {
    const rail = $('#rightRailInner');
    let html = '';
    if (state.layer === 'overview') {
      html = overviewDetailHtml();
    } else if (state.selectedStar != null && DATA.stars[state.selectedStar]) {
      html = starDetailHtml(DATA.stars[state.selectedStar]);
    } else {
      html = galaxyDetailHtml(state.focusGroup);
    }
    rail.innerHTML = html;
    decorateRail(rail, 'right');
  }

  // ---------------------------------------------------------------------------
  // Navigation and left rail
  // ---------------------------------------------------------------------------

  function renderLayerNav() {
    const nav = $('#layerNav');
    if (state.layer === 'overview') {
      nav.innerHTML = `<span class="layer-step active"><span class="step-index">1</span>星系总览</span>
        <span class="layer-arrow">→</span>
        <span class="layer-step"><span class="step-index">2</span>关键词星体</span>
        <span class="layer-hint">点击星系下钻</span>`;
    } else {
      const group = groupById.get(state.focusGroup);
      const star = state.selectedStar != null ? DATA.stars[state.selectedStar] : null;
      nav.innerHTML = `<button class="layer-step clickable" type="button" data-action="back-overview"><span class="step-index">1</span>全部星系</button>
        <span class="layer-arrow">/</span>
        <span class="layer-step active">${group ? `<span class="dot" style="--dot-color:${group.color}"></span>${escapeHtml(group.label)}` : '关键词星体'}</span>
        <span class="layer-hint">${star ? `已选中 ${escapeHtml(star.label)}` : '点击星体查看详情'}</span>`;
    }
    $('#backOverviewBtn').hidden = state.layer !== 'detail';
  }

  function renderTopActions() {
    const themeButton = $('#themeToggle');
    themeButton.innerHTML = state.theme === 'dark' ? ICONS.sun : ICONS.moon;
    themeButton.title = state.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题';
    themeButton.setAttribute('aria-label', themeButton.title);
  }

  function renderSubbar() {
    normalizeScope();
    const canGalaxy = state.layer === 'detail' && Boolean(state.focusGroup);
    const canStar = state.layer === 'detail' && state.selectedStar != null;
    const scopeToggle = $('#scopeToggle');
    scopeToggle.innerHTML = `
      <button class="seg-btn${state.scope === 'all' ? ' active' : ''}" type="button" data-action="set-scope" data-scope="all">全部</button>
      <button class="seg-btn${state.scope === 'galaxy' ? ' active' : ''}" type="button" data-action="set-scope" data-scope="galaxy"${canGalaxy ? '' : ' disabled'}>当前星系</button>
      <button class="seg-btn${state.scope === 'star' ? ' active' : ''}" type="button" data-action="set-scope" data-scope="star"${canStar ? '' : ' disabled'}>当前星体</button>`;
    const group = state.focusGroup ? groupById.get(state.focusGroup) : null;
    const star = state.selectedStar != null ? DATA.stars[state.selectedStar] : null;
    let placeholder = '搜索星体或对话内容…';
    if (state.scope === 'galaxy' && group) placeholder = `在「${group.label}」中检索内容…`;
    else if (state.scope === 'star' && star) placeholder = `在「${star.label}」中检索内容…`;
    $('#searchInput').placeholder = placeholder;
    $('#searchClear').hidden = !state.query;
    $('#sortToggle').textContent = (state.sort === 'date' ? '日期优先' : '相关度优先') + ' ↓';
    $('#modeNote').textContent = state.layer === 'overview'
      ? '总览：项目星系 · 点击下钻'
      : '下钻：关键词星体 · 组内实线 · 跨项目虚线';
    $('#backOverviewBtn').hidden = state.layer !== 'detail';
  }

  function renderLeftRail() {
    const rail = $('#leftRailInner');
    const search = state.search;
    const star = state.selectedStar != null ? DATA.stars[state.selectedStar] : null;
    const group = state.focusGroup ? groupById.get(state.focusGroup) : null;
    let html = '<div class="rail-scroll">';

    if (search.active) {
      if (search.scope === 'galaxy' && group) {
        html += `<div class="scope-banner"><span>检索范围：<strong>${escapeHtml(group.label)}</strong></span><button class="scope-reset" type="button" data-action="set-scope" data-scope="all">切回全部</button></div>`;
      } else if (search.scope === 'star' && star) {
        html += `<div class="scope-banner"><span>检索范围：<strong>${escapeHtml(star.label)}</strong></span><button class="scope-reset" type="button" data-action="set-scope" data-scope="all">切回全部</button></div>`;
      }
      if (search.raw) {
        html += `<div class="rail-head"><div class="rail-kicker">检索结果</div><div class="rail-meta">${fmtNum(search.totalDocs)} 条对话${search.starHits.length ? ` · ${search.starHits.length} 颗星体` : ''}</div></div>`;
      } else if (search.scope === 'star' && star) {
        html += `<div class="rail-head"><div class="rail-kicker">当前星体内容</div><div class="rail-meta">${fmtNum(search.totalDocs)} 段示例对话</div></div>`;
      } else if (search.scope === 'galaxy' && group) {
        html += `<div class="rail-head"><div class="rail-kicker">当前星系内容</div><div class="rail-meta">${fmtNum(search.totalDocs)} 段示例对话</div></div>`;
      }
      if (search.starHits.length) {
        html += '<div class="rail-subhead"><span>匹配星体</span><span>相关度优先</span></div>';
        html += search.starHits.map(({ star: hitStar }) => {
          const selected = state.selectedStar === hitStar.id && state.layer === 'detail';
          return `<button class="star-result${selected ? ' selected' : ''}" type="button" data-action="select-star" data-star="${hitStar.id}">
            <span class="dot" style="--dot-color:${hitStar.color}"></span>
            <span class="star-result-label">${highlightText(hitStar.label, search.terms)}</span>
            <span class="star-result-meta">${escapeHtml(hitStar.groupLabel)} · ${fmtNum(hitStar.sessionCount)} 会话</span>
          </button>`;
        }).join('');
      }
      if (search.docs.length) {
        html += `<div class="rail-subhead"><span>${search.raw ? '匹配对话' : '对话片段'}</span><span>${search.raw ? (state.sort === 'date' ? '日期优先' : '相关度优先') : '按日期'}</span></div>`;
        const terms = search.terms.length ? search.terms : (star && search.scope === 'star' ? [star.label, ...star.aliases] : []);
        html += search.docs.map((entry) => resultCard(entry, terms)).join('');
      } else if (search.raw) {
        html += '<div class="rail-empty">没有匹配的对话。试试更短、更具体的关键词，或切换到更大的检索范围。</div>';
      } else {
        html += '<div class="rail-empty">当前范围内暂无示例对话。</div>';
      }
      html += `<div class="data-note">样张从 ${fmtNum(DATA.meta.docs)} 段代表性对话中检索；正式版会索引全部 ${fmtNum(DATA.meta.messages)} 条消息，并随工作区更新自动增量同步。</div>`;
    } else if (state.layer === 'overview') {
      html += `<div class="rail-head"><div class="rail-kicker">项目星系</div><div class="rail-meta">${activeGroups.length} 个星系</div></div>`;
      html += '<p class="rail-hint">每个项目是一个 3D 星系。拖拽星系可旋转视角，点击进入下钻层，或直接点击星图中的星系、核心星体。</p>';
      html += activeGroups.map(galaxyRow).join('');
      html += `<div class="data-note">当前视觉样张由 ${fmtNum(DATA.meta.sessions)} 个真实会话生成，展示 ${fmtNum(DATA.meta.topics)} 颗关键词星体和 ${fmtNum(galaxyLinks.length)} 组项目间关联。正式插件会把项目归属和关键词统计随工作区更新。</div>`;
    } else if (group) {
      const stars = groupStarsMap.get(group.id) || [];
      html += `<div class="rail-head"><div class="rail-kicker">星系星体</div><div class="rail-meta">${escapeHtml(group.label)}</div></div>`;
      html += '<p class="rail-hint">点击星体查看命中对话与关联；点击顶部“全部星系”或右上角“返回总览”可切换项目星系。</p>';
      html += stars.slice(0, 12).map((item) => starRankRow(item)).join('');
      if (stars.length > 12) {
        html += `<div class="rail-hint" style="margin-top:6px">仅列出前 12 颗，按权重排序；其余 ${stars.length - 12} 颗可在星图中点击或通过搜索找到。</div>`;
      }
      html += `<div class="data-note">当前星系：${escapeHtml(group.label)} · ${fmtNum(group.sessionCount)} 个会话。正式版会显示全部关键词星体并随归档更新。</div>`;
    }

    html += '</div>';
    rail.innerHTML = html;
    decorateRail(rail, 'left');
  }

  // ---------------------------------------------------------------------------
  // Stage chrome
  // ---------------------------------------------------------------------------

  function renderStageChrome() {
    const stageLabel = $('#stageModeLabel');
    const stageDesc = $('#stageModeDesc');
    const hud = $('#stageHud');
    const legend = $('#stageLegend');
    const footnote = $('#stageFootnote');

    if (state.layer === 'overview') {
      stageLabel.textContent = '全部星系';
      stageDesc.textContent = '每个发光体是一个 3D 旋涡星系；大小对应星体规模，弧线表示跨项目关联。拖拽星系可 3D 旋转，点击进入它的关键词星体。';
      hud.innerHTML = `<button class="hud-btn icon-only" type="button" data-action="zoom-out" title="缩小" aria-label="缩小">−</button>
        <button class="hud-btn icon-only" type="button" data-action="zoom-in" title="放大" aria-label="放大">+</button>
        <button class="hud-btn icon-only" type="button" data-action="reset-view" title="重置视角" aria-label="重置视角">${ICONS.reset}</button>`;
      legend.innerHTML = `<span class="legend-pill"><span class="legend-dots"><span class="legend-dot" style="--dot-color:#FFC857"></span><span class="legend-dot" style="--dot-color:#5B9DFF"></span><span class="legend-dot" style="--dot-color:#FF7A8A"></span></span>发光体 = <b>项目星系</b></span>
        <span class="legend-pill"><span class="legend-stars"><i></i><i></i><i></i></span>大小 = <b>星体规模</b></span>
        <span class="legend-pill">弧线 = <b>跨项目关联</b></span>
        <span class="legend-pill">拖拽星系 = <b>3D 旋转</b></span>`;
      footnote.textContent = '拖拽空白平移 · 拖拽星系 3D 旋转 · 右键星系重置 · 点击进入';
      return;
    }

    const group = groupById.get(state.focusGroup);
    if (!group) return;
    stageLabel.textContent = `${group.label} · 关键词星体`;
    const starCount = group.starCount;
    stageDesc.textContent = starCount <= 1
      ? `这个项目星系只有 ${starCount} 颗关键词星体，跨项目关联指向外围星体。`
      : `${starCount} 颗关键词星体 · ${fmtNum(group.sessionCount)} 个会话。实线是组内关联，虚线是跨项目关联；外围小星体可点击跳转。`;
    hud.innerHTML = `<button class="hud-btn icon-only" type="button" data-action="zoom-out" title="缩小" aria-label="缩小">−</button>
      <button class="hud-btn icon-only" type="button" data-action="zoom-in" title="放大" aria-label="放大">+</button>
      <button class="hud-btn icon-only" type="button" data-action="reset-view" title="重置视角" aria-label="重置视角">${ICONS.reset}</button>`;
    const ghostLegend = graph && graph.layer === 'detail' && graph.ghostCount > 0
      ? '<span class="legend-pill">外圈小星体 = <b>跨项目主题</b></span>'
      : '';
    const nodeLegend = C_SEMANTIC_NODE_ENCODING
      ? '<span class="legend-pill"><span class="legend-stars"><i></i><i></i><i></i></span>亮度 = <b>星体权重</b></span><span class="legend-pill">大小 = <b>命中消息数</b></span>'
      : '<span class="legend-pill"><span class="legend-stars"><i></i><i></i><i></i></span>星体大小 = <b>权重</b></span>';
    legend.innerHTML = `${nodeLegend}
      <span class="legend-pill"><span class="legend-lines"><i></i><i></i><i></i></span>实线 = <b>组内关联</b></span>
      <span class="legend-pill">虚线 = <b>跨项目关联</b></span>${ghostLegend}`;
    footnote.textContent = '点击星体查看命中对话 · 点击空白返回星系概览 · 滚轮缩放';
  }

  const TIMELINE_PRESETS = [
    { id: 'all', label: '全部' },
    { id: '7d', label: '近 7 天' },
    { id: '30d', label: '近 30 天' },
    { id: '90d', label: '近 90 天' },
  ];
  const TIMELINE_BASIS_OPTIONS = [
    { id: 'started', label: '开始时间' },
    { id: 'updated', label: '最近更新' },
  ];
  const TIMELINE_GRAIN_OPTIONS = [
    { id: 'day', label: '日' },
    { id: 'week', label: '周' },
    { id: 'month', label: '月' },
  ];
  let timelineHistogramBuckets = [];

  function timePresetRange(days) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const start = new Date(end.getTime());
    start.setDate(start.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);
    return { from: localDateValue(start.getTime()), to: localDateValue(end.getTime()) };
  }

  function activeTimePreset() {
    if (!state.time.from && !state.time.to) return 'all';
    for (const days of [7, 30, 90]) {
      const range = timePresetRange(days);
      if (state.time.from === range.from && state.time.to === range.to) return `${days}d`;
    }
    return '';
  }

  function startOfTimeBucket(ms, grain) {
    const date = new Date(ms);
    if (grain === 'month') return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
    date.setHours(0, 0, 0, 0);
    if (grain === 'week') {
      const sinceMonday = (date.getDay() + 6) % 7;
      date.setDate(date.getDate() - sinceMonday);
    }
    return date.getTime();
  }

  function nextTimeBucketStart(ms, grain) {
    const date = new Date(ms);
    if (grain === 'month') date.setMonth(date.getMonth() + 1);
    else if (grain === 'week') date.setDate(date.getDate() + 7);
    else date.setDate(date.getDate() + 1);
    return date.getTime();
  }

  function buildTimeHistogram(grain = state.time.grain, basis = state.time.basis) {
    const domain = timeDomain(basis);
    if (!domain) return { domain: null, buckets: [], maxCount: 0 };
    const buckets = [];
    const byStart = new Map();
    let cursor = startOfTimeBucket(domain.minMs, grain);
    let guard = 0;
    while (cursor <= domain.maxMs && guard < 5000) {
      const next = nextTimeBucketStart(cursor, grain);
      const bucket = {
        startMs: cursor,
        endMs: next - 1,
        startDate: localDateValue(cursor),
        endDate: localDateValue(next - 1),
        count: 0,
        label: '',
      };
      buckets.push(bucket);
      byStart.set(cursor, bucket);
      cursor = next;
      guard += 1;
    }
    for (const session of DATA.sessions) {
      const value = sessionTimeMs(session, basis);
      if (!Number.isFinite(value) || value <= 0) continue;
      const bucket = byStart.get(startOfTimeBucket(value, grain));
      if (bucket) bucket.count += 1;
    }
    const fromMs = localDayStart(state.time.from);
    const toMs = localDayEnd(state.time.to);
    const active = fromMs != null || toMs != null;
    let maxCount = 0;
    for (const bucket of buckets) {
      const date = new Date(bucket.startMs);
      bucket.label = grain === 'month'
        ? `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
        : `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
      bucket.selected = active && bucket.startMs <= (toMs ?? Infinity) && bucket.endMs >= (fromMs ?? -Infinity);
      maxCount = Math.max(maxCount, bucket.count);
    }
    return { domain, buckets, maxCount };
  }

  function syncTimeUrl() {
    try {
      const url = new URL(window.location.href);
      const setOrDelete = (key, value) => {
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      };
      setOrDelete('timeBasis', state.time.basis === 'started' ? '' : state.time.basis);
      setOrDelete('timeGrain', state.time.grain === 'day' ? '' : state.time.grain);
      setOrDelete('timeFrom', state.time.from);
      setOrDelete('timeTo', state.time.to);
      window.history.replaceState(null, '', url.toString());
    } catch (error) {
      // History can be unavailable in embedded or sandboxed contexts.
    }
  }

  function renderTimeline() {
    const panel = $('#timelinePanel');
    if (!panel) return;
    if (!C_SEMANTIC_NODE_ENCODING) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const activePreset = activeTimePreset();
    const presets = $('#timelinePresets');
    presets.innerHTML = TIMELINE_PRESETS.map((preset) => (
      `<button class="timeline-chip${activePreset === preset.id ? ' is-active' : ''}" type="button" data-action="time-preset" data-preset="${preset.id}" aria-pressed="${activePreset === preset.id}">${preset.label}</button>`
    )).join('');
    const basis = $('#timelineBasis');
    basis.innerHTML = TIMELINE_BASIS_OPTIONS.map((option) => (
      `<button class="timeline-chip${state.time.basis === option.id ? ' is-active' : ''}" type="button" data-action="time-basis" data-basis="${option.id}" aria-pressed="${state.time.basis === option.id}">${option.label}</button>`
    )).join('');
    const grain = $('#timelineGrain');
    grain.innerHTML = TIMELINE_GRAIN_OPTIONS.map((option) => (
      `<button class="timeline-chip${state.time.grain === option.id ? ' is-active' : ''}" type="button" data-action="time-grain" data-grain="${option.id}" aria-pressed="${state.time.grain === option.id}">${option.label}</button>`
    )).join('');

    const histogram = $('#timelineHistogram');
    const result = buildTimeHistogram();
    timelineHistogramBuckets = result.buckets;
    if (!result.buckets.length) {
      histogram.innerHTML = '<span class="timeline-empty">没有可用的时间数据</span>';
    } else {
      histogram.innerHTML = result.buckets.map((bucket, index) => {
        const height = bucket.count ? Math.max(8, Math.round(5 + (bucket.count / Math.max(1, result.maxCount)) * 20)) : 4;
        const selected = bucket.selected ? ' is-selected' : (timeFilterActive() ? ' is-outside' : '');
        return `<button type="button" class="timeline-bar${bucket.count ? '' : ' is-empty'}${selected}" data-time-index="${index}" style="height:${height}px" title="${bucket.startDate} 至 ${bucket.endDate} · ${bucket.count} 个会话" aria-label="${bucket.startDate} 至 ${bucket.endDate}，${bucket.count} 个会话"></button>`;
      }).join('');
    }

    const fromInput = $('#timelineFrom');
    const toInput = $('#timelineTo');
    const domain = result.domain;
    for (const input of [fromInput, toInput]) {
      if (domain) {
        input.min = domain.minDate;
        input.max = domain.maxDate;
      } else {
        input.removeAttribute('min');
        input.removeAttribute('max');
      }
    }
    fromInput.value = state.time.from || '';
    toInput.value = state.time.to || '';
    const reset = $('#timelineReset');
    if (reset) reset.disabled = !timeFilterActive();
    const summary = $('#timelineSummary');
    if (summary) {
      const range = state.time.from || state.time.to
        ? `${state.time.from || '最早'} — ${state.time.to || '最新'}`
        : '全部时间';
      summary.textContent = `${range} · 已筛 ${fmtNum(timeView.sessionCount)} / ${fmtNum(DATA.sessions.length)} 个会话 · ${fmtNum(timeView.starCount)} 颗星体`;
    }
  }

  function applyTimeStateChange() {
    rebuildDerivedData();
    if (state.readerDoc != null && !timeView.docIds.has(state.readerDoc)) closeReader();
    if (state.focusGroup && !groupById.has(state.focusGroup)) {
      state.layer = 'overview';
      state.focusGroup = null;
      state.selectedStar = null;
      state.scope = 'all';
    } else if (state.selectedStar != null && !timeView.starIds.has(state.selectedStar)) {
      state.selectedStar = null;
    }
    state.hoverGalaxy = null;
    state.hoverCoreStar = null;
    state.hoverNode = null;
    state.hoverEdge = null;
    graphCache.clear();
    normalizeScope();
    ensureGraph(true);
    recomputeSearch();
    renderAll();
    syncTimeUrl();
    draw(performance.now());
  }

  function setTimeRangeFromBuckets(low, high) {
    const buckets = timelineHistogramBuckets;
    if (!buckets.length) return;
    const first = buckets[clamp(low, 0, buckets.length - 1)];
    const last = buckets[clamp(high, 0, buckets.length - 1)];
    state.time.from = first.startDate;
    state.time.to = last.endDate;
    applyTimeStateChange();
  }

  function renderAll() {
    normalizeScope();
    renderLayerNav();
    renderTopActions();
    renderSubbar();
    renderLeftRail();
    renderRightRail();
    renderStageChrome();
    renderTimeline();
    refreshGraphState();
  }

  // ---------------------------------------------------------------------------
  // Reader
  // ---------------------------------------------------------------------------

  function openReader(docId) {
    const doc = docById[docId];
    if (!doc) return;
    const session = sessionByIndex.get(doc.sessionIndex);
    if (!session) return;
    state.readerDoc = docId;
    const terms = state.query.trim() && state.search ? state.search.terms : (doc.topics.length ? [DATA.stars[doc.topics[0]].label, ...DATA.stars[doc.topics[0]].aliases] : []);
    const messages = doc.context.map((item) => `<div class="reader-msg${item.isMatch ? ' is-match' : ''}">
      <div class="reader-msg-head">
        <span class="role-badge ${item.role === 'User' ? 'user' : 'agent'}">${roleLabel(item.role)}</span>
        <span class="reader-msg-time">${fmtDateTime(item.timeMs)}</span>
        ${item.isMatch ? '<span class="match-tag">命中位置</span>' : ''}
      </div>
      <div class="reader-msg-text">${item.isMatch ? highlightMultiline(item.text, terms) : escapeHtml(item.text).replace(/\n/g, '<br>')}</div>
    </div>`).join('');
    const overlay = $('#readerOverlay');
    overlay.innerHTML = `<div class="reader-card" role="dialog" aria-modal="true" aria-labelledby="readerTitle" tabindex="-1">
      <div class="reader-head">
        <div>
          <div class="reader-kicker">对话阅读器 · 视觉样张</div>
          <h2 class="reader-title" id="readerTitle">${escapeHtml(session.title)}</h2>
          <div class="reader-meta">
            <span class="chip"><span class="dot" style="--dot-color:${session.color}"></span>${escapeHtml(session.groupLabel)}</span>
            <span>${fmtDateTime(doc.timeMs)}</span>
            <span>${roleLabel(doc.role)}</span>
          </div>
        </div>
        <button class="reader-close" type="button" data-action="close-reader" aria-label="关闭对话阅读器">×</button>
      </div>
      <div class="reader-body" id="readerBody">
        <div class="reader-note">已定位到命中的消息，并展开它前后各 2 条上下文。正式插件会显示完整会话并定位到原始记录。</div>
        <div class="reader-thread">${messages}</div>
      </div>
      <div class="reader-foot">
        <span>样张只保留命中附近的消息；正式版显示完整对话。</span>
        <code title="${escapeHtml(session.markdown)}">${escapeHtml(session.markdown)}</code>
      </div>
    </div>`;
    overlay.hidden = false;
    const closeButton = $('.reader-close', overlay);
    if (closeButton) closeButton.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      const match = $('.reader-msg.is-match', overlay);
      if (match) match.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  function closeReader() {
    const overlay = $('#readerOverlay');
    overlay.hidden = true;
    overlay.innerHTML = '';
    state.readerDoc = null;
  }

  // ---------------------------------------------------------------------------
  // Graph layout
  // ---------------------------------------------------------------------------

  const canvas = $('#graphCanvas');
  const ctx = canvas.getContext('2d');
  const stageEl = $('#stage');
  const tooltipEl = $('#tooltip');
  const view = { width: 0, height: 0, dpr: 1 };
  const camera = { zoom: 1, panX: 0, panY: 0 };
  let cHintElement = null;
  let graph = null;
  const graphCache = new Map();
  let currentNow = performance.now();
  const ripples = [];
  const pointerLocal = { x: 0, y: 0, has: false };
  let volumeRenderer = null;
  let starRendererActive = false;
  if (VOLUMETRIC_3D) {
    try {
      if (C_STARFIELD && typeof VOLUMETRIC_MODULE.createStarfieldRenderer === 'function') {
        volumeRenderer = VOLUMETRIC_MODULE.createStarfieldRenderer();
        starRendererActive = Boolean(volumeRenderer && volumeRenderer.available);
      } else {
        volumeRenderer = VOLUMETRIC_MODULE.createRenderer();
      }
    } catch (error) {
      volumeRenderer = null;
      starRendererActive = false;
    }
  }
  let lastVolumeFrame = 0;
  if (REDUCED_MOTION_QUERY) {
    const handleReducedMotionChange = () => {
      reducedMotion = Boolean(REDUCED_MOTION_QUERY.matches);
      if (!reducedMotion || !graph || graph.layer !== 'overview') return;
      for (const galaxy of graph.galaxies) {
        if (galaxy.volumeInertia) galaxy.volumeInertia.speed = 0;
      }
    };
    if (typeof REDUCED_MOTION_QUERY.addEventListener === 'function') {
      REDUCED_MOTION_QUERY.addEventListener('change', handleReducedMotionChange);
    } else if (typeof REDUCED_MOTION_QUERY.addListener === 'function') {
      REDUCED_MOTION_QUERY.addListener(handleReducedMotionChange);
    }
  }

  const canvasThemes = {
    dark: {
      label: '#eef4ff',
      labelStroke: 'rgba(5, 8, 22, 0.86)',
      edgeLabelBg: 'rgba(8, 13, 30, 0.9)',
      edgeLabelText: '#e6eeff',
      edgeLabelBorder: 'rgba(150, 176, 230, 0.28)',
      clusterBg: 'rgba(7, 12, 27, 0.78)',
      clusterText: '#ecf3ff',
      clusterBorder: 'rgba(150, 176, 230, 0.22)',
      nodeStroke: 'rgba(255, 255, 255, 0.28)',
      selectedRing: 'rgba(255, 255, 255, 0.92)',
      dust: [198, 214, 255],
      nebulaBoost: 1,
    },
    light: {
      label: '#1b2742',
      labelStroke: 'rgba(255, 255, 255, 0.92)',
      edgeLabelBg: 'rgba(255, 255, 255, 0.94)',
      edgeLabelText: '#1b2742',
      edgeLabelBorder: 'rgba(72, 96, 150, 0.24)',
      clusterBg: 'rgba(255, 255, 255, 0.88)',
      clusterText: '#1b2742',
      clusterBorder: 'rgba(72, 96, 150, 0.2)',
      nodeStroke: 'rgba(20, 32, 60, 0.14)',
      selectedRing: 'rgba(25, 48, 96, 0.9)',
      dust: [79, 102, 150],
      nebulaBoost: 0.78,
    },
  };
  if (window.__MG_CANVAS_THEME_OVERRIDES__ && typeof window.__MG_CANVAS_THEME_OVERRIDES__ === 'object') {
    for (const [themeName, overrides] of Object.entries(window.__MG_CANVAS_THEME_OVERRIDES__)) {
      if (canvasThemes[themeName] && overrides && typeof overrides === 'object') {
        Object.assign(canvasThemes[themeName], overrides);
      }
    }
  }

  const DUST = (() => {
    const random = seededRandom(9163);
    return Array.from({ length: 180 }, () => ({
      x: random(),
      y: random(),
      r: 0.45 + random() * 1.35,
      a: 0.035 + random() * 0.12,
      phase: random() * Math.PI * 2,
      speed: 0.35 + random() * 0.85,
    }));
  })();

  const STAR_COLORS = ['#ffffff', '#dce8ff', '#bcd3ff', '#fff0d8', '#ffd2a3', '#ffb08a', '#c8b7ff'];
  const LIGHT_STAR_COLORS = {
    '#ffffff': '#51658c',
    '#dce8ff': '#5f7499',
    '#bcd3ff': '#6f83a8',
    '#fff0d8': '#8b7857',
    '#ffd2a3': '#9a7a55',
    '#ffb08a': '#a07362',
    '#c8b7ff': '#756a93',
  };

  function gaussian(random) {
    return (random() + random() + random() - 1.5) / 1.5;
  }

  function pickStarColor(random) {
    const value = random();
    if (value < 0.1) return '#ffffff';
    if (value < 0.44) return '#dce8ff';
    if (value < 0.68) return '#bcd3ff';
    if (value < 0.84) return '#fff0d8';
    if (value < 0.94) return '#ffd2a3';
    if (value < 0.98) return '#ffb08a';
    return '#c8b7ff';
  }

  function buildBackgroundStarList(count, seed, bandChance, twinkle) {
    const random = seededRandom(seed);
    const stars = [];
    for (let index = 0; index < count; index += 1) {
      let x;
      let y;
      if (random() < bandChance) {
        const t = random();
        const bx = 0.02 + t * 0.96;
        const by = 0.8 - t * 0.55;
        const spread = gaussian(random) * 0.11;
        x = clamp(bx + spread * 0.36, 0, 1);
        y = clamp(by + spread, 0, 1);
      } else {
        x = random();
        y = random();
      }
      const brightness = Math.pow(random(), twinkle ? 1.7 : 2.45);
      const star = {
        x,
        y,
        color: pickStarColor(random),
        size: twinkle ? 0.42 + brightness * 1.8 : 0.25 + brightness * 1.15,
        alpha: twinkle ? 0.28 + brightness * 0.66 : 0.1 + brightness * 0.54,
      };
      star.lightColor = LIGHT_STAR_COLORS[star.color] || '#5f7499';
      if (twinkle) {
        star.speed = 0.0011 + random() * 0.0022;
        star.phase = random() * Math.PI * 2;
        star.strength = 0.42 + brightness * 0.5;
        star.spike = brightness > 0.78 && random() < 0.7;
        star.glow = brightness > 0.66;
      }
      stars.push(star);
    }
    return stars;
  }

  const BG_STATIC_STARS = buildBackgroundStarList(1700, 20261217, 0.54, false);
  const BG_TWINKLE_STARS = buildBackgroundStarList(260, 20261218, 0.36, true);
  let backdropCanvas = null;
  let cBackground = null;
  let backdropKey = '';
  let backdropTimer = 0;

  function backdropStateKey() {
    return `${state.theme}:${view.width}x${view.height}@${view.dpr}`;
  }

  function rebuildBackdrop() {
    if (!view.width || !view.height) return;
    const dpr = view.dpr;
    const width = view.width;
    const height = view.height;
    const dark = state.theme === 'dark';
    if (C_STARFIELD && STARFIELD_CANVAS && typeof STARFIELD_CANVAS.buildCBackground === 'function') {
      const background = STARFIELD_CANVAS.buildCBackground({
        width,
        height,
        dpr,
        strength: STARFIELD_STRENGTH,
      });
      cBackground = background;
      backdropCanvas = background.canvas;
      backdropKey = backdropStateKey();
      return;
    }
    cBackground = null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const layer = canvas.getContext('2d');
    layer.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Faint band of the Milky Way, built from soft overlapping gas clouds.
    layer.save();
    layer.translate(width * 0.5, height * 0.48);
    layer.rotate(-0.5);
    const cloudColors = ['#7aa2ff', '#a78bfa', '#ffd4a8', '#86c5ff', '#ffb8dc'];
    for (let index = 0; index < 11; index += 1) {
      const x = (index / 10 - 0.5) * width * 1.2;
      const y = (hash01(index, 'mw-y') - 0.5) * height * 0.07;
      const radius = height * (0.19 + 0.13 * hash01(index, 'mw-r'));
      layer.save();
      layer.translate(x, y);
      layer.scale(1, 0.34);
      const gradient = layer.createRadialGradient(0, 0, 0, 0, 0, radius);
      gradient.addColorStop(0, rgba(cloudColors[index % cloudColors.length], (dark ? 0.065 : 0.022) * STARFIELD_STRENGTH));
      gradient.addColorStop(0.44, rgba(cloudColors[index % cloudColors.length], (dark ? 0.028 : 0.01) * STARFIELD_STRENGTH));
      gradient.addColorStop(1, rgba(cloudColors[index % cloudColors.length], 0));
      layer.fillStyle = gradient;
      layer.beginPath();
      layer.arc(0, 0, radius, 0, Math.PI * 2);
      layer.fill();
      layer.restore();
    }
    layer.restore();

    // Static deep-field stars. A separate, small layer of brighter stars is
    // animated each frame for the twinkle.
    layer.save();
    layer.globalCompositeOperation = 'lighter';
    for (const star of BG_STATIC_STARS) {
      const alpha = star.alpha * (dark ? 1 : 0.58) * STARFIELD_STRENGTH;
      layer.fillStyle = rgba(dark ? star.color : star.lightColor, alpha);
      layer.beginPath();
      layer.arc(star.x * width, star.y * height, Math.max(0.24, star.size * (dark ? 1 : 0.8)), 0, Math.PI * 2);
      layer.fill();
    }
    layer.restore();
    backdropCanvas = canvas;
    backdropKey = backdropStateKey();
  }

  function ensureBackdrop() {
    const key = backdropStateKey();
    if (!backdropCanvas) {
      rebuildBackdrop();
      return;
    }
    if (backdropKey === key) return;
    if (backdropTimer) return;
    backdropTimer = window.setTimeout(() => {
      backdropTimer = 0;
      rebuildBackdrop();
      draw(performance.now());
    }, 170);
  }

  const OVERVIEW_WIDTH = 1500;
  const DETAIL_WIDTH = 1500;
  const worldHeight = (aspect) => clamp((state.layer === 'overview' ? OVERVIEW_WIDTH : DETAIL_WIDTH) / aspect, 760, 1700);

  const galaxyRadius = (group) => 58 + 12.5 * Math.sqrt(group.starCount) + 4.5 * Math.log1p(group.sessionCount);
  const cStarMetricBounds = (() => {
    let weightMin = Infinity;
    let weightMax = -Infinity;
    let messageMin = Infinity;
    let messageMax = -Infinity;
    for (const star of DATA.stars) {
      const weight = Number(star.weight);
      const messageCount = Number(star.messageCount);
      if (Number.isFinite(weight)) {
        weightMin = Math.min(weightMin, weight);
        weightMax = Math.max(weightMax, weight);
      }
      if (Number.isFinite(messageCount)) {
        messageMin = Math.min(messageMin, messageCount);
        messageMax = Math.max(messageMax, messageCount);
      }
    }
    return {
      weightMin: Number.isFinite(weightMin) ? weightMin : 0,
      weightMax: Number.isFinite(weightMax) ? weightMax : 1,
      messageMin: Number.isFinite(messageMin) ? messageMin : 0,
      messageMax: Number.isFinite(messageMax) ? messageMax : 1,
    };
  })();

  function cStarBrightnessScore(star) {
    const { weightMin, weightMax } = cStarMetricBounds;
    if (!(weightMax > weightMin)) return 0.5;
    return clamp((Number(star.weight) - weightMin) / (weightMax - weightMin), 0, 1);
  }

  function cStarMessageScore(star) {
    const { messageMin, messageMax } = cStarMetricBounds;
    const low = Math.log1p(Math.max(0, messageMin));
    const high = Math.log1p(Math.max(0, messageMax));
    if (!(high > low)) return 0.5;
    const value = Math.log1p(Math.max(0, Number(star.messageCount) || 0));
    return clamp((value - low) / (high - low), 0, 1);
  }

  // C maps two independent data channels: luminance <- weight, size <- messageCount.
  // Other directions and the base page keep their approved sizeScore geometry.
  const C_SEMANTIC_NODE_ENCODING = DESIGN_DIRECTION === 'planetarium';
  const C_DETAIL_HOVER_PULSE_MS = 140;
  const C_DETAIL_HOVER_INTENT_MS = 150;
  const C_DETAIL_EDGE_REVEAL_MS = 200;
  const C_DETAIL_EDGE_STAGGER_MS = 70;
  const C_DETAIL_HOVER_FADE_MS = 340;
  const C_DETAIL_NONFOCUS_NODE_ALPHA = 0.28;
  const cNodeRadiusScore = (star) => (C_SEMANTIC_NODE_ENCODING
    ? cStarMessageScore(star)
    : (Number(star.sizeScore) || 0));
  const cNodeLuminance = (brightnessScore) => (C_SEMANTIC_NODE_ENCODING && STARFIELD_LOOK
    ? STARFIELD_LOOK.nodeBrightnessFactor(brightnessScore)
    : 1);
  const coreStarRadius = (star) => 8.5 + 16.5 * Math.pow(cNodeRadiusScore(star), 1.06);
  const detailStarRadius = (star) => 5 + 21 * Math.pow(cNodeRadiusScore(star), 1.12);
  const ghostStarRadius = (star) => 3.2 + 11.5 * Math.pow(cNodeRadiusScore(star), 1.02);

  function runForceLayout(nodes, edges, W, H, options) {
    const opts = Object.assign({
      iterations: 560,
      repulsion: 15000,
      collisionPad: 44,
      edgeStrength: 0.0046,
      edgeLength: 165,
      gravity: 0.0012,
      centerX: W / 2,
      centerY: H / 2,
      stepLimit: 11,
      random: seededRandom(20261216),
    }, options || {});
    const count = nodes.length;
    const fx = new Float64Array(count);
    const fy = new Float64Array(count);
    for (let iter = 0; iter < opts.iterations; iter += 1) {
      const alpha = Math.pow(1 - iter / opts.iterations, 1.15);
      fx.fill(0);
      fy.fill(0);
      for (let i = 0; i < count; i += 1) {
        const a = nodes[i];
        for (let j = i + 1; j < count; j += 1) {
          const b = nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          if (dx === 0 && dy === 0) {
            dx = (opts.random() - 0.5) || 0.01;
            dy = (opts.random() - 0.5) || 0.01;
          }
          let dist = Math.hypot(dx, dy);
          if (dist < 0.01) dist = 0.01;
          const minDist = (a.r + b.r) * 1.1 + opts.collisionPad;
          let force;
          if (dist < minDist) force = (minDist - dist) * 0.24;
          else force = opts.repulsion / (dist * dist + 250);
          const mag = force * alpha;
          const ux = dx / dist;
          const uy = dy / dist;
          fx[i] -= ux * mag;
          fy[i] -= uy * mag;
          fx[j] += ux * mag;
          fy[j] += uy * mag;
        }
      }
      for (const edge of edges) {
        if (edge.layout === false) continue;
        const a = nodes[edge.source];
        const b = nodes[edge.target];
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const target = opts.edgeLength - edge.weight * 55 + (a.r + b.r) * 0.9;
        const spring = (dist - target) * opts.edgeStrength * edge.weight * alpha;
        const ux = dx / dist;
        const uy = dy / dist;
        fx[edge.source] += ux * spring;
        fy[edge.source] += uy * spring;
        fx[edge.target] -= ux * spring;
        fy[edge.target] -= uy * spring;
      }
      for (let i = 0; i < count; i += 1) {
        const node = nodes[i];
        fx[i] += (opts.centerX - node.x) * opts.gravity;
        fy[i] += (opts.centerY - node.y) * opts.gravity;
        node.x = clamp(node.x + clamp(fx[i], -opts.stepLimit, opts.stepLimit), 30, W - 30);
        node.y = clamp(node.y + clamp(fy[i], -opts.stepLimit, opts.stepLimit), 30, H - 30);
      }
    }
  }

  const GALAXY_SPRITE_SIZE = 1024;
  const GALAXY_SPRITE_SPAN = 2.6;
  const GALAXY_SPRITE_RADIUS = GALAXY_SPRITE_SIZE / GALAXY_SPRITE_SPAN;
  const galaxySpriteCache = new Map();

  function blendHex(a, b, ratio) {
    const left = hexToRgb(a);
    const right = hexToRgb(b);
    const t = clamp(ratio, 0, 1);
    return '#' + [0, 1, 2].map((index) => {
      const value = Math.round(left[index] + (right[index] - left[index]) * t);
      return value.toString(16).padStart(2, '0');
    }).join('');
  }

  function matMul3(a, b) {
    return [
      a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
      a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
      a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
      a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
      a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
      a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
      a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
      a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
      a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
    ];
  }

  function rotX3(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [1, 0, 0, 0, c, -s, 0, s, c];
  }

  function rotY3(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [c, 0, s, 0, 1, 0, -s, 0, c];
  }

  function rotZ3(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }

  function eulerGalaxyMatrix(galaxy, time) {
    const orientation = galaxy.orientation;
    if (!orientation) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const spin = orientation.spin + time * orientation.spinSpeed;
    return matMul3(
      matMul3(
        matMul3(rotZ3(orientation.roll), rotY3(orientation.yaw)),
        rotX3(orientation.pitch),
      ),
      rotZ3(spin),
    );
  }

  function galaxyMatrix(galaxy, time) {
    if (VOLUMETRIC_3D && galaxy && Array.isArray(galaxy.orientationQ)) {
      return VOLUMETRIC_MATH.toMatrix(galaxy.orientationQ);
    }
    return eulerGalaxyMatrix(galaxy, time);
  }

  function starfieldInitialQuaternion(style) {
    if (!VOLUMETRIC_MATH || !style) return VOLUMETRIC_MATH ? VOLUMETRIC_MATH.identity() : [0, 0, 0, 1];
    const tilt = VOLUMETRIC_MATH.fromAxisAngle([1, 0, 0], Number(style.inclination) || 0);
    const spin = VOLUMETRIC_MATH.fromAxisAngle([0, 0, 1], Number(style.spin) || 0);
    const roll = VOLUMETRIC_MATH.fromAxisAngle([0, 0, 1], Number(style.roll) || 0);
    return VOLUMETRIC_MATH.normalize(VOLUMETRIC_MATH.multiply(roll, VOLUMETRIC_MATH.multiply(tilt, spin)));
  }

  function projectGalaxyPoint(matrix, x, y, z = 0) {
    let px = matrix[0] * x + matrix[1] * y + matrix[2] * z;
    let py = matrix[3] * x + matrix[4] * y + matrix[5] * z;
    const zView = matrix[6] * x + matrix[7] * y + matrix[8] * z;
    if (VOLUMETRIC_3D) {
      const factor = VOLUME_CAMERA_DISTANCE / Math.max(0.35, VOLUME_CAMERA_DISTANCE - zView);
      px *= factor;
      py *= factor;
    }
    return { x: px, y: py, z: zView };
  }

  function advanceVolumetricState(now) {
    if (!VOLUMETRIC_3D) return;
    if (!Number.isFinite(lastVolumeFrame) || lastVolumeFrame <= 0) {
      lastVolumeFrame = now;
      return;
    }
    const dt = clamp(now - lastVolumeFrame, 0, 50);
    lastVolumeFrame = now;
    if (!(dt > 0) || !graph || graph.layer !== 'overview') return;
    for (const galaxy of graph.galaxies) {
      if (!Array.isArray(galaxy.orientationQ)) continue;
      const inertia = galaxy.volumeInertia || (galaxy.volumeInertia = { speed: 0, axis: [0, 1, 0] });
      if (reducedMotion) {
        inertia.speed = 0;
        continue;
      }
      let q = galaxy.orientationQ;
      const spinSpeed = Number(galaxy.orientation && galaxy.orientation.spinSpeed) || 0;
      if (!galaxy.volumeDragging && spinSpeed > 0) {
        q = VOLUMETRIC_MATH.multiply(q, VOLUMETRIC_MATH.fromAxisAngle([0, 0, 1], spinSpeed * dt));
      }
      if (!galaxy.volumeDragging && inertia.speed > 0) {
        const axis = Array.isArray(inertia.axis) ? inertia.axis : [0, 1, 0];
        q = VOLUMETRIC_MATH.multiply(VOLUMETRIC_MATH.fromAxisAngle(axis, inertia.speed * dt), q);
        inertia.speed *= Math.exp(-dt / 190);
        if (inertia.speed < 0.00005) inertia.speed = 0;
      }
      galaxy.orientationQ = VOLUMETRIC_MATH.normalize(q);
    }
  }

  function makeGalaxyMorphology(group) {
    const armCount = group.starCount >= 40 ? 3 : 2 + (hash01(group.id, 'arms') > 0.64 ? 1 : 0);
    const bar = hash01(group.id, 'bar') > 0.8;
    return {
      armCount,
      twist: 2.1 + hash01(group.id, 'twist') * 0.9,
      bar,
      barAngle: hash01(group.id, 'bar-angle') * Math.PI,
      pitch: 0.84 + hash01(group.id, 'pitch') * 0.28,
      yaw: (hash01(group.id, 'yaw') - 0.5) * 0.42,
      roll: (hash01(group.id, 'roll') - 0.5) * 0.46,
      spin: hash01(group.id, 'spin') * Math.PI * 2,
      spinSpeed: 0.000011 + hash01(group.id, 'spin-speed') * 0.000008,
    };
  }

  function buildGalaxyStarParticles(galaxy) {
    const random = seededRandom(hashString(galaxy.groupId + '::3d-stars'));
    const morphology = galaxy.morphology;
    const count = 130 + Math.min(140, Math.round(galaxy.starCount * 3));
    const particles = [];
    for (let index = 0; index < count; index += 1) {
      const kindRoll = random();
      let x;
      let y;
      let z;
      if (kindRoll < 0.54) {
        const arm = Math.floor(random() * morphology.armCount);
        const t = random();
        const angle = arm * (Math.PI * 2 / morphology.armCount) + t * morphology.twist + gaussian(random) * 0.06;
        const radius = (0.12 + t * 0.73) * (1 + gaussian(random) * 0.055);
        x = Math.cos(angle) * radius + gaussian(random) * 0.015;
        y = Math.sin(angle) * radius + gaussian(random) * 0.015;
        z = gaussian(random) * 0.012;
      } else if (kindRoll < 0.78) {
        const radius = Math.sqrt(random()) * 0.82;
        const angle = random() * Math.PI * 2;
        x = Math.cos(angle) * radius;
        y = Math.sin(angle) * radius;
        z = gaussian(random) * 0.02;
      } else if (kindRoll < 0.93) {
        const radius = Math.pow(random(), 1.6) * 0.27;
        const zUnit = random() * 2 - 1;
        const phi = random() * Math.PI * 2;
        const ring = Math.sqrt(Math.max(0, 1 - zUnit * zUnit));
        x = Math.cos(phi) * ring * radius;
        y = Math.sin(phi) * ring * radius;
        z = zUnit * radius * 0.78;
      } else {
        const radius = 0.35 + random() * 0.75;
        const zUnit = (random() * 2 - 1) * 0.55;
        const phi = random() * Math.PI * 2;
        const ring = Math.sqrt(Math.max(0, 1 - zUnit * zUnit));
        x = Math.cos(phi) * ring * radius;
        y = Math.sin(phi) * ring * radius;
        z = zUnit * radius * 0.55;
      }
      const bright = Math.pow(random(), 1.9);
      particles.push({
        x,
        y,
        z,
        color: pickStarColor(random),
        size: 0.006 + bright * 0.018 + (random() < 0.04 ? 0.009 : 0),
        alpha: 0.4 + bright * 0.55,
        phase: random() * Math.PI * 2,
        speed: 0.0009 + random() * 0.0022,
        glow: bright > 0.6,
        spike: bright > 0.86,
      });
    }
    return particles;
  }

  function getGalaxySprite(galaxy) {
    const key = `${state.theme}:${galaxy.groupId}`;
    let sprite = galaxySpriteCache.get(key);
    if (!sprite) {
      sprite = buildGalaxySprite(galaxy);
      galaxySpriteCache.set(key, sprite);
    }
    return sprite;
  }

  function buildGalaxySprite(galaxy) {
    const dark = state.theme === 'dark';
    const size = GALAXY_SPRITE_SIZE;
    const sprite = document.createElement('canvas');
    sprite.width = size;
    sprite.height = size;
    const layer = sprite.getContext('2d');
    const R = GALAXY_SPRITE_RADIUS;
    layer.translate(size / 2, size / 2);
    const morph = galaxy.morphology;
    const random = seededRandom(hashString(galaxy.groupId + '::sprite::' + state.theme));
    const base = galaxy.color;
    const armColor = blendHex(base, dark ? '#93b0ff' : '#3f5d9e', dark ? 0.72 : 0.65);
    const armHigh = blendHex(base, dark ? '#eef5ff' : '#1f315b', dark ? 0.86 : 0.82);
    const coreColor = blendHex(base, dark ? '#ffe8c2' : '#996a3f', dark ? 0.9 : 0.8);
    const haloColor = blendHex(base, dark ? '#7f9fff' : '#3d558d', dark ? 0.52 : 0.5);
    const starPalette = dark
      ? ['#ffffff', '#e6efff', '#c6daff', '#9fbeff', '#fff1dd', '#ffd5ab', '#ffb58e']
      : ['#1b2b47', '#29446f', '#3a5c91', '#506d98', '#6c5535', '#8c603f', '#4b3b7a'];
    const armAngle = (arm, t) => arm * (Math.PI * 2 / morph.armCount) + t * morph.twist;
    const armRadius = (t) => R * (0.08 + t * 0.75);
    const traceArm = (context, arm, radiusScale = 1, thetaShift = 0) => {
      context.beginPath();
      for (let step = 0; step <= 1.001; step += 0.018) {
        const angle = armAngle(arm, step) + thetaShift;
        const radius = armRadius(step) * radiusScale;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (step === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
    };
    const armPoint = (arm, t, jitterAngle = 0, jitterRadius = 0) => {
      const angle = armAngle(arm, t) + jitterAngle;
      const radius = armRadius(t) * (1 + jitterRadius);
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    };

    // Dark-matter halo / diffuse light around the disk.
    const halo = layer.createRadialGradient(0, 0, R * 0.1, 0, 0, R * 1.25);
    halo.addColorStop(0, rgba(haloColor, dark ? 0.18 : 0.1));
    halo.addColorStop(0.4, rgba(haloColor, dark ? 0.06 : 0.035));
    halo.addColorStop(1, rgba(haloColor, 0));
    layer.fillStyle = halo;
    layer.beginPath();
    layer.arc(0, 0, R * 1.25, 0, Math.PI * 2);
    layer.fill();

    const disk = layer.createRadialGradient(0, 0, 0, 0, 0, R * 0.97);
    disk.addColorStop(0, rgba(armColor, dark ? 0.18 : 0.1));
    disk.addColorStop(0.45, rgba(armColor, dark ? 0.075 : 0.045));
    disk.addColorStop(1, rgba(armColor, 0));
    layer.fillStyle = disk;
    layer.beginPath();
    layer.arc(0, 0, R * 0.97, 0, Math.PI * 2);
    layer.fill();

    if (morph.bar) {
      layer.save();
      layer.rotate(morph.barAngle);
      layer.scale(1, 0.33);
      const bar = layer.createRadialGradient(0, 0, 0, 0, 0, R * 0.43);
      bar.addColorStop(0, rgba(coreColor, dark ? 0.58 : 0.34));
      bar.addColorStop(0.4, rgba(coreColor, dark ? 0.24 : 0.15));
      bar.addColorStop(1, rgba(coreColor, 0));
      layer.fillStyle = bar;
      layer.beginPath();
      layer.arc(0, 0, R * 0.43, 0, Math.PI * 2);
      layer.fill();
      layer.restore();
    }

    // Wide, soft spiral arms.
    layer.save();
    layer.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    layer.filter = `blur(${R * 0.065}px)`;
    layer.lineCap = 'round';
    layer.strokeStyle = rgba(armColor, dark ? 0.17 : 0.12);
    layer.lineWidth = R * 0.26;
    for (let arm = 0; arm < morph.armCount; arm += 1) {
      traceArm(layer, arm);
      layer.stroke();
    }
    layer.restore();

    // Narrower structural arms.
    layer.save();
    layer.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    layer.filter = `blur(${R * 0.024}px)`;
    layer.lineCap = 'round';
    layer.strokeStyle = rgba(armColor, dark ? 0.3 : 0.18);
    layer.lineWidth = R * 0.095;
    for (let arm = 0; arm < morph.armCount; arm += 1) {
      traceArm(layer, arm);
      layer.stroke();
    }
    layer.restore();

    // Dust lanes, clipped so they only obscure the luminous disk.
    layer.save();
    layer.globalCompositeOperation = 'source-atop';
    layer.filter = `blur(${R * 0.013}px)`;
    layer.lineCap = 'round';
    layer.strokeStyle = dark ? 'rgba(3, 6, 15, 0.5)' : 'rgba(54, 64, 92, 0.18)';
    layer.lineWidth = R * 0.05;
    for (let arm = 0; arm < morph.armCount; arm += 1) {
      traceArm(layer, arm, 0.965, -0.17);
      layer.stroke();
    }
    layer.save();
    layer.lineWidth = R * 0.022;
    layer.strokeStyle = dark ? 'rgba(5, 8, 18, 0.35)' : 'rgba(54, 64, 92, 0.12)';
    for (let arm = 0; arm < morph.armCount; arm += 1) {
      traceArm(layer, arm, 1.015, 0.18);
      layer.stroke();
    }
    layer.restore();
    layer.restore();

    // Bright young star ridges along the arms.
    layer.save();
    layer.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    layer.filter = `blur(${R * 0.005}px)`;
    layer.lineCap = 'round';
    layer.strokeStyle = rgba(armHigh, dark ? 0.25 : 0.14);
    layer.lineWidth = R * 0.028;
    for (let arm = 0; arm < morph.armCount; arm += 1) {
      traceArm(layer, arm);
      layer.stroke();
    }
    layer.restore();

    // HII regions and star-forming knots.
    layer.save();
    layer.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    const hiiCount = 22 + morph.armCount * 9;
    const hiiColors = dark
      ? ['#ff9fca', '#ffb8dc', '#83d6ff', '#b499ff']
      : ['#c96691', '#d37ba7', '#5d93c9', '#8466c8'];
    for (let index = 0; index < hiiCount; index += 1) {
      const arm = Math.floor(random() * morph.armCount);
      const t = 0.08 + random() * 0.82;
      const point = armPoint(arm, t, gaussian(random) * 0.07, gaussian(random) * 0.055);
      const knotRadius = R * (0.018 + random() * 0.034);
      const color = hiiColors[Math.floor(random() * hiiColors.length)];
      const knot = layer.createRadialGradient(point.x, point.y, 0, point.x, point.y, knotRadius);
      knot.addColorStop(0, rgba(color, dark ? 0.5 : 0.3));
      knot.addColorStop(0.35, rgba(color, dark ? 0.22 : 0.13));
      knot.addColorStop(1, rgba(color, 0));
      layer.fillStyle = knot;
      layer.beginPath();
      layer.arc(point.x, point.y, knotRadius, 0, Math.PI * 2);
      layer.fill();
      if (random() < 0.45) {
        layer.fillStyle = rgba('#ffffff', dark ? 0.5 : 0.2);
        layer.beginPath();
        layer.arc(point.x, point.y, Math.max(1, knotRadius * 0.12), 0, Math.PI * 2);
        layer.fill();
      }
    }
    layer.restore();

    // Dense stellar field of the galaxy.
    layer.save();
    layer.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    const starCount = 430 + Math.min(320, Math.round(galaxy.starCount * 8));
    for (let index = 0; index < starCount; index += 1) {
      const kindRoll = random();
      let x;
      let y;
      if (kindRoll < 0.62) {
        const arm = Math.floor(random() * morph.armCount);
        const t = random();
        const point = armPoint(arm, t, gaussian(random) * 0.14, gaussian(random) * 0.09);
        x = point.x;
        y = point.y;
      } else if (kindRoll < 0.84) {
        const radius = Math.sqrt(random()) * R * 0.9;
        const angle = random() * Math.PI * 2;
        x = Math.cos(angle) * radius;
        y = Math.sin(angle) * radius;
      } else if (kindRoll < 0.96) {
        const radius = Math.pow(random(), 1.7) * R * 0.3;
        const angle = random() * Math.PI * 2;
        x = Math.cos(angle) * radius;
        y = Math.sin(angle) * radius;
      } else {
        const radius = R * (0.35 + random() * 0.75);
        const angle = random() * Math.PI * 2;
        x = Math.cos(angle) * radius;
        y = Math.sin(angle) * radius;
      }
      const bright = Math.pow(random(), 2.1);
      const starRadius = (dark ? 0.9 : 1.1) + bright * (dark ? 3.6 : 2.9);
      const color = starPalette[Math.floor(random() * starPalette.length)];
      layer.fillStyle = rgba(color, dark ? 0.35 + bright * 0.65 : 0.25 + bright * 0.52);
      layer.beginPath();
      layer.arc(x, y, starRadius, 0, Math.PI * 2);
      layer.fill();
    }
    layer.restore();

    // Central bulge.
    layer.save();
    layer.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    const bulge = layer.createRadialGradient(0, 0, 0, 0, 0, R * 0.3);
    if (dark) {
      bulge.addColorStop(0, rgba('#fffaf0', 0.92));
      bulge.addColorStop(0.18, rgba(coreColor, 0.65));
      bulge.addColorStop(0.45, rgba(armColor, 0.16));
      bulge.addColorStop(1, rgba(armColor, 0));
    } else {
      bulge.addColorStop(0, 'rgba(255, 250, 240, 0.9)');
      bulge.addColorStop(0.22, rgba(coreColor, 0.45));
      bulge.addColorStop(0.6, rgba(armColor, 0.12));
      bulge.addColorStop(1, rgba(armColor, 0));
    }
    layer.fillStyle = bulge;
    layer.beginPath();
    layer.arc(0, 0, R * 0.3, 0, Math.PI * 2);
    layer.fill();
    layer.restore();
    return sprite;
  }

  function buildOverviewGraph(aspect) {
    const W = OVERVIEW_WIDTH;
    const H = worldHeight(aspect);
    const galaxies = activeGroups.map((group) => {
      const radius = galaxyRadius(group);
      return {
        groupId: group.id,
        label: group.label,
        color: group.color,
        sessionCount: group.sessionCount,
        starCount: group.starCount,
        radius,
        x: W / 2,
        y: H / 2,
        vx: 0,
        vy: 0,
        coreStars: [],
        sourceStars: (groupStarsMap.get(group.id) || []).slice(0, 3),
      };
    });
    const galaxyByGroup = new Map(galaxies.map((galaxy) => [galaxy.groupId, galaxy]));
    const count = galaxies.length;
    const ringRadius = Math.min(W, H) * 0.30;
    galaxies.forEach((galaxy, index) => {
      const angle = -Math.PI / 2 + index * (Math.PI * 2 / Math.max(1, count)) + 0.22;
      galaxy.x = W / 2 + Math.cos(angle) * ringRadius;
      galaxy.y = H / 2 + Math.sin(angle) * ringRadius * 0.9;
    });
    const links = galaxyLinks.map((link) => ({
      ...link,
      aGalaxy: galaxyByGroup.get(link.a),
      bGalaxy: galaxyByGroup.get(link.b),
    })).filter((link) => link.aGalaxy && link.bGalaxy);

    // Pack the project galaxies so linked systems sit nearer to each other,
    // while keeping a generous empty ring between their glowing disks.
    for (let iter = 0; iter < 660; iter += 1) {
      const alpha = 1 - iter / 660;
      const forces = galaxies.map(() => ({ x: 0, y: 0 }));
      for (let i = 0; i < count; i += 1) {
        for (let j = i + 1; j < count; j += 1) {
          let dx = galaxies[j].x - galaxies[i].x;
          let dy = galaxies[j].y - galaxies[i].y;
          if (dx === 0 && dy === 0) {
            dx = 0.01;
            dy = 0.01;
          }
          const dist = Math.hypot(dx, dy) || 0.01;
          const desired = galaxies[i].radius + galaxies[j].radius + 84;
          const push = dist < desired
            ? (desired - dist) * 0.13 * alpha
            : 1200 / (dist + 120) * alpha;
          if (dist < desired * 1.45) {
            const ux = dx / dist;
            const uy = dy / dist;
            forces[i].x -= ux * push;
            forces[i].y -= uy * push;
            forces[j].x += ux * push;
            forces[j].y += uy * push;
          }
        }
      }
      for (const link of links) {
        const a = link.aGalaxy;
        const b = link.bGalaxy;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        if (dx === 0 && dy === 0) {
          dx = 0.01;
          dy = 0.01;
        }
        const dist = Math.hypot(dx, dy) || 0.01;
        const desired = a.radius + b.radius + 106;
        if (dist > desired) {
          const strength = (0.00045 + 0.00028 * Math.min(1.6, link.sum / 4)) * alpha;
          const pull = (dist - desired) * strength;
          const ux = dx / dist;
          const uy = dy / dist;
          const aIndex = galaxies.indexOf(a);
          const bIndex = galaxies.indexOf(b);
          if (aIndex >= 0) {
            forces[aIndex].x += ux * pull;
            forces[aIndex].y += uy * pull;
          }
          if (bIndex >= 0) {
            forces[bIndex].x -= ux * pull;
            forces[bIndex].y -= uy * pull;
          }
        }
      }
      for (let i = 0; i < count; i += 1) {
        const galaxy = galaxies[i];
        forces[i].x += (W / 2 - galaxy.x) * 0.0019 * alpha;
        forces[i].y += (H / 2 - galaxy.y) * 0.0019 * alpha;
        galaxy.x = clamp(galaxy.x + clamp(forces[i].x, -15, 15), galaxy.radius + 52, W - galaxy.radius - 52);
        galaxy.y = clamp(galaxy.y + clamp(forces[i].y, -15, 15), galaxy.radius + 60, H - galaxy.radius - 60);
      }
    }

    for (const galaxy of galaxies) {
      const countStars = galaxy.sourceStars.length;
      const orbitSpeed = (Math.PI * 2) / (42000 + 28000 * hash01(galaxy.groupId, 'orbit-period'));
      const morphology = makeGalaxyMorphology(galaxy);
      galaxy.morphology = morphology;
      galaxy.orientation = {
        pitch: morphology.pitch,
        yaw: morphology.yaw,
        roll: morphology.roll,
        spin: morphology.spin,
        spinSpeed: morphology.spinSpeed,
      };
      galaxy.initialOrientation = { ...galaxy.orientation };
      if (VOLUMETRIC_3D) {
        const initialMatrix = eulerGalaxyMatrix(galaxy, 0);
        const initialQ = VOLUMETRIC_MATH.normalize(VOLUMETRIC_MATH.fromMatrix(initialMatrix));
        galaxy.initialOrientationQ = initialQ;
        galaxy.orientationQ = initialQ.slice();
        galaxy.volumeInertia = { speed: 0, axis: [0, 1, 0] };
        galaxy.volumeDragging = false;
      }
      if (C_STARFIELD) {
        const catalog = STARFIELD_LOOK.buildGalaxyCatalog(galaxy);
        galaxy.visualCatalog = catalog;
        const initialQ = starfieldInitialQuaternion(catalog.style);
        galaxy.initialOrientationQ = initialQ;
        galaxy.orientationQ = initialQ.slice();
      }
      galaxy.user3dEdited = false;
      galaxy.starParticles = buildGalaxyStarParticles(galaxy);
      galaxy.coreStars = galaxy.sourceStars.map((star, index) => {
        let angle = 0;
        let radius = 0;
        if (countStars > 1) {
          const base = -Math.PI / 2 + (hash01(galaxy.groupId, 'core-rot') - 0.5) * 0.55;
          angle = base + index * (Math.PI * 2 / countStars);
          radius = (countStars === 2 ? 0.34 : 0.37) * (0.92 + 0.14 * hash01(star.label, 'core-r'));
        }
        return {
          starId: star.id,
          label: star.label,
          color: star.color,
          sizeScore: star.sizeScore,
          weight: star.weight,
          messageCount: star.messageCount,
          brightnessScore: cStarBrightnessScore(star),
          messageScore: cStarMessageScore(star),
          sessionCount: star.sessionCount,
          r: coreStarRadius(star),
          orbitAngle: angle,
          orbitRadius: radius,
          orbitSpeed,
        };
      });
    }

    return { layer: 'overview', key: 'overview', aspect, W, H, galaxies, galaxyByGroup, links };
  }

  function buildDetailGraph(groupId, aspect) {
    const group = groupById.get(groupId);
    const stars = (groupStarsMap.get(groupId) || []).slice();
    const W = DETAIL_WIDTH;
    const H = worldHeight(aspect);
    const random = seededRandom(hashString(groupId + '::detail'));
    const nodes = stars.map((star, index) => {
      const angle = index * 2.399963229728653 + hash01(groupId, 'phase');
      const radius = (stars.length === 1 ? 0 : Math.sqrt((index + 0.55) / stars.length) * Math.min(W, H) * 0.34);
      return {
        kind: 'star',
        starId: star.id,
        label: star.label,
        groupId: star.groupId,
        groupLabel: star.groupLabel,
        color: star.color,
        r: detailStarRadius(star),
        sizeScore: star.sizeScore,
        weight: star.weight,
        messageCount: star.messageCount,
        brightnessScore: cStarBrightnessScore(star),
        messageScore: cStarMessageScore(star),
        x: W / 2 + Math.cos(angle) * radius + (random() - 0.5) * 50,
        y: H / 2 + Math.sin(angle) * radius + (random() - 0.5) * 50,
      };
    });
    const nodeByStarId = new Map(nodes.map((node, index) => [node.starId, index]));
    const edges = [];
    for (const edge of timeView.edges) {
      const source = DATA.stars[edge.source];
      const target = DATA.stars[edge.target];
      if (!source || !target) continue;
      if (source.groupId !== groupId || target.groupId !== groupId) continue;
      const sourceIndex = nodeByStarId.get(source.id);
      const targetIndex = nodeByStarId.get(target.id);
      if (sourceIndex == null || targetIndex == null) continue;
      edges.push({
        source: sourceIndex,
        target: targetIndex,
        weight: edge.weight,
        cooccur: edge.cooccur,
        cross: false,
        layout: true,
      });
    }
    if (nodes.length) {
      runForceLayout(nodes, edges, W, H, {
        iterations: 640,
        repulsion: 16500,
        collisionPad: 58,
        edgeStrength: 0.0051,
        edgeLength: 152,
        gravity: 0.00072,
        stepLimit: 11,
      });
    }

    const groupSet = groupStarSetMap.get(groupId);
    const externalMap = new Map();
    for (const edge of timeView.edges) {
      const source = DATA.stars[edge.source];
      const target = DATA.stars[edge.target];
      if (!source || !target) continue;
      const sourceInside = source.groupId === groupId;
      const targetInside = target.groupId === groupId;
      if (sourceInside === targetInside) continue;
      const internal = sourceInside ? source : target;
      const external = sourceInside ? target : source;
      if (!groupSet?.has(internal.id)) continue;
      let entry = externalMap.get(external.id);
      if (!entry) {
        entry = { star: external, sum: 0, count: 0 };
        externalMap.set(external.id, entry);
      }
      entry.sum += edge.weight;
      entry.count += 1;
    }
    const topGhosts = [...externalMap.values()].sort((a, b) => b.sum - a.sum).slice(0, 10);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x);
      maxY = Math.max(maxY, node.y);
    }
    if (!Number.isFinite(minX)) {
      minX = W / 2;
      minY = H / 2;
      maxX = W / 2;
      maxY = H / 2;
    }
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const primarySpanX = maxX - minX;
    const primarySpanY = maxY - minY;
    const primaryCount = nodes.length;
    const ghostNodes = [];
    topGhosts.forEach((entry, index) => {
      const star = entry.star;
      const angle = -Math.PI / 2 + index * (Math.PI * 2 / Math.max(1, topGhosts.length))
        + (hash01(star.label, 'ghost-angle') - 0.5) * 0.38;
      const radiusX = Math.max(165, primarySpanX / 2 + 195 + (index % 2) * 45);
      const radiusY = Math.max(145, primarySpanY / 2 + 175 + (index % 2) * 32);
      ghostNodes.push({
        kind: 'ghost',
        starId: star.id,
        label: star.label,
        groupId: star.groupId,
        groupLabel: star.groupLabel,
        color: star.color,
        r: ghostStarRadius(star),
        sizeScore: star.sizeScore,
        weight: star.weight,
        messageCount: star.messageCount,
        brightnessScore: cStarBrightnessScore(star),
        messageScore: cStarMessageScore(star),
        x: centerX + Math.cos(angle) * radiusX,
        y: centerY + Math.sin(angle) * radiusY,
        xFrom: entry.star.id,
      });
    });
    // Let ghost nodes avoid each other and the main cluster.
    for (let iter = 0; iter < 90; iter += 1) {
      for (let i = 0; i < ghostNodes.length; i += 1) {
        const ghost = ghostNodes[i];
        for (const other of nodes) {
          let dx = ghost.x - other.x;
          let dy = ghost.y - other.y;
          if (dx === 0 && dy === 0) {
            dx = 0.01;
            dy = 0.01;
          }
          const dist = Math.hypot(dx, dy) || 0.01;
          const desired = (ghost.r + other.r) + 26;
          if (dist < desired) {
            const push = (desired - dist) * 0.18;
            ghost.x += (dx / dist) * push;
            ghost.y += (dy / dist) * push;
          }
        }
        for (let j = 0; j < i; j += 1) {
          const other = ghostNodes[j];
          let dx = ghost.x - other.x;
          let dy = ghost.y - other.y;
          if (dx === 0 && dy === 0) {
            dx = 0.01;
            dy = 0.01;
          }
          const dist = Math.hypot(dx, dy) || 0.01;
          const desired = ghost.r + other.r + 24;
          if (dist < desired) {
            const push = (desired - dist) * 0.22;
            ghost.x += (dx / dist) * push;
            ghost.y += (dy / dist) * push;
            other.x -= (dx / dist) * push;
            other.y -= (dy / dist) * push;
          }
        }
        ghost.x = clamp(ghost.x, 40, W - 40);
        ghost.y = clamp(ghost.y, 40, H - 40);
      }
    }
    for (const ghost of ghostNodes) {
      const dx = ghost.x - centerX;
      const dy = ghost.y - centerY;
      ghost.orbitCenterX = centerX;
      ghost.orbitCenterY = centerY;
      ghost.orbitAngle = Math.atan2(dy, dx);
      ghost.orbitRadius = Math.hypot(dx, dy);
      ghost.orbitSpeed = (0.000018 + 0.000012 * hash01(ghost.label, 'ghost-orbit')) * (hash01(groupId, 'ghost-dir') > 0.5 ? 1 : -1);
    }
    const ghostIndexByStar = new Map();
    for (const ghost of ghostNodes) {
      const index = nodes.length;
      nodes.push(ghost);
      ghostIndexByStar.set(ghost.starId, index);
    }
    for (const edge of timeView.edges) {
      const source = DATA.stars[edge.source];
      const target = DATA.stars[edge.target];
      if (!source || !target) continue;
      const sourceInside = source.groupId === groupId;
      const targetInside = target.groupId === groupId;
      if (sourceInside === targetInside) continue;
      const internal = sourceInside ? source : target;
      const external = sourceInside ? target : source;
      const ghostIndex = ghostIndexByStar.get(external.id);
      if (ghostIndex == null) continue;
      const internalIndex = nodeByStarId.get(internal.id);
      if (internalIndex == null) continue;
      edges.push({
        source: internalIndex,
        target: ghostIndex,
        weight: edge.weight,
        cooccur: edge.cooccur,
        cross: true,
        layout: false,
      });
    }
    let edgeRouting = null;
    if (C_SEMANTIC_NODE_ENCODING) {
      for (const edge of edges) {
        edge.flowPhase = hash01(edge.source + ':' + edge.target, 'edge-flow');
      }
      edgeRouting = routeDetailEdges(nodes, edges);
    }
    const halo = {
      x: centerX,
      y: centerY,
      radius: Math.max(120, Math.max(primarySpanX, primarySpanY) / 2 + 140),
    };
    return {
      layer: 'detail',
      key: `detail:${groupId}`,
      aspect,
      W,
      H,
      groupId,
      group,
      nodes,
      edges,
      nodeByStarId,
      primaryCount,
      ghostCount: ghostNodes.length,
      ghosts: ghostNodes,
      halo,
      edgeRouting,
    };
  }

  function coreWorldPosition(core, galaxy, time) {
    if (!core.orbitRadius) return { x: galaxy.x, y: galaxy.y };
    const angle = core.orbitAngle + time * core.orbitSpeed;
    const matrix = galaxyMatrix(galaxy, time);
    const local = projectGalaxyPoint(
      matrix,
      Math.cos(angle) * core.orbitRadius,
      Math.sin(angle) * core.orbitRadius,
      0,
    );
    return {
      x: galaxy.x + local.x * galaxy.radius,
      y: galaxy.y + local.y * galaxy.radius,
    };
  }

  function nodeWorldPosition(node, time) {
    if (node.kind === 'ghost' && node.orbitRadius) {
      const angle = node.orbitAngle + time * node.orbitSpeed;
      return {
        x: node.orbitCenterX + Math.cos(angle) * node.orbitRadius,
        y: node.orbitCenterY + Math.sin(angle) * node.orbitRadius,
      };
    }
    return { x: node.x, y: node.y };
  }

  function getAspect() {
    return view.width > 0 && view.height > 0 ? view.width / view.height : 1.6;
  }

  function fitGraph(targetGraph) {
    if (!targetGraph || !view.width || !view.height) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    if (targetGraph.layer === 'overview') {
      for (const galaxy of targetGraph.galaxies) {
        minX = Math.min(minX, galaxy.x - galaxy.radius * 1.17);
        maxX = Math.max(maxX, galaxy.x + galaxy.radius * 1.17);
        minY = Math.min(minY, galaxy.y - galaxy.radius * 1.3);
        maxY = Math.max(maxY, galaxy.y + galaxy.radius * 1.15);
      }
    } else {
      for (const node of targetGraph.nodes) {
        if (node.kind === 'ghost' && node.orbitRadius) {
          minX = Math.min(minX, node.orbitCenterX - node.orbitRadius);
          maxX = Math.max(maxX, node.orbitCenterX + node.orbitRadius);
          minY = Math.min(minY, node.orbitCenterY - node.orbitRadius);
          maxY = Math.max(maxY, node.orbitCenterY + node.orbitRadius);
        } else {
          minX = Math.min(minX, node.x);
          minY = Math.min(minY, node.y);
          maxX = Math.max(maxX, node.x);
          maxY = Math.max(maxY, node.y);
        }
      }
    }
    if (!Number.isFinite(minX)) return;
    const padX = Math.max(74, view.width * 0.09);
    const padY = Math.max(88, view.height * 0.12);
    const width = Math.max(28, maxX - minX);
    const height = Math.max(28, maxY - minY);
    const scale = Math.max(0.14, Math.min((view.width - padX * 2) / width, (view.height - padY * 2) / height));
    targetGraph.fit = {
      scale,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  }

  function resetCamera() {
    camera.zoom = 1;
    camera.panX = 0;
    camera.panY = 0;
  }

  function ensureGraph(force = false) {
    const aspect = getAspect();
    const key = state.layer === 'overview' ? 'overview' : `detail:${state.focusGroup}`;
    if (!force && graph && graph.key === key && Math.abs(graph.aspect - aspect) <= 0.22) return;
    const cached = graphCache.get(key);
    if (!force && cached && Math.abs(cached.aspect - aspect) <= 0.22) {
      graph = cached;
    } else if (state.layer === 'overview') {
      graph = buildOverviewGraph(aspect);
      graphCache.set(key, graph);
    } else {
      graph = buildDetailGraph(state.focusGroup, aspect);
      graphCache.set(key, graph);
    }
    state.hoverGalaxy = null;
    state.hoverCoreStar = null;
    state.hoverNode = null;
    state.hoverEdge = null;
    hideTooltip();
    canvas.style.cursor = 'grab';
    fitGraph(graph);
    resetCamera();
    refreshGraphState();
  }

  function refreshGraphState() {
    if (!graph) return;
    const activeNodes = new Set();
    const activeEdges = new Set();
    let selectedNodeIndex = null;
    const hasActiveSelection = graph.layer === 'detail' && state.selectedStar != null;
    if (hasActiveSelection) {
      const selected = graph.nodeByStarId ? graph.nodeByStarId.get(state.selectedStar) : null;
      if (selected != null) {
        selectedNodeIndex = selected;
        activeNodes.add(selected);
        graph.edges.forEach((edge, edgeIndex) => {
          if (edge.source === selected || edge.target === selected) {
            activeEdges.add(edgeIndex);
            activeNodes.add(edge.source);
            activeNodes.add(edge.target);
          }
        });
      }
    }
    graph.activeNodes = activeNodes;
    graph.activeEdges = activeEdges;
    graph.selectedNodeIndex = selectedNodeIndex;
    graph.hasActiveSelection = hasActiveSelection && selectedNodeIndex != null;
  }

  function resizeCanvas() {
    const rect = stageEl.getBoundingClientRect();
    const width = Math.max(160, Math.round(rect.width));
    const height = Math.max(160, Math.round(rect.height));
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const changed = width !== view.width || height !== view.height || dpr !== view.dpr;
    view.width = width;
    view.height = height;
    view.dpr = dpr;
    if (changed) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    return changed;
  }

  function worldToScreen(x, y) {
    const fit = graph.fit || { scale: 1, cx: 0, cy: 0 };
    const scale = fit.scale * camera.zoom;
    return {
      x: view.width / 2 + camera.panX + (x - fit.cx) * scale,
      y: view.height / 2 + camera.panY + (y - fit.cy) * scale,
    };
  }

  function roundRectPath(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  }

  // ---------------------------------------------------------------------------
  // Canvas drawing
  // ---------------------------------------------------------------------------

  function boxesOverlap(a, b) {
    return !(a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y);
  }

  function boxCollidesCircle(box, point, radius) {
    const cx = clamp(point.x, box.x, box.x + box.width);
    const cy = clamp(point.y, box.y, box.y + box.height);
    return (point.x - cx) ** 2 + (point.y - cy) ** 2 < radius ** 2;
  }

  function drawDust(now, theme) {
    for (const mote of DUST) {
      const x = mote.x * view.width + Math.sin((now / 12000) * mote.speed + mote.phase) * 22;
      const y = mote.y * view.height + Math.cos((now / 14500) * mote.speed + mote.phase) * 15;
      const alpha = mote.a * (0.62 + 0.38 * Math.sin((now / 1500) * mote.speed + mote.phase));
      const tint = theme.dust;
      ctx.fillStyle = `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTwinkleStars(now) {
    const dark = state.theme === 'dark';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const star of BG_TWINKLE_STARS) {
      const x = star.x * view.width;
      const y = star.y * view.height;
      const twinkle = 0.5 + 0.5 * Math.sin(now * star.speed + star.phase);
      const alpha = star.alpha * (1 - star.strength + star.strength * twinkle) * (dark ? 1 : 0.56) * STARFIELD_STRENGTH;
      const starColor = dark ? star.color : star.lightColor;
      if (alpha < 0.015) continue;
      if (star.glow) {
        const glowRadius = star.size * 5.4;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
        glow.addColorStop(0, rgba(starColor, alpha * 0.36));
        glow.addColorStop(0.5, rgba(starColor, alpha * 0.09));
        glow.addColorStop(1, rgba(starColor, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = rgba(starColor, Math.min(1, alpha * 1.16));
      ctx.beginPath();
      ctx.arc(x, y, star.size * (0.9 + 0.2 * twinkle), 0, Math.PI * 2);
      ctx.fill();
      if (star.spike && dark) {
        const length = star.size * (3.8 + 2 * twinkle);
        ctx.strokeStyle = rgba('#e8f1ff', alpha * 0.5);
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(x - length, y);
        ctx.lineTo(x + length, y);
        ctx.moveTo(x, y - length);
        ctx.lineTo(x, y + length);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawGlowingStar(point, radius, color, theme, options = {}) {
    const {
      alpha = 1,
      hovered = false,
      selected = false,
      searchHit = false,
      pulse = 0.5,
      ghost = false,
      phase = 0,
      spikes = false,
      luminance = 1,
      ringless = false,
      hoverPulse = 0,
    } = options;
    if (alpha < 0.03 || radius <= 0.3) return;
    const focused = selected || searchHit || hovered;
    const hoverFlash = ringless && hovered ? clamp(Number(hoverPulse) || 0, 0, 1) : 0;
    const glowBoost = (ringless && focused ? (selected ? 1.34 : hovered ? 1.22 : 1.12) : 1) *
      (1 + hoverFlash * 0.34);
    const lightAlpha = clamp(alpha * clamp(Number(luminance) || 0, 0, 1) *
      (ringless && focused ? 1.08 + hoverFlash * 0.22 : 1), 0, 1);
    ctx.save();
    ctx.globalAlpha = lightAlpha;

    const breathe = 0.5 + 0.5 * Math.sin(currentNow / 780 + phase);
    const glowRadius = radius * (ghost ? 2.7 : 3.15) * (0.96 + 0.04 * breathe) *
      (ringless && focused ? (selected ? 1.28 : hovered ? 1.18 : 1.1) : 1) *
      (1 + hoverFlash * 0.16);
    const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, glowRadius);
    glow.addColorStop(0, rgba(color, (ghost ? 0.26 : 0.33) * glowBoost * (0.88 + 0.12 * breathe)));
    glow.addColorStop(0.32, rgba(color, (ghost ? 0.08 : 0.11) * glowBoost * (0.88 + 0.12 * breathe)));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(point.x, point.y, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    if (spikes) {
      const span = radius * (ghost ? 1.8 : 2.35) * (0.92 + 0.12 * breathe);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(0.65, radius * 0.045);
      const spike = (ax, ay, length, strength) => {
        const gradient = ctx.createLinearGradient(
          point.x - ax * length,
          point.y - ay * length,
          point.x + ax * length,
          point.y + ay * length,
        );
        gradient.addColorStop(0, rgba('#ffffff', 0));
        gradient.addColorStop(0.47, rgba('#ffffff', strength));
        gradient.addColorStop(0.53, rgba('#ffffff', strength));
        gradient.addColorStop(1, rgba('#ffffff', 0));
        ctx.strokeStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(point.x - ax * length, point.y - ay * length);
        ctx.lineTo(point.x + ax * length, point.y + ay * length);
        ctx.stroke();
      };
      spike(1, 0, span, 0.34 * (1 + hoverFlash * 0.5));
      spike(0, 1, span, 0.34 * (1 + hoverFlash * 0.5));
      spike(0.7071, 0.7071, span * 0.56, 0.17 * (1 + hoverFlash * 0.5));
      spike(0.7071, -0.7071, span * 0.56, 0.17 * (1 + hoverFlash * 0.5));
      ctx.restore();
    }

    ctx.globalAlpha = alpha;
    if (!ringless && focused) {
      const ringRadius = radius + (selected ? 5.5 + pulse * 1.5 : 4);
      ctx.lineWidth = selected ? 1.6 : 1.1;
      ctx.strokeStyle = selected
        ? rgba(theme.selectedRing, 0.9)
        : (searchHit ? rgba(color, 0.9) : rgba(theme.selectedRing, 0.78));
      ctx.save();
      if (searchHit && !selected) {
        ctx.setLineDash([3, 4]);
        ctx.lineDashOffset = -currentNow / 85;
      } else if (hovered && !selected) {
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -currentNow / 55;
      }
      ctx.beginPath();
      ctx.arc(point.x, point.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (selected) {
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(color, 0.58);
        ctx.setLineDash([2, 8]);
        ctx.lineDashOffset = currentNow / 34;
        ctx.beginPath();
        ctx.arc(point.x, point.y, ringRadius + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (hovered) {
        ctx.save();
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.strokeStyle = rgba(color, 0.95);
        const startAngle = currentNow / 900 + phase;
        ctx.beginPath();
        ctx.arc(point.x, point.y, ringRadius + 3, startAngle, startAngle + Math.PI * 0.72);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.globalAlpha = lightAlpha;
    const core = ctx.createRadialGradient(
      point.x,
      point.y,
      0,
      point.x,
      point.y,
      radius,
    );
    core.addColorStop(0, '#ffffff');
    if (ghost) {
      core.addColorStop(0.2, '#f4f8ff');
      core.addColorStop(0.5, rgba(color, 0.8));
      core.addColorStop(0.8, rgba(color, 0.2));
      core.addColorStop(1, rgba(color, 0));
    } else {
      core.addColorStop(0.24, '#f8fbff');
      core.addColorStop(0.56, rgba(color, 0.9));
      core.addColorStop(0.82, rgba(color, 0.24));
      core.addColorStop(1, rgba(color, 0));
    }
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const cNodeLookCache = new Map();

  function cNodeLook(groupId, starId, brightnessScore) {
    const key = String(groupId) + '|' + String(starId) + '|' + Number(brightnessScore || 0).toFixed(4);
    if (!cNodeLookCache.has(key)) {
      cNodeLookCache.set(key, STARFIELD_LOOK.buildNodeLook(groupId, starId, brightnessScore));
    }
    return cNodeLookCache.get(key);
  }

  function cCoreVisualRadius(core, fitScale, zoom) {
    if (!C_STARFIELD) return core.r * fitScale * zoom;
    return STARFIELD_LOOK.nodeVisualRadius(core.r * fitScale, zoom);
  }

  function cCoreHitRadius(core, fitScale, zoom) {
    if (!C_STARFIELD) return core.r * fitScale * zoom + 5;
    return STARFIELD_LOOK.nodeHitRadius(cCoreVisualRadius(core, fitScale, zoom));
  }

  function cDetailNodeVisualRadius(node, zoom) {
    if (!C_STARFIELD || node.kind === 'ghost') return node.r * zoom;
    return STARFIELD_LOOK.nodeVisualRadius(node.r, zoom);
  }

  function cDetailNodeHitRadius(node, zoom) {
    if (!C_STARFIELD || node.kind === 'ghost') return node.r * zoom + 6;
    return STARFIELD_LOOK.nodeHitRadius(cDetailNodeVisualRadius(node, zoom));
  }

  function drawCNodeStar(point, visualRadius, groupId, starId, brightnessScore, projectColor, theme, options = {}) {
    const {
      alpha = 1,
      hovered = false,
      selected = false,
      searchHit = false,
      pulse = 0.5,
      phase = 0,
      ringless = false,
      hoverPulse = 0,
    } = options;
    if (alpha < 0.03 || visualRadius <= 0.3) return;
    const look = cNodeLook(groupId, starId, brightnessScore);
    if (!look) return;
    const focused = selected || hovered || searchHit;
    const hoverFlash = ringless && hovered ? clamp(Number(hoverPulse) || 0, 0, 1) : 0;
    const lightBoost = (ringless && focused ? (selected ? 1.14 : hovered ? 1.07 : 1.04) : 1) *
      (1 + hoverFlash * 0.22);
    if (ringless && focused) {
      const bloom = (selected ? 0.34 : hovered ? 0.24 : 0.16) * (1 + hoverFlash * 0.5);
      const bloomRadius = visualRadius * (selected ? 3.8 : hovered ? 3.3 : 2.9) * (1 + hoverFlash * 0.16);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      STARFIELD_CANVAS.drawGlow(
        ctx,
        point.x,
        point.y,
        bloomRadius,
        look.rgb,
        bloom * alpha * cNodeLuminance(brightnessScore),
      );
      ctx.restore();
    }
    const sprite = STARFIELD_CANVAS.starSprite(look.spectral, 'hero');
    ctx.save();
    ctx.globalAlpha = clamp(alpha * cNodeLuminance(brightnessScore) * lightBoost, 0, 1);
    ctx.globalCompositeOperation = 'source-over';
    const diameter = visualRadius * 2;
    ctx.drawImage(sprite, point.x - diameter / 2, point.y - diameter / 2, diameter, diameter);
    ctx.restore();

    if (look.spikes) {
      const sparkStrength = ringless && focused ? (selected ? 1.25 : hovered ? 1.14 : 1.07) : 1;
      STARFIELD_CANVAS.drawSpikes(
        ctx,
        point.x,
        point.y,
        visualRadius * 1.85 * sparkStrength,
        0.48 * look.flux * alpha * (1 + hoverFlash * 0.38),
        look.rgb,
      );
    }

    if (!ringless) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(2, 4, 10, 0.32)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, visualRadius * 1.02, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 1.35;
      ctx.strokeStyle = rgba(projectColor, 0.9);
      ctx.beginPath();
      ctx.arc(point.x, point.y, visualRadius * 1.02, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (!ringless && focused) {
      const ringRadius = visualRadius + (selected ? 5.5 + pulse * 1.5 : 4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = selected ? 1.6 : 1.1;
      ctx.strokeStyle = selected
        ? rgba(theme.selectedRing, 0.9)
        : (searchHit ? rgba(projectColor, 0.9) : rgba(theme.selectedRing, 0.78));
      if (searchHit && !selected) {
        ctx.setLineDash([3, 4]);
        ctx.lineDashOffset = -currentNow / 85;
      } else if (hovered && !selected) {
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -currentNow / 55;
      }
      ctx.beginPath();
      ctx.arc(point.x, point.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (selected) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(projectColor, 0.58);
        ctx.setLineDash([2, 8]);
        ctx.lineDashOffset = currentNow / 34;
        ctx.beginPath();
        ctx.arc(point.x, point.y, ringRadius + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (hovered) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.strokeStyle = rgba(projectColor, 0.95);
        const startAngle = currentNow / 900 + phase;
        ctx.beginPath();
        ctx.arc(point.x, point.y, ringRadius + 3, startAngle, startAngle + Math.PI * 0.72);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // C v2 starfield: project the catalog's low-frequency layers and star glints
  // ---------------------------------------------------------------------------

  function starfieldProjectLocal(matrix, center, radius, x, y, z) {
    const px = matrix[0] * x + matrix[1] * y + matrix[2] * z;
    const py = matrix[3] * x + matrix[4] * y + matrix[5] * z;
    const zView = matrix[6] * x + matrix[7] * y + matrix[8] * z;
    const factor = VOLUME_CAMERA_DISTANCE / Math.max(0.35, VOLUME_CAMERA_DISTANCE - zView);
    return {
      x: center.x + px * factor * radius,
      y: center.y + py * factor * radius,
      z: zView,
      factor,
    };
  }

  function collectCStarfieldData(now, hoverGalaxy) {
    if (!C_STARFIELD || !graph || graph.layer !== 'overview') return [];
    const scale = graph.fit.scale * camera.zoom;
    const items = [];
    for (const galaxy of graph.galaxies) {
      const catalog = galaxy.visualCatalog;
      if (!catalog) continue;
      const center = worldToScreen(galaxy.x, galaxy.y);
      const radius = galaxy.radius * scale;
      if (radius <= 1) continue;
      if (center.x + radius * 1.15 < -80 || center.x - radius * 1.15 > view.width + 80 ||
        center.y + radius * 1.15 < -80 || center.y - radius * 1.15 > view.height + 80) {
        continue;
      }
      const tier = STARFIELD_LOOK.tierForRadius(radius);
      const targetFraction = STARFIELD_LOOK.LOD_FRACTIONS[tier];
      let displayFraction = Number.isFinite(Number(galaxy.visualLodFraction))
        ? Number(galaxy.visualLodFraction)
        : targetFraction;
      const lastLodAt = Number(galaxy.visualLodAt);
      if (reducedMotion) {
        displayFraction = targetFraction;
      } else if (lastLodAt > 0) {
        const dt = clamp(now - lastLodAt, 0, 100);
        if (dt > 0) {
          displayFraction += (targetFraction - displayFraction) * (1 - Math.exp(-dt / 120));
          if (Math.abs(targetFraction - displayFraction) < 0.0005) displayFraction = targetFraction;
        }
      }
      galaxy.visualLodFraction = displayFraction;
      galaxy.visualLodAt = now;
      const visibleCount = Math.max(1, Math.min(
        catalog.stars.length,
        Math.round(catalog.stars.length * displayFraction),
      ));
      items.push({
        galaxy,
        catalog,
        center,
        radius,
        tier,
        visibleCount,
        matrix: galaxyMatrix(galaxy, now),
        alpha: hoverGalaxy && hoverGalaxy !== galaxy.groupId ? 0.46 : 1,
      });
    }
    return items;
  }

  function drawCStarfieldOverlay(dataList) {
    if (!C_STARFIELD || !dataList.length) return;
    const look = STARFIELD_LOOK;
    const layer = STARFIELD_CANVAS;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const data of dataList) {
      const { catalog, matrix, center, radius, tier, alpha } = data;
      for (const glow of catalog.glows) {
        const projected = starfieldProjectLocal(matrix, center, radius, glow.x, glow.y, glow.z);
        if (projected.x < -160 || projected.x > view.width + 160 || projected.y < -160 || projected.y > view.height + 160) continue;
        const glowRadius = look.clamp(glow.size * radius, 3, look.GLOW_RADIUS_CAP_BY_TIER[tier]);
        const depth = look.clamp(0.72 + 0.28 * projected.factor, 0.7, 1.12);
        layer.drawGlow(
          ctx,
          projected.x,
          projected.y,
          glowRadius,
          glow.rgb,
          glow.alpha * depth * look.GLOW_ALPHA_BY_TIER[tier] * alpha,
        );
      }
      for (const knot of catalog.hii) {
        const projected = starfieldProjectLocal(matrix, center, radius, knot.x, knot.y, knot.z);
        if (projected.x < -80 || projected.x > view.width + 80 || projected.y < -80 || projected.y > view.height + 80) continue;
        const gasRadius = look.clamp(knot.size * radius * 1.35, 3, 50);
        const depth = look.clamp(0.72 + 0.28 * projected.factor, 0.7, 1.12);
        layer.drawGas(
          ctx,
          projected.x,
          projected.y,
          gasRadius,
          knot.rgb,
          knot.alpha * look.HII_ALPHA_BY_TIER[tier] * depth * alpha,
        );
      }
    }

    for (const data of dataList) {
      if (data.tier < 2) continue;
      const { catalog, matrix, center, radius, tier, alpha } = data;
      const spikeQuota = Math.max(1, Math.round(catalog.stars.length * look.SPIKE_QUOTA));
      const visibleSpikes = Math.min(data.visibleCount, spikeQuota);
      const sizeScale = look.FIELD_STAR_SIZE_BY_TIER[tier];
      const alphaScale = look.FIELD_STAR_ALPHA_BY_TIER[tier] * (Number(catalog.style && catalog.style.starGain) || 1);
      for (let index = 0; index < visibleSpikes; index += 1) {
        const star = catalog.stars[index];
        if (!star || !star.spike) continue;
        const projected = starfieldProjectLocal(matrix, center, radius, star.x, star.y, star.z);
        if (projected.x < -80 || projected.x > view.width + 80 || projected.y < -80 || projected.y > view.height + 80) continue;
        const visual = look.starVisual(star.flux);
        const length = look.clamp((visual.haloPx * 1.85 + 6) * sizeScale, 6, 84);
        const depth = look.clamp(projected.factor, 0.55, 1.28);
        const starAlpha = (0.25 + 0.75 * Math.pow(star.flux, 0.52)) * alphaScale * alpha *
          look.clamp(0.86 + 0.14 * depth, 0.82, 1.12);
        layer.drawSpikes(
          ctx,
          projected.x,
          projected.y,
          length,
          0.58 * starAlpha,
          (look.SPECTRAL[star.spectral] || look.SPECTRAL.A).rgb,
        );
      }
    }

    for (const data of dataList) {
      const { catalog, matrix, center, radius, tier, alpha } = data;
      if (!catalog.dusts || !catalog.dusts.length) continue;
      for (const dust of catalog.dusts) {
        const projected = starfieldProjectLocal(matrix, center, radius, dust.x, dust.y, dust.z);
        if (projected.x < -120 || projected.x > view.width + 120 || projected.y < -120 || projected.y > view.height + 120) continue;
        const dustRadius = look.clamp(dust.size * radius * 1.1, 3, 110);
        layer.drawDust(ctx, projected.x, projected.y, dustRadius, dust.alpha * alpha);
      }
    }

    ctx.restore();
  }

  function draw(now) {
    if (!graph || !graph.fit || !view.width || !view.height) return;
    if (VOLUMETRIC_3D) advanceVolumetricState(now);
    ensureBackdrop();
    currentNow = now;
    const theme = canvasThemes[state.theme] || canvasThemes.dark;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);
    if (backdropCanvas) ctx.drawImage(backdropCanvas, 0, 0, view.width, view.height);
    if (C_STARFIELD && cBackground) {
      STARFIELD_CANVAS.drawCBackgroundTwinkle(ctx, cBackground, now, reducedMotion);
    } else {
      drawTwinkleStars(now);
    }
    drawDust(now, theme);
    if (graph.layer === 'overview') drawOverview(now, theme);
    else drawDetail(now, theme);
    syncCStarfieldHint();
  }

  function drawGalaxyLinks(theme, linkList, hoverGalaxy, now) {
    const maxSum = Math.max(1, ...linkList.map((link) => link.sum));
    const strengthWidth = (sum) => 1 + 2.4 * (sum / maxSum);
    for (const link of linkList) {
      const a = link.aGalaxy;
      const b = link.bGalaxy;
      if (!a || !b) continue;
      const aPoint = worldToScreen(a.x, a.y);
      const bPoint = worldToScreen(b.x, b.y);
      const dx = bPoint.x - aPoint.x;
      const dy = bPoint.y - aPoint.y;
      const length = Math.hypot(dx, dy) || 1;
      const bend = Math.min(74, length * 0.15) * (a.groupId < b.groupId ? 1 : -1);
      const incident = Boolean(hoverGalaxy && (a.groupId === hoverGalaxy || b.groupId === hoverGalaxy));
      const normalized = link.sum / maxSum;
      let alpha = 0.08 + 0.25 * normalized;
      if (hoverGalaxy) alpha = incident ? Math.max(alpha * 1.6, 0.38) : alpha * 0.34;
      if (state.theme === 'light') alpha *= 1.15;
      const controlX = (aPoint.x + bPoint.x) / 2 - (dy / length) * bend;
      const controlY = (aPoint.y + bPoint.y) / 2 + (dx / length) * bend;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = strengthWidth(link.sum) * (incident ? 1.15 : 1);
      ctx.strokeStyle = rgba(mixColors(a.color, b.color), Math.min(0.58, alpha));
      ctx.setLineDash([2, 7]);
      ctx.beginPath();
      ctx.moveTo(aPoint.x, aPoint.y);
      ctx.quadraticCurveTo(controlX, controlY, bPoint.x, bPoint.y);
      ctx.stroke();
      ctx.restore();
      let flowAlpha = Math.min(0.86, alpha + 0.24);
      if (hoverGalaxy && !incident) flowAlpha *= 0.55;
      const flowSpeed = (0.000045 + normalized * 0.000065) * (incident ? 1.4 : 1);
      const basePhase = hash01(a.groupId + '>' + b.groupId, 'flow');
      for (let particle = 0; particle < 2; particle += 1) {
        const t = (now * flowSpeed + basePhase + particle * 0.52) % 1;
        const point = quadraticPoint(aPoint.x, aPoint.y, controlX, controlY, bPoint.x, bPoint.y, t);
        paintFlowDot(point.x, point.y, 1.15 + normalized * 1.1, mixColors(a.color, b.color), flowAlpha);
      }
    }
  }

  function quadraticPoint(p0x, p0y, cx, cy, p1x, p1y, t) {
    const inverse = 1 - t;
    return {
      x: inverse * inverse * p0x + 2 * inverse * t * cx + t * t * p1x,
      y: inverse * inverse * p0y + 2 * inverse * t * cy + t * t * p1y,
    };
  }

  function easeInOutSine(value) {
    const t = clamp(Number(value) || 0, 0, 1);
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  function detailEdgeBaseStyle(edge) {
    return {
      alpha: edge.cross ? 0.065 + edge.weight * 0.21 : 0.105 + edge.weight * 0.33,
      width: (0.55 + edge.weight * 2.55) * (edge.cross ? 0.82 : 1),
    };
  }

  function detailEdgeCStyle(edge) {
    return {
      alpha: edge.cross ? 0.16 + edge.weight * 0.26 : 0.20 + edge.weight * 0.32,
      width: (0.34 + edge.weight * 1.35) * (edge.cross ? 0.84 : 1),
    };
  }

  function detailEdgeStrokeStyle(color, alpha, source, target) {
    const length = Math.hypot(target.x - source.x, target.y - source.y);
    if (length < 36) return rgba(color, alpha);
    const fade = Math.min(0.18, 18 / length);
    const gradient = ctx.createLinearGradient(source.x, source.y, target.x, target.y);
    gradient.addColorStop(0, rgba(color, 0));
    gradient.addColorStop(fade, rgba(color, alpha));
    gradient.addColorStop(1 - fade, rgba(color, alpha));
    gradient.addColorStop(1, rgba(color, 0));
    return gradient;
  }

  function detailEdgeRoute(edge, source, target) {
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const length = Math.hypot(dx, dy) || 1;
    let bend = 0;
    let curved = false;
    if (Number.isFinite(edge.bend) && edge.bend !== 0) {
      const scale = graph && graph.fit ? graph.fit.scale * camera.zoom : 1;
      bend = edge.bend * scale;
      curved = true;
    } else if (edge.cross) {
      bend = Math.min(36, length * 0.08) * (edge.source % 2 === 0 ? 1 : -1);
      curved = true;
    }
    return {
      controlX: (source.x + target.x) / 2 - (dy / length) * bend,
      controlY: (source.y + target.y) / 2 + (dx / length) * bend,
      curved,
    };
  }

  function pointToCurveDistance(px, py, source, controlX, controlY, target, steps = 14) {
    let previous = source;
    let best = Infinity;
    for (let step = 1; step <= steps; step += 1) {
      const point = quadraticPoint(source.x, source.y, controlX, controlY, target.x, target.y, step / steps);
      best = Math.min(best, pointToSegmentDistance(px, py, previous.x, previous.y, point.x, point.y));
      previous = point;
    }
    return best;
  }

  function detailEdgeFlow(edge, now, active) {
    const speed = 0.000045 + edge.weight * 0.000075 + (active ? 0.00003 : 0);
    const seed = Number.isFinite(edge.flowPhase)
      ? edge.flowPhase
      : hash01(edge.source + ':' + edge.target, 'edge-flow');
    const phase = ((now * speed + seed) % 1 + 1) % 1;
    const base = C_SEMANTIC_NODE_ENCODING ? detailEdgeCStyle(edge) : detailEdgeBaseStyle(edge);
    return {
      phase,
      eased: easeInOutSine(phase),
      envelope: Math.sin(Math.PI * phase),
      peakAlpha: Math.min(C_SEMANTIC_NODE_ENCODING ? 0.33 : 0.42, base.alpha + (C_SEMANTIC_NODE_ENCODING ? 0.06 : 0.09)),
      radius: 0.72 + edge.weight * 0.62,
    };
  }

  function detailHoverAge(now = performance.now()) {
    if (state.hoverNode == null) return Infinity;
    return Math.max(0, now - (Number(state.hoverStartedAt) || 0));
  }

  function detailHoverReady(now = performance.now()) {
    return reducedMotion || detailHoverAge(now) >= C_DETAIL_HOVER_INTENT_MS;
  }

  function detailHoverNodePulse(index, now = performance.now()) {
    if (!C_SEMANTIC_NODE_ENCODING || reducedMotion || state.hoverNode !== index) return 0;
    const progress = detailHoverAge(now) / C_DETAIL_HOVER_PULSE_MS;
    if (progress >= 1 || progress <= 0) return 0;
    return Math.sin(Math.PI * progress);
  }

  function detailHoverEdgeReveal(index, edge, now = performance.now()) {
    if (!C_SEMANTIC_NODE_ENCODING || reducedMotion) return 1;
    if (state.hoverNode == null) return 1;
    if (graph && graph.activeEdges && graph.activeEdges.has(index)) return 1;
    if (edge.source !== state.hoverNode && edge.target !== state.hoverNode) return 1;
    const age = detailHoverAge(now);
    if (!Number.isFinite(age) || age < C_DETAIL_HOVER_INTENT_MS) return 1;
    const delay = hash01(edge.source + ':' + edge.target, 'edge-stagger') * C_DETAIL_EDGE_STAGGER_MS;
    return easeInOutSine(clamp((age - C_DETAIL_HOVER_INTENT_MS - delay) / C_DETAIL_EDGE_REVEAL_MS, 0, 1));
  }

  function detailFocusState(now = performance.now()) {
    if (!C_SEMANTIC_NODE_ENCODING || !graph || graph.layer !== 'detail') return null;
    const focusNodes = new Set();
    const focusEdges = new Set();
    if (graph.hasActiveSelection && graph.selectedNodeIndex != null) {
      for (const nodeIndex of graph.activeNodes || []) focusNodes.add(nodeIndex);
      for (const edgeIndex of graph.activeEdges || []) focusEdges.add(edgeIndex);
    }
    if (state.hoverNode != null && graph.nodes[state.hoverNode] && detailHoverReady(now)) {
      const hoverNodeIndex = state.hoverNode;
      focusNodes.add(hoverNodeIndex);
      for (let index = 0; index < graph.edges.length; index += 1) {
        const edge = graph.edges[index];
        if (edge.source === hoverNodeIndex || edge.target === hoverNodeIndex) {
          focusEdges.add(index);
          focusNodes.add(edge.source);
          focusNodes.add(edge.target);
        }
      }
    }
    return focusNodes.size ? { focusNodes, focusEdges } : null;
  }

  function detailEdgeDisplayState(index, edge, focus, zoom) {
    if (!C_SEMANTIC_NODE_ENCODING) {
      const base = detailEdgeBaseStyle(edge);
      return {
        mode: 'legacy',
        visible: true,
        alpha: base.alpha,
        width: base.width * clamp(zoom, 0.7, 1.8),
        dash: edge.cross ? [4, 5] : [],
        flowEnabled: !reducedMotion,
        glow: false,
        endpointFade: false,
      };
    }
    if (focus) {
      if (!focus.focusEdges.has(index)) {
        return { mode: 'hidden', visible: false, alpha: 0, width: 0, dash: [], flowEnabled: false, glow: false, endpointFade: false };
      }
      const base = detailEdgeCStyle(edge);
      return {
        mode: 'focus',
        visible: true,
        alpha: base.alpha,
        width: base.width * clamp(zoom, 0.7, 1.8),
        dash: edge.cross ? [4, 5] : [],
        flowEnabled: !reducedMotion,
        glow: true,
        endpointFade: true,
      };
    }
    return { mode: 'hidden', visible: false, alpha: 0, width: 0, dash: [], flowEnabled: false, glow: false, endpointFade: false };
  }

  function detailVisibleEdgeSet() {
    if (!C_SEMANTIC_NODE_ENCODING || !graph || graph.layer !== 'detail') return null;
    const focus = detailFocusState();
    if (focus) return focus.focusEdges;
    return new Set();
  }

  function detailHoverFadeState(now = performance.now()) {
    if (!C_SEMANTIC_NODE_ENCODING || !graph || graph.layer !== 'detail' || !graph.hoverFade) return null;
    if (reducedMotion) {
      graph.hoverFade = null;
      return null;
    }
    const progress = clamp((now - graph.hoverFade.startedAt) / graph.hoverFade.duration, 0, 1);
    if (progress >= 1) {
      graph.hoverFade = null;
      return null;
    }
    return {
      edges: graph.hoverFade.edges,
      startReveals: graph.hoverFade.startReveals,
      factor: 1 - easeInOutSine(progress),
    };
  }

  function beginDetailHoverEdgeFade(hoverNodeIndex) {
    if (!C_SEMANTIC_NODE_ENCODING || !graph || graph.layer !== 'detail') return;
    if (reducedMotion || !detailHoverReady(performance.now())) return;
    if (state.selectedStar != null || graph.hasActiveSelection) return;
    const nodeIndex = Number(hoverNodeIndex);
    if (hoverNodeIndex == null || !graph.nodes[nodeIndex]) return;
    const edges = new Set();
    graph.edges.forEach((edge, index) => {
      if (edge.source === nodeIndex || edge.target === nodeIndex) edges.add(index);
    });
    if (!edges.size) return;
    const now = performance.now();
    const startReveals = new Map();
    for (const index of edges) {
      startReveals.set(index, detailHoverEdgeReveal(index, graph.edges[index], now));
    }
    graph.hoverFade = {
      edges,
      startedAt: now,
      duration: C_DETAIL_HOVER_FADE_MS,
      startReveals,
    };
  }

  function detailSegmentsIntersect(a, b, c, d) {
    const epsilon = 1e-7;
    const abC = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const abD = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
    const cdA = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
    const cdB = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
    return ((abC > epsilon && abD < -epsilon) || (abC < -epsilon && abD > epsilon)) &&
      ((cdA > epsilon && cdB < -epsilon) || (cdA < -epsilon && cdB > epsilon));
  }

  function routeDetailEdges(nodes, edges) {
    const count = edges.length;
    if (!count) {
      return { edgeCount: 0, curvedEdges: 0, straightCrossings: 0, crossings: 0, passes: 0 };
    }
    const factors = [0.04, 0.075, 0.11];
    const sharesEndpoint = (a, b) => {
      const edgeA = edges[a];
      const edgeB = edges[b];
      return edgeA.source === edgeB.source || edgeA.source === edgeB.target ||
        edgeA.target === edgeB.source || edgeA.target === edgeB.target;
    };
    const samplePolyline = (source, controlX, controlY, target) => {
      const points = [];
      for (let step = 0; step <= 10; step += 1) {
        points.push(quadraticPoint(source.x, source.y, controlX, controlY, target.x, target.y, step / 10));
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const point of points) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
      return { points, minX, minY, maxX, maxY };
    };
    const candidates = edges.map((edge) => {
      const source = nodes[edge.source];
      const target = nodes[edge.target];
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const length = Math.hypot(dx, dy) || 1;
      return factors.flatMap((factor) => {
        const bend = Math.min(56, Math.max(7, length * factor));
        return [bend, -bend];
      }).map((bend) => ({
        bend,
        polyline: samplePolyline(
          source,
          (source.x + target.x) / 2 - (dy / length) * bend,
          (source.y + target.y) / 2 + (dx / length) * bend,
          target,
        ),
      }));
    });
    const curvesCross = (a, b) => {
      if (a.polyline.maxX < b.polyline.minX || b.polyline.maxX < a.polyline.minX ||
          a.polyline.maxY < b.polyline.minY || b.polyline.maxY < a.polyline.minY) {
        return false;
      }
      const aPoints = a.polyline.points;
      const bPoints = b.polyline.points;
      for (let aIndex = 0; aIndex < aPoints.length - 1; aIndex += 1) {
        for (let bIndex = 0; bIndex < bPoints.length - 1; bIndex += 1) {
          if (detailSegmentsIntersect(aPoints[aIndex], aPoints[aIndex + 1], bPoints[bIndex], bPoints[bIndex + 1])) {
            return true;
          }
        }
      }
      return false;
    };
    let straightCrossings = 0;
    for (let first = 0; first < count; first += 1) {
      const a = edges[first];
      for (let second = first + 1; second < count; second += 1) {
        if (sharesEndpoint(first, second)) continue;
        const b = edges[second];
        if (detailSegmentsIntersect(
          nodes[a.source], nodes[a.target], nodes[b.source], nodes[b.target],
        )) straightCrossings += 1;
      }
    }
    const choices = edges.map((edge) => (
      hash01(edge.source + ':' + edge.target, 'edge-bend') >= 0.5 ? 0 : 1
    ));
    const scoreFor = (index, candidate) => {
      let score = 0;
      for (let other = 0; other < count; other += 1) {
        if (other === index || sharesEndpoint(index, other)) continue;
        if (curvesCross(candidate, candidates[other][choices[other]])) score += 1;
      }
      return score;
    };
    let passes = 0;
    for (let pass = 0; pass < 4; pass += 1) {
      passes += 1;
      let changed = false;
      for (let index = 0; index < count; index += 1) {
        let bestIndex = choices[index];
        let bestScore = scoreFor(index, candidates[index][bestIndex]);
        for (let candidateIndex = 0; candidateIndex < candidates[index].length; candidateIndex += 1) {
          if (candidateIndex === choices[index]) continue;
          const score = scoreFor(index, candidates[index][candidateIndex]);
          if (score < bestScore) {
            bestScore = score;
            bestIndex = candidateIndex;
          }
        }
        if (bestIndex !== choices[index]) {
          choices[index] = bestIndex;
          changed = true;
        }
      }
      if (!changed) break;
    }
    for (let index = 0; index < count; index += 1) {
      edges[index].bend = candidates[index][choices[index]].bend;
    }
    let crossings = 0;
    for (let first = 0; first < count; first += 1) {
      for (let second = first + 1; second < count; second += 1) {
        if (sharesEndpoint(first, second)) continue;
        if (curvesCross(candidates[first][choices[first]], candidates[second][choices[second]])) crossings += 1;
      }
    }
    return {
      edgeCount: count,
      curvedEdges: count,
      straightCrossings,
      crossings,
      passes,
    };
  }

  function paintFlowDot(x, y, radius, color, alpha) {
    const a = clamp(alpha, 0, 0.96);
    ctx.save();
    ctx.fillStyle = rgba(color, a * 0.32);
    ctx.beginPath();
    ctx.arc(x, y, radius * 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba(color, a);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba('#ffffff', a * 0.8);
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function addRipple(x, y, color, maxRadius, duration = 980) {
    ripples.push({ x, y, color, maxRadius, start: performance.now(), duration });
    if (ripples.length > 8) ripples.splice(0, ripples.length - 8);
  }

  function addStarRipple(starId) {
    if (!graph || graph.layer !== 'detail') return;
    if (C_SEMANTIC_NODE_ENCODING) return;
    const index = graph.nodeByStarId.get(starId);
    if (index == null) return;
    const node = graph.nodes[index];
    const world = nodeWorldPosition(node, currentNow);
    const visualRadius = cDetailNodeVisualRadius(node, camera.zoom);
    addRipple(world.x, world.y, node.color, 92 + visualRadius * 3);
  }

  function drawRipples(now) {
    for (let index = ripples.length - 1; index >= 0; index -= 1) {
      const ripple = ripples[index];
      const progress = (now - ripple.start) / ripple.duration;
      if (progress >= 1) {
        ripples.splice(index, 1);
        continue;
      }
      if (progress < 0) continue;
      const center = worldToScreen(ripple.x, ripple.y);
      const scale = graph.fit.scale * camera.zoom;
      const eased = 1 - (1 - progress) ** 2;
      ctx.save();
      for (let ring = 0; ring < 2; ring += 1) {
        const delay = ring * 0.14;
        const localProgress = clamp(progress - delay, 0, 1);
        if (localProgress <= 0) continue;
        const radius = (ripple.maxRadius * scale) * (0.2 + 0.8 * eased) * (1 + ring * 0.28);
        ctx.strokeStyle = rgba(ripple.color, (1 - localProgress) ** 1.6 * (ring === 0 ? 0.72 : 0.4));
        ctx.lineWidth = ring === 0 ? 1.7 : 1;
        ctx.beginPath();
        ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawShootingStar(now, theme) {
    const period = 15000;
    const local = (now + 3600) % period;
    if (local > 1500) return;
    const cycle = Math.floor((now + 3600) / period);
    const headX = view.width * (0.12 + 0.55 * hash01(cycle, 'shoot-x'));
    const headY = view.height * (0.06 + 0.22 * hash01(cycle, 'shoot-y'));
    const direction = hash01(cycle, 'shoot-dir') > 0.5 ? 1 : -1;
    const angle = 0.38 + 0.28 * hash01(cycle, 'shoot-angle');
    const travel = Math.min(view.width, view.height) * 0.34;
    const t = local / 1500;
    const x = headX + Math.cos(angle) * travel * t * direction;
    const y = headY + Math.sin(angle) * travel * t;
    const tailLength = 68 + 34 * hash01(cycle, 'shoot-tail');
    const tailX = x - Math.cos(angle) * tailLength * direction;
    const tailY = y - Math.sin(angle) * tailLength;
    const fade = Math.sin(Math.PI * t);
    const gradient = ctx.createLinearGradient(tailX, tailY, x, y);
    const tint = theme.dust;
    gradient.addColorStop(0, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0)`);
    gradient.addColorStop(0.7, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${0.22 * fade})`);
    gradient.addColorStop(1, `rgba(255, 255, 255, ${0.7 * fade})`);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 255, 255, ${0.72 * fade})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function traceGalaxyDiskPath(galaxy, center, radius, localRadius, time) {
    const matrix = galaxyMatrix(galaxy, time);
    const steps = 72;
    ctx.beginPath();
    for (let step = 0; step <= steps; step += 1) {
      const angle = (step / steps) * Math.PI * 2;
      const local = projectGalaxyPoint(
        matrix,
        Math.cos(angle) * localRadius,
        Math.sin(angle) * localRadius,
        0,
      );
      const x = center.x + local.x * radius;
      const y = center.y + local.y * radius;
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }

  function drawOverview(now, theme) {
    const zoom = camera.zoom;
    const fitScale = graph.fit.scale;
    const scale = fitScale * zoom;
    const searchStarIds = new Set((state.search?.starHits || []).map((hit) => hit.star.id));
    const searchGalaxyIds = new Set((state.search?.starHits || []).map((hit) => hit.star.groupId));
    const hoverGalaxy = state.hoverGalaxy;
    const hoverCoreStar = state.hoverCoreStar;

    drawShootingStar(now, theme);
    drawGalaxyLinks(theme, graph.links, hoverGalaxy, now);

    const cStarfieldData = collectCStarfieldData(now, hoverGalaxy);
    let volumeRendered = false;
    if (VOLUMETRIC_3D && volumeRenderer && volumeRenderer.available) {
      const volumeGalaxies = [];
      if (starRendererActive) {
        for (const data of cStarfieldData) {
          volumeGalaxies.push({
            groupId: data.galaxy.groupId,
            catalog: data.catalog,
            visibleCount: data.visibleCount,
            tier: data.tier,
            x: data.center.x,
            y: data.center.y,
            radius: data.radius,
            alpha: data.alpha,
            quaternion: data.galaxy.orientationQ || VOLUMETRIC_MATH.identity(),
            starGain: data.catalog.style && data.catalog.style.starGain,
          });
        }
      } else {
        for (const galaxy of graph.galaxies) {
          const center = worldToScreen(galaxy.x, galaxy.y);
          const radius = galaxy.radius * scale;
          if (radius <= 1) continue;
          const dim = Boolean(hoverGalaxy && hoverGalaxy !== galaxy.groupId);
          volumeGalaxies.push({
            galaxy,
            x: center.x,
            y: center.y,
            radius,
            alpha: dim ? 0.46 : 1,
            quaternion: galaxy.orientationQ || VOLUMETRIC_MATH.identity(),
          });
        }
      }
      try {
        volumeRendered = Boolean(volumeRenderer.render({
          width: view.width,
          height: view.height,
          dpr: view.dpr,
          time: now,
          reducedMotion,
          galaxies: volumeGalaxies,
        }));
      } catch (error) {
        volumeRendered = false;
      }
      if (volumeRendered) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1;
        ctx.drawImage(volumeRenderer.canvas, 0, 0, view.width, view.height);
        ctx.restore();
      }
    }
    if (volumeRendered && starRendererActive) drawCStarfieldOverlay(cStarfieldData);

    const galaxyDrawing = [];
    const labelItems = [];
    for (const galaxy of graph.galaxies) {
      const center = worldToScreen(galaxy.x, galaxy.y);
      const radius = galaxy.radius * scale;
      if (radius <= 1) continue;
      const hovered = hoverGalaxy === galaxy.groupId;
      const dim = Boolean(hoverGalaxy && !hovered);
      const alpha = dim ? 0.46 : 1;
      const boost = hovered ? 1.14 : 1;
      const breath = 0.5 + 0.5 * Math.sin(now / 2100 + hash01(galaxy.groupId, 'breath') * Math.PI * 2);
      const matrix = galaxyMatrix(galaxy, now);
      galaxyDrawing.push({ galaxy, center, radius, hovered, dim });

      // Legacy 2D galaxy body, used by A/B and as the C fallback when WebGL
      // is unavailable. In volumetric mode the WebGL layer is the visible body.
      if (!volumeRendered) {
        // Outer nebula glow -------------------------------------------------
        const outerRadius = radius * 2.35 * (0.97 + 0.03 * breath);
        const outerGlow = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, outerRadius);
        outerGlow.addColorStop(0, rgba(galaxy.color, (0.17 + 0.04 * theme.nebulaBoost) * alpha * boost * (0.92 + 0.08 * breath)));
        outerGlow.addColorStop(0.32, rgba(galaxy.color, 0.095 * alpha * boost * (0.92 + 0.08 * breath)));
        outerGlow.addColorStop(0.68, rgba(galaxy.color, 0.025 * alpha * boost));
        outerGlow.addColorStop(1, rgba(galaxy.color, 0));
        ctx.fillStyle = outerGlow;
        ctx.beginPath();
        ctx.arc(center.x, center.y, outerRadius, 0, Math.PI * 2);
        ctx.fill();

        // Three-dimensional galaxy model. A detailed face-on sprite is projected
        // onto the disk plane with the real 3D orientation, then a sparse layer
        // of true 3D particles adds depth, movement and starlight.
        const sprite = getGalaxySprite(galaxy);
        ctx.save();
        ctx.globalAlpha = alpha * (hovered ? 1.06 : 1);
        ctx.translate(center.x, center.y);
        ctx.transform(
          matrix[0] * radius,
          matrix[3] * radius,
          matrix[1] * radius,
          matrix[4] * radius,
          0,
          0,
        );
        ctx.drawImage(
          sprite,
          -GALAXY_SPRITE_SPAN / 2,
          -GALAXY_SPRITE_SPAN / 2,
          GALAXY_SPRITE_SPAN,
          GALAXY_SPRITE_SPAN,
        );
        ctx.restore();

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const particle of galaxy.starParticles) {
          const projected = projectGalaxyPoint(matrix, particle.x, particle.y, particle.z);
          const x = center.x + projected.x * radius;
          const y = center.y + projected.y * radius;
          const twinkle = 0.55 + 0.45 * Math.sin(now * particle.speed + particle.phase);
          const particleAlpha = particle.alpha * alpha * (0.5 + 0.5 * twinkle) * (hovered ? 1.12 : 1);
          if (particleAlpha < 0.02) continue;
          const particleRadius = Math.max(0.45, particle.size * radius * (0.84 + 0.14 * Math.min(1.5, zoom)));
          if (particle.glow) {
            ctx.fillStyle = rgba(particle.color, particleAlpha * 0.22);
            ctx.beginPath();
            ctx.arc(x, y, particleRadius * 3.4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = rgba(particle.color, Math.min(1, particleAlpha * 1.15));
          ctx.beginPath();
          ctx.arc(x, y, particleRadius, 0, Math.PI * 2);
          ctx.fill();
          if (particle.spike) {
            const length = particleRadius * (4 + 2 * twinkle);
            ctx.strokeStyle = rgba('#eef4ff', particleAlpha * 0.45);
            ctx.lineWidth = Math.max(0.5, particleRadius * 0.28);
            ctx.beginPath();
            ctx.moveTo(x - length, y);
            ctx.lineTo(x + length, y);
            ctx.moveTo(x, y - length);
            ctx.lineTo(x, y + length);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Core constellation lines -------------------------------------------
      if (galaxy.coreStars.length > 1) {
        const orbitRadiusLocal = galaxy.coreStars[0].orbitRadius;
        if (orbitRadiusLocal && orbitRadiusLocal * radius > 4) {
          ctx.save();
          ctx.strokeStyle = rgba(galaxy.color, 0.2 * alpha);
          ctx.lineWidth = 0.85;
          ctx.setLineDash([2, 9]);
          ctx.lineDashOffset = -now / 55;
          ctx.beginPath();
          const orbitSteps = 64;
          for (let step = 0; step <= orbitSteps; step += 1) {
            const angle = (step / orbitSteps) * Math.PI * 2;
            const local = projectGalaxyPoint(
              matrix,
              Math.cos(angle) * orbitRadiusLocal,
              Math.sin(angle) * orbitRadiusLocal,
              0,
            );
            const point = worldToScreen(
              galaxy.x + local.x * galaxy.radius,
              galaxy.y + local.y * galaxy.radius,
            );
            if (step === 0) ctx.moveTo(point.x, point.y);
            else ctx.lineTo(point.x, point.y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
      if (galaxy.coreStars.length > 1) {
        ctx.save();
        ctx.strokeStyle = rgba(galaxy.color, 0.22 * alpha);
        ctx.lineWidth = 0.85;
        for (let i = 0; i < galaxy.coreStars.length; i += 1) {
          for (let j = i + 1; j < galaxy.coreStars.length; j += 1) {
            const a = galaxy.coreStars[i];
            const b = galaxy.coreStars[j];
            const aWorld = coreWorldPosition(a, galaxy, now);
            const bWorld = coreWorldPosition(b, galaxy, now);
            const aPoint = worldToScreen(aWorld.x, aWorld.y);
            const bPoint = worldToScreen(bWorld.x, bWorld.y);
            ctx.beginPath();
            ctx.moveTo(aPoint.x, aPoint.y);
            ctx.lineTo(bPoint.x, bPoint.y);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Core keyword stars --------------------------------------------------
      for (const core of galaxy.coreStars) {
        const coreWorld = coreWorldPosition(core, galaxy, now);
        const point = worldToScreen(coreWorld.x, coreWorld.y);
        const coreRadius = cCoreVisualRadius(core, fitScale, zoom);
        const hoveredCore = hoverCoreStar === core.starId;
        const searchHit = searchStarIds.has(core.starId);
        const pulse = 0.5 + 0.5 * Math.sin(now / 420);
        if (C_STARFIELD) {
          drawCNodeStar(
            point,
            coreRadius,
            galaxy.groupId,
            core.starId,
            core.brightnessScore,
            galaxy.color,
            theme,
            {
              alpha,
              hovered: hoveredCore,
              searchHit,
              pulse,
              phase: core.starId * 0.73 + 0.4,
              ringless: true,
            },
          );
        } else {
          drawGlowingStar(point, coreRadius, core.color, theme, {
            alpha,
            hovered: hoveredCore,
            searchHit,
            pulse,
            phase: core.starId * 0.73 + 0.4,
            spikes: true,
            luminance: cNodeLuminance(core.brightnessScore),
            ringless: C_SEMANTIC_NODE_ENCODING,
          });
        }
        if (!dim) {
          labelItems.push({
            galaxy,
            core,
            point,
            radius: coreRadius,
            alpha,
            hovered: hoveredCore,
            searchHit,
          });
        }
      }
    }

    // Project label pills: reserve their boxes first so core labels avoid them.
    const projectLabels = [];
    ctx.save();
    for (const galaxy of graph.galaxies) {
      const center = worldToScreen(galaxy.x, galaxy.y);
      const radius = galaxy.radius * scale;
      if (radius <= 1) continue;
      ctx.font = `700 12.5px ${FONT}`;
      const nameWidth = ctx.measureText(galaxy.label).width;
      ctx.font = `500 10px ${FONT}`;
      const metaText = PROJECT_LABEL_META_VISIBLE
        ? `${fmtNum(galaxy.starCount)} 星体 · ${fmtNum(galaxy.sessionCount)} 会话`
        : '';
      const metaWidth = ctx.measureText(metaText).width;
      const padLeft = 10;
      const dotRadius = 2.6;
      const nameStart = padLeft + dotRadius * 2 + 7;
      const width = nameStart + nameWidth + (PROJECT_LABEL_META_VISIBLE ? 7 + metaWidth : 0) + 11;
      const height = 24;
      const rawX = center.x - width / 2;
      const rawY = center.y - radius - 30;
      if (C_STARFIELD && zoom > 2.4 && (
        rawX < 10 || rawX + width > view.width - 10 ||
        rawY < 60 || rawY + height > view.height - 12
      )) {
        continue;
      }
      let x = clamp(rawX, 10, view.width - width - 10);
      let y = clamp(rawY, 60, view.height - height - 12);
      const box = { x, y, width, height };
      if (projectLabels.some((other) => boxesOverlap(box, other))) {
        const above = { x, y: clamp(center.y - radius - 58, 60, view.height - height - 12), width, height };
        if (!projectLabels.some((other) => boxesOverlap(above, other))) {
          y = above.y;
          box.y = y;
        } else {
          const below = { x, y: clamp(center.y + radius + 10, 60, view.height - height - 12), width, height };
          if (!projectLabels.some((other) => boxesOverlap(below, other))) {
            y = below.y;
            box.y = y;
          }
        }
      }
      projectLabels.push({
        ...box,
        galaxy,
        center,
        radius,
        nameStart,
        nameWidth,
        metaText,
        metaWidth,
        hovered: hoverGalaxy === galaxy.groupId,
        dim: Boolean(hoverGalaxy && hoverGalaxy !== galaxy.groupId),
        searchMatch: searchGalaxyIds.has(galaxy.groupId),
      });
    }
    ctx.restore();

    graph.projectLabelBoxes = projectLabels.map((label) => ({ x: label.x, y: label.y, width: label.width, height: label.height, galaxyId: label.galaxy.groupId }));
    const drawnLabelBoxes = projectLabels.map((label) => ({ x: label.x, y: label.y, width: label.width, height: label.height }));
    const visibleCoreStars = [];
    for (const drawing of galaxyDrawing) {
      if (drawing.dim) continue;
      for (const core of drawing.galaxy.coreStars) {
        const coreWorld = coreWorldPosition(core, drawing.galaxy, now);
        const radius = cCoreVisualRadius(core, fitScale, zoom);
        visibleCoreStars.push({ point: worldToScreen(coreWorld.x, coreWorld.y), radius });
      }
    }

    // Core keyword labels: right, left, top, bottom preferences.
    labelItems.sort((a, b) => {
      const rank = (item) => (item.hovered ? 4 : item.searchHit ? 2.5 : 0) + item.core.sizeScore;
      return rank(b) - rank(a);
    });
    for (const item of labelItems) {
      const text = item.core.label;
      const fontSize = item.hovered ? 12.5 : 11;
      ctx.font = `${item.hovered ? '750' : '600'} ${fontSize}px ${FONT}`;
      const labelWidth = ctx.measureText(text).width;
      const labelHeight = fontSize + 5;
      const candidates = [
        { x: item.point.x + item.radius + 7, y: item.point.y - labelHeight / 2 },
        { x: item.point.x - item.radius - 7 - labelWidth, y: item.point.y - labelHeight / 2 },
        { x: item.point.x - labelWidth / 2, y: item.point.y - item.radius - labelHeight - 5 },
        { x: item.point.x - labelWidth / 2, y: item.point.y + item.radius + 5 },
        { x: item.point.x + item.radius + 5, y: item.point.y + 4 },
        { x: item.point.x - item.radius - 5 - labelWidth, y: item.point.y + 4 },
      ];
      let placed = null;
      for (const candidate of candidates) {
        const box = { x: candidate.x, y: candidate.y, width: labelWidth, height: labelHeight };
        if (box.x < 6 || box.y < 6 || box.x + box.width > view.width - 6 || box.y + box.height > view.height - 6) continue;
        if (drawnLabelBoxes.some((other) => boxesOverlap(box, other))) continue;
        if (visibleCoreStars.some((other) => boxCollidesCircle(box, other.point, other.radius + 3))) continue;
        placed = box;
        break;
      }
      if (!placed) {
        for (const candidate of candidates) {
          const box = { x: candidate.x, y: candidate.y, width: labelWidth, height: labelHeight };
          if (box.x < 6 || box.y < 6 || box.x + box.width > view.width - 6 || box.y + box.height > view.height - 6) continue;
          if (drawnLabelBoxes.some((other) => boxesOverlap(box, other))) continue;
          placed = box;
          break;
        }
      }
      if (!placed && item.hovered) {
        placed = {
          x: clamp(item.point.x + item.radius + 7, 6, view.width - labelWidth - 6),
          y: clamp(item.point.y - labelHeight / 2, 6, view.height - labelHeight - 6),
          width: labelWidth,
          height: labelHeight,
        };
      }
      if (!placed) continue;
      drawnLabelBoxes.push(placed);
      ctx.save();
      ctx.font = `${item.hovered ? '750' : '600'} ${fontSize}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = item.hovered ? 3.2 : 2.7;
      ctx.strokeStyle = theme.labelStroke;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, placed.x, placed.y + placed.height / 2);
      ctx.fillStyle = theme.label;
      ctx.fillText(text, placed.x, placed.y + placed.height / 2);
      ctx.restore();
    }

    // Project labels are drawn last, with a strong pill background.
    for (const label of projectLabels) {
      const { galaxy, center, radius } = label;
      const labelAlpha = label.dim ? 0.5 : 1;
      if (state.search?.raw && label.searchMatch) {
        ctx.save();
        ctx.globalAlpha = labelAlpha;
        ctx.strokeStyle = rgba(galaxy.color, 0.55);
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 5]);
        traceGalaxyDiskPath(galaxy, center, radius, 1.08, now);
        ctx.stroke();
        ctx.restore();
      }
      if (label.hovered) {
        ctx.save();
        ctx.strokeStyle = rgba(galaxy.color, 0.6);
        ctx.lineWidth = 1.1;
        traceGalaxyDiskPath(galaxy, center, radius, 1.06, now);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = labelAlpha;
      if (!PROJECT_LABELS_NAKED) {
        ctx.fillStyle = theme.clusterBg;
        ctx.strokeStyle = label.hovered || label.searchMatch ? rgba(galaxy.color, 0.55) : theme.clusterBorder;
        ctx.lineWidth = 1;
        roundRectPath(ctx, label.x, label.y, label.width, label.height, 999);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = galaxy.color;
      ctx.beginPath();
      ctx.arc(label.x + label.nameStart - 10, label.y + label.height / 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `700 12.5px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      if (PROJECT_LABELS_NAKED) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3;
        ctx.strokeStyle = theme.labelStroke;
        ctx.strokeText(galaxy.label, label.x + label.nameStart, label.y + label.height / 2 + 0.5);
      }
      ctx.fillStyle = theme.clusterText;
      ctx.fillText(galaxy.label, label.x + label.nameStart, label.y + label.height / 2 + 0.5);
      if (PROJECT_LABEL_META_VISIBLE) {
        ctx.save();
        ctx.globalAlpha = 0.64;
        ctx.font = `500 10px ${FONT}`;
        if (PROJECT_LABELS_NAKED) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = theme.labelStroke;
          ctx.strokeText(label.metaText, label.x + label.nameStart + label.nameWidth + 7, label.y + label.height / 2 + 0.6);
        }
        ctx.fillStyle = theme.clusterText;
        ctx.fillText(label.metaText, label.x + label.nameStart + label.nameWidth + 7, label.y + label.height / 2 + 0.6);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawDetail(now, theme) {
    const zoom = camera.zoom;
    const selectedNode = graph.selectedNodeIndex;
    const activeNodes = graph.activeNodes || new Set();
    const activeEdges = graph.activeEdges || new Set();
    const hasActive = Boolean(graph.hasActiveSelection);
    const cFocus = C_SEMANTIC_NODE_ENCODING ? detailFocusState(now) : null;
    if (cFocus && graph.hoverFade) graph.hoverFade = null;
    const cHoverFade = C_SEMANTIC_NODE_ENCODING && !cFocus ? detailHoverFadeState(now) : null;
    const searchStars = new Set((state.search?.starHits || []).map((hit) => hit.star.id));
    const nodeScreens = graph.nodes.map((node) => {
      const world = nodeWorldPosition(node, now);
      return worldToScreen(world.x, world.y);
    });
    const nodeAlphas = graph.nodes.map((node, index) => {
      let alpha = 1;
      if (C_SEMANTIC_NODE_ENCODING) {
        if (cFocus && !cFocus.focusNodes.has(index)) alpha *= C_DETAIL_NONFOCUS_NODE_ALPHA;
      } else if (hasActive && !activeNodes.has(index)) {
        alpha *= 0.45;
      }
      if (node.kind === 'ghost') alpha *= 0.86;
      if (searchStars.has(node.starId)) alpha = Math.max(alpha, 0.92);
      if (state.hoverNode === index) alpha = 1;
      if (selectedNode === index) alpha = 1;
      return alpha;
    });
    const pulse = 0.5 + 0.5 * Math.sin(now / 420);
    const hoverNode = state.hoverNode;

    // Soft interior halo of the current galaxy ------------------------------
    if (graph.halo) {
      const center = worldToScreen(graph.halo.x, graph.halo.y);
      const haloBreath = 0.5 + 0.5 * Math.sin(now / 2600 + hash01(graph.groupId, 'halo-breath') * Math.PI * 2);
      const haloRadius = Math.max(40, graph.halo.radius * graph.fit.scale * zoom * (0.985 + 0.015 * haloBreath));
      const halo = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, haloRadius);
      const haloFactor = (0.88 + 0.12 * haloBreath) * (state.theme === 'dark' ? 1 : 0.7);
      halo.addColorStop(0, rgba(graph.group.color, 0.1 * haloFactor));
      halo.addColorStop(0.55, rgba(graph.group.color, 0.035 * haloFactor));
      halo.addColorStop(1, rgba(graph.group.color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(center.x, center.y, haloRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    const edgeEndpoints = [];
    // Edges -----------------------------------------------------------------
    ctx.lineCap = 'round';
    for (let index = 0; index < graph.edges.length; index += 1) {
      const edge = graph.edges[index];
      const source = nodeScreens[edge.source];
      const target = nodeScreens[edge.target];
      if (!source || !target) continue;
      const baseStyle = detailEdgeBaseStyle(edge);
      let display = C_SEMANTIC_NODE_ENCODING
        ? detailEdgeDisplayState(index, edge, cFocus, zoom)
        : null;
      let fadeFactor = 1;
      let fadeStartReveal = 1;
      if (C_SEMANTIC_NODE_ENCODING && cHoverFade && (!display || !display.visible) && cHoverFade.edges.has(index)) {
        display = detailEdgeDisplayState(index, edge, { focusNodes: new Set(), focusEdges: cHoverFade.edges }, zoom);
        if (display && display.visible) {
          display = { ...display, mode: 'fade', flowEnabled: false };
          fadeFactor = cHoverFade.factor;
          fadeStartReveal = cHoverFade.startReveals && cHoverFade.startReveals.has(index)
            ? cHoverFade.startReveals.get(index)
            : 1;
        }
      }
      if (display && !display.visible) continue;
      const reveal = C_SEMANTIC_NODE_ENCODING ? detailHoverEdgeReveal(index, edge, now) : 1;
      let alpha;
      let width;
      if (display) {
        alpha = display.alpha * fadeFactor * reveal * fadeStartReveal;
        width = display.width;
      } else {
        alpha = baseStyle.alpha;
        if (hasActive) {
          alpha = activeEdges.has(index) ? Math.min(0.94, 0.36 + edge.weight * 0.62) : alpha * 0.3;
        }
        if (state.hoverEdge === index) alpha = Math.max(alpha, 0.9);
        const hoverIncident = hoverNode != null && (edge.source === hoverNode || edge.target === hoverNode);
        if (hoverIncident) alpha = Math.max(alpha, 0.58 + edge.weight * 0.22);
        if (alpha < 0.012) continue;
        width = baseStyle.width * clamp(zoom, 0.7, 1.8);
        if (hasActive && activeEdges.has(index)) width *= 1.25;
        if (hoverIncident) width *= 1.16;
      }
      if (display && state.hoverEdge === index) alpha = Math.max(alpha, 0.9);
      const color = mixColors(graph.nodes[edge.source].color, graph.nodes[edge.target].color);
      const route = detailEdgeRoute(edge, source, target);
      if (C_SEMANTIC_NODE_ENCODING && display.glow) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = detailEdgeStrokeStyle(color, alpha * 0.42, source, target);
        ctx.lineWidth = Math.max(2.2, width * 3.6);
        ctx.setLineDash(display.dash);
        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        if (route.curved) ctx.quadraticCurveTo(route.controlX, route.controlY, target.x, target.y);
        else ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = C_SEMANTIC_NODE_ENCODING
        ? detailEdgeStrokeStyle(color, alpha, source, target)
        : rgba(color, alpha);
      ctx.lineWidth = width;
      ctx.setLineDash(display ? display.dash : (edge.cross ? [4, 5] : []));
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      if (route.curved) {
        ctx.quadraticCurveTo(route.controlX, route.controlY, target.x, target.y);
        edgeEndpoints[index] = { controlX: route.controlX, controlY: route.controlY };
      } else {
        ctx.lineTo(target.x, target.y);
      }
      ctx.stroke();
      if (C_SEMANTIC_NODE_ENCODING) {
        if (display.mode === 'focus' && display.flowEnabled && reveal > 0.55 && !reducedMotion) {
          const flow = detailEdgeFlow(edge, now, true);
          const flowAlpha = Math.min(flow.peakAlpha, alpha + 0.09) * flow.envelope * reveal;
          if (flowAlpha > 0.006) {
            const point = quadraticPoint(
              source.x, source.y, route.controlX, route.controlY, target.x, target.y, flow.eased,
            );
            paintFlowDot(point.x, point.y, flow.radius, color, flowAlpha);
          }
        }
      } else {
        const flowAlpha = Math.min(0.94, alpha + 0.22);
        const flowSpeed = 0.000055 + edge.weight * 0.000095 +
          (hasActive && activeEdges.has(index) ? 0.00003 : 0);
        const basePhase = hash01(edge.source + ':' + edge.target, 'edge-flow');
        for (let particle = 0; particle < 2; particle += 1) {
          const t = (now * flowSpeed + basePhase + particle * 0.52) % 1;
          const point = quadraticPoint(
            source.x, source.y, route.controlX, route.controlY, target.x, target.y, t,
          );
          paintFlowDot(point.x, point.y, 1.05 + edge.weight * 1.05, color, flowAlpha);
        }
      }
    }
    ctx.setLineDash([]);

    drawRipples(now);

    const labelInfos = [];
    const order = graph.nodes.map((node, index) => index).sort((a, b) => {
      const nodeA = graph.nodes[a];
      const nodeB = graph.nodes[b];
      if (a === selectedNode) return 1;
      if (b === selectedNode) return -1;
      if (nodeA.kind === 'ghost' && nodeB.kind !== 'ghost') return -1;
      if (nodeB.kind === 'ghost' && nodeA.kind !== 'ghost') return 1;
      return nodeA.sizeScore - nodeB.sizeScore;
    });
    for (const index of order) {
      const node = graph.nodes[index];
      const point = nodeScreens[index];
      const alpha = nodeAlphas[index];
      const ghost = node.kind === 'ghost';
      const radius = cDetailNodeVisualRadius(node, zoom);
      if (alpha < 0.05) continue;
      const selected = index === selectedNode;
      const hovered = state.hoverNode === index;
      const hoverPulse = C_SEMANTIC_NODE_ENCODING ? detailHoverNodePulse(index, now) : 0;
      const searchHit = searchStars.has(node.starId);
      if (C_STARFIELD && !ghost) {
        const group = groupById.get(node.groupId);
        drawCNodeStar(
          point,
          radius,
          node.groupId,
          node.starId,
          node.brightnessScore,
          group ? group.color : node.color,
          theme,
          {
            alpha,
            hovered,
            selected,
            searchHit,
            pulse,
            phase: node.starId * 0.73 + 0.4,
            ringless: true,
            hoverPulse,
          },
        );
      } else {
        drawGlowingStar(point, radius, node.color, theme, {
          alpha,
          hovered,
          selected,
          searchHit,
          pulse,
          ghost,
          phase: node.starId * 0.73 + 0.4,
          spikes: !ghost,
          luminance: cNodeLuminance(node.brightnessScore),
          ringless: C_SEMANTIC_NODE_ENCODING,
          hoverPulse,
        });
      }
      labelInfos.push({ index, node, point, radius, alpha, selected, hovered, searchHit });
    }

    // Edge weight labels ------------------------------------------------------
    {
      const selectedStarId = state.selectedStar;
      const labelEdges = [];
      if (C_SEMANTIC_NODE_ENCODING) {
        if (cFocus) {
          for (const index of cFocus.focusEdges) {
            const edge = graph.edges[index];
            labelEdges.push({
              edge,
              index,
              labelAlpha: detailHoverEdgeReveal(index, edge, now),
            });
          }
        } else if (cHoverFade) {
          for (const index of cHoverFade.edges) {
            const edge = graph.edges[index];
            const startReveal = cHoverFade.startReveals && cHoverFade.startReveals.has(index)
              ? cHoverFade.startReveals.get(index)
              : 1;
            labelEdges.push({
              edge,
              index,
              labelAlpha: startReveal * cHoverFade.factor,
            });
          }
        }
      } else {
        for (let index = 0; index < graph.edges.length; index += 1) {
          const edge = graph.edges[index];
          if (selectedStarId != null) {
            const sourceStar = graph.nodes[edge.source]?.starId;
            const targetStar = graph.nodes[edge.target]?.starId;
            if (sourceStar !== selectedStarId && targetStar !== selectedStarId) continue;
          }
          labelEdges.push({ edge, index, labelAlpha: 1 });
        }
      }
      labelEdges.sort((a, b) => b.edge.weight - a.edge.weight);
      const labelLimit = C_SEMANTIC_NODE_ENCODING ? 4 : (selectedStarId != null ? 4 : 6);
      for (const { edge, index, labelAlpha = 1 } of labelEdges.slice(0, labelLimit)) {
        if (labelAlpha <= 0.02) continue;
        const source = nodeScreens[edge.source];
        const target = nodeScreens[edge.target];
        if (!source || !target) continue;
        const length = Math.hypot(target.x - source.x, target.y - source.y);
        if (length < 58) continue;
        let x = (source.x + target.x) / 2;
        let y = (source.y + target.y) / 2;
        const endpoint = edgeEndpoints[index];
        if (endpoint) {
          x = 0.25 * source.x + 0.5 * endpoint.controlX + 0.25 * target.x;
          y = 0.25 * source.y + 0.5 * endpoint.controlY + 0.25 * target.y;
        }
        const text = edge.weight.toFixed(2);
        ctx.font = `600 9.5px ${MONO}`;
        const textWidth = ctx.measureText(text).width;
        const boxWidth = textWidth + 10;
        const boxHeight = 17;
        ctx.save();
        ctx.globalAlpha = labelAlpha;
        ctx.fillStyle = theme.edgeLabelBg;
        ctx.strokeStyle = theme.edgeLabelBorder;
        ctx.lineWidth = 1;
        roundRectPath(ctx, x - boxWidth / 2, y - boxHeight / 2, boxWidth, boxHeight, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme.edgeLabelText;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y + 0.5);
        ctx.restore();
      }
    }

    // Node labels -------------------------------------------------------------
    const drawnLabelBoxes = [];
    const labelItems = labelInfos.filter((item) => (
      item.alpha > 0.27 || item.selected || item.hovered || item.searchHit
    ));
    labelItems.sort((a, b) => {
      const rank = (item) => {
        let value = item.node.sizeScore;
        if (item.node.kind === 'star') value += 2;
        if (item.searchHit) value += 2.5;
        if (item.hovered) value += 3.5;
        if (item.selected) value += 4;
        return value;
      };
      return rank(b) - rank(a);
    });
    for (const item of labelItems) {
      const node = item.node;
      const ghost = node.kind === 'ghost';
      const text = node.label;
      const fontSize = ghost ? 10.5 : (item.selected || item.hovered ? 13 : 12);
      const weight = ghost ? '500' : (item.selected || item.hovered ? '750' : '600');
      ctx.font = `${weight} ${fontSize}px ${FONT}`;
      const labelWidth = ctx.measureText(text).width;
      const labelHeight = fontSize + 5;
      const candidates = [
        { x: item.point.x + item.radius + 7, y: item.point.y - labelHeight / 2 },
        { x: item.point.x - item.radius - 7 - labelWidth, y: item.point.y - labelHeight / 2 },
        { x: item.point.x - labelWidth / 2, y: item.point.y - item.radius - labelHeight - 5 },
        { x: item.point.x - labelWidth / 2, y: item.point.y + item.radius + 5 },
        { x: item.point.x + item.radius + 6, y: item.point.y + 4 },
        { x: item.point.x - item.radius - 6 - labelWidth, y: item.point.y + 4 },
      ];
      let placed = null;
      for (const candidate of candidates) {
        const box = { x: candidate.x, y: candidate.y, width: labelWidth, height: labelHeight };
        if (box.x < 5 || box.y < 5 || box.x + box.width > view.width - 5 || box.y + box.height > view.height - 5) continue;
        if (drawnLabelBoxes.some((other) => boxesOverlap(box, other))) continue;
        const collidesNode = graph.nodes.some((otherNode, otherIndex) => {
          if (otherIndex === item.index || nodeAlphas[otherIndex] < 0.25) return false;
          const otherPoint = nodeScreens[otherIndex];
          if (!otherPoint) return false;
          const otherRadius = cDetailNodeVisualRadius(otherNode, zoom);
          return boxCollidesCircle(box, otherPoint, otherRadius + 3);
        });
        if (collidesNode) continue;
        placed = box;
        break;
      }
      if (!placed) {
        for (const candidate of candidates) {
          const box = { x: candidate.x, y: candidate.y, width: labelWidth, height: labelHeight };
          if (box.x < 5 || box.y < 5 || box.x + box.width > view.width - 5 || box.y + box.height > view.height - 5) continue;
          if (drawnLabelBoxes.some((other) => boxesOverlap(box, other))) continue;
          placed = box;
          break;
        }
      }
      if (!placed && (item.selected || item.hovered)) {
        placed = {
          x: clamp(item.point.x + item.radius + 7, 5, view.width - labelWidth - 5),
          y: clamp(item.point.y - labelHeight / 2, 5, view.height - labelHeight - 5),
          width: labelWidth,
          height: labelHeight,
        };
      }
      if (!placed) continue;
      drawnLabelBoxes.push(placed);
      ctx.save();
      ctx.globalAlpha = item.alpha * (ghost ? 0.86 : 1);
      ctx.font = `${weight} ${fontSize}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = item.selected || item.hovered ? 3.4 : (ghost ? 2.2 : 2.8);
      ctx.strokeStyle = theme.labelStroke;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, placed.x, placed.y + placed.height / 2);
      ctx.fillStyle = theme.label;
      ctx.fillText(text, placed.x, placed.y + placed.height / 2 + 0.5);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Hit testing and tooltips
  // ---------------------------------------------------------------------------

  function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length2 = dx * dx + dy * dy;
    if (!length2) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / length2, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitTestOverview(px, py) {
    if (!graph || graph.layer !== 'overview') return null;
    const fitScale = graph.fit.scale;
    const zoom = camera.zoom;
    let bestCore = null;
    for (const galaxy of graph.galaxies) {
      for (const core of galaxy.coreStars) {
        const coreWorld = coreWorldPosition(core, galaxy, currentNow);
        const point = worldToScreen(coreWorld.x, coreWorld.y);
        const radius = cCoreHitRadius(core, fitScale, zoom);
        const distance = Math.hypot(px - point.x, py - point.y);
        if (distance > radius) continue;
        const score = distance / radius;
        if (!bestCore || score < bestCore.score) {
          bestCore = { type: 'core', galaxyId: galaxy.groupId, starId: core.starId, score };
        }
      }
    }
    if (bestCore) return bestCore;
    for (const label of graph.projectLabelBoxes || []) {
      if (px >= label.x && px <= label.x + label.width && py >= label.y && py <= label.y + label.height) {
        return { type: 'galaxy', galaxyId: label.galaxyId };
      }
    }
    let bestGalaxy = null;
    for (const galaxy of graph.galaxies) {
      const point = worldToScreen(galaxy.x, galaxy.y);
      const radius = galaxy.radius * fitScale * zoom;
      const distance = Math.hypot(px - point.x, py - point.y);
      if (distance > radius) continue;
      const score = distance / radius;
      if (!bestGalaxy || score < bestGalaxy.score) {
        bestGalaxy = { type: 'galaxy', galaxyId: galaxy.groupId, score };
      }
    }
    return bestGalaxy;
  }

  function hitTestDetailNode(px, py) {
    if (!graph || graph.layer !== 'detail') return null;
    let best = null;
    const zoom = camera.zoom;
    for (let index = 0; index < graph.nodes.length; index += 1) {
      const node = graph.nodes[index];
      const world = nodeWorldPosition(node, currentNow);
      const point = worldToScreen(world.x, world.y);
      const radius = cDetailNodeHitRadius(node, zoom);
      const distance = Math.hypot(px - point.x, py - point.y);
      if (distance > radius) continue;
      const score = distance / radius;
      if (!best || score < best.score || (score === best.score && graph.nodes[best.index].kind === 'ghost' && node.kind === 'star')) {
        best = { index, score };
      }
    }
    return best;
  }

  function hitTestDetailEdge(px, py) {
    if (!graph || graph.layer !== 'detail') return null;
    const visibleEdges = detailVisibleEdgeSet();
    let best = null;
    for (let index = 0; index < graph.edges.length; index += 1) {
      if (visibleEdges && !visibleEdges.has(index)) continue;
      const edge = graph.edges[index];
      const sourceWorld = nodeWorldPosition(graph.nodes[edge.source], currentNow);
      const targetWorld = nodeWorldPosition(graph.nodes[edge.target], currentNow);
      const source = worldToScreen(sourceWorld.x, sourceWorld.y);
      const target = worldToScreen(targetWorld.x, targetWorld.y);
      const route = detailEdgeRoute(edge, source, target);
      const distance = route.curved
        ? pointToCurveDistance(px, py, source, route.controlX, route.controlY, target, 16)
        : pointToSegmentDistance(px, py, source.x, source.y, target.x, target.y);
      if (distance <= 5 && (!best || distance < best.distance)) best = { index, distance };
    }
    return best;
  }

  function showTooltip(html, clientX, clientY) {
    const rect = stageEl.getBoundingClientRect();
    const x = clamp(clientX - rect.left, 130, Math.max(130, rect.width - 130));
    const y = clamp(clientY - rect.top, 68, Math.max(68, rect.height - 36));
    tooltipEl.innerHTML = html;
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
    tooltipEl.hidden = false;
  }

  function hideTooltip() {
    tooltipEl.hidden = true;
  }

  function galaxyTooltip(galaxy) {
    const stars = (groupStarsMap.get(galaxy.groupId) || []).slice(0, 3).map((star) => star.label).join(' · ');
    const links = (linksByGroup.get(galaxy.groupId) || []).slice(0, 2).map((link) => {
      const other = groupById.get(link.a === galaxy.groupId ? link.b : link.a);
      return other ? `${other.label} ${link.count} 条` : '';
    }).filter(Boolean).join(' · ');
    return `<b>${escapeHtml(galaxy.label)}</b><span>${fmtNum(galaxy.sessionCount)} 个会话 · ${galaxy.starCount} 颗关键词星体</span>${stars ? `<span>核心：${escapeHtml(stars)}</span>` : ''}${links ? `<span>跨项目：${escapeHtml(links)}</span>` : ''}<span>拖拽旋转 3D · 点击下钻</span>`;
  }

  function coreStarTooltip(star) {
    return `<b>${escapeHtml(star.label)}</b><span>${escapeHtml(star.groupLabel)} · 权重 ${star.weight.toFixed(2)} · ${fmtNum(star.sessionCount)} 会话</span><span>拖拽旋转星系 3D · 点击进入星系并查看</span>`;
  }

  function nodeTooltip(node) {
    const star = DATA.stars[node.starId];
    if (!star) return '';
    if (node.kind === 'ghost') {
      return `<b>${escapeHtml(star.label)}</b><span>来自 ${escapeHtml(star.groupLabel)} · 跨项目关联</span><span>点击进入 ${escapeHtml(star.groupLabel)} 星系</span>`;
    }
    return `<b>${escapeHtml(star.label)}</b><span>${escapeHtml(star.groupLabel)} · ${fmtNum(star.sessionCount)} 会话 · ${fmtNum(star.messageCount)} 消息</span><span>权重 ${star.weight.toFixed(2)} · 关联 ${star.related.length} 颗星体</span><span>点击查看星体档案</span>`;
  }

  function edgeTooltip(edge) {
    const source = graph.nodes[edge.source];
    const target = graph.nodes[edge.target];
    return `<b>${escapeHtml(source.label)} ↔ ${escapeHtml(target.label)}</b><span>关联度 ${edge.weight.toFixed(2)} · 共现 ${fmtNum(edge.cooccur)} 条消息${edge.cross ? ' · 跨项目' : ''}</span>`;
  }

  function clearHover() {
    if (C_SEMANTIC_NODE_ENCODING && state.hoverNode != null) beginDetailHoverEdgeFade(state.hoverNode);
    state.hoverGalaxy = null;
    state.hoverCoreStar = null;
    state.hoverNode = null;
    state.hoverEdge = null;
    state.hoverStartedAt = 0;
    canvas.classList.remove('is-hovering');
    hideTooltip();
  }

  function updateHover(px, py, clientX, clientY) {
    if (!graph) return;
    if (graph.layer === 'overview') {
      const hit = hitTestOverview(px, py);
      if (!hit) {
        if (state.hoverGalaxy || state.hoverCoreStar) {
          state.hoverGalaxy = null;
          state.hoverCoreStar = null;
          canvas.classList.remove('is-hovering');
          canvas.style.cursor = 'grab';
          hideTooltip();
          draw(performance.now());
        }
        return;
      }
      const previous = `${state.hoverGalaxy || ''}|${state.hoverCoreStar || ''}`;
      state.hoverGalaxy = hit.galaxyId;
      state.hoverCoreStar = hit.type === 'core' ? hit.starId : null;
      state.hoverNode = null;
      state.hoverEdge = null;
      canvas.classList.add('is-hovering');
      canvas.style.cursor = 'grab';
      if (hit.type === 'core') showTooltip(coreStarTooltip(DATA.stars[hit.starId]), clientX, clientY);
      else showTooltip(galaxyTooltip(graph.galaxyByGroup.get(hit.galaxyId)), clientX, clientY);
      if (previous !== `${state.hoverGalaxy || ''}|${state.hoverCoreStar || ''}`) draw(performance.now());
      return;
    }

    const nodeHit = hitTestDetailNode(px, py);
    if (nodeHit) {
      const previous = state.hoverNode;
      const previousEdge = state.hoverEdge;
      state.hoverNode = nodeHit.index;
      if (previous !== nodeHit.index) state.hoverStartedAt = performance.now();
      state.hoverEdge = null;
      state.hoverGalaxy = null;
      state.hoverCoreStar = null;
      canvas.classList.add('is-hovering');
      canvas.style.cursor = 'pointer';
      showTooltip(nodeTooltip(graph.nodes[nodeHit.index]), clientX, clientY);
      if (previous !== nodeHit.index || previousEdge != null) draw(performance.now());
      return;
    }
    const edgeHit = hitTestDetailEdge(px, py);
    if (edgeHit) {
      const previous = state.hoverEdge;
      if (!C_SEMANTIC_NODE_ENCODING) state.hoverNode = null;
      state.hoverEdge = edgeHit.index;
      canvas.classList.add('is-hovering');
      canvas.style.cursor = 'pointer';
      showTooltip(edgeTooltip(graph.edges[edgeHit.index]), clientX, clientY);
      if (previous !== edgeHit.index) draw(performance.now());
      return;
    }
    if (state.hoverNode != null || state.hoverEdge != null) {
      if (C_SEMANTIC_NODE_ENCODING && state.hoverNode != null) beginDetailHoverEdgeFade(state.hoverNode);
      state.hoverNode = null;
      state.hoverEdge = null;
      state.hoverStartedAt = 0;
      canvas.classList.remove('is-hovering');
      canvas.style.cursor = 'grab';
      hideTooltip();
      draw(performance.now());
    } else {
      canvas.classList.remove('is-hovering');
      canvas.style.cursor = 'grab';
    }
  }

  function rotateGalaxy3D(groupId, dx, dy) {
    if (!graph || graph.layer !== 'overview') return;
    const galaxy = graph.galaxyByGroup.get(groupId);
    if (!galaxy || !galaxy.orientation) return;
    galaxy.orientation.yaw += dx * 0.0072;
    galaxy.orientation.pitch = clamp(galaxy.orientation.pitch + dy * 0.0072, 0.08, Math.PI - 0.08);
    galaxy.user3dEdited = true;
  }

  function volumeGalaxyScreenRadius(galaxy) {
    const fitScale = graph && graph.fit ? graph.fit.scale : 1;
    return galaxy.radius * fitScale * camera.zoom;
  }

  function trackballVector(px, py, center, radius) {
    const safeRadius = Math.max(1, radius);
    const x = (px - center.x) / safeRadius;
    const y = (py - center.y) / safeRadius;
    const distanceSquared = x * x + y * y;
    if (distanceSquared > 1) {
      const length = Math.sqrt(distanceSquared) || 1;
      return [x / length, y / length, 0];
    }
    return [x, y, Math.sqrt(Math.max(0, 1 - distanceSquared))];
  }

  function rotateGalaxyTrackball(groupId, lastX, lastY, x, y, trackball) {
    if (!graph || graph.layer !== 'overview' || !VOLUMETRIC_3D || !trackball) return 0;
    const galaxy = graph.galaxyByGroup.get(groupId);
    if (!galaxy || !Array.isArray(galaxy.orientationQ)) return 0;
    const from = trackballVector(lastX, lastY, trackball.center, trackball.radius);
    const to = trackballVector(x, y, trackball.center, trackball.radius);
    const axis = [
      from[1] * to[2] - from[2] * to[1],
      from[2] * to[0] - from[0] * to[2],
      from[0] * to[1] - from[1] * to[0],
    ];
    const axisLength = Math.hypot(axis[0], axis[1], axis[2]);
    if (axisLength < 1e-7) return 0;
    const angle = Math.atan2(
      axisLength,
      clamp(from[0] * to[0] + from[1] * to[1] + from[2] * to[2], -1, 1),
    );
    if (!(angle > 1e-7)) return 0;
    const delta = VOLUMETRIC_MATH.fromAxisAngle(axis, angle);
    galaxy.orientationQ = VOLUMETRIC_MATH.normalize(VOLUMETRIC_MATH.multiply(delta, galaxy.orientationQ));
    galaxy.user3dEdited = true;
    const inertia = galaxy.volumeInertia || (galaxy.volumeInertia = { speed: 0, axis: [0, 1, 0] });
    if (!reducedMotion) {
      const now = performance.now();
      const previous = Number(galaxy.volumeLastMove);
      const elapsed = Number.isFinite(previous) ? clamp(now - previous, 4, 48) : 16;
      const instantaneous = clamp(angle / elapsed, 0, 0.009);
      inertia.speed = inertia.speed * 0.55 + instantaneous * 0.45;
      inertia.axis = [axis[0] / axisLength, axis[1] / axisLength, axis[2] / axisLength];
      galaxy.volumeLastMove = now;
    } else {
      inertia.speed = 0;
    }
    return angle;
  }

  function resetGalaxy3D(groupId) {
    if (!graph || graph.layer !== 'overview') return;
    const galaxy = graph.galaxyByGroup.get(groupId);
    if (!galaxy) return;
    if (VOLUMETRIC_3D && Array.isArray(galaxy.initialOrientationQ)) {
      galaxy.orientationQ = galaxy.initialOrientationQ.slice();
      galaxy.volumeInertia = { speed: 0, axis: [0, 1, 0] };
      galaxy.volumeDragging = false;
      galaxy.user3dEdited = false;
      lastVolumeFrame = 0;
      hideTooltip();
      draw(performance.now());
      showToast(`已重置 ${galaxy.label} 的 3D 视角`);
      return;
    }
    if (!galaxy.initialOrientation) return;
    galaxy.orientation.pitch = galaxy.initialOrientation.pitch;
    galaxy.orientation.yaw = galaxy.initialOrientation.yaw;
    galaxy.orientation.roll = galaxy.initialOrientation.roll;
    galaxy.user3dEdited = false;
    hideTooltip();
    draw(performance.now());
    showToast(`已重置 ${galaxy.label} 的 3D 视角`);
  }

  // ---------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------

  function animateLayer(origin = null) {
    let x = view.width / 2;
    let y = view.height / 2;
    if (pointerLocal.has) {
      x = pointerLocal.x;
      y = pointerLocal.y;
    }
    if (origin) {
      x = origin.x;
      y = origin.y;
    }
    x = clamp(x, 0, view.width);
    y = clamp(y, 0, view.height);
    stageEl.style.setProperty('--warp-x', `${x}px`);
    stageEl.style.setProperty('--warp-y', `${y}px`);
    stageEl.classList.remove('is-layer-entering');
    void stageEl.offsetWidth;
    stageEl.classList.add('is-layer-entering');
    window.clearTimeout(animateLayer.timer);
    animateLayer.timer = window.setTimeout(() => stageEl.classList.remove('is-layer-entering'), 680);
  }

  function drillDown(groupId, starId = null) {
    let group = groupById.get(groupId);
    let targetStar = starId != null ? DATA.stars[Number(starId)] : null;
    if (targetStar && !timeView.starIds.has(targetStar.id)) targetStar = null;
    if (targetStar) {
      group = groupById.get(targetStar.groupId) || group;
      groupId = targetStar.groupId;
    }
    if (!group || group.starCount <= 0) return;
    const changed = state.layer !== 'detail' || state.focusGroup !== groupId;
    ripples.length = 0;
    state.layer = 'detail';
    state.focusGroup = groupId;
    if (targetStar) state.selectedStar = targetStar.id;
    else if (changed) state.selectedStar = null;
    if (changed) state.scope = 'all';
    normalizeScope();
    clearHover();
    canvas.style.cursor = 'grab';
    ensureGraph(false);
    if (targetStar) {
      addStarRipple(targetStar.id);
    } else if (graph && graph.halo) {
      addRipple(graph.halo.x, graph.halo.y, graph.group.color, 210, 1050);
    }
    recomputeSearch();
    renderAll();
    draw(performance.now());
    if (changed) animateLayer();
  }

  function backOverview() {
    if (state.layer === 'overview') return;
    state.layer = 'overview';
    state.focusGroup = null;
    state.selectedStar = null;
    state.scope = 'all';
    ripples.length = 0;
    normalizeScope();
    clearHover();
    canvas.style.cursor = 'grab';
    ensureGraph(false);
    recomputeSearch();
    renderAll();
    draw(performance.now());
    animateLayer();
  }

  function selectStar(starId) {
    const star = DATA.stars[Number(starId)];
    if (!star) return;
    if (!timeView.starIds.has(star.id)) return;
    if (state.layer !== 'detail' || state.focusGroup !== star.groupId) {
      drillDown(star.groupId, star.id);
      return;
    }
    state.selectedStar = star.id;
    addStarRipple(star.id);
    normalizeScope();
    clearHover();
    hideTooltip();
    recomputeSearch();
    renderAll();
    draw(performance.now());
  }

  function openStar(starId) {
    const star = DATA.stars[Number(starId)];
    if (!star) return;
    if (!timeView.starIds.has(star.id)) return;
    if (state.layer !== 'detail' || state.focusGroup !== star.groupId) {
      drillDown(star.groupId, star.id);
    } else {
      selectStar(star.id);
    }
  }

  function clearStarSelection() {
    if (state.layer !== 'detail' || state.selectedStar == null) return;
    state.selectedStar = null;
    normalizeScope();
    clearHover();
    recomputeSearch();
    renderAll();
    draw(performance.now());
  }

  function setScope(scope) {
    if (scope !== 'all' && scope !== 'galaxy' && scope !== 'star') return;
    if (scope === 'galaxy' && !(state.layer === 'detail' && state.focusGroup)) return;
    if (scope === 'star' && !(state.layer === 'detail' && state.selectedStar != null)) return;
    state.scope = scope;
    recomputeSearch();
    renderSubbar();
    renderLeftRail();
    draw(performance.now());
    if (scope === 'star') {
      const input = $('#searchInput');
      input.focus({ preventScroll: true });
      input.select();
    }
  }

  function toggleSort() {
    state.sort = state.sort === 'relevance' ? 'date' : 'relevance';
    recomputeSearch();
    renderSubbar();
    renderLeftRail();
  }

  function setTheme(nextTheme) {
    if (nextTheme !== 'light' && nextTheme !== 'dark') return;
    state.theme = nextTheme;
    document.documentElement.dataset.theme = state.theme;
    try {
      window.localStorage.setItem('mg-layered-theme', state.theme);
    } catch (error) {
      // file:// and private contexts can reject localStorage
    }
    renderTopActions();
    draw(performance.now());
  }

  function toggleTheme() {
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
  }

  function syncCStarfieldHint() {
    if (!C_STARFIELD) return;
    if (!cHintElement || !cHintElement.isConnected) {
      cHintElement = document.querySelector('.dir-hint span:last-child');
    }
    if (!cHintElement) return;
    const detail = graph && graph.layer === 'detail';
    let next;
    if (C_SEMANTIC_NODE_ENCODING && detail) {
      next = camera.zoom > 2.4
        ? '拖拽旋转 · Shift+拖拽平移 · 悬停星体查看一跳关联'
        : '拖拽自由旋转 3D · 悬停星体查看一跳关联';
    } else {
      next = camera.zoom > 2.4
        ? '拖拽旋转 · Shift+拖拽平移 · 点击进入'
        : '拖拽自由旋转 3D · 点击进入';
    }
    if (cHintElement.textContent !== next) cHintElement.textContent = next;
  }

  function zoomBy(factor, centerX = view.width / 2, centerY = view.height / 2) {
    if (!graph || !graph.fit) return;
    const nextZoom = clamp(camera.zoom * factor, 0.55, C_STARFIELD ? 10 : 3.4);
    if (nextZoom === camera.zoom) return;
    const fitScale = graph.fit.scale;
    const relativeX = (centerX - view.width / 2 - camera.panX) / (fitScale * camera.zoom);
    const relativeY = (centerY - view.height / 2 - camera.panY) / (fitScale * camera.zoom);
    camera.zoom = nextZoom;
    camera.panX = centerX - view.width / 2 - relativeX * fitScale * nextZoom;
    camera.panY = centerY - view.height / 2 - relativeY * fitScale * nextZoom;
    draw(performance.now());
  }

  function refreshMock() {
    if (state.refreshing) return;
    state.refreshing = true;
    const button = $('#refreshBtn');
    button.textContent = '同步中…';
    button.disabled = true;
    showToast('正在检查工作区更新…');
    window.setTimeout(() => {
      state.refreshing = false;
      button.textContent = '刷新';
      button.disabled = false;
      showToast(DSH_EMBEDDED
        ? '当前为记忆快照；实时同步尚未接入。'
        : '视觉样张数据已是最新；正式插件会在这里增量同步工作区。');
    }, 850);
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove('is-visible'), 2600);
  }

  // ---------------------------------------------------------------------------
  // Events and boot
  // ---------------------------------------------------------------------------

  function bindEvents() {
    document.addEventListener('click', (event) => {
      const stageRect = stageEl.getBoundingClientRect();
      const insideStage = event.clientX >= stageRect.left && event.clientX <= stageRect.right
        && event.clientY >= stageRect.top && event.clientY <= stageRect.bottom;
      pointerLocal.has = insideStage;
      if (insideStage) {
        pointerLocal.x = event.clientX - stageRect.left;
        pointerLocal.y = event.clientY - stageRect.top;
      }
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      switch (action) {
        case 'back-overview':
          backOverview();
          break;
        case 'drill-down':
          drillDown(target.dataset.group);
          break;
        case 'select-star':
          openStar(target.dataset.star);
          break;
        case 'open-doc':
          openReader(Number(target.dataset.doc));
          break;
        case 'close-reader':
          closeReader();
          break;
        case 'set-scope':
          setScope(target.dataset.scope);
          break;
        case 'toggle-sort':
          toggleSort();
          break;
        case 'zoom-in':
          zoomBy(1.22);
          break;
        case 'zoom-out':
          zoomBy(1 / 1.22);
          break;
        case 'reset-view':
          resetCamera();
          draw(performance.now());
          break;
        case 'toggle-left-rail':
          toggleRail('left');
          break;
        case 'toggle-right-rail':
          toggleRail('right');
          break;
        case 'time-preset': {
          const preset = target.dataset.preset;
          if (preset === 'all') {
            state.time.from = '';
            state.time.to = '';
          } else if (preset === '7d' || preset === '30d' || preset === '90d') {
            const range = timePresetRange(Number(preset.slice(0, -1)));
            state.time.from = range.from;
            state.time.to = range.to;
          } else {
            break;
          }
          applyTimeStateChange();
          break;
        }
        case 'time-basis': {
          const basis = target.dataset.basis;
          if ((basis !== 'started' && basis !== 'updated') || state.time.basis === basis) break;
          state.time.basis = basis;
          applyTimeStateChange();
          break;
        }
        case 'time-grain': {
          const grain = target.dataset.grain;
          if (!TIMELINE_GRAIN_OPTIONS.some((option) => option.id === grain) || state.time.grain === grain) break;
          state.time.grain = grain;
          syncTimeUrl();
          renderTimeline();
          break;
        }
        case 'time-reset':
          if (!timeFilterActive()) break;
          state.time.from = '';
          state.time.to = '';
          applyTimeStateChange();
          break;
        default:
          break;
      }
    });

    const searchInput = $('#searchInput');
    searchInput.addEventListener('input', (event) => {
      state.query = event.target.value;
      recomputeSearch();
      renderSubbar();
      renderLeftRail();
      const scroller = $('#leftRail .rail-scroll');
      if (scroller) scroller.scrollTop = 0;
      draw(performance.now());
    });
    searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        const search = state.search;
        if (search && search.starHits.length) {
          event.preventDefault();
          openStar(search.starHits[0].star.id);
        } else if (search && search.docs.length) {
          event.preventDefault();
          openReader(search.docs[0].doc.id);
        }
      }
      if (event.key === 'Escape' && state.query) {
        event.preventDefault();
        event.stopPropagation();
        state.query = '';
        searchInput.value = '';
        recomputeSearch();
        renderSubbar();
        renderLeftRail();
        draw(performance.now());
      }
    });
    $('#searchClear').addEventListener('click', () => {
      state.query = '';
      searchInput.value = '';
      recomputeSearch();
      renderSubbar();
      renderLeftRail();
      searchInput.focus({ preventScroll: true });
      draw(performance.now());
    });
    $('#themeToggle').addEventListener('click', toggleTheme);
    $('#refreshBtn').addEventListener('click', refreshMock);

    const timelineFrom = $('#timelineFrom');
    const timelineTo = $('#timelineTo');
    const commitTimeInputs = () => {
      let from = localDayStart(timelineFrom.value) != null ? timelineFrom.value : '';
      let to = localDayEnd(timelineTo.value) != null ? timelineTo.value : '';
      if (from && to && from > to) [from, to] = [to, from];
      if (state.time.from === from && state.time.to === to) return;
      state.time.from = from;
      state.time.to = to;
      applyTimeStateChange();
    };
    timelineFrom.addEventListener('change', commitTimeInputs);
    timelineTo.addEventListener('change', commitTimeInputs);

    const timelineHistogram = $('#timelineHistogram');
    let timelineBrush = null;
    const timelineBucketAt = (clientX) => {
      const count = timelineHistogramBuckets.length;
      if (!count) return -1;
      const bars = timelineHistogram.querySelectorAll('.timeline-bar');
      if (!bars.length) return -1;
      const first = bars[0].getBoundingClientRect();
      const last = bars[bars.length - 1].getBoundingClientRect();
      const span = Math.max(1, last.right - first.left);
      const x = clamp(clientX - first.left, 0, Math.max(0, span - 1));
      return clamp(Math.floor((x / span) * count), 0, count - 1);
    };
    const paintTimelineBrush = (anchor, current) => {
      const low = Math.min(anchor, current);
      const high = Math.max(anchor, current);
      timelineHistogram.querySelectorAll('.timeline-bar').forEach((bar, index) => {
        bar.classList.toggle('is-preview', index >= low && index <= high);
      });
      const summary = $('#timelineSummary');
      const first = timelineHistogramBuckets[low];
      const last = timelineHistogramBuckets[high];
      if (summary && first && last) summary.textContent = `${first.startDate} — ${last.endDate} · 松手应用`;
    };
    timelineHistogram.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const index = timelineBucketAt(event.clientX);
      if (index < 0) return;
      event.preventDefault();
      try { timelineHistogram.setPointerCapture(event.pointerId); } catch (error) { /* optional */ }
      timelineBrush = { pointerId: event.pointerId, anchor: index, current: index };
      paintTimelineBrush(index, index);
    });
    timelineHistogram.addEventListener('pointermove', (event) => {
      if (!timelineBrush || timelineBrush.pointerId !== event.pointerId) return;
      const index = timelineBucketAt(event.clientX);
      if (index < 0) return;
      timelineBrush.current = index;
      paintTimelineBrush(timelineBrush.anchor, index);
    });
    const finishTimelineBrush = (event) => {
      if (!timelineBrush || (event && timelineBrush.pointerId !== event.pointerId)) return;
      const brush = timelineBrush;
      timelineBrush = null;
      if (event) {
        try { timelineHistogram.releasePointerCapture(event.pointerId); } catch (error) { /* optional */ }
      }
      setTimeRangeFromBuckets(Math.min(brush.anchor, brush.current), Math.max(brush.anchor, brush.current));
    };
    timelineHistogram.addEventListener('pointerup', finishTimelineBrush);
    timelineHistogram.addEventListener('pointercancel', (event) => {
      if (!timelineBrush || timelineBrush.pointerId !== event.pointerId) return;
      timelineBrush = null;
      renderTimeline();
    });
    timelineHistogram.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const bar = event.target.closest?.('.timeline-bar');
      if (!bar) return;
      event.preventDefault();
      const index = Number(bar.dataset.timeIndex);
      if (Number.isFinite(index)) setTimeRangeFromBuckets(index, index);
    });

    const overlay = $('#readerOverlay');
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) closeReader();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (state.readerDoc != null) {
        closeReader();
        return;
      }
      if (event.target === searchInput) return;
      if (state.layer === 'detail' && state.selectedStar != null) clearStarSelection();
    });

    let drag = null;
    canvas.addEventListener('pointerdown', (event) => {
      const middleButton = event.button === 1;
      if (event.button !== 0 && !(C_STARFIELD && middleButton)) return;
      const panGesture = C_STARFIELD && (middleButton || event.shiftKey);
      if (panGesture) event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      pointerLocal.x = x;
      pointerLocal.y = y;
      pointerLocal.has = true;
      let hit = null;
      let dragMode = 'pan';
      let dragGalaxyId = null;
      let trackball = null;
      if (graph && !panGesture) {
        if (graph.layer === 'overview') {
          hit = hitTestOverview(x, y);
          if (hit) {
            dragMode = 'galaxy3d';
            dragGalaxyId = hit.galaxyId;
            if (VOLUMETRIC_3D) {
              const galaxy = graph.galaxyByGroup.get(hit.galaxyId);
              if (galaxy) {
                trackball = {
                  center: worldToScreen(galaxy.x, galaxy.y),
                  radius: volumeGalaxyScreenRadius(galaxy),
                };
                galaxy.volumeDragging = true;
                galaxy.volumeInertia = { speed: 0, axis: [0, 1, 0] };
                galaxy.volumeLastMove = performance.now();
              }
            }
          }
        }
        else {
          const nodeHit = hitTestDetailNode(x, y);
          if (nodeHit) hit = { ...nodeHit, kind: 'node' };
          else {
            const edgeHit = hitTestDetailEdge(x, y);
            if (edgeHit) hit = { ...edgeHit, kind: 'edge' };
          }
          if (hit) dragMode = 'target';
        }
      }
      drag = {
        pointerId: event.pointerId,
        startX: x,
        startY: y,
        panX: camera.panX,
        panY: camera.panY,
        moved: false,
        hasTarget: Boolean(hit),
        suppressClick: panGesture,
        mode: dragMode,
        galaxyId: dragGalaxyId,
        trackball,
        lastX: x,
        lastY: y,
      };
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        // graceful degradation
      }
      if (!hit || dragMode === 'galaxy3d') canvas.style.cursor = 'grabbing';
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!graph) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      pointerLocal.x = x;
      pointerLocal.y = y;
      pointerLocal.has = true;
      if (drag) {
        const dx = x - drag.startX;
        const dy = y - drag.startY;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (drag.mode === 'galaxy3d' && drag.moved) {
          if (VOLUMETRIC_3D) {
            rotateGalaxyTrackball(drag.galaxyId, drag.lastX, drag.lastY, x, y, drag.trackball);
          } else {
            rotateGalaxy3D(drag.galaxyId, x - drag.lastX, y - drag.lastY);
          }
          drag.lastX = x;
          drag.lastY = y;
          hideTooltip();
          state.hoverGalaxy = drag.galaxyId;
          state.hoverCoreStar = null;
          state.hoverNode = null;
          state.hoverEdge = null;
          canvas.style.cursor = 'grabbing';
          draw(performance.now());
          return;
        }
        if (drag.mode === 'pan' && drag.moved) {
          camera.panX = drag.panX + dx;
          camera.panY = drag.panY + dy;
          hideTooltip();
          state.hoverGalaxy = null;
          state.hoverCoreStar = null;
          state.hoverNode = null;
          state.hoverEdge = null;
          draw(performance.now());
        }
        drag.lastX = x;
        drag.lastY = y;
        return;
      }
      updateHover(x, y, event.clientX, event.clientY);
    });

    canvas.addEventListener('pointerup', (event) => {
      if (!drag) return;
      const current = drag;
      drag = null;
      try {
        canvas.releasePointerCapture(current.pointerId);
      } catch (error) {
        // ignore
      }
      canvas.style.cursor = 'grab';
      if (current.mode === 'galaxy3d' && VOLUMETRIC_3D && graph) {
        const galaxy = graph.galaxyByGroup.get(current.galaxyId);
        if (galaxy) {
          galaxy.volumeDragging = false;
          if (galaxy.volumeInertia) {
            if (reducedMotion) galaxy.volumeInertia.speed = 0;
            else if (Number.isFinite(Number(galaxy.volumeLastMove)) && performance.now() - galaxy.volumeLastMove > 90) {
              galaxy.volumeInertia.speed = 0;
            }
          }
        }
      }
      if (current.moved || current.suppressClick) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (!graph) return;
      if (graph.layer === 'overview') {
        const hit = hitTestOverview(x, y);
        if (!hit) return;
        if (hit.type === 'core') drillDown(hit.galaxyId, hit.starId);
        else drillDown(hit.galaxyId);
        return;
      }
      const nodeHit = hitTestDetailNode(x, y);
      if (nodeHit) {
        const node = graph.nodes[nodeHit.index];
        if (node.kind === 'ghost') drillDown(node.groupId, node.starId);
        else selectStar(node.starId);
        return;
      }
      if (hitTestDetailEdge(x, y)) return;
      if (state.selectedStar != null) clearStarSelection();
    });

    canvas.addEventListener('pointercancel', () => {
      if (drag && drag.mode === 'galaxy3d' && VOLUMETRIC_3D && graph) {
        const galaxy = graph.galaxyByGroup.get(drag.galaxyId);
        if (galaxy) {
          galaxy.volumeDragging = false;
          if (galaxy.volumeInertia) galaxy.volumeInertia.speed = 0;
        }
      }
      drag = null;
      canvas.style.cursor = 'grab';
    });

    canvas.addEventListener('contextmenu', (event) => {
      if (!graph || graph.layer !== 'overview') return;
      const rect = canvas.getBoundingClientRect();
      const hit = hitTestOverview(event.clientX - rect.left, event.clientY - rect.top);
      if (!hit) return;
      event.preventDefault();
      resetGalaxy3D(hit.galaxyId);
    });

    canvas.addEventListener('mousedown', (event) => {
      if (C_STARFIELD && event.button === 1) event.preventDefault();
    });

    canvas.addEventListener('pointerleave', () => {
      if (drag) return;
      clearHover();
      canvas.style.cursor = 'grab';
      draw(performance.now());
    });

    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (!graph) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      zoomBy(Math.exp(-event.deltaY * 0.0012), x, y);
    }, { passive: false });
  }

  function findInitialStar(value) {
    if (!value) return null;
    const numeric = Number(value);
    if (Number.isFinite(numeric) && DATA.stars[numeric]) return DATA.stars[numeric];
    const lowered = value.toLowerCase();
    return DATA.stars.find((star) => star.label.toLowerCase() === lowered) || null;
  }

  function boot() {
    const params = new URLSearchParams(window.location.search);
    try {
      const savedTheme = window.localStorage.getItem('mg-layered-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') state.theme = savedTheme;
      if (window.localStorage.getItem('mg-layered-left-collapsed') === '1') state.leftCollapsed = true;
      if (window.localStorage.getItem('mg-layered-right-collapsed') === '1') state.rightCollapsed = true;
    } catch (error) {
      // private context
    }
    const requestedTheme = params.get('theme');
    if (requestedTheme === 'light' || requestedTheme === 'dark') state.theme = requestedTheme;
    document.documentElement.dataset.theme = state.theme;

    const queryParam = params.get('q');
    if (queryParam) {
      state.query = queryParam;
      $('#searchInput').value = queryParam;
    }
    const urlBasis = params.get('timeBasis');
    if (urlBasis === 'started' || urlBasis === 'updated') state.time.basis = urlBasis;
    const urlGrain = params.get('timeGrain');
    if (TIMELINE_GRAIN_OPTIONS.some((option) => option.id === urlGrain)) state.time.grain = urlGrain;
    let urlFrom = params.get('timeFrom') || '';
    let urlTo = params.get('timeTo') || '';
    if (localDayStart(urlFrom) == null) urlFrom = '';
    if (localDayStart(urlTo) == null) urlTo = '';
    if (urlFrom && urlTo && urlFrom > urlTo) [urlFrom, urlTo] = [urlTo, urlFrom];
    state.time.from = urlFrom;
    state.time.to = urlTo;
    rebuildDerivedData();
    const requestedStar = findInitialStar(params.get('star'));
    const requestedGroup = params.get('group') || (params.get('layer') === 'detail' ? null : null);
    if (requestedStar && timeView.starIds.has(requestedStar.id)) {
      state.layer = 'detail';
      state.focusGroup = requestedStar.groupId;
      state.selectedStar = requestedStar.id;
    } else if (requestedGroup || params.get('layer') === 'detail') {
      const group = groupById.get(requestedGroup || '');
      if (group && group.starCount > 0) {
        state.layer = 'detail';
        state.focusGroup = group.id;
      }
    }
    const requestedScope = params.get('scope');
    if (requestedScope === 'all' || requestedScope === 'galaxy' || requestedScope === 'star') state.scope = requestedScope;
    normalizeScope();

    $('#brandSub').textContent = `${fmtNum(DATA.meta.sessions)} 个会话 · ${fmtNum(DATA.meta.messages)} 条消息 · 可下钻双层星系`;
    $('#searchIcon').innerHTML = ICONS.search;
    bindEvents();
    applyRailState('left');
    applyRailState('right');
    resizeCanvas();
    ensureGraph(true);
    recomputeSearch();
    renderAll();
    applyRailState('left');
    applyRailState('right');
    draw(performance.now());

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        const before = getAspect();
        const changed = resizeCanvas();
        if (!changed) return;
        if (graph) {
          const after = getAspect();
          if (Math.abs(before - after) > 0.22) ensureGraph(true);
          else {
            fitGraph(graph);
            resetCamera();
          }
        }
        draw(performance.now());
      });
      observer.observe(stageEl);
    } else {
      window.addEventListener('resize', () => {
        resizeCanvas();
        if (graph) ensureGraph(true);
        draw(performance.now());
      });
    }

    let lastDraw = 0;
    function tick(now) {
      window.requestAnimationFrame(tick);
      if (now - lastDraw < 20) return;
      lastDraw = now;
      if (!document.hidden) draw(now);
    }
    window.requestAnimationFrame(tick);
  }

  window.__mgProto = {
    get state() { return state; },
    get graph() { return graph; },
    get volumeRendererAvailable() { return Boolean(volumeRenderer && volumeRenderer.available); },
    get isVolumetric3D() { return VOLUMETRIC_3D; },
    getVolumeStats() {
      if (!volumeRenderer || !volumeRenderer.lastStats) return null;
      return { ...volumeRenderer.lastStats };
    },
    getStarfieldStats() {
      if (!graph || graph.layer !== 'overview' || !C_STARFIELD) return null;
      const scale = graph.fit.scale * camera.zoom;
      const galaxies = graph.galaxies.map((galaxy) => {
        const center = worldToScreen(galaxy.x, galaxy.y);
        const radius = galaxy.radius * scale;
        const visible = !(center.x + radius * 1.15 < -80 || center.x - radius * 1.15 > view.width + 80 ||
          center.y + radius * 1.15 < -80 || center.y - radius * 1.15 > view.height + 80);
        const catalog = galaxy.visualCatalog;
        const style = catalog && catalog.style;
        const tier = catalog ? STARFIELD_LOOK.tierForRadius(radius) : null;
        return {
          groupId: galaxy.groupId,
          kind: style ? style.kind : null,
          arms: style ? style.arms : null,
          bar: style ? Boolean(style.bar) : false,
          inclination: style ? style.inclination : null,
          roll: style ? style.roll : null,
          spin: style ? style.spin : null,
          radius,
          tier,
          visible,
          visibleCount: catalog && tier != null && visible ? STARFIELD_LOOK.resolvedCount(catalog.stars.length, tier) : 0,
          stars: catalog ? catalog.stars.length : 0,
          glows: catalog ? catalog.glows.length : 0,
          hii: catalog ? catalog.hii.length : 0,
          dusts: catalog ? catalog.dusts.length : 0,
        };
      });
      return {
        active: C_STARFIELD,
        zoom: camera.zoom,
        galaxies,
        visibleStars: galaxies.reduce((sum, galaxy) => sum + galaxy.visibleCount, 0),
        background: cBackground ? { ...cBackground.counts } : null,
        renderer: volumeRenderer && volumeRenderer.lastStats ? { ...volumeRenderer.lastStats } : null,
        starRenderer: starRendererActive,
      };
    },
    getGalaxyQuaternion(groupId) {
      if (!graph || graph.layer !== 'overview') return null;
      const galaxy = graph.galaxyByGroup.get(groupId);
      if (!galaxy || !Array.isArray(galaxy.orientationQ)) return null;
      return galaxy.orientationQ.slice();
    },
    getGalaxyDynamics(groupId) {
      if (!graph || graph.layer !== 'overview') return null;
      const galaxy = graph.galaxyByGroup.get(groupId);
      if (!galaxy || !Array.isArray(galaxy.orientationQ)) return null;
      const inertia = galaxy.volumeInertia || { speed: 0, axis: [0, 1, 0] };
      return {
        quaternion: galaxy.orientationQ.slice(),
        inertiaSpeed: Number(inertia.speed) || 0,
        inertiaAxis: Array.isArray(inertia.axis) ? inertia.axis.slice() : [0, 1, 0],
        dragging: Boolean(galaxy.volumeDragging),
        reducedMotion,
      };
    },
    view,
    camera,
    drillDown,
    backOverview,
    selectStar,
    openStar,
    clearStarSelection,
    setScope,
    setTheme,
    openReader,
    closeReader,
    toggleSort,
    recomputeSearch,
    setSort(nextSort) {
      state.sort = nextSort === 'date' ? 'date' : 'relevance';
      recomputeSearch();
      renderSubbar();
      renderLeftRail();
    },
    getTimeView() {
      return {
        active: timeView.active,
        sessionCount: timeView.sessionCount,
        docCount: timeView.docCount,
        starCount: timeView.starCount,
        edgeCount: timeView.edges.length,
        groupIds: activeGroups.map((group) => group.id),
        starIds: [...timeView.starIds],
        sessionIndexes: [...timeView.sessionIndexes],
        docIds: [...timeView.docIds],
        from: state.time.from,
        to: state.time.to,
        basis: state.time.basis,
        grain: state.time.grain,
        bucketCount: timelineHistogramBuckets.length,
        domain: timeDomain(),
      };
    },
    getNodeScreen(index) {
      if (!graph || graph.layer !== 'detail') return null;
      const node = graph.nodes[Number(index)];
      if (!node) return null;
      const world = nodeWorldPosition(node, currentNow);
      const point = worldToScreen(world.x, world.y);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + point.x,
        y: rect.top + point.y,
        kind: node.kind,
        starId: node.starId,
        groupId: node.groupId,
        label: node.label,
      };
    },
    getNodeMetrics(index) {
      if (!graph || graph.layer !== 'detail') return null;
      const node = graph.nodes[Number(index)];
      if (!node) return null;
      const look = C_STARFIELD && node.kind !== 'ghost' && STARFIELD_LOOK
        ? cNodeLook(node.groupId, node.starId, node.brightnessScore)
        : null;
      return {
        visualRadius: cDetailNodeVisualRadius(node, camera.zoom),
        hitRadius: cDetailNodeHitRadius(node, camera.zoom),
        brightnessScore: Number.isFinite(node.brightnessScore) ? node.brightnessScore : null,
        messageScore: Number.isFinite(node.messageScore) ? node.messageScore : null,
        flux: look ? look.flux : null,
        brightnessFactor: cNodeLuminance(node.brightnessScore),
      };
    },
    getDetailEdgeMetrics(index) {
      if (!graph || graph.layer !== 'detail') return null;
      const edge = graph.edges[Number(index)];
      if (!edge) return null;
      const sourceWorld = nodeWorldPosition(graph.nodes[edge.source], currentNow);
      const targetWorld = nodeWorldPosition(graph.nodes[edge.target], currentNow);
      const source = worldToScreen(sourceWorld.x, sourceWorld.y);
      const target = worldToScreen(targetWorld.x, targetWorld.y);
      const route = detailEdgeRoute(edge, source, target);
      const style = C_SEMANTIC_NODE_ENCODING ? detailEdgeCStyle(edge) : detailEdgeBaseStyle(edge);
      const rect = canvas.getBoundingClientRect();
      const focus = C_SEMANTIC_NODE_ENCODING ? detailFocusState(currentNow) : null;
      let presentation = detailEdgeDisplayState(Number(index), edge, focus, camera.zoom);
      if (focus && presentation.visible) {
        const reveal = detailHoverEdgeReveal(Number(index), edge, currentNow);
        presentation = {
          ...presentation,
          alpha: presentation.alpha * reveal,
          flowEnabled: presentation.flowEnabled && reveal > 0.55,
        };
      }
      if (C_SEMANTIC_NODE_ENCODING && !focus) {
        const fade = detailHoverFadeState(currentNow);
        if (fade && fade.edges.has(Number(index))) {
          const focusStyle = detailEdgeDisplayState(
            Number(index), edge, { focusNodes: new Set(), focusEdges: fade.edges }, camera.zoom,
          );
          const startReveal = fade.startReveals && fade.startReveals.has(Number(index))
            ? fade.startReveals.get(Number(index))
            : 1;
          presentation = {
            ...focusStyle,
            mode: 'fade',
            flowEnabled: false,
            alpha: focusStyle.alpha * fade.factor * startReveal,
          };
        }
      }
      return {
        edgeIndex: Number(index),
        weight: edge.weight,
        cross: Boolean(edge.cross),
        bend: Number.isFinite(edge.bend) ? edge.bend : null,
        curved: route.curved,
        width: style.width * clamp(camera.zoom, 0.7, 1.8),
        alpha: style.alpha,
        dash: edge.cross ? [4, 5] : [],
        source: { x: rect.left + source.x, y: rect.top + source.y },
        control: { x: rect.left + route.controlX, y: rect.top + route.controlY },
        target: { x: rect.left + target.x, y: rect.top + target.y },
        flow: C_SEMANTIC_NODE_ENCODING ? detailEdgeFlow(edge, currentNow, false) : null,
        presentation,
      };
    },
    getDetailHoverFeedback(now = performance.now()) {
      if (!graph || graph.layer !== 'detail') return null;
      const hoverNode = state.hoverNode;
      const focus = C_SEMANTIC_NODE_ENCODING ? detailFocusState(now) : null;
      const incidentEdges = [];
      let maxReveal = 0;
      let visibleIncident = 0;
      if (hoverNode != null) {
        for (let index = 0; index < graph.edges.length; index += 1) {
          const edge = graph.edges[index];
          if (edge.source !== hoverNode && edge.target !== hoverNode) continue;
          const reveal = detailHoverEdgeReveal(index, edge, now);
          const presentation = focus ? detailEdgeDisplayState(index, edge, focus, camera.zoom) : null;
          const visible = Boolean(presentation && presentation.visible && reveal > 0.001);
          maxReveal = Math.max(maxReveal, reveal);
          if (visible) visibleIncident += 1;
          incidentEdges.push({
            index,
            reveal,
            visible,
            mode: presentation && presentation.visible ? presentation.mode : 'hidden',
            alpha: presentation && presentation.visible ? presentation.alpha * reveal : 0,
            flowEnabled: Boolean(presentation && presentation.visible && presentation.flowEnabled && reveal > 0.55),
          });
        }
      }
      return {
        hoverNode,
        ageMs: hoverNode == null ? null : detailHoverAge(now),
        intentReady: hoverNode != null && detailHoverReady(now),
        pulse: hoverNode == null ? 0 : detailHoverNodePulse(hoverNode, now),
        reducedMotion,
        timings: {
          pulseMs: C_DETAIL_HOVER_PULSE_MS,
          intentMs: C_DETAIL_HOVER_INTENT_MS,
          revealMs: C_DETAIL_EDGE_REVEAL_MS,
          staggerMs: C_DETAIL_EDGE_STAGGER_MS,
          fadeMs: C_DETAIL_HOVER_FADE_MS,
        },
        nodeRadius: hoverNode != null && graph.nodes[hoverNode]
          ? cDetailNodeVisualRadius(graph.nodes[hoverNode], camera.zoom)
          : null,
        focusEdgeCount: focus ? focus.focusEdges.size : 0,
        incidentCount: incidentEdges.length,
        visibleIncident,
        maxReveal,
        incidentEdges,
      };
    },
    getDetailEdgeHit(clientX, clientY) {
      if (!graph || graph.layer !== 'detail') return null;
      const rect = canvas.getBoundingClientRect();
      const hit = hitTestDetailEdge(Number(clientX) - rect.left, Number(clientY) - rect.top);
      return hit ? hit.index : null;
    },
    getCoreScreen(groupId, starId) {
      if (!graph || graph.layer !== 'overview') return null;
      const galaxy = graph.galaxyByGroup.get(groupId);
      const core = galaxy ? galaxy.coreStars.find((item) => item.starId === Number(starId)) : null;
      if (!galaxy || !core) return null;
      const world = coreWorldPosition(core, galaxy, currentNow);
      const point = worldToScreen(world.x, world.y);
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + point.x, y: rect.top + point.y, groupId: galaxy.groupId, starId: core.starId, label: core.label };
    },
    getCoreMetrics(groupId, starId) {
      if (!graph || graph.layer !== 'overview') return null;
      const galaxy = graph.galaxyByGroup.get(groupId);
      const core = galaxy ? galaxy.coreStars.find((item) => item.starId === Number(starId)) : null;
      if (!galaxy || !core) return null;
      const fitScale = graph.fit.scale;
      const look = C_STARFIELD && STARFIELD_LOOK
        ? cNodeLook(galaxy.groupId, core.starId, core.brightnessScore)
        : null;
      return {
        visualRadius: cCoreVisualRadius(core, fitScale, camera.zoom),
        hitRadius: cCoreHitRadius(core, fitScale, camera.zoom),
        brightnessScore: Number.isFinite(core.brightnessScore) ? core.brightnessScore : null,
        messageScore: Number.isFinite(core.messageScore) ? core.messageScore : null,
        flux: look ? look.flux : null,
        brightnessFactor: cNodeLuminance(core.brightnessScore),
      };
    },
    getGalaxyScreen(groupId) {
      if (!graph || graph.layer !== 'overview') return null;
      const galaxy = graph.galaxyByGroup.get(groupId);
      if (!galaxy) return null;
      const point = worldToScreen(galaxy.x, galaxy.y);
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + point.x, y: rect.top + point.y, groupId: galaxy.groupId };
    },
    rotateGalaxy3D,
    resetGalaxy3D,
    get docCount() { return DATA.meta.docs; },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
