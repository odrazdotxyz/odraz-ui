// Copies a brand pack into dist/ and makes its config.json the app's config: `node scripts/pack.mjs odraz` after a build.
import { cpSync, copyFileSync, existsSync } from 'node:fs'
const name = process.argv[2]
if (!name || !existsSync(`packs/${name}/config.json`)) {
  console.error(`usage: node scripts/pack.mjs <pack>   (a folder under packs/ with a config.json)`)
  process.exit(1)
}
cpSync(`packs/${name}`, `dist/packs/${name}`, { recursive: true })
copyFileSync(`packs/${name}/config.json`, 'dist/config.json')
console.log(`dist/ now uses the "${name}" pack`)
