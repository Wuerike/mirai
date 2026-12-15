const [provider, behavior, ...args] = process.argv.slice(2)
if (behavior === 'login-fixture') {
  require('node:fs').appendFileSync(args[0], provider + ' ' + args.slice(1).join(' ') + '\n')
  console.log('fixture-only-auth-secret')
} else if (args.join(' ') === '--version') {
  if (behavior === 'broken') process.exit(2)
  console.log(provider === 'claude' ? '2.1.337 (Claude Code)' : '1.19.6')
} else if (provider === 'claude' && args.join(' ') === 'auth status --json') {
  if (behavior === 'old') process.exit(2)
  const loggedIn = behavior === 'signed-in'
  console.log(JSON.stringify({ loggedIn }))
  process.exitCode = loggedIn ? 0 : 1
} else {
  process.exitCode = 2
}
