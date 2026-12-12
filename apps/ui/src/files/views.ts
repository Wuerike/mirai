import { t } from '../settings/text'
/** How a file can be shown: Monaco on its text, the rendered Markdown or HTML, an image, or SQL over its rows with DuckDB. */
export type ViewMode = 'rich' | 'preview' | 'image' | 'query' | 'code'

export const viewLabels:Record<ViewMode,string> = {get rich(){return t("Visualizar")},get preview(){return t("Visualizar")},get image(){return t("Imagem")},get query(){return t("Consulta")},get code(){return t("Código")}}

const images:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',
  avif:'image/avif',bmp:'image/bmp',ico:'image/x-icon',svg:'image/svg+xml'}

function extensionOf(path:string) {
  return path.split('/').at(-1)!.toLowerCase().split('.').slice(1).at(-1) ?? ''
}
/** The MIME type of an image the window can draw, or undefined. */
export function imageType(path:string):string|undefined {return images[extensionOf(path)]}

/** The views a file offers, the first being the one it opens in. */
export function viewsOf(path:string):ViewMode[] {
  const extension=extensionOf(path)
  if(['md','markdown','mkd'].includes(extension)) return ['rich','code']
  if(['html','htm','xhtml'].includes(extension)) return ['code','preview']
  if(extension==='svg') return ['image','code']
  if(images[extension]) return ['image']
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
