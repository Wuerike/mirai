import {createHash} from 'node:crypto'
import {createWriteStream} from 'node:fs'
import {Readable,Transform} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import type {ReadableStream} from 'node:stream/web'
import {appError,isProviderName} from '@mirai/contracts'
import {packageTarget} from '../../../desktop/packaging/targets'
import {managedAgentEntry} from './program'

const releases={
  antigravity:'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.1-5833254750781440/',
  claude:'https://downloads.claude.ai/claude-code-releases/2.1.337/',
  codex:'https://github.com/openai/codex/releases/download/rust-v0.177.4/',
  copilot:'https://github.com/github/copilot-cli/releases/download/v1.0.126/',
  opencode:'https://github.com/anomalyco/opencode/releases/download/v1.19.6/',
}

// Anthropic's manifest and the publishers' GitHub release asset digests.
const assets={
  'win32-x64':{
    antigravity:['windows-x64/cli_windows_x64.exe','d198efc2f2b164e5f8662646967354df2ff73f7d36180ff4d5d9833a2190060b'],
    claude:['win32-x64/claude.exe','22c67de30d21ccd540329b9c81d045f023338be79ebfbce700be8656bae44a9a'],
    codex:['codex-package-x86_64-pc-windows-msvc.tar.gz','16e5d6075f1df947e1df994eef322f18b5fadba095ea61ad60b70d4553c8526a'],
    copilot:['copilot-win32-x64.zip','8d06d7d17b07b113e892e6b9b294c5f2b017a43609552673fe925ca47c67a875'],
    opencode:['opencode-windows-x64-baseline.zip','d4fc63f09bd14ee2308c05d34c231a8d09c3e945fd2e86ef4ea1a41b31dd1830'],
  },
  'linux-x64':{
    antigravity:['linux-x64/cli_linux_x64.tar.gz','773d7e6bdcd48d5d522e09ffa100b56d3247a95d570f41ad72fe4ce4dd2f963b'],
    claude:['linux-x64/claude','e102f5752019657477a0f39f9c8eed2bab7bf99e6adbbe4be10f939a8990e282'],
    codex:['codex-package-x86_64-unknown-linux-musl.tar.gz','5723c51c71532ed4b14f842a1378b1662ec893164613f639aa61a6bdb13248e9'],
    copilot:['copilot-linux-x64.tar.gz','cccd33be5ef9ccdeb6a3257079a8f8f83b62c9d567079cb77d0084bf1d66ea9a'],
    opencode:['opencode-linux-x64-baseline.tar.gz','8443113b3f3dfebf8b0fa91c4377e5519a62b9231732d9344a5df001e4a852b3'],
  },
  'darwin-x64':{
    antigravity:['darwin-x64/cli_mac_x64.tar.gz','09c458affd73bce52fb1336bd94795401dfafa2c8dbadb176ce48df89072b5a2'],
    claude:['darwin-x64/claude','c42fbaf51be2563b983cc7ec7926688fa1dc994857c1c550220b0099fcdf4d8f'],
    codex:['codex-package-x86_64-apple-darwin.tar.gz','2e2ab7331ff23b58c2cb3a16d9e8b63ffdafe67f206b81b8f82702b06551f18b'],
    copilot:['copilot-darwin-x64.tar.gz','678698e49b316487713ae45f2ef0c69eafb9720071661228516d36a246ea6bc4'],
    opencode:['opencode-darwin-x64-baseline.zip','5f08d3f7d7555fdef8025f57aef89c5bc2448460827d4e225f815a308ce6976b'],
  },
  'darwin-arm64':{
    antigravity:['darwin-arm/cli_mac_arm64.tar.gz','9308bbf606a651a87bce3aa554c29aad4f4e3f7cec3af0c1b1099a7446dfccaf'],
    claude:['darwin-arm64/claude','75b51a9f6ec341865954479a8ea2096e4831222816712b51bb32ace1ee45657f'],
    codex:['codex-package-aarch64-apple-darwin.tar.gz','3bde8796924a26ba7a424aca76c739634bad495517d605b712dbf0a1c565c32c'],
    copilot:['copilot-darwin-arm64.tar.gz','fac953d1df20b42c9706651f5ca30a723b6abcdb9e279c24c6736282540c9a00'],
    opencode:['opencode-darwin-arm64.zip','c0be3f34dde2fdcb31b25120f303c6ed5b69b828f16e5e0fbecff21a882adda1'],
  },
} as const

export function officialAgentSource(provider:unknown,platform:string,arch:string){
  if(!isProviderName(provider))throw appError('agentInstallSourceUnavailable')
  let target:string
  try{target=packageTarget(platform,arch).id}catch{throw appError('agentInstallSourceUnavailable')}
  const [asset,sha256]=assets[target as keyof typeof assets][provider]
  const entry=managedAgentEntry(provider,platform)
  const format=asset.endsWith('.zip')?'zip':asset.endsWith('.tar.gz')?'tar':'binary'
  return {url:releases[provider]+asset,sha256,entry,format}
}

export async function writeVerifiedAsset(response:Response,file:string,expected:string,signal:AbortSignal){
  if(!response.ok||!response.body)throw appError('agentInstallDownloadFailed')
  const digest=createHash('sha256')
  let bytes=0
  const verify=new Transform({
    transform(chunk:Buffer,_encoding,done){
      bytes+=chunk.length
      if(bytes>768*1024*1024){done(appError('agentInstallIntegrityFailed'));return}
      digest.update(chunk)
      done(null,chunk)
    },
  })
  await pipeline(Readable.fromWeb(response.body as ReadableStream),verify,createWriteStream(file,{flags:'wx',mode:0o600}),{signal})
  if(digest.digest('hex')!==expected)throw appError('agentInstallIntegrityFailed')
}

export async function downloadOfficialAgent(provider:unknown,platform:string,arch:string,file:string,signal:AbortSignal,request=fetch){
  const source=officialAgentSource(provider,platform,arch)
  let url=new URL(source.url)
  for(let redirects=0;redirects<3;redirects++){
    const response=await request(url,{signal,redirect:'manual',credentials:'omit'})
    const location=response.headers.get('location')
    if(response.status<300||response.status>=400||!location){
      await writeVerifiedAsset(response,file,source.sha256,signal)
      return source
    }
    await response.body?.cancel()
    url=new URL(location,url)
    if(url.protocol!=='https:'||url.port||url.username||url.password||
      url.hostname!=='release-assets.githubusercontent.com'||provider==='claude')throw appError('agentInstallSourceUnavailable')
  }
  throw appError('agentInstallSourceUnavailable')
}
