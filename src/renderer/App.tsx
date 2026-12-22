import { Component, createElement, Suspense, useEffect, type ReactNode } from 'react'
import { CheatSheet, JobsPanel, Notices, Rail, StatusBar, TitleBar } from './components/Shell'
import { Palette } from './components/Palette'
import { ListView } from './home/ListView'
import { StarChart } from './home/StarChart'
import { listenForFiles } from './lib/intake'
import { chordOf, isTyping, shortcutFor } from './lib/keys'
import { screenFor } from './lib/registry'
import { call, patchSettings, useUi } from './lib/store'
import { SettingsScreen } from './screens/Settings'

export function App() {
  const ready = useUi((s) => s.ready)
  const route = useUi((s) => s.route)
  const settings = useUi((s) => s.app.settings)
  const paletteOpen = useUi((s) => s.palette.open)
  const paletteQuery = useUi((s) => s.palette.query)
  const help = useUi((s) => s.help)
  const jobsOpen = useUi((s) => s.jobsOpen)

  useEffect(listenForFiles, [])
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  useEffect(() => { document.documentElement.dataset['theme'] = settings.theme }, [settings.theme])
  useEffect(() => {
    const system = matchMedia('(prefers-reduced-motion: reduce)')
    const apply = (): void => { document.documentElement.dataset['motion'] = settings.reduceMotion || system.matches ? 'reduced' : 'full' }
    apply()
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [settings.reduceMotion])

  if (!ready) return null
  return (
    <div className="app">
      <TitleBar />
      <main className="main">
        {route.screen === 'home' && (settings.homeView === 'chart' ? <StarChart /> : <ListView />)}
        {route.screen === 'settings' && <SettingsScreen />}
        {route.screen === 'tool' && <ToolScreen key={route.id} id={route.id} />}
        {jobsOpen && <JobsPanel />}
        <Notices />
      </main>
      <StatusBar />
      {paletteOpen && <Palette key={paletteQuery} />}
      {help && <CheatSheet />}
    </div>
  )
}

function ToolScreen({ id }: { id: string }) {
  const screen = screenFor(id)
  if (!screen) return null
  return (
    <div className="tool-screen">
      <Rail toolId={id} />
      <Boundary><Suspense fallback={null}>{createElement(screen)}</Suspense></Boundary>
    </div>
  )
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null }
  static getDerivedStateFromError = (error: Error): { error: Error } => ({ error })
  override render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="outcome">
        <h2 className="display">This tool ran into a problem</h2>
        <p>Your files are untouched. Open it again to continue.</p>
        <div className="row"><button className="btn" onClick={() => this.setState({ error: null })}>Open again</button></div>
        <details className="technical"><summary>Technical details</summary><pre className="selectable">{this.state.error.stack}</pre></details>
      </div>
    )
  }
}

function onKeyDown(e: KeyboardEvent): void {
  const ui = useUi.getState()
  if (e.key === 'Escape') {
    if (ui.palette.open) return useUi.setState({ palette: { open: false, query: '' } })
    if (ui.help) return useUi.setState({ help: false })
    if (ui.jobsOpen) return useUi.setState({ jobsOpen: false })
    if (isTyping(e.target)) return (e.target as HTMLElement).blur()
    if (ui.held.length) return ui.hold([])
    if (ui.route.screen !== 'home') return ui.go({ screen: 'home' })
    return
  }
  const chord = chordOf(e)
  if (!chord) return
  // Plain keys belong to whatever is being typed.
  if (isTyping(e.target) && !e.ctrlKey && !e.altKey && !e.metaKey) return
  const id = shortcutFor(chord, ui.app.settings.shortcuts)
  if (!id) return
  if ((ui.palette.open || ui.help) && id !== 'palette' && id !== 'help') return
  e.preventDefault()
  switch (id) {
    case 'palette':
      return ui.palette.open ? useUi.setState({ palette: { open: false, query: '' } }) : ui.openPalette()
    case 'toggleView':
      if (ui.route.screen === 'home') patchSettings({ homeView: ui.app.settings.homeView === 'chart' ? 'list' : 'chart' })
      return
    case 'home':
      return ui.go({ screen: 'home' })
    case 'jobs':
      return useUi.setState({ jobsOpen: !ui.jobsOpen })
    case 'settings':
      return ui.go({ screen: 'settings' })
    case 'favourite':
      if (ui.route.screen === 'tool') void call('favourite:toggle', ui.route.id)
      return
    case 'run':
      window.dispatchEvent(new Event('orrery:run'))
      return
    case 'help':
      return useUi.setState({ help: !ui.help })
  }
}
