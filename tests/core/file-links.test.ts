import {test,expect} from 'vitest'
import {resolveLinkPath} from '../../apps/service/src/files/links'
test('WT16 normaliza caminhos Windows e WSL no ambiente da sessão',()=>{
  expect(resolveLinkPath('C:\\Mirai\\atv','file:///C:/Mirai/atv/nota%20A.md#L4',true)).toBe('C:\\Mirai\\atv\\nota A.md')
  expect(resolveLinkPath('C:\\Mirai\\atv','C:%5CMirai%5Catv%5Cnota.md',true)).toBe('C:\\Mirai\\atv\\nota.md')
  expect(resolveLinkPath('/mnt/c/Mirai/atv','/mnt/c/Mirai/atv/nota.md',false)).toBe('/mnt/c/Mirai/atv/nota.md')
})
