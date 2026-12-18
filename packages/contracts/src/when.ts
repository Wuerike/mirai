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

// The editor uses the same expression evaluator to distinguish independent
// conditions from a possible overlap. Unknown or invalid input is validated first.
export function conditionsOverlap(left:string|undefined,right:string|undefined,possible:(context:Context)=>boolean=()=>true){
 const a=conditionKeys(left),b=conditionKeys(right)
 if(!a||!b)return false
 const keys=[...new Set([...a,...b])]
 if(keys.length>12)return true
 const expression=(left??'')+' '+(right??'')
 const literals=[...expression.matchAll(/([\w.:-]+)\s*(?:==|!=)\s*('[^']*'|"[^"]*"|[\w.:-]+)/g)]
 function evaluate(index:number,context:Context):boolean{
  if(index===keys.length)return possible(context)&&matchesWhen(left,context)&&matchesWhen(right,context)
  const key=keys[index]
  const options=[...new Set<boolean|string>([false,true,...literals.filter(match=>match[1]===key).map(match=>match[2].replace(/^['"]|['"]$/g,''))])]
  return options.some(value=>evaluate(index+1,{...context,[key]:value}))
 }
 return evaluate(0,{})
}
