import { Select } from '../ui'
import {updateSettings,updateThemeColor,useProfile} from './profile'
import { resolveLocale, supportedLocales } from '@mirai/contracts'
import { useLocale, setLocale, languageName } from './locale'
import { t } from './text'
import {PreferenceRow,SettingsGroup,SettingsRow} from './SettingsRow'
import {ResetAction} from './settingsReset'
import { colorOf, presets,saveAppearance,slots,useAppearance,type Slot,type Preset } from './appearance'

export function Appearance({filter}:{filter?:Set<string>}={}){
  const value=useAppearance()
  const language=useLocale()
  const {values,autosaves}=useProfile()
  const autosave=autosaves.appearance
  const saved=autosave?.phase==='saved'?autosave.field:undefined
  const custom=(values['mirai.colors']??{}) as Partial<Record<Slot,string>>
  function colorDefault(slot:Slot){
    const mapping:Partial<Record<Slot,string>>={background:'editor.background',text:'editor.foreground',accent:'focusBorder',modified:'gitDecoration.modifiedResourceForeground',added:'gitDecoration.addedResourceForeground',deleted:'gitDecoration.deletedResourceForeground'}
    const key=mapping[slot]
    const overrides=values['workbench.colorCustomizations'] as Record<string,string>
    const source=key?overrides?.[key]:undefined
    if(source)return source
    const token=slots[slot][1],style=document.documentElement.style,previous=style.getPropertyValue(token)
    try{style.removeProperty(token);return colorOf(token)}
    finally{if(previous)style.setProperty(token,previous)}
  }
  const show=(key:string)=>!filter||filter.has(key)
  return <section className="appearance-settings">
    {show('mirai.locale')&&<SettingsGroup group="language"><PreferenceRow name="mirai.locale" id="mirai.locale" title={t('language')}><Select id="mirai.locale" data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))} onKeyDown={event=>{if(!event.ctrlKey&&!event.altKey&&!event.metaKey&&(event.key==='Home'||event.key==='End')){event.preventDefault();setLocale(event.key==='Home'?supportedLocales[0]:supportedLocales.at(-1)??'en')}}}>
      {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
    </Select></PreferenceRow></SettingsGroup>}
    {show('mirai.activities.openPosition')&&<SettingsGroup title={t('activities')} group="activities">
      <PreferenceRow name="mirai.activities.openPosition" id="mirai.activities.openPosition">
        <Select id="mirai.activities.openPosition" data-preference="activityPosition" value={String(values['mirai.activities.openPosition'])}
          onChange={event=>void updateSettings({'mirai.activities.openPosition':event.target.value})}>
          <option value="list">{t('openActivityInList')}</option>
          <option value="top">{t('openActivityAtTop')}</option>
        </Select>
      </PreferenceRow>
    </SettingsGroup>}
    {show('workbench.colorTheme')&&<SettingsGroup title={t('theme')} group="theme">
     <PreferenceRow name="workbench.colorTheme" id="workbench.colorTheme" title={t('theme')}>
       <Select id="workbench.colorTheme" data-preference="theme" value={value.preset}
         onChange={event=>saveAppearance({preset:event.target.value as Preset,colors:{}})}>
         {Object.entries(presets).map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}
       </Select>
     </PreferenceRow>
     {saved==='workbench.colorTheme'&&<small className="settings-group-notice" role="status">{t('themeSaved')}</small>}
    </SettingsGroup>}
    {saved&&saved!=='workbench.colorTheme'&&<small role="status">{t('settingsSaved')} · {saved}</small>}
    {(show('mirai.colors')||(Object.keys(slots) as Slot[]).some(slot=>show('mirai.colors.'+slot)))&&<SettingsGroup title={t('colors')} group="colors">
      {(Object.keys(slots) as Slot[]).filter(id=>show('mirai.colors')||show('mirai.colors.'+id)).map(id=><SettingsRow key={id} title={t(slots[id][0])} id={'mirai.colors.'+id} technical={'mirai.colors.'+id} modified={!!custom[id]} actions={<ResetAction keys={['mirai.colors.'+id]} label={t(slots[id][0])} tip={t('restorePreference')+' · '+(custom[id]?colorDefault(id):colorOf(slots[id][1]))}/>}>
        <input id={'mirai.colors.'+id} type="color" data-color={id} value={colorOf(slots[id][1]).slice(0,7)} onChange={e=>updateThemeColor(id,e.target.value)}/>
      </SettingsRow>)}
    </SettingsGroup>}
  </section>
}
