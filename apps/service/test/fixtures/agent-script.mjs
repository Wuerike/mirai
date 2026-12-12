import assert from 'node:assert/strict'
export async function answer(prompt,call) {
  const [kind,name]=prompt.split(' ')
  if(kind!=='CSV')return 'Resposta de '+name
  const content='nome,valor\nMirai,7\n',path='dados/'+name+'.csv'
  for(const tree of [{},{worktreeId:'checkout'}]){
    await call({operation:'write',path,content,...tree})
    assert.equal(JSON.parse(await call({operation:'read',path,...tree})).content,content)
  }
  return 'CSV relido '+name
}
