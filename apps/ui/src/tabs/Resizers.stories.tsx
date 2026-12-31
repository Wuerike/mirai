import {PaneDivider} from './PaneDivider'
import {SidebarResizer, ExplorerResizer} from '../SidebarResizer'
import {useState} from 'react'
import {t} from '../settings/text'
import {locale} from '../settings/locale'

export default {title:'Ações'}

export function Redimensionamento(){
  const [left,setLeft]=useState(400)
  const [right,setRight]=useState(300)
  const spare=732-left-right
  const en=locale()==='en'
  return <div style={{overflowX:'auto'}}>
    <div className="shell with-explorer" style={{width:1236,height:180,'--side-width':left+'px','--explorer-width':right+'px','--panel-gap':'4px'} as React.CSSProperties}>
      <aside className="sidebar"><div className="activity-rail"/><div className="sidebar-panel">{t('activities')} · {left} px</div></aside>
      <SidebarResizer width={left} available={left+spare} resize={setLeft}/>
      <main>{en?'Chat':'Conversa'} · {438+spare} px</main>
      <ExplorerResizer width={right} available={right+spare} resize={setRight}/>
      <aside className="explorer">{en?'Explorer':'Explorador'} · {right} px</aside>
    </div>
  </div>
}

function DividerExample({rows}:{rows:boolean}){
  const [ratio,resize]=useState(.5)
  const [preview,show]=useState<number>()
  const value=preview??ratio
  const tracks='minmax(0,'+value+'fr) 4px minmax(0,'+(1-value)+'fr)'
  const label=locale()==='en'?'Tab':'Aba'
  return <div style={{display:'grid',height:440,background:'var(--rail)',
    gridTemplateColumns:rows?'1fr':tracks,gridTemplateRows:rows?tracks:'1fr'}}>
    <div style={{background:'var(--canvas)'}}>{label} A</div>
    <PaneDivider axis={rows?'rows':'columns'} area={rows?'2 / 1':'1 / 2'} columnLimit={.25}
      ratio={value} preview={show} resize={resize}/>
    <div style={{background:'var(--canvas)'}}>{label} B</div>
  </div>
}

export function Divisores(){
  return <div className="stack"><DividerExample rows={false}/><DividerExample rows/></div>
}
