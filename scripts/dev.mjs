import { mkdirSync } from 'node:fs'
import { demarrer } from './serveur.mjs'
mkdirSync('.netlify', { recursive: true })
const { url } = await demarrer({ port: Number(process.env.PORT) || 8888, dossier: '.netlify/base-locale' })
console.log(`Application prête : ${url}`)
