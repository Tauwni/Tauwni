/* HTML sûr : toute valeur insérée est échappée, sauf un résultat de html`` */
class Brut { constructor(s) { this.s = s } toString() { return this.s } }
const ECHAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const rendre = (v) => v instanceof Brut ? v.s : Array.isArray(v) ? v.map(rendre).join('')
  : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => ECHAP[c])
export const html = (parts, ...vals) => new Brut(parts.reduce((s, p, i) => s + p + (i < vals.length ? rendre(vals[i]) : ''), ''))

/* Dates : toujours des chaînes AAAA-MM-JJ dans le fuseau du téléphone */
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const midi = (s) => { const [a, m, j] = s.split('-').map(Number); return new Date(a, m - 1, j, 12) }
export const aujourdhui = () => iso(new Date())
export const plusJours = (s, n) => { const d = midi(s); d.setDate(d.getDate() + n); return iso(d) }
export function plusMois(s, n) {
  const d = midi(s), j = d.getDate()
  d.setDate(1); d.setMonth(d.getMonth() + n)
  d.setDate(Math.min(j, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return iso(d)
}
export const ecartJours = (a, b) => Math.round((midi(a) - midi(b)) / 86400000)
const fmt = (s, o) => new Intl.DateTimeFormat('fr-FR', o).format(midi(s))
export const dateCourte = (s) => fmt(s, { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== aujourdhui().slice(0, 4) && { year: 'numeric' }) })
export const nomMois = (s) => fmt(s, { month: 'long', year: 'numeric' })
export const jourSemaine = (s) => fmt(s, { weekday: 'short' }).replace('.', '')
export const jourMois = (s) => ({ j: Number(s.slice(8)), m: fmt(s, { month: 'short' }).replace('.', '') })
export function dateRelative(s) {
  const n = ecartJours(s, aujourdhui())
  return n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : n === -1 ? 'hier' : dateCourte(s)
}

/* Montants : centimes entiers partout, euros seulement à l'écran */
export const euros = (c) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100)
export const enSaisie = (c) => (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ',')
export function lireMontant(s) {
  const t = String(s).replace(/[\s€]/g, '').replace(',', '.')
  return /^\d{1,6}(\.\d{0,2})?$/.test(t) ? Math.round(Number(t) * 100) : null
}

export const cle = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const uid = () => crypto.randomUUID()
export const somme = (l, f) => l.reduce((s, x) => s + f(x), 0)
export const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`

export const MOYENS = { especes: 'Espèces', carte: 'Carte', virement: 'Virement', cheque: 'Chèque', paypal: 'PayPal', mobile: 'Lydia / Wero' }

const TRACES = {
  accueil: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  prestations: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  echeances: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3.5 2',
  clients: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c.6-4 3.8-5.5 8-5.5s7.4 1.5 8 5.5',
  formules: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01',
  plus: 'M12 5v14M5 12h14', croix: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7',
  tel: 'M6 3h4l1.5 5-2.5 1.5a11 11 0 005.5 5.5L16 12.5l5 1.5v4c0 1.5-1 3-3 3C10 21 3 14 3 6c0-2 1.5-3 3-3z',
  sms: 'M4 5h16v11h-9l-4 4v-4H4z', reglages: 'M5 8h8M17 8h2M5 16h2M11 16h8M15 6v4M9 14v4',
}
export const icone = (n) => html`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${TRACES[n]}"/></svg>`
