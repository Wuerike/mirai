import {isOfficialTheme} from '../../../../packages/contracts/src/catalog'
import {readConfig} from '../../../../packages/contracts/src/jsonc'

export const themeField='workbench.colorTheme'
export const localeField='mirai.locale'
export const positionField='mirai.activities.openPosition'
const prefix='mirai.colors.'
export function unavailableTheme(text:string){
 const raw=readConfig(text) as Record<string,unknown>
 return Object.hasOwn(raw,themeField)&&!isOfficialTheme(raw[themeField])
}

export function inlineAppearance(field:string,filter?:Set<string>){
 return field!==positionField&&(field===localeField||field===themeField||field.startsWith(prefix))&&
  (!filter||filter.has(field)||field.startsWith(prefix)&&filter.has('mirai.colors'))
}

export function appearanceBlocked(field:string,pending:string[]){
 return pending.some(key=>key===field||key===themeField&&field.startsWith(prefix)||key.startsWith(prefix)&&field===themeField)
}

export function readColorPreview(current:()=>string,fallback:()=>string){
 try{
  const value=current(),original=fallback()
  if(!/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)||!/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(original))return
  return {value:value.slice(0,7),original}
 }catch{return}
}
