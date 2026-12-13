import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
const root = path.dirname(fileURLToPath(import.meta.url))
export const patterns = [
  'https://www.youtube.com/*','https://open.spotify.com/*','https://chorus-glyph.vercel.app/*',
  'https://ais-dev-t6kkxbok6abv3fjobealwi-420677053439.asia-northeast1.run.app/*',
  'https://ais-pre-t6kkxbok6abv3fjobealwi-420677053439.asia-northeast1.run.app/*',
  'http://localhost:3000/*','http://127.0.0.1:3000/*',
  'http://localhost:5173/*','http://127.0.0.1:5173/*','http://localhost:4173/*','http://127.0.0.1:4173/*',
]
export function validateManifest(manifest) {
  const assert = (condition, message) => { if (!condition) throw Error(message) }
  assert(manifest.manifest_version === 3, 'Manifest V3 required')
  assert(JSON.stringify(manifest.permissions) === '[]', 'No broad API permissions allowed')
  assert(JSON.stringify([...manifest.host_permissions].sort()) === JSON.stringify([...patterns].sort()), 'Host allowlist mismatch')
  assert(!manifest.externally_connectable && !manifest.web_accessible_resources && !manifest.optional_host_permissions, 'No external bridge or extra host grants allowed')
  assert(manifest.background?.service_worker === 'background.js', 'Missing service worker')
  assert(manifest.content_security_policy?.extension_pages === "script-src 'self'; object-src 'none'; connect-src 'none'", 'Unsafe extension CSP')
  assert(manifest.content_scripts?.length === 2, 'Expected two isolated content scripts')
  const matches = manifest.content_scripts.flatMap((script) => script.matches).sort()
  assert(JSON.stringify(matches) === JSON.stringify([...patterns].sort()), 'Content-script allowlist mismatch')
  for (const script of manifest.content_scripts) {
    assert(!script.all_frames && !script.match_about_blank && (!script.world || script.world === 'ISOLATED'), 'Only isolated top-frame scripts are allowed')
  }
  assert(manifest.content_scripts[0].js.join() === 'media-content.js' && manifest.content_scripts[1].js.join() === 'chorus-content.js', 'Unexpected content scripts')
}
export function validateBuilt(directory) {
  const names = ['manifest.json','background.js','media-content.js','chorus-content.js'].sort()
  if (JSON.stringify(fs.readdirSync(directory).sort()) !== JSON.stringify(names)) throw Error('Unexpected or missing build files')
  validateManifest(JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'),'utf8')))
  for (const name of names.filter((name) => name.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(directory,name),'utf8')
    new vm.Script(code, { filename: name })
    if (/\beval\s*\(|new Function\s*\(|\bfetch\s*\(|XMLHttpRequest|sendBeacon|chrome\.storage|document\.cookie/.test(code)) throw Error('Disallowed code in ' + name)
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  validateManifest(JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')))
  if (process.argv.includes('--built')) validateBuilt(path.join(root,'dist'))
  console.log('Extension manifest and allowlists valid' + (process.argv.includes('--built') ? '; built scripts valid.' : '.'))
}
