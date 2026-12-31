import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import electron from 'electron'
import {build} from 'esbuild'
import {iconFolder, officialThemes} from '../../../packages/contracts/src/themes.ts'
import {buildFixtures, desktop} from '../review/harness.mjs'

test('O build inclui ícones prontos para todos os temas oficiais', async () => {
  for (const theme of officialThemes) {
    const folder = iconFolder(theme)
    for (const file of ['mirai.svg','mirai.png','mirai.ico']) {
      const source = await readFile(join('apps/desktop/packaging/icons', folder, file))
      const built = await readFile(join('dist/desktop/icons', folder, file))
      assert.ok(source.equals(built), `${folder}/${file}`)
      if (file !== 'mirai.ico') continue
      const sizes = [16,20,24,32,40,48,64,128,256]
      assert.equal(built.readUInt16LE(2), 1)
      assert.equal(built.readUInt16LE(4), sizes.length)
      for (const [i,size] of sizes.entries()) {
        const entry = 6 + i * 16
        const offset = built.readUInt32LE(entry + 12)
        assert.equal(built[entry] || 256, size)
        assert.equal(built.toString('ascii', offset + 1, offset + 4), 'PNG')
        assert.equal(built.readUInt32BE(offset + 16), size)
        assert.equal(built.readUInt32BE(offset + 20), size)
      }
    }
  }
})

test('No Windows, avisos acompanham o tema e a atualização preserva atalhos personalizados e perfis isolados',
  {skip:process.platform !== 'win32'}, async t => {
    const dir = await mkdtemp(join(tmpdir(), 'mirai-shortcuts-'))
    t.after(() => rm(dir, {recursive:true, force:true, maxRetries:8, retryDelay:100}))
    const outfile = join(dir, 'shortcuts.cjs')
    await build({entryPoints:['apps/desktop/review/window-shortcuts.cjs'], outfile,
      bundle:true, platform:'node', external:['electron']})
    execFileSync(electron, [outfile, `--user-data-dir=${join(dir, 'Mirai')}`, '--mirai-update=test'],
      {timeout:30000})
  })

test('No Windows, o tema seleciona o ícone mesmo com destaque personalizado e após reabrir',
  {skip:process.platform !== 'win32'}, async t => {
    await buildFixtures()
    const app = await desktop(t)
    const profile = join(app.dir, 'electron')
    const settings = join(profile, 'settings.json')
    async function check(theme, custom = false) {
      const folder = resolve('dist/desktop/icons', iconFolder(theme))
      const expected = {image:join(folder,'mirai.png'), taskbar:join(folder,'mirai.ico')}
      for (let i = 0; i < 100; i++) {
        const ready = await app.eval((theme, custom) => {
          const mark = document.querySelector('.window-brand .mirai-mark')
          return document.documentElement.dataset.theme === theme && !!mark &&
            (!custom || getComputedStyle(mark).backgroundColor === 'rgb(51, 119, 204)')
        }, theme, custom)
        const icons = await app.windowIcons()
        if (ready && icons.taskbar === expected.taskbar) {
          assert.deepEqual(icons, expected)
          assert.ok(!existsSync(join(profile, 'system-icons')))
          return
        }
        await delay(80)
      }
      assert.fail(JSON.stringify({expected, actual:await app.windowIcons()}))
    }
    await check('dark')
    for (const theme of ['dark', ...officialThemes.filter(id => id !== 'dark')]) {
      await writeFile(settings, JSON.stringify({'workbench.colorTheme':theme, 'mirai.colors':{accent:'#3377cc'}}))
      await check(theme, true)
    }
    await app.restart()
    await check(officialThemes.at(-1), true)
  })
