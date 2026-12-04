// Runs the engine property tests under a lock. The save hook calls this, so
// two saves in quick succession, or a save during a manual run of the hook
// path, never run two copies at once. A held lock prints one line and exits 0:
// nothing is queued. `npm run test:engine` stays unwrapped for manual runs.
import { spawn } from 'node:child_process'
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lockPath = join(root, '.engine-tests.lock')

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

function take() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(lockPath, 'wx')
      writeSync(fd, String(process.pid))
      closeSync(fd)
      return true
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      let pid = NaN
      try { pid = Number(readFileSync(lockPath, 'utf8')) } catch { /* released meanwhile */ }
      // a lock left by a run that was killed is not a run in flight
      if (Number.isInteger(pid) && pid > 0 && alive(pid)) return false
      try { unlinkSync(lockPath) } catch { /* another process took it over first */ }
    }
  }
  return false
}

if (!take()) {
  console.log('engine property tests: a run is already in flight, skipping this one')
  process.exit(0)
}

let released = false
function release() {
  if (released) return
  released = true
  try { unlinkSync(lockPath) } catch { /* already gone */ }
}
process.on('exit', release)
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(130))
process.on('uncaughtException', (e) => {
  console.error(e)
  process.exit(1)
})

const child = spawn('npm run test:engine', { cwd: root, stdio: 'inherit', shell: true })
child.on('error', (e) => {
  console.error(e)
  process.exit(1)
})
child.on('close', (code) => process.exit(code ?? 1))
