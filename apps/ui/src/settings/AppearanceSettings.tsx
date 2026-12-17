import { resolveLocale, supportedLocales } from '@mirai/contracts'
import { useLocale, setLocale, languageName } from './locale'
import { t } from './text'
import { colorOf, presets,saveAppearance,slots,useAppearance,type Slot,type Preset } from './appearance'

export function Appearance(){
  const value=useAppearance()
  const language=useLocale()
  return <section className="appearance-settings">
    <label>{t('language')}<select data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))}>
      {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
    </select></label>
    <label>{t('theme')}<select data-preference="theme" value={value.preset} onChange={e=>saveAppearance({preset:e.target.value as Preset,colors:{}})}>
      {Object.entries(presets).map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}
    </select></label>
    <ThemeCatalog/>
    <fieldset className="appearance-colors"><legend>{t('colors')}</legend>
      {(Object.keys(slots) as Slot[]).map(id=><label key={id}>{t(slots[id][0])}
        <input type="color" data-color={id} value={value.colors[id]??colorOf(slots[id][1])} onChange={e=>saveAppearance({...value,colors:{...value.colors,[id]:e.target.value}})}/>
      </label>)}
    </fieldset>
    <button type="button" disabled={!Object.keys(value.colors).length} onClick={()=>saveAppearance({...value,colors:{}})}>{t('restoreThemeColors')}</button>
  </section>
}

import {loadCatalog,resolveCurrent,useThemes} from './themeResolution'
import {useProfile} from './profile'
import {useState} from 'react'
import type {LocalTheme} from '@mirai/contracts'
function ThemeCatalog(){
 const {items,pending,error}=useThemes()
 const {values}=useProfile()
 const {color,icon,lastPreset}=resolveCurrent()
 const [preview,setPreview]=useState<LocalTheme>()
 return <section className="appearance-settings">
 <h3>Temas do VS Code</h3>
 {color.missing&&<p role="status" data-missing="color">{String(values['workbench.colorTheme'])} indisponível. Usando {color.theme?.id??lastPreset}.</p>}
 {icon.missing&&<p role="status" data-missing="icon">{String(values['workbench.iconTheme'])} indisponível. Usando {icon.theme?.id??'ícones do Mirai'}.</p>}
 <div className="settings-actions"><button type="button" data-rescan onClick={()=>void loadCatalog()}>Procurar novamente</button>
 <button type="button" data-import-theme onClick={()=>void loadCatalog('folder')}>Importar pasta</button>
 <button type="button" onClick={()=>void loadCatalog('vsix')}>Importar VSIX</button></div>
 {error&&<p role="alert">{error}</p>}
 {preview&&<div data-theme-preview style={{background:preview.colors['editor.background'],color:preview.colors['editor.foreground'],padding:16}}>
 <strong>{preview.id}</strong><pre>const mirai = true</pre>
 {Object.entries(preview.images).slice(0,12).map(([id,url])=><img key={id} src={url} alt={id} width="24" height="24"/>)}</div>}
 {[...pending,...items].map(item=><div className="theme-option" key={item.kind+item.id+item.version} data-theme-id={item.id}>
 <strong>{item.id}</strong> · {item.kind==='icon'?'Ícones':'Cores'} · {item.version}
 {item.update&&<small data-update-theme> Disponível {item.update}</small>}
 <div className="settings-actions"><button type="button" data-preview onClick={()=>setPreview(item)}>Prévia</button>
 <button type="button" data-install onClick={()=>void loadCatalog('install',item)}>{item.update?'Atualizar':item.installed?'Aplicar':'Instalar e aplicar'}</button></div></div>)}
 </section>
}
