import {isProviderName,providerNames,type ProviderName} from '@mirai/contracts'
import {useLayoutEffect,useRef,useState} from 'react'
import {t} from '../settings/text'

export interface HandoffMessage {sequence:number; role:string; text:string}
type Range = { start:number; end:number }

// The textarea exposes selection offsets in its LF-normalized value.
export function textareaText(value:string){return value.replace(/\r\n?/g,'\n')}

function author(role:string){
  if(isProviderName(role))return providerNames[role]
  if(role==='user')return t("Você")
  if(role==='result')return t("Resultado da sessão adicional")
  return t("Agente")
}

export function HandoffEditor({destination,messages,manual,text,setText,disabled}:{
  destination:ProviderName; messages:HandoffMessage[]; manual:boolean
  text:string; setText:(value:string)=>void; disabled:boolean
}){
  const [selected,setSelected]=useState<number[]>([])
  const [previous,setPrevious]=useState<{text:string;range:Range}>()
  const editor=useRef<HTMLTextAreaElement>(null)
  const nextRange=useRef<Range | undefined>(undefined)
  // Restore the selection after React has written the new textarea value.
  useLayoutEffect(()=>{
    const range=nextRange.current
    if(range&&editor.current){
      editor.current.focus()
      editor.current.setSelectionRange(range.start,range.end)
      nextRange.current=undefined
    }
  })
  function insert(){
    const field=editor.current
    if(!field || !selected.length)return
    const start=field.selectionStart,end=field.selectionEnd
    const excerpt=messages.filter(message=>selected.includes(message.sequence)).map(message=>textareaText(message.text)).join('\n\n')
    const caret=start+excerpt.length
    nextRange.current={start:caret,end:caret}
    setPrevious({text,range:{start,end}})
    setText(text.slice(0,start)+excerpt+text.slice(end))
    setSelected([])
  }
  function undo(){
    if(!previous)return
    nextRange.current=previous.range
    setText(previous.text);setPrevious(undefined)
  }
  return <>
    {manual&&<p>{t("Escreva a passagem ou insira mensagens desta conversa.")}</p>}
    {!!messages.length&&<details open={manual}>
      <summary>{t("Selecionar mensagens")}</summary>
      <div className="handoff-messages">
        {messages.map(message=><label key={message.sequence}>
          <input type="checkbox" checked={selected.includes(message.sequence)} disabled={disabled}
            onChange={e=>setSelected(e.target.checked?[...selected,message.sequence]:selected.filter(id=>id!==message.sequence))}/>
          <span><strong>{author(message.role)}</strong>{message.text}</span>
        </label>)}
      </div>
      <button type="button" disabled={disabled||!selected.length} onClick={insert}>{t("Inserir mensagens")}</button>
    </details>}
    <label>{t("Texto para {0}",providerNames[destination])}<textarea ref={editor} rows={8} value={text} disabled={disabled}
      onChange={e=>{setPrevious(undefined);setText(e.target.value)}}
      onKeyDown={e=>{
        if(previous&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='z'){
          e.preventDefault();undo()
        }
      }}/></label>
    {previous&&<button type="button" className="ghost-button" disabled={disabled} onClick={undo}>{t("Desfazer inserção")}</button>}
  </>
}
