import { useContentFind } from '../ui/ContentFind'
import { useTabScroll } from '../tabs/tabViewState'
import { configureMarkdownKeys } from './markdownKeys'
import { shortcut,useBindings } from '../settings/keyboard'
import { platformKey } from '../settings/keymap'
import { t } from '../settings/text'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { EditorContent, NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps, useEditor, useEditorState, type Editor } from '@tiptap/react'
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
import { readImage, relativePath } from './ImageView'

const lowlight=createLowlight(common)

/** YAML front matter has no node in the rich view; it rides along untouched before the body. */
export function splitFrontMatter(text:string) {
  const match=/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text)
  return match ? {front:match[0],body:text.slice(match[0].length)} : {front:'',body:text}
}

type Block = {label:string;hint:string;keys:string[];run:(editor:Editor)=>void}
const blocks:Block[]=[
  {get label(){return t('text')},get hint(){return t('plainParagraph')},keys:['texto','paragrafo','p'],run:e=>e.chain().focus().setParagraph().run()},
  {get label(){return t('headingOne')},hint:'#',keys:['h1','titulo','heading'],run:e=>e.chain().focus().setHeading({level:1}).run()},
  {get label(){return t('headingTwo')},hint:'##',keys:['h2','titulo','heading'],run:e=>e.chain().focus().setHeading({level:2}).run()},
  {get label(){return t('headingThree')},hint:'###',keys:['h3','titulo','heading'],run:e=>e.chain().focus().setHeading({level:3}).run()},
  {get label(){return t('list')},hint:'- item',keys:['lista','bullet','ul'],run:e=>e.chain().focus().toggleBulletList().run()},
  {get label(){return t('numberedList')},hint:'1. item',keys:['numerada','ordered','ol'],run:e=>e.chain().focus().toggleOrderedList().run()},
  {get label(){return t('tasks')},hint:'- [ ] item',keys:['tarefas','todo','task','checklist'],run:e=>e.chain().focus().toggleTaskList().run()},
  {get label(){return t('quote')},get hint(){return t('quotePlaceholder')},keys:['citacao','quote','blockquote'],run:e=>e.chain().focus().toggleBlockquote().run()},
  {get label(){return t('codeBlock')},hint:'```',keys:['codigo','code'],run:e=>e.chain().focus().toggleCodeBlock().run()},
  {get label(){return t('table')},hint:'3 × 3',keys:['tabela','table'],run:e=>e.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run()},
  {get label(){return t('divider')},hint:'---',keys:['divisor','linha','hr','separador'],run:e=>e.chain().focus().setHorizontalRule().run()},
]
const fold=(text:string)=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()

function Toolbar({editor}:{editor:Editor}) {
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
  return <div className="md-toolbar" role="toolbar" aria-label={t('formatting')}>
    <select aria-label={t('blockStyle')} value={state.block} onChange={event=>{
      const value=event.target.value
      if(value==='p') chain().setParagraph().run()
      else chain().setHeading({level:Number(value.slice(1)) as 1|2|3}).run()
    }}>
      <option value="p">{t('text')}</option><option value="h1">{t('headingOne')}</option><option value="h2">{t('headingTwo')}</option><option value="h3">{t('headingThree')}</option>
    </select>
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
  </div>
}

/** Images next to the document load through the service; the page itself reaches no file or network address. */
function documentImage(where:{current:{target:Target;path:string}}) {
  return Image.extend({
    addNodeView() {
      return ({node})=>{
        const dom=document.createElement('img')
        let src='', url=''
        const show=(attrs:Record<string,unknown>)=>{
          dom.alt=String(attrs.alt ?? '');dom.title=String(attrs.title ?? '')
          if(attrs.src===src) return
          src=String(attrs.src ?? '')
          if(url) URL.revokeObjectURL(url)
          url=''
          const local=relativePath(where.current.path,src)
          if(!local) {dom.src=src;return}
          dom.removeAttribute('src')
          const wanted=src
          void readImage(where.current.target,local).then(image=>{
            if(wanted===src) {url=image.url;dom.src=url} else URL.revokeObjectURL(image.url)
          }).catch(()=>{dom.title=t('imageUnavailableDetail', local)})
        }
        show(node.attrs)
        return {dom,update(next){if(next.type!==node.type) return false;show(next.attrs);return true},destroy(){if(url) URL.revokeObjectURL(url)}}
      }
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
  return <div contentEditable={false} onMouseDown={event=>event.preventDefault()}>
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

export function markdownExtensions(where:{current:{target:Target;path:string}}){return [
      StarterKit.configure({codeBlock:false,hardBreak:false,trailingNode:false,link:{openOnClick:false,autolink:true,linkOnPaste:true}}),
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

type Slash = {from:number;to:number;query:string;top:number;left:number;index:number}

/** Markdown edited as a rendered document; changes come back as Markdown text. */
export default function MarkdownEditor({value,onChange,target,path,tab,onSelection,onSelectionMenu}:{
  onSelectionMenu?:(point:SelectionAnchor)=>void
  onSelection?:(selection?:{text:string;anchor:()=>SelectionAnchor})=>void;tab:string;value:string;onChange:(text:string)=>void;target:Target;path:string}) {
  useBindings()
  const where=useRef({target,path})
  where.current={target,path}
  const emitted=useRef(value)
  const front=useRef(splitFrontMatter(value).front)
  const latest=useRef(onChange)
  latest.current=onChange
  const [slash,setSlash]=useState<Slash>()
  const slashRef=useRef<Slash|undefined>(undefined)
  slashRef.current=slash
  const query=fold(slash?.query ?? '')
  const matches=slash ? blocks.filter(block=>[...block.keys,...fold(block.label).split(' ')].some(word=>word.startsWith(query))) : []
  const matchesRef=useRef(matches)
  matchesRef.current=matches
  const scroller=useRef<HTMLDivElement>(null)
  const source=useRef<MarkdownSource|undefined>(undefined)

  function choose(editor:Editor,block:Block|undefined) {
    const open=slashRef.current
    setSlash(undefined)
    if(!block || !open) return
    editor.chain().focus().deleteRange({from:open.from,to:open.to}).run()
    block.run(editor)
  }

  const editor=useEditor({
    extensions:markdownExtensions(where),
    content:splitFrontMatter(value).body,
    contentType:'markdown',
    editorProps:{
      attributes:{class:'md-document',spellcheck:'false','aria-label':t('markdownDocument')},
      handleKeyDown(_view,event) {
        const open=slashRef.current
        if(!open) return false
        const list=matchesRef.current
        if(event.key==='ArrowDown' || event.key==='ArrowUp') {
          const step=event.key==='ArrowDown' ? 1 : -1
          setSlash({...open,index:(open.index+step+list.length)%Math.max(list.length,1)})
          return true
        }
        if(event.key==='Enter' || event.key==='Tab') {
          if(!list.length) return false
          event.preventDefault()
          if(instanceRef.current) choose(instanceRef.current,list[open.index] ?? list[0])
          return true
        }
        if(event.key==='Escape') {setSlash(undefined);return true}
        return false
      },
      handleClickOn(_view,_pos,_node,_nodePos,event) {
        // Ctrl+click follows a link, as in VS Code's preview; a plain click places the cursor.
        const anchor=(event.target as HTMLElement).closest('a')
        if(anchor && (event.ctrlKey || event.metaKey)) {window.open(anchor.href,'_blank');return true}
        return false
      },
    },
    onCreate({editor:instance}) {configureMarkdownKeys(instance);source.current=new MarkdownSource(instance,splitFrontMatter(emitted.current).body)},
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
    onTransaction({editor:instance}) {
      const {state}=instance, {$from,empty}=state.selection
      const before=empty && $from.parent.isTextblock && !instance.isActive('codeBlock') ? $from.parent.textBetween(0,$from.parentOffset,undefined,'\ufffc') : ''
      const match=/(?:^|\s)\/([\p{L}\d]*)$/u.exec(before)
      if(!match) {if(slashRef.current) setSlash(undefined);return}
      const from=$from.pos-match[1].length-1, coords=instance.view.coordsAtPos($from.pos), box=scroller.current?.getBoundingClientRect()
      if(!box) return
      const index=slashRef.current?.query===match[1] ? slashRef.current.index : 0
      setSlash({from,to:$from.pos,query:match[1],index,top:coords.bottom-box.top+scroller.current!.scrollTop+4,left:coords.left-box.left})
    },
  },[])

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
  const find=useContentFind(scroller,scroller,!!editor)
  if(!editor) return null
  return <div className="md-editor">
    <Toolbar editor={editor}/>
    {find.bar}
    <div className="md-scroll" ref={scroller} tabIndex={-1}>
      {front.current && <pre className="md-front" title={t('frontMatterCodeModeHint')}>{front.current.trimEnd()}</pre>}
      <DiagramTab.Provider value={tab}>
        <EditorContent editor={editor} onContextMenu={event=>{
          if(!onSelectionMenu || editor.state.selection.empty)return
          event.preventDefault()
          onSelectionMenu({x:event.clientX,y:event.clientY})
        }}/>
      </DiagramTab.Provider>
      {slash && matches.length>0 && <div className="md-slash" role="listbox" aria-label={t('insertBlock')} style={{top:slash.top,left:slash.left}}>
        {matches.map((block,index)=><button type="button" role="option" key={block.label} aria-selected={index===slash.index}
          onMouseDown={event=>{event.preventDefault();choose(editor,block)}}><span>{block.label}</span><small>{block.hint}</small></button>)}
      </div>}
    </div>
  </div>
}
