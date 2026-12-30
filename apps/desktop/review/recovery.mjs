import {setTimeout as delay} from 'node:timers/promises'
import {tabKey} from '@mirai/contracts'
import assert from 'node:assert/strict'

// Walk the actual tab order from the owner. Focusing the actions directly
// bypasses the renderer's global keyboard handler and can hide a Tab trap.
export async function keyboardRecovery(app,selector,toggle='.recovery-layer > button'){
  const action=`${selector} button:first-of-type`
  const focused=s=>app.eval(s=>document.activeElement.matches(s),s)
  for(let i=0;i<30&&!await focused(action);i++)await app.chord('Tab')
  assert.ok(await focused(action),`Tab did not reach ${action}`)
  await reachable(app,`${action}:focus`)
  await app.chord('Tab')
  assert.ok(await focused(`${selector} button:nth-of-type(2)`),'Tab did not reach details')
  await app.chord('Shift+Tab')
  assert.ok(await focused(action),`Shift+Tab did not return to ${action}`)
  await app.key('Escape')
  assert.ok(await focused(`${toggle}[aria-expanded=false]`))
  await app.key('Enter')
  await app.chord('Tab')
  assert.ok(await focused(action),`Tab did not return to ${action}`)
}

// Observe the initial presentation before a snapshot, focus() or scrollIntoView()
// can move a covered control into reach.
export async function reachable(app,selector){
  const result=await app.eval(async selector=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    return [...document.querySelectorAll(selector)].map(el=>{
      const {x,y,width,height}=el.getBoundingClientRect()
      const hit=document.elementFromPoint(x+width/2,y+height/2)
      return width>0&&height>0&&el.contains(hit)&&!el.matches(':disabled')
    })
  },selector)
  assert.ok(result.length&&result.every(Boolean),'Unreachable control '+selector)
}

export function bounds(app,selector){
  return app.eval(s=>document.querySelector(s).getBoundingClientRect().toJSON(),selector)
}

// A focused descendant can be outside the visible part of a scrolling list
// after resizing. Checking its own dimensions alone misses the clipping.
export async function focusedRecovery(app){
  const visible=await app.eval(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    const active=document.activeElement
    const list=active?.closest('.recovery-list')
    if(!list)return false
    const box=active.getBoundingClientRect(),view=list.getBoundingClientRect()
    return box.top>=view.top-1&&box.bottom<=view.bottom+1&&
      active.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
  })
  assert.ok(visible,'Focused recovery action must stay visible and reachable')
}

// Selection is optimistic. A forced restart skips the normal close handshake.
export async function selectedSession(call,target){
  const selected=tabKey({kind:'session',target})
  for(let i=0;i<150;i++){
    if((await call('tabs.read')).selected===selected)return
    await delay(75)
  }
  assert.fail('Session selection did not reach storage before the restart')
}

// Sample the actual intersection, including partial coverage near an edge.
// A control behind a modal, menu or drawer is already unavailable without
// the notice. Only report a hit when removing the layer reveals the control.
export function coveredControls(){
  const layers=[...document.querySelectorAll('.recovery-layer')].filter(l=>l.offsetWidth&&l.checkVisibility({visibilityProperty:true}))
  if(!layers.length)return []
  const failures=[]
  const controls=document.querySelectorAll('button,input,textarea,select,summary,[role=button],[role=tab],[role=radio],[role=combobox],a[href]')
  for(const layer of layers){
    const panel=layer.getBoundingClientRect()
    for(const el of controls){
      if(el.matches(':disabled,[inert] *')||layer.contains(el)||el.closest('dialog')!==layer.closest('dialog'))continue
      const r=el.getBoundingClientRect()
      const left=Math.max(r.left,panel.left,0),right=Math.min(r.right,panel.right,innerWidth)
      const top=Math.max(r.top,panel.top,0),bottom=Math.min(r.bottom,panel.bottom,innerHeight)
      if(right-left<1||bottom-top<1)continue
      const x=(left+right)/2,y=(top+bottom)/2
      const stack=document.elementsFromPoint(x,y)
      if(layer.contains(stack[0])&&el.contains(stack.find(node=>!layer.contains(node))??null)){
        failures.push([el.ariaLabel||el.title||el.innerText.slice(0,45)||el.tagName,Math.round(right-left),Math.round(bottom-top)])
      }
    }
  }
  return failures
}

export async function unobstructed(app,code){
  assert.deepEqual(await app.eval(coveredControls),[],code+' · control covered by recovery')
}

// Resolve transparent and color-mix backgrounds as the browser does.
// This guard covers normal-size text on solid surfaces, not image backdrops.
export async function recoveryContrast(app){
  const samples=await app.eval(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=1
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    function luminance(){
      const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>v/255)
        .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
      return 0.2126*r+0.7152*g+0.0722*b+0.05
    }
    const measured=[]
    for(const node of document.querySelectorAll('.recovery-list :is(p,button,.notice-title,[role=alert],[role=status])')){
      if(!node.innerText.trim()||node.matches(':disabled')||!node.checkVisibility({visibilityProperty:true}))continue
      const backgrounds=[]
      for(let el=node;el;el=el.parentElement)backgrounds.unshift(getComputedStyle(el))
      if(backgrounds.some(style=>style.backgroundImage!=='none'||Number(style.opacity)<1))continue
      ctx.clearRect(0,0,1,1)
      for(const style of backgrounds){
        ctx.fillStyle=style.backgroundColor
        ctx.fillRect(0,0,1,1)
      }
      if(ctx.getImageData(0,0,1,1).data[3]!==255)continue
      const bg=luminance()
      ctx.fillStyle=getComputedStyle(node).color
      ctx.fillRect(0,0,1,1)
      const fg=luminance()
      measured.push(Math.max(bg,fg)/Math.min(bg,fg))
    }
    return measured
  })
  assert.ok(samples.length&&samples.every(ratio=>ratio>=4.5),'Recovery text contrast '+samples.join(', '))
}
