import {Icon} from '../Icon'
import {languageOf} from '../files/languages'
import {appearance} from '../settings/appearance'
import {profile} from '../settings/profile'
import seti from './seti.json'

const languages:Record<string,string>={tsx:'typescriptreact',jsx:'javascriptreact',docker:'dockerfile',make:'makefile'}
function lookup(table:Record<string,string>,key:string){
  return Object.hasOwn(table,key)?table[key]:undefined
}
function glyphFor(name:string):{fontCharacter:string;fontColor?:string}{
  const theme=appearance().preset.endsWith('light')?seti.light:seti
  const key=name.toLowerCase()
  let id=lookup(theme.fileNames,key)??lookup(seti.fileNames,key)
  for(let dot=key.indexOf('.');!id&&dot!==-1;dot=key.indexOf('.',dot+1)){
    const suffix=key.slice(dot+1)
    id=lookup(theme.fileExtensions,suffix)??lookup(seti.fileExtensions,suffix)
  }
  const lang=languageOf(key)
  const language=languages[lang]??lang
  id??=lookup(theme.languageIds,language)??lookup(seti.languageIds,language)??theme.file
  return seti.iconDefinitions[id as keyof typeof seti.iconDefinitions]
}

export function FileIcon({name,folder=false,expanded=false,preview=false}:{name:string;folder?:boolean;expanded?:boolean;preview?:boolean}){
  if(!preview&&profile().values['workbench.iconTheme']===null)return null
  if(folder)return <Icon name={expanded?'folderOpen':'folder'}/>
  const glyph=glyphFor(name)
  return <span className="file-theme-icon" aria-hidden="true" style={{color:glyph.fontColor,fontFamily:'MiraiFileIcons',fontSize:24}}>
    {String.fromCodePoint(Number.parseInt(glyph.fontCharacter.slice(1),16))}
  </span>
}
