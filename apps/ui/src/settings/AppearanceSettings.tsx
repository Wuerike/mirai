import {SearchChoice} from '../ui/SearchChoice'
import {resolveFileIcon} from '../explorer/FileIcon'
import {Icon} from '../Icon'
import {useState} from 'react'
import type {LocalTheme} from '@mirai/contracts'
import {loadCatalog,resolveCurrent,useThemes} from './themeResolution'
import {updateSettings,updateThemeColor,useProfile} from './profile'
import { resolveLocale, supportedLocales } from '@mirai/contracts'
import { useLocale, setLocale, languageName } from './locale'
import { t } from './text'
import {PreferenceRow,SettingsGroup,SettingsRow} from './SettingsRow'
import {Property} from './JsonSettings'
import {ResetAction} from './settingsReset'
import { colorOf, presets,saveAppearance,slots,useAppearance,type Slot,type Preset } from './appearance'

export function Appearance({filter}:{filter?:Set<string>}={}){
  const value=useAppearance()
  const language=useLocale()
  const {items,pending,error}=useThemes()
  const {values,autosaves}=useProfile()
  const autosave=autosaves.appearance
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
    if(kind==='icon'&&id==='none')return void updateSettings({'workbench.iconTheme':null})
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
  function previewTheme(kind:LocalTheme['kind'],id:string){
    const item=list.find(theme=>theme.kind===kind&&theme.id===id)
    if(kind==='icon'){
      return <div data-preview-id={id} className="theme-icon-preview">{['src','index.ts','README.md'].map((name,index)=>{
        const iconId=item&&resolveFileIcon(item,lastPreset,name,index===0)
        const src=iconId&&item?.images[iconId],glyph=iconId&&item?.glyphs?.[iconId]
        return <span key={name}>{src?<img src={src} width="16" height="16" alt=""/>:glyph?<span style={{color:glyph.color}}>{glyph.character}</span>:id==='none'?null:<Icon name={index===0?'folder':'file'}/>} {name}</span>
      })}</div>
    }
    const colors=item?.colors
    return <div data-preview-id={id} data-theme={item?(item.light?'light':'dark'):id} className="theme-color-preview" style={{background:colors?.['editor.background']??'var(--canvas)',color:colors?.['editor.foreground']??'var(--text)'}}><strong style={{color:colors?.focusBorder??'var(--accent)'}}>{t('theme')}</strong><code>const value = 42;</code></div>
  }
  const iconsLabel=en?'File icons':'Ícones de arquivos'
  function colorDefault(slot:Slot){
    const mapping:Partial<Record<Slot,string>>={background:'editor.background',text:'editor.foreground',accent:'focusBorder',modified:'gitDecoration.modifiedResourceForeground',added:'gitDecoration.addedResourceForeground',deleted:'gitDecoration.deletedResourceForeground'}
    const key=mapping[slot]
    const overrides=values['workbench.colorCustomizations'] as Record<string,string>
    const source=key?(overrides?.[key]??color.theme?.colors[key]):undefined
    if(source)return source
    const token=slots[slot][1],style=document.documentElement.style,previous=style.getPropertyValue(token)
    try{style.removeProperty(token);return colorOf(token)}
    finally{if(previous)style.setProperty(token,previous)}
  }
  const show=(key:string)=>!filter||filter.has(key)
  return <section className="appearance-settings">
    {show('mirai.locale')&&<SettingsGroup group="language"><PreferenceRow name="mirai.locale" id="mirai.locale" title={t('language')}><select id="mirai.locale" data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))} onKeyDown={event=>{if(!event.ctrlKey&&!event.altKey&&!event.metaKey&&(event.key==='Home'||event.key==='End')){event.preventDefault();setLocale(event.key==='Home'?supportedLocales[0]:supportedLocales.at(-1)??'en')}}}>
      {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
    </select></PreferenceRow></SettingsGroup>}
    {(show('workbench.colorTheme')||show('workbench.iconTheme'))&&<SettingsGroup title={t('theme')} group="theme">
     {show('workbench.colorTheme')&&<PreferenceRow name="workbench.colorTheme" title={t('theme')}><SearchChoice label={t('theme')} preference="theme" disabled={busy} value={color.theme?.id??value.preset}
      change={id=>choose('color',id)} preview={id=>previewTheme('color',id)} options={[...Object.entries(presets).map(([id,label])=>({value:id,label:t(label),group:'Mirai'})),...options(themes)]}/></PreferenceRow>}
     {color.missing&&<p className="settings-group-notice" role="status" data-missing="color">{String(values['workbench.colorTheme'])}{en?' unavailable. Using ':' indisponível. Usando '}{color.theme?.id??lastPreset}.</p>}
     {show('workbench.iconTheme')&&<PreferenceRow name="workbench.iconTheme" title={iconsLabel}><SearchChoice label={iconsLabel} preference="iconTheme" disabled={busy} value={values['workbench.iconTheme']===null?'none':icon.theme?.id??'vs-seti'}
      change={id=>choose('icon',id)} preview={id=>previewTheme('icon',id)} options={[{value:'none',label:en?'None':'Nenhum',group:'Mirai'},{value:'vs-seti',label:'Mirai Seti',group:'Mirai'},...options(icons)]}/></PreferenceRow>}
     {icon.missing&&<p className="settings-group-notice" role="status" data-missing="icon">{String(values['workbench.iconTheme'])}{en?' unavailable. Using ':' indisponível. Usando '}{icon.theme?.id==='vs-seti'?'Mirai Seti':icon.theme?.id??'Mirai Seti'}.</p>}
     {saved==='workbench.colorTheme'&&<small className="settings-group-notice" role="status">{t('themeSaved')}</small>}
    </SettingsGroup>}
    {list.filter(item=>item.update).map(item=><button key={item.kind+'/'+item.id} type="button" data-update-theme disabled={busy} onClick={()=>void run('install',item)}>
      {en?'Update and apply':'Atualizar e aplicar'} {item.id} · {item.update}
    </button>)}
    {saved&&saved!=='workbench.colorTheme'&&<small role="status">{t('settingsSaved')} · {saved}</small>}
    {(show('mirai.colors')||show('workbench.colorCustomizations')||(Object.keys(slots) as Slot[]).some(slot=>show('mirai.colors.'+slot)))&&<SettingsGroup title={t('colors')} group="colors">
      {(Object.keys(slots) as Slot[]).filter(id=>show('mirai.colors')||show('mirai.colors.'+id)).map(id=><SettingsRow key={id} title={t(slots[id][0])} id={'mirai.colors.'+id} technical={'mirai.colors.'+id} modified={!!custom[id]} actions={<ResetAction keys={['mirai.colors.'+id]} label={t(slots[id][0])} tip={t('restorePreference')+' · '+(custom[id]?colorDefault(id):colorOf(slots[id][1]))}/>}>
        <input id={'mirai.colors.'+id} type="color" data-color={id} value={colorOf(slots[id][1]).slice(0,7)} onChange={e=>updateThemeColor(id,e.target.value)}/>
      </SettingsRow>)}
      {show('workbench.colorCustomizations')&&<Property name="workbench.colorCustomizations" value={values['workbench.colorCustomizations']}/>}
    </SettingsGroup>}
    {!filter&&<section className="theme-library">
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
    </section>}
  </section>
}
