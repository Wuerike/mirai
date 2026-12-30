import {isRecord,type Data} from '@mirai/contracts'

export interface Question { question: string; header?: string; options: { label: string; description?: string }[]; multiSelect: boolean; required: boolean }
export type QuestionDraft={chosen:Map<string,string[]>;typed:Map<string,string>;reviewed?:boolean}
export function emptyAnswers():QuestionDraft{return {chosen:new Map(),typed:new Map()}}

export function questionsOf(payload:Data){
  if(!Array.isArray(payload.questions))return []
  const rows:Question[]=[]
  for(const item of payload.questions){
    if(!isRecord(item)||typeof item.question!=='string'||!item.question.trim()||rows.some(row=>row.question===item.question)||
      item.options!==undefined&&!Array.isArray(item.options))return []
    const options:Question['options']=[]
    for(const option of item.options??[]){
      if(!isRecord(option)||typeof option.label!=='string'||!option.label.trim()||options.some(row=>row.label===option.label))return []
      options.push({label:option.label,description:typeof option.description==='string'?option.description:undefined})
    }
    rows.push({question:item.question,header:typeof item.header==='string'?item.header:undefined,
      multiSelect:item.multiSelect===true,required:item.required!==false,options})
  }
  return rows
}

export function pickAnswer(draft:QuestionDraft,q:Question,label:string){
  const chosen=new Map(draft.chosen),typed=new Map(draft.typed)
  const current=chosen.get(q.question)??[]
  chosen.set(q.question,q.multiSelect?current.includes(label)?current.filter(l=>l!==label):[...current,label]:
    !q.required&&current.includes(label)?[]:[label])
  if(!q.multiSelect)typed.delete(q.question)
  return {...draft,chosen,typed}
}
export function typeAnswer(draft:QuestionDraft,q:Question,value:string){
  const chosen=new Map(draft.chosen),typed=new Map(draft.typed)
  typed.set(q.question,value)
  if(!q.multiSelect&&value.trim())chosen.delete(q.question)
  return {...draft,chosen,typed}
}
export function collectAnswers(draft:QuestionDraft,questions:Question[]){
  const answers:Record<string,string[]>=Object.create(null)
  for(const {question} of questions){
    const text=draft.typed.get(question)?.trim()
    const values=[...draft.chosen.get(question)??[],...text?[text]:[]]
    if(values.length)answers[question]=values
  }
  return answers
}
export function draftText(draft?:QuestionDraft){
  if(!draft)return ''
  return [...new Set([...draft.chosen.keys(),...draft.typed.keys()])].flatMap(key=>{
    const answers=[...draft.chosen.get(key)??[],draft.typed.get(key)??''].filter(Boolean)
    return answers.length?[key,...answers]:[]
  }).join('\n')
}
