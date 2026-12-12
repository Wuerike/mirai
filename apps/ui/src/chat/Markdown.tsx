import { t } from '../settings/text'
import {memo,useMemo,useRef,useState} from 'react'
import {Fragment,jsx,jsxs} from 'react/jsx-runtime'
import {toJsxRuntime} from 'hast-util-to-jsx-runtime'
import ReactMarkdown,{defaultUrlTransform,type Components} from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {createLowlight,common} from 'lowlight'
import type {Element,ElementContent,Root} from 'hast'
import {Icon} from '../Icon'
import {HtmlPreview,Mermaid,useMath} from './RichBlocks'
import { errorText } from '../ui/useAction'

const highlighter=createLowlight(common)

function marks() {
  // Keep delimiter pairs within one inline context. Emphasis and other inline
  // elements between the delimiters retain their own Markdown semantics.
  function transform(parent:Root|Element) {
    for (const child of parent.children) {
      if (child.type==='element' && child.tagName!=='code' && child.tagName!=='pre') transform(child)
    }
    if (parent.type!=='element' || !parent.children.some(child=>child.type==='text' && child.value.includes('=='))) return
    const output:ElementContent[]=[]
    let marked:ElementContent[]|undefined
    for (const child of parent.children) {
      if (child.type!=='text') {
        (marked ?? output).push(child)
        continue
      }
      const pieces=child.value.split('==')
      for (const [index,piece] of pieces.entries()) {
        if (index>0) {
          if (marked===undefined) marked=[]
          else {
            if (marked.length) output.push({type:'element',tagName:'mark',properties:{},children:marked})
            else output.push({type:'text',value:'===='})
            marked=undefined
          }
        }
        if (piece) (marked ?? output).push({type:'text',value:piece})
      }
    }
    if (marked!==undefined) output.push({type:'text',value:'=='},...marked)
    parent.children=output
  }
  return transform
}

type CommandActions={languages:string[];runCommand:(content:string,intent:'review'|'execute')=>Promise<void>}
/** A fenced block; once closed, `mermaid` draws as a diagram and `html` gets "Visualizar". */
function CodeBlock({node,languages,runCommand,open}:CommandActions & {node?:Element;open:boolean}) {
  const [status,setStatus]=useState('')
  const [preview,setPreview]=useState(false)
  const code=node?.children.find(child=>child.type==='element' && child.tagName==='code')
  if(code?.type!=='element')return null
  const content=code.children.map(child=>child.type==='text'?child.value:'').join('').replace(/\n$/,'')
  const language=String(code.properties.className ?? '').replace(/^language-/,'')
  async function copy(){
    try{await navigator.clipboard.writeText(content);setStatus(t("Copiado"))}
    catch(error){setStatus(errorText(error))}
  }
  async function run(intent:'review'|'execute'){
    try{await runCommand(content,intent)}catch(error){setStatus(errorText(error))}
  }
  const html=!open && language.toLowerCase()==='html'
  const view=<div className="code-block"><div className="code-controls"><span>{language}</span>
    {html && <button type="button" className="ghost-button" aria-pressed={preview} onClick={()=>setPreview(!preview)}>{preview ? t("Ver código") : t("Visualizar")}</button>}
    <button className="icon-button" type="button"
    aria-label={t("Copiar")} title={t("Copiar")} onClick={()=>void copy()}><Icon name="copy"/></button>
    {languages.includes(language.toLowerCase()) && <>
      <button type="button" className="icon-button" aria-label={t("Revisar no terminal")} title={t("Revisar no terminal")} onClick={()=>void run('review')}><Icon name="edit"/></button>
      <button type="button" className="icon-button" aria-label={t("Executar no terminal")} title={t("Executar no terminal")} onClick={()=>void run('execute')}><Icon name="play"/></button>
    </>}</div>
    {html && preview ? <HtmlPreview code={content}/> : <pre><code>{language && highlighter.registered(language)?toJsxRuntime(highlighter.highlight(language,content),{Fragment,jsx,jsxs}):content}</code></pre>}
    {status && <span role="status">{status}</span>}</div>
  return !open && language.toLowerCase()==='mermaid' ? <Mermaid code={content} fallback={view}/> : view
}

// Syntax that ties blocks together: reference definitions, footnotes, raw HTML and display math.
const documentWide=/^ {0,3}(?:<[A-Za-z!?/]|\$\$)|\[\^|^[ \t]*(?:>[ \t]*)?\[[^\]]+\]:/m
const fencePattern=/^ {0,3}(`{3,}(?![^`\n]*`)|~{3,})/
// After a blank line these still continue the previous block: indented content or a list item.
const continuation=/^(?:[ \t]|(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$))/

/** Cuts Markdown at blank lines that close every open block, so each piece renders as it would in the whole text; null when it cannot. */
export function splitBlocks(text:string):string[]|null {
  if(text.includes('\r') || documentWide.test(text)) return null
  const blocks:string[]=[]
  let start=0, at=0, fence:string|null=null, blank=false
  for(const line of text.split('\n')) {
    const opener=fencePattern.exec(line)?.[1]
    if(fence!==null) {
      if(opener && opener[0]===fence[0] && opener.length>=fence.length && !line.slice(line.indexOf(opener)+opener.length).trim()) fence=null
    } else if(!line.trim()) blank=true
    else {
      if(blank && at>start && !continuation.test(line)) { blocks.push(text.slice(start,at)); start=at }
      blank=false
      fence=opener ?? null
    }
    at+=line.length+1
  }
  blocks.push(text.slice(start))
  return blocks
}

// While a block still streams, math, diagrams and HTML stay as text and code until it closes.
const Block=memo(function Block({text,components,fresh,open}:{text:string;components:Components;fresh:boolean;open:boolean}) {
  const math=useMath(!open && text.includes('$'))
  return <div className={fresh ? 'md-block fresh' : 'md-block'}><ReactMarkdown remarkPlugins={[remarkGfm,...math?.remark ?? []]} rehypePlugins={[marks,...math?.rehype ?? []]} skipHtml
    urlTransform={url=>/^(?:file:|[a-z]:(?:[\\/]|%5c))/i.test(url) ? url : defaultUrlTransform(url)} components={components}>{text}</ReactMarkdown></div>
})

/** Renders block by block: while the text streams only the last block changes, and new blocks fade in. */
export function Markdown({text,onFile,languages,runCommand,streaming=false}:CommandActions & {text:string;streaming?:boolean;onFile:(href:string)=>Promise<void>}){
  const [failure,setFailure]=useState('')
  const latest=useRef({onFile,runCommand})
  latest.current={onFile,runCommand}
  const components=useMemo(()=>{const forBlock=(open:boolean):Components=>({a:({href,children})=>{
      if(!href)return <span>{children}</span>
      if(/^(?:https?:|mailto:|\/\/)/i.test(href))return <a href={href} target="_blank" rel="noreferrer">{children}</a>
      return <a href={href} onClick={e=>{e.preventDefault();setFailure('');void latest.current.onFile(href).catch(()=>setFailure(t("Arquivo indisponível: ")+href))}}>{children}</a>
    },pre:({node})=><CodeBlock node={node} open={open} languages={languages} runCommand={(content,intent)=>latest.current.runCommand(content,intent)}/>,img:({alt})=><span>{alt}</span>})
    return {closed:forBlock(false),open:forBlock(true)}},[languages])
  // Blocks only grow at the end, so each keeps its start offset as key.
  const blocks:{block:string;start:number}[]=[]
  for(const block of splitBlocks(text) ?? [text]) blocks.push({block,start:(blocks.at(-1)?.start ?? 0)+(blocks.at(-1)?.block.length ?? 0)})
  return <div className="chat-markdown">{blocks.map(({block,start},index)=>{
    const open=streaming && index===blocks.length-1
    return <Block key={start} text={block} components={open ? components.open : components.closed} fresh={streaming} open={open}/>
  })}{failure && <p role="alert">{failure}</p>}</div>
}
