import {applyCurrent} from "./settings/themeResolution"
import {bootProfile} from "./settings/profile"
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { connectDesktop } from './settings/bridge'
import { locale } from './settings/locale'
import { startKeyboard } from './settings/keyboard'
import {readFirstUse} from './startup'
import {windowAction} from './windowRecovery'
connectDesktop()
async function launch(){
let autoOpenGuide=false,skipInitialAgentSetup=false,firstUseError:unknown
try{
 const firstUse=await readFirstUse()
 autoOpenGuide=firstUse?.autoOpen??false
 skipInitialAgentSetup=firstUse?.status==='skipped'
}catch(error){firstUseError=error}
await bootProfile()
applyCurrent()
window.addEventListener("mirai-defaults",applyCurrent)
startKeyboard()
// Load command catalogs at the renderer entry point, independently of component bundles.
void windowAction('catalog.monaco',async()=>{(await import('./settings/monacoBindings')).installMonacoBindings()})
void windowAction('catalog.markdown',async()=>{(await import('./settings/markdownBindings')).installMarkdownBindings()})
document.documentElement.lang = locale()
// Keep editor catalog initialization off the first render.
if(window.mirai?.writeDefaultFiles)setTimeout(()=>{
  void windowAction('preferences:defaults',async()=>{await (await import('./settings/defaultFiles')).defaultFiles()})
},3000)
const root = document.getElementById('root')
if (root) createRoot(root).render(<App autoOpenGuide={autoOpenGuide} skipInitialAgentSetup={skipInitialAgentSetup} firstUseError={firstUseError}/>)

}
void launch()
