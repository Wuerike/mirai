export interface Snippet {text:string; first?:number; last?:number}

export function sourceSnippet(text:string,first:number):Snippet {
  const lines=text.replace(/\r?\n$/,'').split('\n').length
  return {text,first,last:first+lines-1}
}

export function markdownSnippet(source:string,text:string):Snippet {
  const normalized=source.replaceAll('\r\n','\n')
  const at=normalized.indexOf(text)
  // Formatting and repeated passages can make the source location ambiguous.
  if(at<0 || normalized.lastIndexOf(text)!==at)return {text}
  return sourceSnippet(text,normalized.slice(0,at).split('\n').length)
}

export function formatSnippet(path:string,{text,first,last}:Snippet) {
  const location=first ? ':'+first+(last!==first ? '-'+last : '') : ''
  let width=3
  for(const run of text.matchAll(/`+/g))width=Math.max(width,run[0].length+1)
  const fence='`'.repeat(width)
  return path+location+'\n'+fence+'\n'+text+(text.endsWith('\n')?'':'\n')+fence+'\n'
}
