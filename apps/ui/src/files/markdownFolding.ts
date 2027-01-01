import {Extension,type Editor} from '@tiptap/core'
import type {Node} from '@tiptap/pm/model'
import {Plugin,PluginKey,TextSelection} from '@tiptap/pm/state'
import {Decoration,DecorationSet,type EditorView} from '@tiptap/pm/view'
import type {FindDisclosure} from '../contentMatches'
import {t} from '../settings/text'
import {readTabView,writeTabView} from '../tabs/tabViewState'

type Section={pos:number;body:number;end:number;level:number}
type Folds={sections:Section[];closed:Set<number>;decorations:DecorationSet}
const folds=new PluginKey<Folds>('markdownFolds')

// Only sibling blocks belong to a document heading. Quotes and lists stay intact.
function sectionsOf(doc:Node){
  const sections:Section[]=[],parents:Section[]=[]
  doc.forEach((node,pos)=>{
    if(node.type.name!=='heading')return
    const level=Number(node.attrs.level)
    while(parents.length&&parents[parents.length-1].level>=level){
      parents[parents.length-1].end=pos
      parents.pop()
    }
    const section={pos,level,body:pos+node.nodeSize,end:doc.content.size}
    parents.push(section)
    sections.push(section)
  })
  return sections.filter(s=>s.end>s.body)
}

function render(doc:Node,sections:Section[],closed:Set<number>):Folds{
  const items:Decoration[]=[]
  let hiddenUntil=0,index=0
  doc.forEach((node,pos)=>{
    const section=sections[index]
    if(section?.pos===pos)index++
    if(pos<hiddenUntil){
      items.push(Decoration.node(pos,pos+node.nodeSize,{class:'md-fold-hidden'}))
      return
    }
    if(section?.pos!==pos)return
    const expanded=!closed.has(pos)
    if(!expanded)hiddenUntil=section.end
    items.push(Decoration.node(pos,section.body,{class:'md-fold-heading'}))
    items.push(Decoration.widget(section.pos+1,(view,getPos)=>{
      const button=document.createElement('button')
      button.type='button'
      button.className='md-fold-toggle'
      button.setAttribute('aria-expanded',String(expanded))
      button.setAttribute('aria-label',t(expanded?'collapseHeading':'expandHeading',node.textContent))
      button.onmousedown=event=>event.preventDefault()
      button.onclick=event=>{
        event.preventDefault()
        const at=getPos()
        if(at===undefined)return
        const heading=view.state.doc.resolve(at).before()
        toggle(view,heading)
        if(event.detail)view.focus()
      }
      return button
    },{side:-1,marks:[],key:JSON.stringify([expanded,node.textContent]),stopEvent:()=>true,ignoreSelection:true}))
  })
  return {sections,closed,decorations:DecorationSet.create(doc,items)}
}

function change(view:EditorView,closed:Set<number>){
  const {state}=view, {from,to}=state.selection
  const sections=folds.getState(state)?.sections??[]
  const active=document.activeElement
  const heading=active?.closest('.md-fold-heading')
  const origin=heading&&view.dom.contains(heading)&&active?.matches('.md-fold-toggle')
    ?view.posAtDOM(heading,0)-1:undefined
  const tr=state.tr.setMeta(folds,closed)
  // Never leave a caret or selection inside a block that is about to disappear.
  const parent=sections.find(s=>closed.has(s.pos)&&from<s.end&&to>=s.body)
  if(parent)tr.setSelection(TextSelection.create(state.doc,parent.body-1))
  view.dispatch(tr)
  // A changed widget is replaced, and a nested one can disappear altogether.
  if(origin!==undefined){
    const ancestor=sections.find(s=>closed.has(s.pos)&&origin>=s.body&&origin<s.end)
    const node=view.nodeDOM(ancestor?.pos??origin)
    if(node instanceof Element)node.querySelector<HTMLElement>('.md-fold-toggle')?.focus()
  }
}

export function markdownSearch(editor:Editor):FindDisclosure{
  const selector='.md-fold-hidden'
  return {selector,reveal(match){
    if(editor.isDestroyed||!match.startContainer.parentElement?.closest(selector))return
    const current=folds.getState(editor.state)
    if(!current)return
    const pos=editor.view.posAtDOM(match.startContainer,match.startOffset)
    const closed=new Set(current.closed)
    for(const s of current.sections)if(pos>=s.body&&pos<s.end)closed.delete(s.pos)
    if(closed.size!==current.closed.size)change(editor.view,closed)
  }}
}

function toggle(view:EditorView,pos:number){
  const closed=new Set(folds.getState(view.state)?.closed)
  if(!closed.delete(pos))closed.add(pos)
  change(view,closed)
}

export function foldMarkdown(editor:Editor,level:number|'expand'){
  const current=folds.getState(editor.state)
  if(!current)return false
  const closed=new Set<number>()
  if(level!=='expand'){
    for(const section of current.sections){
      if(!level||section.level===level||current.closed.has(section.pos))closed.add(section.pos)
    }
  }
  change(editor.view,closed)
  return true
}

export function markdownFolding(tab:string){
  return Extension.create({
    name:'markdownFolding',
    addProseMirrorPlugins(){
      return [new Plugin<Folds>({
        key:folds,
        state:{
          init(_,state){
            const sections=sectionsOf(state.doc)
            const saved=readTabView<Map<number,string>>(tab,'richFolds')
            const closed=new Set(sections.filter(s=>saved?.get(s.pos)===state.doc.nodeAt(s.pos)?.textContent).map(s=>s.pos))
            return render(state.doc,sections,closed)
          },
          apply(tr,prev){
            const requested=tr.getMeta(folds) as Set<number>|undefined
            if(!tr.docChanged&&!requested&&(!tr.selectionSet||!prev.closed.size))return prev
            const sections=tr.docChanged?sectionsOf(tr.doc):prev.sections
            const closed=requested??new Set<number>()
            if(!requested){
              for(const pos of prev.closed){
                const next=tr.mapping.mapResult(pos)
                if(!next.deleted)closed.add(next.pos)
              }
              for(const s of sections){
                if(tr.selection.to>=s.body&&tr.selection.from<s.end)closed.delete(s.pos)
              }
              if(!tr.docChanged&&closed.size===prev.closed.size)return prev
            }
            return render(tr.doc,sections,closed)
          },
        },
        props:{
          decorations:state=>folds.getState(state)?.decorations,
          // ProseMirror synchronizes the DOM selection before handleKeyDown.
          // A raw keydown can still see the caret position before Home or End.
          handleKeyDown(view,event){
            if(event.isComposing||view.composing||event.target!==view.dom)return false
            const current=folds.getState(view.state)
            if(!current?.closed.size)return false
            const {head,empty}=view.state.selection
            const forward=event.key==='Delete'||event.shiftKey&&event.key==='ArrowDown'
            const backward=event.key==='Backspace'||event.shiftKey&&event.key==='ArrowUp'
            if(!forward&&!backward)return false
            const edge=current.sections.find(s=>current.closed.has(s.pos)&&
              (forward?head===s.body-1:head===s.end+1))
            if(!edge)return false
            // Stop a vertical selection at the fold. Delete or Backspace
            // reveals the adjacent block before it can be joined.
            if(event.key==='Delete'||event.key==='Backspace'){
              if(!empty)return false
              toggle(view,edge.pos)
            }
            return true
          },
          handleDOMEvents:{
            click(view,event){
              const target=event.target
              if(!(target instanceof Element)||target.closest('a,button')||event.shiftKey||event.detail>1||
                event.button!==0||!view.state.selection.empty)return false
              const heading=target.closest('.md-fold-heading')
              if(!heading)return false
              toggle(view,view.posAtDOM(heading,0)-1)
              return true
            },
          },
        },
        view:view=>({destroy(){
          const state=folds.getState(view.state)
          if(state){
            const saved=new Map<number,string>()
            for(const pos of state.closed){
              const node=view.state.doc.nodeAt(pos)
              if(node?.type.name==='heading')saved.set(pos,node.textContent)
            }
            writeTabView(tab,'richFolds',saved)
          }
        }}),
      })]
    },
  })
}
