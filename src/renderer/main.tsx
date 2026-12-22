import '@fontsource/im-fell-double-pica/latin-400.css'
import '@fontsource/im-fell-double-pica/latin-400-italic.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/spline-sans-mono/wght.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/shell.css'
import './styles/home.css'
import './styles/tool.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { connect } from './lib/store'

void connect()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
