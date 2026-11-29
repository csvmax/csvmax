// Highland's src/history.ts as is (types stripped): when a write keeps the version it replaces, and which versions go.
// r2.js applies these rules to its own layout (copies under .csvmax/history/<key>/<version id>) rather than Highland's
// history ids and tombstones.
// The history module's rules, free of storage so they can be checked on their own; index.ts does the reading and
// writing.
//
// Every file carries a history id (`hid`) in its custom metadata, kept when it's overwritten and carried along when
// it's renamed or moved, so its history follows it without copying any versions. An earlier version of a text file
// is stored at `v/<hid>/<version id>` in the space's history area. A version id is the time the version was replaced
// or deleted (base 36 milliseconds, 9 characters, so ids sort by time) and 4 random hex digits.

/** Where a write came from: MCP, the file manager or pick page (they send `X-Highland-Source: ui`), bulk `POST /`, or any other REST request. */

/** Who a request writes as, recorded on every file it writes: its source and key name (never the key's value). */

/** A write by the same source and key as the last one keeps no version of what it replaces until that is at least this old. */
export const SNAPSHOT_AFTER_MS = 15 * 60 * 1000

/** Most versions kept per file; a new one drops the oldest beyond this. */
export const MAX_VERSIONS = 20

/** Versions are dropped this long after they were replaced or deleted. */
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000

/**
 * A snapshot also drops what has expired across the whole space (deleted files' versions, which no write prunes),
 * at most this often per space.
 */
export const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000

const ID_PATTERN = /^[0-9a-z]{9}[0-9a-f]{4}$/

export const isVersionId = (id) => ID_PATTERN.test(id)

const randomHex = (bytes) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')

export const newVersionId = (now) => now.toString(36).padStart(9, '0') + randomHex(2)

/** A new history id for a file that has none. */
export const newHistoryId = () => randomHex(8)

/** When a version was replaced or deleted, in milliseconds. */
export const versionTime = (id) => parseInt(id.slice(0, 9), 36)

export const isExpired = (id, now) => now - versionTime(id) > RETENTION_MS

/**
 * Whether a write by `writer` keeps the version it replaces (`previous`, a text file): always from MCP, and
 * otherwise when the previous version came from another source or key, or is at least `after` old. So an editor
 * autosaving every second keeps one version per quiet spell, not one per save.
 */
export function shouldSnapshot(previous, writer, now, after = SNAPSHOT_AFTER_MS) {
  if (writer.source === 'mcp') return true
  const m = previous.customMetadata ?? {}
  if (m.source !== writer.source || m.key !== writer.key) return true
  return now - previous.uploaded.getTime() >= after
}

/** The ids, of one file's versions, that retention drops: all but the newest MAX_VERSIONS, and any past RETENTION_MS. */
export function prunable(ids, now) {
  const sorted = [...ids].sort()
  const excess = sorted.length - MAX_VERSIONS
  return sorted.filter((id, i) => i < excess || isExpired(id, now))
}
