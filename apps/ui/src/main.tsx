import {applyCurrent,loadCatalog} from "./settings/themeResolution"
import {bootProfile} from "./settings/profile"
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { connectDesktop } from './settings/bridge'
import { locale } from './settings/locale'
import { startKeyboard } from './settings/keyboard'
import { bootAppearance } from './settings/appearance'
connectDesktop()
async function launch(){
await bootProfile()
bootAppearance()
applyCurrent()
window.addEventListener("mirai-defaults",applyCurrent)
void loadCatalog('startup')
startKeyboard()
document.documentElement.lang = locale()
// Keep editor catalog initialization off the first render.
if(window.mirai?.writeDefaultFiles)setTimeout(()=>{
  void import('./settings/defaultFiles').then(m=>m.defaultFiles()).catch(console.error)
},3000)
const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)

}
void launch()
