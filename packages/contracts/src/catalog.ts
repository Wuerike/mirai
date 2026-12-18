import {accessModes,providerNames} from './protocol.ts'
export const choices:Partial<Record<string,readonly string[]>>={
 'editor.wordWrap':['off','on'],
 'mirai.sessions.defaultAgent':Object.keys(providerNames),
 'mirai.sessions.accessMode':accessModes,
 'mirai.sessions.toolCalls':['collapsed','expanded','hidden']
}
export const defaults={
 'editor.fontFamily':'"JetBrains Mono Variable", ui-monospace, monospace',
 'editor.fontSize':13,'editor.fontLigatures':false,'editor.wordWrap':'off','editor.minimap.enabled':true,
 'terminal.integrated.fontFamily':'monospace','terminal.integrated.fontSize':13,
 'workbench.colorTheme':'dark','workbench.iconTheme':'vs-seti','workbench.colorCustomizations':{},
 'mirai.sessions.defaultAgent':'claude','mirai.sessions.archiveDays':15,
 'mirai.sessions.accessMode':'full-access','mirai.sessions.toolCalls':'collapsed'
}
export type Settings=Record<string,unknown>
export function invalidSetting(values:Settings){
 return Object.keys(values).find(key=>{
  if(!Object.hasOwn(defaults,key))return false
  const v=values[key], fallback=defaults[key as keyof typeof defaults]
  if(key==='workbench.iconTheme')return v!==null&&typeof v!=='string'
  const options=choices[key]
  if(options)return typeof v!=='string'||!options.includes(v)
  if(typeof fallback==='number')return typeof v!=='number'||!Number.isSafeInteger(v)||v<=0
  if(typeof fallback==='object')return !v||Array.isArray(v)||typeof v!=='object'
  return typeof v!==typeof fallback
 })
}
export const labels:Record<string,string>={
 'editor.fontFamily':'Fonte do editor','editor.fontSize':'Tamanho da fonte do editor',
 'editor.fontLigatures':'Ligaduras','editor.wordWrap':'Quebra de linha','editor.minimap.enabled':'Minimapa',
 'terminal.integrated.fontFamily':'Fonte do terminal','terminal.integrated.fontSize':'Tamanho da fonte do terminal'
}
export function findPreferences(search:string){
 const normalize=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 return Object.keys(defaults).filter(key=>normalize(key+' '+(labels[key]??'')).includes(normalize(search.trim())))
}
