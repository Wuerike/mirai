import {Fragment,useState,type ReactNode} from 'react'
import ReactMarkdown,{defaultUrlTransform} from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {createLowlight,common} from 'lowlight'
import type {Element,Root,RootContent} from 'hast'
import {Icon} from '../Icon'

const highlighter=createLowlight(common)

function marks() {
  function transform(parent:Root|Element) {
    const children:RootContent[]=[]
    for(const child of parent.children){
      if(child.type==='text'){
        let start=0
        for(const match of child.value.matchAll(/==([^=\n]+?)==/g)){
          children.push({type:'text',value:child.value.slice(start,match.index)},{
            type:'element',tagName:'mark',properties:{},children:[{type:'text',value:match[1]}]})
          start=match.index+match[0].length
        }
        children.push({type:'text',value:child.value.slice(start)})
      }else{
        if(child.type==='element' && !['code','pre'].includes(child.tagName))transform(child)
        children.push(child)
      }
    }
    parent.children=children as Element['children']
  }
  return transform
}

function syntax(nodes:RootContent[]):ReactNode {
  return nodes.map((node,index)=>node.type==='text' ? <Fragment key={index}>{node.value}</Fragment> :
    node.type==='element' ? <span key={index} className={(node.properties.className as string[]).join(' ')}>{syntax(node.children)}</span> : null)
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
    <pre><code>{language && highlighter.registered(language)?syntax(highlighter.highlight(language,content).children):content}</code></pre>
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
