import { mainMembers, members } from '../src/engine/bridge'
import { healthy } from '../src/engine/model'
import { posted, rate, respond } from '../src/engine/rating'
const h = rate(respond(healthy())); console.log('healthy', h.tonnes.toFixed(1), 't governed by', members[h.governs].id)
for (const m of mainMembers.slice(0, 29).filter((_, i) => i < 4 || (i >= 8 && i < 11) || i === 14 || (i >= 16 && i < 20) || (i >= 23 && i < 26)))
  console.log(m.id.padEnd(8), [0.3, 0.5, 0.7].map((l) => { const s = healthy(); s[m.index] = 1 - l; const r = rate(respond(s)); return `${posted(r)}t (${members[r.governs].id})` }).join('  '))
