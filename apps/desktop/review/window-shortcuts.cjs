const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {randomUUID} = require('node:crypto')
const {mkdirSync, readFileSync} = require('node:fs')
const {join, resolve} = require('node:path')
const {app, BrowserWindow, shell} = require('electron')

// Exercise real .lnk files under the temporary test directory only.
app.setPath('appData', __dirname)
app.setName('Mirai')
app.whenReady().then(async () => {
  assert.equal(app.getPath('appData'), __dirname)
  assert.equal(app.getPath('userData'), join(__dirname, 'Mirai'))
  assert.ok(app.commandLine.hasSwitch('user-data-dir'))
  const {updateWindowsIcon, windowsNotificationIdentity} = require('../src/windowsIcon.ts')
  const {iconFolder, officialThemes} = require('../../../packages/contracts/src/themes.ts')
  const window = new BrowserWindow({show:false})
  const icons = resolve('dist/desktop/icons')
  // Use a disposable sender, separate from both the installation and npm start.
  const id = 'dev.mirai.desktop.test.' + randomUUID()
  const key = 'HKCU\\Software\\Classes\\AppUserModelId\\' + id
  const reg = (action, ...args) => execFileSync(join(process.env.SystemRoot, 'System32', 'reg.exe'),
    [action, key, ...args], {encoding:'utf8', windowsHide:true})
  const update = windowsNotificationIdentity(id)
  const image = theme => join(icons, iconFolder(theme), 'mirai.png')
  try {
    for (const theme of officialThemes) {
      await update(image(theme))
      assert.match(reg('query','/v','DisplayName'), /REG_SZ\s+Mirai\s*$/)
      assert.ok(reg('query','/v','IconUri').trim().endsWith(join(iconFolder(theme), 'mirai.png')))
    }
    await Promise.all(['light','sumire-dark','dark'].map(theme => update(image(theme))))
    assert.ok(reg('query','/v','IconUri').trim().endsWith(join('midori-dark', 'mirai.png')))
  } finally {
    reg('delete','/f')
  }
  const apply = theme => updateWindowsIcon(window, join(icons, theme, 'mirai.ico'), icons)
  function shortcut(folder) {
    const path = join(__dirname, 'Microsoft', folder)
    mkdirSync(path, {recursive:true})
    const file = join(path, 'Mirai.lnk')
    assert.ok(shell.writeShortcutLink(file, 'create', {target:process.execPath, appUserModelId:'dev.mirai.desktop'}))
    return file
  }
  const start = shortcut('Windows/Start Menu/Programs')
  const pinned = shortcut('Internet Explorer/Quick Launch/User Pinned/TaskBar')
  apply('midori-light')
  assert.equal(shell.readShortcutLink(start).icon, '')

  Object.defineProperty(app, 'isPackaged', {value:true})
  apply('sumire-light')
  for (const file of [start, pinned]) {
    assert.equal(shell.readShortcutLink(file).icon, join(icons, 'sumire-light', 'mirai.ico'))
  }
  assert.ok(shell.writeShortcutLink(pinned, 'update', {target:process.execPath, args:'--user-data-dir="C:\\Other Profile"'}))
  const customized = readFileSync(pinned)
  apply('sakura-dark')
  assert.equal(shell.readShortcutLink(start).icon, join(icons, 'sakura-dark', 'mirai.ico'))
  assert.deepEqual(readFileSync(pinned), customized)

  const updated = readFileSync(start)
  app.setPath('userData', join(__dirname, 'isolated'))
  apply('midori-dark')
  assert.deepEqual(readFileSync(start), updated)
}).then(() => app.quit(), error => {
  console.error(error)
  app.exit(1)
})
