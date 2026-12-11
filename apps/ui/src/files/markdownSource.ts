import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'

type Chunk = {raw:string; nodes:Node[]; sticky:string}

const blockStart=/^ {0,3}(?:[-+*][ \t]|#{1,6}(?:[ \t]|$)|\d{1,9}[.)][ \t]|>|```|~~~|=+[ \t]*$|-+[ \t]*$)/
/** A run of spaces and newlines, and whether it ends a line with a hard break. */
function run(text:string,at:number,step:1|-1) {
  let end=at
  while(end>=0 && end<text.length && /\s/.test(text[end])) end+=step
  const piece=step>0 ? text.slice(at,end) : text.slice(end+1,at+1)
  return {end,hard:/ {2,}\n/.test(piece)}
}

/**
 * The edited text of a block with the original's line breaks and indentation kept wherever the two still agree,
 * so one edited word does not rewrap a whole paragraph or list.
 */
export function keepLayout(original:string,edited:string) {
  let a=0, b=0
  while(a<original.length && b<edited.length) {
    if(/\s/.test(original[a]) && /\s/.test(edited[b])) {
      const left=run(original,a,1), right=run(edited,b,1)
      if(left.hard!==right.hard) break
      a=left.end;b=right.end
    } else if(original[a]===edited[b]) {a++;b++}
    else break
  }
  let c=original.length-1, d=edited.length-1
  while(c>=a && d>=b) {
    if(/\s/.test(original[c]) && /\s/.test(edited[d])) {
      const left=run(original,c,-1), right=run(edited,d,-1)
      if(left.hard!==right.hard || left.end<a-1 || right.end<b-1) break
      c=left.end;d=right.end
    } else if(original[c]===edited[d]) {c--;d--}
    else break
  }
  const result=original.slice(0,a)+edited.slice(b,d+1)+original.slice(c+1)
  // A line the merge starts with "- ", "# " or the like would turn into another block.
  return result.split('\n').slice(1).some(line=>blockStart.test(line)) && !edited.split('\n').slice(1).some(line=>blockStart.test(line)) ? edited : result
}

/**
 * The Markdown text of each top-level block as it was read, so saving rewrites only the blocks that changed.
 * ProseMirror keeps an untouched node as the same object, which is how a block is known to be unchanged.
 */
export class MarkdownSource {
  private lead=''
  private chunks:Chunk[]=[]
  private owner=new Map<Node,{chunk:number;offset:number}>()
  private crlf=false

  constructor(editor:Editor,body:string) {
    this.crlf=body.includes('\r\n')
    const text=body.replace(/\r\n?/g,'\n')
    const doc=editor.state.doc
    const pieces:{raw:string;count:number}[]=[]
    for(const token of editor.markdown!.instance.lexer(text)) {
      if(token.type==='space' && pieces.length) pieces[pieces.length-1].raw+=token.raw
      else if(token.type==='space') this.lead+=token.raw
      else pieces.push({raw:token.raw,count:editor.markdown!.parse(token.raw.trimEnd()).content?.length ?? 0})
    }
    // A block the lexer splits differently from the whole-document parse cannot be told apart; such a document is rewritten whole.
    if(pieces.reduce((sum,piece)=>sum+piece.count,0)!==doc.childCount) return
    let index=0
    for(const piece of pieces) {
      // Link definitions and the like have no node; they follow the block before them.
      if(!piece.count) {
        if(this.chunks.length) this.chunks[this.chunks.length-1].sticky+=piece.raw
        else this.lead+=piece.raw
        continue
      }
      const nodes:Node[]=[]
      for(let offset=0;offset<piece.count;offset++) {
        const node=doc.child(index++)
        this.owner.set(node,{chunk:this.chunks.length,offset})
        nodes.push(node)
      }
      this.chunks.push({raw:piece.raw,nodes,sticky:''})
    }
  }

  serialize(editor:Editor):string {
    const doc=editor.state.doc
    const separate=(text:string)=>!text ? text : text.endsWith('\n\n') ? text : text.endsWith('\n') ? `${text}\n` : `${text}\n\n`
    const used=new Set<number>()
    // `last` is the original block written most recently; `joined` says the output still ends right after it.
    let out=this.lead, last=-1, joined=true
    const emit=(chunk:number,text:string)=>{
      const raw=this.chunks[chunk]
      out=(joined && last===chunk-1 ? out : separate(out))+text+raw.raw.slice(raw.raw.trimEnd().length)+raw.sticky
      used.add(chunk);last=chunk;joined=true
    }
    for(let index=0;index<doc.childCount;) {
      const node=doc.child(index), own=this.owner.get(node)
      if(own && own.offset===0 && !used.has(own.chunk)) {
        const chunk=this.chunks[own.chunk]
        if(chunk.nodes.every((original,offset)=>doc.maybeChild(index+offset)===original)) {
          emit(own.chunk,chunk.raw.trimEnd())
          index+=chunk.nodes.length
          continue
        }
      }
      const text=editor.markdown!.serialize({type:'doc',content:[node.toJSON()]}).replace(/^\n+|\n+$/g,'')
      // The block this one most likely was: the next one of the original, if it is still unused and of the same kind.
      const was=this.chunks[last+1]
      let code=node.type.name==='codeBlock' || node.type.name==='table'
      node.descendants(child=>{code||=child.type.name==='codeBlock'})
      if(was && !used.has(last+1) && was.nodes.length===1 && was.nodes[0].type===node.type && !code) emit(last+1,keepLayout(was.raw.trimEnd(),text))
      else {out=`${separate(out)}${text}\n`;joined=false}
      index++
    }
    // Definitions whose block was edited away still belong to the document; they move to its end.
    for(const [index,chunk] of this.chunks.entries()) if(!used.has(index) && chunk.sticky) out=separate(out)+chunk.sticky
    return this.newlines(out)
  }

  private newlines(text:string) {return this.crlf ? text.replace(/\r?\n/g,'\r\n') : text}
}
