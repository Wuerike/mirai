import {execFileSync} from 'node:child_process'

// A known tracking branch can exist even in a clone without a local checkout.
export function trackBranch(path:string,name:string) {
  const git=(...args:string[])=>execFileSync('git',['-C',path,'-c','user.name=Mirai','-c','user.email=mirai@example.test',...args],
    {input:'',encoding:'utf8'}).trim()
  const ref='refs/remotes/'+name
  const commit=git('commit-tree',git('mktree'),'-m','Referência do catálogo')
  git('update-ref',ref,commit)
  return ()=>git('update-ref','-d',ref)
}
