window.__ModuleLoader__.load({
  id: '@local/agents-memory-space',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'agentsMemorySpace'
    const PANEL_ID = 'agents-memory-space'
    const ROUTE = '/agents-memory-space/'
    const EMBED_ROUTE = ROUTE + '?embed=1'

    const dictionaries = {
      zh: {
        title: '记忆星图',
        openInNewTab: '在新标签页打开',
        frameTitle: '记忆星图交互界面',
        loading: '正在加载星图…',
        loadFailedTitle: '记忆星图未能加载',
        loadFailedBody: '请检查 DSH 连接后重试。',
        retry: '重试',
      },
      en: {
        title: 'Memory star map',
        openInNewTab: 'Open in new tab',
        frameTitle: 'Memory star map interactive view',
        loading: 'Loading the star map…',
        loadFailedTitle: 'The star map could not be loaded',
        loadFailedBody: 'Check the DSH connection and try again.',
        retry: 'Retry',
      },
    }

    const css = `
      .dsh-ams-root {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        padding-top: max(0px, calc(var(--dsh-frame-top-clearance, 0px) - var(--dsh-frame-chrome-top, 0px)));
        background: #070b14;
        color: var(--dsw-alias-label-primary);
      }
      .dsh-ams-stage {
        position: relative;
        flex: 1 1 auto;
        min-height: 0;
        overflow: hidden;
        background: #070b14;
      }
      .dsh-ams-frame {
        position: absolute;
        inset: 0;
        display: block;
        width: 100%;
        height: 100%;
        border: 0;
        background: #070b14;
      }
      .dsh-ams-overlay {
        position: absolute;
        inset: 0;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 24px;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        text-align: center;
      }
      .dsh-ams-overlay-title {
        color: var(--dsw-alias-label-primary);
        font-size: 14px;
        font-weight: 600;
      }
      .dsh-ams-overlay-body {
        max-width: 360px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.6;
      }
      .dsh-ams-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
        margin-top: 2px;
      }
      .dsh-ams-action {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 4px 10px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 6px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        cursor: pointer;
        font: inherit;
        font-size: 12px;
        line-height: 18px;
        text-decoration: none;
        white-space: nowrap;
      }
      .dsh-ams-action:hover {
        border-color: var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-ams-action:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px;
      }
    `

    function SidebarIcon({ size = 16, active = false }) {
      return h(
        'svg',
        {
          viewBox: '0 0 36 36',
          width: size,
          height: size,
          fill: 'none',
          'aria-hidden': true,
          focusable: false,
          style: { display: 'block', opacity: active ? 1 : 0.84 },
        },
        h('path', {
          d: 'M18 4 20.7 13.3 30 16 20.7 18.7 18 28 15.3 18.7 6 16 15.3 13.3Z',
          fill: 'currentColor',
        }),
        h('circle', { cx: 27.3, cy: 27, r: 2.1, fill: 'currentColor', opacity: 0.7 }),
        h('circle', { cx: 8.5, cy: 27.3, r: 1.25, fill: 'currentColor', opacity: 0.52 }),
        h('path', {
          d: 'M6.8 12.1C9.1 7.6 13 5 17.7 4.2',
          stroke: 'currentColor',
          strokeWidth: 1.15,
          strokeLinecap: 'round',
          opacity: 0.32,
        }),
      )
    }

    function StarMapPanel({ t }) {
      const translate = typeof t === 'function' ? t : (key) => dictionaries.en[key] || key
      const [phase, setPhase] = React.useState('loading')
      const [attempt, setAttempt] = React.useState(0)

      React.useEffect(() => {
        if (phase !== 'loading') return undefined
        const timer = window.setTimeout(() => {
          setPhase((current) => (current === 'loading' ? 'error' : current))
        }, 20000)
        return () => window.clearTimeout(timer)
      }, [phase, attempt])

      const canOpenStandalone = typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)

      const handleLoad = (event) => {
        let ready = false
        try {
          const frame = event.currentTarget
          const frameDocument = frame.contentDocument
          const frameWindow = frame.contentWindow
          ready = Boolean(
            frameDocument &&
            frameWindow &&
            frameWindow.__mgProto &&
            frameDocument.getElementById('graphCanvas'),
          )
        } catch {
          ready = false
        }
        setPhase(ready ? 'ready' : 'error')
      }

      const retry = () => {
        setAttempt((value) => value + 1)
        setPhase('loading')
      }

      let actions = null
      if (phase === 'error') {
        const items = [
          h('button', {
            key: 'retry',
            type: 'button',
            className: 'dsh-ams-action',
            onClick: retry,
          }, translate('retry')),
        ]
        if (canOpenStandalone) {
          items.push(h('a', {
            key: 'open',
            className: 'dsh-ams-action',
            href: EMBED_ROUTE,
            target: '_blank',
            rel: 'noopener noreferrer',
          }, translate('openInNewTab')))
        }
        actions = h('div', { className: 'dsh-ams-actions' }, items)
      }

      const overlay = phase === 'ready' ? null : h(
        'div',
        {
          className: 'dsh-ams-overlay',
          role: phase === 'error' ? 'alert' : 'status',
          'aria-live': phase === 'error' ? 'assertive' : 'polite',
        },
        h('div', { className: 'dsh-ams-overlay-title' }, phase === 'error' ? translate('loadFailedTitle') : translate('title')),
        h('div', { className: 'dsh-ams-overlay-body' }, phase === 'error' ? translate('loadFailedBody') : translate('loading')),
        actions,
      )

      return h(
        React.Fragment,
        null,
        h('style', null, css),
        h(
          'div',
          { className: 'dsh-ams-root' },
          h(
            'div',
            { className: 'dsh-ams-stage' },
            h('iframe', {
              key: attempt,
              className: 'dsh-ams-frame',
              src: EMBED_ROUTE,
              title: translate('frameTitle'),
              onLoad: handleLoad,
            }),
            overlay,
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const disposeZh = ctx.locale.register(NS, 'zh', dictionaries.zh)
          const disposeEn = ctx.locale.register(NS, 'en', dictionaries.en)
          return () => {
            if (typeof disposeZh === 'function') disposeZh()
            if (typeof disposeEn === 'function') disposeEn()
          }
        }, 'agents-memory-space: dictionaries')

        const translate = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          label: () => translate('title'),
        }, SidebarIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, StarMapPanel))
      },
    }
  },
})
