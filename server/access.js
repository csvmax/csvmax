// Cloudflare Access in front of the Worker: a request from someone Access let in carries a JWT it signed (the
// Cf-Access-Jwt-Assertion header, or the CF_Authorization cookie), which stands in for a key. The JWT is checked here
// (signature against the team's public keys, audience, issuer, expiry), never trusted as it comes: a hostname Access
// doesn't cover would pass anything along. Who it is decides the access: an email in admins is the admin (as
// ADMIN_TOKEN is: every file, Manage keys…), one in readOnly can only read, anyone else Access admits can read and write.

// The team's public keys, per isolate: fetched again after an hour, or for a key ID not seen yet (at most every 30 s).
let certs = { team: '', at: 0, keys: [] }
async function keysOf(team, kid) {
  const age = Date.now() - certs.at
  if (certs.team !== team || age > 3600_000 || (!certs.keys.some((k) => k.kid === kid) && age > 30_000)) {
    const res = await fetch(`${team}/cdn-cgi/access/certs`)
    if (!res.ok) throw new Error(`Access certs: ${res.status}`)
    certs = { team, at: Date.now(), keys: (await res.json()).keys ?? [] }
  }
  return certs.keys
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0))
const list = (text) => new Set(String(text ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean))

/**
 * A function from a request to who it is ({ key: email, access, admin? }), or null when it has no valid Access JWT.
 * team: the team domain (myteam.cloudflareaccess.com, or a full URL); aud: the Access application's AUD tag;
 * admins, readOnly: emails, separated by commas or spaces.
 */
export function accessLogin({ team, aud, admins, readOnly }) {
  const issuer = /^https?:\/\//.test(team) ? team.replace(/\/+$/, '') : `https://${team.replace(/\/+$/, '')}`
  const adminSet = list(admins)
  const readOnlySet = list(readOnly)
  return async (request) => {
    const cookie = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(request.headers.get('cookie') ?? '')?.[1]
    const jwt = request.headers.get('cf-access-jwt-assertion') ?? cookie
    if (!jwt) return null
    try {
      const [head, body, sig] = jwt.split('.')
      const header = JSON.parse(new TextDecoder().decode(bytes(head)))
      if (header.alg !== 'RS256') return null
      const jwk = (await keysOf(issuer, header.kid)).find((k) => k.kid === header.kid)
      if (!jwk) return null
      const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
      if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(sig), new TextEncoder().encode(`${head}.${body}`)))) return null
      const claims = JSON.parse(new TextDecoder().decode(bytes(body)))
      const now = Date.now() / 1000
      const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
      if (!auds.includes(aud) || claims.iss !== issuer || !(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return null
      const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : ''
      if (!email) return null
      if (adminSet.has(email)) return { key: email, access: 'read-write', admin: true }
      return { key: email, access: readOnlySet.has(email) ? 'read-only' : 'read-write' }
    } catch (e) {
      console.error('Access login:', e.message)
      return null
    }
  }
}
