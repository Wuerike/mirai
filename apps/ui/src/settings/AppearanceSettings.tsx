import { resolveLocale, supportedLocales } from '@mirai/contracts'
import { useLocale, setLocale, languageName } from './locale'
import { t } from './text'
import { colorOf, presets,saveAppearance,slots,useAppearance,type Slot,type Preset } from './appearance'

export function Appearance(){
  const value=useAppearance()
  const language=useLocale()
  const {color}=resolveCurrent()
  return <section className="appearance-settings">
    <label>{t('language')}<select data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))}>
      {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
    </select></label>
    <label>{t('theme')}<select data-preference="theme" value={color.theme?.id??value.preset} onChange={e=>saveAppearance({preset:e.target.value as Preset,colors:{}})}>
      {color.theme&&<option value={color.theme.id}>{color.theme.id}</option>}
      {Object.entries(presets).map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}
    </select></label>
    <fieldset className="appearance-colors"><legend>{t('colors')}</legend>
      {(Object.keys(slots) as Slot[]).map(id=><label key={id}>{t(slots[id][0])}
        <input type="color" data-color={id} value={value.colors[id]??colorOf(slots[id][1])} onChange={e=>saveAppearance({...value,colors:{...value.colors,[id]:e.target.value}})}/>
      </label>)}
    </fieldset>
    <button type="button" disabled={!Object.keys(value.colors).length} onClick={()=>saveAppearance({...value,colors:{}})}>{t('restoreThemeColors')}</button>
    <ThemeCatalog/>
  </section>
}

import {loadCatalog,resolveCurrent,useThemes} from './themeResolution'
import {useProfile} from './profile'
import {useState,useEffect,useRef} from 'react'
import type {LocalTheme} from '@mirai/contracts'
function ThemeCatalog(){
 const {items,pending,error}=useThemes()
 const {values}=useProfile()
 const {color,icon,lastPreset}=resolveCurrent()
 const en=useLocale()==='en'
 const [preview,setPreview]=useState('')
 const sample=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(preview)sample.current?.scrollIntoView({block:'nearest'})},[preview])
 const [busy,setBusy]=useState(false)
 const list=[...pending,...items.filter(item=>!pending.some(p=>p.id===item.id&&p.kind===item.kind))]
 async function run(action:string,item?:LocalTheme){
  if(action==='list')return loadCatalog(action)
  setBusy(true)
  try{await loadCatalog(action,item)}finally{setBusy(false)}
 }
 return <section className="theme-library">
  <h2>{en?'VS Code themes':'Temas do VS Code'}</h2>
  <p>{en?'Detected in local extensions. Previewing keeps your current theme.':'Detectados nas extensões locais. A prévia mantém seu tema atual.'}</p>
  {color.missing&&<p role="status" data-missing="color">{String(values['workbench.colorTheme'])} indisponível. Usando {color.theme?.id??lastPreset}.</p>}
  {icon.missing&&<p role="status" data-missing="icon">{String(values['workbench.iconTheme'])} indisponível. Usando {icon.theme?.id??'ícones do Mirai'}.</p>}
  {error&&<p role="alert">{error}</p>}
  {list.map(item=>{
   const key=item.kind+'/'+item.id
   const expanded=preview===key
   const active=(item.kind==='color'?color:icon).theme?.id===item.id
   const source=pending.includes(item)?(en?'Local import':'Importação local'):item.installed?(en?'Installed':'Instalado'):(en?'Detected':'Detectado')
   const kind=item.kind==='icon'?(en?'File icons':'Ícones de arquivos'):item.light?(en?'Light':'Claro'):(en?'Dark':'Escuro')
   return <div key={key} data-theme-id={item.id} className="theme-option">
    <div className="theme-row">
     <div><strong>{item.id}</strong>{active&&<span className="theme-active">{en?'In use':'Em uso'}</span>}
      <small>{[kind,source,item.extension,item.version].filter(Boolean).join(' · ')}</small>
      {item.update&&<small data-update-theme>{en?'Update available':'Atualização disponível'} · {item.update}</small>}
     </div>
     <button type="button" data-preview aria-expanded={expanded} onClick={()=>setPreview(expanded?'':key)}>
      {expanded?(en?'Close preview':'Fechar prévia'):(en?'Preview':'Ver prévia')}
     </button>
    </div>
    {expanded&&<div ref={sample} className="theme-sample">
     <ThemeSample item={item}/>
     {(!active||item.update)&&<button type="button" className="primary" data-install disabled={busy} onClick={()=>void run('install',item)}>
      {item.update?(en?'Update and apply':'Atualizar e aplicar'):item.installed?(en?'Apply':'Aplicar'):(en?'Install and apply':'Instalar e aplicar')}
     </button>}
    </div>}
   </div>
  })}
  {!list.length&&<p>{en?'No local themes found.':'Nenhum tema local encontrado.'}</p>}
  <div className="settings-actions">
   <button type="button" disabled={busy} data-import-theme onClick={()=>void run('folder')}>{en?'Import folder':'Importar pasta'}</button>
   <button type="button" disabled={busy} onClick={()=>void run('vsix')}>{en?'Import VSIX':'Importar VSIX'}</button>
   <button type="button" className="ghost-button" disabled={busy} data-rescan onClick={()=>void run('list')}>{en?'Scan again':'Procurar novamente'}</button>
  </div>
 </section>
}

function ThemeSample({item}:{item:LocalTheme}){
 const colors=item.colors
 const en=useLocale()==='en'
 if(item.kind==='icon')return <div data-theme-preview className="theme-images">
  {Object.entries(item.images).slice(0,8).map(([id,url])=><span key={id}><img src={url} alt="" width="20" height="20"/>{id}</span>)}
  {!Object.keys(item.images).length&&(en?'No preview available':'Prévia indisponível')}
 </div>
 return <div data-theme-preview className="theme-editor" style={{
  background:colors['editor.background']??(item.light?'#fff':'#202124'),
  color:colors['editor.foreground']??(item.light?'#202124':'#eee'),
 }}>
  <div style={{background:colors['editorGroupHeader.tabsBackground'],color:colors['tab.activeForeground']}}>index.ts</div>
  <pre><span>1</span>const theme = {JSON.stringify(item.id)}{'\n'}<span>2</span>console.log(theme)</pre>
 </div>
}
