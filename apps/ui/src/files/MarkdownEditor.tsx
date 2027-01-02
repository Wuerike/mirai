import {ModelContext} from './OpenDocument'
import { Select, Toolbar } from '../ui'
import { useContentFind } from '../ContentFind'
import { useTabScroll } from '../tabs/tabViewState'
import {markdownFolding,markdownSearch} from './markdownFolding'
import { configureMarkdownKeys } from './markdownKeys'
import { shortcut,useBindings } from '../settings/keyboard'
import { platformKey } from '../settings/keymap'
import { t } from '../settings/text'
import { createContext, useContext, useId, useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps, Editor, useEditorState, type EditorOptions } from '@tiptap/react'
import { Mermaid } from '../chat/RichBlocks'
import StarterKit from '@tiptap/starter-kit'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import HardBreak from '@tiptap/extension-hard-break'
import Image from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from '@tiptap/markdown'
import { common, createLowlight } from 'lowlight'
import type { SelectionAnchor } from './editorTypes'
import { MarkdownSource } from './markdownSource'
import type { Target } from '@mirai/contracts'
import {relativePath,linkGesture,type OpenLink} from './fileLinks'
import {MarkdownImage} from './MarkdownImage'
import {MarkdownIssue} from './MarkdownIssue'
import {applyBlock,runSlash,slashMatches,slashQuery} from './slashRecovery'
import type {ChainedCommands} from '@tiptap/core'

const lowlight=createLowlight(common)

/** YAML front matter has no node in the rich view; it rides along untouched before the body. */
export function splitFrontMatter(text:string) {
  const match=/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text)
  return match ? {front:match[0],body:text.slice(match[0].length)} : {front:'',body:text}
}

type Block = {label:string;hint:string;keys:string[];build:(chain:ChainedCommands)=>ChainedCommands}
export const blocks:Block[]=[
  {get label(){return t('text')},get hint(){return t('plainParagraph')},keys:['texto','paragrafo','p'],build:c=>c.command(({state,commands})=>state.selection.$from.parent.type.name==='paragraph'||commands.setParagraph())},
  {get label(){return t('headingOne')},hint:'#',keys:['h1','titulo','heading'],build:c=>c.setHeading({level:1})},
  {get label(){return t('headingTwo')},hint:'##',keys:['h2','titulo','heading'],build:c=>c.setHeading({level:2})},
  {get label(){return t('headingThree')},hint:'###',keys:['h3','titulo','heading'],build:c=>c.setHeading({level:3})},
  {get label(){return t('list')},hint:'- item',keys:['lista','bullet','ul'],build:c=>c.toggleBulletList()},
  {get label(){return t('numberedList')},hint:'1. item',keys:['numerada','ordered','ol'],build:c=>c.toggleOrderedList()},
  {get label(){return t('tasks')},hint:'- [ ] item',keys:['tarefas','todo','task','checklist'],build:c=>c.toggleTaskList()},
  {get label(){return t('quote')},get hint(){return t('quotePlaceholder')},keys:['citacao','quote','blockquote'],build:c=>c.toggleBlockquote()},
  {get label(){return t('codeBlock')},hint:'```',keys:['codigo','code'],build:c=>c.toggleCodeBlock()},
  {get label(){return t('table')},hint:'3 × 3',keys:['tabela','table'],build:c=>c.insertTable({rows:3,cols:3,withHeaderRow:true})},
  {get label(){return t('divider')},hint:'---',keys:['divisor','linha','hr','separador'],build:c=>c.setHorizontalRule()},
]

function FormattingToolbar({editor}:{editor:Editor}) {
  const state=useEditorState({editor,selector:({editor:e})=>({
    block:e.isActive('heading',{level:1}) ? 'h1' : e.isActive('heading',{level:2}) ? 'h2' : e.isActive('heading',{level:3}) ? 'h3' : 'p',
    bold:e.isActive('bold'),italic:e.isActive('italic'),strike:e.isActive('strike'),code:e.isActive('code'),link:e.isActive('link'),
    bullet:e.isActive('bulletList'),ordered:e.isActive('orderedList'),task:e.isActive('taskList'),quote:e.isActive('blockquote'),
    codeBlock:e.isActive('codeBlock'),table:e.isActive('table'),
  })})
  const button=(label:string,glyph:string,active:boolean,run:()=>void,shortcut?:string,style?:string)=>
    <button type="button" className={style ? 'md-tool '+style : 'md-tool'} aria-label={label} title={shortcut ? `${label} (${shortcut})` : label} aria-pressed={active}
      onMouseDown={event=>event.preventDefault()} onClick={run}>{glyph}</button>
  function link() {
    if(editor.isActive('link')) {editor.chain().focus().extendMarkRange('link').unsetLink().run();return}
    const href=window.prompt(t('linkAddress'))
    if(href) editor.chain().focus().extendMarkRange('link').setLink({href}).run()
  }
  const chain=()=>editor.chain().focus()
  return <div className="md-toolbar"><Toolbar wrap label={t('formatting')}>
    <Select aria-label={t('blockStyle')} value={state.block} onChange={event=>{
      const value=event.target.value
      if(value==='p') chain().setParagraph().run()
      else chain().setHeading({level:Number(value.slice(1)) as 1|2|3}).run()
    }}>
      <option value="p">{t('text')}</option><option value="h1">{t('headingOne')}</option><option value="h2">{t('headingTwo')}</option><option value="h3">{t('headingThree')}</option>
    </Select>
    <span className="md-tool-gap"/>
    {button(t('bold'),'B',state.bold,()=>chain().toggleBold().run(),shortcut('markdown:bold.'+platformKey('Mod+B'),'Mod+B'))}
    {button(t('italic'),'I',state.italic,()=>chain().toggleItalic().run(),shortcut('markdown:italic.'+platformKey('Mod+I'),'Mod+I'),'md-italic')}
    {button(t('strikethrough'),'S',state.strike,()=>chain().toggleStrike().run(),shortcut('markdown:strike.'+platformKey('Mod+Shift+S'),'Mod+Shift+S'),'md-strike')}
    {button(t('code'),'</>',state.code,()=>chain().toggleCode().run(),shortcut('markdown:code.'+platformKey('Mod+E'),'Mod+E'),'md-code')}
    {button('Link','🔗',state.link,link)}
    <span className="md-tool-gap"/>
    {button(t('list'),'•',state.bullet,()=>chain().toggleBulletList().run(),shortcut('markdown:bulletList.'+platformKey('Mod+Shift+8'),'Mod+Shift+8'))}
    {button(t('numberedList'),'1.',state.ordered,()=>chain().toggleOrderedList().run(),shortcut('markdown:orderedList.'+platformKey('Mod+Shift+7'),'Mod+Shift+7'))}
    {button(t('tasks'),'☐',state.task,()=>chain().toggleTaskList().run(),shortcut('markdown:taskList.'+platformKey('Mod+Shift+9'),'Mod+Shift+9'))}
    {button(t('quote'),'❝',state.quote,()=>chain().toggleBlockquote().run(),shortcut('markdown:blockquote.'+platformKey('Mod+Shift+B'),'Mod+Shift+B'))}
    {button(t('codeBlock'),'{ }',state.codeBlock,()=>chain().toggleCodeBlock().run(),shortcut('markdown:codeBlock.'+platformKey('Mod+Alt+C'),'Mod+Alt+C'))}
    {button(t('table'),'▦',state.table,()=>chain().insertTable({rows:3,cols:3,withHeaderRow:true}).run())}
    {button(t('divider'),'―',false,()=>chain().setHorizontalRule().run())}
    {state.table && <>
      <span className="md-tool-gap"/>
      {button(t('rowBelow'),'+≡',false,()=>chain().addRowAfter().run())}
      {button(t('columnToTheRight'),'+⫴',false,()=>chain().addColumnAfter().run())}
      {button(t('deleteRow'),'−≡',false,()=>chain().deleteRow().run())}
      {button(t('deleteColumn'),'−⫴',false,()=>chain().deleteColumn().run())}
      {button(t('deleteTable'),'✕▦',false,()=>chain().deleteTable().run())}
    </>}
  </Toolbar></div>
}

/** Images next to the document load through the service; the page itself reaches no file or network address. */
type Location={target:Target;path:string;source?:()=>void}
function documentImage(where:{current:Location}){
  return Image.extend({
    addNodeView(){
      return ReactNodeViewRenderer(({node})=>{
        const {path,target,source}=where.current
        const {src,alt,title}=node.attrs
        const local=typeof src==='string'?relativePath(path,src):undefined
        return <NodeViewWrapper className="md-image" contentEditable={false}>
          <MarkdownImage key={String(src)} target={target} path={local} source={()=>source?.()}
            alt={String(alt??'')} title={String(title??'')}/>
        </NodeViewWrapper>
      })
    },
  })
}

const DiagramTab=createContext('')

function DiagramPreview({editor,node,getPos}:NodeViewProps) {
  const tab=useContext(DiagramTab)
  const editing=useEditorState({editor,selector:({editor})=>
    editor.isFocused && editor.state.selection.$head.parent===node
  })
  if(editing) return null
  function edit() {
    const pos=getPos()
    if(pos!==undefined) editor.chain().setTextSelection(pos+1).focus().run()
  }
  return <div contentEditable={false}>
    <Mermaid code={node.textContent} fallback={<div className="mermaid-loading" aria-busy="true">{t('loading')}</div>}
      documentBlock={{tab,pos:getPos()}} onEdit={edit}/>
  </div>
}

function DocumentCodeBlock(props:NodeViewProps) {
  const language=props.node.attrs.language
  return <NodeViewWrapper className="md-code-block">
    {language?.toLowerCase()==='mermaid' && <DiagramPreview {...props}/>}
    <pre><NodeViewContent<"code"> as="code" className={language ? 'language-'+language : undefined} style={{whiteSpace:'inherit'}}/></pre>
  </NodeViewWrapper>
}

export function markdownExtensions(where:{current:Location}){return [
      StarterKit.configure({codeBlock:false,hardBreak:false,trailingNode:false,link:{
        openOnClick:false,autolink:true,linkOnPaste:true,HTMLAttributes:{tabindex:'0'},
      }}),
      // A soft line break typed over stays a newline in the text, not a hard break ("  " at the end of the line).
      HardBreak.extend({linebreakReplacement:false}),
      CodeBlockLowlight.extend({
        addNodeView:()=>ReactNodeViewRenderer(DocumentCodeBlock,{contentDOMElementTag:'span'}),
      }).configure({lowlight,defaultLanguage:null}),
      TaskList,TaskItem.configure({nested:true}),
      TableKit.configure({table:{resizable:false}}),
      documentImage(where),
      Markdown.configure({indentation:{style:'space',size:2}}),
    ]}

type Slash = {doc:Editor['state']['doc'];from:number;to:number;query:string;top:number;left:number;index:number;height:number}
type Failure={cause:'unknown'|'treeItemChanged'|'unconfirmed';open?:Slash}
const choices=(query:string)=>blocks.filter(block=>slashMatches(query,block.keys,block.label))

export type MarkdownModel={editor:Editor;value:string;where:{current:Location}}

// Keep ProseMirror's document, selection and history. Recreate just the view
// and its DOM handlers when the tab returns to the foreground.
function useMarkdownDocument(value:{current:string},where:{current:Location},tab:string,options:Pick<EditorOptions,
  'editorProps'|'onTransaction'|'onSelectionUpdate'|'onUpdate'|'onBlur'>){
  const buffer=useContext(ModelContext)
  const [editor,setEditor]=useState<Editor>()
  const handlers=useRef(options)
  handlers.current=options
  useLayoutEffect(()=>{
    const cached=buffer?.markdown
    const reuse=cached&&cached.value===value.current
    if(cached&&!reuse)cached.editor.destroy()
    const instance=reuse?cached.editor:new Editor({
      element:null,extensions:[...markdownExtensions(where),markdownFolding(tab)],
      content:splitFrontMatter(value.current).body,contentType:'markdown',
    })
    const location=reuse?cached.where:where
    location.current=where.current
    instance.setOptions({editorProps:handlers.current.editorProps})
    instance.mount(document.createElement('div'))
    if(!reuse)configureMarkdownKeys(instance)
    const update:EditorOptions['onUpdate']=event=>handlers.current.onUpdate(event)
    const selection:EditorOptions['onSelectionUpdate']=event=>handlers.current.onSelectionUpdate(event)
    const transaction:EditorOptions['onTransaction']=event=>handlers.current.onTransaction(event)
    const blur:EditorOptions['onBlur']=event=>handlers.current.onBlur(event)
    instance.on('update',update).on('selectionUpdate',selection).on('transaction',transaction).on('blur',blur)
    setEditor(instance)
    return ()=>{
      instance.off('update',update).off('selectionUpdate',selection).off('transaction',transaction).off('blur',blur)
      if(!buffer){instance.destroy();return}
      instance.unmount()
      instance.setOptions({element:null,editorProps:{}})
      // Drop callbacks into the previous panel while the document is inactive.
      location.current={path:location.current.path,target:location.current.target}
      buffer.markdown={editor:instance,value:value.current,where:location}
    }
  },[buffer,tab,value,where])
  return editor
}

/** Markdown edited as a rendered document; changes come back as Markdown text. */
export default function MarkdownEditor({value,onChange,target,path,tab,onSelection,onSelectionMenu,openSource,openFile}:{
  openFile:OpenLink
  openSource:()=>void
  onSelectionMenu?:(point:SelectionAnchor)=>void
  onSelection?:(selection?:{text:string;anchor:()=>SelectionAnchor})=>void;tab:string;value:string;onChange:(text:string)=>void;target:Target;path:string}) {
  useBindings()
  const where=useRef({target,path,source:openSource,openFile})
  where.current={target,path,source:openSource,openFile}
  function openHref(href:string,background:boolean){
    const local=relativePath(where.current.path,href)
    if(local)where.current.openFile(local,background)
    else if(/^https?:\/\//i.test(href))window.open(href,'_blank','noopener')
  }
  const [activate]=useState(()=>linkGesture(openHref))
  function follow(event:MouseEvent){
    const anchor=event.target instanceof Element?event.target.closest('a'):null
    return activate(event,anchor?.getAttribute('href')??undefined,window.getSelection()?.isCollapsed===false)
  }
  const emitted=useRef(value)
  const front=useRef(splitFrontMatter(value).front)
  const latest=useRef(onChange)
  latest.current=onChange
  const listId=useId()
  const [slash,setSlash]=useState<Slash>()
  const [failure,report]=useState<Failure>()
  const slashRef=useRef<Slash|undefined>(undefined)
  const paused=useRef<Editor['state']['doc']|undefined>(undefined)
  const matches=slash?choices(slash.query):[]
  const scroller=useRef<HTMLDivElement>(null)
  const source=useRef<MarkdownSource|undefined>(undefined)
  const list=useRef<HTMLDivElement>(null)
  function display(next?:Slash){
    slashRef.current=next
    setSlash(next)
  }
  function refresh(instance:Editor,preferred?:number){
    const {state}=instance, {$from,empty}=state.selection
    if(paused.current===state.doc)return
    if(paused.current){paused.current=undefined;report(undefined)}
    const before=empty&&$from.parent.isTextblock&&!instance.isActive('codeBlock')?
      $from.parent.textBetween(0,$from.parentOffset,undefined,'\ufffc'):''
    const query=slashQuery(before)
    const scroll=scroller.current
    if(query===undefined||!choices(query).length||!scroll){
      if(slashRef.current)display()
      return
    }
    try{
      const coords=instance.view.coordsAtPos($from.pos),box=scroll.getBoundingClientRect()
      const below=box.bottom-coords.bottom-8,above=coords.top-box.top-8
      const flip=below<180&&above>below
      const height=Math.max(40,Math.min(320,flip?above:below))
      const index=preferred??(slashRef.current?.query===query?slashRef.current.index:0)
      display({doc:state.doc,from:$from.pos-query.length-1,to:$from.pos,query,index,height,
        top:(flip?coords.top-height-4:coords.bottom+4)-box.top+scroll.scrollTop,
        left:Math.max(0,Math.min(scroll.clientWidth-240,coords.left-box.left))})
    }catch{
      paused.current=state.doc
      display()
      report({cause:'unknown'})
    }
  }
  function choose(instance:Editor,block:Block|undefined,open:Slash){
    if(!block)return
    display()
    const result=runSlash(()=>{
      const {doc,selection:{from,to}}=instance.state
      return {doc,from,to,token:doc===open.doc?doc.textBetween(open.from,open.to):''}
    },open,()=>applyBlock(instance,open,block.build))
    if(result==='applied')return
    paused.current=instance.state.doc
    report({cause:result==='failed'?'unknown':result==='changed'?'treeItemChanged':'unconfirmed',open})
  }
  function recover(instance:Editor,problem:Failure){
    const {open,cause}=problem
    const {doc,selection}=instance.state
    report(undefined)
    instance.view.focus()
    if(cause!=='unknown')return
    if(open&&(doc!==open.doc||!selection.empty||selection.from!==open.to)){
      report({cause:'treeItemChanged'})
      return
    }
    paused.current=undefined
    refresh(instance,open?.index)
  }

  const editor=useMarkdownDocument(emitted,where,tab,{
    editorProps:{
      attributes:{class:'md-document',spellcheck:'false','aria-label':t('markdownDocument')},
      handleKeyDown(_view,event) {
        const open=slashRef.current
        if(!open||event.isComposing||_view.composing)return false
        const list=choices(open.query)
        if(!list.length)return false
        if(event.key==='ArrowDown' || event.key==='ArrowUp') {
          const step=event.key==='ArrowDown' ? 1 : -1
          display({...open,index:(open.index+step+list.length)%Math.max(list.length,1)})
          return true
        }
        if(event.key==='Enter' || event.key==='Tab') {
          if(!list.length) return false
          event.preventDefault()
          if(instanceRef.current) choose(instanceRef.current,list[open.index] ?? list[0],open)
          return true
        }
        if(event.key==='Escape') {paused.current=open.doc;display();return true}
        return false
      },
      handleDOMEvents:{
        keydown:(_view,event)=>{
          if(event.key!=='Enter'||event.isComposing||!(event.target instanceof HTMLAnchorElement))return false
          event.preventDefault()
          const href=event.target.getAttribute('href')
          if(href&&!event.repeat)openHref(href,false)
          return true
        },
        mousedown:(_view,event)=>follow(event),
        click:(_view,event)=>follow(event),
        auxclick:(_view,event)=>follow(event),
      },
    },
    onUpdate({editor:instance,transaction}) {
      if(!transaction.docChanged || !source.current) return
      emitted.current=front.current+source.current.serialize(instance)
      latest.current(emitted.current)
    },
    onSelectionUpdate({editor:instance}) {
      const {from,to,head,anchor}=instance.state.selection
      const text=instance.state.doc.textBetween(from,to,'\n')
      onSelection?.(text ? {text,anchor:()=>{
        const backward=head<anchor
        const rect=instance.view.coordsAtPos(head,backward ? 1 : -1)
        return {x:rect.left,y:rect.bottom,top:rect.top,backward}
      }} : undefined)
    },
    onTransaction({editor:instance}) { refresh(instance) },
    onBlur(){if(slashRef.current)display()},
  })
  useLayoutEffect(()=>{
    if(editor)source.current=new MarkdownSource(editor,splitFrontMatter(emitted.current).body)
  },[editor])

  useLayoutEffect(()=>{
    if(!editor||!slash||!list.current)return
    const selected=list.current.querySelector<HTMLElement>('[aria-selected=true]')
    const node=editor.view.dom
    node.setAttribute('aria-controls',listId)
    if(selected){
      node.setAttribute('aria-activedescendant',selected.id)
      const panel=list.current
      if(selected.offsetTop<panel.scrollTop)panel.scrollTop=selected.offsetTop
      if(selected.offsetTop+selected.offsetHeight>panel.scrollTop+panel.clientHeight)
        panel.scrollTop=selected.offsetTop+selected.offsetHeight-panel.clientHeight
    }
    return ()=>{
      node.removeAttribute('aria-controls')
      node.removeAttribute('aria-activedescendant')
    }
  },[editor,slash,listId])
  const instanceRef=useRef(editor)
  instanceRef.current=editor

  useEffect(()=>{
    // The text changed elsewhere, such as an agent's edit reloaded from disk.
    if(!editor || value===emitted.current) return
    emitted.current=value
    const parts=splitFrontMatter(value)
    front.current=parts.front
    editor.commands.setContent(parts.body,{contentType:'markdown',emitUpdate:false})
    source.current=new MarkdownSource(editor,parts.body)
  },[editor,value])

  useTabScroll(scroller,tab,'rich',!!editor)
  const search=useMemo(()=>editor?markdownSearch(editor):undefined,[editor])
  const find=useContentFind(scroller,scroller,!!editor,true,search)
  if(!editor) return null
  return <div className="md-editor">
    <FormattingToolbar editor={editor}/>
    {find.bar}
    {failure&&<MarkdownIssue operation="markdown.block" cause={failure.cause} source={openSource} recover={()=>recover(editor,failure)}/>}
    <div className="md-scroll" ref={scroller} tabIndex={-1}>
      {front.current && <pre className="md-front" title={t('frontMatterCodeModeHint')}>{front.current.trimEnd()}</pre>}
      <DiagramTab.Provider value={tab}>
        <EditorContent editor={editor} onContextMenu={event=>{
          if(!onSelectionMenu || editor.state.selection.empty)return
          event.preventDefault()
          onSelectionMenu({x:event.clientX,y:event.clientY})
        }}/>
      </DiagramTab.Provider>
      {slash && matches.length>0 && <div ref={list} id={listId} className="md-slash" role="listbox" aria-label={t('insertBlock')} style={{top:slash.top,left:slash.left,maxHeight:slash.height,maxWidth:'100%'}}>
        {matches.map((block,index)=><button type="button" role="option" tabIndex={-1} id={listId+block.keys[0]} key={block.label} aria-selected={index===slash.index}
          onMouseDown={event=>{event.preventDefault();if(event.button===0)choose(editor,block,slash)}} onClick={event=>{if(!event.detail)choose(editor,block,slash)}}><span>{block.label}</span><small>{block.hint}</small></button>)}
      </div>}
    </div>
  </div>
}
