import {applyEdits,createScanner,findNodeAtLocation,modify,parse,parseTree,printParseErrorCode,SyntaxKind,type ParseError} from 'jsonc-parser'
export function readConfig(text:string,bindings=false){
 const errors:ParseError[]=[]
 const value:unknown=parse(text,errors,{allowTrailingComma:true})
 const error=errors[0]
 if(error){
  const lines=text.slice(0,error.offset).split(/\r?\n/)
  throw Error(lines.length+':'+(lines.at(-1)!.length+1)+' '+printParseErrorCode(error.error))
 }
 if(!value||typeof value!=='object'||Array.isArray(value)!==bindings)throw Error('1:1 '+(bindings?'Expected array':'Expected object'))
 return value
}
export function editConfig(text:string,path:(string|number)[],value:unknown,insert=false){
 if(value===undefined&&path.length){
  const tree=parseTree(text),parent=tree&&findNodeAtLocation(tree,path.slice(0,-1))
  const children=parent?.children??[],key=path.at(-1)
  const index=parent?.type==='array'&&typeof key==='number'?key:children.findIndex(child=>child.type==='property'&&child.children?.[0]?.value===key)
  const node=children[index]
  if(!node)return text
  // Delete only the value/property and the separating comma. The standard
  // modifier can consume comments in the gap before the next surviving node.
  const scanner=createScanner(text,true)
  const comma=(start:number,end:number)=>{scanner.setPosition(start);return scanner.scan()===SyntaxKind.CommaToken&&scanner.getTokenOffset()<end?scanner.getTokenOffset():undefined}
  const after=comma(node.offset+node.length,children[index+1]?.offset??parent!.offset+parent!.length)
  const previous=children[index-1]
  const separator=after??(previous?comma(previous.offset+previous.length,node.offset):undefined)
  const edits=[{offset:node.offset,length:node.length,content:''}]
  if(separator!==undefined)edits.push({offset:separator,length:1,content:''})
  return applyEdits(text,edits)
 }
 const indent=text.match(/^([ \t]+)"/m)?.[1]??'  '
 return applyEdits(text,modify(text,path,value,{isArrayInsertion:insert,formattingOptions:{insertSpaces:!indent.includes('\t'),tabSize:indent.length,eol:text.includes('\r\n')?'\r\n':'\n'}}))
}

export function configPosition(text:string,key:string|number){
 const tree=parseTree(text,[],{allowTrailingComma:true})
 const entry=tree&&findNodeAtLocation(tree,[key])
 const lines=text.slice(0,entry?.offset??0).split(/\r\n?|\n/)
 return {line:lines.length,column:1+(lines.at(-1)?.length??0)}
}
