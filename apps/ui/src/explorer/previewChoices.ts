export function previewChoices(dirty:boolean):readonly ('cancel'|'commit'|'stash'|'update')[]{
 return dirty?['cancel','commit','stash'] as const:['cancel','update'] as const
}
