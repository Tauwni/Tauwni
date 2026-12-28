import { html, icone, euros, aujourdhui, plusJours, plusMois, dateRelative, dateCourte, nomMois, jourMois, jourSemaine, ecartJours,
  somme, cle, pluriel, MOYENS } from './util.js'
import { etat, client, job, paiements, reste, jobsDe, enRetard } from './etat.js'

const vide = (titre, texte, bouton) => html`<div class="vide"><h2>${titre}</h2><p>${texte}</p>${bouton}</div>`
const bouton = (action, texte) => html`<button class="principal" data-action="${action}">${texte}</button>`
const section = (titre, droite, contenu) => html`<section><div class="titre"><h2>${titre}</h2><span>${droite}</span></div><ul>${contenu}</ul></section>`
const recherche = (f, quoi) => html`<input type="search" id="recherche" value="${f.recherche}" placeholder="Chercher ${quoi}" aria-label="Chercher ${quoi}" autocomplete="off">`
const onglets = (actif, choix) => html`<div class="filtres">${choix.map(([v, n]) =>
  html`<button data-action="filtre" data-valeur="${v}" aria-pressed="${String(v === actif)}">${n}</button>`)}</div>`

function bloc(date) {
  const { j, m } = jourMois(date)
  return html`<span class="date"><small>${jourSemaine(date)}</small><b>${j}</b><small>${m}</small></span>`
}

function etatPaiement(j) {
  const liste = paiements(j.id), du = reste(j.id)
  if (!j.amount) return html`<em class="ok">Offert</em>`
  if (!du) return html`<em class="ok">Payé</em>`
  if (liste.some(enRetard)) return html`<em class="retard">Retard</em>`
  return html`<em>${du < j.amount ? `Reste ${euros(du)}` : 'À payer'}</em>`
}

const ligneJob = (j) => html`<li class="ligne">
  <button class="corps" data-action="ouvrir-prestation" data-id="${j.id}">${bloc(j.date)}
    <span class="texte"><b>${client(j.client_id).name}</b><span>${[j.time, j.service_name, j.vehicle].filter(Boolean).join(' · ')}</span></span>
    <span class="montant"><b>${euros(j.amount)}</b>${etatPaiement(j)}</span></button>
  ${!j.done && j.date <= aujourdhui() && html`<button class="faire" data-action="faite" data-id="${j.id}">${icone('check')}Marquer faite</button>`}</li>`

function ligneEcheance(p) {
  const j = job(p.job_id), c = client(j.client_id), liste = paiements(j.id), retard = enRetard(p)
  const n = retard ? ecartJours(aujourdhui(), p.due_date) : 0
  const quand = p.paid_on ? `Encaissé ${dateRelative(p.paid_on)} · ${MOYENS[p.method]}`
    : retard ? `En retard de ${pluriel(n, 'jour')}` : `À payer ${dateRelative(p.due_date)}`
  const message = `Bonjour ${c.name}, petit rappel pour le règlement de ${euros(p.amount)} (${j.service_name} du ${dateCourte(j.date)}). Merci !`
  return html`<li class="ligne">
    <button class="corps" data-action="ouvrir-prestation" data-id="${j.id}">
      <span class="texte"><b>${c.name}</b><span class="${retard ? 'rouge' : ''}">${quand}</span>
        <span>${j.service_name}${liste.length > 1 && ` · échéance ${liste.indexOf(p) + 1} sur ${liste.length}`}</span></span>
      <span class="montant"><b>${euros(p.amount)}</b></span></button>
    ${!p.paid_on && html`<span class="cotes">
      ${c.phone && html`<a class="rond" href="sms:${c.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(message)}" aria-label="Envoyer un rappel par SMS à ${c.name}">${icone('sms')}</a>`}
      <button class="encaisser" data-action="encaisser" data-id="${p.id}">Encaisser</button></span>`}</li>`
}

/* ---------- Accueil ---------- */

export function accueil() {
  const auj = aujourdhui(), mois = auj.slice(0, 7), impayes = etat.payments.filter((p) => !p.paid_on), retards = impayes.filter(enRetard)
  const encaisse = (m) => somme(etat.payments.filter((p) => p.paid_on?.startsWith(m)), (p) => p.amount)
  if (!etat.jobs.length) return html`${!etat.services.length
    ? vide('Commence par tes formules', 'Donne un nom et un prix à chaque formule. Tu n\'auras plus qu\'à la choisir pour remplir une prestation.', bouton('nouvelle-formule', 'Créer une formule'))
    : vide('Tout est prêt', 'Ajoute ta première prestation, passée ou à venir. Le client est créé en même temps.', bouton('nouvelle-prestation', 'Ajouter une prestation'))}`
  const aVenir = etat.jobs.filter((j) => !j.done && j.date >= auj)
  const oubliees = etat.jobs.filter((j) => !j.done && j.date < auj)
  return html`<img class="voiture" src="voiture.jpg" alt="" width="1000" height="582"><div class="bilan">
      <p class="grand"><span>Encaissé en ${nomMois(auj).split(' ')[0]}</span><b>${euros(encaisse(mois))}</b>
        <small>${euros(encaisse(plusMois(mois + '-01', -1).slice(0, 7)))} le mois dernier</small></p>
      <a href="#echeances"><span>À encaisser</span><b>${euros(somme(impayes, (p) => p.amount))}</b>
        <small class="${retards.length ? 'alerte' : ''}">${retards.length ? `dont ${euros(somme(retards, (p) => p.amount))} en retard` : 'aucun retard'}</small></a></div>
    ${oubliees.length > 0 && section('Passées, à confirmer', '', oubliees.map(ligneJob))}
    ${section('À venir', aVenir.length ? pluriel(aVenir.length, 'prestation') : '', aVenir.length ? aVenir.slice(0, 6).map(ligneJob)
      : html`<li class="rien">Rien de prévu pour le moment.</li>`)}
    ${aVenir.length > 6 && html`<a class="lien" href="#prestations">Voir toutes les prestations</a>`}
    ${retards.length > 0 && section('Paiements en retard', '', retards.slice(0, 5).map(ligneEcheance))}`
}

/* ---------- Listes avec recherche ---------- */

const contient = (q, ...champs) => { const m = cle(q).split(' '), t = cle(champs.join(' ')); return m.every((x) => t.includes(x)) }
const parMois = (liste, date) => [...liste.reduce((m, x) => {
  const k = date(x).slice(0, 7)
  return m.set(k, [...(m.get(k) ?? []), x])
}, new Map())]
const aucun = html`<p class="rien">Aucun résultat.</p>`

export function resultats(onglet, f) {
  if (onglet === 'prestations') {
    const liste = etat.jobs.filter((j) => (f.prestations === 'toutes' || j.done === (f.prestations === 'faites')) &&
      contient(f.recherche, client(j.client_id).name, j.service_name, j.vehicle, j.notes))
    if (f.prestations !== 'avenir') liste.reverse()
    if (!liste.length) return f.recherche ? (f.prestations === 'toutes' ? aucun : html`<p class="rien">Aucun résultat ici.</p><button class="secondaire" data-action="filtre" data-valeur="toutes">Chercher dans toutes</button>`) : html`<p class="rien">${f.prestations === 'faites' ? 'Aucune prestation faite.' : 'Rien de prévu pour le moment.'}</p>`
    return html`${parMois(liste, (j) => j.date).map(([m, l]) => section(nomMois(m + '-01'), euros(somme(l, (j) => j.amount)), l.map(ligneJob)))}`
  }
  if (onglet === 'clients') {
    const liste = etat.clients.filter((c) => contient(f.recherche, c.name, c.phone, c.notes, ...jobsDe(c.id).map((j) => j.vehicle)))
    if (!liste.length) return aucun
    return html`<ul>${liste.map((c) => {
      const jobs = jobsDe(c.id), du = somme(jobs, (j) => reste(j.id)), vehicules = [...new Set(jobs.map((j) => j.vehicle).filter(Boolean))]
      return html`<li class="ligne"><button class="corps" data-action="ouvrir-client" data-id="${c.id}">
        <span class="texte"><b>${c.name}</b><span>${vehicules.join(', ') || c.phone || (jobs.length ? jobs[0].service_name : 'Pas encore de prestation')}</span></span>
        <span class="montant"><b>${euros(somme(jobs, (j) => j.amount) - du)}</b>${du ? html`<em>Doit ${euros(du)}</em>` : html`<em class="ok">${pluriel(jobs.length, 'prestation')}</em>`}</span></button>
        ${c.phone && html`<span class="cotes"><a class="rond" href="tel:${c.phone.replace(/[^\d+]/g, '')}" aria-label="Appeler ${c.name}">${icone('tel')}</a></span>`}</li>`
    })}</ul>`
  }
}

export function prestations(f) {
  if (!etat.jobs.length) return vide('Aucune prestation', 'Ajoute une prestation passée ou à venir.', bouton('nouvelle-prestation', 'Ajouter une prestation'))
  return html`${onglets(f.prestations, [['avenir', 'À faire'], ['faites', 'Faites'], ['toutes', 'Toutes']])}${recherche(f, 'une prestation')}
    <div id="resultats">${resultats('prestations', f)}</div>`
}

export function clients(f) {
  const ajouter = html`<button class="secondaire" data-action="nouveau-client">${icone('plus')}Client</button>`
  if (!etat.clients.length) return vide('Aucun client', 'Les clients s\'ajoutent tout seuls quand tu crées une prestation. Tu peux aussi en ajouter un ici.', bouton('nouveau-client', 'Ajouter un client'))
  return html`<div class="barre">${recherche(f, 'un client')}${ajouter}</div><div id="resultats">${resultats('clients', f)}</div>`
}

export function echeances(f) {
  const auj = aujourdhui(), semaine = plusJours(auj, 7), tete = onglets(f.echeances, [['avenir', 'À encaisser'], ['payees', 'Encaissées']])
  const groupe = (titre, l) => l.length > 0 && section(titre, euros(somme(l, (p) => p.amount)), l.map(ligneEcheance))
  if (f.echeances === 'payees') {
    const l = etat.payments.filter((p) => p.paid_on).sort((a, b) => b.paid_on.localeCompare(a.paid_on))
    return html`${tete}${l.length ? parMois(l, (p) => p.paid_on).map(([m, x]) => groupe(nomMois(m + '-01'), x)) : html`<p class="rien">Aucun paiement encaissé.</p>`}`
  }
  const l = etat.payments.filter((p) => !p.paid_on)
  return html`${tete}${l.length ? html`${groupe('En retard', l.filter(enRetard))}
    ${groupe('Dans les 7 jours', l.filter((p) => p.due_date >= auj && p.due_date <= semaine))}
    ${groupe('Plus tard', l.filter((p) => p.due_date > semaine))}` : html`<p class="rien">Tout est encaissé.</p>`}`
}

export function formules() {
  if (!etat.services.length) return vide('Aucune formule', 'Donne un nom et un prix à chaque formule. Le montant se remplira tout seul dans tes prestations.', bouton('nouvelle-formule', 'Créer une formule'))
  return html`<div class="barre fin"><button class="secondaire" data-action="nouvelle-formule">${icone('plus')}Formule</button></div>
    <ul>${etat.services.map((s) => html`<li class="ligne"><button class="corps" data-action="ouvrir-formule" data-id="${s.id}">
      <span class="texte"><b>${s.name}</b><span class="multi">${s.description}</span></span><span class="montant"><b>${euros(s.price)}</b></span></button></li>`)}</ul>`
}
