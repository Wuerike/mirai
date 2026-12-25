export function previewChoices(dirty:boolean){
 return dirty?['cancel','commit','stash'] as const:['cancel','update'] as const
}
