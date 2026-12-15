import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { wslProfile } from '../src/providers/program'

test('Codex no WSL encontra binários do perfil sem enviar o banner para o protocolo', {skip:process.platform!=='linux'}, t => {
  const root = mkdtempSync(join(tmpdir(), 'mirai wsl profile-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  const bin = join(root, 'guest bin')
  mkdirSync(bin)
  const script = (path:string, body:string) => writeFileSync(path, '#!/bin/sh\n' + body, {mode:0o700})
  script(join(root,'getent'), 'echo "test:x:1000:1000::/tmp:$GUEST_ROOT/bash"')
  script(join(root,'bash'), 'test "$1" = "-ilc" || exit 1\nprintf "welcome to the guest shell\\n%s\\n" "$GUEST_ROOT/guest bin:$PATH"')
  script(join(bin,'codex'), 'printf "rpc:%s" "$1"')
  const out = execFileSync('/bin/sh', ['-c', wslProfile, 'mirai', 'codex'], {
    encoding:'utf8', env:{...process.env,PATH:root+':/usr/bin:/bin',GUEST_ROOT:root}
  })
  const [binary,path] = out.trim().split('\n')
  assert.equal(binary, join(bin,'codex'))
  assert.equal(path.split(':')[0], bin)
  assert.equal(execFileSync(binary, ['app-server'], {encoding:'utf8',env:{PATH:path}}), 'rpc:app-server')
})
