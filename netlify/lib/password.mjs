import { randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(_scrypt)
const N = 2 ** 15, r = 8, p = 1
const options = { N, r, p, maxmem: 64 * 1024 * 1024 }
const derive = (password, salt) => scrypt(password.normalize('NFC'), salt, 32, options)

export async function hashPassword(password) {
  const salt = randomBytes(16)
  return `${salt.toString('base64url')}.${(await derive(password, salt)).toString('base64url')}`
}

// Sans compte correspondant, on fait quand même le calcul :
// le temps de réponse ne révèle pas quels noms existent.
export async function checkPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 200) return false
  const [salt, hash] = (stored ?? '.').split('.').map((s) => Buffer.from(s, 'base64url'))
  const candidat = await derive(password, salt.length ? salt : Buffer.alloc(16))
  return hash.length === candidat.length && timingSafeEqual(hash, candidat)
}
