export class Refus extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const refuser = (message) => { throw new Refus(400, message) }

export function texte(v, nom, max, requis = false, multiligne = false) {
  if (v != null && typeof v !== 'string') refuser(`${nom} est invalide.`)
  let s = (v ?? '').normalize('NFC').toWellFormed()
  s = multiligne ? s.replace(/[^\P{Cc}\n\t]/gu, '') : s.replace(/[\p{Cc}\s]+/gu, ' ')
  s = s.trim()
  if (requis && !s) refuser(`${nom} est obligatoire.`)
  if (s.length > max) refuser(`${nom} est trop long (${max} caractères maximum).`)
  return s
}

export function motDePasse(v) {
  if (typeof v !== 'string' || v.length < 8) refuser('Le mot de passe doit faire au moins 8 caractères.')
  if (v.length > 200) refuser('Le mot de passe est trop long.')
  return v
}

export const uuid = (v) =>
  typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : refuser('Identifiant invalide.')

export function jour(v, nom) {
  if (typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v)) {
    const d = new Date(v + 'T00:00:00Z')
    if (!isNaN(d) && d.toISOString().startsWith(v)) return v
  }
  return refuser(`${nom} est invalide.`)
}

export const heure = (v) =>
  !v ? '' : typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : refuser("L'heure est invalide.")

export const centimes = (v, nom) =>
  Number.isInteger(v) && v >= 0 && v <= 10_000_000 ? v : refuser(`${nom} est invalide (100 000 € maximum).`)

export function liste(v, max) {
  if (!Array.isArray(v) || v.length > max || v.some((x) => !x || typeof x !== 'object')) refuser('Échéances invalides.')
  return v
}

const MOYENS = ['especes', 'carte', 'virement', 'cheque', 'paypal', 'mobile']
export const moyen = (v) => (!v ? '' : MOYENS.includes(v) ? v : refuser('Moyen de paiement inconnu.'))
