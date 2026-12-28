// Mot de passe oublié : npm run mot-de-passe -- "nouveau mot de passe"
// Copier la ligne affichée dans users.password_hash (Netlify > Database).
import { hashPassword } from '../netlify/lib/password.mjs'
const mdp = process.argv[2]
if (!mdp || mdp.length < 8) {
  console.error('Usage : npm run mot-de-passe -- "nouveau mot de passe" (8 caractères minimum)')
  process.exit(1)
}
console.log(await hashPassword(mdp))
