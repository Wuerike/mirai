// Runs in the renderer. Locate each nonspace glyph of the message, or just the
// newly echoed PTY character. Geometry identifies pixels; it never stops the clock.
function armProbe({selector,text,echo,key}){
  const name='mirai-frame-reference'
  const style=document.createElement('style')
  style.textContent='::highlight('+name+'){color:transparent;text-shadow:none}'
  document.head.append(style)
  let start,observer,publish,ranges,animation
  const positions=[]
  function boxes(){
    return ranges.map(range=>{
      const r=range.getBoundingClientRect()
      return [r.left,r.top,r.right,r.bottom]
    })
  }
  function follow(){
    const current=boxes()
    if(JSON.stringify(current)!==JSON.stringify(positions.at(-1)?.boxes)){
      positions.push({time:performance.timeOrigin+performance.now(),boxes:current})
    }
    animation=requestAnimationFrame(follow)
  }
  const ready=new Promise(resolve=>{publish=resolve})
  function locate(){
    const element=Array.from(document.querySelectorAll(selector)).find(el=>el.textContent.includes(text))
    if(!element)return
    const begin=element.textContent.indexOf(text)
    const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT)
    const glyphs=[]
    let offset=0
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      for(let i=Math.max(0,begin-offset);i<node.length&&offset+i<begin+text.length;i++){
        if(/\s/.test(node.data[i]) || (echo&&offset+i!==begin+text.length-1))continue
        const range=new Range()
        range.setStart(node,i);range.setEnd(node,i+1)
        glyphs.push(range)
      }
      offset+=node.length
    }
    if(!glyphs.length)return
    ranges=glyphs;observer.disconnect();follow()
    publish({start,located:performance.timeOrigin+performance.now()})
  }
  function onKey(event){
    if(event.key!==key)return
    document.removeEventListener('keydown',onKey,true)
    start=performance.timeOrigin+performance.now()
    observer=new MutationObserver(locate)
    observer.observe(document.body,{childList:true,subtree:true,characterData:true})
    locate()
  }
  document.addEventListener('keydown',onKey,true)
  window.miraiPaintProbe={ready,positions,async reference(hidden){
    if(hidden){cancelAnimationFrame(animation);CSS.highlights.set(name,new Highlight(...ranges))}
    else CSS.highlights.delete(name)
    // Schedule the reference readback after Chromium has had a rendering opportunity.
    // These callbacks are outside the measured interval.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    return {width:innerWidth,height:innerHeight,boxes:boxes()}
  },close(){
    document.removeEventListener('keydown',onKey,true)
    observer?.disconnect();cancelAnimationFrame(animation);CSS.highlights.delete(name);style.remove();publish(null)
    delete window.miraiPaintProbe
  }}
}

function bitmap(image){
  const size=image.getSize(),bytes=image.toBitmap()
  const scale=Math.sqrt(bytes.length/(4*size.width*size.height))
  const width=Math.round(size.width*scale),height=Math.round(size.height*scale)
  if(width*height*4!==bytes.length)throw Error('Unexpected compositor bitmap dimensions')
  return {bytes,width,height}
}

const difference=(a,b,i,j=i)=>Math.max(Math.abs(a[i]-b[j]),Math.abs(a[i+1]-b[j+1]),Math.abs(a[i+2]-b[j+2]))

// Pixels must disappear when the text alone is made transparent and return
// when it is restored. A solid cover, transparent text or empty cell produces no mask.
function glyphMasks(normal,hidden,restored,{width,height,boxes}){
  if([hidden,restored].some(frame=>frame.width!==normal.width||frame.height!==normal.height))return []
  return boxes.map(([left,top,right,bottom])=>{
    const offsets=[]
    if(left<0||top<0||right>width||bottom>height)return offsets
    const x0=Math.floor(left*normal.width/width),x1=Math.ceil(right*normal.width/width)
    const y0=Math.floor(top*normal.height/height),y1=Math.ceil(bottom*normal.height/height)
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const i=4*(y*normal.width+x)
      if(difference(normal.bytes,hidden.bytes,i)>=32 && difference(normal.bytes,restored.bytes,i)<=4)offsets.push(i)
    }
    return offsets
  })
}

async function measurePaint(contents,press,{selector,text,key,echo=false,timeout=8000}){
  await contents.executeJavaScript('('+armProbe.toString()+')('+JSON.stringify({selector,text,echo,key})+')')
  let target,droppedUntil=0,timer,original=true,closed=false,stage='keydown'
  const frames=[]
  function paint(_event,_dirty,image){
    // The two monotonic performance clocks are compared on their common Unix epoch.
    // Timestamp delivery before inspecting or copying the unmodified compositor bitmap.
    const time=performance.timeOrigin+performance.now()
    if(original){
      frames.push({time,image})
      // A cold send can take seconds before the DOM text exists. Discard only
      // that pre-text history; reject below if we lost a possible painted frame.
      if(frames.length>12)droppedUntil=frames.shift().time
    }
  }
  contents.on('paint',paint)
  const missing=()=>Error('No painted glyphs for '+text+' (located='+!!target+', frames='+frames.length+')')
  async function measure(){
    await press(key)
    stage='locating text'
    target=await contents.executeJavaScript('window.miraiPaintProbe.ready')
    if(!target)throw missing()
    const reference=async hidden=>{
      if(closed)throw missing()
      stage=hidden?'hiding reference glyphs':'reading native glyphs'
      const layout=await contents.executeJavaScript('window.miraiPaintProbe.reference('+hidden+')')
      if(closed)throw missing()
      stage='compositor readback'
      const frame=bitmap(await contents.capturePage(undefined,{stayHidden:true}))
      return {layout,frame}
    }
    const normal=await reference(false)
    original=false
    const positions=await contents.executeJavaScript('window.miraiPaintProbe.positions')
    const hidden=await reference(true),restored=await reference(false)
    if(JSON.stringify(normal.layout)!==JSON.stringify(hidden.layout)||JSON.stringify(normal.layout)!==JSON.stringify(restored.layout))
      throw Error('Glyph geometry changed during reference capture: '+text)
    const masks=glyphMasks(normal.frame,hidden.frame,restored.frame,normal.layout)
    if(!masks.length||masks.some(offsets=>offsets.length<2))throw missing()
    if(droppedUntil>=target.located)throw Error('Lost a possible painted frame: '+text)
    // A history scroll may move the text between its first paint and our reference.
    // Test its observed viewport positions in each original bitmap, in delivery order.
    const {width,height,boxes}=normal.layout
    const locations=positions.filter(pos=>pos.boxes.every(r=>r[0]>=0&&r[1]>=0&&r[2]<=width&&r[3]<=height&&r[2]>r[0]&&r[3]>r[1])).map(pos=>({
      time:pos.time,
      shifts:pos.boxes.map(([left,top],n)=>4*(Math.round((left-boxes[n][0])*normal.frame.width/width)+
        normal.frame.width*Math.round((top-boxes[n][1])*normal.frame.height/height))),
    }))
    for(const {time,image} of frames){
      if(time<target.start)continue
      const candidate=bitmap(image)
      if(candidate.width===normal.frame.width && candidate.height===normal.frame.height &&
        locations.some(pos=>pos.time<=time && masks.every((offsets,n)=>offsets.every(i=>difference(candidate.bytes,normal.frame.bytes,i+pos.shifts[n],i)<=8)))){
        return {ms:time-target.start,input:target.start,paint:time,pixels:masks.map(offsets=>offsets.length)}
      }
    }
    throw missing()
  }
  try{
    return await Promise.race([measure(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Paint observation timed out: '+text+' ('+stage+', located='+!!target+', frames='+frames.length+')')),timeout)})])
  }finally{
    closed=true;contents.off('paint',paint);clearTimeout(timer)
    await contents.executeJavaScript('window.miraiPaintProbe?.close()')
  }
}
module.exports={measurePaint}
