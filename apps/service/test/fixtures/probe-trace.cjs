// The disposable installer runtime runs this observer as the account named by the postinst.
const fs = require('node:fs')
const { basename } = require('node:path')
const original = { ...fs }
const probes = new Map()
const isProbe = path => typeof path === 'string' && basename(path).startsWith('.mirai-write-')
const record = (operation, path, value) => original.appendFileSync(process.env.MIRAI_TEST_PROBE_TRACE,
  JSON.stringify({ operation, path, value, uid: process.getuid() }) + '\n')

fs.openSync = (path, flags, ...rest) => {
  const fd = original.openSync(path, flags, ...rest)
  if (isProbe(path) && flags === 'wx') {
    probes.set(fd, path)
    record('create', path)
  }
  return fd
}
fs.writeFileSync = (fd, value, ...rest) => {
  original.writeFileSync(fd, value, ...rest)
  if (probes.has(fd)) record('write', probes.get(fd), value)
}
fs.closeSync = fd => {
  probes.delete(fd)
  return original.closeSync(fd)
}
fs.readFileSync = (path, ...rest) => {
  const value = original.readFileSync(path, ...rest)
  if (isProbe(path)) record('read', path, value)
  return value
}
fs.unlinkSync = path => {
  original.unlinkSync(path)
  if (isProbe(path)) record('remove', path)
}
require('node:module').syncBuiltinESMExports()
