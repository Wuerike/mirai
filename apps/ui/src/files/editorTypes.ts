export interface Cursor { line:number; column:number; selected:number; indent:string; eol:string; language:string }
export interface EditorHandle { focus():void; reveal?(line:number,column?:number):void; copyViewState?(tab:string):void }
