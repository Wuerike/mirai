export interface Cursor { line:number; column:number; selected:number; indent:string; eol:string; language:string }
export interface EditorHandle { focus():void }
