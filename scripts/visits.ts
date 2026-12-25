/** Records the earlier visits to the bridge on screen into src/data/visits.json. Run after calibrate. */
import { writeFileSync } from 'node:fs'
import { recordVisits } from '../src/engine/visits'
writeFileSync('src/data/visits.json', JSON.stringify(Object.fromEntries(([14, 10, 6] as const).map((n) => [n, recordVisits(n)]))))
