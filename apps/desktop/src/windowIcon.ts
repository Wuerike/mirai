import { nativeImage, type BrowserWindow } from 'electron'
import { join } from 'node:path'

export const iconPath = join(__dirname, '../ui/mirai.png')
const applied = new WeakMap<BrowserWindow, string>()
let mask: Electron.NativeImage | undefined

export function updateWindowIcon(window: BrowserWindow, accent: string, path = iconPath) {
  if (applied.get(window) === accent) return
  mask ??= nativeImage.createFromPath(path).resize({width: 128, quality: 'best'})
  const pixels = mask.toBitmap()
  const rgb = Number.parseInt(accent.slice(1), 16)
  // Electron uses premultiplied BGRA on Windows and Linux.
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255
    pixels[i] = Math.round((rgb & 255) * alpha)
    pixels[i + 1] = Math.round(((rgb >> 8) & 255) * alpha)
    pixels[i + 2] = Math.round((rgb >> 16) * alpha)
  }
  window.setIcon(nativeImage.createFromBitmap(pixels, mask.getSize()))
  applied.set(window, accent)
}
