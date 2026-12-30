import {useState} from 'react'
import {AppearanceIssue} from './AppearanceIssue'
import {appearanceBlocked,readColorPreview,unavailableTheme,themeField} from './appearanceRecovery'
import {Notice,Recovery, Button, Select } from '../ui'
import {updateSettings,updateThemeColor,useProfile} from './profile'
import { resolveLocale, supportedLocales } from '@mirai/contracts'
import { useLocale, setLocale, languageName } from './locale'
import { t } from './text'
import {PreferenceRow,SettingsGroup,SettingsRow,settingDescription} from './SettingsRow'
import {ResetAction} from './settingsReset'
import { colorOf, presets,saveAppearance,slots,useAppearance,type Slot,type Preset } from './appearance'

export function Appearance({filter}:{filter?:Set<string>}={}){
  const value=useAppearance()
  const language=useLocale()
  const {values,pending,settings,autosaves}=useProfile()
  const [,refresh]=useState(0)
  const blocked=(field:string)=>appearanceBlocked(field,Object.keys(pending))
  function notice(field:string){
    const status=pending[field]
    return status?.issue&&status.retry&&<AppearanceIssue field={field} requested={status.requested} issue={status.issue}
      busy={autosaves.appearance?.phase==='saving'} recover={status.retry} dismiss={status.dismiss}/>
  }
  const custom=(values['mirai.colors']??{}) as Partial<Record<Slot,string>>
  function colorDefault(slot:Slot){
    const mapping:Partial<Record<Slot,string>>={background:'editor.background',text:'editor.foreground',accent:'focusBorder',modified:'gitDecoration.modifiedResourceForeground',added:'gitDecoration.addedResourceForeground',deleted:'gitDecoration.deletedResourceForeground'}
    const key=mapping[slot]
    const overrides=values['workbench.colorCustomizations'] as Record<string,string>
    const source=key?overrides?.[key]:undefined
    if(typeof source==='string'&&/^#([a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(source))return source
    const token=slots[slot][1],style=document.documentElement.style,previous=style.getPropertyValue(token)
    try{style.removeProperty(token);return colorOf(token)}
    finally{if(previous)style.setProperty(token,previous)}
  }
  const show=(key:string)=>!filter||filter.has(key)
  const previews=(Object.keys(slots) as Slot[]).filter(id=>show('mirai.colors')||show('mirai.colors.'+id)).map(id=>{
    const current=()=>colorOf(slots[id][1])
    return {id,field:'mirai.colors.'+id,preview:readColorPreview(current,()=>custom[id]?colorDefault(id):current())}
  })
  const unknownTheme=unavailableTheme(settings)
  return <section className="appearance-settings">
    {show('mirai.locale')&&<SettingsGroup group="language"><PreferenceRow error={notice('mirai.locale')} resetDisabled={blocked('mirai.locale')} name="mirai.locale" id="mirai.locale" title={t('language')}><Select disabled={blocked('mirai.locale')} id="mirai.locale" aria-describedby={settingDescription('mirai.locale',!!pending['mirai.locale'])} data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))} onKeyDown={event=>{if(!event.ctrlKey&&!event.altKey&&!event.metaKey&&(event.key==='Home'||event.key==='End')){event.preventDefault();setLocale(event.key==='Home'?supportedLocales[0]:supportedLocales.at(-1)??'en')}}}>
      {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
    </Select></PreferenceRow></SettingsGroup>}
    {show('mirai.activities.openPosition')&&<SettingsGroup title={t('activities')} group="activities">
      <PreferenceRow resetDisabled={blocked('mirai.activities.openPosition')} name="mirai.activities.openPosition" id="mirai.activities.openPosition">
        <Select disabled={blocked('mirai.activities.openPosition')} id="mirai.activities.openPosition" aria-describedby={settingDescription('mirai.activities.openPosition')} data-preference="activityPosition" value={String(values['mirai.activities.openPosition'])}
          onChange={event=>void updateSettings({'mirai.activities.openPosition':event.target.value})}>
          <option value="list">{t('openActivityInList')}</option>
          <option value="top">{t('openActivityAtTop')}</option>
        </Select>
      </PreferenceRow>
    </SettingsGroup>}
    {show('workbench.colorTheme')&&<SettingsGroup group="theme">
     <PreferenceRow error={(unknownTheme||!!pending[themeField])&&<>
       {notice(themeField)}
       {unknownTheme&&!pending[themeField]&&<Recovery><div className="save-failure settings-issue" data-theme-unavailable>
    <Notice tone="warn" actions={<>
     <Button size="sm" disabled={blocked(themeField)||autosaves.appearance?.phase==='saving'}
           onClick={()=>void updateSettings({[themeField]:value.preset})}>{t('appearanceKeepTheme')}</Button>
    </>}>
     <span role="alert">{t('appearanceUnknownTheme')}</span>
    </Notice>
   </div></Recovery>}
     </>} resetDisabled={blocked('workbench.colorTheme')} name="workbench.colorTheme" id="workbench.colorTheme" title={t('theme')}>
       <Select disabled={blocked('workbench.colorTheme')} id="workbench.colorTheme" aria-describedby={settingDescription('workbench.colorTheme',!!pending['workbench.colorTheme']||unknownTheme)} data-preference="theme" value={value.preset}
         onChange={event=>saveAppearance({preset:event.target.value as Preset,colors:{}})}>
         {Object.entries(presets).map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}
       </Select>
     </PreferenceRow>
    </SettingsGroup>}
    {!!previews.length&&<SettingsGroup title={t('colors')} group="colors">
      {previews.some(item=>!item.preview)&&<Recovery><div className="save-failure settings-issue" data-appearance-color-read>
    <Notice tone="warn" actions={<>
     <Button size="sm" onClick={()=>{
          refresh(value=>value+1)
          requestAnimationFrame(()=>{if(document.activeElement===document.body)document.querySelector<HTMLInputElement>('[data-color]:enabled')?.focus()})
        }}>{t('tryAgain')}</Button>
    </>}>
     <span role="alert">{t('appearanceColorRead')}</span>
    </Notice>
   </div></Recovery>}
      {previews.map(({id,field,preview})=><SettingsRow key={id} title={t(slots[id][0])} id={field} technical={field}
        error={notice(field)} actions={<ResetAction keys={[field]} disabled={blocked(field)} label={t(slots[id][0])}
          tip={preview?t('restorePreference')+' · '+preview.original:t('restorePreference')}/>}>
        {preview?<input id={field} type="color" data-color={id} value={preview.value} disabled={blocked(field)}
          aria-describedby={pending[field]?field+'-error':undefined} onChange={e=>void updateThemeColor(id,e.target.value)}/>:
          <output id={field}>{custom[id]??'—'}</output>}
      </SettingsRow>)}
    </SettingsGroup>}
  </section>
}
