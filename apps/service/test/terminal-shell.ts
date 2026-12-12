import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { stripVTControlCharacters } from 'node:util'
import { spawn } from '@lydell/node-pty'
import { nativeTools } from '../src/environment/native'

test('terminal sem SHELL inicia o interpretador local em um PTY real', { timeout: 10000 }, async t => {
  const env = { ...process.env }
  delete env.SHELL
  const args = process.platform === 'win32'
    ? ['/d', '/c', 'echo MIRAI_TERMINAL_OK']
    : ['-c', 'echo MIRAI_TERMINAL_OK']
  const terminal = spawn(nativeTools(env).shell, args, { cwd: tmpdir(), env, cols: 100, rows: 24 })
  let output = ''
  const data = terminal.onData(chunk => { output += chunk })
  t.after(() => { data.dispose(); terminal.kill() })
  const exit = await new Promise<number>(resolve => terminal.onExit(({ exitCode }) => resolve(exitCode)))
  assert.equal(exit, 0)
  assert.match(stripVTControlCharacters(output), /^\s*MIRAI_TERMINAL_OK\s*$/m)
})
