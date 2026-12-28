import { html, icone, uid, euros, enSaisie, lireMontant, aujourdhui, plusJours, ecartJours, plusMois, dateCourte, cle, somme, pluriel, MOYENS } from './util.js'
import { appel } from './api.js'
import { etat, client, paiements, reste, jobsDe } from './etat.js'
import { feuille, envoyer, demander, choisirEntre, toast, forcerDeconnexion } from './interface.js'

const choix = (name, options, actif) => html`<div class="choix">${options.map(([v, n, detail]) => html`<label>
  <input type="radio" name="${name}" value="${v}" ${v === actif ? html`checked` : ''}><span>${n}${detail && html`<small>${detail}</small>`}</span></label>`)}</div>`
const moyens = (name, actif) => choix(name, Object.entries(MOYENS), actif)
const pied = (supprimer, texte = 'Enregistrer') => html`<p class="erreur" role="alert"></p><div class="actions">
  ${supprimer && html`<button type="button" class="danger" id="supprimer">Supprimer</button>`}<button class="principal">${texte}</button></div>`

/* Affiche une erreur dans la feuille et la rend visible */
const erreurDans = (form) => (m) => {
  const p = form.querySelector('.erreur')
  p.textContent = m
  if (m) p.scrollIntoView({ block: 'nearest' })
}

/* ---------- Prestation ---------- */

export function ouvrirPrestation(j, clientId) {
  const auj = aujourdhui(), id = j?.id ?? uid(), nouvelIdClient = uid(), rev = uid()
  const c0 = client(j?.client_id ?? clientId)
  const jDate = j?.date ?? auj
  let lignes = j ? paiements(j.id).map((p) => ({ ...p })) : []
  let mode = lignes.length > 1 ? 'fois' : lignes[0]?.paid_on || (j && !j.amount) ? 'paye' : 'apayer'
  let faiteTouchee = Boolean(j)
  const unique = lignes[0] ?? { id: uid(), due_date: jDate, paid_on: null, method: '' }
  const services = etat.services.map((s) => [s.id, s.name, euros(s.price)])
  // Formule supprimée ou saisie à la main : on garde le nom enregistré.
  const service = j ? j.service_id ?? 'autre' : services.length ? '' : 'autre'

  const { d, fermer, modifie } = feuille(j ? 'Modifier la prestation' : 'Nouvelle prestation', html`<form id="f" novalidate>
    <fieldset><legend>Client</legend>
      <label>Nom<input id="client" autocomplete="off" maxlength="80" value="${c0?.name}" ${!j && !c0 ? html`autofocus` : ''}></label>
      <div id="suggestions"></div>
      <div class="duo"><label>Téléphone<input id="tel" type="tel" maxlength="30" autocomplete="off" value="${c0?.phone}"></label>
      <label>Véhicule<input id="vehicule" maxlength="80" autocomplete="off" value="${j?.vehicle}" placeholder="Golf 7, AB-123-CD"></label></div>
      <div id="vehicules"></div></fieldset>
    <fieldset><legend>Formule</legend>
      ${choix('service', [...services, ['autre', 'Autre']], service)}
      <label id="bloc-autre">Nom de la prestation<input id="autre" maxlength="80" value="${service === 'autre' ? j?.service_name : ''}" placeholder="Lavage complet"></label>
      <label>Montant (€)<input id="montant" inputmode="decimal" autocomplete="off" class="gros" value="${j ? enSaisie(j.amount) : ''}"></label></fieldset>
    <fieldset><legend>Date</legend>
      <div class="raccourcis"><button type="button" data-jour="-1">Hier</button><button type="button" data-jour="0">Aujourd'hui</button><button type="button" data-jour="1">Demain</button></div>
      <div class="duo"><label>Jour<input id="date" type="date" value="${jDate}"></label><label>Heure (facultatif)<input id="heure" type="time" value="${j?.time}"></label></div>
      ${choix('faite', [['non', 'À faire'], ['oui', 'Faite']], j?.done ? 'oui' : 'non')}</fieldset>
    <fieldset><legend>Paiement</legend>
      ${choix('mode', [['paye', 'Payé'], ['apayer', 'À payer'], ['fois', 'Plusieurs fois']], mode)}
      <div id="bloc-unique">${moyens('moyen', unique.method)}
        <label id="l-paye">Encaissé le<input id="paye-le" type="date" value="${unique.paid_on ?? auj}"></label>
        <label id="l-du">À payer avant le<input id="du-le" type="date" value="${unique.due_date}"></label></div>
      <div id="bloc-fois"></div></fieldset>
    <label>Note<textarea id="note" rows="2" maxlength="2000">${j?.notes}</textarea></label>
    ${pied(j)}</form>`)
  const $ = (s) => d.querySelector(s), form = $('#f'), erreur = erreurDans(form)
  const radio = (n) => form.elements[n].value
  const montant = () => lireMontant($('#montant').value)

  /* Client : reconnu par son nom, ou créé. `sur` : choisi dans la liste, pas seulement deviné. */
  let choisi = c0 ?? null, sur = Boolean(c0), telTouche = false, vehiculeTouche = Boolean(j)
  const montrerVehicules = () => {
    const v = choisi ? [...new Set(jobsDe(choisi.id).map((x) => x.vehicle).filter(Boolean))].slice(0, 4) : []
    $('#vehicules').innerHTML = v.length ? html`<div class="raccourcis">${v.map((x) => html`<button type="button" data-vehicule="${x}">${x}</button>`)}</div>` : ''
  }
  const prendreClient = (c, certain) => {
    sur = certain
    if (c !== choisi) {
      choisi = c
      if (!telTouche) $('#tel').value = c?.phone ?? ''
      if (!vehiculeTouche) $('#vehicule').value = (c && jobsDe(c.id)[0]?.vehicle) ?? ''
    }
    montrerVehicules()
  }
  $('#tel').addEventListener('input', () => { telTouche = true })
  $('#vehicule').addEventListener('input', () => { vehiculeTouche = true })
  $('#client').addEventListener('input', () => {
    const k = cle($('#client').value)
    const exact = c0 && cle(c0.name) === k ? c0 : etat.clients.find((c) => cle(c.name) === k)
    prendreClient(exact ?? null, Boolean(c0) && exact === c0)
    const l = k ? etat.clients.filter((c) => cle(c.name).includes(k)).slice(0, 5) : []
    $('#suggestions').innerHTML = html`${l.map((c) => html`<button type="button" data-client="${c.id}"><b>${c.name}</b> ${jobsDe(c.id)[0]?.vehicle || c.phone}</button>`)}
      ${k && !exact && html`<small>Nouveau client : il sera ajouté à ta liste.</small>`}`
  })
  const choisirClient = (c) => {
    telTouche = false
    $('#client').value = c.name
    $('#suggestions').innerHTML = ''
    prendreClient(c, true)
    $('#tel').value = c.phone
  }

  /* Plusieurs fois : la dernière échéance non payée absorbe la différence */
  // Tant que rien n'est retouché à la main, l'échéancier est recalculé avec le montant et la date.
  let plan = 2, manuel = lignes.length > 1
  const repartir = () => {
    const n = plan === 'acompte' ? 2 : plan, total = montant() ?? 0, depart = dateAvant
    const base = Math.floor(total / n / 100) * 100 || Math.floor(total / n)
    lignes = Array.from({ length: n }, (_, i) => ({ id: lignes[i]?.id ?? uid(), amount: i < n - 1 ? base : total - base * (n - 1),
      due_date: plan === 'acompte' && i ? plusJours(depart, 7) : plusMois(depart, i),
      paid_on: lignes[i]?.paid_on ?? null, method: lignes[i]?.method ?? '' }))
    dessinerFois()
  }
  let dateAvant = jDate
  const dessinerFois = () => {
    $('#bloc-fois').innerHTML = html`<div class="raccourcis">${[2, 3, 4].map((n) => html`<button type="button" data-fois="${n}">${n} fois</button>`)}
        <button type="button" data-fois="acompte">Acompte + solde</button></div>
      <ol class="echeancier">${lignes.map((p, i) => html`<li data-i="${i}">
        <label>Montant (€)<input data-c="amount" inputmode="decimal" value="${p.amount ? enSaisie(p.amount) : ''}"></label>
        <label>${p.paid_on !== null ? 'Encaissé le' : 'À payer le'}<input data-c="date" type="date" value="${p.paid_on ?? p.due_date}"></label>
        <label>Moyen<select data-c="method"><option value="">À choisir</option>${Object.entries(MOYENS).map(([v, n]) => html`<option value="${v}" ${v === p.method ? html`selected` : ''}>${n}</option>`)}</select></label>
        <label class="case"><input data-c="paye" type="checkbox" ${p.paid_on !== null ? html`checked` : ''}>Payée</label>
        ${lignes.length > 2 && html`<button type="button" class="rond" data-retirer aria-label="Retirer l'échéance ${i + 1}">${icone('croix')}</button>`}</li>`)}</ol>
      ${lignes.length < 24 && html`<button type="button" class="lien" data-ligne>Ajouter une échéance</button>`}<p id="bilan-fois"></p>`
    bilanFois()
  }
  const bilanFois = () => {
    const ecart = (montant() ?? 0) - somme(lignes, (p) => p.amount ?? 0)
    const p = $('#bilan-fois')
    p.className = ecart ? 'rouge' : 'vert'
    if (!montant()) { p.className = 'rouge'; p.textContent = 'Indique d\'abord le montant de la prestation.'; return }
    p.textContent = !ecart ? 'Le total est bon.' : ecart > 0 ? `Il manque ${euros(ecart)}.` : `Il y a ${euros(-ecart)} en trop.`
  }
  const ajusterDerniere = (saufI) => {
    const i = lignes.findLastIndex((p, k) => k !== saufI && k > saufI && p.paid_on === null)
    if (i < 0) return
    const v = (montant() ?? 0) - somme(lignes.filter((_, k) => k !== i), (p) => p.amount ?? 0)
    if (v <= 0) return
    lignes[i].amount = v
    $(`[data-i="${i}"] [data-c=amount]`).value = enSaisie(v)
  }

  const maj = () => {
    $('#bloc-autre').hidden = radio('service') !== 'autre'
    $('#bloc-unique').hidden = mode === 'fois'
    $('#bloc-fois').hidden = mode !== 'fois'
    $('#l-paye').hidden = mode !== 'paye'
    $('#l-du').hidden = mode !== 'apayer'
  }
  const majDate = () => {
    const v = $('#date').value
    // Une année tapée au clavier passe par 0002, 0020… : on attend une vraie date.
    if (!/^20\d\d-/.test(v) || v === dateAvant) return
    if (!faiteTouchee) form.elements.faite.value = v < auj ? 'oui' : 'non'
    if (!payeTouche) $('#paye-le').value = v < auj ? v : auj
    if ($('#du-le').value === dateAvant) $('#du-le').value = v
    const ecart = ecartJours(v, dateAvant)
    dateAvant = v
    if (mode !== 'fois') return
    if (!manuel) return repartir()
    for (const p of lignes) if (p.paid_on === null && p.due_date && !p.dateFixee) p.due_date = plusJours(p.due_date, ecart)
    dessinerFois()
  }
  let payeTouche = Boolean(unique.paid_on)
  const changerMode = async (nouveau) => {
    const deja = somme(lignes.filter((p) => p.paid_on), (p) => p.amount ?? 0)
    if (mode === 'fois' && nouveau !== 'fois' && deja && !(await demander(nouveau === 'paye'
      ? `${euros(deja)} sont déjà encaissés. Remplacer les échéances par un seul paiement ?`
      : `${euros(deja)} déjà encaissés seront remis à payer. Continuer ?`, 'Continuer'))) {
      form.elements.mode.value = 'fois'
      return
    }
    if (nouveau === 'fois' && mode !== 'fois' && !manuel) {
      // Un paiement déjà noté devient la première échéance, encaissée.
      if (lignes.length < 2 || mode === 'paye') lignes = [{ id: unique.id, paid_on: mode === 'paye' ? $('#paye-le').value || auj : null, method: radio('moyen') }]
      mode = nouveau
      repartir()
    } else if (nouveau === 'fois') { mode = nouveau; dessinerFois() }
    mode = nouveau
    maj()
  }
  form.addEventListener('change', (e) => {
    const t = e.target
    if (t.name === 'service') {
      const s = etat.services.find((x) => x.id === t.value)
      if (s) { $('#montant').value = enSaisie(s.price); majMontant() }
    }
    if (t.name === 'faite') faiteTouchee = true
    if (t.id === 'date') majDate()
    if (t.name === 'mode') changerMode(t.value)
    if (t.id === 'paye-le') payeTouche = true
    if (t.dataset.c) manuel = true
    if (t.dataset.c === 'paye') {
      const p = lignes[t.closest('li').dataset.i]
      p.paid_on = t.checked ? auj : null
      dessinerFois()
    }
    if (t.dataset.c === 'method') lignes[t.closest('li').dataset.i].method = t.value
    if (t.dataset.c === 'date') {
      const p = lignes[t.closest('li').dataset.i]
      p[p.paid_on !== null ? 'paid_on' : 'due_date'] = t.value
      p.dateFixee = true
    }
    maj()
  })
  const majMontant = () => {
    if (mode !== 'fois') return
    if (!manuel) return repartir()
    ajusterDerniere(-1)
    bilanFois()
  }
  $('#montant').addEventListener('input', majMontant)
  $('#bloc-fois').addEventListener('input', (e) => {
    if (e.target.dataset.c !== 'amount') return
    const i = Number(e.target.closest('li').dataset.i)
    manuel = true
    lignes[i].amount = lireMontant(e.target.value)
    if (lignes[i].amount != null) ajusterDerniere(i)
    bilanFois()
  })
  form.addEventListener('click', (e) => {
    const b = e.target.closest('button'), x = b?.dataset
    if (!b) return
    if (x.client) choisirClient(client(x.client))
    else if (x.vehicule) { $('#vehicule').value = x.vehicule; vehiculeTouche = true }
    else if (x.jour) { $('#date').value = plusJours(auj, Number(x.jour)); majDate() }
    else if (x.fois) {
      if (manuel && lignes.some((p) => p.paid_on !== null)) return erreur('Une échéance est déjà payée : modifie les lignes une par une.')
      plan = x.fois === 'acompte' ? 'acompte' : Number(x.fois)
      manuel = false
      repartir()
    } else if ('ligne' in x) {
      const dern = lignes.at(-1)
      manuel = true
      const manque = Math.max(0, (montant() ?? 0) - somme(lignes, (p) => p.amount ?? 0))
      lignes.push({ id: uid(), amount: manque, due_date: plusMois(dern.due_date || dateAvant, 1), paid_on: null, method: '' })
      dessinerFois()
    } else if ('retirer' in x) { manuel = true; lignes.splice(Number(b.closest('li').dataset.i), 1); ajusterDepuisRetrait() } else return
    modifie()
  })
  const ajusterDepuisRetrait = () => { dessinerFois(); ajusterDerniere(-1); bilanFois() }

  montrerVehicules(); maj()
  if (mode === 'fois') dessinerFois()

  form.onsubmit = async (e) => {
    e.preventDefault()
    erreur('')
    const nom = $('#client').value.trim(), total = montant(), s = etat.services.find((x) => x.id === radio('service'))
    if (!nom) return erreur('Indique le nom du client.')
    if (!s && radio('service') !== 'autre') return erreur('Choisis une formule.')
    const service_name = s ? (j?.service_id === s.id ? j.service_name : s.name) : $('#autre').value.trim()
    if (!service_name) return erreur('Donne un nom à la prestation.')
    if (total == null) return erreur('Le montant est invalide. Exemple : 120 ou 89,90.')
    if (!$('#date').value) return erreur('Choisis la date.')
    let payments = []
    if (total && mode === 'fois') {
      if (lignes.some((p) => !p.due_date || p.paid_on === '')) return erreur('Chaque échéance doit avoir une date.')
      if (lignes.some((p) => !p.amount)) return erreur('Chaque échéance doit avoir un montant.')
      if (somme(lignes, (p) => p.amount) !== total) return erreur($('#bilan-fois').textContent + ' Ajuste les échéances.')
      if (lignes.some((p) => p.paid_on && !p.method)) return erreur('Choisis le moyen de paiement des échéances payées.')
      payments = lignes.map(({ dateFixee, ...p }) => p)
    } else if (total) {
      const method = radio('moyen'), paid_on = mode === 'paye' ? $('#paye-le').value : null
      if (mode === 'paye' && !method) return erreur('Choisis le moyen de paiement.')
      if (mode === 'paye' ? !paid_on : !$('#du-le').value) return erreur('Choisis la date du paiement.')
      payments = [{ id: unique.id, amount: total, due_date: $('#du-le').value || $('#date').value, paid_on, method }]
    }
    let c = choisi
    const phone = $('#tel').value.trim(), chiffres = (t) => t.replace(/\D/g, '').replace(/^(00)?33(?=\d{9}$)/, '0')
    const autreTel = c && telTouche && phone !== c.phone
    if (autreTel && !sur && c.phone && chiffres(phone) !== chiffres(c.phone)) {
      const r = await choisirEntre(`${c.name} est déjà dans ta liste avec le ${c.phone}. C'est la même personne ?`,
        [['nouveau', 'Non, nouveau client', 'secondaire'], ['meme', 'Oui, changer son numéro', 'secondaire']])
      if (!r) return
      if (r === 'nouveau') c = null
    }
    const corps = { rev, base: j?.rev ?? null, service_id: s?.id ?? null, service_name, vehicle: $('#vehicule').value, date: $('#date').value, time: $('#heure').value,
      done: radio('faite') === 'oui', amount: total, notes: $('#note').value, payments }
    // Client nouveau, ou téléphone modifié : sa fiche est enregistrée en même temps.
    if (!c) corps.new_client = { id: nouvelIdClient, name: nom, phone, notes: '' }
    else if (autreTel) corps.new_client = { id: c.id, name: c.name, phone, notes: c.notes }
    else corps.client_id = c.id
    if (await envoyer(form.querySelector('.principal'), 'PUT', `prestations/${id}`, corps, erreur)) { fermer(); toast('Prestation enregistrée') }
  }
  if (j) $('#supprimer').onclick = async (e) => {
    if (await demander('Supprimer cette prestation et ses paiements ?', 'Supprimer') &&
      await envoyer(e.target, 'DELETE', `prestations/${id}`, {}, erreur)) { fermer(); toast('Prestation supprimée') }
  }
}

/* ---------- Encaissement ---------- */

export function ouvrirEncaissement(p) {
  const j = etat.jobs.find((x) => x.id === p.job_id)
  const { d, fermer } = feuille(`Encaisser ${euros(p.amount)}`, html`<form id="f"><p>${client(j.client_id).name}, ${j.service_name}</p>
    ${moyens('moyen', p.method)}<label>Encaissé le<input id="paye-le" type="date" required value="${aujourdhui()}"></label>${pied(false, 'Encaisser')}</form>`)
  const form = d.querySelector('#f'), erreur = erreurDans(form)
  form.onsubmit = async (e) => {
    e.preventDefault()
    const method = form.elements.moyen.value
    if (!method) return erreur('Choisis le moyen de paiement.')
    if (await envoyer(form.querySelector('.principal'), 'POST', `echeances/${p.id}/encaisser`, { method, paid_on: d.querySelector('#paye-le').value }, erreur)) {
      fermer(); toast(`${euros(p.amount)} encaissés`)
    }
  }
}

/* ---------- Client ---------- */

export function ouvrirClient(c) {
  const id = c?.id ?? uid(), jobs = c ? jobsDe(c.id) : [], du = somme(jobs, (j) => reste(j.id))
  const { d, fermer } = feuille(c?.name ?? 'Nouveau client', html`
    ${c && html`<div class="fiche"><p>${jobs.length ? `${pluriel(jobs.length, 'prestation')}, ${euros(somme(jobs, (j) => j.amount) - du)} encaissés${du ? `, ${euros(du)} à encaisser` : ''}` : 'Pas encore de prestation'}</p>
      <button type="button" class="secondaire" data-action="nouvelle-prestation" data-client="${c.id}">${icone('plus')}Prestation</button></div>
      <ul class="historique">${jobs.map((j) => html`<li><button type="button" data-action="ouvrir-prestation" data-id="${j.id}">
        <span>${dateCourte(j.date)}</span><span>${[j.service_name, j.vehicle].filter(Boolean).join(' · ')}</span><b>${euros(j.amount)}</b></button></li>`)}</ul>`}
    <form id="f"><label>Nom<input id="nom-client" required maxlength="80" autocomplete="off" value="${c?.name}" ${c ? '' : html`autofocus`}></label>
    <label>Téléphone<input id="tel" type="tel" maxlength="30" autocomplete="off" value="${c?.phone}"></label>
    <label>Note<textarea id="note" rows="3" maxlength="2000">${c?.notes}</textarea></label>${pied(c)}</form>`)
  const form = d.querySelector('#f'), erreur = erreurDans(form)
  form.onsubmit = async (e) => {
    e.preventDefault()
    const nom = cle(d.querySelector('#nom-client').value)
    if (!c && etat.clients.some((x) => cle(x.name) === nom) &&
      !(await choisirEntre('Un client porte déjà ce nom. En créer un deuxième ?', [['oui', 'Créer', 'secondaire']]))) return
    if (await envoyer(form.querySelector('.principal'), 'PUT', `clients/${id}`,
      { name: d.querySelector('#nom-client').value, phone: d.querySelector('#tel').value, notes: d.querySelector('#note').value }, erreur)) { fermer(); toast('Client enregistré') }
  }
  if (c) d.querySelector('#supprimer').onclick = async (e) => {
    if (jobs.length) return erreur(`Ce client a ${pluriel(jobs.length, 'prestation')}. Supprime-les d'abord.`)
    if (await demander(`Supprimer ${c.name} ?`, 'Supprimer') && await envoyer(e.target, 'DELETE', `clients/${id}`, {}, erreur)) { fermer(); toast('Client supprimé') }
  }
}

/* ---------- Formule ---------- */

export function ouvrirFormule(s) {
  const id = s?.id ?? uid()
  const { d, fermer } = feuille(s ? 'Modifier la formule' : 'Nouvelle formule', html`<form id="f">
    <label>Nom<input id="nom-formule" required maxlength="80" autocomplete="off" value="${s?.name}" placeholder="Intérieur complet" ${s ? '' : html`autofocus`}></label>
    <label>Prix (€)<input id="prix" required inputmode="decimal" autocomplete="off" class="gros" value="${s ? enSaisie(s.price) : ''}"></label>
    <label>Ce qui est compris (facultatif)<textarea id="description" rows="3" maxlength="500">${s?.description}</textarea></label>
    ${s && html`<small>Les prestations déjà enregistrées gardent leur nom et leur montant.</small>`}${pied(s)}</form>`)
  const form = d.querySelector('#f'), erreur = erreurDans(form)
  form.onsubmit = async (e) => {
    e.preventDefault()
    const price = lireMontant(d.querySelector('#prix').value)
    if (price == null) return erreur('Le prix est invalide. Exemple : 120 ou 89,90.')
    if (await envoyer(form.querySelector('.principal'), 'PUT', `formules/${id}`,
      { name: d.querySelector('#nom-formule').value, price, description: d.querySelector('#description').value }, erreur)) { fermer(); toast('Formule enregistrée') }
  }
  if (s) d.querySelector('#supprimer').onclick = async (e) => {
    if (await demander(`Supprimer la formule ${s.name} ?`, 'Supprimer') && await envoyer(e.target, 'DELETE', `formules/${id}`, {}, erreur)) { fermer(); toast('Formule supprimée') }
  }
}

/* ---------- Compte ---------- */

function exporter() {
  // Une cellule qui commence par = + - @ serait lue comme une formule par Excel.
  const cell = (v) => { const t = String(v ?? ''); return `"${(/^[=+\-@\t]/.test(t) ? "'" + t : t).replaceAll('"', '""')}"` }
  const lignes = [['Date', 'Client', 'Téléphone', 'Véhicule', 'Formule', 'Faite', 'Montant prestation', 'Échéance', 'Montant échéance', 'Encaissé le', 'Moyen', 'Note']]
  for (const j of etat.jobs) {
    const c = client(j.client_id), pays = paiements(j.id)
    for (const p of pays.length ? pays : [{}]) lignes.push([j.date, c.name, c.phone, j.vehicle, j.service_name, j.done ? 'oui' : 'non', enSaisie(j.amount),
      p.due_date, p.amount ? enSaisie(p.amount) : '', p.paid_on, MOYENS[p.method], j.notes])
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lignes.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv' }))
  a.download = `prestations-${aujourdhui()}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

export function ouvrirCompte() {
  const { d, fermer } = feuille('Mon compte', html`<div class="fiche"><p>Connecté : <b>${etat.user.name}</b></p>
      <button type="button" class="secondaire" id="sortir">Se déconnecter</button></div><p class="erreur" id="erreur-sortie" role="alert"></p>
    <button type="button" class="secondaire" id="exporter">Exporter pour Excel (CSV)</button>
    <details><summary>Changer le mot de passe</summary><form id="f">
      <label>Mot de passe actuel<input id="actuel" type="password" required autocomplete="current-password"></label>
      <label>Nouveau mot de passe<input id="neuf" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label>
      <label>Valider le nouveau<input id="neuf2" type="password" required autocomplete="new-password"></label>${pied(false, 'Changer')}</form></details>
    <details><summary>Supprimer le compte</summary><form id="g"><p>Tous les clients, prestations et paiements seront effacés définitivement.</p>
      <label>Mot de passe<input id="mdp-suppr" type="password" required autocomplete="current-password"></label>
      <p class="erreur" role="alert"></p><div class="actions"><button class="danger">Supprimer définitivement</button></div></form></details>`)
  const $ = (s) => d.querySelector(s)
  $('#exporter').onclick = exporter
  const sortir = async (bouton, method, chemin, corps, message, erreur) => {
    bouton.disabled = true
    try { await appel(method, chemin, corps); fermer(); forcerDeconnexion(message) } catch (e) { erreur(e.message); bouton.disabled = false }
  }
  $('#sortir').onclick = (e) => sortir(e.target, 'POST', 'deconnexion', {}, '', (m) => { $('#erreur-sortie').textContent = m })
  $('#f').onsubmit = async (e) => {
    e.preventDefault()
    const erreur = erreurDans(e.target)
    if ($('#neuf').value !== $('#neuf2').value) return erreur('Les deux mots de passe ne sont pas identiques.')
    if (await envoyer($('#f .principal'), 'POST', 'mot-de-passe', { current: $('#actuel').value, password: $('#neuf').value }, erreur)) { fermer(); toast('Mot de passe changé') }
  }
  $('#g').onsubmit = (e) => {
    e.preventDefault()
    sortir($('#g .danger'), 'DELETE', 'compte', { current: $('#mdp-suppr').value }, 'Compte supprimé.', erreurDans(e.target))
  }
}
