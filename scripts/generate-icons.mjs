import {app, BrowserWindow} from 'electron'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {defaultTheme, iconFolder, officialThemes} from '../packages/contracts/src/themes.ts'

const windowsSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const macSizes = {icp4:16, icp5:32, icp6:64, ic07:128, ic08:256, ic09:512, ic10:1024, ic11:32, ic12:64, ic13:256, ic14:512}

// ICO and ICNS both accept PNG frames. Render every size from the vector artwork.
function ico(frames) {
  const directory = Buffer.alloc(6 + 16 * windowsSizes.length)
  directory.writeUInt16LE(1, 2)
  directory.writeUInt16LE(windowsSizes.length, 4)
  let offset = directory.length
  const images = windowsSizes.map((width, i) => {
    const png = frames.get(width)
    const entry = 6 + 16 * i
    directory[entry] = directory[entry + 1] = width === 256 ? 0 : width
    directory.writeUInt16LE(1, entry + 4)
    directory.writeUInt16LE(32, entry + 6)
    directory.writeUInt32LE(png.length, entry + 8)
    directory.writeUInt32LE(offset, entry + 12)
    offset += png.length
    return png
  })
  return Buffer.concat([directory, ...images])
}

function icns(frames) {
  function chunk(type, data) {
    const header = Buffer.alloc(8)
    header.write(type)
    header.writeUInt32BE(data.length + 8, 4)
    return Buffer.concat([header, data])
  }
  const images = Object.entries(macSizes).map(([type, width]) => chunk(type, frames.get(width)))
  return chunk('icns', Buffer.concat(images))
}

// Runs in an isolated Chromium page so every theme uses the actual CSS cascade.
async function render(theme, source, sizes) {
  const root = document.documentElement
  root.dataset.theme = theme
  const accent = getComputedStyle(root).getPropertyValue('--accent').trim()
  if (!/^#[a-f0-9]{6}$/i.test(accent)) throw Error(`Cor inválida para ${theme}`)
  const ink = {dark:'#095b5e', light:'#b5e7bb'}[theme] ?? (theme.endsWith('-dark') ? '#000000' : '#ffffff')
  const mark = source.trim().replace('<svg ', '<svg x="7" y="7" width="86" height="86" ')
    .replace('fill="#095b5e"', `fill="${ink}"`)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="512" height="512">
  <title>Mirai</title>
  <rect width="100" height="100" rx="24" fill="${accent}"/>
  ${mark}
</svg>\n`
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await image.decode()
  const canvas = document.createElement('canvas')
  const frames = sizes.map(size => {
    canvas.width = canvas.height = size
    canvas.getContext('2d').drawImage(image, 0, 0, size, size)
    return [size, canvas.toDataURL('image/png').split(',')[1]]
  })
  return {svg, frames}
}

async function generate() {
  await app.whenReady()
  const window = new BrowserWindow({show:false, webPreferences:{sandbox:true}})
  await window.loadURL('about:blank')
  await window.webContents.insertCSS(await readFile('apps/ui/src/styles/tokens.css', 'utf8'))
  const source = await readFile('apps/ui/public/mirai.svg', 'utf8')
  for (const theme of officialThemes) {
    const folder = join('apps/desktop/packaging/icons', iconFolder(theme))
    const sizes = new Set([...windowsSizes, 512])
    if (theme === defaultTheme) for (const size of Object.values(macSizes)) sizes.add(size)
    const args = JSON.stringify([theme, source, [...sizes]])
    const result = await window.webContents.executeJavaScript(`(${render})(...${args})`)
    const frames = new Map(result.frames.map(([size, png]) => [size, Buffer.from(png, 'base64')]))
    await mkdir(folder, {recursive:true})
    await writeFile(join(folder, 'mirai.svg'), result.svg)
    await writeFile(join(folder, 'mirai.png'), frames.get(512))
    await writeFile(join(folder, 'mirai.ico'), ico(frames))
    if (theme === defaultTheme) await writeFile(join(folder, 'mirai.icns'), icns(frames))
    console.log(folder)
  }
}
generate().then(() => app.quit()).catch(error => { console.error(error); app.exit(1) })
