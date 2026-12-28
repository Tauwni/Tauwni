import { randomBytes, createHash } from 'node:crypto'
import { getDatabase } from '@netlify/database'
import { hashPassword, checkPassword } from '../lib/password.mjs'
import { Refus, texte, uuid, jour, heure, centimes, liste, moyen, motDePasse } from '../lib/validation.mjs'

export const config = { path: '/api/*' }

const COOKIE = 'session'
const JOURS_SESSION = 60
const MAX_CORPS = 100_000

let pool
function db() {
  if (!pool) {
    pool = getDatabase().pool
    // Postgres coupe les connexions inactives : sans écouteur, cela arrêterait la fonction.
    pool.on('error', (e) => console.error('Connexion inactive coupée', e.message))
  }
  return pool
}
const rows = async (sql, args) => (await db().query(sql, args)).rows
const sha = (s) => createHash('sha256').update(s).digest('hex')

async function transaction(fn) {
  const c = await db().connect()
  let casse
  try {
    await c.query('BEGIN')
    const r = await fn(c)
    await c.query('COMMIT')
    return r
  } catch (e) {
    await c.query('ROLLBACK').catch((err) => { casse = err })
    throw e
  } finally {
    c.release(casse)
  }
}

/* ---------- Comptes et sessions ---------- */

const cookie = (req, token, age) => {
  const { hostname } = new URL(req.url)
  const local = hostname === 'localhost' || hostname === '127.0.0.1'
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${local ? '' : '; Secure'}`
}
const lireToken = (req) =>
  (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)

async function ouvrirSession(req, user) {
  const token = randomBytes(32).toString('base64url')
  await rows(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + $3 * interval '1 day')`,
    [sha(token), user.id, JOURS_SESSION])
  await rows('DELETE FROM sessions WHERE expires_at < now()')
  return json({ user: { name: user.name }, ...(await donnees(user.id)) }, 200, cookie(req, token, JOURS_SESSION * 86400))
}

async function utilisateur(req) {
  const token = lireToken(req)
  if (!token) throw new Refus(401, 'Connecte-toi pour continuer.')
  const [u] = await rows(
    `SELECT u.id, u.name, u.password_hash, s.token_hash,
            s.expires_at < now() + $2 * interval '1 day' AS a_prolonger
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha(token), JOURS_SESSION / 2])
  if (!u) throw new Refus(401, 'Ta session a expiré. Reconnecte-toi.')
  return { ...u, token }
}

// On note l'essai avant de compter : des requêtes simultanées ne passent pas au travers.
async function limiter(key, max, minutes) {
  const [{ id }] = await rows('INSERT INTO attempts (key) VALUES ($1) RETURNING id', [key])
  const [{ n }] = await rows(
    `SELECT count(*)::int AS n FROM attempts WHERE key = $1 AND at > now() - $2 * interval '1 minute'`, [key, minutes])
  if (n > max) {
    // Un essai refusé ne prolonge pas l'attente.
    await rows('DELETE FROM attempts WHERE id = $1', [id])
    throw new Refus(429, `Trop d'essais. Réessaie dans ${minutes} minutes.`)
  }
}

// En IPv6, un même abonné dispose de tout un bloc /64 : on compte par bloc.
function reseau(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [debut, fin] = ip.split('::')
  const a = debut ? debut.split(':') : [], b = fin ? fin.split(':') : []
  const blocs = fin === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return blocs.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')
}

const cleNom = (nom) => nom.normalize('NFKC').toLocaleLowerCase('fr')

async function inscription(req, body, ip) {
  const name = texte(body.name, 'Le nom', 40, true)
  if (name.length < 2) throw new Refus(400, 'Le nom doit faire au moins 2 caractères.')
  const password = motDePasse(body.password)
  await limiter(`inscription|${ip}`, 10, 60)
  const [user] = await rows(
    `INSERT INTO users (name, name_key, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (name_key) DO NOTHING RETURNING id, name`, [name, cleNom(name), await hashPassword(password)])
  if (!user) throw new Refus(409, 'Ce nom est déjà pris. Choisis-en un autre ou connecte-toi.')
  return ouvrirSession(req, user)
}

async function connexion(req, body, ip) {
  const cle = cleNom(texte(body.name, 'Le nom', 40, true))
  const parNom = `connexion|${ip}|${sha(cle)}`
  await rows(`DELETE FROM attempts WHERE at < now() - interval '1 day'`)
  await limiter(`connexion|${ip}`, 40, 15)
  await limiter(parNom, 8, 15)
  const [user] = await rows('SELECT id, name, password_hash FROM users WHERE name_key = $1', [cle])
  if (!(await checkPassword(body.password, user?.password_hash))) throw new Refus(401, 'Nom ou mot de passe incorrect.')
  await rows('DELETE FROM attempts WHERE key = $1', [parNom])
  return ouvrirSession(req, user)
}

async function verifierMdp(user, password) {
  await limiter(`verif|${user.id}`, 8, 15)
  if (!(await checkPassword(password, user.password_hash))) throw new Refus(403, 'Mot de passe actuel incorrect.')
  await rows('DELETE FROM attempts WHERE key = $1', [`verif|${user.id}`])
}

/* ---------- Données ---------- */

async function donnees(userId) {
  const [clients, services, jobs, payments] = await Promise.all([
    rows('SELECT id, name, phone, notes FROM clients WHERE user_id = $1 ORDER BY lower(name), id', [userId]),
    rows('SELECT id, name, price, description FROM services WHERE user_id = $1 ORDER BY price, lower(name), id', [userId]),
    rows(`SELECT id, rev, client_id, service_id, service_name, vehicle, date::text AS date, time, done, amount, notes
            FROM jobs WHERE user_id = $1 ORDER BY jobs.date, time, created_at`, [userId]),
    rows(`SELECT id, job_id, amount, due_date::text AS due_date, paid_on::text AS paid_on, method
            FROM payments WHERE user_id = $1 ORDER BY payments.due_date, id`, [userId]),
  ])
  return { clients, services, jobs, payments }
}

const enregistrerClient = (q, userId, c) => q.query(
  `INSERT INTO clients (id, user_id, name, phone, notes) VALUES ($1, $2, $3, $4, $5)
   ON CONFLICT (id) DO UPDATE SET name = $3, phone = $4, notes = $5 WHERE clients.user_id = $2 RETURNING id`,
  [c.id, userId, c.name, c.phone, c.notes])

const lireClient = (id, b) => ({
  id: uuid(id),
  name: texte(b.name, 'Le nom du client', 80, true),
  phone: texte(b.phone, 'Le téléphone', 30),
  notes: texte(b.notes, 'La note', 2000, false, true),
})

const introuvable = () => new Refus(404, "Cet élément n'existe plus. Recharge la page.")
const exiger = (r) => { if (!r.rowCount) throw introuvable() }

async function enregistrerPrestation(userId, id, b) {
  const job = {
    id: uuid(id),
    rev: uuid(b.rev),
    base: b.base ? uuid(b.base) : null,
    service_id: b.service_id ? uuid(b.service_id) : null,
    service_name: texte(b.service_name, 'La formule', 80, true),
    vehicle: texte(b.vehicle, 'Le véhicule', 80),
    date: jour(b.date, 'La date'),
    time: heure(b.time),
    done: b.done === true,
    amount: centimes(b.amount, 'Le montant'),
    notes: texte(b.notes, 'La note', 2000, false, true),
  }
  const payments = liste(b.payments, 24).map((p) => {
    const paid_on = p.paid_on ? jour(p.paid_on, "La date d'encaissement") : null
    const method = moyen(p.method)
    if (paid_on && !method) throw new Refus(400, 'Choisis le moyen de paiement.')
    const amount = centimes(p.amount, "Le montant de l'échéance")
    if (!amount) throw new Refus(400, 'Chaque échéance doit avoir un montant.')
    return { id: uuid(p.id), amount, due_date: jour(p.due_date, "La date d'échéance"), paid_on, method }
  })
  if (payments.reduce((s, p) => s + p.amount, 0) !== job.amount)
    throw new Refus(400, 'Le total des échéances doit être égal au montant de la prestation.')
  const nouveau = b.new_client ? lireClient(b.new_client.id, b.new_client) : null
  const clientId = nouveau ? nouveau.id : uuid(b.client_id)

  await transaction(async (q) => {
    if (nouveau) exiger(await enregistrerClient(q, userId, nouveau))
    const valeurs = [job.id, userId, clientId, job.service_id, job.service_name, job.vehicle, job.date, job.time, job.done, job.amount, job.notes, job.rev]
    const champs = `client_id = $3, service_id = $4, service_name = $5, vehicle = $6,
      date = $7, time = $8, done = $9, amount = $10, notes = $11, rev = $12`
    // Même `rev` déjà enregistrée : c'est un renvoi après une coupure réseau, on l'accepte.
    const r = job.base
      ? await q.query(`UPDATE jobs SET ${champs} WHERE id = $1 AND user_id = $2 AND rev IN ($12, $13) RETURNING id`, [...valeurs, job.base])
      : await q.query(
        `INSERT INTO jobs (id, user_id, client_id, service_id, service_name, vehicle, date, time, done, amount, notes, rev)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO UPDATE SET ${champs} WHERE jobs.user_id = $2 AND jobs.rev = $12 RETURNING id`, valeurs)
    if (!r.rowCount) throw new Refus(409, 'Cette prestation a changé sur un autre appareil. Ferme-la et rouvre-la pour voir la dernière version.')
    await q.query('DELETE FROM payments WHERE job_id = $1 AND user_id = $2', [job.id, userId])
    for (const p of payments) await q.query(
      `INSERT INTO payments (id, user_id, job_id, amount, due_date, paid_on, method) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [p.id, userId, job.id, p.amount, p.due_date, p.paid_on, p.method])
  })
}

/* ---------- Routes ---------- */

const json = (data, status = 200, setCookie) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', ...(setCookie && { 'set-cookie': setCookie }) },
})

async function lireCorps(req) {
  if (!(req.headers.get('content-type') ?? '').startsWith('application/json')) throw new Refus(415, 'Format non pris en charge.')
  const brut = await req.text()
  if (brut.length > MAX_CORPS) throw new Refus(413, 'Envoi trop volumineux.')
  let body
  try { body = JSON.parse(brut) } catch { /* refusé juste après */ }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refus(400, 'Requête invalide.')
  return body
}

async function router(req, ip) {
  const [ressource, id, action] = new URL(req.url).pathname.replace(/^\/api\//, '').split('/')
  const route = `${req.method} ${ressource}${action ? '/' + action : ''}`
  if (req.headers.get('sec-fetch-site') === 'cross-site') throw new Refus(403, 'Requête refusée.')
  const body = req.method === 'GET' ? {} : await lireCorps(req)

  if (route === 'POST inscription') return inscription(req, body, ip)
  if (route === 'POST connexion') return connexion(req, body, ip)
  if (route === 'POST deconnexion') {
    await rows('DELETE FROM sessions WHERE token_hash = $1', [sha(lireToken(req) ?? '')])
    return json({ ok: true }, 200, cookie(req, '', 0))
  }

  const user = await utilisateur(req)
  let nouveauCookie
  switch (route) {
    case 'GET donnees':
      if (user.a_prolonger) {
        await rows(`UPDATE sessions SET expires_at = now() + $2 * interval '1 day' WHERE token_hash = $1`, [user.token_hash, JOURS_SESSION])
        nouveauCookie = cookie(req, user.token, JOURS_SESSION * 86400)
      }
      break
    case 'POST mot-de-passe': {
      const nouveau = motDePasse(body.password)
      await verifierMdp(user, body.current)
      await rows('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await hashPassword(nouveau)])
      await rows('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [user.id, user.token_hash])
      break
    }
    case 'DELETE compte':
      await verifierMdp(user, body.current)
      await rows('DELETE FROM users WHERE id = $1', [user.id])
      return json({ ok: true }, 200, cookie(req, '', 0))
    case 'PUT clients':
      exiger(await enregistrerClient(db(), user.id, lireClient(id, body)))
      break
    case 'DELETE clients':
      await db().query('DELETE FROM clients WHERE id = $1 AND user_id = $2', [uuid(id), user.id])
      break
    case 'PUT formules':
      exiger(await db().query(
        `INSERT INTO services (id, user_id, name, price, description) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET name = $3, price = $4, description = $5 WHERE services.user_id = $2 RETURNING id`,
        [uuid(id), user.id, texte(body.name, 'Le nom de la formule', 80, true), centimes(body.price, 'Le prix'),
          texte(body.description, 'La description', 500, false, true)]))
      break
    case 'DELETE formules':
      await db().query('DELETE FROM services WHERE id = $1 AND user_id = $2', [uuid(id), user.id])
      break
    case 'PUT prestations':
      await enregistrerPrestation(user.id, id, body)
      break
    case 'DELETE prestations':
      await db().query('DELETE FROM jobs WHERE id = $1 AND user_id = $2', [uuid(id), user.id])
      break
    case 'POST prestations/faite':
      exiger(await db().query('UPDATE jobs SET done = $3, rev = gen_random_uuid() WHERE id = $1 AND user_id = $2', [uuid(id), user.id, body.done === true]))
      break
    case 'POST echeances/encaisser': {
      const method = moyen(body.method)
      if (!method) throw new Refus(400, 'Choisis le moyen de paiement.')
      exiger(await db().query(
        `WITH p AS (UPDATE payments SET paid_on = $3, method = $4 WHERE id = $1 AND user_id = $2 RETURNING job_id)
         UPDATE jobs SET rev = gen_random_uuid() FROM p WHERE jobs.id = p.job_id RETURNING jobs.id`,
        [uuid(id), user.id, jour(body.paid_on, "La date d'encaissement"), method]))
      break
    }
    default:
      throw new Refus(404, 'Adresse inconnue.')
  }
  // Chaque action renvoie l'état complet : l'écran est toujours à jour avec la base.
  return json({ user: { name: user.name }, ...(await donnees(user.id)) }, 200, nouveauCookie)
}

export default async (req, context) => {
  try {
    return await router(req, reseau(context?.ip || 'inconnue'))
  } catch (e) {
    if (e instanceof Refus) return json({ error: e.message }, e.status)
    if (e.code === '23503' && req.method === 'DELETE')
      return json({ error: 'Ce client a des prestations. Supprime-les d\'abord.' }, 409)
    if (e.code === '23503' || e.code === '23505')
      return json({ error: 'Un élément lié a été modifié ou supprimé entre-temps. Recharge la page.' }, 409)
    console.error(e)
    return json({ error: 'Erreur du serveur. Réessaie dans un instant.' }, 500)
  }
}
