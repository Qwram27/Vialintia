import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSaveState, useStore } from '@/store/store'
import { navigate, routeKey, useRoute, type Route } from '@/store/ui'
import { Stage } from '@/components/Stage'
import { concLabel } from '@/lib/archive'
import { Dashboard } from '@/views/Dashboard'
import { FormulaEditor } from '@/views/FormulaEditor'
// the first screens load with the app; the rest are fetched when you open them
const loadAssemble = () => import('@/views/Assemble')
const loadLibrary = () => import('@/views/Library')
const loadCompare = () => import('@/views/Compare')
const loadSettings = () => import('@/views/Settings')
const Assemble = lazy(() => loadAssemble().then((m) => ({ default: m.Assemble })))
const Library = lazy(() => loadLibrary().then((m) => ({ default: m.Library })))
const Compare = lazy(() => loadCompare().then((m) => ({ default: m.Compare })))
const SettingsView = lazy(() => loadSettings().then((m) => ({ default: m.SettingsView })))
import { ConfirmHost, ContextMenuHost, ProgressHost, ToastHost } from '@/components/Overlays'
import { useIsMobile } from '@/lib/useMobile'
import { APP_VERSION } from '@shared/version'
import { IconAnalyze, IconGear, IconPowder, IconSheet, LogoMark } from '@/components/Icons'

const NAV = [
  { key: 'dashboard', label: 'Formulas', path: '/', Icon: IconSheet },
  { key: 'library', label: 'Materials', path: '/library', Icon: IconPowder },
  { key: 'compare', label: 'Analyze', path: '/compare', Icon: IconAnalyze },
  { key: 'settings', label: 'Settings', path: '/settings', Icon: IconGear }
] as const

export function App() {
  const ready = useStore((s) => s.ready)
  const init = useStore((s) => s.init)
  const formulas = useStore((s) => s.formulas)
  const noteColors = useStore((s) => s.settings.noteColors)
  const route = useRoute()
  const mainRef = useRef<HTMLElement>(null)
  const [scrolled, setScrolled] = useState(false)
  const mobile = useIsMobile()

  useEffect(() => {
    init()
    // fetch the other views quietly once the first one is up, so a transition never waits for a chunk
    const t = setTimeout(() => [loadLibrary, loadCompare, loadSettings, loadAssemble].forEach((l) => l()), 1200)
    return () => clearTimeout(t)
  }, [init])

  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--note-top', noteColors.top)
    root.setProperty('--note-heart', noteColors.heart)
    root.setProperty('--note-base', noteColors.base)
  }, [noteColors])

  // Each section remembers where you were (e.g. an open formula) and its scroll position:
  // switching sections brings you back there, tapping the active section again goes to its start.
  const lastPath = useRef<Record<string, string>>({})
  const lastScroll = useRef<Record<string, number>>({})
  const restoreScroll = useRef<number | null>(null)
  const section = route.name === 'formula' || route.name === 'assemble' ? 'dashboard' : route.name
  useEffect(() => {
    lastPath.current[section] = location.hash.replace(/^#/, '') || '/'
  })
  const go = (key: string, root: string) => {
    if (key === section) return navigate(root)
    lastScroll.current[section] = mainRef.current?.scrollTop ?? 0
    let to = lastPath.current[key] ?? root
    const m = /^\/formula\/([^/]+)/.exec(to)
    if (m && !useStore.getState().formulas.some((f) => f.id === m[1])) to = root // formula deleted meanwhile
    restoreScroll.current = to === (lastPath.current[key] ?? root) ? (lastScroll.current[key] ?? 0) : 0
    navigate(to)
  }

  // Reset scroll on navigation (or restore it when coming back to a section) — in the layout phase, so a
  // view transition shows the restored position instead of the top.
  useLayoutEffect(() => {
    const y = restoreScroll.current ?? 0
    restoreScroll.current = null
    const el = mainRef.current
    if (!el) return
    el.scrollTo({ top: y })
    if (y > 0) requestAnimationFrame(() => el.scrollTo({ top: y })) // after the page has its height
  }, [route.name, route.name === 'formula' || route.name === 'assemble' ? route.id : ''])

  const recent = useMemo(() => [...formulas].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6), [formulas])

  if (!ready) return <div style={{ height: '100%', background: '#000' }} />

  const active = section

  return (
    <div className="app">
      {!mobile && (
        <aside className="sidebar">
          <div className="brand drag">
            <div className="brand-name">
              <LogoMark size={20} />
              VIALINTIA
            </div>
            <div className="brand-sub">Formulation archive</div>
            <div className="brand-rule" />
          </div>
          <nav className="nav">
            {NAV.map((n) => (
              <button key={n.key} className={`nav-item${active === n.key ? ' active' : ''}`} onClick={() => go(n.key, n.path)}>
                <n.Icon size={17} className="nav-icon" />
                {n.label}
              </button>
            ))}
          </nav>
          {recent.length > 0 && (
            <>
              <div className="nav-section">
                <span>Recent</span>
                <span>{String(formulas.length).padStart(3, '0')}</span>
              </div>
              <nav className="nav">
                {recent.map((f) => (
                  <button
                    key={f.id}
                    className={`nav-item recent-item${route.name === 'formula' && route.id === f.id ? ' active' : ''}`}
                    onClick={() => navigate(`/formula/${f.id}`)}
                    title={f.name}
                  >
                    <span className="idx">{concLabel(f)}</span>
                    <span>{f.name}</span>
                  </button>
                ))}
              </nav>
            </>
          )}
          <div className="sidebar-foot">
            <span>Offline</span>
            <span>{APP_VERSION}</span>
          </div>
        </aside>
      )}
      {/* Phones: top bar sits outside the scroll container (a sticky bar inside it renders soft on iOS). */}
      {mobile && <TopBar route={route} scrolled={scrolled} />}
      <Stage />
      <main className="main" data-route={routeKey(route)} ref={mainRef} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 4)}>
        {!mobile && <TopBar route={route} scrolled={scrolled} />}
        {route.name === 'dashboard' && <Dashboard />}
        {route.name === 'formula' && <FormulaEditor key={route.id} id={route.id} />}
        <Suspense fallback={null}>
          {route.name === 'assemble' && <Assemble key={route.id} id={route.id} />}
          {route.name === 'library' && <Library />}
          {route.name === 'compare' && <Compare a={route.a} b={route.b} />}
          {route.name === 'settings' && <SettingsView />}
        </Suspense>
      </main>
      {mobile && (
        <nav className="tabbar" aria-label="Sections">
          {NAV.map((n) => (
            <button
              key={n.key}
              className={`tab-item${active === n.key ? ' active' : ''}`}
              aria-current={active === n.key ? 'page' : undefined}
              onClick={() => go(n.key, n.path)}
            >
              <n.Icon size={20} />
              <span className="lbl">{n.label}</span>
            </button>
          ))}
        </nav>
      )}
      <ConfirmHost />
      <ContextMenuHost />
      <ProgressHost />
      <ToastHost />
    </div>
  )
}

function TopBar({ route, scrolled }: { route: Route; scrolled: boolean }) {
  const formulas = useStore((s) => s.formulas)
  const saving = useSaveState((s) => s.saving)
  const error = useSaveState((s) => s.error)
  const formula = route.name === 'formula' || route.name === 'assemble' ? formulas.find((f) => f.id === route.id) : undefined
  const idx = NAV.findIndex((n) => n.key === (route.name === 'formula' || route.name === 'assemble' ? 'dashboard' : route.name))
  const section = NAV[idx]

  return (
    <div className={`topbar drag${scrolled ? ' scrolled' : ''}`}>
      <div className="crumb">
        <span>Vialintia</span>
        <span className="sep">/</span>
        {formula ? (
          <>
            <button onClick={() => navigate('/')}>
              {section.label}
            </button>
            <span className="sep">/</span>
            {route.name === 'assemble' ? (
              <>
                <button onClick={() => navigate(`/formula/${formula.id}`)}>{concLabel(formula)} {formula.name}</button>
                <span className="sep">/</span>
                <span className="cur">Assemble</span>
              </>
            ) : (
              <span className="cur">
                {concLabel(formula)} {formula.name}
              </span>
            )}
          </>
        ) : (
          <span className="cur">
            {section.label}
          </span>
        )}
      </div>
      <div className={`savestate ${error ? 'error' : saving ? 'saving' : 'saved'}`} role="status" aria-live="polite">
        <i />
        {error ? 'Not saved' : saving ? 'Saving' : 'Saved'}
      </div>
    </div>
  )
}
