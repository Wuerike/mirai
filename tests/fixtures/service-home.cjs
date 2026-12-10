// The service and any detached children inherit this test user's home.
const { join } = require('node:path')
const { mkdirSync } = require('node:fs')
const testHome = join(process.argv[4], 'test-home')
mkdirSync(testHome, { recursive: true })
process.env.HOME = testHome
process.env.USERPROFILE = testHome
delete process.env.MIRAI_WORKSPACE_ROOT
require('../../dist/service/main.cjs')
