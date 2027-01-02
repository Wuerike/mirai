import assert from 'node:assert/strict'

// Move through the row first so actions hidden until hover can be hit.
export async function checkActionHovers(app,wait,actions){
  async function hover(selector){
    const [x,y]=await app.eval(s=>{
      const box=document.querySelector(s).getBoundingClientRect()
      return [box.x+box.width/2,box.y+box.height/2]
    },selector)
    await app.moveAt(x,y)
    await wait(s=>document.querySelector(s)?.matches(':hover'),selector)
  }
  async function checkActionHover(surface,button){
    await hover(surface)
    await hover(button)
    const {forced,background,highlight,outlined}=await app.eval(async (surface,button)=>{
      const row=document.querySelector(surface),action=document.querySelector(button)
      await Promise.all([...row.getAnimations(),...action.getAnimations()].map(animation=>animation.finished))
      const style=getComputedStyle(action)
      return {
        forced:matchMedia('(forced-colors: active)').matches,
        background:getComputedStyle(row).backgroundColor,
        highlight:style.backgroundColor,
        outlined:style.outlineStyle==='solid'&&parseFloat(style.outlineWidth)>=2&&style.outlineColor!==style.backgroundColor,
      }
    },surface,button)
    if(forced){
      assert.ok(outlined,button)
      return
    }
    assert.notEqual(highlight,'rgba(0, 0, 0, 0)',button)
    assert.notEqual(highlight,background,button)
  }
  async function check(){
    for(const [surface,button] of actions)await checkActionHover(surface,button)
  }
  await check()
  await app.emulateForcedColors(true)
  try{
    await wait(()=>matchMedia('(forced-colors: active)').matches)
    await check()
  }finally{
    await app.emulateForcedColors(false)
    await wait(()=>!matchMedia('(forced-colors: active)').matches)
  }
}
