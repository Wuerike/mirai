require('../src/preload.ts')
const { contextBridge } = require('electron')

const prefix='--mirai-fixture-platform='
const platform=process.argv.find(arg=>arg.startsWith(prefix))?.slice(prefix.length)
if(platform)contextBridge.executeInMainWorld({
  func:value=>{Object.defineProperty(navigator,'platform',{value})},
  args:[platform],
})
