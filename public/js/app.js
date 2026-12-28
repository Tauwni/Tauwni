import { html, icone } from './util.js'
import { appel } from './api.js'
import { etat, charger, client, job } from './etat.js'
import * as vues from './vues.js'
import { ouvrirPrestation, ouvrirEncaissement, ouvrirClient, ouvrirFormule, ouvrirCompte } from './feuilles.js'
import { toast, envoyer, quandDeconnecte, quandChange, fermerPanneau } from './interface.js'

const app = document.getElementById('app')
const ONGLETS = [['accueil', 'Accueil'], ['prestations', 'Prestations'], ['echeances', 'Échéances'], ['clients', 'Clients'], ['formules', 'Formules']]
const filtres = { prestations: 'avenir', echeances: 'avenir', recherche: '' }
const onglet = () => ONGLETS.find(([id]) => id === location.hash.slice(1))?.[0] ?? 'accueil'

/* ---------- Connexion / création de compte ---------- */

let creation = false
function ecranConnexion(message = '') {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close())
  const nom = document.getElementById('nom')?.value ?? etat.user?.name ?? ''
  app.className = 'hors-ligne'
  app.innerHTML = html`<main class="connexion">
    <header><img src="icone.svg" alt="" width="72" height="72"><h1>Carnet Detailing</h1>
      <p>Tes clients, tes prestations et l'argent à encaisser, au même endroit.</p></header>
    <form id="form-connexion">
      <h2>${creation ? 'Créer un compte' : 'Se connecter'}</h2>
      <label>Nom<input id="nom" name="name" required minlength="2" maxlength="40" autocomplete="username" autocapitalize="words" value="${nom}"></label>
      <label>Mot de passe<input id="mdp" name="password" type="password" required minlength="8" maxlength="200" autocomplete="${creation ? 'new-password' : 'current-password'}">
        ${creation && html`<small>8 caractères minimum. Note-le bien : sans adresse e-mail, il ne peut pas être renvoyé.</small>`}</label>
      ${creation && html`<label>Valider le mot de passe<input id="mdp2" name="confirm" type="password" required autocomplete="new-password"></label>`}
      <p class="erreur" role="alert">${message}</p>
      <button class="principal">${creation ? 'Créer mon compte' : 'Se connecter'}</button>
      <button type="button" class="lien" id="bascule">${creation ? 'J\'ai déjà un compte' : 'Pas encore de compte ? En créer un'}</button>
    </form></main>`
  document.getElementById('bascule').onclick = () => { creation = !creation; ecranConnexion() }
  document.getElementById('form-connexion').onsubmit = async (e) => {
    e.preventDefault()
    const f = new FormData(e.target), bouton = e.submitter ?? e.target.querySelector('.principal'), erreur = e.target.querySelector('.erreur')
    erreur.textContent = ''
    if (creation && f.get('password').normalize('NFC') !== f.get('confirm').normalize('NFC')) {
      erreur.textContent = 'Les deux mots de passe ne sont pas identiques.'
      return
    }
    bouton.disabled = true
    try {
      charger(await appel('POST', creation ? 'inscription' : 'connexion', { name: f.get('name'), password: f.get('password') }))
      creation = false
      history.replaceState(null, '', location.pathname)
      afficher()
    } catch (err) {
      erreur.textContent = err.message
      bouton.disabled = false
    }
  }
}
quandDeconnecte((message) => { ecranConnexion(message); etat.user = null })

/* ---------- Écran principal ---------- */

function afficher() {
  const actif = onglet()
  app.className = 'connecte'
  app.innerHTML = html`
    <nav aria-label="Navigation"><b class="marque">Carnet Detailing</b>
      ${ONGLETS.map(([id, nom]) => html`<a href="#${id}" ${actif === id ? html`aria-current="page"` : ''}>${icone(id)}<span>${nom}</span></a>`)}</nav>
    <header class="haut"><h1>${ONGLETS.find(([id]) => id === actif)[1]}</h1>
      <button data-action="compte" class="rond" aria-label="Mon compte">${icone('reglages')}</button></header>
    <main id="contenu"></main>
    ${actif !== 'formules' && html`<button class="ajouter" data-action="nouvelle-prestation">${icone('plus')}<span>Prestation</span></button>`}`
  contenu()
}
function contenu() {
  document.getElementById('contenu').innerHTML = vues[onglet()](filtres)
}
quandChange(() => { if (etat.user) contenu() })
addEventListener('hashchange', () => { if (etat.user) { fermerPanneau(); filtres.recherche = ''; afficher(); scrollTo(0, 0) } })

const actions = {
  compte: ouvrirCompte,
  'nouvelle-prestation': (d) => ouvrirPrestation(null, d.client),
  'ouvrir-prestation': (d) => ouvrirPrestation(job(d.id)),
  encaisser: (d) => ouvrirEncaissement(etat.payments.find((p) => p.id === d.id)),
  'nouveau-client': () => ouvrirClient(null),
  'ouvrir-client': (d) => ouvrirClient(client(d.id)),
  'nouvelle-formule': () => ouvrirFormule(null),
  'ouvrir-formule': (d) => ouvrirFormule(etat.services.find((s) => s.id === d.id)),
  filtre: (d) => { filtres[onglet()] = d.valeur; contenu() },
  faite: async (d, bouton) => {
    if (await envoyer(bouton, 'POST', `prestations/${d.id}/faite`, { done: true })) toast('Prestation marquée faite')
  },
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]')
  if (b) actions[b.dataset.action](b.dataset, b)
})
document.addEventListener('input', (e) => {
  if (e.target.id !== 'recherche') return
  filtres.recherche = e.target.value
  document.getElementById('resultats').innerHTML = vues.resultats(onglet(), filtres)
})

/* ---------- Démarrage, et rafraîchissement au retour sur l'application ---------- */

async function demarrer() {
  try {
    charger(await appel('GET', 'donnees'))
    afficher()
  } catch (e) {
    if (e.status === 401) return ecranConnexion()
    app.innerHTML = html`<div class="chargement"><p>${e.message}</p><button class="principal" id="reessayer">Réessayer</button></div>`
    document.getElementById('reessayer').onclick = demarrer
  }
}
let vuLe = Date.now()
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { vuLe = Date.now(); return }
  if (!etat.user || Date.now() - vuLe < 60000 || document.querySelector('dialog[open]')) return
  try { 
    const d = await appel('GET', 'donnees')
    if (!document.querySelector('dialog[open]') && etat.user) { charger(d); if (document.activeElement?.id !== 'recherche') contenu() }
  } catch (e) { if (e.status === 401) ecranConnexion(e.message) }
})
demarrer()
