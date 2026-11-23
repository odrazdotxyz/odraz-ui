// Copies the gateway's OpenAPI contract into api/openapi.yaml. By default from a sibling checkout of the gateway
// (../odraz-gateway); pass a path or a URL to use another source. Then run `pnpm api:generate`.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
const src = process.argv[2] ?? '../odraz-gateway/api/openapi.yaml'
if (/^https?:/.test(src)) {
  const res = await fetch(src)
  if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`)
  writeFileSync('api/openapi.yaml', await res.text())
} else {
  copyFileSync(src, 'api/openapi.yaml')
}
console.log(`api/openapi.yaml updated from ${src} (${readFileSync('api/openapi.yaml', 'utf8').split('\n').length} lines)`)
