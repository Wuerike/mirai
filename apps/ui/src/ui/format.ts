import { locale } from '../settings/locale'
export const formatsForLocale=(language:string)=>({
  language,
  numbers:new Intl.NumberFormat(language,{maximumFractionDigits:2}),
  money:new Intl.NumberFormat(language,{minimumFractionDigits:2,maximumFractionDigits:2}),
  collator:new Intl.Collator(language,{sensitivity:'base',numeric:true}),
  list:new Intl.ListFormat(language,{type:'conjunction'}),
  clock:new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit'}),
  day:new Intl.DateTimeFormat(language,{dateStyle:'short'}),
  moment:new Intl.DateTimeFormat(language,{dateStyle:'short',timeStyle:'short'}),
  relative:new Intl.RelativeTimeFormat(language,{numeric:'auto'})
})
let cached: ReturnType<typeof formatsForLocale> | undefined
export function formats() {
  const language = locale()
  if (cached?.language !== language) cached = formatsForLocale(language)
  return cached
}
const units=[['year',31536000],['month',2592000],['week',604800],['day',86400],['hour',3600],['minute',60]] as const

export const iso=(ms:number)=>new Date(ms).toISOString()
/** "14:05" */
export const clock=(ms:number)=>formats().clock.format(ms)
/** "11/12/2026" */
export const day=(ms:number)=>formats().day.format(ms)
/** "11/12/2026, 14:05" */
export const moment=(ms:number)=>formats().moment.format(ms)
/** "há 3 dias", "agora" */
export function ago(ms:number) {
  const seconds=(ms-Date.now())/1000
  const unit=units.find(([,size])=>Math.abs(seconds)>=size)
  return unit ? formats().relative.format(Math.round(seconds/unit[1]),unit[0]) : formats().relative.format(0,'second')
}
export const plural=(n:number,one:string,many:string)=>`${n} ${n===1 ? one : many}`
