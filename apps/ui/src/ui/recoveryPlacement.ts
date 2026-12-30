/** Keep feedback in its owning surface, clear of the active control.
 * Translate the overlay only. The workspace and its scroll position stay put. */
export function positionRecovery(layer:HTMLElement,list:HTMLElement){
  const parent=layer.parentElement
  if(!parent)return ()=>{}
  const modal=parent.matches('.dialog')
  const parentIsShell=parent.matches('.shell')
  const surface=parentIsShell?parent.querySelector('main')??parent:parent
  const gap=8
  let dx=0,dy=0,frame=0
  let previousLayout='',naturalWidth=0
  let protectedControl:Element|null=null
  let lastFocus:Element|null=null,lastHeight=0,lastWidth=0,lastContent=0
  function requestPosition(){
    if(!frame)frame=requestAnimationFrame(position)
  }
  const candidates=trackControls(surface,requestPosition)
  function position(){
    frame=0
    if(!layer.getClientRects().length)return
    // Rectangles use viewport pixels. CSS lengths, including translate, are
    // local to the zoomed surface (independent of devicePixelRatio).
    const scale=layer.currentCSSZoom||1
    const active=document.activeElement
    if(active&&!layer.contains(active)){
      protectedControl=surface.contains(active)?active:null
    }
    const bounds=surface.getBoundingClientRect()
    const menu=surface.matches('.model-catalog-menu')
    const adjacent=menu&&bounds.left>(naturalWidth||layer.offsetWidth*scale)+gap*2
    layer.toggleAttribute('data-adjacent',adjacent)
    const header=surface.matches('.agent-panel')?surface.querySelector(':scope > header'):null
    const left=adjacent||modal?gap:Math.max(0,bounds.left)+gap
    const right=adjacent?bounds.left-gap:modal?innerWidth-gap:Math.min(innerWidth,bounds.right)-gap
    const top=modal?gap:Math.max(0,header?.getBoundingClientRect().bottom??bounds.top)+gap
    const bottom=modal?innerHeight-gap:Math.min(innerHeight,bounds.bottom)-gap
    const avoid=protectedControl?.isConnected?editingRect(protectedControl):null
    const controls=obstacles(adjacent?document.body.querySelectorAll(selectors):candidates.read(),layer,top,bottom,left,right)
    const editing=protectedControl?.matches(protectedFields)
    const protect=editing||!active||!layer.contains(active)
    const focus=protect&&avoid&&avoid.height<bottom-top&&avoid.width<=bounds.width?avoid:null
    // In short panels limit the list, never the focused control or its outline.
    let available=bottom-top
    if(focus?.width&&focus.height&&focus.top<bottom&&focus.bottom>top){
      const room=Math.max(bottom-focus.bottom,focus.top-top)-gap
      if(room>=120*scale)available=Math.min(available,room)
    }
    // Prefer an independently scrolling stack to hiding a tab strip,
    // the composer or the active line in an editor behind several notices.
    if(!modal&&!adjacent&&parentIsShell){
      let start=top,end=bottom
      for(const {rect,field} of controls){
        if(rect.height>(bottom-top)/3||!field&&list.children.length<2)continue
        if(rect.width<bounds.width/2&&!(list.children.length>1&&rect.height<48*scale))continue
        if(rect.bottom<top+(bottom-top)*0.36)start=Math.max(start,rect.bottom+gap)
        if(rect.top>bottom-(bottom-top)*0.36)end=Math.min(end,rect.top-gap)
      }
      if(end-start>=120*scale)available=Math.min(available,end-start)
    }
    // A constrained card must not become the reference size for its next
    // measurement. Recompute only when the surrounding controls change.
    const layout=[left,right,top,bottom,available,scale,list.hidden,list.childElementCount,
      ...controls.flatMap(({rect})=>[rect.x,rect.y,rect.width,rect.height])].join(',')
    if(layout!==previousLayout){
      previousLayout=layout
      layer.style.removeProperty('--recovery-width')
      layer.removeAttribute('data-constrained')
    }
    const limit=Math.max(40,Math.floor(available/scale-2))+'px'
    if(!layer.hasAttribute('data-constrained')&&layer.style.getPropertyValue('--recovery-space')!==limit)layer.style.setProperty('--recovery-space',limit)
    let rect=layer.getBoundingClientRect()
    if(!layer.hasAttribute('data-constrained')&&!list.hidden)naturalWidth=rect.width
    let baseX=rect.left-dx*scale,baseY=rect.top-dy*scale
    const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v))
    const x=clamp(modal?bounds.right-rect.width:baseX,left,right-rect.width)
    const y=clamp(modal?bounds.top-rect.height-gap:baseY,top,bottom-rect.height)
    const area={left,right,top,bottom}
    let [nextX,nextY,penalty]=placement(area,rect,x,y,controls,focus,modal?bounds:null)
    if(!list.hidden&&!modal&&!adjacent&&(penalty>0||layer.hasAttribute('data-constrained'))){
      const room=freeSpace(area,controls,focus,Math.min(right-left,naturalWidth),scale)
      if(room){
        layer.setAttribute('data-constrained','')
        layer.style.setProperty('--recovery-width',Math.floor(room.width/scale)+'px')
        layer.style.setProperty('--recovery-space',Math.floor(room.height/scale-2)+'px')
        rect=layer.getBoundingClientRect()
        baseX=rect.left-dx*scale
        baseY=rect.top-dy*scale
        nextX=room.right-rect.width
        nextY=clamp(y,room.top,room.bottom-rect.height)
      }
    }
    dx=(nextX-baseX)/scale
    dy=(nextY-baseY)/scale
    layer.style.translate=dx+'px '+dy+'px'
    // Resizing can clip an action that already had focus. Move only this
    // scrollport, never a document, conversation, dialog or menu behind it.
    const height=list.clientHeight,width=list.clientWidth,content=list.scrollHeight
    const reflow=height!==lastHeight||width!==lastWidth||content!==lastContent
    if(active&&list.contains(active)&&(active!==lastFocus||reflow)){
      const viewport=list.getBoundingClientRect()
      const action=active.getBoundingClientRect()
      const item=active.closest('.notice')?.getBoundingClientRect()
      const target=item&&item.height<=viewport.height?item:action
      const inset=target===action?4:0
      if(target.bottom+inset>viewport.bottom)list.scrollTop+=Math.ceil((target.bottom+inset-viewport.bottom)/scale)
      else if(target.top-inset<viewport.top)list.scrollTop-=Math.ceil((viewport.top-target.top+inset)/scale)
    }
    lastFocus=active
    lastHeight=height
    lastWidth=width
    lastContent=content
  }
  function schedule(event:Event){
    if(event.type==='selectionchange'&&!protectedControl?.matches('[contenteditable=true]'))return
    if(event.type==='scroll'&&event.target instanceof Node&&list.contains(event.target))return
    requestPosition()
  }
  // A retry can replace an action without resizing the panel.
  const mutations=new MutationObserver(changes=>{
    if(changes.some(change=>!list.contains(change.target)&&change.type==='childList'&&
      [...change.addedNodes,...change.removedNodes].some(node=>node instanceof Element&&
        (node.matches(selectors)||node.querySelector(selectors)))))candidates.reset()
    else if(!changes.some(change=>list.contains(change.target)||change.type==='attributes'))return
    requestPosition()
  })
  const options={childList:true,subtree:true,attributeFilter:['disabled','inert','hidden']}
  mutations.observe(surface,options)
  if(parentIsShell)mutations.observe(list,options)
  const resize=new ResizeObserver(position)
  resize.observe(surface)
  resize.observe(layer)
  // Entrance transforms move controls without notifying ResizeObserver.
  surface.addEventListener('animationend',requestPosition)
  surface.addEventListener('animationcancel',requestPosition)
  document.addEventListener('selectionchange',schedule)
  document.addEventListener('focusin',schedule,true)
  document.addEventListener('scroll',schedule,true)
  window.addEventListener('resize',schedule)
  position()
  return ()=>{
    cancelAnimationFrame(frame)
    resize.disconnect()
    mutations.disconnect()
    candidates.reset()
    surface.removeEventListener('animationend',requestPosition)
    surface.removeEventListener('animationcancel',requestPosition)
    document.removeEventListener('selectionchange',schedule)
    document.removeEventListener('focusin',schedule,true)
    document.removeEventListener('scroll',schedule,true)
    window.removeEventListener('resize',schedule)
    layer.style.removeProperty('--recovery-space')
    layer.removeAttribute('data-constrained')
    layer.style.removeProperty('--recovery-width')
    layer.removeAttribute('data-adjacent')
    layer.style.removeProperty('translate')
  }
}

const protectedFields='[data-recovery-protect],input,textarea,select,[contenteditable=true],[role=combobox],.workspace-tabs,.chat-composer,.composer-field,.terminal-review,.dialog-actions'
const actions='button,[role=radio],a[href],[role=button],[role=option],[role=tab],[role=menuitem],summary'
const selectors=protectedFields+','+actions
type Obstacle={rect:DOMRect;field:boolean}
type Bounds=Pick<DOMRect,'top'|'right'|'bottom'|'left'>

// A rich editor can span the entire work area. Protect the selected text
// and the moving end of a long selection instead of displacing feedback
// onto the tabs. A collapsed range can have a zero-width caret.
function editingRect(el:Element){
  if(!el.matches('[contenteditable=true]'))return el.getBoundingClientRect()
  const selection=document.getSelection()
  if(!selection?.rangeCount||!selection.focusNode||!el.contains(selection.focusNode))return null
  const selected=selection.getRangeAt(0).getBoundingClientRect()
  if(selected.width&&selected.height&&selected.height<=innerHeight/3)return selected
  const caret=document.createRange()
  caret.setStart(selection.focusNode,selection.focusOffset)
  caret.collapse(true)
  const rect=caret.getBoundingClientRect()
  return rect.height?new DOMRect(rect.x,rect.y,Math.max(1,rect.width),rect.height):null
}

// A long history can have thousands of links. Read all rectangles on the
// first frame, then track only controls near the viewport. Small panels use
// the direct path. A replaced subtree invalidates even an empty node list.
function trackControls(surface:Element,update:()=>void){
  let observer:IntersectionObserver|undefined
  const near=new Set<Element>()
  function reset(){
    observer?.disconnect()
    observer=undefined
    near.clear()
  }
  function read(){
    if(observer)return near
    const nodes=surface.querySelectorAll(selectors)
    if(nodes.length>256){
      observer=new IntersectionObserver((entries,current)=>{
        if(current!==observer)return
        for(const entry of entries){
          if(entry.isIntersecting)near.add(entry.target)
          else near.delete(entry.target)
        }
        update()
      },{rootMargin:'100% 0px'})
      for(const node of nodes){
        near.add(node)
        observer.observe(node)
      }
    }
    return nodes
  }
  return {read,reset}
}

function obstacles(nodes:Iterable<Element>,layer:HTMLElement,top:number,bottom:number,left:number,right:number){
  const result:Obstacle[]=[]
  const dialog=layer.closest('dialog')
  for(const el of nodes){
    if(layer.contains(el)||el.matches(':disabled,[inert] *')||el.closest('dialog')!==dialog)continue
    const rect=editingRect(el)
    if(!rect)continue
    if(!rect.width||!rect.height||rect.bottom<=top||rect.top>=bottom||rect.right<=left||rect.left>=right)continue
    if(!el.checkVisibility({visibilityProperty:true}))continue
    result.push({rect,field:el.matches(protectedFields)})
    // A selection at the beginning can leave a wide editor's primary
    // click target behind the notice. Keep both available for editing.
    if(el===document.activeElement&&el.matches('[contenteditable=true]')){
      const box=el.getBoundingClientRect()
      result.push({rect:new DOMRect(box.x+box.width/2,box.y+box.height/2,1,1),field:true})
    }
  }
  return result
}

/** Search edges of controls, not every pixel. Prefer the normal anchor when
 * equally safe. On a crowded surface, keep focus and editing ahead of chrome. */
function placement(bounds:Bounds,panel:DOMRect,x:number,y:number,controls:Obstacle[],focus:DOMRect|null,dialog:DOMRect|null){
  const {width,height}=panel
  const {left,top}=bounds
  const endX=bounds.right-width,endY=bounds.bottom-height
  let best=Infinity,bestX=x,bestY=y
  function consider(cx:number,cy:number){
    if(cx<left-1||cx>endX+1||cy<top-1||cy>endY+1)return
    const overlaps=(r:DOMRect)=>r.width&&r.height&&cx<r.right+3&&cx+width>r.left-3&&cy<r.bottom+3&&cy+height>r.top-3
    let score=focus&&overlaps(focus)?1e8:0
    if(dialog&&overlaps(dialog))score+=10000
    for(const {rect:r,field} of controls){
      if(!overlaps(r))continue
      const mx=r.left+r.width/2,my=r.top+r.height/2
      const center=mx>=cx&&mx<=cx+width&&my>=cy&&my<=cy+height
      score+=(field?100:1)*(center?10:0.1)
      if(score>=best)return
    }
    if(score<best){best=score;bestX=cx;bestY=cy}
  }
  consider(x,y)
  if(dialog&&best){
    consider(dialog.right+8,dialog.top)
    consider(dialog.left-width-8,dialog.top)
    consider(x,dialog.bottom+8)
  }
  if(!best)return [bestX,bestY,best]
  const xs=new Set([x,endX,left]),ys=new Set([y,endY,top])
  function edges(r:DOMRect){
    if(xs.size<36){xs.add(r.left-width-4);xs.add(r.right+4)}
    if(ys.size<64){ys.add(r.top-height-4);ys.add(r.bottom+4)}
  }
  if(focus)edges(focus)
  // Bound the search for long lists with hundreds of inline links.
  for(const {rect} of controls){
    if(xs.size>=36&&ys.size>=64)break
    edges(rect)
  }
  for(const cx of xs){
    if(cx<left-1||cx>endX+1)continue
    for(const cy of ys){
      consider(cx,cy)
      if(!best)return [bestX,bestY,best]
    }
  }
  return [bestX,bestY,best]
}

// Inspect horizontal spans bounded by a visible control. Merge the vertical
// intervals in each span to find a free rectangle, including focus outlines.
// The normal layout wins on an uncrowded surface.
function freeSpace(area:Bounds,controls:Obstacle[],focus:DOMRect|null,maxWidth:number,scale:number){
  const gap=4
  const minWidth=Math.min(maxWidth,210*scale)
  const rects=controls.map(control=>control.rect)
  if(focus)rects.push(focus)
  rects.sort((a,b)=>a.top-b.top)
  const starts=new Set([area.left,area.right-maxWidth])
  for(const rect of rects){
    if(starts.size>=48)break
    if(rect.right+gap+minWidth<=area.right)starts.add(rect.right+gap)
  }
  let best:{top:number;bottom:number;right:number;width:number;height:number}|undefined
  let score=0
  for(const left of starts){
    const ends=new Set([Math.min(area.right,left+maxWidth)])
    for(const r of rects){
      if(ends.size>=32)break
      if(r.left-gap>=left+minWidth&&r.left-gap<left+maxWidth)ends.add(r.left-gap)
    }
    for(const right of ends){
      const width=right-left
      let top=area.top
      function consider(bottom:number){
        const height=bottom-top
        if(height<74*scale||width<minWidth)return
        const value=width*Math.min(height,170*scale)
        if(value>score){
          best={top,bottom,right,width,height}
          score=value
        }
      }
      for(const r of rects){
        if(r.right+gap<=left||r.left-gap>=right||r.bottom+gap<=top)continue
        consider(r.top-gap)
        top=Math.max(top,r.bottom+gap)
        if(top>=area.bottom)break
      }
      consider(area.bottom)
    }
  }
  return best
}
