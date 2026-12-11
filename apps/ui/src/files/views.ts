/** How a file can be shown: Monaco on its text, the rendered Markdown, or SQL over its rows with DuckDB. */
export type ViewMode = 'rich' | 'query' | 'code'

export const viewLabels:Record<ViewMode,string> = {rich:'Visualizar',query:'Consulta',code:'Código'}

/** The views a file offers, the first being the one it opens in. */
export function viewsOf(path:string):ViewMode[] {
  const extension=path.split('/').at(-1)!.toLowerCase().split('.').slice(1).at(-1) ?? ''
  if(['md','markdown','mkd'].includes(extension)) return ['rich','code']
  if(extension==='parquet') return ['query']
  if(['csv','tsv'].includes(extension)) return ['query','code']
  if(['json','jsonl','ndjson'].includes(extension)) return ['code','query']
  return ['code']
}

const chosen=new Map<string,ViewMode>()
/** The view last picked for a file in this window, so switching tabs keeps it. */
export function rememberedView(key:string,path:string) {
  const views=viewsOf(path), last=chosen.get(key)
  return last && views.includes(last) ? last : views[0]
}
export function rememberView(key:string,mode:ViewMode) {chosen.set(key,mode)}
