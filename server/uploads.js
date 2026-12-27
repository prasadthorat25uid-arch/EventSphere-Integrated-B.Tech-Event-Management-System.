import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = process.env.VERCEL
  ? path.join('/tmp', 'eventsphere-uploads')
  : path.join(__dirname, 'uploads');

const SUBDIRS = [
  'profiles',
  'photos',
  'certificates',
  'templates',
  'studio_assets',
  'generated_pdfs',
  'event-posters',
  'event-passes',
  'event-certificates',
  'event-feedback-photos',
  'home-posters',
];
for (const sub of SUBDIRS) {
  fs.mkdirSync(path.join(UPLOADS_DIR, sub), { recursive: true });
}

const IMAGE_MIME_MAP = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const POSTER_MIME_MAP = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
};

const PDF_ONLY_MAP = {
  'application/pdf': '.pdf',
};

const CERT_MIME_MAP = {
  ...IMAGE_MIME_MAP,
  'application/pdf': '.pdf',
};

function makeUploader(subdir, allowedMap, maxBytes) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, path.join(UPLOADS_DIR, subdir)),
    filename: (_req, file, cb) => {
      const ext = allowedMap[file.mimetype] || '.bin';
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  });

  return multer({
    storage,
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      if (!allowedMap[file.mimetype]) {
        const allowed = Object.values(allowedMap).join(', ');
        return cb(new Error(`Unsupported file type. Allowed: ${allowed}`));
      }
      cb(null, true);
    },
  });
}

export const uploadProfilePhoto = makeUploader('profiles', IMAGE_MIME_MAP, 3 * 1024 * 1024);
export const uploadParticipationPhoto = makeUploader('photos', POSTER_MIME_MAP, 5 * 1024 * 1024);
export const uploadEventPoster = makeUploader('event-posters', POSTER_MIME_MAP, 5 * 1024 * 1024);
export const uploadHomePoster = makeUploader('home-posters', IMAGE_MIME_MAP, 5 * 1024 * 1024);
export const uploadFeedbackPhoto = makeUploader('event-feedback-photos', POSTER_MIME_MAP, 5 * 1024 * 1024);
export const uploadCertificateFile = makeUploader('certificates', CERT_MIME_MAP, 10 * 1024 * 1024);
export const uploadManualCertificatePdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new Error('Only original PDF (.pdf) certificate files are accepted.'));
    }
    cb(null, true);
  },
});
export const uploadTemplateFile = makeUploader('templates', CERT_MIME_MAP, 8 * 1024 * 1024);
export const uploadStudioAsset = makeUploader('studio_assets', CERT_MIME_MAP, 10 * 1024 * 1024);

export function saveStructuredFile(bucket, relPath, buffer) {
  if (!SUBDIRS.includes(bucket)) throw new Error(`Invalid storage bucket: ${bucket}`);
  const cleanRel = String(relPath).replace(/\\/g, '/').replace(/^\/+/, '');
  const full = path.resolve(UPLOADS_DIR, bucket, cleanRel);
  const base = path.resolve(UPLOADS_DIR, bucket);
  if (!full.startsWith(base + path.sep)) throw new Error('Invalid storage path.');
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buffer);
  return { fullPath: full, storagePath: `${bucket}/${cleanRel}` };
}

export function resolveStructuredFile(bucket, relPath) {
  if (!SUBDIRS.includes(bucket)) return null;
  const cleanRel = String(relPath).replace(/\\/g, '/').replace(/^\/+/, '');
  const full = path.resolve(UPLOADS_DIR, bucket, cleanRel);
  const base = path.resolve(UPLOADS_DIR, bucket);
  if (!full.startsWith(base + path.sep)) return null;
  return fs.existsSync(full) ? full : null;
}

export function safeUploadPath(subdir, filename) {
  if (!SUBDIRS.includes(subdir)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const full = path.resolve(UPLOADS_DIR, subdir, filename);
  const base = path.resolve(UPLOADS_DIR, subdir);
  if (!full.startsWith(base + path.sep)) return null;
  return full;
}
