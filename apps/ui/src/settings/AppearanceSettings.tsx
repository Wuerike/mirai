import {SearchChoice} from '../ui/SearchChoice'
import {useState} from 'react'
import type {LocalTheme} from '@mirai/contracts'
import {loadCatalog,resolveCurrent,useThemes} from './themeResolution'
import {updateSettings,updateThemeColor,useProfile} from './profile'
import { resolveLocale, supportedLocales } from '@mirai/contracts'
import { useLocale, setLocale, languageName } from './locale'
import { t } from './text'
import { colorOf, presets,saveAppearance,slots,useAppearance,type Slot,type Preset } from './appearance'

export function Appearance(){
  const value=useAppearance()
  const language=useLocale()
  const {items,pending,error}=useThemes()
  const {values,autosave}=useProfile()
  const saved=autosave?.phase==='saved'?autosave.field:undefined
  const {color,icon,lastPreset}=resolveCurrent()
  const en=language==='en'
  const [busy,setBusy]=useState(false)
  const custom=(values['mirai.colors']??{}) as Partial<Record<Slot,string>>
  const list=[...pending,...items.filter(item=>!pending.some(p=>p.id===item.id&&p.kind===item.kind))]
  const themes=list.filter(item=>item.kind==='color'&&!Object.hasOwn(presets,item.id))
  const icons=list.filter(item=>item.kind==='icon'&&item.id!=='vs-seti')
  async function run(action:string,item?:LocalTheme){
    setBusy(true)
    try{await loadCatalog(action,item)}finally{setBusy(false)}
  }
  function choose(kind:LocalTheme['kind'],id:string){
    if(kind==='color'&&Object.hasOwn(presets,id))return saveAppearance({preset:id as Preset,colors:{}})
    const item=list.find(theme=>theme.kind===kind&&theme.id===id)
    if(item&&!item.installed)return void run('install',item)
    if(kind==='icon')void updateSettings({'workbench.iconTheme':id})
    else if(item)void updateSettings({'workbench.colorTheme':id,'mirai.colors':{}})
  }
  function options(entries:LocalTheme[]){
    return entries.map(item=>({value:item.id,group:'VS Code',label:[
      item.kind==='icon'?item.label??item.id:item.id,item.extension!=='VS Code'&&item.extension
    ].filter(Boolean).join(' · ')}))
  }
  const iconsLabel=en?'File icons':'Ícones de arquivos'
  return <section className="appearance-settings">
    <label>{t('language')}<select data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))}>
      {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
    </select></label>
    {saved==='workbench.colorTheme'&&<small role="status">{t('themeSaved')}</small>}
    <div>{t('theme')}<SearchChoice label={t('theme')} preference="theme" disabled={busy} value={color.theme?.id??value.preset}
      change={id=>choose('color',id)} options={[...Object.entries(presets).map(([id,label])=>({value:id,label:t(label),group:'Mirai'})),...options(themes)]}/></div>
    {color.missing&&<p role="status" data-missing="color">{String(values['workbench.colorTheme'])}{en?' unavailable. Using ':' indisponível. Usando '}{color.theme?.id??lastPreset}.</p>}
    <div>{iconsLabel}<SearchChoice label={iconsLabel} preference="iconTheme" disabled={busy} value={icon.theme?.id??'vs-seti'}
      change={id=>choose('icon',id)} options={[{value:'vs-seti',label:'Mirai Seti',group:'Mirai'},...options(icons)]}/></div>
    {icon.missing&&<p role="status" data-missing="icon">{String(values['workbench.iconTheme'])}{en?' unavailable. Using ':' indisponível. Usando '}{icon.theme?.id==='vs-seti'?'Mirai Seti':icon.theme?.id??'Mirai Seti'}.</p>}
    {list.filter(item=>item.update).map(item=><button key={item.kind+'/'+item.id} type="button" data-update-theme disabled={busy} onClick={()=>void run('install',item)}>
      {en?'Update and apply':'Atualizar e aplicar'} {item.id} · {item.update}
    </button>)}
    {saved&&saved!=='workbench.colorTheme'&&<small role="status">{t('settingsSaved')} · {saved}</small>}
    <fieldset className="appearance-colors"><legend>{t('colors')}</legend>
      {(Object.keys(slots) as Slot[]).map(id=><label key={id}>{t(slots[id][0])}
        <input type="color" data-color={id} value={colorOf(slots[id][1]).slice(0,7)} onChange={e=>updateThemeColor(id,e.target.value)}/>
      </label>)}
    </fieldset>
    <button type="button" disabled={!Object.keys(custom).length} onClick={()=>updateSettings({'mirai.colors':{}})}>{t('restoreThemeColors')}</button>
    <section className="theme-library">
      <h2>{en?'Import themes':'Importar temas'}</h2>
      {error&&<div role="alert">
        {t(/ENOENT/i.test(error)?'themeFolderMissing':'themeImportFailed')}
        <details><summary>{t('technicalInfo')}</summary><code>{error}</code></details>
      </div>}
      <p role="status">{pending.length
        ?(en?'Choose an imported theme above to apply it.':'Escolha o tema importado nos seletores acima para aplicá-lo.')
        :(en?'Mirai saves a local copy of compatible VS Code themes when it starts.':'Ao iniciar, o Mirai salva uma cópia local dos temas compatíveis do VS Code.')}</p>
      <div className="settings-actions">
        <button type="button" disabled={busy} data-import-theme onClick={()=>void run('folder')}>{en?'Import folder':'Importar pasta'}</button>
        <button type="button" disabled={busy} data-import-vsix onClick={()=>void run('vsix')}>{en?'Import VSIX':'Importar VSIX'}</button>
        <button type="button" className="ghost-button" disabled={busy} data-rescan onClick={()=>void loadCatalog()}>{en?'Scan again':'Procurar novamente'}</button>
      </div>
    </section>
  </section>
}
