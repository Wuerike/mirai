// ConPTY connects this program to xterm. Raw input gives the fixture control over echo.
const { writeFileSync } = require('node:fs')
const [file, mode] = process.argv.slice(2)
let input = ''
process.stdin.setRawMode(true)
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => {
  for (const char of chunk) {
    if (char === '\r' || char === '\n') {
      writeFileSync(file, input)
      process.stdin.setRawMode(false)
      process.stdout.write('\r\nDONE' + mode + '\r\n', () => process.exit(0))
      return
    }
    input += char
    if (mode === 'echo') process.stdout.write(char)
  }
})
process.stdout.write('READY' + mode + '\r\n')
