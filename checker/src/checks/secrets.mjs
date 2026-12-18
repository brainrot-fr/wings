// Secrets that reach the browser. Anything a browser bundle holds, every
// visitor holds. Proof here is the secret's own shape: a key that decodes as
// Supabase's service role, a secret-key prefix, or an env name the bundler
// will ship (VITE_ / NEXT_PUBLIC_) that names a secret.
import { finding } from '../findings.mjs'
import { listFiles, read } from '../files.mjs'

const SECRET_PREFIXES = [
  [/\bsb_secret_[A-Za-z0-9_-]{10,}/, 'a Supabase secret key'],
  [/\bsk_live_[A-Za-z0-9]{10,}/, 'a Stripe live secret key'],
  [/(?<![A-Za-z0-9-])sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/, 'an OpenAI or Anthropic API key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'a GitHub token'],
  [/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/, 'a private key'],
]
const SECRET_NAME = /SERVICE_ROLE|SERVICE_KEY|SECRET|PRIVATE|ADMIN_KEY|PASSWORD/i

function jwtRole(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    return payload.role ?? null
  } catch {
    return null
  }
}

export function secretChecks(dir, stack) {
  const out = []
  const prefix = stack.browserEnvPrefix ?? 'VITE_'
  const files = listFiles(dir, '.', { includeDist: true })
  const browserCode = files.filter((f) => /^(src|public|app|pages|components|dist)\//.test(f) || /^index\.html$/.test(f))
  const envFiles = files.filter((f) => /(^|\/)\.env(\..+)?$/.test(f))

  for (const f of browserCode) {
    if (/\.(test|spec)\./.test(f)) continue
    const text = read(dir, f)
    if (!text) continue
    for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g)) {
      if (jwtRole(m[0]) === 'service_role') {
        out.push(finding({
          id: `secret.service-role-in-browser.${f}`, area: 'security', severity: 'block',
          title: `The Supabase service role key is written into browser code in ${f}`,
          evidence: `${f} holds a key that decodes to role "service_role". It skips every access rule, and every visitor can read it.`,
          where: f, fix: 'Remove it from browser code, rotate the key, and move whatever needs it to a server function.',
        }))
      }
    }
    for (const [re, what] of SECRET_PREFIXES) {
      if (re.test(text)) {
        out.push(finding({
          id: `secret.key-in-browser.${f}.${what}`, area: 'security', severity: 'block',
          title: `${what[0].toUpperCase()}${what.slice(1)} is written into browser code in ${f}`,
          evidence: `${f} matches the shape of ${what}.`, where: f,
          fix: 'Remove it, rotate it, and call the service from a server function instead.',
        }))
      }
    }
    const envUse = new RegExp(`(?:import\\.meta\\.env|process\\.env)\\.(${prefix}[A-Z0-9_]+)`, 'g')
    for (const m of text.matchAll(envUse)) {
      if (SECRET_NAME.test(m[1])) {
        out.push(finding({
          id: `secret.secret-env-in-browser.${m[1]}`, area: 'security', severity: 'block',
          title: `Browser code reads ${m[1]}, and the bundler puts every ${prefix} value into the page`,
          evidence: `${f} uses ${m[1]}. Variables starting with ${prefix} are copied into the browser bundle, so anyone can read this one.`,
          where: f, fix: `Don't give secrets a ${prefix} name; use them only in server code (an Edge Function or API route).`,
        }))
      }
    }
    if (/SUPABASE_SERVICE_ROLE|service_role/i.test(text) && /createClient\s*\(/.test(text)) {
      out.push(finding({
        id: `secret.service-client-in-browser.${f}`, area: 'security', severity: 'warn',
        title: `Browser code in ${f} seems to build a Supabase client with the service role`,
        evidence: `${f} mentions the service role next to createClient().`, where: f,
        fix: 'Browser code should only use the anon (publishable) key; admin work belongs in a server function.',
      }))
    }
  }
  for (const f of envFiles) {
    const text = read(dir, f) ?? ''
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/)
      if (!m) continue
      const [, name, raw] = m
      const value = raw.replace(/^['"]|['"]$/g, '')
      if (name.startsWith(prefix) && (SECRET_NAME.test(name) || jwtRole(value) === 'service_role' || SECRET_PREFIXES.some(([re]) => re.test(value)))) {
        out.push(finding({
          id: `secret.secret-env-name.${f}.${name}`, area: 'security', severity: 'block',
          title: `${name} in ${f} holds a secret under a ${prefix} name, so it ships to every browser`,
          evidence: `${f}: ${name} = <hidden>. ${prefix} variables are bundled into the page.`,
          where: f, fix: `Rename it without ${prefix}, use it only in server code, and rotate the key.`,
        }))
      }
      if (/example|sample/i.test(f) && (jwtRole(value) === 'service_role' || SECRET_PREFIXES.some(([re]) => re.test(value)))) {
        out.push(finding({
          id: `secret.real-key-in-example.${f}.${name}`, area: 'security', severity: 'block',
          title: `${f} holds what looks like a real secret in ${name}`,
          evidence: `${f} is meant to be committed, and ${name} matches a real key's shape.`, where: f,
          fix: 'Replace it with a placeholder and rotate the key.',
        }))
      }
    }
  }
  return out
}
