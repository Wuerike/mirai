import {createHash} from 'node:crypto'
import {git} from '../worktrees/resolveBase'
import {workState} from './basePreview'
export async function conflictVersion(path:string){
 const [branch,head,work]=await Promise.all([git(path,'branch','--show-current'),git(path,'rev-parse','HEAD'),workState(path)])
 return createHash('sha256').update(JSON.stringify([branch,head,work.revision])).digest('hex')
}
