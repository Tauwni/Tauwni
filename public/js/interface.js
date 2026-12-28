import { html, icone } from './util.js'
import { appel } from './api.js'
import { charger } from './etat.js'

let deconnecte = () => {}, change = () => {}
export const quandDeconnecte = (f) => { deconnecte = f }
export const quandChange = (f) => { change = f }
export const forcerDeconnexion = (m) => deconnecte(m)

let minuterie
export function toast(message, erreur = false) {
  const t = document.getElementById('toast')
  t.textContent = message
  t.className = 'visible' + (erreur ? ' ko' : '')
  clearTimeout(minuterie)
  minuterie = setTimeout(() => { t.className = '' }, erreur ? 6000 : 2500)
}

/* Envoie une action et met l'écran à jour. Rend true si elle est enregistrée. */
export async function envoyer(bouton, method, chemin, corps, montrer = (m) => toast(m, true)) {
  if (bouton.disabled) return false
  bouton.disabled = true
  try {
    charger(await appel(method, chemin, corps))
    change()
    return true
  } catch (e) {
    if (e.status === 401) deconnecte(e.message)
    else montrer(e.message)
    // L'élément a changé ailleurs : on recharge derrière pour repartir du bon état.
    if (e.status === 404 || e.status === 409) appel('GET', 'donnees').then((d) => { charger(d); change() }, () => {})
    return false
  } finally {
    bouton.disabled = false
  }
}

/* Question : rend la valeur choisie, ou '' si annulé */
export function choisirEntre(texte, options) {
  const d = document.getElementById('question')
  d.innerHTML = html`<p id="question-texte">${texte}</p><div class="actions">
    <button value="" autofocus>Annuler</button>${options.map(([v, n, classe]) => html`<button value="${v}" class="${classe}">${n}</button>`)}</div>`
  d.returnValue = ''
  d.showModal()
  return new Promise((ok) => {
    d.onclick = (e) => { const b = e.target.closest('button'); if (b) d.close(b.value) }
    d.onclose = () => ok(d.returnValue)
  })
}

export const demander = async (texte, oui) => (await choisirEntre(texte, [['oui', oui, 'danger']])) === 'oui'

/* Bouton retour du téléphone : ferme le panneau si rien n'est en cours de saisie */
let retour = () => {}
export const fermerPanneau = () => retour()

/* Panneau de saisie. Le quitter avec des modifications demande confirmation. */
export function feuille(titre, corps) {
  const d = document.getElementById('feuille')
  d.innerHTML = html`<header><h2 id="feuille-titre">${titre}</h2>
    <button type="button" class="rond" data-fermer aria-label="Fermer">${icone('croix')}</button></header>${corps}`
  let modifie = false
  const quitter = async () => {
    if (!modifie || (await demander('Quitter sans enregistrer ?', 'Quitter'))) d.close()
  }
  d.oninput = () => { modifie = true }
  d.oncancel = (e) => { if (e.target === d) { e.preventDefault(); quitter() } }
  d.onclick = async (e) => {
    if (e.target.closest('[data-fermer]')) return quitter()
    const b = e.target.closest('[data-action]')
    if (!b || !modifie) return
    e.stopPropagation()
    if (await demander('Quitter sans enregistrer ?', 'Quitter')) { modifie = false; b.click() }
  }
  retour = () => { if (!modifie) d.close() }
  if (!d.open) d.showModal()
  d.scrollTop = 0
  return { d, fermer: () => d.close(), modifie: () => { modifie = true } }
}
