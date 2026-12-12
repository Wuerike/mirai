import { createRoot } from 'react-dom/client'
import { App } from './App'
import { connectDesktop } from './settings/bridge'
import { locale } from './settings/locale'
import { startKeyboard } from './settings/keyboard'
import { bootAppearance } from './settings/appearance'
connectDesktop()
bootAppearance()
startKeyboard()
document.documentElement.lang = locale()
const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
