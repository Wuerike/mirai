import {useState} from 'react'
import {Fragment,jsx,jsxs} from 'react/jsx-runtime'
import {toJsxRuntime} from 'hast-util-to-jsx-runtime'
import ReactMarkdown,{defaultUrlTransform} from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {createLowlight,common} from 'lowlight'
import type {Element,ElementContent,Root} from 'hast'
import {Icon} from '../Icon'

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
function CodeBlock({node,languages,runCommand}:CommandActions & {node?:Element}) {
  const [status,setStatus]=useState('')
  const code=node?.children.find(child=>child.type==='element' && child.tagName==='code')
  if(code?.type!=='element')return null
  const content=code.children.map(child=>child.type==='text'?child.value:'').join('').replace(/\n$/,'')
  const language=String(code.properties.className ?? '').replace(/^language-/,'')
  async function copy(){
    try{await navigator.clipboard.writeText(content);setStatus('Copiado')}
    catch(error){setStatus(String(error))}
  }
  async function run(intent:'review'|'execute'){
    try{await runCommand(content,intent)}catch(error){setStatus(String(error))}
  }
  return <div className="code-block"><div className="code-controls"><span>{language}</span><button className="icon-button" type="button"
    aria-label="Copiar" title="Copiar" onClick={()=>void copy()}><Icon name="copy"/></button>
    {languages.includes(language.toLowerCase()) && <>
      <button type="button" className="icon-button" aria-label="Revisar no terminal" title="Revisar no terminal" onClick={()=>void run('review')}><Icon name="edit"/></button>
      <button type="button" className="icon-button" aria-label="Executar no terminal" title="Executar no terminal" onClick={()=>void run('execute')}><Icon name="play"/></button>
    </>}</div>
    <pre><code>{language && highlighter.registered(language)?toJsxRuntime(highlighter.highlight(language,content),{Fragment,jsx,jsxs}):content}</code></pre>
    {status && <span role="status">{status}</span>}</div>
}

export function Markdown({text,onFile,languages,runCommand}:CommandActions & {text:string;onFile:(href:string)=>Promise<void>}){
  const [failure,setFailure]=useState('')
  return <div className="chat-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[marks]} skipHtml
    urlTransform={url=>/^(?:file:|[a-z]:(?:[\\/]|%5c))/i.test(url) ? url : defaultUrlTransform(url)}
    components={{a:({href,children})=>{
      if(!href)return <span>{children}</span>
      if(/^(?:https?:|mailto:|\/\/)/i.test(href))return <a href={href} target="_blank" rel="noreferrer">{children}</a>
      return <a href={href} onClick={e=>{e.preventDefault();setFailure('');void onFile(href).catch(()=>setFailure('Arquivo indisponível: '+href))}}>{children}</a>
    },pre:({node})=><CodeBlock node={node} languages={languages} runCommand={runCommand}/>,img:({alt})=><span>{alt}</span>}}>{text}</ReactMarkdown>{failure && <p role="alert">{failure}</p>}</div>
}
