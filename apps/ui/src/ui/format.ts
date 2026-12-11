const locale='pt-BR'
const clockFormat=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'})
const dayFormat=new Intl.DateTimeFormat(locale,{dateStyle:'short'})
const momentFormat=new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short'})
const relative=new Intl.RelativeTimeFormat(locale,{numeric:'auto'})
const units=[['year',31536000],['month',2592000],['week',604800],['day',86400],['hour',3600],['minute',60]] as const

export const iso=(ms:number)=>new Date(ms).toISOString()
/** "14:05" */
export const clock=(ms:number)=>clockFormat.format(ms)
/** "11/12/2026" */
export const day=(ms:number)=>dayFormat.format(ms)
/** "11/12/2026, 14:05" */
export const moment=(ms:number)=>momentFormat.format(ms)
/** "há 3 dias", "agora" */
export function ago(ms:number) {
  const seconds=(ms-Date.now())/1000
  const unit=units.find(([,size])=>Math.abs(seconds)>=size)
  return unit ? relative.format(Math.round(seconds/unit[1]),unit[0]) : 'agora'
}
export const plural=(n:number,one:string,many:string)=>`${n} ${n===1 ? one : many}`
