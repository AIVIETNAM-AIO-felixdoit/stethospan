/** Highest use of safe capacity per member type on the undamaged bridge with one truck at midspan. */
import { members } from '../src/engine/bridge'
import { healthy } from '../src/engine/model'
import { capacity, deckShares, IMPACT, respond } from '../src/engine/rating'
const x = respond(healthy()), w = deckShares(28, 1, 1.5), out: Record<string, number> = {}
members.forEach((k, i) => { let f = x.dead[i]; w.forEach((q, n) => (f += q * x.force[n][i] * IMPACT)); const c = capacity(k); out[k.kind] = Math.max(out[k.kind] ?? 0, +(f > 0 ? f / c.tension : -f / c.compression).toFixed(2)) })
console.log(out)
