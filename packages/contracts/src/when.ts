export type Context=Record<string,boolean|string|number>
export function matchesWhen(expr:string|undefined,context:Context){
 if(expr===undefined||expr==='')return true
 if(typeof expr!=='string'||expr.length>4096)return false
 const tokens=expr.match(/!=|==|&&|\|\||[!()]|'[^']*'|"[^"]*"|[\w.:-]+|\S/g)??[]
 let pos=0
 function take(s:string){if(tokens[pos]!==s)return false;pos++;return true}
 function atom():boolean{
  if(take('!'))return !atom()
  if(take('(')){
   const result=or()
   if(!take(')'))throw Error()
   return result
  }
  const name=tokens[pos++]
  if(!name||!Object.hasOwn(context,name))throw Error()
  const value=context[name]
  const negate=take('!=')
  if(negate||take('==')){
   const token=tokens[pos++]
   if(!token||!/^([\w.:-]+|'[^']*'|"[^"]*")$/.test(token))throw Error()
   return negate!==(String(value)===token.replace(/^['"]|['"]$/g,''))
  }
  return Boolean(value)
 }
 function and(){let answer=atom();while(take('&&'))answer=atom()&&answer;return answer}
 function or(){let answer=and();while(take('||'))answer=and()||answer;return answer}
 try{return or()&&pos===tokens.length}catch{return false}
}
