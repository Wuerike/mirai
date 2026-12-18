import type {LocalTheme} from '@mirai/contracts'
import {Icon} from '../Icon'
import {languageOf} from '../files/languages'
import {appearance,type Preset} from '../settings/appearance'
import {fileIconTheme} from '../settings/themeResolution'
import {fileKind,kindIcons} from './tree'

const languages:Record<string,string>={tsx:'typescriptreact',jsx:'javascriptreact',docker:'dockerfile',make:'makefile'}
export function resolveFileIcon(theme:LocalTheme,preset:Preset,name:string,folder=false,expanded=false){
 const variant=preset==='contrast'?theme.contrastIcons:preset.endsWith('light')?theme.lightIcons:undefined
 const key=name.toLowerCase()
 if(folder){
  if(expanded)return variant?.folderNamesExpanded?.[key]??theme.folderNamesExpanded?.[key]??variant?.folderExpanded??theme.folderExpanded??variant?.folder??theme.folder
  return variant?.folderNames?.[key]??theme.folderNames?.[key]??variant?.folder??theme.folder
 }
 const named=variant?.fileNames?.[key]??theme.fileNames?.[key]
 if(named)return named
 for(let dot=key.indexOf('.');dot!==-1;dot=key.indexOf('.',dot+1)){
  const suffix=key.slice(dot+1)
  const id=variant?.fileExtensions?.[suffix]??theme.fileExtensions?.[suffix]
  if(id)return id
 }
 const lang=languageOf(key)
 const id=languages[lang]??lang
 return variant?.languageIds?.[id]??theme.languageIds?.[id]??variant?.file??theme.file
}

export function FileIcon({name,folder=false,expanded=false}:{name:string;folder?:boolean;expanded?:boolean}){
 const theme=fileIconTheme()
 const id=theme&&resolveFileIcon(theme,appearance().preset,name,folder,expanded)
 if(theme&&id){
  const src=theme.images[id]
  if(src&&theme.usesCurrentColor)return <span aria-hidden="true" className="file-theme-icon" style={{mask:'url("'+src+'") center / contain no-repeat',backgroundColor:'currentColor'}}/>
  if(src)return <img className="file-theme-icon" src={src} width="16" height="16" alt=""/>
  const glyph=theme.glyphs?.[id]
  if(glyph&&theme.iconFont)return <span className="file-theme-icon" aria-hidden="true" style={{color:glyph.color,fontFamily:'MiraiFileIcons',fontSize:16*theme.iconFont.size/100}}>{glyph.character}</span>
 }
 return <Icon name={folder?(expanded?'folderOpen':'folder'):kindIcons[fileKind(name)]}/>
}
