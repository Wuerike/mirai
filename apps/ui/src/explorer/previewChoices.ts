export function previewChoices(dirty:boolean):readonly ('cancel'|'commit'|'stash'|'update')[]{
 return dirty?['cancel','commit','stash'] as const:['cancel','update'] as const
}

export function selectPreview(choice:string,dismiss:()=>void,focusCommit:()=>void,integrate:()=>void){
 if(choice==='cancel'||choice==='commit'){
  dismiss()
  if(choice==='commit')focusCommit()
 }else integrate()
}
