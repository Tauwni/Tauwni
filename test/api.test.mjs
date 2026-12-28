import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as id } from 'node:crypto'
import { demarrer } from '../scripts/serveur.mjs'

let s
before(async () => { s = await demarrer() })
after(() => s.arreter())

let ip = 1
function navigateur() {
  let cookie = ''
  const monIp = `10.0.0.${ip++}`
  return async (method, path, body, headers = {}) => {
    const r = await fetch(`${s.url}/api/${path}`, { method, body: body && JSON.stringify(body),
      headers: { 'content-type': 'application/json', cookie, 'x-test-ip': monIp, ...headers } })
    const c = r.headers.get('set-cookie')
    if (c) cookie = c.split(';')[0]
    return { status: r.status, setCookie: c, ...(await r.json()) }
  }
}
async function compte(name) {
  const n = navigateur()
  assert.equal((await n('POST', 'inscription', { name, password: 'motdepasse1' })).status, 200)
  return n
}
const prestation = (x = {}) => ({ rev: id(), base: null, new_client: { id: id(), name: 'Léa Martin', phone: '0600000000' }, service_name: 'Complet',
  vehicle: 'Clio', date: '2026-12-28', time: '09:30', done: false, amount: 15000, notes: '',
  payments: [{ id: id(), amount: 15000, due_date: '2026-12-28', paid_on: null, method: '' }], ...x })

test('inscription, déconnexion, connexion', async () => {
  const n = navigateur()
  assert.equal((await n('GET', 'donnees')).status, 401)
  assert.equal((await n('POST', 'inscription', { name: 'Max', password: 'court' })).status, 400)
  const r = await n('POST', 'inscription', { name: 'Max', password: 'motdepasse1' })
  assert.equal(r.user.name, 'Max')
  assert.match(r.setCookie, /HttpOnly; SameSite=Lax/)
  assert.equal((await navigateur()('POST', 'inscription', { name: ' MAX ', password: 'motdepasse1' })).status, 409)
  assert.equal((await n('POST', 'deconnexion', {})).status, 200)
  assert.equal((await n('GET', 'donnees')).status, 401)
  assert.equal((await n('POST', 'connexion', { name: 'max', password: 'mauvais-mdp' })).status, 401)
  assert.equal((await n('POST', 'connexion', { name: 'max', password: 'motdepasse1' })).status, 200)
})

test('le mot de passe est haché et le jeton de session aussi', async () => {
  await compte('Hache')
  const { rows } = await s.base.query(`SELECT password_hash, token_hash FROM users JOIN sessions ON user_id = users.id WHERE name = 'Hache'`)
  assert.ok(!rows[0].password_hash.includes('motdepasse1'))
  assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/)
})

test('les essais de connexion sont limités', async () => {
  await compte('Cible')
  const n = navigateur()
  for (let i = 0; i < 8; i++) assert.equal((await n('POST', 'connexion', { name: 'Cible', password: 'faux-faux' })).status, 401)
  assert.equal((await n('POST', 'connexion', { name: 'Cible', password: 'motdepasse1' })).status, 429)
})

test('prestation : création, modification, encaissement, suppression', async () => {
  const n = await compte('Presta')
  const j = id(), p = prestation()
  let r = await n('PUT', `prestations/${j}`, p)
  assert.equal(r.status, 200)
  assert.equal(r.jobs[0].date, '2026-12-28')
  assert.equal(r.clients[0].name, 'Léa Martin')
  r = await n('PUT', `prestations/${j}`, p) // renvoi après coupure réseau : pas de doublon
  assert.deepEqual([r.jobs.length, r.clients.length, r.payments.length], [1, 1, 1])
  r = await n('POST', `prestations/${j}/faite`, { done: true })
  assert.equal(r.jobs[0].done, true)
  r = await n('POST', `echeances/${p.payments[0].id}/encaisser`, { paid_on: '2026-12-29', method: 'carte' })
  assert.deepEqual([r.payments[0].paid_on, r.payments[0].method], ['2026-12-29', 'carte'])
  assert.equal((await n('DELETE', `clients/${r.clients[0].id}`, {})).status, 409)
  r = await n('DELETE', `prestations/${j}`, {})
  assert.deepEqual([r.jobs.length, r.payments.length], [0, 0])
  assert.equal((await n('DELETE', `clients/${p.new_client.id}`, {})).clients.length, 0)
})

test('une ancienne version ne peut pas écraser un encaissement', async () => {
  const n = await compte('Conflit')
  const j = id(), p = prestation()
  const { rev } = (await n('PUT', `prestations/${j}`, p)).jobs[0]
  await n('POST', `echeances/${p.payments[0].id}/encaisser`, { paid_on: '2026-12-29', method: 'carte' })
  const vieux = { ...p, rev: id(), base: rev, notes: 'ancienne page' }
  assert.equal((await n('PUT', `prestations/${j}`, vieux)).status, 409)
  const etat = await n('GET', 'donnees')
  assert.equal(etat.payments[0].paid_on, '2026-12-29')
  const neuf = { ...vieux, base: etat.jobs[0].rev }
  assert.equal((await n('PUT', `prestations/${j}`, neuf)).status, 200)
  assert.equal((await n('PUT', `prestations/${j}`, neuf)).status, 200) // renvoi
  await n('DELETE', `prestations/${j}`, {})
  assert.equal((await n('PUT', `prestations/${j}`, neuf)).status, 409) // pas de résurrection
})

test('paiement en plusieurs fois : le total doit tomber juste', async () => {
  const n = await compte('Fois')
  const e = (amount, due_date) => ({ id: id(), amount, due_date, paid_on: null, method: '' })
  const bon = [e(5000, '2026-12-28'), e(5000, '2027-01-28'), e(5000, '2027-02-28')]
  assert.equal((await n('PUT', `prestations/${id()}`, prestation({ payments: bon }))).payments.length, 3)
  const r = await n('PUT', `prestations/${id()}`, prestation({ payments: bon.slice(1) }))
  assert.equal(r.status, 400)
  assert.equal((await n('GET', 'donnees')).jobs.length, 1)
})

test('refus des saisies invalides', async () => {
  const n = await compte('Invalide')
  for (const x of [{ date: '2026-02-30' }, { time: '25:00' }, { amount: -1 }, { amount: 1.5 }, { service_name: '' }, { payments: [] },
    { payments: null }, { new_client: null, client_id: 'x' }, { new_client: { id: id(), name: ' ' } }])
    assert.equal((await n('PUT', `prestations/${id()}`, prestation(x))).status, 400, JSON.stringify(x))
  assert.equal((await n('PUT', `prestations/${id()}`, prestation({ new_client: null, client_id: id() }))).status, 409)
  assert.equal((await n('GET', 'donnees')).clients.length, 0)
})

test('un compte ne peut ni voir ni toucher les données d\'un autre', async () => {
  const a = await compte('Alice'), b = await compte('Bob')
  const j = id(), f = id(), p = prestation()
  await a('PUT', `formules/${f}`, { name: 'Intérieur', price: 8000 })
  await a('PUT', `prestations/${j}`, { ...p, service_id: f })
  assert.equal((await b('GET', 'donnees')).jobs.length, 0)
  const refus = [
    await b('PUT', `prestations/${j}`, prestation()),
    await b('PUT', `prestations/${id()}`, prestation({ new_client: null, client_id: p.new_client.id })),
    await b('PUT', `prestations/${id()}`, prestation({ service_id: f })),
    await b('PUT', `prestations/${id()}`, prestation({ payments: p.payments })),
    await b('PUT', `clients/${p.new_client.id}`, { name: 'Volé' }),
    await b('PUT', `formules/${f}`, { name: 'Volée', price: 1 }),
    await b('POST', `prestations/${j}/faite`, { done: true }),
    await b('POST', `echeances/${p.payments[0].id}/encaisser`, { paid_on: '2026-12-28', method: 'carte' }),
  ]
  for (const r of refus) assert.ok([404, 409].includes(r.status), JSON.stringify(r))
  for (const x of [`prestations/${j}`, `formules/${f}`, `clients/${p.new_client.id}`]) await b('DELETE', x, {})
  const r = await a('GET', 'donnees')
  assert.deepEqual([r.jobs[0].done, r.jobs[0].service_id, r.clients[0].name, r.services[0].name, r.payments[0].paid_on],
    [false, f, 'Léa Martin', 'Intérieur', null])
})

test('modifier ou supprimer une formule garde l\'historique', async () => {
  const n = await compte('Formule')
  const f = id()
  await n('PUT', `formules/${f}`, { name: 'Complet', price: 15000 })
  await n('PUT', `prestations/${id()}`, prestation({ service_id: f }))
  let r = await n('PUT', `formules/${f}`, { name: 'Complet+', price: 20000 })
  assert.deepEqual([r.jobs[0].service_name, r.jobs[0].amount], ['Complet', 15000])
  r = await n('DELETE', `formules/${f}`, {})
  assert.deepEqual([r.services.length, r.jobs[0].service_id, r.jobs[0].service_name], [0, null, 'Complet'])
})

test('changer le mot de passe déconnecte les autres appareils ; suppression du compte', async () => {
  const n = await compte('Mdp'), autre = navigateur()
  await autre('POST', 'connexion', { name: 'Mdp', password: 'motdepasse1' })
  assert.equal((await n('POST', 'mot-de-passe', { current: 'faux-faux', password: 'nouveau-mdp' })).status, 403)
  assert.equal((await n('POST', 'mot-de-passe', { current: 'motdepasse1', password: 'nouveau-mdp' })).status, 200)
  assert.equal((await autre('GET', 'donnees')).status, 401)
  await n('PUT', `prestations/${id()}`, prestation())
  assert.equal((await n('DELETE', 'compte', { current: 'motdepasse1' })).status, 403)
  assert.equal((await n('DELETE', 'compte', { current: 'nouveau-mdp' })).status, 200)
  const { rows } = await s.base.query(`SELECT count(*)::int AS n FROM users WHERE name = 'Mdp'`)
  assert.equal(rows[0].n, 0)
})

test('les requêtes venant d\'un autre site sont refusées', async () => {
  const n = await compte('Csrf')
  assert.equal((await n('PUT', `formules/${id()}`, { name: 'x', price: 1 }, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await n('PUT', `formules/${id()}`, { name: 'x', price: 1 }, { 'content-type': 'text/plain' })).status, 415)
})
