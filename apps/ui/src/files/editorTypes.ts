import type { Snippet } from './snippets'

export interface SelectionAnchor {x:number;y:number;backward?:boolean;top?:number}
export interface Cursor { anchor?:()=>SelectionAnchor|undefined; snippet?:()=>Snippet; line:number; column:number; selected:number; indent:string; eol:string; language:string }
export interface EditorHandle { focus():void; reveal?(line:number,column?:number):void; copyViewState?(tab:string):void }
