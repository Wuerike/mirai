import {validArchiveDays} from '@mirai/contracts'

export const archiveField='mirai.sessions.archiveDays'
export type ArchiveEdit={text:string;base:number}

export function archiveInput(edit:ArchiveEdit,current:number,now=Date.now()){
 if(edit.base!==current)return {kind:'changed'} as const
 const value=Number(edit.text)
 if(!/^\d+$/.test(edit.text)||!validArchiveDays(value,now))return {kind:'invalid'} as const
 if(value===current)return {kind:'unchanged'} as const
 return {kind:'ready',value} as const
}
