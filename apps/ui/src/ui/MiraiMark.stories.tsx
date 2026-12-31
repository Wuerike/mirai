import {iconFolder, resolveTheme} from '../../../../packages/contracts/src/themes'
import {MiraiMark} from './index'

export default {title:'Ações'}

export function Marca(){
  const icons=import.meta.glob<string>('../../../desktop/packaging/icons/*/mirai.png',{eager:true,query:'?url',import:'default'})
  const folder=iconFolder(resolveTheme(document.documentElement.dataset.theme))
  const image=icons[`../../../desktop/packaging/icons/${folder}/mirai.png`]
  const row={display:'flex',alignItems:'center',gap:'var(--space-6)'}
  return <div className="stack">
    <div style={row}>{[22,30,40,48].map(size=><MiraiMark key={size} size={size}/>)}</div>
    <div style={row}>{[16,24,32,64].map(size=>
      <img key={size} src={image} width={size} height={size} alt=""/>)}</div>
  </div>
}
