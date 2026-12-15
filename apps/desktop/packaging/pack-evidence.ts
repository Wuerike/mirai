import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,open,readFile,realpath,writeFile} from 'node:fs/promises'
import {hostname,release,version as osVersion} from 'node:os'
import {delimiter,dirname,isAbsolute,join,resolve} from 'node:path'
import {packageRecord,verifyBinary} from './file-record.ts'
import {installerFiles,packageTarget,servicePackages} from './targets.ts'
import {inspectPackContents} from './verify-service.ts'

export const baselineRevision='11009c374da35c0bc88ac8c035a54cdbdb355b9a'
export const baselineVersion='0.2.0'
export const targetId=(target:{platform:string;arch:string})=>`${target.platform}-${target.arch}`
export const digestText=(text:string)=>createHash('sha256').update(text).digest('hex')
const sha=/^[a-f0-9]{64}$/
const commit=/^[a-f0-9]{40}$/
type Destination=ReturnType<typeof installerFiles>[number]
type Artifact=Awaited<ReturnType<typeof packageRecord>>

interface Conditions {machine:string;system:string;node:string;electron:string;tool:string;compression:string;signing:string}
interface Product {version:string;desktop:string;service:string;runtime:string;packages:string[];forbidden:string[]}
export interface Measurement extends Destination {
  schema:1;version:string;revision:string|null;installer:Artifact;conditions:Conditions;product:Product
}
export interface PackComparison {target:Destination;before:Measurement;after:Measurement}
export interface InstalledProof {
  schema:1;platform:string;arch:string;revision:string;installer:Artifact;product:Product;serviceBuild:string
}
interface AgentTurn {thread:string;turn:string;answer:string;pid:number}
export interface AgentProof {
  schema:1;provider:string;clientVersion:string;revision:string;platform:string;arch:string;
  installer:Artifact;service:string;first:AgentTurn;resumed:AgentTurn;recalled:boolean
}

export function sourceRevision(root:string,env:NodeJS.ProcessEnv=process.env){
  const declared=env.MIRAI_PACK_REVISION??env.GITHUB_SHA
  if(declared!==undefined)assert.match(declared,commit,'Informe uma revisão Git completa')
  if(!existsSync(join(root,'.git')))return declared??null
  const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
  assert.match(head,commit)
  if(declared!==undefined)assert.equal(declared,head,'A revisão informada difere do checkout')
  if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())return null
  return head
}

export function installerCompiler(platform:string){
  if(platform==='linux')return 'dpkg-deb'
  if(platform==='darwin')return 'productbuild'
  const directory=process.env['ProgramFiles(x86)']
  const standard=directory&&join(directory,'Inno Setup 6','ISCC.exe')
  return process.env.ISCC_PATH||(standard&&existsSync(standard)?standard:'ISCC.exe')
}

export async function readInstaller(path:string){
  const magic=path.endsWith('.deb')?'!<arch>\n':path.endsWith('.exe')?'MZ':path.endsWith('.pkg')?'xar!':undefined
  assert.ok(magic,`Formato de instalador desconhecido: ${path}`)
  const file=await open(path)
  try{
    const header=Buffer.alloc(magic.length)
    await file.read(header)
    assert.equal(header.toString('ascii'),magic,`Formato de instalador inválido: ${path}`)
  }finally{await file.close()}
  if(path.endsWith('.deb')&&process.platform==='linux'){
    const architecture=execFileSync('dpkg-deb',['--field',resolve(path),'Architecture'],{encoding:'utf8'}).trim()
    assert.equal(architecture,'amd64','Arquitetura do instalador DEB divergente')
  }
  return packageRecord(path)
}

export function productPaths(executable:string,platform:string,arch:string){
  const app=dirname(resolve(executable))
  const contents=platform==='darwin'?dirname(app):app
  const resources=join(contents,platform==='darwin'?'Resources':'resources')
  const target=packageTarget(platform,arch)
  return {contents,resources,service:join(resources,'service','main.cjs'),
    runtime:join(resources,'runtimes',target.id,'bin',target.binary)}
}

export async function productEvidence(executable:string,platform:string,arch:string):Promise<Product>{
  const paths=productPaths(executable,platform,arch)
  await verifyBinary(executable,platform,arch)
  await verifyBinary(paths.runtime,platform,arch)
  const {version}=await readJson<{version:string}>(join(paths.resources,'app','package.json'))
  const [desktop,service,runtime,inventory]=await Promise.all([
    packageRecord(executable),packageRecord(paths.service),packageRecord(paths.runtime),inspectPackContents(paths.contents),
  ])
  return {version,desktop:desktop.sha256,service:service.sha256,runtime:runtime.sha256,...inventory}
}

export async function measureInstaller(root:string,installerPath:string,productDir:string,compiler=installerCompiler(process.platform)):Promise<Measurement>{
  const {platform,arch}=process
  const {version,devDependencies}=await readJson<{version:string;devDependencies:{electron:string}}>(join(root,'package.json'))
  const target=installerFiles(version).find(item=>item.platform===platform&&item.arch===arch)
  assert.ok(target,`Destino nativo indisponível: ${platform} ${arch}`)
  const executable=join(productDir,platform==='darwin'?'Mirai.app/Contents/MacOS/Mirai':platform==='win32'?'Mirai.exe':'Mirai')
  const paths=productPaths(executable,platform,arch)
  const update=await readJson<{mode:string;teamID?:string|null}>(join(paths.resources,'app','desktop','update.json'))
  const tool=isAbsolute(compiler)||compiler.includes('/')||compiler.includes('\\')?resolve(compiler):
    (process.env.PATH??'').split(delimiter).map(directory=>join(directory,compiler)).find(candidate=>existsSync(candidate))
  assert.ok(tool,`Compilador indisponível: ${compiler}`)
  const [installer,product,toolBinary]=await Promise.all([
    readInstaller(installerPath),productEvidence(executable,platform,arch),realpath(tool).then(packageRecord),
  ])
  assert.equal(installer.file,target.file)
  assert.equal(product.version,version)
  const signing={mode:update.mode,team:update.teamID??null,app:process.env.MIRAI_MAC_APPLICATION_IDENTITY??null,
    installer:process.env.MIRAI_MAC_INSTALLER_IDENTITY??null}
  const conditions={machine:digestText(hostname()),system:`${release()} ${osVersion()}`,node:process.version,
    electron:devDependencies.electron,tool:toolBinary.sha256,
    compression:platform==='linux'?'gzip-3':platform==='win32'?'lzma2-fast-solid':'productbuild',
    signing:digestText(JSON.stringify(signing))}
  return {schema:1,...target,version,revision:sourceRevision(root),installer,conditions,product}
}

export function verifyMeasurement(record:Measurement,target:Destination,version:string,revision:string,artifact:Artifact){
  assert.match(revision,commit,'Informe uma revisão Git completa')
  assert.equal(record.schema,1)
  assert.deepEqual({platform:record.platform,arch:record.arch,file:record.file},target,'Destino do instalador divergente')
  assert.equal(record.version,version)
  assert.equal(record.revision,revision,'A medição pertence a outra revisão')
  assert.equal(artifact.file,target.file)
  assert.ok(Number.isSafeInteger(artifact.size)&&artifact.size>0)
  assert.match(artifact.sha256,sha)
  assert.deepEqual(record.installer,artifact,'O instalador diverge em bytes ou SHA-256')
  const conditions=record.conditions
  assert.ok(conditions,'A medição precisa das condições de build')
  for(const value of [conditions.machine,conditions.tool,conditions.signing])
    assert.match(value,sha,'Identidade incompleta nas condições de build')
  for(const value of [conditions.system,conditions.node,conditions.electron,conditions.compression])
    assert.ok(typeof value==='string'&&value.trim(),'Campo ausente nas condições de build')
  assert.equal(record.product.version,version)
  for(const item of [record.product.desktop,record.product.service,record.product.runtime])assert.match(item,sha)
  assert.ok(Array.isArray(record.product.packages)&&Array.isArray(record.product.forbidden),'Inventário de pacote ausente')
}

export function verifyPackMatrix(rows:PackComparison[],version:string,revision:string){
  const expected=installerFiles(version).map(targetId).sort()
  assert.deepEqual(rows.map(row=>targetId(row.target)).sort(),expected,'A matriz exige os quatro destinos sem duplicatas')
  for(const {target,before,after} of rows){
    const baseline=installerFiles(baselineVersion).find(item=>targetId(item)===targetId(target))
    assert.ok(baseline)
    verifyMeasurement(before,baseline,baselineVersion,baselineRevision,before.installer)
    verifyMeasurement(after,target,version,revision,after.installer)
    assert.deepEqual(after.conditions,before.conditions,'Instaladores compilados em condições diferentes')
    assert.equal(after.product.runtime,before.product.runtime,'Versão do Node embarcado divergente')
    assert.ok(after.installer.size<before.installer.size,`O instalador ${target.file} precisa ser menor`)
  }
}

export function verifyInstalledProof(record:InstalledProof,candidate:Measurement,revision:string){
  const {platform,arch,installer,product}=candidate
  const {serviceBuild}=record
  assert.equal(serviceBuild,product.service.slice(0,16))
  assert.deepEqual(record,{schema:1,platform,arch,revision,installer,product,serviceBuild})
  assert.deepEqual(product.forbidden,[],'Conteúdo proibido no produto instalado')
  for(const name of servicePackages(packageTarget(platform,arch)))assert.ok(product.packages.includes(name),name)
}

export function verifyAgentEvidence(record:AgentProof,provider:string,candidates:Measurement[],revision:string){
  const candidate=candidates.find(item=>targetId(item)===targetId(record))
  assert.ok(candidate,'A prova exige um destino nativo medido')
  assert.equal(record.schema,1)
  assert.equal(record.provider,provider)
  assert.equal(record.revision,revision)
  assert.match(record.clientVersion,/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/)
  assert.deepEqual(record.installer,candidate.installer,'A prova usou outro instalador')
  assert.equal(record.service,candidate.product.service)
  assert.equal(record.recalled,true,'A resposta de retomada não recuperou o desafio da primeira conversa')
  for(const turn of [record.first,record.resumed]){
    assert.ok(Number.isSafeInteger(turn.pid)&&turn.pid>1)
    for(const item of [turn.thread,turn.turn,turn.answer])assert.match(item,sha)
  }
  assert.equal(record.resumed.thread,record.first.thread,'A retomada perdeu o ID nativo')
  assert.notEqual(record.resumed.pid,record.first.pid)
  assert.notEqual(record.resumed.turn,record.first.turn)
}

export async function loadPackMatrix(root:string,version:string,revision:string){
  assert.match(revision,commit)
  const rows=await Promise.all(installerFiles(version).map(async target=>{
    const id=targetId(target)
    const baseline=installerFiles(baselineVersion).find(item=>targetId(item)===id)!
    const [before,after,oldFile,newFile]=await Promise.all([
      readJson<Measurement>(join(root,'baseline',id+'.json')),readJson<Measurement>(join(root,'current',id+'.json')),
      readInstaller(join(root,'baseline',baseline.file)),readInstaller(join(root,'current',target.file)),
    ])
    verifyMeasurement(before,baseline,baselineVersion,baselineRevision,oldFile)
    verifyMeasurement(after,target,version,revision,newFile)
    assert.ok(before.product.forbidden.includes('@anthropic-ai/claude-agent-sdk')&&
      before.product.forbidden.includes('@github/copilot-sdk'),'A referência precisa conter os dois SDKs')
    return {target,before,after}
  }))
  return rows
}

export async function readJson<T>(path:string):Promise<T>{
  return JSON.parse(await readFile(path,'utf8'))
}

export async function writeProof(directory:string,name:string,record:object){
  await mkdir(directory,{recursive:true})
  await writeFile(join(directory,name+'.json'),JSON.stringify(record,null,2)+'\n')
}
