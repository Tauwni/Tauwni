export class ErreurApi extends Error {
  constructor(status, message) { super(message); this.status = status }
}

// Une requête à la fois : les réponses arrivent dans l'ordre, l'écran ne recule jamais.
let file = Promise.resolve()
export function appel(...args) {
  const r = file.then(() => requete(...args))
  file = r.catch(() => {})
  return r
}

async function requete(method, chemin, corps) {
  let r
  const arret = new AbortController(), minuterie = setTimeout(() => arret.abort(), 20000)
  try {
    r = await fetch('/api/' + chemin, { method, signal: arret.signal,
      headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(corps ?? {}) })
  } catch {
    throw new ErreurApi(0, 'Pas de connexion. Rien n\'a été perdu, réessaie dans un instant.')
  } finally {
    clearTimeout(minuterie)
  }
  const data = await r.json().catch(() => ({ error: 'Erreur du serveur. Réessaie dans un instant.' }))
  if (!r.ok) throw new ErreurApi(r.status, data.error)
  return data
}
