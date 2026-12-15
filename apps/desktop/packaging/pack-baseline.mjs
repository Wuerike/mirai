import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {baselineRevision,baselineVersion,measureInstaller,targetId,writeProof} from './pack-evidence.ts'
import {installerFiles} from './targets.ts'

const string={type:'string'}
const {values}=parseArgs({options:{source:string,out:string}})
assert.ok(values.source&&values.out,'Informe --source e --out para medir a referência')
const {platform,arch}=process
const target=installerFiles(baselineVersion).find(item=>item.platform===platform&&item.arch===arch)
assert.ok(target,'Destino nativo sem instalador')
const root=resolve(values.source)
const measurement=await measureInstaller(root,join(root,'dist/installers',target.file),
  join(root,'dist/packages','Mirai-'+targetId(target)))
assert.equal(measurement.revision,baselineRevision,'Use o código-fonte limpo de 11009c3')
await writeProof(values.out,targetId(target),measurement)
console.log('Referência medida:',target.file,measurement.installer.size,'bytes',measurement.installer.sha256)
