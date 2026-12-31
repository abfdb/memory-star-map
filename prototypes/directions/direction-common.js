(function () {
  'use strict';

  const direction = window.__MG_DIRECTION__ || 'observatory';
  const configs = {
    observatory: {
      tag: '方向 A · 概念',
      sub: '天文台仪器 · 3D 星系观测台',
      hint: '拖拽星系 · 3D 旋转 / 点击进入',
      rootLabel: '全部星系',
      title: '记忆星图 · 方向 A 天文台仪器',
      searchPlaceholder: '检索星系、主题或对话…',
    },
    atlas: {
      tag: '方向 B · 概念',
      sub: '星图志 · 纸本会话星图',
      hint: '拖动图版旋转视角 · 点击星体阅读',
      rootLabel: '全部图版',
      title: '记忆星图 · 方向 B 星图志',
      searchPlaceholder: '检索图版、星体或文句…',
    },
    planetarium: {
      tag: '方向 C · 概念',
      sub: '天文馆 · 全屏沉浸星图',
      hint: '拖拽自由旋转 3D · 点击进入',
      rootLabel: '星图',
      title: '记忆星图 · 方向 C 天文馆',
      searchPlaceholder: '搜索星体或对话…',
    },
  };
  const config = configs[direction] || configs.observatory;
  const EMBEDDED = new URLSearchParams(window.location.search).has('embed');
  let crumbSignature = '';
  let lastLayer = null;
  let checking = false;

  function waitForApp() {
    const apply = () => {
      if (!window.__mgProto) {
        setTimeout(apply, 50);
        return;
      }
      start();
    };
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      setTimeout(apply, 0);
    } else {
      document.addEventListener('DOMContentLoaded', () => setTimeout(apply, 0), { once: true });
    }
  }

  function ensureBreadcrumb() {
    if (document.querySelector('.dir-breadcrumb')) return;
    const topbar = document.querySelector('.topbar');
    if (!topbar) return;
    const nav = document.createElement('nav');
    nav.className = 'dir-breadcrumb';
    nav.setAttribute('aria-label', '当前位置');
    const layerNav = topbar.querySelector('.layer-nav');
    if (layerNav) topbar.insertBefore(nav, layerNav);
    else topbar.appendChild(nav);
  }

  function updateBreadcrumb() {
    const proto = window.__mgProto;
    if (!proto || !proto.state) return;
    ensureBreadcrumb();
    const nav = document.querySelector('.dir-breadcrumb');
    if (!nav) return;
    const state = proto.state;
    const signature = `${state.layer}|${state.focusGroup || ''}|${state.selectedStar || ''}`;
    if (signature === crumbSignature) return;
    crumbSignature = signature;
    const data = window.__KG_DATA__;
    const group = data?.groups?.find((item) => item.id === state.focusGroup);
    const selectedStar = state.selectedStar != null ? data?.stars?.[state.selectedStar] : null;
    nav.textContent = '';
    const root = document.createElement('button');
    root.type = 'button';
    root.className = 'dir-crumb dir-crumb-root';
    root.textContent = config.rootLabel;
    root.addEventListener('click', () => {
      window.__mgProto?.backOverview?.();
    });
    nav.appendChild(root);
    if (state.layer === 'detail') {
      const sep = document.createElement('span');
      sep.className = 'dir-crumb-sep';
      sep.textContent = '/';
      nav.appendChild(sep);
      const groupItem = document.createElement('span');
      groupItem.className = 'dir-crumb';
      groupItem.textContent = group?.label || '星系';
      nav.appendChild(groupItem);
      const sep2 = document.createElement('span');
      sep2.className = 'dir-crumb-sep';
      sep2.textContent = '/';
      nav.appendChild(sep2);
      const leaf = document.createElement('span');
      leaf.className = 'dir-crumb is-current';
      leaf.textContent = selectedStar?.label || '关键词星体';
      nav.appendChild(leaf);
    } else {
      root.classList.add('is-current');
    }
  }

  function hidePrototypeNotes() {
    for (const element of document.querySelectorAll('.data-note, .detail-note')) {
      const text = element.textContent || '';
      const hide = text.includes('视觉样张') || text.includes('正式插件') ||
        (EMBEDDED && (text.includes('样张') || text.includes('正式版')));
      if (hide) {
        element.style.display = 'none';
      }
    }
  }

  function applyEmbeddedMode() {
    if (!EMBEDDED) return;
    document.documentElement.classList.add('mg-embedded');
    if (document.getElementById('mg-embedded-style')) return;
    const style = document.createElement('style');
    style.id = 'mg-embedded-style';
    style.textContent = [
      '.mg-embedded .proto-tag',
      '.mg-embedded .data-note',
      '.mg-embedded .reader-kicker',
      '.mg-embedded .reader-note',
      '.mg-embedded .reader-foot > span',
    ].join(', ') + ' { display: none !important; }';
    document.head.appendChild(style);
  }

  function addHint() {
    const stage = document.getElementById('stage');
    if (!stage || stage.querySelector('.dir-hint')) return;
    const hint = document.createElement('div');
    hint.className = 'dir-hint';
    const dot = document.createElement('span');
    dot.className = 'dir-hint-dot';
    hint.appendChild(dot);
    const text = document.createElement('span');
    text.textContent = config.hint;
    hint.appendChild(text);
    stage.appendChild(hint);
  }

  function openRailIfCollapsed(side) {
    const state = window.__mgProto?.state;
    if (!state) return;
    const collapsed = side === 'left' ? state.leftCollapsed : state.rightCollapsed;
    if (!collapsed) return;
    const button = document.getElementById(side === 'left' ? 'leftRailReopen' : 'rightRailReopen');
    button?.click();
  }

  function start() {
    applyEmbeddedMode();
    document.title = EMBEDDED ? '记忆星图' : config.title;
    const tag = document.querySelector('.proto-tag');
    if (tag) tag.textContent = config.tag;
    const brandSub = document.getElementById('brandSub');
    if (brandSub) brandSub.textContent = config.sub;
    const searchInput = document.getElementById('searchInput');
    if (searchInput) searchInput.placeholder = config.searchPlaceholder;
    ensureBreadcrumb();
    updateBreadcrumb();
    addHint();
    hidePrototypeNotes();

    if (searchInput && direction === 'planetarium') {
      const openLeft = () => {
        if (searchInput.value.trim()) openRailIfCollapsed('left');
      };
      searchInput.addEventListener('focus', openLeft);
      searchInput.addEventListener('input', openLeft);
    }

    setInterval(() => {
      updateBreadcrumb();
      hidePrototypeNotes();
      const state = window.__mgProto?.state;
      if (!state || checking) return;
      if (direction === 'observatory') {
        if (state.layer === 'detail' && lastLayer !== 'detail') {
          openRailIfCollapsed('right');
        } else if (state.layer === 'overview' && lastLayer === 'detail' && !state.rightCollapsed) {
          document.querySelector('#rightRail .rail-collapse-btn')?.click();
        }
      } else if (direction === 'planetarium') {
        if (state.layer === 'detail' && lastLayer !== 'detail') {
          openRailIfCollapsed('right');
        }
      }
      lastLayer = state.layer;
    }, 280);
  }

  waitForApp();
})();
