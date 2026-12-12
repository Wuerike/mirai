import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startInWslProfile } from '../src/providers/codex'

test('Codex no WSL encontra binários do perfil sem enviar o banner para o protocolo', {skip:process.platform!=='linux'}, t => {
  const root = mkdtempSync(join(tmpdir(), 'mirai wsl profile-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  const bin = join(root, 'guest bin')
  mkdirSync(bin)
  const script = (path:string, body:string) => writeFileSync(path, '#!/bin/sh\n' + body, {mode:0o700})
  script(join(root,'getent'), 'echo "test:x:1000:1000::/tmp:$GUEST_ROOT/bash"')
  script(join(root,'bash'), 'test "$1" = "-ilc" || exit 1\nprintf "welcome to the guest shell\\n%s\\n" "$GUEST_ROOT/guest bin:$PATH"')
  script(join(bin,'codex'), 'printf "rpc:%s" "$1"')
  const out = execFileSync('/bin/sh', ['-c', startInWslProfile], {
    encoding:'utf8', env:{...process.env,PATH:root+':/usr/bin:/bin',GUEST_ROOT:root}
  })
  assert.equal(out, 'rpc:app-server')
})
