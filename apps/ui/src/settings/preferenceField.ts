import {invalidSetting,isFontSize} from '../../../../packages/contracts/src/catalog'

export type FieldEdit={text:string;base:string;checked?:boolean}
export type FieldProblemKind='changed'|'size'|'family'|'invalid'

export function preferenceInput(name:string,edit:FieldEdit,current:string,previous:string){
  if(edit.base!==current)return {kind:'changed'} as const
  if(edit.text===previous)return {kind:'unchanged'} as const
  const size=isFontSize(name)
  const input=size?Number(edit.text):edit.text
  if(invalidSetting({[name]:input}))return {kind:size?'size':'family'} as const
  return {kind:'ready',input} as const
}
