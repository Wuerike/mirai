import {test,expect} from 'vitest'
import {resolveLinkPath} from '../../apps/service/src/files/links'
test('WT16 resolve links de arquivo na pasta da sessão',()=>{
  expect(resolveLinkPath('/tmp/atv','file:///tmp/atv/nota%20A.md#L4')).toBe('/tmp/atv/nota A.md')
  expect(resolveLinkPath('/tmp/atv','nota%20B.md')).toBe('/tmp/atv/nota B.md')
  expect(resolveLinkPath('/tmp/atv','/tmp/atv/nota.md')).toBe('/tmp/atv/nota.md')
  expect(()=>resolveLinkPath('/tmp/atv','C:%5Cnota.md')).toThrow('Caminho inválido')
})
