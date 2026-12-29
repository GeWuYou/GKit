import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const CANONICAL_APACHE_2_0_SHA256 = 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4'
const PLACEHOLDER_MARKERS = ['[yyyy]', '[year]', '[name of copyright owner]', '[fullname]']

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function normalizeNewlines(content: string): string {
  return content.replace(/\r\n?/g, '\n')
}

const licensePath = path.join(root, 'LICENSE')
if (!fs.existsSync(licensePath)) {
  throw new Error('Missing root LICENSE file')
}
const licenseNormalized = normalizeNewlines(fs.readFileSync(licensePath, 'utf8'))
const actualSha256 = createHash('sha256').update(licenseNormalized, 'utf8').digest('hex')
if (actualSha256 !== CANONICAL_APACHE_2_0_SHA256) {
  throw new Error(
    `LICENSE does not match canonical ASF Apache-2.0 text (expected sha256=${CANONICAL_APACHE_2_0_SHA256}, actual=${actualSha256})`,
  )
}

const noticePath = path.join(root, 'NOTICE')
if (!fs.existsSync(noticePath)) {
  throw new Error('Missing root NOTICE file')
}
const noticeContent = normalizeNewlines(fs.readFileSync(noticePath, 'utf8')).trim()
if (!noticeContent || !noticeContent.includes('Copyright') || !noticeContent.includes('GeWuYou')) {
  throw new Error('NOTICE must declare Copyright and GeWuYou attribution')
}
const noticeLower = noticeContent.toLowerCase()
for (const marker of PLACEHOLDER_MARKERS) {
  if (noticeLower.includes(marker)) {
    throw new Error(`NOTICE contains unfilled placeholder: ${marker}`)
  }
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
  license?: unknown
  files?: unknown
}
if (pkg.license !== 'Apache-2.0') {
  throw new Error(`package.json license must be "Apache-2.0", found: ${String(pkg.license)}`)
}
if (!Array.isArray(pkg.files) || !pkg.files.includes('LICENSE') || !pkg.files.includes('NOTICE')) {
  throw new Error('package.json "files" must include both "LICENSE" and "NOTICE"')
}

console.log(`✓ License & NOTICE integrity verified (Apache-2.0, sha256=${actualSha256.slice(0, 12)})`)
