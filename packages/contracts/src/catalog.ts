export const defaults={
 'editor.fontFamily':'"JetBrains Mono Variable", ui-monospace, monospace',
 'editor.fontSize':13,'editor.fontLigatures':false,'editor.wordWrap':'off','editor.minimap.enabled':true,
 'terminal.integrated.fontFamily':'monospace','terminal.integrated.fontSize':13,
 'workbench.colorTheme':'dark','workbench.iconTheme':null,'workbench.colorCustomizations':{},
 'mirai.sessions.defaultAgent':'claude','mirai.sessions.archiveDays':15,
 'mirai.sessions.accessMode':'full-access','mirai.sessions.toolCalls':'collapsed'
}
export type Settings=Record<string,unknown>
export function invalidSetting(values:Settings){
 return Object.keys(values).find(key=>{
  if(!Object.hasOwn(defaults,key))return false
  const v=values[key], fallback=defaults[key as keyof typeof defaults]
  if(key==='workbench.iconTheme')return v!==null&&typeof v!=='string'
  if(key==='editor.wordWrap')return v!=='off'&&v!=='on'
  if(typeof fallback==='number')return typeof v!=='number'||!Number.isSafeInteger(v)||v<=0
  if(typeof fallback==='object')return !v||Array.isArray(v)||typeof v!=='object'
  return typeof v!==typeof fallback
 })
}
