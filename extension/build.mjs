import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { validateManifest, validateBuilt } from './validate.mjs'
const directory = path.dirname(fileURLToPath(import.meta.url))
const root = path.dirname(directory)
const outDir = path.join(directory, 'dist')
const manifest = JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'),'utf8'))
validateManifest(manifest)
fs.mkdirSync(outDir, { recursive: true })
for (const name of ['background','media-content','chorus-content']) {
  await build({
    root, configFile: false, publicDir: false, logLevel: 'error',
    build: { outDir, emptyOutDir: false, target: 'chrome120', minify: false,
      lib: { entry: path.join(directory,'src',name+'.ts'), name: 'ChorusGlyphExtension', formats: ['iife'], fileName: () => name+'.js' },
    },
  })
}
fs.writeFileSync(path.join(outDir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
validateBuilt(outDir)
console.log('Built and validated four extension files in extension/dist.')
