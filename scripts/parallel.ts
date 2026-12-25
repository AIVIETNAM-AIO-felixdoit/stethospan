/** Runs this script again as N child processes; each returns JSON through a temporary file. */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PROCS = 3
export async function parallel<T>(work: (shard: number, of: number) => T): Promise<T[]> {
  const { SHARD, SHARD_OUT } = process.env
  if (SHARD !== undefined) {
    writeFileSync(SHARD_OUT!, JSON.stringify(work(+SHARD, PROCS)))
    process.exit(0)
  }
  const dir = mkdtempSync(join(tmpdir(), 'stethospan-'))
  try {
    return await Promise.all(Array.from({ length: PROCS }, (_, i) => new Promise<T>((ok, no) => {
      const out = join(dir, `${i}.json`)
      spawn(process.execPath, ['--import', 'tsx', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, SHARD: `${i}`, SHARD_OUT: out } })
        .on('exit', (c) => (c ? no(new Error(`worker ${i} exited with ${c}`)) : ok(JSON.parse(readFileSync(out, 'utf8')))))
    })))
  } finally { rmSync(dir, { recursive: true }) }
}
