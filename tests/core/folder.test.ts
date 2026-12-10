import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from 'vitest'
import { activityFolder } from '../../apps/service/src/workspaces/folder'

test('WS-02 normaliza título vazio acentuado e longo', () => {
  const base = mkdtempSync(join(tmpdir(),'mirai-preview-'))
  try {
    for (const [title,folder] of [[' Áção / CÓPIA! ','acao-copia'],['💡','workspace'],['','workspace'],['Ü'.repeat(90),'u'.repeat(64)]]) {
      expect(activityFolder(base,title)).toBe(join(base,folder))
      expect(readdirSync(base)).toHaveLength(0)
      expect(activityFolder(base,title,true)).toBe(join(base,folder))
      rmSync(join(base,folder),{recursive:true})
    }
  } finally { rmSync(base,{recursive:true,force:true}) }
})

test('WS-03 reserva sufixos livres sob concorrência', async () => {
  const base = mkdtempSync(join(tmpdir(),'mirai-reserve-'))
  const title = 'a'.repeat(85)
  const name = (n:number) => 'a'.repeat(64-(n===1 ? 0 : String(n).length+1))+(n===1?'':'-'+n)
  try {
    for (const n of [1,3,4,5,6,7,8,9]) mkdirSync(join(base,name(n)))
    writeFileSync(join(base,name(10)),'ocupado')
    expect(basename(activityFolder(base,title))).toBe(name(2))
    const reserve = () => promisify(execFile)(process.execPath, ['--input-type=module','-e',
      "import {activityFolder} from './apps/service/src/workspaces/folder.ts'; console.log(activityFolder(process.argv[1],process.argv[2],true))",base,title])
    const results = await Promise.all([reserve(),reserve(),reserve()])
    expect(new Set(results.map(r=>basename(r.stdout.trim())))).toEqual(new Set([name(2),name(11),name(12)]))
    expect(readdirSync(base)).toHaveLength(12)
  } finally {rmSync(base,{recursive:true,force:true})}
})
