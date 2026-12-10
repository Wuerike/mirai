import {Fragment,useState,type ReactNode} from 'react'
import ReactMarkdown from 'react-markdown'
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

function CodeBlock({node}:{node?:Element}) {
  const [status,setStatus]=useState('')
  const code=node?.children.find(child=>child.type==='element' && child.tagName==='code')
  if(code?.type!=='element')return null
  const content=code.children.map(child=>child.type==='text'?child.value:'').join('').replace(/\n$/,'')
  const language=String(code.properties.className ?? '').replace(/^language-/,'')
  async function copy(){
    try{await navigator.clipboard.writeText(content);setStatus('Copiado')}
    catch(error){setStatus(String(error))}
  }
  return <div className="code-block"><div className="code-controls"><span>{language}</span><button className="icon-button" type="button"
    aria-label="Copiar" title="Copiar" onClick={()=>void copy()}><Icon name="copy"/></button></div>
    <pre><code>{language && highlighter.registered(language)?syntax(highlighter.highlight(language,content).children):content}</code></pre>
    {status && <span role="status">{status}</span>}</div>
}

export function Markdown({text}:{text:string}){
  return <div className="chat-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[marks]} skipHtml
    components={{pre:({node})=><CodeBlock node={node}/>,img:({alt})=><span>{alt}</span>}}>{text}</ReactMarkdown></div>
}
