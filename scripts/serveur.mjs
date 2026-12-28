// Serveur local : sert public/ et la fonction API sur une base Postgres embarquée.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NetlifyDB } from '@netlify/database-dev'

const racine = fileURLToPath(new URL('..', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }

export async function demarrer({ port = 0, dossier } = {}) {
  const base = new NetlifyDB({ directory: dossier, logger: () => {} })
  process.env.NETLIFY_DB_URL = await base.start()
  await base.applyMigrations(join(racine, 'netlify/database/migrations'))
  const { default: api } = await import('../netlify/functions/api.mjs')
  const csp = (await readFile(join(racine, 'netlify.toml'), 'utf8')).match(/Content-Security-Policy = "(.*)"/)[1]

  const serveur = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`)
    if (url.pathname.startsWith('/api/')) {
      const morceaux = []
      for await (const m of req) morceaux.push(m)
      const corps = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(morceaux)
      const r = await api(new Request(url, { method: req.method, headers: req.headers, body: corps }),
        { ip: req.headers['x-test-ip'] ?? req.socket.remoteAddress })
      res.writeHead(r.status, Object.fromEntries(r.headers))
      return res.end(await r.text())
    }
    const chemin = normalize(url.pathname === '/' ? '/index.html' : url.pathname)
    try {
      const fichier = await readFile(join(racine, 'public', chemin))
      res.writeHead(200, { 'content-type': TYPES[extname(chemin)] ?? 'application/octet-stream', 'content-security-policy': csp })
      res.end(fichier)
    } catch {
      res.writeHead(404).end('Introuvable')
    }
  })
  await new Promise((ok) => serveur.listen(port, '127.0.0.1', ok))
  return { url: `http://localhost:${serveur.address().port}`, base, arreter: () => { serveur.closeAllConnections(); serveur.close() } }
}
