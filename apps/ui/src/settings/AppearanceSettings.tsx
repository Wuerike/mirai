import { resolveLocale } from '@mirai/contracts'
import { useLocale, setLocale, languageName } from './locale'
import { t } from './text'
import { colorOf, presets,saveAppearance,slots,useAppearance,type Slot,type Preset } from './appearance'

export function Appearance(){
  const value=useAppearance()
  const language=useLocale()
  return <section className="field-group">
    <label>{t("Idioma")}<select data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))}>
      {(['en','pt-BR'] as const).map(value=><option key={value} value={value}>{languageName(value)}</option>)}
    </select></label>
    <label>{t('Tema')}<select data-preference="theme" value={value.preset} onChange={e=>saveAppearance({preset:e.target.value as Preset,colors:{}})}>
      {Object.entries(presets).map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}
    </select></label>
    <fieldset className="appearance-colors"><legend>{t('Cores')}</legend>
      {(Object.keys(slots) as Slot[]).map(id=><label key={id}>{t(slots[id][0])}
        <input type="color" data-color={id} value={value.colors[id]??colorOf(slots[id][1])} onChange={e=>saveAppearance({...value,colors:{...value.colors,[id]:e.target.value}})}/>
      </label>)}
    </fieldset>
    <button type="button" disabled={!Object.keys(value.colors).length} onClick={()=>saveAppearance({...value,colors:{}})}>{t('Restaurar cores do tema')}</button>
  </section>
}
