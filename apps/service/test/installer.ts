import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

function installerFixture(t:import('node:test').TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'mirai-deb-'))
  chmodSync(dir,0o755)
  const unpack=join(dir,'unpack'), product=join(dir,'product'), bin=join(dir,'bin'), data=join(dir,'activities')
  const resources=join(product,'resources'), runtime=join(resources,'runtimes/linux-x64/bin')
  mkdirSync(runtime,{recursive:true})
  mkdirSync(join(resources,'service'))
  mkdirSync(bin)
  mkdirSync(data);chmodSync(data,0o777)
  copyFileSync(process.execPath,join(dir,'node'))
  copyFileSync('apps/service/test/fixtures/probe-trace.cjs',join(dir,'observe.cjs'))
  writeFileSync(join(runtime,'node'),`#!/bin/sh\ncd "${dir}" || exit 1\nMIRAI_TEST_PROBE_TRACE="${data}/trace" exec "${dir}/node" --require "${dir}/observe.cjs" "$@"\n`,{mode:0o755})
  const icons = join(resources,'app/desktop/icons/midori-dark')
  mkdirSync(icons,{recursive:true})
  writeFileSync(join(resources,'app/desktop/linux-update.cjs'),'')
  for(const icon of ['mirai.svg','mirai.png']) copyFileSync(join('apps/desktop/packaging/icons/midori-dark',icon), join(icons,icon))
  writeFileSync(join(product,'chrome-sandbox'),'')
  buildSync({entryPoints:['apps/service/src/workspaces/prepare-root.ts'],outfile:join(resources,'service/prepare-root.cjs'),bundle:true,platform:'node'})
  execFileSync('sh',['apps/desktop/packaging/installers/linux.sh',product,dir,'0.0.1'])
  execFileSync('dpkg-deb',['-R',join(dir,'Mirai-0.0.1-linux-x64.deb'),unpack])
  assert.equal(statSync(join(unpack,'opt/mirai/resources/app/desktop/linux-update.cjs')).mode & 0o777,0o755)
  const wsl=Boolean(process.env.WSL_DISTRO_NAME && existsSync('/init') && existsSync('/mnt/c/Windows/System32/wsl.exe'))
  const account=process.getuid?.()===0 || wsl ? 'nobody' : userInfo().username
  // Only the standard runuser binary is launched as root. All fixture code runs as nobody.
  if(wsl && process.getuid?.()!==0) writeFileSync(join(bin,'runuser'),`#!/bin/sh
[ "$1" = -u ] && [ "$2" = nobody ] && [ "$3" = -- ] || exit 1
shift 3
exec /init /mnt/c/Windows/System32/wsl.exe wsl.exe -d "$WSL_DISTRO_NAME" -u root --exec /usr/sbin/runuser -u nobody -- "$@"
`,{mode:0o755})
  const asAccount=(args:string[])=>account===userInfo().username
    ? execFileSync(args[0],args.slice(1))
    : execFileSync(join(wsl && process.getuid?.()!==0 ? bin : '/usr/sbin','runuser'),['-u',account,'--',...args])
  t.after(()=>{try{asAccount(['rm','-rf','--',data+'/root'])}finally{rmSync(dir,{recursive:true,force:true})}})
  const root=join(data,'root')
  function prepare(path=root) {
    return execFileSync(join(unpack,'DEBIAN/postinst'),['configure'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],
      env:{...process.env,PATH:bin+':'+process.env.PATH,DPKG_ROOT:unpack,MIRAI_SERVICE_USER:account,MIRAI_WORKSPACE_ROOT:path}})
  }
  return {data,root,prepare,asAccount,trace:()=>readFileSync(join(data,'trace'),'utf8').trim().split('\n').map(line=>JSON.parse(line)),uid:Number(execFileSync('id',['-u',account],{encoding:'utf8'}))}
}

if(process.platform==='linux'){
  test('ACCESS-01 instalação cria relê e remove arquivo como a conta do serviço',t=>{
    const {root,prepare,uid,asAccount,trace}=installerFixture(t)
    assert.ok(prepare().includes(`uid ${uid}`))
    const steps=trace()
    assert.deepEqual(steps.map(step=>step.operation),['create','write','read','remove'])
    assert.ok(steps.every(step=>step.uid===uid && step.path===steps[0].path))
    assert.match(steps[1].value,/^[a-f0-9-]{36}$/)
    assert.equal(steps[2].value,steps[1].value)
    assert.equal(statSync(root).uid,uid)
    assert.equal(statSync(root).mode & 0o777,0o700)
    assert.equal(asAccount(['ls','-A',root]).toString(),'')
  })
  test('ACCESS-06 correção afeta somente pasta administrada e identidade necessária',t=>{
    const {data,root,prepare,asAccount}=installerFixture(t)
    prepare()
    const external=join(data,'externa')
    mkdirSync(external,{mode:0o555})
    symlinkSync(external,join(data,'atalho'))
    asAccount(['ln','-s',external,join(root,'atalho')])
    asAccount(['chmod','0500',root])
    prepare()
    assert.equal(statSync(root).mode & 0o777,0o700)
    assert.throws(()=>prepare(join(data,'atalho')),/ENOTDIR|ELOOP/)
    assert.deepEqual(readdirSync(external),[])
    assert.equal(statSync(external).mode & 0o777,0o555)
  })
}
