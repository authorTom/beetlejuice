#!/usr/bin/env node
// Recovery hatch for a locked-out administrator. Sets a password on an existing
// account, or creates the account if the instance has none.
//
//   npm run set-password -- you@example.com 'a new passphrase'
//
// Run it on the host holding the data directory. In Docker:
//   docker compose exec beetlejuice node server/set-password.mjs you@example.com 'new passphrase'

import { createUser, findUserByEmail, setPassword, destroyAllSessions } from './auth.mjs'
import { DATA_DIR } from './db.mjs'

const [email, password] = process.argv.slice(2)

if (!email || !password) {
  console.error('Usage: node server/set-password.mjs <email> <password>')
  process.exit(1)
}
if (password.length < 10) {
  console.error('Please use a password of at least 10 characters.')
  process.exit(1)
}

const existing = findUserByEmail(email)

if (existing) {
  await setPassword(existing.id, password)
  // Anyone signed in with the old password is signed out: this command exists
  // to take an account back, which is not much use if the other party stays in.
  destroyAllSessions(existing.id)
  console.log(`Password updated for ${existing.email}. All existing sessions were signed out.`)
} else {
  const user = await createUser({ email, name: '', password })
  console.log(`Created administrator ${user.email}.`)
}

console.log(`(data: ${DATA_DIR})`)
process.exit(0)
