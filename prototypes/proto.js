(function () {
  'use strict';

  const DATA = window.__KG_DATA__;
  if (!DATA) {
    document.body.innerHTML = '<div style="padding:32px;color:#fff">原型数据没有加载成功。</div>';
    return;
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const FONT = '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif';
  const MONO = '"Cascadia Code", "SFMono-Regular", Consolas, monospace';

  const ICONS = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.2 4.2"></path></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="4"></circle><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"></path></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 15.3A8.3 8.3 0 0 1 8.7 3.8 8.4 8.4 0 1 0 20.2 15.3Z"></path></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.2V4.8h5.4"></path><path d="M5.2 5.8a7.6 7.6 0 1 1-1 8.5"></path></svg>',
  };

  const MODES = {
    A: {
      letter: 'A',
      title: '关键词星体',
      tab: '星体=主题，连线=关联',
      desc: '星体大小由会话覆盖与消息命中共同决定；连线粗细与数字显示关键词之间的关联强度。',
      note: '星体大小 = 权重 · 连线 = 关联度',
      footnote: '拖拽平移 · 滚轮缩放 · 点击星体查看命中对话 · 点击空白取消选中',
    },
    B: {
      letter: 'B',
      title: '关键词 + 会话',
      tab: '会话环绕星体',
      desc: '关键词星体之间保留主题关联，会话以小型光点环绕在相关星体周围；点击会话光点查看它的片段。',
      note: '星体 + 会话节点 · 会话环绕主题',
      footnote: '点击会话光点查看片段 · 点击空白取消选中 · 滚轮缩放',
    },
    C: {
      letter: 'C',
      title: '项目星座',
      tab: '按项目聚成星系',
      desc: '先按项目目录把关键词归入星系，再在星系内部布局；跨项目关联用较淡的虚线保留。',
      note: '项目星系 · 组内关联 · 跨项目虚线',
      footnote: '点击左侧项目聚焦星系 · 点击空白取消选中 · 滚轮缩放',
    },
  };

  const state = {
    mode: 'A',
    theme: 'dark',
    selectedStar: null,
    selectedSession: null,
    query: '',
    scope: 'all',
    sort: 'relevance',
    focusGroup: 'all',
    showSessions: true,
    showCross: true,
    hoverNode: null,
    hoverEdge: null,
    search: null,
    chosen: null,
    readerDoc: null,
    refreshing: false,
  };

  const sessionByIndex = new Map(DATA.sessions.map((session) => [session.index, session]));
  const groupById = new Map(DATA.groups.map((group) => [group.id, group]));
  const docById = DATA.docs;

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
      return [
        parseInt(value[0] + value[0], 16),
        parseInt(value[1] + value[1], 16),
        parseInt(value[2] + value[2], 16),
      ];
    }
    if (value.length >= 6) {
      return [
        parseInt(value.slice(0, 2), 16),
        parseInt(value.slice(2, 4), 16),
        parseInt(value.slice(4, 6), 16),
      ];
    }
    return [123, 176, 255];
  }

  function rgba(color, alpha) {
    if (typeof color === 'string' && color.startsWith('#')) {
      const [r, g, b] = hexToRgb(color);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return color;
  }

  function mixColors(a, b) {
    const left = hexToRgb(a);
    const right = hexToRgb(b);
    return `rgb(${Math.round((left[0] + right[0]) / 2)}, ${Math.round((left[1] + right[1]) / 2)}, ${Math.round((left[2] + right[2]) / 2)})`;
  }

  function seededRandom(seed) {
    let stateValue = seed >>> 0;
    return function random() {
      stateValue += 0x6D2B79F5;
      let t = stateValue;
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
    for (const part of query.split(/\s+/)) {
      if (part) terms.add(part);
    }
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

  function recomputeSearch() {
    const raw = state.query.trim();
    const lowerRaw = raw.toLowerCase();
    const terms = raw ? queryTerms(raw) : [];
    const starScope = state.scope === 'star' && state.selectedStar != null ? state.selectedStar : null;

    let starHits = [];
    if (raw && starScope == null) {
      starHits = DATA.stars.map((star) => {
        const label = star.label.toLowerCase();
        const haystack = label + ' ' + star.aliases.join(' ').toLowerCase();
        let score = 0;
        if (label === lowerRaw) score += 100;
        else if (label.includes(lowerRaw)) score += 40;
        for (const term of terms) {
          if (haystack.includes(term)) score += term === lowerRaw ? 20 : 8;
        }
        if (!score) return null;
        return { star, score };
      }).filter(Boolean).sort((a, b) => b.score - a.score || b.star.weight - a.star.weight).slice(0, 8);
    }

    const pool = DATA.docs.filter((doc) => starScope == null || doc.topics.includes(starScope));
    let entries = [];
    if (raw || starScope != null) {
      entries = pool.map((doc) => {
        const session = sessionByIndex.get(doc.sessionIndex);
        if (!raw) return { doc, session, score: 1 };
        const body = ((doc.snippet || '') + ' ' + (doc.text || '')).toLowerCase();
        const title = (session && session.title ? session.title : '').toLowerCase();
        let score = 0;
        for (const term of terms) {
          score += countOccurrences(body, term);
          if (title.includes(term)) score += 2;
        }
        if (!score) return null;
        return { doc, session, score };
      }).filter(Boolean);
      entries.sort((a, b) => {
        if (state.sort === 'date') return b.doc.timeMs - a.doc.timeMs || b.score - a.score;
        return b.score - a.score || b.doc.timeMs - a.doc.timeMs;
      });
    }

    const totalDocs = entries.length;
    state.search = {
      raw,
      terms,
      starScope,
      starHits,
      docs: entries.slice(0, 40),
      totalDocs,
    };
  }

  // ---------------------------------------------------------------------------
  // Render UI
  // ---------------------------------------------------------------------------

  function renderTabs() {
    const nav = $('#modeTabs');
    nav.innerHTML = ['A', 'B', 'C'].map((key) => {
      const mode = MODES[key];
      return `<button class="mode-tab${state.mode === key ? ' active' : ''}" type="button" data-action="set-mode" data-mode="${key}" title="${mode.desc}">
        <span class="tab-letter">${mode.letter}</span>
        <span class="tab-copy"><strong>${mode.title}</strong><small>${mode.tab}</small></span>
      </button>`;
    }).join('');
  }

  function renderTopActions() {
    const themeButton = $('#themeToggle');
    themeButton.innerHTML = state.theme === 'dark' ? ICONS.sun : ICONS.moon;
    themeButton.title = state.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题';
    themeButton.setAttribute('aria-label', themeButton.title);
    const choose = $('#chooseModeBtn');
    choose.textContent = state.chosen === state.mode ? `已记录方案 ${state.mode}` : `采用方案 ${state.mode}`;
  }

  function renderSubbar() {
    const scopeButtons = $('#scopeToggle');
    const starDisabled = state.selectedStar == null;
    scopeButtons.innerHTML = `
      <button class="seg-btn${state.scope === 'all' ? ' active' : ''}" type="button" data-action="set-scope" data-scope="all">全图</button>
      <button class="seg-btn${state.scope === 'star' ? ' active' : ''}" type="button" data-action="set-scope" data-scope="star"${starDisabled ? ' disabled' : ''}>当前星体</button>`;
    const sortButton = $('#sortToggle');
    sortButton.textContent = (state.sort === 'date' ? '日期优先' : '相关度优先') + ' ↓';
    sortButton.title = '切换检索结果排序';
    const input = $('#searchInput');
    const star = state.selectedStar != null ? DATA.stars[state.selectedStar] : null;
    input.placeholder = state.scope === 'star' && star ? `在「${star.label}」中检索内容…` : '搜索星体或对话内容…';
    $('#searchClear').hidden = !state.query;
    $('#modeNote').textContent = MODES[state.mode].note;
  }

  function starRankRow(star) {
    const selected = state.selectedSession == null && state.selectedStar === star.id;
    return `<button class="rank-row${selected ? ' selected' : ''}" type="button" data-action="select-star" data-star="${star.id}">
      <span class="rank-num">${String(star.id + 1).padStart(2, '0')}</span>
      <span class="dot" style="--dot-color:${star.color}"></span>
      <span class="rank-label">${escapeHtml(star.label)}</span>
      <span class="rank-meta">${fmtNum(star.sessionCount)} 会话</span>
    </button>`;
  }

  function projectRowsHtml() {
    const groups = DATA.groups.filter((group) => group.starCount > 0).sort((a, b) => b.starCount - a.starCount);
    const rows = [`<button class="project-row${state.focusGroup === 'all' ? ' active' : ''}" type="button" data-action="focus-group" data-group="all">
      <span class="dot" style="--dot-color:#8fb6ff"></span>
      <span class="project-label">全部星系</span>
      <span class="project-meta">${DATA.stars.length} 星体</span>
    </button>`];
    for (const group of groups) {
      rows.push(`<button class="project-row${state.focusGroup === group.id ? ' active' : ''}" type="button" data-action="focus-group" data-group="${escapeHtml(group.id)}">
        <span class="dot" style="--dot-color:${group.color}"></span>
        <span class="project-label">${escapeHtml(group.label)}</span>
        <span class="project-meta">${group.starCount} 星体 · ${fmtNum(group.sessionCount)} 会话</span>
      </button>`);
    }
    return `<div class="rail-head"><div class="rail-kicker">项目星系</div><div class="rail-meta">${groups.length} 个星系</div></div>${rows.join('')}`;
  }

  function groupsLegendHtml() {
    const groups = DATA.groups.filter((group) => group.starCount > 0).sort((a, b) => b.starCount - a.starCount);
    return `<div class="rail-subhead"><span>颜色图例</span><span>主项目</span></div>
      <div class="legend-grid">${groups.map((group) => `<div class="legend-item"><span class="dot" style="--dot-color:${group.color}"></span><span>${escapeHtml(group.label)} · ${group.starCount}</span></div>`).join('')}</div>`;
  }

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

  function renderLeftRail() {
    const rail = $('#leftRail');
    const search = state.search || { raw: '', starHits: [], docs: [], totalDocs: 0, terms: [], starScope: null };
    const starScope = search.starScope != null ? DATA.stars[search.starScope] : null;
    const terms = search.terms.length ? search.terms : (starScope ? [starScope.label, ...starScope.aliases] : []);
    let html = '<div class="rail-scroll">';

    if (search.raw || starScope) {
      if (starScope) {
        html += `<div class="scope-banner"><span>检索范围：<strong>${escapeHtml(starScope.label)}</strong></span><button class="scope-reset" type="button" data-action="set-scope" data-scope="all">切回全图</button></div>`;
      }
      if (search.raw) {
        html += `<div class="rail-head"><div class="rail-kicker">检索结果</div><div class="rail-meta">${fmtNum(search.totalDocs)} 条对话${search.starHits.length ? ` · ${search.starHits.length} 颗星体` : ''}</div></div>`;
      } else {
        html += `<div class="rail-head"><div class="rail-kicker">当前星体内容</div><div class="rail-meta">${fmtNum(search.totalDocs)} 段示例对话</div></div>`;
      }
      if (search.starHits.length) {
        html += `<div class="rail-subhead"><span>匹配星体</span><span>相关度优先</span></div>`;
        html += search.starHits.map(({ star }) => {
          const selected = state.selectedStar === star.id && state.selectedSession == null;
          return `<button class="star-result${selected ? ' selected' : ''}" type="button" data-action="select-star" data-star="${star.id}">
            <span class="dot" style="--dot-color:${star.color}"></span>
            <span class="star-result-label">${highlightText(star.label, search.terms)}</span>
            <span class="star-result-meta">${escapeHtml(star.groupLabel)} · ${fmtNum(star.sessionCount)} 会话</span>
          </button>`;
        }).join('');
      }
      if (search.docs.length) {
        html += `<div class="rail-subhead"><span>匹配对话</span><span>${state.sort === 'date' ? '日期优先' : '相关度优先'}</span></div>`;
        html += search.docs.map((entry) => resultCard(entry, terms)).join('');
      } else if (search.raw) {
        html += '<div class="rail-empty">没有匹配的对话。试试更短、更具体的关键词，或切回“全图”范围。</div>';
      }
      html += `<div class="data-note">原型从 ${fmtNum(DATA.meta.docs)} 段代表性对话中检索；正式版会索引全部 ${fmtNum(DATA.meta.messages)} 条消息，并随工作区更新自动增量同步。</div>`;
    } else {
      if (state.mode === 'C') html += projectRowsHtml();
      html += '<div class="rail-head"><div class="rail-kicker">高频星体</div><div class="rail-meta">按权重排序</div></div>';
      html += '<p class="rail-hint">点击星体或星图中的节点查看关联与命中内容；在上方输入关键词可检索星体和对话。</p>';
      const topCount = state.mode === 'C' ? 9 : 12;
      html += DATA.stars.slice(0, topCount).map(starRankRow).join('');
      if (state.mode !== 'C') html += groupsLegendHtml();
      const bNote = state.mode === 'B'
        ? `B 方案在画布上展示了 ${fmtNum(DATA.meta.sessionNodes)} / ${fmtNum(DATA.meta.sessions)} 个代表会话节点；`
        : '';
      html += `<div class="data-note">${bNote}当前原型由 ${fmtNum(DATA.meta.sessions)} 个真实会话生成 ${fmtNum(DATA.meta.topics)} 颗星体。A/B/C 共享同一批主题统计，只改变图谱结构。</div>`;
    }

    html += '</div>';
    rail.innerHTML = html;
  }

  function relatedRowsHtml(star) {
    const related = star.related.slice(0, 6).map((relation) => ({ ...relation, star: DATA.stars[relation.id] })).filter((relation) => relation.star);
    if (!related.length) return '<div class="rail-empty">暂时没有达到展示阈值的关联星体。</div>';
    return related.map((relation) => `<button class="related-row" type="button" data-action="select-star" data-star="${relation.id}" title="关联度 ${relation.weight.toFixed(2)} · 共现 ${fmtNum(relation.cooccur)} 条消息">
      <span class="dot" style="--dot-color:${relation.star.color}"></span>
      <span class="related-label">${escapeHtml(relation.star.label)}</span>
      <span class="related-bar"><i style="width:${Math.max(5, Math.min(100, relation.weight * 100)).toFixed(1)}%"></i></span>
      <span class="related-value">${relation.weight.toFixed(2)}</span>
    </button>`).join('');
  }

  function starDetailHtml(star) {
    const docs = star.docIds.map((id) => docById[id]).filter(Boolean).sort((a, b) => b.timeMs - a.timeMs).slice(0, 4);
    const highlightTerms = [star.label, ...star.aliases];
    let html = '<div class="rail-scroll">';
    html += `<div class="rail-head"><div class="rail-kicker">星体档案</div><div class="rail-meta">权重排名 #${star.id + 1}</div></div>`;
    html += `<div class="star-hero">
      <div class="star-orb" style="--orb-color:${star.color}"></div>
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
    html += `<div class="rail-subhead"><span>关联星体</span><span>${star.related.length} 条</span></div>`;
    html += relatedRowsHtml(star);
    html += `<div class="rail-subhead"><span>命中对话</span><span>按日期</span></div>`;
    html += docs.length
      ? docs.map((doc) => resultCard({ doc, session: sessionByIndex.get(doc.sessionIndex) }, highlightTerms)).join('')
      : '<div class="rail-empty">这个星体暂时没有示例对话。</div>';
    html += `<div class="detail-note">星体大小由会话覆盖与消息命中共同计算；关联度 = 两颗星体在同一批消息中的共现强度（0–1）。点击对话可打开阅读器并定位命中消息。</div>`;
    html += '</div>';
    return html;
  }

  function sessionDetailHtml(session) {
    const stars = session.starIds.map((id) => DATA.stars[id]).filter(Boolean);
    const docs = session.docIds.map((id) => docById[id]).filter(Boolean).sort((a, b) => b.timeMs - a.timeMs).slice(0, 5);
    const highlightTerms = stars[0] ? [stars[0].label, ...stars[0].aliases] : [];
    let html = '<div class="rail-scroll">';
    html += `<div class="rail-head"><div class="rail-kicker">会话档案</div><div class="rail-meta">${fmtDateShort(session.updatedMs)}</div></div>`;
    html += `<h2 class="detail-title session-title">${escapeHtml(session.title)}</h2>`;
    html += `<div class="chips">
      <span class="chip"><span class="dot" style="--dot-color:${session.color}"></span>${escapeHtml(session.groupLabel)}</span>
      <span class="chip subtle">${fmtNum(session.messageCount)} 条消息</span>
      <span class="chip subtle">${fmtDateTime(session.startedMs)}</span>
    </div>`;
    html += '<div class="section-line"></div>';
    html += `<div class="rail-subhead"><span>关联星体</span><span>${stars.length} 颗</span></div>`;
    html += `<div class="keyword-chips">${stars.map((star) => `<button class="keyword-chip" type="button" data-action="select-star" data-star="${star.id}"><span class="dot" style="--dot-color:${star.color}"></span>${escapeHtml(star.label)}</button>`).join('') || '<span class="rail-empty">没有匹配到主题</span>'}</div>`;
    html += '<div class="rail-subhead"><span>会话片段</span><span>可点击定位</span></div>';
    html += docs.length
      ? docs.map((doc) => resultCard({ doc, session: sessionByIndex.get(doc.sessionIndex) }, highlightTerms)).join('')
      : '<div class="rail-empty">这个会话暂时没有示例片段。</div>';
    html += `<div class="detail-note">原型画布展示 ${fmtNum(DATA.meta.sessionNodes)} / ${fmtNum(DATA.meta.sessions)} 个会话节点。点击片段可在阅读器中查看命中消息及其上下文。</div>`;
    html += '</div>';
    return html;
  }

  function overviewDetailHtml() {
    return `<div class="rail-scroll">
      <div class="rail-head"><div class="rail-kicker">星图概览</div><div class="rail-meta">未选中节点</div></div>
      <h2 class="detail-title">记忆星图</h2>
      <p class="rail-hint" style="margin-top:8px">点击任意星体，查看它的权重、关联星体和命中的对话；点击会话光点，查看该会话的片段。</p>
      <div class="metrics" style="margin-top:12px">
        <div class="metric"><b>${fmtNum(DATA.meta.sessions)}</b><span>会话</span></div>
        <div class="metric"><b>${fmtNum(DATA.meta.messages)}</b><span>消息</span></div>
        <div class="metric"><b>${fmtNum(DATA.meta.topics)}</b><span>关键词星体</span></div>
        <div class="metric"><b>${fmtNum(DATA.meta.edges)}</b><span>主题关联</span></div>
      </div>
      <div class="section-line"></div>
      <div class="rail-subhead"><span>怎么读</span><span>方案 ${state.mode}</span></div>
      <div class="detail-note" style="margin-top:0;border-top:0;padding-top:0">星体越大，代表覆盖的会话越多、在消息中越常出现；连线越粗，代表两颗星体在更多消息中同时出现。颜色表示星体最主要的项目归属。</div>
      <div class="detail-note">当前是交互原型：用精选主题与真实归档统计展示 A/B/C 三种结构。正式版会随着工作区更新增量同步，并索引全部消息。</div>
    </div>`;
  }

  function renderRightRail() {
    const rail = $('#rightRail');
    if (state.selectedSession != null) {
      const session = sessionByIndex.get(state.selectedSession);
      if (session) {
        rail.innerHTML = sessionDetailHtml(session);
        return;
      }
    }
    if (state.selectedStar != null) {
      const star = DATA.stars[state.selectedStar];
      if (star) {
        rail.innerHTML = starDetailHtml(star);
        return;
      }
    }
    rail.innerHTML = overviewDetailHtml();
  }

  function renderStageChrome() {
    const mode = MODES[state.mode];
    $('#stageModeLabel').textContent = `方案 ${state.mode} · ${mode.title}`;
    let description = mode.desc;
    if (state.mode === 'B') {
      description += ` 原型画布展示 ${fmtNum(DATA.meta.sessionNodes)} / ${fmtNum(DATA.meta.sessions)} 个代表会话。`;
    }
    if (state.mode === 'C' && state.focusGroup !== 'all') {
      const group = groupById.get(state.focusGroup);
      if (group) description += ` 当前聚焦：${group.label}。`;
    }
    $('#stageModeDesc').textContent = description;

    let hud = '';
    if (state.mode === 'B') {
      hud += `<button class="hud-btn${state.showSessions ? ' toggled' : ''}" type="button" data-action="toggle-sessions" title="显示或隐藏会话节点">会话节点 · ${state.showSessions ? '开' : '关'}</button>`;
    }
    if (state.mode === 'C') {
      hud += `<button class="hud-btn${state.showCross ? ' toggled' : ''}" type="button" data-action="toggle-cross" title="显示或隐藏跨项目关联">跨项目连线 · ${state.showCross ? '开' : '关'}</button>`;
    }
    hud += `<button class="hud-btn icon-only" type="button" data-action="zoom-out" title="缩小" aria-label="缩小">−</button>
      <button class="hud-btn icon-only" type="button" data-action="zoom-in" title="放大" aria-label="放大">+</button>
      <button class="hud-btn icon-only" type="button" data-action="reset-view" title="重置视角" aria-label="重置视角">${ICONS.reset}</button>`;
    $('#stageHud').innerHTML = hud;

    const groupDots = DATA.groups.filter((group) => group.starCount > 0).sort((a, b) => b.starCount - a.starCount).slice(0, 3)
      .map((group) => `<span class="legend-dot" style="--dot-color:${group.color}"></span>`).join('');
    let legend = '<span class="legend-pill"><span class="legend-stars"><i></i><i></i><i></i></span>星体大小 = <b>权重</b></span>';
    legend += '<span class="legend-pill"><span class="legend-lines"><i></i><i></i><i></i></span>连线 = <b>关联度</b></span>';
    if (state.mode === 'B') {
      legend += '<span class="legend-pill"><span class="legend-dot" style="--dot-color:var(--accent)"></span>小光点 = <b>会话</b></span>';
    } else {
      legend += `<span class="legend-pill"><span class="legend-dots">${groupDots}</span>颜色 = <b>主项目</b></span>`;
    }
    if (state.mode === 'C' && state.showCross) {
      legend += '<span class="legend-pill">虚线 = <b>跨项目关联</b></span>';
    }
    $('#stageLegend').innerHTML = legend;
    $('#stageFootnote').textContent = mode.footnote;
  }

  function renderAll() {
    renderTabs();
    renderTopActions();
    renderSubbar();
    renderLeftRail();
    renderRightRail();
    renderStageChrome();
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
          <div class="reader-kicker">对话阅读器 · 原型</div>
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
        <div class="reader-note">已跳到命中的消息，并展开它前后各 2 条上下文。正式版会显示完整会话并定位到原始记录。</div>
        <div class="reader-thread">${messages}</div>
      </div>
      <div class="reader-foot">
        <span>原型只保留命中附近的消息；正式版显示完整对话。</span>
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

  const LAYOUT_W = 1200;
  const worldHeight = (aspect) => LAYOUT_W / Math.max(0.6, Math.min(2.4, aspect));

  const starRadius = (star) => 5 + 21 * Math.pow(star.sizeScore, 1.12);
  const sessionRadius = (session) => 2.2 + 3.5 * session.nodeWeight;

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
      groupCenters: null,
      groupGravity: 0,
      crossEdgeStrength: 0,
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
        if (edge.kind !== 'star-star' || edge.layout === false) continue;
        const a = nodes[edge.source];
        const b = nodes[edge.target];
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const target = opts.edgeLength - edge.weight * 55 + (a.r + b.r) * 0.9;
        let spring = (dist - target) * opts.edgeStrength * edge.weight * alpha;
        if (edge.cross) spring *= opts.crossEdgeStrength;
        const ux = dx / dist;
        const uy = dy / dist;
        fx[edge.source] += ux * spring;
        fy[edge.source] += uy * spring;
        fx[edge.target] -= ux * spring;
        fy[edge.target] -= uy * spring;
      }
      for (let i = 0; i < count; i += 1) {
        const node = nodes[i];
        let gx = opts.centerX;
        let gy = opts.centerY;
        let gravity = opts.gravity;
        if (opts.groupCenters && node.groupId && opts.groupCenters.has(node.groupId)) {
          const center = opts.groupCenters.get(node.groupId);
          gx = center.x;
          gy = center.y;
          gravity += opts.groupGravity;
        }
        fx[i] += (gx - node.x) * gravity;
        fy[i] += (gy - node.y) * gravity;
        node.x = clamp(node.x + clamp(fx[i], -opts.stepLimit, opts.stepLimit), 30, W - 30);
        node.y = clamp(node.y + clamp(fy[i], -opts.stepLimit, opts.stepLimit), 30, H - 30);
      }
    }
  }

  let starBase = null;

  function buildStarBase(aspect) {
    const W = LAYOUT_W;
    const H = worldHeight(aspect);
    const random = seededRandom(3607);
    const nodes = DATA.stars.map((star, index) => {
      const angle = index * 2.399963229728653;
      const radius = Math.sqrt((index + 0.5) / DATA.stars.length) * Math.min(W, H) * 0.36;
      return {
        kind: 'star',
        starId: star.id,
        label: star.label,
        groupId: star.groupId,
        color: star.color,
        r: starRadius(star),
        x: W / 2 + Math.cos(angle) * radius + (random() - 0.5) * 70,
        y: H / 2 + Math.sin(angle) * radius + (random() - 0.5) * 70,
      };
    });
    const edges = DATA.edges.map((edge) => ({
      kind: 'star-star',
      source: edge.source,
      target: edge.target,
      weight: edge.weight,
      cooccur: edge.cooccur,
      cross: false,
      layout: true,
    }));
    runForceLayout(nodes, edges, W, H);
    return { aspect, nodes, edges, W, H };
  }

  function getStarBase(aspect) {
    if (!starBase || Math.abs(starBase.aspect - aspect) > 0.2) starBase = buildStarBase(aspect);
    return starBase;
  }

  function initialSessionPosition(session, starNodes) {
    const primaryStar = starNodes[session.starIds[0]] || { x: LAYOUT_W / 2, y: worldHeight(getAspect()) / 2 };
    const angle = hash01(session.id, 'a') * Math.PI * 2 + (session.index % 7) * 0.37;
    const radius = 18 + hash01(session.id, 'r') * 48 + (session.index % 5) * 5;
    return { x: primaryStar.x + Math.cos(angle) * radius, y: primaryStar.y + Math.sin(angle) * radius * 0.9 };
  }

  function relaxSessionNodes(nodes, starCount, W, H) {
    const sessionNodes = nodes.slice(starCount);
    const anchors = new Map();
    for (const node of sessionNodes) {
      const session = node.session;
      const primaryStar = nodes[session.starIds[0]];
      anchors.set(node.sessionIndex, primaryStar ? { x: primaryStar.x, y: primaryStar.y } : { x: W / 2, y: H / 2 });
    }
    for (let iter = 0; iter < 64; iter += 1) {
      const alpha = 1 - iter / 64;
      for (const node of sessionNodes) {
        const anchor = anchors.get(node.sessionIndex);
        let fx = (anchor.x - node.x) * 0.018;
        let fy = (anchor.y - node.y) * 0.018;
        for (const other of nodes) {
          if (other === node) continue;
          let dx = other.x - node.x;
          let dy = other.y - node.y;
          if (dx === 0 && dy === 0) {
            dx = 0.01;
            dy = 0.01;
          }
          const dist = Math.hypot(dx, dy) || 0.01;
          const minDist = node.r + other.r + (other.kind === 'star' ? 15 : 7);
          if (dist < minDist) {
            const push = (minDist - dist) * 0.26;
            fx -= (dx / dist) * push;
            fy -= (dy / dist) * push;
          }
        }
        node.x = clamp(node.x + clamp(fx * alpha, -10, 10), 16, W - 16);
        node.y = clamp(node.y + clamp(fy * alpha, -10, 10), 16, H - 16);
      }
    }
  }

  function buildBGraph(aspect) {
    const W = LAYOUT_W;
    const H = worldHeight(aspect);
    const base = getStarBase(aspect);
    const nodes = base.nodes.map((node) => ({ ...node }));
    const edges = base.edges.map((edge) => ({ ...edge }));
    const sessionNodeByIndex = new Map();
    for (const session of DATA.sessionNodes) {
      const position = initialSessionPosition(session, base.nodes);
      const nodeIndex = nodes.length;
      nodes.push({
        kind: 'session',
        sessionIndex: session.index,
        session,
        label: session.title,
        groupId: session.groupId,
        color: session.color,
        r: sessionRadius(session),
        x: position.x,
        y: position.y,
      });
      sessionNodeByIndex.set(session.index, nodeIndex);
      for (let i = 0; i < session.starIds.length; i += 1) {
        const starId = session.starIds[i];
        if (!nodes[starId]) continue;
        edges.push({
          kind: 'star-session',
          source: starId,
          target: nodeIndex,
          weight: session.starWeights[i] || 0.4,
          cooccur: 0,
          cross: false,
          layout: false,
        });
      }
    }
    relaxSessionNodes(nodes, DATA.stars.length, W, H);
    return {
      key: 'B:with',
      aspect,
      nodes,
      edges,
      starCount: DATA.stars.length,
      sessionNodeByIndex,
      clusters: [],
    };
  }

  function buildCGraph(aspect) {
    const W = 1440;
    const H = W / Math.max(0.6, Math.min(2.4, aspect));
    const activeGroups = DATA.groups.filter((group) => group.starCount > 0).sort((a, b) => b.starCount - a.starCount);
    const clusters = activeGroups.map((group) => ({
      groupId: group.id,
      label: group.label,
      color: group.color,
      starCount: group.starCount,
      radius: 46 + 29 * Math.sqrt(group.starCount),
      x: W / 2,
      y: H / 2,
    }));
    const count = clusters.length;
    const ringRadius = Math.min(W, H) * 0.30;
    clusters.forEach((cluster, index) => {
      const angle = -Math.PI / 2 + index * (Math.PI * 2 / Math.max(1, count));
      cluster.x = W / 2 + Math.cos(angle) * ringRadius;
      cluster.y = H / 2 + Math.sin(angle) * ringRadius;
    });
    for (let iter = 0; iter < 520; iter += 1) {
      const alpha = 1 - iter / 520;
      const forces = clusters.map(() => ({ x: 0, y: 0 }));
      for (let i = 0; i < count; i += 1) {
        for (let j = i + 1; j < count; j += 1) {
          let dx = clusters[j].x - clusters[i].x;
          let dy = clusters[j].y - clusters[i].y;
          if (dx === 0 && dy === 0) {
            dx = 0.01;
            dy = 0.01;
          }
          const dist = Math.hypot(dx, dy) || 0.01;
          const desired = clusters[i].radius + clusters[j].radius + 46;
          if (dist < desired) {
            const push = (desired - dist) * 0.11 * alpha;
            const ux = dx / dist;
            const uy = dy / dist;
            forces[i].x -= ux * push;
            forces[i].y -= uy * push;
            forces[j].x += ux * push;
            forces[j].y += uy * push;
          }
        }
      }
      for (let i = 0; i < count; i += 1) {
        const cluster = clusters[i];
        forces[i].x += (W / 2 - cluster.x) * 0.002 * alpha;
        forces[i].y += (H / 2 - cluster.y) * 0.002 * alpha;
        cluster.x = clamp(cluster.x + clamp(forces[i].x, -14, 14), cluster.radius + 40, W - cluster.radius - 40);
        cluster.y = clamp(cluster.y + clamp(forces[i].y, -14, 14), cluster.radius + 40, H - cluster.radius - 40);
      }
    }
    const membersByGroup = new Map();
    for (const group of activeGroups) membersByGroup.set(group.id, []);
    for (const star of DATA.stars) membersByGroup.get(star.groupId)?.push(star);
    const clusterByGroup = new Map(clusters.map((cluster) => [cluster.groupId, cluster]));
    const nodes = DATA.stars.map((star) => {
      const cluster = clusterByGroup.get(star.groupId) || clusters[0];
      const members = membersByGroup.get(star.groupId) || [star];
      const localIndex = members.findIndex((item) => item.id === star.id);
      const angle = localIndex * 2.399963229728653 + hash01(star.label, 'c') * Math.PI * 2;
      const spread = Math.max(28, cluster.radius * 0.82);
      const radius = Math.sqrt((localIndex + 0.5) / Math.max(1, members.length)) * spread;
      return {
        kind: 'star',
        starId: star.id,
        label: star.label,
        groupId: star.groupId,
        color: star.color,
        r: starRadius(star),
        x: cluster.x + Math.cos(angle) * radius,
        y: cluster.y + Math.sin(angle) * radius,
      };
    });
    const edges = DATA.edges.map((edge) => {
      const sourceGroup = DATA.stars[edge.source].groupId;
      const targetGroup = DATA.stars[edge.target].groupId;
      const cross = sourceGroup !== targetGroup;
      return {
        kind: 'star-star',
        source: edge.source,
        target: edge.target,
        weight: edge.weight,
        cooccur: edge.cooccur,
        cross,
        layout: !cross,
      };
    });
    const groupCenters = new Map(clusters.map((cluster) => [cluster.groupId, { x: cluster.x, y: cluster.y }]));
    runForceLayout(nodes, edges, W, H, {
      iterations: 600,
      repulsion: 15500,
      collisionPad: 38,
      edgeStrength: 0.0052,
      edgeLength: 122,
      gravity: 0.0002,
      centerX: W / 2,
      centerY: H / 2,
      groupCenters,
      groupGravity: 0.0068,
      crossEdgeStrength: 0,
      stepLimit: 11,
    });
    const displayClusters = clusters.map((cluster) => {
      const members = nodes.filter((node) => node.groupId === cluster.groupId);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const node of members) {
        minX = Math.min(minX, node.x);
        minY = Math.min(minY, node.y);
        maxX = Math.max(maxX, node.x);
        maxY = Math.max(maxY, node.y);
      }
      return {
        groupId: cluster.groupId,
        label: cluster.label,
        color: cluster.color,
        starCount: cluster.starCount,
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        radius: Math.max(48, Math.max(maxX - minX, maxY - minY) / 2 + 26),
        labelY: minY - 18,
      };
    });
    return {
      key: 'C',
      aspect,
      nodes,
      edges,
      starCount: DATA.stars.length,
      clusters: displayClusters,
    };
  }

  // ---------------------------------------------------------------------------
  // Canvas
  // ---------------------------------------------------------------------------

  const canvas = $('#graphCanvas');
  const ctx = canvas.getContext('2d');
  const stageEl = $('#stage');
  const tooltipEl = $('#tooltip');
  const view = { width: 0, height: 0, dpr: 1 };
  const camera = { zoom: 1, panX: 0, panY: 0 };
  let graph = null;
  const graphCache = new Map();
  const canvasThemes = {
    dark: {
      label: '#eef4ff',
      labelStroke: 'rgba(5, 8, 22, 0.86)',
      edgeLabelBg: 'rgba(8, 13, 30, 0.9)',
      edgeLabelText: '#e6eeff',
      edgeLabelBorder: 'rgba(150, 176, 230, 0.28)',
      clusterBg: 'rgba(7, 12, 27, 0.72)',
      clusterText: '#ecf3ff',
      clusterBorder: 'rgba(150, 176, 230, 0.20)',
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
      clusterBg: 'rgba(255, 255, 255, 0.86)',
      clusterText: '#1b2742',
      clusterBorder: 'rgba(72, 96, 150, 0.18)',
      nodeStroke: 'rgba(20, 32, 60, 0.14)',
      selectedRing: 'rgba(25, 48, 96, 0.9)',
      dust: [79, 102, 150],
      nebulaBoost: 0.78,
    },
  };

  const DUST = (() => {
    const random = seededRandom(9163);
    return Array.from({ length: 170 }, () => ({
      x: random(),
      y: random(),
      r: 0.45 + random() * 1.3,
      a: 0.035 + random() * 0.12,
      phase: random() * Math.PI * 2,
      speed: 0.35 + random() * 0.85,
      tint: random(),
    }));
  })();

  function worldHeightForGraph(aspect) {
    return worldHeight(aspect);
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
    for (const node of targetGraph.nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x);
      maxY = Math.max(maxY, node.y);
    }
    if (!Number.isFinite(minX)) return;
    const padX = Math.max(64, view.width * 0.08);
    const padY = Math.max(68, view.height * 0.105);
    const width = Math.max(28, maxX - minX);
    const height = Math.max(28, maxY - minY);
    const scale = Math.max(0.16, Math.min((view.width - padX * 2) / width, (view.height - padY * 2) / height));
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
    const key = state.mode === 'B' ? `B:${state.showSessions ? 'with' : 'without'}` : state.mode;
    if (!force && graph && graph.key === key && Math.abs(graph.aspect - aspect) <= 0.22) return;
    const cached = graphCache.get(key);
    if (!force && cached && Math.abs(cached.aspect - aspect) <= 0.22) {
      graph = cached;
    } else if (key === 'A' || key === 'B:without') {
      const base = getStarBase(aspect);
      graph = { key, aspect, nodes: base.nodes, edges: base.edges, starCount: DATA.stars.length, clusters: [] };
      graphCache.set(key, graph);
    } else if (key === 'B:with') {
      graph = buildBGraph(aspect);
      graphCache.set(key, graph);
    } else {
      graph = buildCGraph(aspect);
      graphCache.set(key, graph);
    }
    state.hoverNode = null;
    state.hoverEdge = null;
    hideTooltip();
    canvas.classList.remove('is-hovering');
    fitGraph(graph);
    resetCamera();
    refreshGraphState();
    draw(performance.now());
  }

  function refreshGraphState() {
    if (!graph) return;
    const activeNodes = new Set();
    const activeEdges = new Set();
    if (state.selectedStar != null) {
      const selected = state.selectedStar;
      activeNodes.add(selected);
      graph.edges.forEach((edge, edgeIndex) => {
        if (edge.source === selected || edge.target === selected) {
          activeEdges.add(edgeIndex);
          activeNodes.add(edge.source);
          activeNodes.add(edge.target);
        }
      });
    } else if (state.selectedSession != null && graph.sessionNodeByIndex) {
      const selected = graph.sessionNodeByIndex.get(state.selectedSession);
      if (selected != null) {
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
    graph.selectedStar = state.selectedStar;
    graph.selectedSession = state.selectedSession;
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

  function worldToScreen(targetGraph, x, y) {
    const fit = targetGraph.fit || { scale: 1, cx: 0, cy: 0 };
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

  function nodeScreen(node) {
    return worldToScreen(graph, node.x, node.y);
  }

  function getNodeAlpha(node, nodeIndex, context) {
    let alpha = 1;
    if (context.hasActive && !context.activeNodes.has(nodeIndex)) alpha *= 0.5;
    if (context.focusGroup && node.groupId !== context.focusGroup) alpha *= 0.16;
    if (node.kind === 'star' && context.searchStars.has(node.starId)) alpha = Math.max(alpha, 0.9);
    if (state.hoverNode === nodeIndex) alpha = 1;
    if (context.selectedNode === nodeIndex) alpha = 1;
    return alpha;
  }

  function draw(now) {
    if (!graph || !graph.fit || !view.width || !view.height) return;
    const theme = canvasThemes[state.theme] || canvasThemes.dark;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);
    drawDust(now, theme);
    if (state.mode === 'C') drawClusterNebulae(theme);

    const searchStars = new Set((state.search && state.search.starHits ? state.search.starHits : []).map((hit) => hit.star.id));
    const selectedNode = state.selectedStar != null
      ? state.selectedStar
      : (state.selectedSession != null && graph.sessionNodeByIndex ? graph.sessionNodeByIndex.get(state.selectedSession) : null);
    const activeNodes = graph.activeNodes || new Set();
    const activeEdges = graph.activeEdges || new Set();
    const focusGroup = state.mode === 'C' && state.focusGroup !== 'all' ? state.focusGroup : null;
    const context = {
      activeNodes,
      activeEdges,
      hasActive: activeNodes.size > 0,
      selectedNode,
      searchStars,
      focusGroup,
    };
    const nodeScreens = graph.nodes.map((node) => worldToScreen(graph, node.x, node.y));
    const nodeAlphas = graph.nodes.map((node, index) => getNodeAlpha(node, index, context));
    const zoom = camera.zoom;
    const selectedStar = state.selectedStar;
    const hoverEdge = state.hoverEdge;

    // Edges -----------------------------------------------------------------
    ctx.lineCap = 'round';
    for (let index = 0; index < graph.edges.length; index += 1) {
      const edge = graph.edges[index];
      if (state.mode === 'C' && edge.cross && !state.showCross) continue;
      if (edge.kind === 'star-session' && !(context.hasActive && activeEdges.has(index))) continue;
      if (edge.kind === 'star-star' && state.mode === 'C' && focusGroup) {
        const aGroup = graph.nodes[edge.source].groupId;
        const bGroup = graph.nodes[edge.target].groupId;
        if (aGroup !== focusGroup && bGroup !== focusGroup) {
          // still visible very faintly so the other constellations keep context
        }
      }
      const source = nodeScreens[edge.source];
      const target = nodeScreens[edge.target];
      if (!source || !target) continue;
      let alpha;
      if (edge.kind === 'star-session') {
        alpha = 0.055 + edge.weight * 0.1;
      } else {
        alpha = 0.1 + edge.weight * 0.34;
        if (edge.cross) alpha *= 0.3;
      }
      if (context.hasActive) {
        if (activeEdges.has(index)) alpha = Math.min(0.94, 0.34 + edge.weight * 0.62);
        else alpha *= 0.35;
      }
      if (focusGroup) {
        const sourceGroup = graph.nodes[edge.source].groupId;
        const targetGroup = graph.nodes[edge.target].groupId;
        const inside = sourceGroup === focusGroup && targetGroup === focusGroup;
        if (!inside) alpha *= edge.kind === 'star-session' ? 0.2 : (edge.cross ? 0.2 : 0.28);
      }
      if (hoverEdge === index) alpha = Math.max(alpha, 0.9);
      if (alpha < 0.012) continue;

      let width = edge.kind === 'star-session' ? 0.55 + edge.weight * 0.55 : 0.55 + edge.weight * 2.55;
      width *= Math.max(0.7, Math.min(1.8, zoom));
      if (edge.cross) width *= 0.82;
      if (context.hasActive && activeEdges.has(index)) width *= 1.25;
      const color = edge.kind === 'star-session'
        ? graph.nodes[edge.source].color
        : mixColors(graph.nodes[edge.source].color, graph.nodes[edge.target].color);
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = width;
      ctx.setLineDash(edge.cross ? [4, 5] : []);
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      if (edge.cross) {
        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const length = Math.hypot(dx, dy) || 1;
        const bend = Math.min(36, length * 0.08) * (edge.source % 2 === 0 ? 1 : -1);
        const mx = (source.x + target.x) / 2;
        const my = (source.y + target.y) / 2;
        ctx.quadraticCurveTo(mx - (dy / length) * bend, my + (dx / length) * bend, target.x, target.y);
      } else {
        ctx.lineTo(target.x, target.y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Sessions first (B) -----------------------------------------------------
    const labelInfos = [];
    const sessionIndexes = [];
    const starIndexes = [];
    for (let index = 0; index < graph.nodes.length; index += 1) {
      if (graph.nodes[index].kind === 'session') sessionIndexes.push(index);
      else starIndexes.push(index);
    }
    starIndexes.sort((a, b) => {
      if (a === selectedNode) return 1;
      if (b === selectedNode) return -1;
      return DATA.stars[a].sizeScore - DATA.stars[b].sizeScore;
    });
    for (const index of sessionIndexes) {
      const node = graph.nodes[index];
      const point = nodeScreens[index];
      const alpha = nodeAlphas[index];
      const radius = node.r * zoom;
      if (alpha < 0.06) continue;
      const color = node.color;
      const selected = index === selectedNode;
      const hovered = index === state.hoverNode;
      if (selected || hovered) {
        const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius * 5.5);
        glow.addColorStop(0, rgba(color, 0.34 * alpha));
        glow.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius * 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba('#ffffff', 0.55);
      ctx.beginPath();
      ctx.arc(point.x - radius * 0.28, point.y - radius * 0.3, Math.max(0.6, radius * 0.32), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (selected || hovered) {
        ctx.strokeStyle = rgba(theme.selectedRing, 0.9);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius + 4, 0, Math.PI * 2);
        ctx.stroke();
        labelInfos.push({ kind: 'session', index, point, radius, alpha, selected, hovered });
      }
    }

    // Stars ------------------------------------------------------------------
    for (const index of starIndexes) {
      const node = graph.nodes[index];
      const point = nodeScreens[index];
      const alpha = nodeAlphas[index];
      const radius = node.r * zoom;
      if (alpha < 0.05) continue;
      const color = node.color;
      const selected = index === selectedNode;
      const hovered = index === state.hoverNode;
      const searchHit = searchStars.has(node.starId);
      const pulse = 0.5 + 0.5 * Math.sin(now / 420);

      ctx.save();
      ctx.globalAlpha = alpha;
      const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius * 3.2);
      glow.addColorStop(0, rgba(color, 0.48));
      glow.addColorStop(0.32, rgba(color, 0.16));
      glow.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius * 3.2, 0, Math.PI * 2);
      ctx.fill();

      if (selected || searchHit || hovered) {
        ctx.lineWidth = selected ? 1.6 : 1.1;
        ctx.strokeStyle = selected ? rgba(theme.selectedRing, 0.9) : rgba(color, 0.88);
        if (searchHit && !selected) ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius + (selected ? 5.5 + pulse * 1.5 : 4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const core = ctx.createRadialGradient(point.x - radius * 0.32, point.y - radius * 0.36, radius * 0.08, point.x, point.y, radius);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.26, '#f8fbff');
      core.addColorStop(0.56, rgba(color, 0.95));
      core.addColorStop(1, rgba(color, 0.95));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(0.7, 0.9 / Math.max(0.7, zoom));
      ctx.strokeStyle = rgba(theme.nodeStroke, 0.75);
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      labelInfos.push({
        kind: 'star',
        index,
        point,
        radius,
        alpha,
        selected,
        hovered,
        searchHit,
        node,
      });
    }

    // Edge weight labels: the selected star's strongest links, or the six
    // strongest links in the whole graph when nothing is selected.
    {
      const labelEdges = [];
      for (const edge of graph.edges) {
        if (edge.kind !== 'star-star') continue;
        if (state.mode === 'C' && edge.cross && !state.showCross) continue;
        if (selectedStar != null && edge.source !== selectedStar && edge.target !== selectedStar) continue;
        if (focusGroup && state.mode === 'C') {
          const sourceGroup = graph.nodes[edge.source].groupId;
          const targetGroup = graph.nodes[edge.target].groupId;
          if (sourceGroup !== focusGroup && targetGroup !== focusGroup) continue;
        }
        labelEdges.push(edge);
      }
      labelEdges.sort((a, b) => b.weight - a.weight);
      for (const edge of labelEdges.slice(0, selectedStar != null ? 4 : 6)) {
        const source = nodeScreens[edge.source];
        const target = nodeScreens[edge.target];
        if (!source || !target) continue;
        const length = Math.hypot(target.x - source.x, target.y - source.y);
        if (length < 58) continue;
        let x = (source.x + target.x) / 2;
        let y = (source.y + target.y) / 2;
        if (edge.cross && state.mode === 'C') {
          const dx = target.x - source.x;
          const dy = target.y - source.y;
          const bend = Math.min(36, length * 0.08) * (edge.source % 2 === 0 ? 1 : -1);
          const controlX = x - (dy / length) * bend;
          const controlY = y + (dx / length) * bend;
          x = 0.25 * source.x + 0.5 * controlX + 0.25 * target.x;
          y = 0.25 * source.y + 0.5 * controlY + 0.25 * target.y;
        }
        const text = edge.weight.toFixed(2);
        ctx.font = `600 9.5px ${MONO}`;
        const textWidth = ctx.measureText(text).width;
        const boxWidth = textWidth + 10;
        const boxHeight = 17;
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
      }
    }

    const drawnLabelBoxes = [];

    // Labels -----------------------------------------------------------------
    const starLabelItems = labelInfos.filter((item) => item.kind === 'star' && (item.alpha > 0.28 || item.selected || item.hovered || item.searchHit));
    starLabelItems.sort((a, b) => {
      const rankA = a.selected ? 4 : a.hovered ? 3.5 : a.searchHit ? 2.5 : DATA.stars[a.node.starId].sizeScore;
      const rankB = b.selected ? 4 : b.hovered ? 3.5 : b.searchHit ? 2.5 : DATA.stars[b.node.starId].sizeScore;
      return rankB - rankA;
    });
    for (const item of starLabelItems) {
      const node = item.node;
      const text = node.label;
      const fontSize = item.selected ? 13 : 12;
      ctx.font = `${item.selected ? '750' : '600'} ${fontSize}px ${FONT}`;
      const metrics = ctx.measureText(text);
      const labelWidth = metrics.width;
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
        const collidesLabel = drawnLabelBoxes.some((other) => !(box.x + box.width < other.x || other.x + other.width < box.x || box.y + box.height < other.y || other.y + other.height < box.y));
        if (collidesLabel) continue;
        const collidesNode = graph.nodes.some((otherNode, otherIndex) => {
          if (otherIndex === item.index || nodeAlphas[otherIndex] < 0.25) return false;
          const otherPoint = nodeScreens[otherIndex];
          if (!otherPoint) return false;
          const otherRadius = otherNode.r * zoom + 3;
          const cx = clamp(otherPoint.x, box.x, box.x + box.width);
          const cy = clamp(otherPoint.y, box.y, box.y + box.height);
          return (otherPoint.x - cx) ** 2 + (otherPoint.y - cy) ** 2 < otherRadius ** 2;
        });
        if (collidesNode) continue;
        placed = box;
        break;
      }
      if (!placed) {
        // Dense star clusters may not have a candidate that clears every
        // neighbour circle. Keep the label readable and avoid other labels,
        // accepting a partial overlap with a neighbour's glow instead.
        for (const candidate of candidates) {
          const box = { x: candidate.x, y: candidate.y, width: labelWidth, height: labelHeight };
          if (box.x < 5 || box.y < 5 || box.x + box.width > view.width - 5 || box.y + box.height > view.height - 5) continue;
          const collidesLabel = drawnLabelBoxes.some((other) => !(box.x + box.width < other.x || other.x + other.width < box.x || box.y + box.height < other.y || other.y + other.height < box.y));
          if (collidesLabel) continue;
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
          forced: true,
        };
      }
      if (!placed) continue;
      drawnLabelBoxes.push(placed);
      ctx.save();
      ctx.globalAlpha = item.alpha;
      ctx.font = `${item.selected ? '750' : '600'} ${fontSize}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = item.selected ? 3.4 : 2.8;
      ctx.strokeStyle = theme.labelStroke;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, placed.x, placed.y + placed.height / 2);
      ctx.fillStyle = theme.label;
      ctx.fillText(text, placed.x, placed.y + placed.height / 2);
      ctx.restore();
    }

    // Session label pill for selected / hovered session ----------------------
    for (const item of labelInfos.filter((label) => label.kind === 'session')) {
      const session = graph.nodes[item.index].session;
      const text = session ? session.title : '';
      ctx.font = `600 11px ${FONT}`;
      const width = Math.min(280, ctx.measureText(text).width + 16);
      const height = 22;
      const x = clamp(item.point.x + item.radius + 8, 8, view.width - width - 8);
      const y = clamp(item.point.y - height / 2, 8, view.height - height - 8);
      ctx.save();
      ctx.globalAlpha = item.alpha;
      ctx.fillStyle = theme.edgeLabelBg;
      ctx.strokeStyle = theme.edgeLabelBorder;
      ctx.lineWidth = 1;
      roundRectPath(ctx, x, y, width, height, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.edgeLabelText;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text.length > 30 ? text.slice(0, 29) + '…' : text, x + 8, y + height / 2 + 0.5);
      ctx.restore();
    }

    if (state.mode === 'C' && graph.clusters && graph.clusters.length) {
      drawClusterLabels(theme, nodeScreens, zoom, focusGroup);
    }
  }

  function drawClusterLabels(theme, nodeScreens, zoom, focusGroup) {
    for (const cluster of graph.clusters) {
      const members = graph.nodes.filter((node) => node.groupId === cluster.groupId);
      if (!members.length) continue;
      let minY = Infinity;
      let minX = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const node of members) {
        const point = nodeScreens[node.starId];
        if (!point) continue;
        minX = Math.min(minX, point.x - node.r * zoom);
        maxX = Math.max(maxX, point.x + node.r * zoom);
        minY = Math.min(minY, point.y - node.r * zoom);
        maxY = Math.max(maxY, point.y + node.r * zoom);
      }
      const text = `${cluster.label} · ${cluster.starCount} 星体`;
      ctx.font = `650 11px ${FONT}`;
      const textWidth = ctx.measureText(text).width;
      const boxWidth = textWidth + 22;
      const boxHeight = 22;
      const labelX = clamp((minX + maxX) / 2, boxWidth / 2 + 8, view.width - boxWidth / 2 - 8);
      const labelY = clamp(minY - 27, 58, view.height - boxHeight);
      const focusDim = focusGroup && focusGroup !== cluster.groupId;
      ctx.save();
      ctx.globalAlpha = focusDim ? 0.34 : 0.95;
      ctx.fillStyle = theme.clusterBg;
      ctx.strokeStyle = theme.clusterBorder;
      ctx.lineWidth = 1;
      roundRectPath(ctx, labelX - boxWidth / 2, labelY, boxWidth, boxHeight, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = cluster.color;
      ctx.beginPath();
      ctx.arc(labelX - boxWidth / 2 + 10, labelY + boxHeight / 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.clusterText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, labelX + 3, labelY + boxHeight / 2 + 0.5);
      ctx.restore();
    }
  }

  function drawDust(now, theme) {
    for (const mote of DUST) {
      const x = mote.x * view.width;
      const y = mote.y * view.height;
      const alpha = mote.a * (0.62 + 0.38 * Math.sin(now / 1500 * mote.speed + mote.phase));
      const tint = theme.dust;
      ctx.fillStyle = `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawClusterNebulae(theme) {
    if (!graph || !graph.clusters) return;
    const focus = state.focusGroup !== 'all' ? state.focusGroup : null;
    for (const cluster of graph.clusters) {
      const center = worldToScreen(graph, cluster.x, cluster.y);
      const radius = Math.max(50, cluster.radius * (graph.fit.scale * camera.zoom) * (0.9 + 0.1 * theme.nebulaBoost));
      const dim = focus && focus !== cluster.groupId ? 0.34 : 1;
      const gradient = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
      gradient.addColorStop(0, rgba(cluster.color, (state.theme === 'dark' ? 0.105 : 0.075) * dim));
      gradient.addColorStop(0.5, rgba(cluster.color, (state.theme === 'dark' ? 0.035 : 0.025) * dim));
      gradient.addColorStop(1, rgba(cluster.color, 0));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------------------
  // Pointer interaction
  // ---------------------------------------------------------------------------

  function hitTestNode(px, py) {
    if (!graph) return null;
    let bestStar = null;
    let bestSession = null;
    for (let index = 0; index < graph.nodes.length; index += 1) {
      const node = graph.nodes[index];
      const point = worldToScreen(graph, node.x, node.y);
      const radius = node.r * camera.zoom + 6;
      const distance = Math.hypot(px - point.x, py - point.y);
      if (distance > radius) continue;
      const score = distance / radius;
      if (node.kind === 'star') {
        if (!bestStar || score < bestStar.score) bestStar = { index, score };
      } else if (!bestSession || score < bestSession.score) {
        bestSession = { index, score };
      }
    }
    return bestStar || bestSession;
  }

  function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length2 = dx * dx + dy * dy;
    if (!length2) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / length2, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitTestEdge(px, py) {
    if (!graph) return null;
    let best = null;
    for (let index = 0; index < graph.edges.length; index += 1) {
      const edge = graph.edges[index];
      if (edge.kind !== 'star-star') continue;
      if (state.mode === 'C' && edge.cross && !state.showCross) continue;
      const source = worldToScreen(graph, graph.nodes[edge.source].x, graph.nodes[edge.source].y);
      const target = worldToScreen(graph, graph.nodes[edge.target].x, graph.nodes[edge.target].y);
      const distance = pointToSegmentDistance(px, py, source.x, source.y, target.x, target.y);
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

  function nodeTooltip(node) {
    if (node.kind === 'session') {
      const session = node.session;
      return `<b>${escapeHtml(session.title)}</b><span>${escapeHtml(session.groupLabel)} · ${fmtNum(session.messageCount)} 条消息 · ${fmtDateShort(session.updatedMs)}</span><span>点击查看会话片段</span>`;
    }
    const star = DATA.stars[node.starId];
    return `<b>${escapeHtml(star.label)}</b><span>${escapeHtml(star.groupLabel)} · ${fmtNum(star.sessionCount)} 会话 · ${fmtNum(star.messageCount)} 消息</span><span>权重 ${star.weight.toFixed(2)} · 关联 ${star.related.length} 颗星体</span>`;
  }

  function edgeTooltip(edge) {
    const source = graph.nodes[edge.source];
    const target = graph.nodes[edge.target];
    return `<b>${escapeHtml(source.label)} ↔ ${escapeHtml(target.label)}</b><span>关联度 ${edge.weight.toFixed(2)} · 共现 ${fmtNum(edge.cooccur)} 条消息</span>`;
  }

  function zoomBy(factor, centerX = view.width / 2, centerY = view.height / 2) {
    if (!graph || !graph.fit) return;
    const nextZoom = clamp(camera.zoom * factor, 0.55, 3.4);
    if (nextZoom === camera.zoom) return;
    const fitScale = graph.fit.scale;
    const relativeX = (centerX - view.width / 2 - camera.panX) / (fitScale * camera.zoom);
    const relativeY = (centerY - view.height / 2 - camera.panY) / (fitScale * camera.zoom);
    camera.zoom = nextZoom;
    camera.panX = centerX - view.width / 2 - relativeX * fitScale * nextZoom;
    camera.panY = centerY - view.height / 2 - relativeY * fitScale * nextZoom;
    draw(performance.now());
  }

  function clearHover() {
    state.hoverNode = null;
    state.hoverEdge = null;
    canvas.classList.remove('is-hovering');
  }

  // ---------------------------------------------------------------------------
  // Interaction
  // ---------------------------------------------------------------------------

  function selectStar(starId) {
    const id = Number(starId);
    if (!Number.isFinite(id) || !DATA.stars[id]) return;
    state.selectedStar = id;
    state.selectedSession = null;
    if (state.mode === 'C' && state.focusGroup !== 'all' && DATA.stars[id].groupId !== state.focusGroup) {
      state.focusGroup = 'all';
    }
    recomputeSearch();
    refreshGraphState();
    renderSubbar();
    renderLeftRail();
    renderRightRail();
    renderStageChrome();
    draw(performance.now());
  }

  function clearSelection() {
    if (state.selectedStar == null && state.selectedSession == null) return;
    state.selectedStar = null;
    state.selectedSession = null;
    if (state.scope === 'star') state.scope = 'all';
    recomputeSearch();
    refreshGraphState();
    renderSubbar();
    renderLeftRail();
    renderRightRail();
    renderStageChrome();
    draw(performance.now());
  }

  function selectSession(sessionIndex) {
    if (state.mode !== 'B') return;
    const index = Number(sessionIndex);
    if (!sessionByIndex.has(index) || !graph || !graph.sessionNodeByIndex || !graph.sessionNodeByIndex.has(index)) return;
    state.selectedSession = index;
    state.selectedStar = null;
    if (state.scope === 'star') state.scope = 'all';
    recomputeSearch();
    refreshGraphState();
    renderSubbar();
    renderLeftRail();
    renderRightRail();
    renderStageChrome();
    draw(performance.now());
  }

  function setMode(mode) {
    if (!MODES[mode] || mode === state.mode) return;
    state.mode = mode;
    state.selectedSession = null;
    state.chosen = null;
    state.focusGroup = 'all';
    if (mode === 'B') state.showSessions = true;
    if (mode === 'C') state.showCross = true;
    ensureGraph(true);
    recomputeSearch();
    renderAll();
    draw(performance.now());
  }

  function setScope(scope) {
    if (scope === 'star' && state.selectedStar == null) return;
    if (scope !== 'all' && scope !== 'star') return;
    state.scope = scope;
    recomputeSearch();
    renderSubbar();
    renderLeftRail();
    draw(performance.now());
    if (scope === 'star') {
      const input = $('#searchInput');
      input.focus();
      input.select();
    }
  }

  function focusGroup(groupId) {
    if (state.mode !== 'C') return;
    if (!groupId || groupId === 'all') {
      state.focusGroup = 'all';
    } else if (state.focusGroup === groupId) {
      state.focusGroup = 'all';
    } else {
      state.focusGroup = groupId;
      const candidate = DATA.stars.filter((star) => star.groupId === groupId).sort((a, b) => b.weight - a.weight)[0];
      if (candidate && (state.selectedStar == null || DATA.stars[state.selectedStar].groupId !== groupId)) {
        state.selectedStar = candidate.id;
        state.selectedSession = null;
      }
    }
    recomputeSearch();
    refreshGraphState();
    renderSubbar();
    renderLeftRail();
    renderRightRail();
    renderStageChrome();
    draw(performance.now());
  }

  function toggleSessions() {
    state.showSessions = !state.showSessions;
    if (!state.showSessions && state.selectedSession != null) {
      state.selectedSession = null;
      if (state.selectedStar == null) state.selectedStar = 0;
      state.scope = 'all';
    }
    ensureGraph(true);
    recomputeSearch();
    renderAll();
    draw(performance.now());
  }

  function toggleCross() {
    state.showCross = !state.showCross;
    renderStageChrome();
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
      showToast('原型数据已是最新；正式版会自动增量同步工作区。');
    }, 850);
  }

  function recordChoice() {
    state.chosen = state.mode;
    try {
      if (window.brainstorm && typeof window.brainstorm.choice === 'function') {
        window.brainstorm.choice(state.mode, { mode: state.mode });
      }
    } catch (error) {
      // The prototype also works as a standalone HTML file without the companion.
    }
    renderTopActions();
    showToast(`已记录：方案 ${state.mode}。请在对话里确认或继续比较。`);
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove('is-visible'), 2600);
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;
    renderTopActions();
    draw(performance.now());
  }

  function toggleSort() {
    state.sort = state.sort === 'relevance' ? 'date' : 'relevance';
    recomputeSearch();
    renderSubbar();
    renderLeftRail();
  }

  function bindEvents() {
    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      switch (action) {
        case 'set-mode':
          setMode(target.dataset.mode);
          break;
        case 'select-star':
          selectStar(target.dataset.star);
          break;
        case 'select-session':
          selectSession(target.dataset.session);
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
        case 'focus-group':
          focusGroup(target.dataset.group);
          break;
        case 'toggle-sessions':
          toggleSessions();
          break;
        case 'toggle-cross':
          toggleCross();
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
        case 'refresh':
          refreshMock();
          break;
        case 'choose-mode':
          recordChoice();
          break;
        case 'theme-toggle':
          toggleTheme();
          break;
        case 'toggle-sort':
          toggleSort();
          break;
        case 'clear-search':
          state.query = '';
          $('#searchInput').value = '';
          recomputeSearch();
          renderSubbar();
          renderLeftRail();
          draw(performance.now());
          break;
        default:
          break;
      }
    });

    const searchInput = $('#searchInput');
    searchInput.addEventListener('input', (event) => {
      state.query = event.target.value;
      $('#searchClear').hidden = !state.query;
      recomputeSearch();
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
          selectStar(search.starHits[0].star.id);
        } else if (search && search.docs.length) {
          event.preventDefault();
          openReader(search.docs[0].doc.id);
        }
      }
      if (event.key === 'Escape' && state.query) {
        event.preventDefault();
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
      searchInput.focus();
      draw(performance.now());
    });
    $('#themeToggle').addEventListener('click', toggleTheme);
    $('#chooseModeBtn').addEventListener('click', recordChoice);
    $('#refreshBtn').addEventListener('click', refreshMock);

    const overlay = $('#readerOverlay');
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) closeReader();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.readerDoc != null) closeReader();
    });

    let drag = null;
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hitNode = hitTestNode(x, y);
      drag = {
        startX: x,
        startY: y,
        panX: camera.panX,
        panY: camera.panY,
        moved: false,
        node: hitNode ? hitNode.index : null,
      };
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        // Some embedded browsers do not support pointer capture; dragging still degrades gracefully.
      }
      if (!hitNode) canvas.classList.add('is-panning');
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!graph) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (drag) {
        const dx = x - drag.startX;
        const dy = y - drag.startY;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (!drag.node && drag.moved) {
          camera.panX = drag.panX + dx;
          camera.panY = drag.panY + dy;
          hideTooltip();
          draw(performance.now());
        }
        return;
      }
      const hitNode = hitTestNode(x, y);
      if (hitNode) {
        state.hoverNode = hitNode.index;
        state.hoverEdge = null;
        canvas.classList.add('is-hovering');
        showTooltip(nodeTooltip(graph.nodes[hitNode.index]), event.clientX, event.clientY);
        draw(performance.now());
        return;
      }
      const hitEdge = hitTestEdge(x, y);
      if (hitEdge) {
        state.hoverNode = null;
        state.hoverEdge = hitEdge.index;
        canvas.classList.add('is-hovering');
        showTooltip(edgeTooltip(graph.edges[hitEdge.index]), event.clientX, event.clientY);
        draw(performance.now());
        return;
      }
      if (state.hoverNode != null || state.hoverEdge != null) {
        clearHover();
        hideTooltip();
        draw(performance.now());
      } else {
        canvas.classList.remove('is-hovering');
      }
    });

    canvas.addEventListener('pointerup', (event) => {
      canvas.classList.remove('is-panning');
      if (!drag) return;
      const current = drag;
      drag = null;
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch (error) {
        // ignore
      }
      if (current.moved) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hitNode = hitTestNode(x, y);
      if (hitNode) {
        const node = graph.nodes[hitNode.index];
        if (node.kind === 'star') selectStar(node.starId);
        else if (node.kind === 'session') selectSession(node.sessionIndex);
      } else if (!hitTestEdge(x, y)) {
        clearSelection();
      }
    });

    canvas.addEventListener('pointercancel', () => {
      drag = null;
      canvas.classList.remove('is-panning');
    });

    canvas.addEventListener('pointerleave', () => {
      if (drag) return;
      if (state.hoverNode != null || state.hoverEdge != null) {
        clearHover();
        hideTooltip();
        draw(performance.now());
      }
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

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------

  function boot() {
    const params = new URLSearchParams(window.location.search);
    const requestedTheme = params.get('theme');
    const requestedMode = (params.get('mode') || window.location.hash.replace(/^#/, '')).toUpperCase();
    try {
      const savedTheme = window.localStorage.getItem('mg-proto-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') state.theme = savedTheme;
    } catch (error) {
      // file:// and private contexts can reject localStorage; the default theme is still valid.
    }
    if (requestedTheme === 'light' || requestedTheme === 'dark') state.theme = requestedTheme;
    if (MODES[requestedMode]) state.mode = requestedMode;
    const requestedStar = params.get('star');
    if (requestedStar === 'none') {
      state.selectedStar = null;
    } else if (requestedStar != null) {
      const numericStar = Number(requestedStar);
      if (Number.isFinite(numericStar) && DATA.stars[numericStar]) state.selectedStar = numericStar;
      else {
        const found = DATA.stars.find((star) => star.label.toLowerCase() === requestedStar.toLowerCase());
        if (found) state.selectedStar = found.id;
      }
    }
    document.documentElement.dataset.theme = state.theme;
    $('#brandSub').textContent = `${fmtNum(DATA.meta.sessions)} 个会话 · ${fmtNum(DATA.meta.messages)} 条消息 · A/B/C 方案对比`;
    $('#searchIcon').innerHTML = ICONS.search;
    bindEvents();
    resizeCanvas();
    ensureGraph(true);
    recomputeSearch();
    renderAll();
    draw(performance.now());

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        const before = getAspect();
        const changed = resizeCanvas();
        if (!changed) return;
        const after = getAspect();
        if (graph && Math.abs(before - after) > 0.22) {
          ensureGraph(true);
        } else if (graph) {
          fitGraph(graph);
          resetCamera();
        }
        renderStageChrome();
        draw(performance.now());
      });
      observer.observe(stageEl);
    } else {
      window.addEventListener('resize', () => {
        resizeCanvas();
        if (graph) {
          ensureGraph(true);
        }
        draw(performance.now());
      });
    }

    let lastDraw = 0;
    function tick(now) {
      window.requestAnimationFrame(tick);
      if (now - lastDraw < 32) return;
      lastDraw = now;
      if (!document.hidden) draw(now);
    }
    window.requestAnimationFrame(tick);
  }

  window.__mgProto = {
    get state() { return state; },
    get graph() { return graph; },
    view,
    camera,
    selectStar,
    selectSession,
    clearSelection,
    openReader,
    setMode,
    focusGroup,
    setScope,
    setSort(nextSort) {
      state.sort = nextSort === 'date' ? 'date' : 'relevance';
      recomputeSearch();
      renderSubbar();
      renderLeftRail();
    },
    setTheme(nextTheme) {
      if (nextTheme !== 'light' && nextTheme !== 'dark') return;
      state.theme = nextTheme;
      document.documentElement.dataset.theme = state.theme;
      renderTopActions();
      draw(performance.now());
    },
    get docCount() { return DATA.meta.docs; },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
