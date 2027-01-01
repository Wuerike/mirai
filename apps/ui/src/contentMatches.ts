export type FindOperation='content.find'|'content.highlight'

export function findState(query:string,ready:boolean,count:number,problem?:FindOperation){
  if(!query)return 'idle'
  if(!ready)return 'loading'
  if(problem==='content.find')return 'failed'
  if(!count)return 'empty'
  return problem?'partial':'ready'
}

// Match a literal across adjacent inline spans. Advance in UTF-16 units, as DOM Range does.
export function* matchNodes(parts:string[],query:string){
  if(!query)return
  const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu')
  let node=0,offset=0
  for(const match of parts.join('').matchAll(pattern)){
    const start=match.index,end=start+match[0].length
    while(start>=offset+parts[node].length)offset+=parts[node++].length
    const first=node,from=start-offset
    while(end>offset+parts[node].length)offset+=parts[node++].length
    yield {first,from,last:node,to:end-offset}
  }
}

export interface FindDisclosure {
  selector:string
  reveal:(match:Range)=>void
}

export function findRanges(root:HTMLElement,query:string,disclosure?:FindDisclosure) {
  const matches:Range[]=[]
  if(!query)return matches
  const folded=(element:Element)=>disclosure&&element.closest(disclosure.selector)
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
  const groups=new Map<Element,Text[]>()
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const parent=node.parentElement
    if(!parent||parent.closest('script,style,[hidden],[aria-hidden=true],.md-slash')||
      !parent.getClientRects().length&&!folded(parent))continue
    const block=parent.closest('p,li,pre,h1,h2,h3,h4,h5,h6,td,th,div,summary,button')??parent
    const nodes=groups.get(block)??[]
    nodes.push(node as Text)
    groups.set(block,nodes)
  }
  for(const [block,nodes] of groups){
    for(const {first,from,last,to} of matchNodes(nodes.map(node=>node.data),query)){
      const range=document.createRange()
      range.setStart(nodes[first],from)
      range.setEnd(nodes[last],to)
      if(range.getClientRects().length||folded(block))matches.push(range)
    }
  }
  return matches
}

// Clear the visible ranges as well as the keys if the registry stops accepting operations.
export function highlightMatches(id:number,matches:Range[],active:number){
  const all='mirai-find-'+id,current=all+'-active'
  const style=document.createElement('style')
  const ranges=new Highlight(),selected=new Highlight(matches[active])
  function clear(){
    style.remove()
    ranges.clear()
    selected.clear()
    try{CSS.highlights.delete(all);CSS.highlights.delete(current)}
    catch{/* No ranges or styles remain visible even when the registry is unavailable. */}
  }
  try{
    style.textContent=`::highlight(${all}) { background: color-mix(in srgb,var(--warn) 32%,transparent); color: inherit; }
      ::highlight(${current}) { background: var(--accent); color: var(--on-accent); }
      @media (forced-colors: active) { ::highlight(${current}) { background: Highlight; color: HighlightText; } }`
    document.head.append(style)
    for(const match of matches)ranges.add(match)
    CSS.highlights.set(all,ranges)
    CSS.highlights.set(current,selected)
    return clear
  }catch(error){clear();throw error}
}
