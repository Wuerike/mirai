import assert from 'node:assert/strict'
export async function answer(prompt,call) {
  const [kind,name]=prompt.split(' ')
  if(kind==='EDITAR'){
    const file={path:'nota.txt',worktreeId:name}
    const {content}=JSON.parse(await call({...file,operation:'read'}))
    await call({...file,operation:'write',content:content.replace('antiga','nova')})
    return prompt.endsWith(' LINK')?'[Abrir nota da conversa](nota.txt)':'Alterei nota.txt'
  }
  if(kind!=='CSV')return 'Resposta de '+name
  const content='nome,valor\nMirai,7\n',path='dados/'+name+'.csv'
  for(const tree of [{},{worktreeId:'checkout'}]){
    await call({operation:'write',path,content,...tree})
    assert.equal(JSON.parse(await call({operation:'read',path,...tree})).content,content)
  }
  return 'CSV relido '+name
}
