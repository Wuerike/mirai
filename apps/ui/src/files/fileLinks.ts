/** A path written in a document, such as `../img/a.png`, from the document's own folder; undefined when it leaves the area. */
export function relativePath(document:string,src:string) {
  let path:string
  try{path=decodeURIComponent(src.split(/[?#]/)[0])}catch{return undefined}
  if(!path||/^[a-z][a-z\d+.-]*:|^\/|[\\\0]/i.test(path))return undefined
  const parts=document.split('/').slice(0,-1)
  for(const part of path.split('/')) {
    if(part==='..') {if(!parts.length) return undefined;parts.pop()}
    else if(part && part!=='.') parts.push(part)
  }
  return parts.join('/')
}

export type OpenLink=(path:string,background:boolean)=>void

// A closing parenthesis belongs to the file name only if it balances an
// opening one. Leave the Markdown delimiter or enclosing prose outside.
function pathEnd(line:string,start:number,markdown:boolean){
  let depth=0,i=start
  const stop=markdown?/\s/:/[\s"'\x60<>,;]/
  for(;i<line.length&&!stop.test(line[i]);i++){
    if(markdown&&line[i]==='\\'&&/[()]/.test(line[i+1])){i++;continue}
    if(line[i]==='(')depth++
    if(line[i]===')'){
      if(!depth)break
      depth--
    }
  }
  return i
}

// In source text, recognize explicit links and relative file paths. Leave
// ordinary strings, package names and absolute URLs available for editing.
export function* lineLinks(document:string,line:string){
  if(line.length>20000)return
  const pattern=/(\[[^\]\n]*\]\(\s*)(?:<([^>]+)>)?|\b(?:href|src)\s*=\s*["']([^"']+)["']|(?:^|(?<=[\s"'(\x60]))\.{1,2}\//gi
  const close=/(?:\s+["'][^"']*["'])?\s*\)/y
  for(let match=pattern.exec(line);match;match=pattern.exec(line)){
    let start=match.index,end=pattern.lastIndex,href=match[3]
    if(match[1]){
      if(!match[2])end=pathEnd(line,pattern.lastIndex,true)
      href=match[2]??line.slice(pattern.lastIndex,end).replace(/\\([()])/g,'$1')
      close.lastIndex=end
      if(!close.test(line))continue
      end=pattern.lastIndex=close.lastIndex
    }else if(href){
      start=end-1-href.length
      end--
    }else{
      end=pattern.lastIndex=pathEnd(line,start,false)
      href=line.slice(start,end)
    }
    const path=relativePath(document,href)
    if(!path||href.endsWith('/'))continue
    yield {start,end,path}
  }
}

// Editors may capture the pointer or reflow on focus. Match a click to the
// original press, without treating a drag or shift-selection as navigation.
export function linkGesture(open:OpenLink){
  let pressed:{x:number;y:number;button:number;href:string}|undefined
  return (event:MouseEvent,href:string|undefined,selecting:boolean)=>{
    const start=pressed
    pressed=undefined
    if(event.button>1)return false
    if(event.type==='mousedown'){
      if(!href||event.shiftKey)return false
      pressed={x:event.clientX,y:event.clientY,button:event.button,href}
      if(event.button===0)return false
      event.preventDefault()
      event.stopPropagation()
      return true
    }
    const destination=start?.href??href
    if(!destination)return false
    event.preventDefault()
    if(event.shiftKey||event.button===0&&selecting)return true
    if(start&&(event.button!==start.button||Math.hypot(event.clientX-start.x,event.clientY-start.y)>4))return true
    open(destination,event.button===1)
    return true
  }
}
