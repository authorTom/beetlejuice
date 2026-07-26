// Screenshot uploads.
//
// A picture from a non-technical reporter usually says more than their prose,
// so the bug form asks for one. Only images are accepted: this is not a file
// host, and narrowing the type is most of the security story.

import multer from 'multer'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { UPLOAD_DIR } from './db.mjs'

const MAX_MB = Number(process.env.BEETLEJUICE_MAX_UPLOAD_MB || 10)
const MAX_FILES = 3

const ALLOWED = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
])

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  // The reporter's filename never touches the filesystem — it is kept in the
  // database for display only. The stored name is random, so a crafted name
  // cannot traverse out of the directory or collide with another upload.
  filename: (_req, file, cb) => cb(null, randomBytes(16).toString('hex') + ALLOWED.get(file.mimetype)),
})

export const uploadScreenshots = multer({
  storage,
  limits: { fileSize: MAX_MB * 1024 * 1024, files: MAX_FILES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) return cb(new Error('Only images can be attached (PNG, JPEG, GIF or WebP).'))
    cb(null, true)
  },
}).array('screenshots', MAX_FILES)

/** Wraps the multer middleware so its errors become clean JSON, not a stack trace. */
export function acceptScreenshots(req, res, next) {
  uploadScreenshots(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: `Each image must be smaller than ${MAX_MB} MB.` })
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(413).json({ error: `Please attach at most ${MAX_FILES} images.` })
    }
    res.status(400).json({ error: err.message || 'That file could not be accepted.' })
  })
}

/** Best-effort removal of files whose report has gone. A leftover file is not worth failing a delete over. */
export async function removeFiles(storedNames) {
  await Promise.all(
    storedNames.map((name) =>
      unlink(path.join(UPLOAD_DIR, path.basename(name))).catch(() => {
        /* already gone */
      }),
    ),
  )
}

export const uploadLimits = { maxMb: MAX_MB, maxFiles: MAX_FILES }
