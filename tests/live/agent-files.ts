import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomInt } from 'node:crypto'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { command, type Event, type Target } from '@mirai/contracts'
import { discover, LineClient } from '../../apps/service/src/client'

const environment={environmentId:'live:agent-files'}
const timeout=120_000

async function deadline<T>(task:Promise<T>,name:string):Promise<T> {
  let timer:ReturnType<typeof setTimeout>|undefined
  try {
    return await Promise.race([task,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Tempo esgotado: '+name)),timeout)
    })])
  } finally {clearTimeout(timer)}
}

async function startService(root:string) {
  const profile=join(root,'perfil')
  const child=spawn(process.execPath,[resolve('dist/service/main.cjs'),'--serve',environment.environmentId,profile],{
    env:{...process.env,MIRAI_WORKSPACE_ROOT:join(root,'atividades')},stdio:'ignore',
  })
  const exit=once(child,'exit')
  let client:LineClient|undefined
  async function close() {
    client?.close()
    if (child.exitCode===null && child.signalCode===null) child.kill()
    await exit
  }
  try {
    for(let attempt=0;attempt<200;attempt++) {
      if(child.exitCode!==null || child.signalCode!==null) throw Error('O serviço terminou ao iniciar')
      const socket=await discover(profile)
      if(socket) {client=new LineClient(socket,socket); return {client,close}}
      await delay(50)
    }
    throw Error('Serviço indisponível')
  } catch(error) {await close(); throw error}
}

async function turn(client:LineClient,target:Target,text:string) {
  const events=async(after:number)=>(await client.request(command('events.read',environment,{after}))).events as Event[]
  const after=(await events(0)).at(-1)?.sequence ?? 0
  await client.request(command('chat.send',target,{text}))
  for (;;) {
    const current=(await events(after)).filter(e=>e.target.sessionId===target.sessionId)
    const done=current.find(e=>e.kind==='turn.completed')
    const messages=current.filter(e=>e.kind==='chat.message' && e.payload.role==='assistant').map(e=>String(e.payload.text)).join('\n')
    if(done) {
      if(done.payload.status!=='completed') throw Error([done.payload.text, messages].filter(Boolean).join('\n') || String(done.payload.status))
      return messages
    }
    const failure=current.find(e=>e.kind==='chat.failed' || e.kind==='provider.disconnected' || e.kind==='provider.intervention')
    if(failure) throw Error(String(failure.payload.text))
    await delay(150)
  }
}

async function scenario(provider:string) {
  const root=mkdtempSync(join(tmpdir(),'mirai-csv-'+provider+'-'))
  let service:Awaited<ReturnType<typeof startService>>|undefined
  const thread=(target:Target)=>{
    const db=new DatabaseSync(join(root,'perfil','mirai.sqlite'),{readOnly:true})
    try {return db.prepare('SELECT thread_id FROM chat_sessions WHERE id=?').get(target.sessionId!)?.thread_id}
    finally {db.close()}
  }
  try {
    service=await startService(root)
    const created=await deadline(service.client.request(command('workspace.create',environment,{
      title:'CSV',selection:[],provider,accessMode:'workspace-write',
    })),provider+' ao iniciar')
    const target=created.target as Target, path=join(String(created.path),'numeros.csv')
    const firstThread=thread(target)
    assert.equal(typeof firstThread,'string')
    const csv='numero\n1953\n'
    const createdReply=await deadline(turn(service.client,target,'Crie numeros.csv na raiz da atividade, com a coluna numero e o valor 1953. Use UTF-8, quebras de linha LF e uma quebra no fim do arquivo.'),provider+' ao criar CSV')
    assert.ok(existsSync(path),'Arquivo não criado. Resposta: '+createdReply)
    assert.deepEqual(readFileSync(path),Buffer.from(csv))
    console.log(provider+' criou numeros.csv com os bytes esperados.')
    await service.close(); service=undefined

    // This disk-only challenge distinguishes a fresh read from recalling the first prompt.
    const challenge=String(randomInt(10000000,99999999))
    appendFileSync(path,challenge+'\n')
    service=await startService(root)
    await deadline(service.client.request(command('chat.reconnect',target)),provider+' ao retomar')
    assert.equal(thread(target),firstThread)
    const reply=await deadline(turn(service.client,target,'Releia numeros.csv do disco com mirai_file. Responda apenas com o valor da última linha que contém um número.'),provider+' ao reler CSV')
    assert.ok(reply.includes(challenge),'A resposta deve conter o número que só estava no arquivo')
    await deadline(turn(service.client,target,'Use mirai_file para acrescentar uma linha com 2026 ao final de numeros.csv. Conserve todas as linhas atuais e a quebra de linha LF final.'),provider+' ao modificar CSV')
    assert.deepEqual(readFileSync(path),Buffer.from(csv+challenge+'\n2026\n'))
    console.log(provider+' retomou a mesma sessão, releu o CSV e gravou a alteração.')
  } finally {try {await service?.close()} finally {rmSync(root,{recursive:true,force:true})}}
}

async function main() {
  await scenario('codex')
  console.log('PASS WT6 AGENT-01.06 Codex escreve e relê CSV sem projeto')
}

void main().catch(error=>{console.error(error.message);process.exitCode=1})
