import { createInterface } from 'node:readline/promises'
import { buildFixtures, desktop } from './harness.mjs'

delete process.env.ELECTRON_RUN_AS_NODE
await buildFixtures()
let cleanup
try {
  await desktop({ after: fn => { cleanup = fn } }, 'scripted', {
    visible: true,
    locale: process.argv[2] ?? 'pt-BR',
  })
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    await terminal.question('Pressione Enter para fechar o Mirai e excluir o perfil temporário.\n')
  } finally {
    terminal.close()
  }
} finally {
  await cleanup?.()
}
