import {markdownLevels} from './codeFolding'
import {monaco} from './monaco'
import {lineLinks,linkGesture,type OpenLink} from './fileLinks'

export function codeLinks(editor:monaco.editor.IStandaloneCodeEditor,model:monaco.editor.ITextModel,path:string,open:OpenLink){
  const host=editor.getDomNode()
  if(!host)return
  const decorations=editor.createDecorationsCollection()
  let frame=0
  function update(){
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      const items:monaco.editor.IModelDeltaDecoration[]=[]
      const levels=model.getLanguageId()==='markdown'?markdownLevels(model):undefined
      for(const range of editor.getVisibleRanges()){
        for(let i=range.startLineNumber;i<=range.endLineNumber;i++){
          if(levels?.has(i))items.push({
            range:new monaco.Range(i,1,i,model.getLineMaxColumn(i)),options:{inlineClassName:'file-heading'},
          })
          for(const link of lineLinks(path,model.getLineContent(i))){
            items.push({range:new monaco.Range(i,link.start+1,i,link.end+1),options:{inlineClassName:'file-link'}})
          }
        }
      }
      decorations.set(items)
    })
  }
  const activate=linkGesture(open)
  function linkAt(pos:monaco.IPosition|null|undefined){
    if(!pos)return
    for(const link of lineLinks(path,model.getLineContent(pos.lineNumber))){
      if(pos.column>link.start&&pos.column<=link.end+1)return link.path
    }
  }
  const keyboard=editor.onKeyDown(event=>{
    const key=event.browserEvent
    if(key.key!=='Enter'||!key.altKey||key.ctrlKey||key.metaKey||key.shiftKey||key.isComposing||
      !editor.hasTextFocus()||!editor.getSelection()?.isEmpty()||editor.getSelections()?.length!==1)return
    const path=linkAt(editor.getPosition())
    if(!path)return
    event.preventDefault()
    event.stopPropagation()
    if(!key.repeat)open(path,false)
  })
  let heading:number|undefined
  function follow(event:MouseEvent){
    const line=heading
    heading=undefined
    const selecting=!editor.getSelection()?.isEmpty()
    const link=event.target instanceof Element&&event.target.closest('.file-link')
      ?linkAt(editor.getTargetAtClientPoint(event.clientX,event.clientY)?.position):undefined
    if(activate(event,link,selecting)||link||event.button!==0||event.shiftKey)return
    if(event.type==='mousedown'&&event.target instanceof Element&&event.target.closest('.file-heading')){
      heading=editor.getTargetAtClientPoint(event.clientX,event.clientY)?.position?.lineNumber
    }else if(line&&!selecting&&line===editor.getPosition()?.lineNumber){
      editor.trigger('mouse','editor.toggleFold',{})
    }
  }
  update()
  const listeners=[keyboard,editor.onDidScrollChange(update),editor.onDidLayoutChange(update),editor.onDidChangeModelContent(update)]
  const events=['click','auxclick','mousedown'] as const
  for(const name of events)host.addEventListener(name,follow,true)
  return ()=>{
    for(const listener of listeners)listener.dispose()
    decorations.clear()
    cancelAnimationFrame(frame)
    for(const name of events)host.removeEventListener(name,follow,true)
  }
}
