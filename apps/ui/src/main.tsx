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
let autoOpenGuide=false,skipInitialAgentSetup=false,firstUseError=''
try{
 const legacy=['mirai.sessionDefaults.v1','mirai.appearance','mirai.shortcuts.v1','mirai.locale.v1'].some(key=>localStorage.getItem(key)!==null)
 const firstUse=await window.mirai?.firstUse?.(legacy)
 autoOpenGuide=firstUse?.autoOpen??false
 skipInitialAgentSetup=firstUse?.status==='skipped'
}catch(error){firstUseError=String(error)}
await bootProfile()
bootAppearance()
applyCurrent()
window.addEventListener("mirai-defaults",applyCurrent)
void loadCatalog('startup')
startKeyboard()
// Load command catalogs at the renderer entry point, independently of component bundles.
void import('./settings/monacoBindings').then(module=>module.installMonacoBindings())
void import('./settings/markdownBindings').then(module=>module.installMarkdownBindings())
document.documentElement.lang = locale()
// Keep editor catalog initialization off the first render.
if(window.mirai?.writeDefaultFiles)setTimeout(()=>{
  void import('./settings/defaultFiles').then(m=>m.defaultFiles()).catch(console.error)
},3000)
const root = document.getElementById('root')
if (root) createRoot(root).render(<App autoOpenGuide={autoOpenGuide} skipInitialAgentSetup={skipInitialAgentSetup} firstUseError={firstUseError}/>)

}
void launch()
