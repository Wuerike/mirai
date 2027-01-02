import { globSync, readFileSync } from 'node:fs'
import ts from 'typescript'

const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const terms = process.argv.slice(2).map(normalize)
const files = globSync(['apps/*/test/**/*.{mjs,ts,tsx}', 'scripts/*.test.mjs']).sort()

// Importing the suites would start fixtures and require a built desktop app.
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  if (!source.includes('node:test')) continue
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  function visit(node, suite) {
    if (ts.isCallExpression(node) && node.arguments.length && ['test', 't.test'].includes(node.expression.getText(tree))) {
      const title = node.arguments[0]
      const label = ts.isStringLiteralLike(title) ? title.text : title.getText(tree)
      suite = [...suite, label.replace(/\s+/g, ' ')]
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
      const entry = `${file.replaceAll('\\', '/')}:${line + 1}  ${suite.join(' › ')}`
      if (terms.every(term => normalize(entry).includes(term))) console.log(entry)
    }
    ts.forEachChild(node, child => visit(child, suite))
  }
  visit(tree, [])
}
