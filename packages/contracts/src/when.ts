export type Context=Record<string,boolean|string|number>
function parseWhen(expr:string|undefined,context:Context|undefined,keys?:Set<string>){
 if(expr===undefined||expr==='')return true
 if(typeof expr!=='string'||expr.length>4096)return undefined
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
  if(!name||!/^[-\w.:-]+$/.test(name)||(context&&!Object.hasOwn(context,name)))throw Error()
  keys?.add(name)
  const value=context?.[name]??false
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
 try{const value=or();return pos===tokens.length?value:undefined}catch{return undefined}
}

export function matchesWhen(expr:string|undefined,context:Context){return parseWhen(expr,context)===true}
export function conditionKeys(expr:string|undefined){
 const keys=new Set<string>()
 return parseWhen(expr,undefined,keys)===undefined?undefined:[...keys]
}
