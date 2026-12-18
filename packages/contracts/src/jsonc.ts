import {applyEdits,modify,parse,printParseErrorCode,type ParseError} from 'jsonc-parser'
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
 const indent=text.match(/^([ \t]+)"/m)?.[1]??'  '
 return applyEdits(text,modify(text,path,value,{isArrayInsertion:insert,formattingOptions:{insertSpaces:!indent.includes('\t'),tabSize:indent.length,eol:text.includes('\r\n')?'\r\n':'\n'}}))
}
