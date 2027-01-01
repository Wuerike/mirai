import type {monaco} from './monaco'

type Region={startLineNumber:number;isCollapsed:boolean}
interface FoldingController extends monaco.editor.IEditorContribution{
  getFoldingModel():Promise<{
    getRegionsInside(parent:null,filter:(region:Region,depth:number)=>boolean):Region[]
    toggleCollapseState(regions:Region[]):void
  }|null>|null
}

// Monaco's foldLevel skips the region containing the cursor. Use its computed
// regions so the whole level folds, including the first block of a newly opened file.
export async function foldCodeLevel(editor:monaco.editor.ICodeEditor,level:number){
  const model=editor.getModel()
  const controller=editor.getContribution<FoldingController>('editor.contrib.folding')
  const folding=await controller?.getFoldingModel()
  if(!folding||!model||model.isDisposed()||editor.getModel()!==model)return
  const levels=model.getLanguageId()==='markdown'?markdownLevels(model):undefined
  folding.toggleCollapseState(folding.getRegionsInside(null,(region,depth)=>
    !region.isCollapsed&&(levels?.get(region.startLineNumber)??depth)===level))
}

const headings=new WeakMap<monaco.editor.ITextModel,{version:number;levels:Map<number,number>}>()
export function markdownLevels(model:monaco.editor.ITextModel){
  const saved=headings.get(model)
  const version=model.getVersionId()
  if(saved?.version===version)return saved.levels
  const levels=new Map(markdownRanges(model).map(range=>[range.start,range.level]))
  headings.set(model,{version,levels})
  return levels
}

const atx=/^ {0,3}(#{1,6})(?:[ \t]|$)/
const fence=/^ {0,3}(`{3,}|~{3,})/
export function markdownRanges(model:Pick<monaco.editor.ITextModel,'getLineCount'|'getLineContent'>){
  const count=model.getLineCount()
  const ranges:{start:number;level:number;end:number}[]=[],stack:typeof ranges=[]
  let marker='',previous=''
  for(let i=1;i<=count;i++){
    const line=model.getLineContent(i)
    if(i===1&&/^---\s*$/.test(line)){
      for(let j=2;j<=count;j++){
        if(/^(---|\.\.\.)\s*$/.test(model.getLineContent(j))){i=j;break}
      }
      continue
    }
    const delimiter=fence.exec(line)?.[1]
    if(marker){
      if(delimiter?.startsWith(marker)&&line.trim()===delimiter)marker=''
      continue
    }
    if(delimiter){marker=delimiter;previous='';continue}
    const hashes=atx.exec(line)?.[1]
    const underline=previous.trim()&&/^ {0,3}(=+|-+)\s*$/.exec(line)?.[1]
    if(!hashes&&!underline){previous=line;continue}
    const start=hashes?i:i-1
    const level=hashes?hashes.length:underline?.[0]==='='?1:2
    while(stack.length&&stack[stack.length-1].level>=level){
      stack[stack.length-1].end=start-1
      stack.pop()
    }
    const range={start,level,end:count}
    stack.push(range)
    ranges.push(range)
    previous=''
  }
  return ranges.filter(range=>range.end>range.start)
}
