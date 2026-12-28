import { aujourdhui, somme } from './util.js'

export const etat = { user: null, clients: [], services: [], jobs: [], payments: [] }
let clients, jobs, parJob

export function charger(d) {
  Object.assign(etat, d)
  clients = new Map(etat.clients.map((c) => [c.id, c]))
  jobs = new Map(etat.jobs.map((j) => [j.id, j]))
  parJob = Map.groupBy ? Map.groupBy(etat.payments, (p) => p.job_id)
    : etat.payments.reduce((m, p) => m.set(p.job_id, [...(m.get(p.job_id) ?? []), p]), new Map())
}
export const client = (id) => clients.get(id)
export const job = (id) => jobs.get(id)
export const paiements = (jobId) => parJob.get(jobId) ?? []
export const reste = (jobId) => somme(paiements(jobId).filter((p) => !p.paid_on), (p) => p.amount)
export const jobsDe = (clientId) => etat.jobs.filter((j) => j.client_id === clientId).reverse()
export const enRetard = (p) => !p.paid_on && p.due_date < aujourdhui()
