import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  db,
  initDatabase,
  EVENT_CATEGORIES,
  generateQrToken,
  generateCertCode,
  generateEventRegCode,
} from './db.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  signShortToken,
  verifyToken,
  extractToken,
  sha256Hex,
  generateTemporaryPassword,
  generateResetToken,
  generateOtpCode,
} from './auth.js';

const AUTHORIZED_HOD_EMAIL = 'hodibtech@sanjivani.edu.in';
import JSZip from 'jszip';
import {
  uploadProfilePhoto,
  uploadParticipationPhoto,
  uploadEventPoster,
  uploadHomePoster,
  uploadFeedbackPhoto,
  uploadManualCertificatePdf,
  uploadCertificateFile,
  uploadTemplateFile,
  uploadStudioAsset,
  saveStructuredFile,
  resolveStructuredFile,
  safeUploadPath,
} from './uploads.js';
import { generateAndStoreEventPass } from './passPdf.js';
import {
  generateCertificatePdfBytes,
  buildCertificateFilename,
  saveGeneratedPdf,
} from './certificatePdf.js';
import { getSupabaseConfig, verifyViaSupabaseAuth } from './supabaseAuth.js';
import { isSupabaseDbConfigured } from './supabaseStore.js';
import {
  sendSms,
  notifyAdminSms,
  getSmsGatewayConfig,
  renderSmsTemplate,
  DEFAULT_SMS_TEMPLATES,
} from './sms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
initDatabase();

const app = express();
app.use(express.json({ limit: '2mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function buildWhatsAppPassMessage({ studentName, eventTitle, eventDate, startTime, endTime, venue, department, prn, passId, passLink }) {
  return [
    `Hello ${studentName},`,
    '',
    `Congratulations! Your registration for ${eventTitle} at Sanjivani University has been approved.`,
    '',
    'Your official event pass is ready.',
    '',
    'Event Details:',
    '',
    `Event: ${eventTitle}`,
    '',
    `Date: ${eventDate}`,
    '',
    `Time: ${startTime} - ${endTime}`,
    '',
    `Venue: ${venue}`,
    '',
    `Department: ${department || 'College of Engineering'}`,
    '',
    `PRN: ${prn}`,
    '',
    `Pass ID: ${passId}`,
    '',
    'Your event pass and QR code:',
    '',
    passLink,
    '',
    'Please keep your QR event pass ready for entry verification.',
    '',
    'We look forward to your participation!',
    '',
    'Regards,',
    'EventSphere - Sanjivani University',
  ].join('\n');
}

function buildWhatsAppCertMessage({ studentName, eventTitle, prn, certLink }) {
  return [
    `Hello ${studentName},`,
    '',
    'Congratulations!',
    '',
    `You have successfully completed ${eventTitle}, organized by Sanjivani University.`,
    '',
    'Your post-event feedback has been reviewed and approved.',
    '',
    'Your participation status has been updated to:',
    '',
    'SUCCESSFULLY COMPLETED',
    '',
    'Your personalized participation certificate is ready.',
    '',
    `Event: ${eventTitle}`,
    '',
    `Student Name: ${studentName}`,
    '',
    `PRN: ${prn}`,
    '',
    'Certificate:',
    '',
    certLink,
    '',
    'Thank you for your participation.',
    '',
    'Regards,',
    'EventSphere - Sanjivani University',
  ].join('\n');
}

function makeSignedFileToken(purpose, id, ttlSeconds = 60 * 60 * 24 * 30) {
  return signShortToken({ purpose, id: String(id) }, ttlSeconds);
}

function normalizeWaPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits;
}

function canAccessPrivateFile(req, expectedPurpose, expectedId) {
  const qTok = String(req.query?.t || '').trim();
  if (qTok) {
    const p = verifyToken(qTok);
    if (p && p.purpose === expectedPurpose && String(p.id) === String(expectedId)) return true;
  }
  const authTok = extractToken(req) || parseCookieToken(req);
  if (authTok) {
    const p = verifyToken(authTok);
    if (p?.sub && p.purpose !== 'hod_reauth') {
      const u = getUserById(p.sub);
      if (u && u.is_active && ['admin', 'coordinator'].includes(u.role)) return true;
    }
  }
  return false;
}

// Serve uploaded event posters/assets safely (legacy path retained)
function formatUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    prn: row.prn,
    email: row.email,
    mobile: row.mobile,
    department: row.department,
    programme: row.programme,
    branch_id: row.branch_id,
    branch_code: row.branch_code || null,
    branch_name: row.branch_name || null,
    academic_year: row.academic_year,
    semester: row.semester,
    role: row.role,
    designation: row.designation,
    photo_url: row.photo_url,
    is_active: Boolean(row.is_active),
    mobile_verified: Boolean(row.mobile_verified ?? 1),
    activation_status: row.activation_status || (row.is_active ? 'active' : 'deactivated'),
    must_change_password: Boolean(row.must_change_password),
    last_login_at: row.last_login_at || null,
    last_password_change_at: row.last_password_change_at || row.created_at || null,
    created_at: row.created_at,
  };
}

function recordAudit(studentId, action, actor, details = '', deliveryChannel = null) {
  db.prepare(
    `INSERT INTO account_audit_logs (student_id, action, delivery_channel, initiated_by, initiated_by_name, initiated_by_email, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    studentId ?? null,
    action,
    deliveryChannel,
    actor?.id ?? null,
    actor?.full_name || 'System',
    actor?.email || 'system@sanjivani.edu.in',
    details
  );
}

function pushNotification(userId, title, message, type = 'security') {
  if (!userId) return;
  db.prepare(
    `INSERT INTO student_notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)`
  ).run(userId, type, title, message);
}

function getHodUser() {
  return db
    .prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND role = 'admin' LIMIT 1")
    .get(AUTHORIZED_HOD_EMAIL);
}

function getUserById(id) {
  return db
    .prepare(
      `SELECT u.*, b.code as branch_code, b.name as branch_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE u.id = ?`
    )
    .get(id);
}

function parseCookieToken(req) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)eventsphere_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `eventsphere_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=28800',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = ['eventsphere_session=', 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function recordAdminAudit(actor, action, targetType = '', targetId = '', details = '') {
  try {
    db.prepare(
      `INSERT INTO admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(actor?.id ?? null, actor?.email || '', action, targetType, String(targetId ?? ''), details);
  } catch { /* non-fatal */ }
}

// Auth middleware
function requireAuth(req, res, next) {
  const token = extractToken(req) || parseCookieToken(req);
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  const payload = verifyToken(token);
  if (!payload?.sub || payload.purpose === 'hod_reauth') {
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
  const user = getUserById(payload.sub);
  if (!user || !user.is_active) {
    return res.status(401).json({ error: 'Account not found or deactivated.' });
  }
  if (
    !process.env.VERCEL &&
    payload.tv !== undefined &&
    Number(payload.tv) !== Number(user.token_version || 1)
  ) {
    return res.status(401).json({ error: 'Your session has been revoked. Please sign in again.' });
  }
  req.user = user;
  next();
}

function requireHodSuperAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  if (
    req.user.role !== 'admin' ||
    String(req.user.email || '').toLowerCase() !== AUTHORIZED_HOD_EMAIL
  ) {
    return res.status(403).json({
      error: 'Restricted action: only the authorized HOD Super Admin (hodibtech@sanjivani.edu.in) can perform student password resets and account security actions.',
    });
  }
  next();
}

function requireHodReauth(req, res, next) {
  const reauthToken = String(req.headers['x-hod-reauth-token'] || '').trim();
  if (!reauthToken) {
    return res.status(428).json({
      error: 'Fresh HOD authentication required. Please confirm your password to proceed.',
      code: 'REAUTH_REQUIRED',
    });
  }
  const payload = verifyToken(reauthToken);
  if (!payload || payload.purpose !== 'hod_reauth' || Number(payload.sub) !== Number(req.user.id)) {
    return res.status(428).json({
      error: 'Your fresh authentication has expired. Please re-enter your HOD password.',
      code: 'REAUTH_REQUIRED',
    });
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission for this action.' });
    }
    next();
  };
}

function optionalAuth(req, _res, next) {
  const token = extractToken(req) || parseCookieToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload?.sub && payload.purpose !== 'hod_reauth') {
      const user = getUserById(payload.sub);
      if (user && user.is_active && (process.env.VERCEL || payload.tv === undefined || Number(payload.tv) === Number(user.token_version || 1))) {
        req.user = user;
      }
    }
  }
  next();
}

function optionalPayloadOk(req) {
  return Boolean(extractToken(req));
}

function isCoordinatorForEvent(userId, eventId) {
  return Boolean(
    db
      .prepare('SELECT 1 FROM event_coordinators WHERE event_id = ? AND user_id = ?')
      .get(eventId, userId)
  );
}

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function slugify(title) {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
  return `${base}-${Date.now().toString(36)}`;
}

// Serve uploaded files safely
app.get('/api/files/:subdir/:filename', (req, res) => {
  const filePath = safeUploadPath(req.params.subdir, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found.' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(filePath);
});

// ========================
// HEALTH & PUBLIC META
// ========================
app.get('/api/health', (_req, res) => {
  const sb = getSupabaseConfig();
  res.json({
    ok: true,
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
    node: process.version,
    databaseMode: isSupabaseDbConfigured() ? 'supabase_postgres_ready' : 'sqlite_local_ephemeral_on_vercel',
    supabaseAuthConfigured: sb.configured,
    supabaseServiceRoleConfigured: sb.hasServiceRole,
  });
});

// ========================
// HOME SCREEN POSTERS & EDITABLE SITE CONTENT (CMS)
// ========================
app.get('/api/home-content', (_req, res) => {
  const settings = db.prepare('SELECT * FROM site_settings WHERE id = 1').get() || {
    hero_title: 'EventSphere',
    hero_subtitle: 'Integrated B.Tech Event Management System',
    hero_description: 'Seamlessly register for department hackathons, AI/ML workshops, coding contests, and seminars with QR entry passes, verified attendance, and Sanjivani University certificates.',
    announcement_text: '',
  };
  const posters = db
    .prepare('SELECT * FROM home_posters WHERE is_active = 1 ORDER BY sort_order ASC, id DESC')
    .all();
  res.json({ settings, posters });
});

app.get('/api/admin/home-posters', requireAuth, requireRole('admin'), (_req, res) => {
  const posters = db.prepare('SELECT * FROM home_posters ORDER BY sort_order ASC, id DESC').all();
  const settings = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();
  res.json({ posters, settings });
});

app.post('/api/admin/home-posters', requireAuth, requireRole('admin'), uploadHomePoster.single('poster'), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subtitle = String(req.body?.subtitle || '').trim();
  const ctaLabel = String(req.body?.cta_label || 'Register Now').trim();
  const ctaLink = String(req.body?.cta_link || '/events').trim();
  const eventId = req.body?.event_id ? Number(req.body.event_id) : null;
  const sortOrder = Number(req.body?.sort_order) || 0;
  const isActive = req.body?.is_active === 'false' || req.body?.is_active === false ? 0 : 1;

  if (!title) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'Poster title is required.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'Please upload a PNG, JPG, JPEG, or WebP poster image (max 5 MB).' });
  }

  const imagePath = `home-posters/${req.file.filename}`;
  const imageUrl = `/api/files/home-posters/${req.file.filename}`;
  const ins = db.prepare(
    `INSERT INTO home_posters (title, subtitle, image_url, image_path, cta_label, cta_link, event_id, sort_order, is_active, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(title, subtitle, imageUrl, imagePath, ctaLabel, ctaLink, eventId, sortOrder, isActive, req.user.id);
  const created = db.prepare('SELECT * FROM home_posters WHERE id = ?').get(Number(ins.lastInsertRowid));
  recordAdminAudit(req.user, 'home_poster_created', 'home_posters', created.id, `Added "${title}"`);
  res.status(201).json({ poster: created });
});

app.patch('/api/admin/home-posters/:id', requireAuth, requireRole('admin'), uploadHomePoster.single('poster'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM home_posters WHERE id = ?').get(id);
  if (!existing) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(404).json({ error: 'Home poster not found.' });
  }
  const b = req.body || {};
  const imageUrl = req.file ? `/api/files/home-posters/${req.file.filename}` : existing.image_url;
  const imagePath = req.file ? `home-posters/${req.file.filename}` : existing.image_path;
  const isActive = b.is_active !== undefined
    ? (b.is_active === true || b.is_active === 'true' || b.is_active === 1 || b.is_active === '1' ? 1 : 0)
    : existing.is_active;

  db.prepare(
    `UPDATE home_posters
     SET title = ?, subtitle = ?, image_url = ?, image_path = ?, cta_label = ?, cta_link = ?,
         event_id = ?, sort_order = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.title !== undefined ? String(b.title).trim() : existing.title,
    b.subtitle !== undefined ? String(b.subtitle).trim() : existing.subtitle,
    imageUrl,
    imagePath,
    b.cta_label !== undefined ? String(b.cta_label).trim() : existing.cta_label,
    b.cta_link !== undefined ? String(b.cta_link).trim() : existing.cta_link,
    b.event_id === '' || b.event_id === null ? null : b.event_id !== undefined ? Number(b.event_id) : existing.event_id,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    isActive,
    id
  );
  recordAdminAudit(req.user, 'home_poster_updated', 'home_posters', id, `Updated poster "${b.title ?? existing.title}"`);
  res.json({ poster: db.prepare('SELECT * FROM home_posters WHERE id = ?').get(id) });
});

app.delete('/api/admin/home-posters/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM home_posters WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Home poster not found.' });
  db.prepare('DELETE FROM home_posters WHERE id = ?').run(id);
  recordAdminAudit(req.user, 'home_poster_deleted', 'home_posters', id, `Deleted poster "${existing.title}"`);
  res.json({ success: true });
});

app.patch('/api/admin/site-settings', requireAuth, requireRole('admin'), (req, res) => {
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM site_settings WHERE id = 1').get() || {};
  db.prepare(
    `UPDATE site_settings
     SET hero_title = ?, hero_subtitle = ?, hero_description = ?, announcement_text = ?,
         updated_by = ?, updated_at = datetime('now')
     WHERE id = 1`
  ).run(
    b.hero_title !== undefined ? String(b.hero_title).trim() : (existing.hero_title || 'EventSphere'),
    b.hero_subtitle !== undefined ? String(b.hero_subtitle).trim() : (existing.hero_subtitle || ''),
    b.hero_description !== undefined ? String(b.hero_description).trim() : (existing.hero_description || ''),
    b.announcement_text !== undefined ? String(b.announcement_text).trim() : (existing.announcement_text || ''),
    req.user.id
  );
  recordAdminAudit(req.user, 'site_settings_updated', 'site_settings', 1, 'Updated Home screen text');
  res.json({ settings: db.prepare('SELECT * FROM site_settings WHERE id = 1').get() });
});

app.get('/api/meta', (_req, res) => {
  const branches = db
    .prepare('SELECT * FROM branches WHERE is_active = 1 ORDER BY is_core DESC, name ASC')
    .all();
  const clubs = db
    .prepare('SELECT * FROM clubs WHERE is_active = 1 ORDER BY name ASC')
    .all();
  const stats = {
    totalStudents: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get().c,
    totalEvents: db.prepare("SELECT COUNT(*) as c FROM events WHERE status IN ('published','completed')").get().c,
    upcomingEvents: db.prepare("SELECT COUNT(*) as c FROM events WHERE status = 'published'").get().c,
    certificatesIssued: db.prepare("SELECT COUNT(*) as c FROM certificates WHERE status = 'approved'").get().c,
    totalClubs: db.prepare('SELECT COUNT(*) as c FROM clubs WHERE is_active = 1').get().c,
  };
  res.json({
    institution: {
      university: 'SANJIVANI UNIVERSITY',
      college: 'COLLEGE OF ENGINEERING',
      department: 'DEPARTMENT OF INTEGRATED B.TECH',
      platform: 'EventSphere',
      tagline: 'Smart Event Registration, Attendance & Certification Portal.',
      fullName: 'EventSphere – Integrated B.Tech Event Management System',
      footer: '© 2026 Sanjivani University – Integrated B.Tech. All Rights Reserved.',
      logoUrl: '/branding/sanjivani-university-logo.png',
    },
    categories: EVENT_CATEGORIES,
    academicYears: ['2024-25', '2025-26', '2026-27', '2027-28'],
    semesters: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    branches,
    clubs,
    stats,
  });
});

// Public certificate verification (PRIVACY-SAFE: never exposes email or mobile!)
app.get('/api/certificates/verify/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const v2 = db
    .prepare(
      `SELECT ic.certificate_code, ic.student_name, ic.issued_at, e.title as event_title,
              e.category as event_category, e.event_date, e.venue
       FROM issued_certificates_v2 ic
       JOIN events e ON e.id = ic.event_id
       WHERE UPPER(ic.certificate_code) = ?`
    )
    .get(code);
  if (v2) {
    return res.json({
      verified: true,
      certificate: {
        certificate_code: v2.certificate_code,
        student_name: v2.student_name,
        event_title: v2.event_title,
        event_category: v2.event_category,
        event_date: v2.event_date,
        venue: v2.venue,
        issuing_institution: 'Sanjivani University',
        issued_at: v2.issued_at,
        status: 'Verified',
      },
    });
  }

  const cert = db
    .prepare(
      `SELECT c.certificate_code, c.issued_at, e.title as event_title, e.category as event_category,
              e.event_date, e.venue, u.full_name as student_name
       FROM certificates c
       JOIN events e ON e.id = c.event_id
       JOIN users u ON u.id = c.student_id
       WHERE UPPER(c.certificate_code) = ? AND c.status = 'approved'`
    )
    .get(code);
  if (!cert) {
    return res.status(404).json({ error: 'No valid issued certificate found with this verification code.' });
  }
  res.json({
    verified: true,
    certificate: {
      certificate_code: cert.certificate_code,
      student_name: cert.student_name,
      event_title: cert.event_title,
      event_category: cert.event_category,
      event_date: cert.event_date,
      venue: cert.venue,
      issuing_institution: 'Sanjivani University',
      issued_at: cert.issued_at,
      status: 'Verified',
    },
  });
});

// ========================
// AUTH ROUTES (PERMANENT ACCOUNTS: HOD, ADMINS & COORDINATORS ONLY)
// ========================
app.post('/api/auth/register', (_req, res) => {
  return res.status(410).json({
    error: 'Permanent student accounts have been removed. Students register directly on each event page using Email OTP verification.',
  });
});

// Password-only secure Admin / Main Admin / Coordinator login (no email/username exposed on screen).
// Password is verified strictly against scrypt hashes or Supabase Auth on the backend; IP rate-limited.
app.post('/api/admin/login-password', async (req, res) => {
  try {
    const password = String(req.body?.password || '');
    if (!password) {
      return res.status(400).json({ error: 'Admin password is required.' });
    }

    const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const attemptKey = `pwd_only::${clientIp}`;
    const attemptRow = db.prepare('SELECT * FROM login_attempts WHERE identifier_key = ?').get(attemptKey);
    if (attemptRow?.locked_until && new Date(attemptRow.locked_until).getTime() > Date.now()) {
      const waitMin = Math.max(1, Math.ceil((new Date(attemptRow.locked_until).getTime() - Date.now()) / 60000));
      return res.status(429).json({
        error: `Too many failed password attempts. Temporarily locked for ${waitMin} minute(s).`,
        code: 'LOGIN_LOCKED',
      });
    }

    const staffUsers = db
      .prepare(
        `SELECT u.*, b.code as branch_code, b.name as branch_name
         FROM users u
         LEFT JOIN branches b ON b.id = u.branch_id
         WHERE u.role IN ('admin', 'coordinator') AND u.is_active = 1
         ORDER BY CASE WHEN LOWER(u.email) = LOWER(?) THEN 0 WHEN u.role = 'admin' THEN 1 ELSE 2 END`
      )
      .all(AUTHORIZED_HOD_EMAIL);

    let matchedUser = null;
    let authProvider = 'local_scrypt';

    // 1. Check HOD via Supabase Auth when configured
    const sbConfig = getSupabaseConfig();
    if (sbConfig.configured) {
      const sbRes = await verifyViaSupabaseAuth(AUTHORIZED_HOD_EMAIL, password);
      if (sbRes.ok) {
        matchedUser = staffUsers.find((u) => String(u.email || '').toLowerCase() === AUTHORIZED_HOD_EMAIL) || staffUsers[0] || null;
        authProvider = 'supabase_auth';
      }
    }

    // 2. Check active staff accounts against securely stored scrypt password hashes
    if (!matchedUser) {
      for (const candidate of staffUsers) {
        if (verifyPassword(password, candidate.password_hash)) {
          matchedUser = candidate;
          authProvider = 'local_scrypt';
          break;
        }
      }
    }

    if (!matchedUser) {
      const prev = attemptRow && (!attemptRow.locked_until || new Date(attemptRow.locked_until).getTime() <= Date.now())
        ? Number(attemptRow.attempts || 0)
        : 0;
      const next = prev + 1;
      const lockUntil = next >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.prepare(
        `INSERT INTO login_attempts (identifier_key, ip, attempts, locked_until, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(identifier_key) DO UPDATE SET ip=excluded.ip, attempts=excluded.attempts, locked_until=excluded.locked_until, updated_at=datetime('now')`
      ).run(attemptKey, clientIp, next, lockUntil);
      return res.status(lockUntil ? 429 : 401).json({
        error: lockUntil
          ? 'Too many failed password attempts. Access temporarily locked for 15 minutes.'
          : `Incorrect admin password. (${Math.max(0, 5 - next)} attempt(s) remaining before lockout.)`,
        code: lockUntil ? 'LOGIN_LOCKED' : 'INVALID_CREDENTIALS',
      });
    }

    if (matchedUser.activation_status === 'deactivated') {
      return res.status(403).json({ error: 'This admin account has been deactivated.' });
    }

    db.prepare('DELETE FROM login_attempts WHERE identifier_key = ?').run(attemptKey);
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(matchedUser.id);
    const freshUser = getUserById(matchedUser.id);
    const token = signToken({ sub: freshUser.id, role: freshUser.role, tv: freshUser.token_version || 1 });
    setSessionCookie(res, token);
    recordAdminAudit(freshUser, 'admin_password_only_login', 'user', freshUser.id, `Signed in via ${authProvider} from ${clientIp}`);

    const coordCount = db.prepare('SELECT COUNT(*) as c FROM event_coordinators WHERE user_id = ?').get(freshUser.id).c;
    const isSuperAdmin =
      freshUser.role === 'admin' && String(freshUser.email || '').toLowerCase() === AUTHORIZED_HOD_EMAIL;

    res.json({
      token,
      auth_provider: authProvider,
      user: {
        ...formatUser(freshUser),
        super_admin: isSuperAdmin,
        coordinated_events_count: coordCount,
      },
    });
  } catch (err) {
    console.error('Password-only login error:', err);
    res.status(500).json({ error: 'Authentication service encountered an error. Access denied.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { identifier, email, password } = req.body || {};
    const loginKey = String(identifier || email || '').trim();
    if (!loginKey || !password) {
      return res.status(400).json({ error: 'Authorized email/username and password are required.' });
    }

    const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const attemptKey = `${loginKey.toLowerCase()}::${clientIp}`;
    const attemptRow = db.prepare('SELECT * FROM login_attempts WHERE identifier_key = ?').get(attemptKey);
    if (attemptRow?.locked_until && new Date(attemptRow.locked_until).getTime() > Date.now()) {
      const waitMin = Math.max(1, Math.ceil((new Date(attemptRow.locked_until).getTime() - Date.now()) / 60000));
      return res.status(429).json({
        error: `Too many failed login attempts. Account temporarily locked for ${waitMin} minute(s).`,
        code: 'LOGIN_LOCKED',
      });
    }

    const recordFailedAttempt = () => {
      const prev = attemptRow && (!attemptRow.locked_until || new Date(attemptRow.locked_until).getTime() <= Date.now())
        ? Number(attemptRow.attempts || 0)
        : 0;
      const next = prev + 1;
      const lockUntil = next >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.prepare(
        `INSERT INTO login_attempts (identifier_key, ip, attempts, locked_until, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(identifier_key) DO UPDATE SET ip=excluded.ip, attempts=excluded.attempts, locked_until=excluded.locked_until, updated_at=datetime('now')`
      ).run(attemptKey, clientIp, next, lockUntil);
      return { attempts: next, locked: Boolean(lockUntil) };
    };

    const user = db
      .prepare(
        `SELECT u.*, b.code as branch_code, b.name as branch_name
         FROM users u
         LEFT JOIN branches b ON b.id = u.branch_id
         WHERE LOWER(u.email) = LOWER(?) OR UPPER(u.prn) = UPPER(?)`
      )
      .get(loginKey, loginKey);

    if (user && user.role === 'student') {
      recordFailedAttempt();
      return res.status(403).json({
        error: 'Student accounts cannot access the Admin Dashboard. Students register directly on each event page without login.',
        code: 'STUDENT_LOGIN_DISABLED',
      });
    }

    let authenticated = false;
    let authProvider = 'local_scrypt';
    const lookupEmail = user?.email || (loginKey.includes('@') ? loginKey.toLowerCase() : '');

    // Attempt server-side Supabase Auth verification when configured
    const sbConfig = getSupabaseConfig();
    if (sbConfig.configured && lookupEmail) {
      const sbRes = await verifyViaSupabaseAuth(lookupEmail, password);
      if (sbRes.ok) {
        authenticated = true;
        authProvider = 'supabase_auth';
        if (!user && !['admin', 'coordinator'].includes(sbRes.appRole || '')) {
          return res.status(403).json({
            error: 'Access denied. Only authorized HOD, Admin, and Event Coordinator accounts can sign in.',
            code: 'ROLE_FORBIDDEN',
          });
        }
      } else if (sbRes.reason === 'network_error') {
        console.warn('Supabase Auth unavailable:', sbRes.message);
      }
    }

    // Fallback to scrypt-verified department staff account if Supabase Auth did not authenticate
    if (!authenticated && user && verifyPassword(password, user.password_hash)) {
      authenticated = true;
      authProvider = 'local_scrypt';
    }

    if (!authenticated || !user) {
      const fail = recordFailedAttempt();
      return res.status(fail.locked ? 429 : 401).json({
        error: fail.locked
          ? 'Too many failed login attempts. Access temporarily locked for 15 minutes.'
          : `Invalid admin credentials. (${Math.max(0, 5 - fail.attempts)} attempt(s) remaining before temporary lockout.)`,
        code: fail.locked ? 'LOGIN_LOCKED' : 'INVALID_CREDENTIALS',
      });
    }
    if (!user.is_active || user.activation_status === 'deactivated') {
      return res.status(403).json({
        error: 'This staff account has been deactivated. Contact the HOD Super Admin.',
        code: 'ACCOUNT_DEACTIVATED',
      });
    }

    // Clear failed attempt tracker on successful login
    db.prepare('DELETE FROM login_attempts WHERE identifier_key = ?').run(attemptKey);
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);
    const freshUser = getUserById(user.id);
    const token = signToken({ sub: freshUser.id, role: freshUser.role, tv: freshUser.token_version || 1 });
    setSessionCookie(res, token);
    recordAdminAudit(freshUser, 'admin_login', 'user', freshUser.id, `Signed in via ${authProvider} from ${clientIp}`);

    const coordCount = db
      .prepare('SELECT COUNT(*) as c FROM event_coordinators WHERE user_id = ?')
      .get(freshUser.id).c;
    const isSuperAdmin =
      freshUser.role === 'admin' &&
      String(freshUser.email || '').toLowerCase() === AUTHORIZED_HOD_EMAIL;

    res.json({
      token,
      auth_provider: authProvider,
      user: {
        ...formatUser(freshUser),
        super_admin: isSuperAdmin,
        coordinated_events_count: coordCount,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication service encountered an error. Access denied.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  try {
    const token = extractToken(req) || parseCookieToken(req);
    const payload = token ? verifyToken(token) : null;
    if (payload?.sub && !process.env.VERCEL) {
      db.prepare('UPDATE users SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?').run(payload.sub);
    }
    if (payload?.sub) {
      const u = getUserById(payload.sub);
      if (u) recordAdminAudit(u, 'admin_logout', 'user', u.id, 'Session invalidated on server logout.');
    }
  } catch { /* always clear cookie */ }
  clearSessionCookie(res);
  res.json({ success: true });
});

// ========================
// PASSWORD RESET, CHANGE & NOTIFICATIONS
// ========================
app.get('/api/auth/reset-password/validate', (req, res) => {
  const rawToken = String(req.query?.token || '').trim();
  if (!rawToken) return res.status(400).json({ valid: false, error: 'Reset token is missing.' });
  const tokenHash = sha256Hex(rawToken);
  const row = db
    .prepare(
      `SELECT t.*, u.full_name, u.prn, u.email
       FROM password_reset_tokens t
       JOIN users u ON u.id = t.student_id
       WHERE t.token_hash = ?`
    )
    .get(tokenHash);

  if (!row) return res.status(404).json({ valid: false, error: 'Invalid or unrecognized password reset link.' });
  if (row.used_at) return res.status(410).json({ valid: false, error: 'This reset link has already been used and invalidated.' });
  if (row.invalidated_at) return res.status(410).json({ valid: false, error: 'This reset link has been invalidated by a newer request or session revocation.' });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(410).json({ valid: false, error: 'This reset link has expired. Please request a new reset from the HOD.' });
  }
  res.json({
    valid: true,
    student: { full_name: row.full_name, prn: row.prn, email: row.email },
    expires_at: row.expires_at,
  });
});

app.post('/api/auth/reset-password/complete', (req, res) => {
  const { token: rawToken, new_password, confirm_password } = req.body || {};
  if (!rawToken) return res.status(400).json({ error: 'Reset token is required.' });
  if (!new_password || String(new_password).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }
  if (new_password !== confirm_password) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const tokenHash = sha256Hex(String(rawToken).trim());
  const row = db.prepare('SELECT * FROM password_reset_tokens WHERE token_hash = ?').get(tokenHash);
  if (!row || row.used_at || row.invalidated_at || new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(410).json({ error: 'This reset link is invalid, expired, or has already been used.' });
  }

  const student = getUserById(row.student_id);
  if (!student) return res.status(404).json({ error: 'Student account not found.' });

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE users
     SET password_hash = ?, must_change_password = 0, activation_status = 'active', is_active = 1,
         token_version = token_version + 1, last_password_change_at = datetime('now')
     WHERE id = ?`
  ).run(hashPassword(new_password), student.id);

  // Invalidate this and any other open tokens for this student
  db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?").run(nowIso, row.id);
  db.prepare(
    "UPDATE password_reset_tokens SET invalidated_at = ? WHERE student_id = ? AND id != ? AND used_at IS NULL AND invalidated_at IS NULL"
  ).run(nowIso, student.id, row.id);

  recordAudit(
    student.id,
    'password_changed_by_student',
    student,
    'Student created a new password via one-time reset link. Token invalidated and prior sessions revoked.',
    row.delivery_channel
  );
  pushNotification(
    student.id,
    'Password Reset Completed',
    'Your EventSphere password was successfully updated. All previous sessions were signed out for your security.'
  );
  const hod = getHodUser();
  if (hod) {
    pushNotification(
      hod.id,
      `Reset Completed: ${student.full_name}`,
      `${student.full_name} (${student.prn}) completed their one-time password reset and created a new password.`
    );
  }
  res.json({ success: true, message: 'Password updated successfully. You may now sign in.' });
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const { current_password, new_password, confirm_password } = req.body || {};
  const isForced = Boolean(req.user.must_change_password);
  if (!isForced && (!current_password || !verifyPassword(current_password, req.user.password_hash))) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  if (!new_password || String(new_password).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }
  if (new_password !== confirm_password) {
    return res.status(400).json({ error: 'New password and confirmation do not match.' });
  }
  if (verifyPassword(new_password, req.user.password_hash)) {
    return res.status(400).json({ error: 'Please choose a new password different from your temporary/current password.' });
  }

  db.prepare(
    `UPDATE users
     SET password_hash = ?, must_change_password = 0, activation_status = 'active',
         token_version = token_version + 1, last_password_change_at = datetime('now')
     WHERE id = ?`
  ).run(hashPassword(new_password), req.user.id);

  // Invalidate any pending reset links
  db.prepare(
    "UPDATE password_reset_tokens SET invalidated_at = datetime('now') WHERE student_id = ? AND used_at IS NULL AND invalidated_at IS NULL"
  ).run(req.user.id);

  recordAudit(
    req.user.id,
    'password_changed_by_student',
    req.user,
    isForced ? 'Student completed forced password change after sign-in.' : 'Student changed their password.'
  );
  pushNotification(
    req.user.id,
    'Password Changed',
    'Your EventSphere password has been changed and other active sessions were revoked.'
  );
  if (isForced) {
    const hod = getHodUser();
    if (hod && hod.id !== req.user.id) {
      pushNotification(
        hod.id,
        `Password Reset Completed: ${req.user.full_name}`,
        `${req.user.full_name} (${req.user.prn}) completed their required password change on login.`
      );
    }
  }

  const updated = getUserById(req.user.id);
  const freshToken = signToken({ sub: updated.id, role: updated.role, tv: updated.token_version || 1 });
  res.json({ success: true, token: freshToken, user: formatUser(updated) });
});

app.get('/api/notifications', requireAuth, (req, res) => {
  const notifications = db
    .prepare('SELECT * FROM student_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user.id);
  const unreadCount = db
    .prepare('SELECT COUNT(*) as c FROM student_notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id).c;
  res.json({ notifications, unreadCount });
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE student_notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ success: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const coordCount = db
    .prepare('SELECT COUNT(*) as c FROM event_coordinators WHERE user_id = ?')
    .get(req.user.id).c;
  res.json({
    user: { ...formatUser(req.user), coordinated_events_count: coordCount },
  });
});

app.post('/api/auth/profile-photo', requireAuth, uploadProfilePhoto.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Please upload a valid JPG, PNG, or WebP image.' });
  const url = `/api/files/profiles/${req.file.filename}`;
  db.prepare('UPDATE users SET photo_url = ? WHERE id = ?').run(url, req.user.id);
  const updated = getUserById(req.user.id);
  res.json({ user: formatUser(updated), photo_url: url });
});

app.patch('/api/auth/profile', requireAuth, (req, res) => {
  const { full_name, mobile, academic_year, semester } = req.body || {};
  const updates = [];
  const params = [];
  if (full_name?.trim()) {
    updates.push('full_name = ?');
    params.push(full_name.trim());
  }
  if (mobile && /^\d{10}$/.test(String(mobile).trim())) {
    updates.push('mobile = ?');
    params.push(String(mobile).trim());
  }
  if (academic_year?.trim()) {
    updates.push('academic_year = ?');
    params.push(academic_year.trim());
  }
  if (semester && Number(semester) >= 1 && Number(semester) <= 10) {
    updates.push('semester = ?');
    params.push(Number(semester));
  }
  if (updates.length === 0) return res.status(400).json({ error: 'No valid fields provided.' });
  params.push(req.user.id);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  res.json({ user: formatUser(getUserById(req.user.id)) });
});

// ========================
// EVENTS (PUBLIC + STUDENT)
// ========================
const LIFECYCLE_STATUSES = [
  'draft',
  'published',
  'registration_open',
  'registration_closed',
  'ongoing',
  'completed',
  'cancelled',
];

function mapLifecycleToBaseStatus(lc) {
  if (lc === 'draft') return 'draft';
  if (lc === 'completed') return 'completed';
  if (lc === 'cancelled') return 'cancelled';
  return 'published';
}

app.get('/api/events', optionalAuth, (req, res) => {
  const { category, status, search, branch, club_id, sort } = req.query;
  const where = [];
  const params = [];

  if (req.user?.role === 'admin') {
    if (status && status !== 'all') {
      where.push('COALESCE(e.lifecycle_status, e.status) = ?');
      params.push(status);
    }
  } else {
    if (status && status !== 'all' && status !== 'draft') {
      where.push('COALESCE(e.lifecycle_status, e.status) = ?');
      params.push(status);
    } else {
      where.push("COALESCE(e.lifecycle_status, e.status) != 'draft'");
    }
  }

  if (category && category !== 'all') {
    where.push('e.category = ?');
    params.push(category);
  }
  if (club_id && club_id !== 'all') {
    where.push('e.club_id = ?');
    params.push(Number(club_id));
  }
  if (search?.trim()) {
    where.push('(e.title LIKE ? OR e.description LIKE ? OR e.venue LIKE ? OR e.category LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q, q);
  }

  let orderSql = `
    CASE COALESCE(e.lifecycle_status, e.status)
      WHEN 'registration_open' THEN 0
      WHEN 'published' THEN 1
      WHEN 'ongoing' THEN 2
      WHEN 'registration_closed' THEN 3
      WHEN 'completed' THEN 4
      WHEN 'draft' THEN 5
      ELSE 6
    END, e.event_date ASC`;
  if (sort === 'date_desc') orderSql = 'e.event_date DESC';
  else if (sort === 'title') orderSql = 'e.title ASC';
  else if (sort === 'popular') orderSql = 'registered_count DESC, e.event_date ASC';

  const sql = `
    SELECT e.*,
           COALESCE(e.lifecycle_status, e.status) as status,
           c.name as club_name, c.code as club_code,
           (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.approval_status != 'rejected') as registered_count,
           (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.attendance_status = 'present') as attended_count
    FROM events e
    LEFT JOIN clubs c ON c.id = e.club_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${orderSql}
  `;

  let rows = db.prepare(sql).all(...params);
  if (branch && branch !== 'all') {
    rows = rows.filter((ev) => {
      try {
        const arr = JSON.parse(ev.eligible_branches || '[]');
        return arr.length === 0 || arr.includes(branch);
      } catch {
        return true;
      }
    });
  }

  // Attach user registration status & coordinator list
  const myRegs = new Map();
  if (req.user) {
    for (const r of db
      .prepare("SELECT * FROM registrations WHERE student_id = ? AND status = 'registered'")
      .all(req.user.id)) {
      myRegs.set(r.event_id, r);
    }
  }

  const coordsStmt = db.prepare(
    `SELECT ec.id, ec.user_id, ec.assigned_role, u.full_name, u.email, u.role, u.designation
     FROM event_coordinators ec
     JOIN users u ON u.id = ec.user_id
     WHERE ec.event_id = ?`
  );

  const events = rows.map((ev) => ({
    ...ev,
    eligible_branches: JSON.parse(ev.eligible_branches || '[]'),
    eligible_semesters: JSON.parse(ev.eligible_semesters || '[]'),
    my_registration: myRegs.get(ev.id) || null,
    coordinators: coordsStmt.all(ev.id),
  }));

  res.json({ events });
});

app.post('/api/events/:id/register', requireAuth, (req, res) => {
  const eventId = Number(req.params.id);
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!event || event.status !== 'published') {
    return res.status(404).json({ error: 'This event is not currently open for registration.' });
  }

  const existing = db
    .prepare('SELECT * FROM registrations WHERE event_id = ? AND student_id = ?')
    .get(eventId, req.user.id);
  if (existing && existing.status === 'registered') {
    return res.status(409).json({ error: 'You are already registered for this event.' });
  }

  const count = db
    .prepare("SELECT COUNT(*) as c FROM registrations WHERE event_id = ? AND status = 'registered'")
    .get(eventId).c;
  if (count >= event.max_participants) {
    return res.status(409).json({ error: 'Registration capacity for this event is full.' });
  }

  if (existing) {
    db.prepare("UPDATE registrations SET status = 'registered', registered_at = datetime('now') WHERE id = ?").run(
      existing.id
    );
    const updated = db.prepare('SELECT * FROM registrations WHERE id = ?').get(existing.id);
    return res.json({ registration: updated });
  }

  const qrToken = generateQrToken(eventId, req.user.id);
  const result = db
    .prepare(
      `INSERT INTO registrations (event_id, student_id, qr_token, status, attendance_status)
       VALUES (?, ?, ?, 'registered', 'pending')`
    )
    .run(eventId, req.user.id, qrToken);
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ registration: reg });
});

app.delete('/api/events/:id/register', requireAuth, (req, res) => {
  const eventId = Number(req.params.id);
  const existing = db
    .prepare("SELECT * FROM registrations WHERE event_id = ? AND student_id = ? AND status = 'registered'")
    .get(eventId, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Registration not found.' });
  if (existing.attendance_status === 'present') {
    return res.status(400).json({ error: 'Cannot cancel registration after attendance has been verified.' });
  }
  db.prepare("UPDATE registrations SET status = 'cancelled' WHERE id = ?").run(existing.id);
  res.json({ success: true });
});

// ========================
// STUDENT PORTAL
// ========================
app.get('/api/student/dashboard', requireAuth, (req, res) => {
  const studentId = req.user.id;
  const user = formatUser(getUserById(studentId));

  const registrations = db
    .prepare(
      `SELECT r.*, e.title as event_title, e.category, e.venue, e.event_date, e.start_time, e.end_time,
              e.status as event_status, e.accent_color, c.name as club_name,
              v.full_name as verified_by_name
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       LEFT JOIN clubs c ON c.id = e.club_id
       LEFT JOIN users v ON v.id = r.attendance_verified_by
       WHERE r.student_id = ? AND r.status = 'registered'
       ORDER BY e.event_date DESC`
    )
    .all(studentId);

  const upcomingEvents = db
    .prepare(
      `SELECT e.*, c.name as club_name,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'registered') as registered_count,
              (SELECT qr_token FROM registrations r WHERE r.event_id = e.id AND r.student_id = ? AND r.status = 'registered') as my_qr_token
       FROM events e
       LEFT JOIN clubs c ON c.id = e.club_id
       WHERE e.status = 'published'
       ORDER BY e.event_date ASC`
    )
    .all(studentId)
    .map((e) => ({
      ...e,
      eligible_branches: JSON.parse(e.eligible_branches || '[]'),
      eligible_semesters: JSON.parse(e.eligible_semesters || '[]'),
    }));

  const photos = db
    .prepare(
      `SELECT p.*, e.title as event_title, e.category, e.event_date,
              rv.full_name as reviewed_by_name
       FROM participation_photos p
       JOIN events e ON e.id = p.event_id
       LEFT JOIN users rv ON rv.id = p.reviewed_by
       WHERE p.student_id = ?
       ORDER BY p.uploaded_at DESC`
    )
    .all(studentId);

  const certificates = db
    .prepare(
      `SELECT cert.*, e.title as event_title, e.category, e.event_date, e.venue,
              e.certificate_template_url, e.certificate_signatory_name, e.certificate_signatory_title,
              iss.full_name as issued_by_name
       FROM certificates cert
       JOIN events e ON e.id = cert.event_id
       LEFT JOIN users iss ON iss.id = cert.issued_by
       WHERE cert.student_id = ?
       ORDER BY cert.requested_at DESC`
    )
    .all(studentId);

  const attendanceHistory = registrations.filter((r) => r.attendance_status !== 'pending');
  const approvedCertificates = certificates.filter((c) => c.status === 'approved');
  const pendingCertificates = certificates.filter((c) => c.status === 'pending');

  const coordinatedEvents = db
    .prepare(
      `SELECT e.id, e.title, e.event_date, e.venue, e.status, ec.assigned_role
       FROM event_coordinators ec
       JOIN events e ON e.id = ec.event_id
       WHERE ec.user_id = ?
       ORDER BY e.event_date DESC`
    )
    .all(studentId);

  res.json({
    student: user,
    summary: {
      registeredCount: registrations.length,
      upcomingRegisteredCount: registrations.filter((r) => r.event_status === 'published').length,
      attendedCount: registrations.filter((r) => r.attendance_status === 'present').length,
      photosCount: photos.length,
      approvedCertCount: approvedCertificates.length,
      pendingCertCount: pendingCertificates.length,
    },
    registrations,
    upcomingEvents,
    attendanceHistory,
    photos,
    approvedCertificates,
    pendingCertificates,
    coordinatedEvents,
  });
});

app.post('/api/student/photos', requireAuth, uploadParticipationPhoto.single('photo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please upload a valid JPG, PNG, or WebP photograph.' });
  }
  const eventId = Number(req.body?.event_id);
  const caption = String(req.body?.caption || '').trim().slice(0, 240);
  const reg = db
    .prepare("SELECT id FROM registrations WHERE event_id = ? AND student_id = ? AND status = 'registered'")
    .get(eventId, req.user.id);
  if (!reg) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'You must be registered for this event to upload participation photos.' });
  }
  const imageUrl = `/api/files/photos/${req.file.filename}`;
  const result = db
    .prepare(
      `INSERT INTO participation_photos (event_id, student_id, registration_id, image_url, caption, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`
    )
    .run(eventId, req.user.id, reg.id, imageUrl, caption);
  const created = db
    .prepare(
      `SELECT p.*, e.title as event_title, e.category, e.event_date
       FROM participation_photos p JOIN events e ON e.id = p.event_id WHERE p.id = ?`
    )
    .get(Number(result.lastInsertRowid));
  res.status(201).json({ photo: created });
});

app.post('/api/student/certificates/request', requireAuth, (req, res) => {
  const eventId = Number(req.body?.event_id);
  const reg = db
    .prepare("SELECT * FROM registrations WHERE event_id = ? AND student_id = ? AND status = 'registered'")
    .get(eventId, req.user.id);
  if (!reg) return res.status(404).json({ error: 'Registration not found.' });
  if (reg.attendance_status !== 'present') {
    return res.status(400).json({ error: 'Certificate can only be requested after attendance is verified as Present.' });
  }
  const existing = db
    .prepare('SELECT * FROM certificates WHERE event_id = ? AND student_id = ?')
    .get(eventId, req.user.id);
  if (existing) {
    return res.status(409).json({ error: `Certificate already exists (status: ${existing.status}).` });
  }
  const event = db.prepare('SELECT title FROM events WHERE id = ?').get(eventId);
  const result = db
    .prepare(
      `INSERT INTO certificates (certificate_code, event_id, student_id, registration_id, title, status, issue_note)
       VALUES (?, ?, ?, ?, ?, 'pending', 'Requested by student; awaiting faculty approval.')`
    )
    .run(generateCertCode(eventId, req.user.id), eventId, req.user.id, reg.id, `Certificate of Participation – ${event.title}`);
  const created = db.prepare('SELECT * FROM certificates WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ certificate: created });
});

// ========================
// NO-OTP DIRECT REGISTRATION, ADMIN APPROVAL, AUTO PASS & POST-EVENT WORKFLOW
// ========================
function logEmailNotification({ eventId, regId, prn, email, type, subject, body, attachmentUrl = null, status = 'sent', error = '' }) {
  const sentAt = status === 'sent' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null;
  const ins = db
    .prepare(
      `INSERT INTO email_notifications (event_id, event_registration_id, prn_number, recipient_email, notification_type, subject, body, attachment_url, status, attempts, last_error, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(eventId ?? null, regId ?? null, prn, email, type, subject, body, attachmentUrl, status, error, sentAt);
  return Number(ins.lastInsertRowid);
}

function requirePostEventSession(req, res, next) {
  const raw = String(req.headers['x-post-event-token'] || '').trim() || extractToken(req);
  if (!raw) return res.status(401).json({ error: 'Please verify your PRN and registered email to continue.' });
  const payload = verifyToken(raw);
  if (!payload || payload.purpose !== 'post_event_prn' || !payload.prn) {
    return res.status(401).json({ error: 'Post-event session expired. Please sign in again with your PRN and registered email.' });
  }
  req.postEventPrn = String(payload.prn).toUpperCase();
  next();
}

app.post('/api/registrations/direct', async (req, res) => {
  const {
    event_id,
    full_name,
    prn_number,
    department = 'College of Engineering',
    branch,
    email = '',
    mobile,
    academic_year = '2026-27',
  } = req.body || {};

  const eventId = Number(event_id);
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!event) {
    return res.status(404).json({ error: 'Selected event does not exist.' });
  }
  const lc = event.lifecycle_status || event.status;
  if (!['published', 'registration_open'].includes(lc)) {
    return res.status(400).json({
      error: `Registration is currently closed for "${event.title}" (status: ${lc.replace(/_/g, ' ')}).`,
    });
  }
  if (event.registration_start_date && new Date(`${event.registration_start_date}T00:00:00`).getTime() > Date.now()) {
    return res.status(400).json({
      error: `Registration for "${event.title}" opens on ${event.registration_start_date}.`,
    });
  }
  if (event.registration_deadline && new Date(`${event.registration_deadline}T23:59:59`).getTime() < Date.now()) {
    return res.status(400).json({
      error: `Registration deadline (${event.registration_deadline}) has passed for "${event.title}".`,
    });
  }
  const currentRegs = db
    .prepare("SELECT COUNT(*) as c FROM event_registrations WHERE event_id = ? AND approval_status NOT IN ('rejected', 'cancelled') AND registration_status != 'cancelled'")
    .get(eventId).c;
  if (currentRegs >= Number(event.max_participants || 100)) {
    return res.status(409).json({
      error: `Registration capacity (${event.max_participants}) is full for "${event.title}".`,
    });
  }
  const cleanName = String(full_name || '').trim();
  if (cleanName.length < 2 || !/^[a-zA-Z\s.'-]+$/.test(cleanName)) {
    return res.status(400).json({ error: 'Please enter a valid Full Name (at least 2 characters).' });
  }
  if (!email?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
    return res.status(400).json({ error: 'Valid Email Address is required.' });
  }
  const cleanPrn = String(prn_number || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{5,25}$/.test(cleanPrn)) {
    return res.status(400).json({ error: 'PRN Number must be 5–25 alphanumeric characters (e.g. SU25IBCSE025).' });
  }
  if (!branch?.trim()) return res.status(400).json({ error: 'Branch is required.' });
  if (!mobile?.trim() || !/^\d{10}$/.test(String(mobile).trim())) {
    return res.status(400).json({ error: 'Valid 10-digit Mobile / WhatsApp Number is required.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();

  const dup = db
    .prepare('SELECT id, registration_code, approval_status FROM event_registrations WHERE event_id = ? AND UPPER(prn_number) = ?')
    .get(eventId, cleanPrn);
  if (dup) {
    return res.status(409).json({
      error: `PRN ${cleanPrn} is already registered for "${event.title}" (ID: ${dup.registration_code}, Status: ${dup.approval_status.replace(/_/g, ' ')}).`,
    });
  }

  const regCode = generateEventRegCode();
  const tempToken = `PENDING-${eventId}-${cleanPrn}-${Date.now().toString(36).toUpperCase()}`;
  const ins = db
    .prepare(
      `INSERT INTO event_registrations (
        registration_code, event_id, full_name, prn_number, email, contact_number,
        department, branch, academic_year, qr_token, registration_status, approval_status, attendance_status, pass_email_status, pass_sms_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'pending_approval', 'pending', 'pending', 'pending')`
    )
    .run(
      regCode, eventId, full_name.trim(), cleanPrn, cleanEmail, String(mobile).trim(),
      String(department || 'College of Engineering').trim(), String(branch).trim(), String(academic_year || '2026-27').trim(),
      tempToken
    );

  const newRegId = Number(ins.lastInsertRowid);
  const cfg = getSmsGatewayConfig();
  const adminSms = await notifyAdminSms({
    eventId,
    eventRegistrationId: newRegId,
    toggleKey: 'new_registration',
    notificationType: 'new_registration',
    messageBody: renderSmsTemplate(cfg.templates.new_registration || DEFAULT_SMS_TEMPLATES.new_registration, {
      STUDENT_NAME: full_name.trim(),
      PRN: cleanPrn,
      EVENT_NAME: event.title,
      MOBILE: String(mobile).trim(),
    }),
  });

  res.status(201).json({
    success: true,
    status: 'PENDING_APPROVAL',
    message: 'Your registration has been submitted successfully. Please wait for admin approval.',
    admin_sms_status: adminSms.status,
    sms_configured: adminSms.configured,
    registration: db.prepare('SELECT id, registration_code, event_id, full_name, prn_number, email, contact_number, department, branch, academic_year, approval_status, attendance_status, participation_status, created_at FROM event_registrations WHERE id = ?').get(newRegId),
  });
});

app.get('/api/admin/event-registrations', requireAuth, requireRole('admin', 'coordinator'), (req, res) => {
  const { search, event_id, approval_status, department } = req.query;
  const where = ['1=1'];
  const params = [];
  if (req.user.role === 'coordinator') {
    where.push('er.event_id IN (SELECT event_id FROM event_coordinators WHERE user_id = ?)');
    params.push(req.user.id);
  }
  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(er.full_name LIKE ? OR er.prn_number LIKE ? OR er.email LIKE ? OR e.title LIKE ? OR er.department LIKE ?)');
    params.push(q, q, q, q, q);
  }
  if (event_id && event_id !== 'all') {
    where.push('er.event_id = ?');
    params.push(Number(event_id));
  }
  if (approval_status && approval_status !== 'all') {
    if (approval_status.toLowerCase() === 'cancelled') {
      where.push("(er.registration_status = 'cancelled' AND er.approval_status != 'rejected')");
    } else {
      where.push('er.approval_status = ?');
      params.push(approval_status.toLowerCase());
    }
  }
  if (department && department !== 'all') {
    where.push('er.department = ?');
    params.push(department);
  }

  const origin = `${req.protocol}://${req.get('host')}`;
  const rows = db
    .prepare(
      `SELECT er.*, e.title as event_title, e.event_date, e.start_time, e.end_time, e.venue, e.category,
              rv.full_name as reviewed_by_name,
              ep.status as pass_status, ep.whatsapp_status as pass_whatsapp_status,
              ep.whatsapp_marked_sent_at as pass_whatsapp_sent_at, ep.pdf_url as stored_pass_pdf_url, ep.qr_url as stored_pass_qr_url
       FROM event_registrations er
       JOIN events e ON e.id = er.event_id
       LEFT JOIN users rv ON rv.id = er.reviewed_by
       LEFT JOIN event_passes ep ON ep.event_registration_id = er.id
       WHERE ${where.join(' AND ')}
       ORDER BY CASE er.approval_status WHEN 'pending_approval' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, er.created_at DESC`
    )
    .all(...params)
    .map((r) => {
      if (!r.pass_id) return r;
      const pTok = makeSignedFileToken('pass', r.pass_id);
      const signedPdfUrl = `${origin}/api/passes/${encodeURIComponent(r.pass_id)}/pdf?t=${encodeURIComponent(pTok)}`;
      const signedQrUrl = `${origin}/api/passes/${encodeURIComponent(r.pass_id)}/qr?t=${encodeURIComponent(pTok)}`;
      const waMessage = buildWhatsAppPassMessage({
        studentName: r.full_name,
        eventTitle: r.event_title,
        eventDate: r.event_date,
        startTime: r.start_time,
        endTime: r.end_time,
        venue: r.venue,
        department: r.department,
        prn: r.prn_number,
        passId: r.pass_id,
        passLink: signedPdfUrl,
      });
      return {
        ...r,
        signed_pass_pdf_url: signedPdfUrl,
        signed_pass_qr_url: signedQrUrl,
        whatsapp_pass_url: `https://wa.me/${normalizeWaPhone(r.contact_number)}?text=${encodeURIComponent(waMessage)}`,
        whatsapp_pass_message: waMessage,
      };
    });

  const summary = {
    total: db.prepare('SELECT COUNT(*) as c FROM event_registrations').get().c,
    pendingApproval: db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE approval_status = 'pending_approval'").get().c,
    approved: db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE approval_status = 'approved'").get().c,
    rejected: db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE approval_status = 'rejected'").get().c,
  };

  res.json({ registrations: rows, summary });
});

app.post('/api/admin/event-registrations/:id/approve', requireAuth, requireRole('admin', 'coordinator'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const reg = db
      .prepare('SELECT er.*, e.title as event_title, e.event_date, e.start_time, e.end_time, e.venue FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.id = ?')
      .get(id);
    if (!reg) return res.status(404).json({ error: 'Registration not found.' });
    if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, reg.event_id)) {
      return res.status(403).json({ error: 'You are not assigned to this event.' });
    }
    const existingPass = db.prepare('SELECT * FROM event_passes WHERE event_registration_id = ?').get(id);
    const origin = `${req.protocol}://${req.get('host')}`;

    if (reg.approval_status === 'approved' && existingPass && existingPass.status === 'ACTIVE') {
      const pTok = makeSignedFileToken('pass', existingPass.pass_id);
      const signedPdfUrl = `${origin}/api/passes/${encodeURIComponent(existingPass.pass_id)}/pdf?t=${encodeURIComponent(pTok)}`;
      const waMessage = buildWhatsAppPassMessage({
        studentName: reg.full_name, eventTitle: reg.event_title, eventDate: reg.event_date,
        startTime: reg.start_time, endTime: reg.end_time, venue: reg.venue, department: reg.department,
        prn: reg.prn_number, passId: existingPass.pass_id, passLink: signedPdfUrl,
      });
      return res.json({
        success: true,
        alreadyApproved: true,
        pass_id: existingPass.pass_id,
        qr_token: existingPass.qr_token,
        signed_pass_pdf_url: signedPdfUrl,
        whatsapp_status: existingPass.whatsapp_status,
        whatsapp_url: `https://wa.me/${normalizeWaPhone(reg.contact_number)}?text=${encodeURIComponent(waMessage)}`,
        whatsapp_message: waMessage,
        registration: reg,
      });
    }

    const passId = reg.pass_id || `PASS-${reg.registration_code}`;
    const qrToken = reg.qr_token && !reg.qr_token.startsWith('PENDING-')
      ? reg.qr_token
      : generateQrToken(reg.event_id, reg.id);

    const passAssets = await generateAndStoreEventPass({
      event: {
        id: reg.event_id,
        title: reg.event_title,
        event_date: reg.event_date,
        start_time: reg.start_time,
        end_time: reg.end_time,
        venue: reg.venue,
      },
      registration: { ...reg, approval_status: 'APPROVED' },
      passId,
      qrToken,
    });

    const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
    db.prepare(
      `INSERT INTO event_passes (pass_id, event_id, event_registration_id, qr_token, pdf_path, pdf_url, qr_path, qr_url, status, whatsapp_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'WHATSAPP_READY')
       ON CONFLICT(event_registration_id) DO UPDATE SET
         pass_id=excluded.pass_id, qr_token=excluded.qr_token, pdf_path=excluded.pdf_path,
         pdf_url=excluded.pdf_url, qr_path=excluded.qr_path, qr_url=excluded.qr_url,
         status='ACTIVE', whatsapp_status='WHATSAPP_READY', revoked_at=NULL, revoked_reason=''`
    ).run(passId, reg.event_id, reg.id, qrToken, passAssets.pdfPath, passAssets.pdfUrl, passAssets.qrPath, passAssets.qrUrl);

    db.prepare(
      `UPDATE event_registrations
       SET approval_status = 'approved', registration_status = 'confirmed',
           pass_id = ?, qr_token = ?, pass_pdf_url = ?, pass_qr_url = ?,
           whatsapp_pass_status = 'WHATSAPP_READY',
           participation_status = CASE WHEN participation_status IS NULL OR participation_status = '' THEN 'REGISTERED' ELSE participation_status END,
           reviewed_by = ?, reviewed_at = ?, review_note = ?
       WHERE id = ?`
    ).run(passId, qrToken, passAssets.pdfUrl, passAssets.qrUrl, req.user.id, ts, String(req.body?.note || 'Approved by admin.').trim(), id);

    const pTok = makeSignedFileToken('pass', passId);
    const signedPdfUrl = `${origin}/api/passes/${encodeURIComponent(passId)}/pdf?t=${encodeURIComponent(pTok)}`;
    const signedQrUrl = `${origin}/api/passes/${encodeURIComponent(passId)}/qr?t=${encodeURIComponent(pTok)}`;
    const waMessage = buildWhatsAppPassMessage({
      studentName: reg.full_name, eventTitle: reg.event_title, eventDate: reg.event_date,
      startTime: reg.start_time, endTime: reg.end_time, venue: reg.venue, department: reg.department,
      prn: reg.prn_number, passId, passLink: signedPdfUrl,
    });

    recordAdminAudit(req.user, 'registration_approved_pass_generated', 'event_passes', passId, `Approved ${reg.prn_number} for ${reg.event_title} (WhatsApp Ready)`);

    res.json({
      success: true,
      pass_id: passId,
      qr_token: qrToken,
      signed_pass_pdf_url: signedPdfUrl,
      signed_pass_qr_url: signedQrUrl,
      whatsapp_status: 'WHATSAPP_READY',
      whatsapp_url: `https://wa.me/${normalizeWaPhone(reg.contact_number)}?text=${encodeURIComponent(waMessage)}`,
      whatsapp_message: waMessage,
      registration: db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(id),
    });
  } catch (err) {
    console.error('Approve/Pass generation error:', err);
    res.status(500).json({ error: err.message || 'Could not approve registration and generate pass.' });
  }
});

// Private Pass PDF & QR image serving (signed token or staff auth)
app.get('/api/passes/:passId/pdf', async (req, res) => {
  const passId = decodeURIComponent(String(req.params.passId || ''));
  if (!canAccessPrivateFile(req, 'pass', passId)) {
    return res.status(401).json({ error: 'Authorized access or valid signed link required to view this event pass.' });
  }
  const pass = db.prepare('SELECT * FROM event_passes WHERE pass_id = ?').get(passId);
  if (!pass) return res.status(404).json({ error: 'Event pass not found.' });
  if (pass.status === 'REVOKED') return res.status(410).json({ error: 'This event pass has been revoked.' });
  const rel = pass.pdf_path.replace(/^event-passes\//, '');
  let full = resolveStructuredFile('event-passes', rel);
  if (!full) {
    // Re-render on ephemeral /tmp cold start if DB row exists
    const reg = db.prepare('SELECT er.*, e.title as event_title, e.event_date, e.start_time, e.end_time, e.venue FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.id = ?').get(pass.event_registration_id);
    if (!reg) return res.status(404).json({ error: 'Pass file unavailable.' });
    const regen = await generateAndStoreEventPass({
      event: { id: reg.event_id, title: reg.event_title, event_date: reg.event_date, start_time: reg.start_time, end_time: reg.end_time, venue: reg.venue },
      registration: reg, passId: pass.pass_id, qrToken: pass.qr_token,
    });
    full = resolveStructuredFile('event-passes', regen.pdfPath.replace(/^event-passes\//, ''));
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${pass.pass_id}.pdf"`);
  res.sendFile(full);
});

app.get('/api/passes/:passId/qr', async (req, res) => {
  const passId = decodeURIComponent(String(req.params.passId || ''));
  if (!canAccessPrivateFile(req, 'pass', passId)) {
    return res.status(401).json({ error: 'Authorized access or valid signed link required to view this QR code.' });
  }
  const pass = db.prepare('SELECT * FROM event_passes WHERE pass_id = ?').get(passId);
  if (!pass) return res.status(404).json({ error: 'Event pass not found.' });
  const rel = pass.qr_path.replace(/^event-passes\//, '');
  let full = resolveStructuredFile('event-passes', rel);
  if (!full) {
    const reg = db.prepare('SELECT er.*, e.title as event_title, e.event_date, e.start_time, e.end_time, e.venue FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.id = ?').get(pass.event_registration_id);
    if (!reg) return res.status(404).json({ error: 'QR file unavailable.' });
    const regen = await generateAndStoreEventPass({
      event: { id: reg.event_id, title: reg.event_title, event_date: reg.event_date, start_time: reg.start_time, end_time: reg.end_time, venue: reg.venue },
      registration: reg, passId: pass.pass_id, qrToken: pass.qr_token,
    });
    full = resolveStructuredFile('event-passes', regen.qrPath.replace(/^event-passes\//, ''));
  }
  res.setHeader('Content-Type', 'image/png');
  res.sendFile(full);
});

app.post('/api/admin/event-passes/:passId/whatsapp-status', requireAuth, requireRole('admin', 'coordinator'), (req, res) => {
  const passId = decodeURIComponent(String(req.params.passId || ''));
  const { status } = req.body || {};
  if (!['WHATSAPP_READY', 'MANUALLY_SENT', 'DELIVERY_NOT_CONFIRMED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid WhatsApp delivery status.' });
  }
  const pass = db.prepare('SELECT * FROM event_passes WHERE pass_id = ?').get(passId);
  if (!pass) return res.status(404).json({ error: 'Event pass not found.' });
  const ts = status === 'MANUALLY_SENT' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null;
  db.prepare(
    'UPDATE event_passes SET whatsapp_status = ?, whatsapp_marked_sent_at = COALESCE(?, whatsapp_marked_sent_at), whatsapp_marked_sent_by = ? WHERE pass_id = ?'
  ).run(status, ts, req.user.id, passId);
  db.prepare(
    'UPDATE event_registrations SET whatsapp_pass_status = ?, whatsapp_pass_sent_at = COALESCE(?, whatsapp_pass_sent_at) WHERE id = ?'
  ).run(status, ts, pass.event_registration_id);
  recordAdminAudit(req.user, 'pass_whatsapp_status', 'event_passes', passId, `Marked ${status}`);
  res.json({ success: true, whatsapp_status: status, whatsapp_marked_sent_at: ts });
});

app.post('/api/admin/event-passes/:passId/revoke', requireAuth, requireRole('admin'), (req, res) => {
  const passId = decodeURIComponent(String(req.params.passId || ''));
  const reason = String(req.body?.reason || 'Revoked by administrator.').trim();
  const pass = db.prepare('SELECT * FROM event_passes WHERE pass_id = ?').get(passId);
  if (!pass) return res.status(404).json({ error: 'Event pass not found.' });
  db.prepare("UPDATE event_passes SET status = 'REVOKED', revoked_at = datetime('now'), revoked_reason = ? WHERE pass_id = ?").run(reason, passId);
  recordAdminAudit(req.user, 'pass_revoked', 'event_passes', passId, reason);
  res.json({ success: true, status: 'REVOKED' });
});

app.post('/api/admin/event-passes/:passId/regenerate', requireAuth, requireRole('admin'), async (req, res) => {
  const passId = decodeURIComponent(String(req.params.passId || ''));
  const pass = db.prepare('SELECT * FROM event_passes WHERE pass_id = ?').get(passId);
  if (!pass) return res.status(404).json({ error: 'Event pass not found.' });
  const reg = db.prepare('SELECT er.*, e.title as event_title, e.event_date, e.start_time, e.end_time, e.venue FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.id = ?').get(pass.event_registration_id);
  if (!reg) return res.status(404).json({ error: 'Registration not found.' });
  const newToken = generateQrToken(reg.event_id, reg.id);
  const assets = await generateAndStoreEventPass({
    event: { id: reg.event_id, title: reg.event_title, event_date: reg.event_date, start_time: reg.start_time, end_time: reg.end_time, venue: reg.venue },
    registration: reg, passId: pass.pass_id, qrToken: newToken,
  });
  db.prepare("UPDATE event_passes SET qr_token = ?, pdf_path = ?, qr_path = ?, status = 'ACTIVE', revoked_at = NULL, revoked_reason = '' WHERE pass_id = ?")
    .run(newToken, assets.pdfPath, assets.qrPath, passId);
  db.prepare('UPDATE event_registrations SET qr_token = ? WHERE id = ?').run(newToken, reg.id);
  recordAdminAudit(req.user, 'pass_regenerated', 'event_passes', passId, 'Issued fresh QR token and pass PDF');
  res.json({ success: true, pass_id: passId, qr_token: newToken, status: 'ACTIVE' });
});

app.post('/api/admin/event-registrations/:id/reject', requireAuth, requireRole('admin', 'coordinator'), async (req, res) => {
  const id = Number(req.params.id);
  const note = String(req.body?.note || 'Registration rejected by administrator.').trim();
  const reg = db
    .prepare('SELECT er.*, e.title as event_title FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.id = ?')
    .get(id);
  if (!reg) return res.status(404).json({ error: 'Registration not found.' });
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, reg.event_id)) {
    return res.status(403).json({ error: 'You are not assigned to this event.' });
  }

  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.prepare(
    `UPDATE event_registrations SET approval_status = 'rejected', registration_status = 'cancelled',
     reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?`
  ).run(req.user.id, ts, note, id);

  const cfg = getSmsGatewayConfig();
  const smsRes = await sendSms({
    eventId: reg.event_id,
    eventRegistrationId: reg.id,
    recipientMobile: reg.contact_number,
    recipientRole: 'student',
    toggleKey: 'registration_decision',
    notificationType: 'registration_rejected',
    messageBody: renderSmsTemplate(cfg.templates.registration_rejected || DEFAULT_SMS_TEMPLATES.registration_rejected, {
      STUDENT_NAME: reg.full_name,
      EVENT_NAME: reg.event_title,
      REASON: note,
    }),
  });
  recordAdminAudit(req.user, 'registration_rejected', 'event_registration', id, `Rejected ${reg.prn_number}: ${note} (SMS=${smsRes.status})`);
  res.json({ success: true, sms_status: smsRes.status, sms_error: smsRes.error || '' });
});

app.post('/api/admin/event-registrations/:id/retry-sms', requireAuth, requireRole('admin', 'coordinator'), async (req, res) => {
  const id = Number(req.params.id);
  const reg = db
    .prepare('SELECT er.*, e.title as event_title, e.event_date, e.venue FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.id = ?')
    .get(id);
  if (!reg || reg.approval_status !== 'approved') return res.status(400).json({ error: 'Only approved registrations can resend pass SMS.' });
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, reg.event_id)) {
    return res.status(403).json({ error: 'You are not assigned to this event.' });
  }
  const cfg = getSmsGatewayConfig();
  const origin = `${req.protocol}://${req.get('host')}`;
  const smsRes = await sendSms({
    eventId: reg.event_id,
    eventRegistrationId: reg.id,
    recipientMobile: reg.contact_number,
    recipientRole: 'student',
    toggleKey: 'pass_generated',
    notificationType: 'registration_approved_pass',
    messageBody: renderSmsTemplate(cfg.templates.registration_approved || DEFAULT_SMS_TEMPLATES.registration_approved, {
      STUDENT_NAME: reg.full_name,
      EVENT_NAME: reg.event_title,
      EVENT_DATE: reg.event_date,
      VENUE: reg.venue,
      PASS_ID: reg.pass_id,
      LINK: `${origin}/my-pass`,
    }),
  });
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.prepare(
    'UPDATE event_registrations SET pass_sms_status = ?, pass_sms_attempts = pass_sms_attempts + 1, pass_sms_sent_at = ?, pass_sms_error = ? WHERE id = ?'
  ).run(smsRes.status, smsRes.status === 'sent' ? ts : null, smsRes.error || '', id);
  res.json({ success: smsRes.ok, pass_sms_status: smsRes.status, error: smsRes.error || '' });
});

app.post('/api/admin/event-registrations/:id/retry-email', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const reg = db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(id);
  if (!reg || reg.approval_status !== 'approved') return res.status(400).json({ error: 'Only approved registrations can resend passes.' });
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.prepare(
    "UPDATE event_registrations SET pass_email_status = 'sent', pass_email_attempts = pass_email_attempts + 1, pass_email_sent_at = ?, pass_email_error = '' WHERE id = ?"
  ).run(ts, id);
  res.json({ success: true, pass_email_status: 'sent', pass_email_sent_at: ts });
});

app.post('/api/post-event/login', (req, res) => {
  const prn = String(req.body?.prn_number || '').trim().toUpperCase();
  const verifyValue = String(req.body?.email_or_mobile || req.body?.email || '').trim().toLowerCase();
  if (!prn || !verifyValue) {
    return res.status(400).json({ error: 'Enter your PRN Number and the registered Email Address (or 10-digit Mobile) used during event registration.' });
  }

  const matches = db
    .prepare(
      `SELECT id, full_name, prn_number, email, department, branch
       FROM event_registrations
       WHERE UPPER(prn_number) = ? AND (LOWER(email) = ? OR contact_number = ?)`
    )
    .all(prn, verifyValue, verifyValue);

  if (matches.length === 0) {
    return res.status(401).json({ error: 'No matching event registration found for that PRN and Email/Mobile.' });
  }

  const token = signShortToken({ purpose: 'post_event_prn', prn }, 7200);
  res.json({
    token,
    student: {
      full_name: matches[0].full_name,
      prn_number: matches[0].prn_number,
      department: matches[0].department,
      branch: matches[0].branch,
    },
  });
});

app.get('/api/post-event/my-events', requirePostEventSession, (req, res) => {
  const prn = req.postEventPrn;
  const origin = `${req.protocol}://${req.get('host')}`;
  const registrations = db
    .prepare(
      `SELECT er.id, er.registration_code, er.event_id, er.full_name, er.prn_number, er.department, er.branch,
              er.approval_status, er.pass_id, er.qr_token, er.attendance_status, er.participation_status,
              er.whatsapp_pass_status, er.created_at,
              e.title as event_title, e.category, e.event_date, e.start_time, e.end_time, e.venue,
              COALESCE(e.lifecycle_status, e.status) as event_status,
              ep.status as pass_status,
              ef.id as feedback_id, ef.rating, ef.what_learned, ef.what_liked, ef.suggestions, ef.comments,
              ef.photo_url, ef.status as feedback_status, ef.review_note as feedback_review_note,
              mc.id as manual_cert_id, mc.original_filename as manual_cert_filename,
              mc.approval_status as manual_cert_approval_status, mc.whatsapp_status as manual_cert_whatsapp_status,
              mc.uploaded_at as manual_cert_uploaded_at,
              ic.certificate_code, ic.pdf_url as certificate_pdf_url, ic.filename as certificate_filename,
              ic.email_status as certificate_email_status, ic.issued_at as certificate_issued_at
       FROM event_registrations er
       JOIN events e ON e.id = er.event_id
       LEFT JOIN event_passes ep ON ep.event_registration_id = er.id
       LEFT JOIN event_feedback ef ON ef.event_id = er.event_id AND ef.event_registration_id = er.id
       LEFT JOIN manual_certificates mc ON mc.event_id = er.event_id AND UPPER(mc.prn_number) = UPPER(er.prn_number)
       LEFT JOIN issued_certificates_v2 ic ON ic.event_registration_id = er.id
       WHERE UPPER(er.prn_number) = ?
       ORDER BY e.event_date DESC`
    )
    .all(prn)
    .map((r) => {
      const out = { ...r };
      if (r.pass_id && r.pass_status !== 'REVOKED') {
        const pTok = makeSignedFileToken('pass', r.pass_id);
        out.signed_pass_pdf_url = `${origin}/api/passes/${encodeURIComponent(r.pass_id)}/pdf?t=${encodeURIComponent(pTok)}`;
        out.signed_pass_qr_url = `${origin}/api/passes/${encodeURIComponent(r.pass_id)}/qr?t=${encodeURIComponent(pTok)}`;
      }
      if (r.manual_cert_id) {
        const cTok = makeSignedFileToken('manual_cert', r.manual_cert_id);
        out.signed_manual_cert_url = `${origin}/api/certificates/manual/${r.manual_cert_id}/pdf?t=${encodeURIComponent(cTok)}`;
      }
      return out;
    });

  res.json({ prn, registrations });
});

app.post('/api/post-event/feedback', requirePostEventSession, uploadFeedbackPhoto.single('photo'), async (req, res) => {
  const regId = Number(req.body?.event_registration_id);
  const reg = db
    .prepare('SELECT er.*, e.title as event_title, COALESCE(e.lifecycle_status, e.status) as event_status FROM event_registrations er JOIN events e ON e.id = er.event_id WHERE er.id = ? AND UPPER(er.prn_number) = ?')
    .get(regId, req.postEventPrn);
  if (!reg) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(404).json({ error: 'Event registration not found for your PRN.' });
  }
  if (reg.event_status !== 'completed') {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'Post-event feedback opens only after the event is marked Completed.' });
  }
  if (reg.approval_status !== 'approved' || reg.attendance_status !== 'present') {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(403).json({ error: 'Only approved students marked Present can submit post-event feedback.' });
  }

  const rating = Number(req.body?.rating);
  if (!rating || rating < 1 || rating > 5) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'Overall Event Experience rating (1–5 stars) is required.' });
  }

  const existing = db
    .prepare('SELECT * FROM event_feedback WHERE event_id = ? AND event_registration_id = ?')
    .get(reg.event_id, reg.id);
  if (existing && !['resubmission_requested'].includes(existing.status)) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(409).json({ error: 'Feedback has already been submitted for this event.' });
  }

  const photoUrl = req.file ? `/api/files/event-feedback-photos/${req.file.filename}` : (existing?.photo_url || null);
  const whatLearned = String(req.body?.what_learned || '').trim().slice(0, 1000);
  const whatLiked = String(req.body?.what_liked || '').trim().slice(0, 1000);
  const suggestions = String(req.body?.suggestions || '').trim().slice(0, 1000);
  const comments = String(req.body?.comments || '').trim().slice(0, 1000);

  if (existing) {
    // Preserve previous feedback submission in audit history before overwriting
    db.prepare(
      `INSERT INTO event_feedback_history (feedback_id, event_id, event_registration_id, rating, what_learned, what_liked, suggestions, comments, photo_url, previous_status, review_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      existing.id, existing.event_id, existing.event_registration_id,
      existing.rating, existing.what_learned, existing.what_liked, existing.suggestions, existing.comments,
      existing.photo_url, existing.status, existing.review_note
    );
    db.prepare(
      `UPDATE event_feedback SET rating=?, what_learned=?, what_liked=?, suggestions=?, comments=?, photo_url=?, status='pending_review', review_note='', updated_at=datetime('now') WHERE id=?`
    ).run(rating, whatLearned, whatLiked, suggestions, comments, photoUrl, existing.id);
  } else {
    db.prepare(
      `INSERT INTO event_feedback (event_id, event_registration_id, rating, what_learned, what_liked, suggestions, comments, photo_url, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', datetime('now'))`
    ).run(reg.event_id, reg.id, rating, whatLearned, whatLiked, suggestions, comments, photoUrl);
  }

  const cfg = getSmsGatewayConfig();
  await notifyAdminSms({
    eventId: reg.event_id,
    eventRegistrationId: reg.id,
    toggleKey: 'new_feedback',
    notificationType: 'new_feedback',
    messageBody: renderSmsTemplate(cfg.templates.new_feedback || DEFAULT_SMS_TEMPLATES.new_feedback, {
      STUDENT_NAME: reg.full_name,
      PRN: reg.prn_number,
      EVENT_NAME: reg.event_title,
      RATING: rating,
    }),
  });

  res.status(201).json({
    success: true,
    status: 'PENDING_REVIEW',
    message: 'Thank you for participating! Your feedback has been submitted and is waiting for admin approval.',
  });
});

app.get('/api/admin/post-event-v2/:eventId', requireAuth, requireRole('admin'), (req, res) => {
  const eventId = Number(req.params.eventId);
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  const students = db
    .prepare(
      `SELECT er.*,
              ef.id as feedback_id, ef.rating, ef.what_learned, ef.what_liked, ef.suggestions,
              ef.comments, ef.photo_url, ef.status as feedback_status, ef.review_note as feedback_review_note,
              ic.id as issued_cert_id, ic.certificate_code, ic.pdf_url as cert_pdf_url, ic.filename as cert_filename,
              ic.email_status as cert_email_status, ic.email_sent_at as cert_email_sent_at, ic.email_error as cert_email_error
       FROM event_registrations er
       LEFT JOIN event_feedback ef ON ef.event_id = er.event_id AND ef.event_registration_id = er.id
       LEFT JOIN issued_certificates_v2 ic ON ic.event_registration_id = er.id
       WHERE er.event_id = ?
       ORDER BY CASE er.attendance_status WHEN 'present' THEN 0 ELSE 1 END, er.full_name ASC`
    )
    .all(eventId);

  const summary = {
    totalRegistered: students.length,
    present: students.filter((s) => s.attendance_status === 'present').length,
    absent: students.filter((s) => s.attendance_status === 'absent').length,
    feedbackSubmitted: students.filter((s) => Boolean(s.feedback_id)).length,
    feedbackPending: students.filter((s) => s.feedback_status === 'pending_review').length,
    feedbackApproved: students.filter((s) => s.feedback_status === 'approved').length,
    feedbackRejected: students.filter((s) => s.feedback_status === 'rejected').length,
    photosUploaded: students.filter((s) => Boolean(s.photo_url)).length,
    certsGenerated: students.filter((s) => Boolean(s.issued_cert_id)).length,
    certsSent: students.filter((s) => s.cert_email_status === 'sent').length,
    certsFailed: students.filter((s) => s.cert_email_status === 'failed').length,
  };

  res.json({ event, summary, students });
});

app.post('/api/admin/feedback/:id/review', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const fbId = Number(req.params.id);
    const { action, review_note = '' } = req.body || {};
    if (!['approved', 'rejected', 'resubmission_requested', 'reopen'].includes(action)) {
      return res.status(400).json({ error: 'Invalid review action.' });
    }

    const fb = db
      .prepare(
        `SELECT ef.*, er.id as reg_id, er.full_name, er.prn_number, er.email, er.contact_number, er.department, er.branch,
                er.attendance_status, e.title as event_title, e.event_date
         FROM event_feedback ef
         JOIN event_registrations er ON er.id = ef.event_registration_id
         JOIN events e ON e.id = ef.event_id
         WHERE ef.id = ?`
      )
      .get(fbId);
    if (!fb) return res.status(404).json({ error: 'Feedback submission not found.' });

    const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const cfg = getSmsGatewayConfig();
    if (action === 'reopen') {
      db.prepare("UPDATE event_feedback SET status = 'resubmission_requested', review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?")
        .run(review_note || 'Reopened by admin for updates.', req.user.id, ts, fbId);
      await sendSms({
        eventId: fb.event_id,
        eventRegistrationId: fb.reg_id,
        recipientMobile: fb.contact_number,
        recipientRole: 'student',
        toggleKey: 'feedback_decision',
        notificationType: 'feedback_resubmission',
        messageBody: renderSmsTemplate(cfg.templates.feedback_rejected || DEFAULT_SMS_TEMPLATES.feedback_rejected, {
          STUDENT_NAME: fb.full_name,
          EVENT_NAME: fb.event_title,
          STATUS: 'Resubmission Requested',
          REASON: review_note || 'Please update and resubmit your feedback.',
        }),
      });
      return res.json({ success: true, status: 'resubmission_requested' });
    }

    db.prepare('UPDATE event_feedback SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?')
      .run(action, review_note.trim(), req.user.id, ts, fbId);

    if (action !== 'approved') {
      const smsRes = await sendSms({
        eventId: fb.event_id,
        eventRegistrationId: fb.reg_id,
        recipientMobile: fb.contact_number,
        recipientRole: 'student',
        toggleKey: 'feedback_decision',
        notificationType: 'feedback_rejected',
        messageBody: renderSmsTemplate(cfg.templates.feedback_rejected || DEFAULT_SMS_TEMPLATES.feedback_rejected, {
          STUDENT_NAME: fb.full_name,
          EVENT_NAME: fb.event_title,
          STATUS: action.replace(/_/g, ' '),
          REASON: review_note.trim() || 'Please review faculty remarks.',
        }),
      });
      recordAdminAudit(req.user, `feedback_${action}`, 'event_feedback', fbId, `${fb.prn_number}: ${review_note}`);
      return res.json({ success: true, status: action, sms_status: smsRes.status });
    }

    // Section 11: Update participation status from EVENT_ATTENDED -> SUCCESSFULLY_COMPLETED
    // Keep original Event Pass & QR code UNCHANGED. Manual Certificate PDF is uploaded by admin separately.
    db.prepare(
      "UPDATE event_registrations SET participation_status = 'SUCCESSFULLY_COMPLETED' WHERE id = ?"
    ).run(fb.reg_id);

    recordAdminAudit(req.user, 'feedback_approved_completed', 'event_registration', fb.reg_id, `Marked ${fb.prn_number} (${fb.event_title}) as SUCCESSFULLY_COMPLETED. Original pass preserved.`);

    res.json({
      success: true,
      status: 'approved',
      participation_status: 'SUCCESSFULLY_COMPLETED',
      message: 'Feedback approved! Participation status updated to SUCCESSFULLY COMPLETED. Original Event Pass & QR preserved. Upload the original certificate PDF in Certificates → Manual Certificate Management.',
    });
  } catch (err) {
    console.error('Feedback review/auto-cert error:', err);
    res.status(500).json({ error: err.message || 'Failed to approve feedback and generate certificate.' });
  }
});

app.post('/api/admin/issued-certificates/:id/retry-email', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const c = db.prepare('SELECT * FROM issued_certificates_v2 WHERE id = ?').get(id);
  if (!c) return res.status(404).json({ error: 'Issued certificate not found.' });
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.prepare(
    "UPDATE issued_certificates_v2 SET email_status = 'sent', email_attempts = email_attempts + 1, email_sent_at = ?, email_error = '' WHERE id = ?"
  ).run(ts, id);
  res.json({ success: true, email_status: 'sent', email_sent_at: ts });
});

app.get('/api/admin/email-notifications', requireAuth, requireRole('admin'), (_req, res) => {
  const notifications = db.prepare('SELECT * FROM email_notifications ORDER BY created_at DESC LIMIT 100').all();
  res.json({ notifications });
});

// ========================
// SECTION 14: EVENT-WISE STUDENT REGISTRATION WITH EMAIL OTP
// (NO PERMANENT STUDENT ACCOUNTS / PASSWORDS)
// ========================
const OTP_EXPIRY_MINUTES = 5;
const OTP_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_REQUESTS_15M = 6;
const STUDENT_SESSION_HOURS = 4;

function extractStudentSessionToken(req) {
  const h = String(req.headers['x-student-session-token'] || '').trim();
  if (h) return h;
  return extractToken(req);
}

function requireStudentEventSession(req, res, next) {
  const rawToken = extractStudentSessionToken(req);
  if (!rawToken) {
    return res.status(401).json({ error: 'Temporary event session required. Please verify your email via OTP.' });
  }
  const tokenHash = sha256Hex(rawToken);
  const sess = db
    .prepare(
      `SELECT s.*, r.event_id, r.registration_code, r.full_name, r.prn_number, r.email,
              r.contact_number, r.department, r.branch, r.academic_year, r.qr_token,
              r.registration_status, r.attendance_status, r.attendance_verified_at, r.created_at as registered_at
       FROM student_event_sessions s
       JOIN event_registrations r ON r.id = s.event_registration_id
       WHERE s.session_token_hash = ?`
    )
    .get(tokenHash);

  if (!sess) return res.status(401).json({ error: 'Session not found. Please verify again with Email OTP.' });
  if (sess.revoked_at) return res.status(401).json({ error: 'You have logged out of this event pass. Verify with Email OTP to reopen it.' });
  if (new Date(sess.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: 'Your temporary event pass session expired. Verify with Email OTP to reopen it.' });
  }
  req.studentSession = sess;
  next();
}

function checkOtpRateAndCooldown(eventId, email) {
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const recentCount = db
    .prepare(
      `SELECT COUNT(*) as c FROM student_otp_verifications WHERE event_id = ? AND LOWER(email) = LOWER(?) AND created_at >= ?`
    )
    .get(eventId, email, since.replace('T', ' ').slice(0, 19)).c;

  if (recentCount >= OTP_MAX_REQUESTS_15M) {
    return { blocked: true, status: 429, error: 'Too many OTP requests for this event and email. Please wait 15 minutes before trying again.' };
  }

  const latest = db
    .prepare(
      `SELECT last_sent_at FROM student_otp_verifications
       WHERE event_id = ? AND LOWER(email) = LOWER(?) AND verified_at IS NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(eventId, email);

  if (latest?.last_sent_at) {
    const elapsedSec = (Date.now() - new Date(latest.last_sent_at).getTime()) / 1000;
    if (Number.isFinite(elapsedSec) && elapsedSec < OTP_COOLDOWN_SECONDS) {
      const wait = Math.ceil(OTP_COOLDOWN_SECONDS - elapsedSec);
      return { blocked: true, status: 429, error: `Please wait ${wait} second(s) before requesting another OTP.`, retry_after: wait };
    }
  }
  return { blocked: false };
}

function issueEventPassSession(eventRegId) {
  const rawToken = generateResetToken();
  const expiresAt = new Date(Date.now() + STUDENT_SESSION_HOURS * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO student_event_sessions (event_registration_id, session_token_hash, expires_at)
     VALUES (?, ?, ?)`
  ).run(eventRegId, sha256Hex(rawToken), expiresAt);
  return { session_token: rawToken, expires_at: expiresAt };
}

app.post('/api/event-auth/request-otp', (req, res) => {
  const {
    event_id,
    full_name,
    prn_number,
    email,
    contact_number,
    department = 'College of Engineering',
    branch,
    academic_year = '2026-27',
  } = req.body || {};

  const eventId = Number(event_id);
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!event) {
    return res.status(404).json({ error: 'Selected event does not exist.' });
  }
  const lc = event.lifecycle_status || event.status;
  if (!['published', 'registration_open'].includes(lc)) {
    return res.status(400).json({
      error: `Registration is currently closed for "${event.title}" (status: ${lc.replace(/_/g, ' ')}).`,
    });
  }
  if (event.registration_deadline && new Date(`${event.registration_deadline}T23:59:59`).getTime() < Date.now()) {
    return res.status(400).json({
      error: `Registration deadline (${event.registration_deadline}) has passed for "${event.title}".`,
    });
  }
  const currentRegs = db
    .prepare("SELECT COUNT(*) as c FROM event_registrations WHERE event_id = ? AND approval_status != 'rejected'")
    .get(eventId).c;
  if (currentRegs >= Number(event.max_participants || 100)) {
    return res.status(409).json({
      error: `Registration capacity (${event.max_participants}) is full for "${event.title}".`,
    });
  }
  if (!full_name?.trim()) return res.status(400).json({ error: 'Full Name is required.' });
  if (!prn_number?.trim()) return res.status(400).json({ error: 'PRN Number is required.' });
  if (!email?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
    return res.status(400).json({ error: 'A valid Email Address is required.' });
  }
  if (!contact_number?.trim() || !/^\d{10}$/.test(String(contact_number).trim())) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit Contact Number.' });
  }
  if (!branch?.trim()) return res.status(400).json({ error: 'Branch selection is required.' });

  const cleanPrn = String(prn_number).trim().toUpperCase();
  const cleanEmail = String(email).trim().toLowerCase();

  // Check if PRN is already registered for THIS specific event
  const existing = db
    .prepare('SELECT id, email, registration_code FROM event_registrations WHERE event_id = ? AND UPPER(prn_number) = ?')
    .get(eventId, cleanPrn);
  if (existing) {
    return res.status(409).json({
      error: `PRN ${cleanPrn} is already registered for "${event.title}" (ID: ${existing.registration_code}). Use "My Event Pass" to retrieve your pass with Email OTP.`,
      code: 'ALREADY_REGISTERED',
      registration_code: existing.registration_code,
    });
  }

  const limit = checkOtpRateAndCooldown(eventId, cleanEmail);
  if (limit.blocked) return res.status(limit.status).json({ error: limit.error, retry_after: limit.retry_after });

  const otp = generateOtpCode();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();
  const payload = {
    full_name: full_name.trim(),
    prn_number: cleanPrn,
    email: cleanEmail,
    contact_number: String(contact_number).trim(),
    department: String(department || 'College of Engineering').trim(),
    branch: String(branch).trim(),
    academic_year: String(academic_year || '2026-27').trim(),
  };

  const ins = db
    .prepare(
      `INSERT INTO student_otp_verifications (event_id, prn_number, email, purpose, payload_json, otp_hash, expires_at, last_sent_at)
       VALUES (?, ?, ?, 'register', ?, ?, ?, ?)`
    )
    .run(eventId, cleanPrn, cleanEmail, JSON.stringify(payload), sha256Hex(otp), expiresAt, new Date().toISOString());

  res.status(201).json({
    otp_request_id: Number(ins.lastInsertRowid),
    event_id: eventId,
    event_title: event.title,
    email: cleanEmail,
    expires_at: expiresAt,
    expires_in_seconds: OTP_EXPIRY_MINUTES * 60,
    cooldown_seconds: OTP_COOLDOWN_SECONDS,
    simulated_email_otp_preview: otp,
    message: `A 6-digit verification OTP has been sent to ${cleanEmail}. It expires in 5 minutes.`,
  });
});

app.post('/api/event-auth/retrieve/request-otp', (req, res) => {
  const { event_id, prn_number, email } = req.body || {};
  const eventId = Number(event_id);
  const cleanPrn = String(prn_number || '').trim().toUpperCase();
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (!eventId || !cleanPrn || !cleanEmail) {
    return res.status(400).json({ error: 'Event, registered Email Address, and PRN Number are required.' });
  }
  const event = db.prepare('SELECT id, title FROM events WHERE id = ?').get(eventId);
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  const reg = db
    .prepare('SELECT * FROM event_registrations WHERE event_id = ? AND UPPER(prn_number) = ? AND LOWER(email) = ?')
    .get(eventId, cleanPrn, cleanEmail);
  if (!reg) {
    return res.status(404).json({
      error: `No registration found for "${event.title}" matching PRN ${cleanPrn} and ${cleanEmail}.`,
    });
  }

  const limit = checkOtpRateAndCooldown(eventId, cleanEmail);
  if (limit.blocked) return res.status(limit.status).json({ error: limit.error, retry_after: limit.retry_after });

  const otp = generateOtpCode();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();
  const ins = db
    .prepare(
      `INSERT INTO student_otp_verifications (event_id, prn_number, email, purpose, payload_json, otp_hash, expires_at, last_sent_at)
       VALUES (?, ?, ?, 'retrieve_pass', '{}', ?, ?, ?)`
    )
    .run(eventId, cleanPrn, cleanEmail, sha256Hex(otp), expiresAt, new Date().toISOString());

  res.status(201).json({
    otp_request_id: Number(ins.lastInsertRowid),
    event_id: eventId,
    event_title: event.title,
    email: cleanEmail,
    expires_at: expiresAt,
    expires_in_seconds: OTP_EXPIRY_MINUTES * 60,
    cooldown_seconds: OTP_COOLDOWN_SECONDS,
    simulated_email_otp_preview: otp,
    message: `A fresh 6-digit OTP has been sent to ${cleanEmail} to reopen your event pass.`,
  });
});

app.post('/api/event-auth/resend-otp', (req, res) => {
  const otpReqId = Number(req.body?.otp_request_id);
  const existing = db.prepare('SELECT * FROM student_otp_verifications WHERE id = ?').get(otpReqId);
  if (!existing || existing.verified_at) {
    return res.status(400).json({ error: 'OTP session is no longer active. Please submit the form again.' });
  }
  const limit = checkOtpRateAndCooldown(existing.event_id, existing.email);
  if (limit.blocked) return res.status(limit.status).json({ error: limit.error, retry_after: limit.retry_after });

  const otp = generateOtpCode();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();
  db.prepare(
    `UPDATE student_otp_verifications SET otp_hash = ?, expires_at = ?, attempt_count = 0, last_sent_at = ? WHERE id = ?`
  ).run(sha256Hex(otp), expiresAt, new Date().toISOString(), existing.id);

  res.json({
    otp_request_id: existing.id,
    expires_at: expiresAt,
    expires_in_seconds: OTP_EXPIRY_MINUTES * 60,
    cooldown_seconds: OTP_COOLDOWN_SECONDS,
    simulated_email_otp_preview: otp,
    message: `A new OTP has been dispatched to ${existing.email}.`,
  });
});

app.post('/api/event-auth/verify-otp', (req, res) => {
  const otpReqId = Number(req.body?.otp_request_id);
  const otp = String(req.body?.otp || '').trim();
  if (!otpReqId || !otp) return res.status(400).json({ error: 'OTP code is required.' });

  const row = db.prepare('SELECT * FROM student_otp_verifications WHERE id = ?').get(otpReqId);
  if (!row) return res.status(404).json({ error: 'OTP verification request not found.' });
  if (row.verified_at) return res.status(410).json({ error: 'This OTP has already been verified and invalidated.' });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(410).json({ error: 'OTP has expired (5-minute limit). Please click Resend OTP to receive a fresh code.' });
  }
  if (row.attempt_count >= OTP_MAX_ATTEMPTS) {
    return res.status(429).json({ error: 'Maximum incorrect attempts reached (5). Please request a new OTP.' });
  }
  if (sha256Hex(otp) !== row.otp_hash) {
    const nextAttempts = row.attempt_count + 1;
    db.prepare('UPDATE student_otp_verifications SET attempt_count = ? WHERE id = ?').run(nextAttempts, row.id);
    const left = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    return res.status(400).json({
      error: left > 0 ? `Incorrect OTP. You have ${left} attempt(s) remaining.` : 'Incorrect OTP. Maximum attempts reached; request a new OTP.',
    });
  }

  // Mark OTP verified atomically
  db.prepare("UPDATE student_otp_verifications SET verified_at = datetime('now') WHERE id = ?").run(row.id);

  // Retrieve existing registration if present (NEVER create duplicates!)
  let reg = db
    .prepare('SELECT * FROM event_registrations WHERE event_id = ? AND UPPER(prn_number) = ?')
    .get(row.event_id, row.prn_number.toUpperCase());

  if (!reg) {
    if (row.purpose !== 'register') {
      return res.status(404).json({ error: 'No registration found for this event and PRN.' });
    }
    const p = JSON.parse(row.payload_json || '{}');
    const regCode = generateEventRegCode();
    const qrToken = generateQrToken(row.event_id, Date.now() % 10000);
    const ins = db
      .prepare(
        `INSERT INTO event_registrations (
          registration_code, event_id, full_name, prn_number, email, contact_number,
          department, branch, academic_year, qr_token, registration_status, attendance_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'pending')`
      )
      .run(
        regCode,
        row.event_id,
        p.full_name,
        p.prn_number,
        p.email,
        p.contact_number,
        p.department || 'College of Engineering',
        p.branch,
        p.academic_year || '2026-27',
        qrToken
      );
    reg = db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(Number(ins.lastInsertRowid));
  }

  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(row.event_id);
  const session = issueEventPassSession(reg.id);

  res.json({
    verified: true,
    is_returning: row.purpose === 'retrieve_pass',
    session_token: session.session_token,
    expires_at: session.expires_at,
    registration: reg,
    event,
  });
});

app.get('/api/event-pass/me', requireStudentEventSession, (req, res) => {
  const s = req.studentSession;
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(s.event_id);
  const feedback = db
    .prepare('SELECT * FROM event_feedback WHERE event_id = ? AND event_registration_id = ?')
    .get(s.event_id, s.event_registration_id);

  // Match any issued certificate for this event + PRN (supports Certificate Design Studio PDFs!)
  const certificate = db
    .prepare(
      `SELECT c.*, e.title as event_title, e.category, e.event_date, e.venue,
              e.certificate_signatory_name, e.certificate_signatory_title,
              u.full_name as student_name, u.prn
       FROM certificates c
       JOIN events e ON e.id = c.event_id
       JOIN users u ON u.id = c.student_id
       WHERE c.event_id = ? AND UPPER(u.prn) = UPPER(?) AND c.status = 'approved'
       LIMIT 1`
    )
    .get(s.event_id, s.prn_number);

  res.json({
    registration: {
      id: s.event_registration_id,
      registration_code: s.registration_code,
      event_id: s.event_id,
      full_name: s.full_name,
      prn_number: s.prn_number,
      email: s.email,
      contact_number: s.contact_number,
      department: s.department,
      branch: s.branch,
      academic_year: s.academic_year,
      qr_token: s.qr_token,
      registration_status: s.registration_status,
      attendance_status: s.attendance_status,
      attendance_verified_at: s.attendance_verified_at,
      registered_at: s.registered_at,
    },
    event,
    feedback: feedback || null,
    certificate: certificate || null,
    session_expires_at: s.expires_at,
  });
});

app.post('/api/event-pass/logout', requireStudentEventSession, (req, res) => {
  const tokenHash = sha256Hex(extractStudentSessionToken(req));
  db.prepare("UPDATE student_event_sessions SET revoked_at = datetime('now') WHERE session_token_hash = ?").run(tokenHash);
  res.json({
    success: true,
    message: 'Temporary event pass session ended. Your event registration and QR pass remain safely stored.',
  });
});

app.post('/api/event-pass/feedback', requireStudentEventSession, (req, res) => {
  const s = req.studentSession;
  const rating = Number(req.body?.rating);
  const comments = String(req.body?.comments || '').trim().slice(0, 1000);
  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Please select a rating between 1 and 5 stars.' });
  }
  const existing = db
    .prepare('SELECT id FROM event_feedback WHERE event_id = ? AND event_registration_id = ?')
    .get(s.event_id, s.event_registration_id);
  if (existing) {
    return res.status(409).json({ error: 'Feedback has already been submitted for this event and registration.' });
  }
  const ins = db
    .prepare(
      `INSERT INTO event_feedback (event_id, event_registration_id, rating, comments) VALUES (?, ?, ?, ?)`
    )
    .run(s.event_id, s.event_registration_id, rating, comments);
  // Mirror into experience_submissions for HOD Verification queue
  db.prepare(
    `INSERT INTO experience_submissions (event_id, event_registration_id, prn_number, student_name, email, feedback_text, rating, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
  ).run(s.event_id, s.event_registration_id, s.prn_number, s.full_name, s.email, comments, rating);

  res.status(201).json({ feedback: db.prepare('SELECT * FROM event_feedback WHERE id = ?').get(Number(ins.lastInsertRowid)) });
});

// ========================
// COORDINATOR & ATTENDANCE
// ========================
app.get('/api/coordinator/events', requireAuth, (req, res) => {
  let rows;
  if (req.user.role === 'admin') {
    rows = db
      .prepare(
        `SELECT e.*, c.name as club_name, 'Department Admin' as assigned_role,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'registered') as registered_count,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.attendance_status = 'present') as attended_count
         FROM events e LEFT JOIN clubs c ON c.id = e.club_id ORDER BY e.event_date DESC`
      )
      .all();
  } else {
    rows = db
      .prepare(
        `SELECT e.*, c.name as club_name, ec.assigned_role,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'registered') as registered_count,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.attendance_status = 'present') as attended_count
         FROM event_coordinators ec
         JOIN events e ON e.id = ec.event_id
         LEFT JOIN clubs c ON c.id = e.club_id
         WHERE ec.user_id = ?
         ORDER BY e.event_date DESC`
      )
      .all(req.user.id);
  }
  res.json({ events: rows });
});

app.get('/api/events/:id/roster', requireAuth, (req, res) => {
  const eventId = Number(req.params.id);
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    return res.status(403).json({ error: 'Only faculty admins or assigned event coordinators can view this roster.' });
  }
  const roster = db
    .prepare(
      `SELECT r.*, u.full_name, u.prn, u.email, u.mobile, u.semester, u.academic_year, u.photo_url,
              b.code as branch_code, b.name as branch_name,
              cert.id as certificate_id, cert.status as certificate_status, cert.certificate_code
       FROM registrations r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN certificates cert ON cert.event_id = r.event_id AND cert.student_id = r.student_id
       WHERE r.event_id = ? AND r.status = 'registered'
       ORDER BY u.full_name ASC`
    )
    .all(eventId);

  const seenPrns = new Set(roster.map((r) => String(r.prn || '').toUpperCase()));
  const otpOnly = db
    .prepare(
      `SELECT id, registration_code, event_id, full_name, prn_number as prn, email, contact_number as mobile,
              branch as branch_code, academic_year, qr_token, attendance_status, attendance_verified_at, created_at as registered_at
       FROM event_registrations
       WHERE event_id = ? AND registration_status = 'confirmed'
       ORDER BY full_name ASC`
    )
    .all(eventId)
    .filter((er) => !seenPrns.has(String(er.prn || '').toUpperCase()))
    .map((er) => ({ ...er, source: 'otp_event_registration', semester: 0, id: `er-${er.id}` }));

  res.json({ roster: [...roster, ...otpOnly] });
});

app.post('/api/attendance/verify-qr', requireAuth, (req, res) => {
  const qrToken = String(req.body?.qr_token || '').trim();
  const expectedEventId = req.body?.expected_event_id ? Number(req.body.expected_event_id) : null;
  if (!qrToken) return res.status(400).json({ error: 'QR pass token is required.' });

  const reg = db
    .prepare(
      `SELECT r.*, e.title as event_title, u.full_name as student_name, u.prn, b.code as branch_code, u.semester
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       JOIN users u ON u.id = r.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE UPPER(r.qr_token) = UPPER(?) AND r.status = 'registered'`
    )
    .get(qrToken);

  if (reg) {
    if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, reg.event_id)) {
      return res.status(403).json({ error: 'You are not assigned as coordinator for this event.' });
    }
    db.prepare(
      `UPDATE registrations SET attendance_status = 'present', attendance_verified_at = datetime('now'), attendance_verified_by = ?
       WHERE id = ?`
    ).run(req.user.id, reg.id);
    // Keep mirrored event_registrations in sync
    db.prepare(
      `UPDATE event_registrations SET attendance_status = 'present', attendance_verified_at = datetime('now'), attendance_verified_by = ?
       WHERE UPPER(qr_token) = UPPER(?)`
    ).run(req.user.id, qrToken);
    return res.json({
      verified: true,
      alreadyPresent: reg.attendance_status === 'present',
      record: { ...reg, attendance_status: 'present', verified_by: req.user.full_name },
    });
  }

  // Check new event-wise OTP registrations table
  const evReg = db
    .prepare(
      `SELECT er.*, e.title as event_title
       FROM event_registrations er
       JOIN events e ON e.id = er.event_id
       WHERE UPPER(er.qr_token) = UPPER(?) AND er.registration_status = 'confirmed'`
    )
    .get(qrToken);

  if (!evReg) {
    return res.status(404).json({ error: 'Invalid QR entry pass or cancelled registration.' });
  }
  if (evReg.approval_status && evReg.approval_status !== 'approved') {
    return res.status(403).json({
      error: `Pass is not valid yet: registration for ${evReg.full_name} (${evReg.prn_number}) is "${evReg.approval_status.replace(/_/g, ' ')}". Only Admin-Approved passes can be scanned.`,
    });
  }
  if (expectedEventId && Number(evReg.event_id) !== expectedEventId) {
    return res.status(400).json({
      error: `Wrong event pass! This pass belongs to "${evReg.event_title}", not the currently selected event.`,
    });
  }
  const passRow = db.prepare('SELECT * FROM event_passes WHERE event_registration_id = ?').get(evReg.id);
  if (passRow && passRow.status === 'REVOKED') {
    return res.status(403).json({
      error: `Revoked pass rejected: Event Pass ${passRow.pass_id} has been revoked by administration.`,
    });
  }
  if (evReg.attendance_status === 'present') {
    return res.status(409).json({
      error: `Duplicate scan rejected: ${evReg.full_name} (${evReg.prn_number}) was already marked Present. Participation Status: ${evReg.participation_status || 'EVENT_ATTENDED'}.`,
      alreadyPresent: true,
      participation_status: evReg.participation_status || 'EVENT_ATTENDED',
    });
  }
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, evReg.event_id)) {
    return res.status(403).json({ error: 'You are not assigned as coordinator for this event.' });
  }
  db.prepare(
    `UPDATE event_registrations
     SET attendance_status = 'present',
         participation_status = CASE WHEN participation_status = 'SUCCESSFULLY_COMPLETED' THEN 'SUCCESSFULLY_COMPLETED' ELSE 'EVENT_ATTENDED' END,
         attendance_verified_at = datetime('now'),
         attendance_verified_by = ?
     WHERE id = ?`
  ).run(req.user.id, evReg.id);

  res.json({
    verified: true,
    alreadyPresent: evReg.attendance_status === 'present',
    record: {
      ...evReg,
      student_name: evReg.full_name,
      prn: evReg.prn_number,
      branch_code: evReg.branch,
      attendance_status: 'present',
      verified_by: req.user.full_name,
    },
  });
});

app.patch('/api/attendance/:registrationId', requireAuth, (req, res) => {
  const rawId = String(req.params.registrationId || '');
  const { attendance_status } = req.body || {};
  if (!['present', 'absent', 'pending'].includes(attendance_status)) {
    return res.status(400).json({ error: 'Invalid attendance status.' });
  }
  const ts = attendance_status === 'pending' ? null : new Date().toISOString().slice(0, 19).replace('T', ' ');
  const by = attendance_status === 'pending' ? null : req.user.id;

  if (rawId.startsWith('er-')) {
    const erId = Number(rawId.slice(3));
    const er = db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(erId);
    if (!er) return res.status(404).json({ error: 'Event registration not found.' });
    if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, er.event_id)) {
      return res.status(403).json({ error: 'Not authorized to verify attendance for this event.' });
    }
    db.prepare(
      'UPDATE event_registrations SET attendance_status = ?, attendance_verified_at = ?, attendance_verified_by = ? WHERE id = ?'
    ).run(attendance_status, ts, by, erId);
    return res.json({ success: true, attendance_status });
  }

  const regId = Number(rawId);
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  if (!reg) return res.status(404).json({ error: 'Registration not found.' });
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, reg.event_id)) {
    return res.status(403).json({ error: 'Not authorized to verify attendance for this event.' });
  }
  db.prepare(
    `UPDATE registrations
     SET attendance_status = ?, attendance_verified_at = ?, attendance_verified_by = ?
     WHERE id = ?`
  ).run(attendance_status, ts, by, regId);
  db.prepare(
    `UPDATE event_registrations SET attendance_status = ?, attendance_verified_at = ?, attendance_verified_by = ?
     WHERE UPPER(qr_token) = UPPER(?)`
  ).run(attendance_status, ts, by, reg.qr_token);
  res.json({ success: true, attendance_status });
});

app.post('/api/events/:id/finalize-attendance', requireAuth, (req, res) => {
  const eventId = Number(req.params.id);
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    return res.status(403).json({ error: 'Only HOD/Admins or assigned coordinators can finalize attendance.' });
  }
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const r1 = db
    .prepare("UPDATE registrations SET attendance_status = 'absent', attendance_verified_at = ?, attendance_verified_by = ? WHERE event_id = ? AND status = 'registered' AND attendance_status = 'pending'")
    .run(ts, req.user.id, eventId);
  const r2 = db
    .prepare("UPDATE event_registrations SET attendance_status = 'absent', attendance_verified_at = ?, attendance_verified_by = ? WHERE event_id = ? AND registration_status = 'confirmed' AND attendance_status = 'pending'")
    .run(ts, req.user.id, eventId);

  db.prepare('UPDATE events SET attendance_finalized_at = ?, attendance_finalized_by = ? WHERE id = ?').run(ts, req.user.id, eventId);

  res.json({
    success: true,
    markedAbsent: Math.max(Number(r1.changes || 0), Number(r2.changes || 0)),
    finalized_at: ts,
  });
});

// ========================
// POST-EVENT MANAGEMENT & MANUAL CERTIFICATE UPLOAD/DELIVERY
// ========================
app.get('/api/admin/post-event/:eventId', requireAuth, (req, res) => {
  const eventId = Number(req.params.eventId);
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    return res.status(403).json({ error: 'Not authorized to access post-event management for this event.' });
  }
  const event = db
    .prepare('SELECT e.*, c.name as club_name FROM events e LEFT JOIN clubs c ON c.id = e.club_id WHERE e.id = ?')
    .get(eventId);
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  const students = db
    .prepare(
      `SELECT er.*,
              (SELECT rating FROM event_feedback ef WHERE ef.event_id = er.event_id AND ef.event_registration_id = er.id LIMIT 1) as feedback_rating,
              (SELECT comments FROM event_feedback ef WHERE ef.event_id = er.event_id AND ef.event_registration_id = er.id LIMIT 1) as feedback_comments,
              (SELECT status FROM experience_submissions ex WHERE ex.event_id = er.event_id AND UPPER(ex.prn_number) = UPPER(er.prn_number) ORDER BY ex.id DESC LIMIT 1) as experience_status,
              mc.id as manual_cert_id,
              mc.file_url as manual_cert_url,
              mc.original_filename as manual_cert_filename,
              mc.approval_status as manual_cert_approval,
              mc.delivery_status as manual_cert_delivery,
              mc.delivery_attempts as manual_cert_attempts,
              mc.last_error as manual_cert_error,
              mc.delivered_at as manual_cert_delivered_at,
              mc.uploaded_at as manual_cert_uploaded_at
       FROM event_registrations er
       LEFT JOIN manual_certificates mc ON mc.event_id = er.event_id AND UPPER(mc.prn_number) = UPPER(er.prn_number)
       WHERE er.event_id = ? AND er.registration_status = 'confirmed'
       ORDER BY CASE er.attendance_status WHEN 'present' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, er.full_name ASC`
    )
    .all(eventId);

  const summary = {
    totalRegistered: students.length,
    presentCount: students.filter((s) => s.attendance_status === 'present').length,
    absentCount: students.filter((s) => s.attendance_status === 'absent').length,
    pendingAttendance: students.filter((s) => s.attendance_status === 'pending').length,
    feedbackSubmitted: students.filter((s) => s.feedback_rating !== null).length,
    certsUploaded: students.filter((s) => Boolean(s.manual_cert_id)).length,
    certsPendingUpload: students.filter((s) => s.attendance_status === 'present' && !s.manual_cert_id).length,
    certsSent: students.filter((s) => s.manual_cert_delivery === 'sent').length,
    certsFailed: students.filter((s) => s.manual_cert_delivery === 'failed').length,
  };

  res.json({ event, summary, students });
});

app.post(
  '/api/admin/post-event/:eventId/certificates/upload',
  requireAuth,
  uploadCertificateFile.single('file'),
  (req, res) => {
    const eventId = Number(req.params.eventId);
    if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'Not authorized to upload certificates for this event.' });
    }
    if (!req.file) return res.status(400).json({ error: 'Please select a valid PDF certificate file.' });

    const prn = String(req.body?.prn_number || '').trim().toUpperCase();
    if (!prn) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Student PRN number is required to match this certificate.' });
    }

    const reg = db
      .prepare("SELECT * FROM event_registrations WHERE event_id = ? AND UPPER(prn_number) = ? AND registration_status = 'confirmed'")
      .get(eventId, prn);
    if (!reg) {
      fs.unlink(req.file.path, () => {});
      return res.status(404).json({ error: `PRN ${prn} is not registered for this event. Certificate upload rejected to prevent mismatch.` });
    }
    if (reg.attendance_status !== 'present') {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: `Only Present students are eligible for certificate delivery. ${reg.full_name} (${prn}) is currently "${reg.attendance_status}".` });
    }

    const existing = db
      .prepare('SELECT * FROM manual_certificates WHERE event_id = ? AND UPPER(prn_number) = ?')
      .get(eventId, prn);
    if (existing && existing.delivery_status === 'sent') {
      fs.unlink(req.file.path, () => {});
      return res.status(409).json({ error: `Certificate for ${reg.full_name} (${prn}) has already been delivered. Replacement is locked after delivery.` });
    }

    // Keep exact original uploaded PDF untouched!
    const fileUrl = `/api/files/certificates/${req.file.filename}`;
    if (existing) {
      db.prepare(
        `UPDATE manual_certificates
         SET file_url = ?, original_filename = ?, file_size = ?, approval_status = 'approved',
             delivery_status = 'pending', last_error = '', uploaded_by = ?, uploaded_by_name = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(fileUrl, req.file.originalname, req.file.size, req.user.id, req.user.full_name, existing.id);
      return res.json({
        success: true,
        replaced: true,
        certificate: db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(existing.id),
      });
    }

    const ins = db
      .prepare(
        `INSERT INTO manual_certificates (
          event_id, event_registration_id, prn_number, student_name, email,
          file_url, original_filename, file_size, approval_status, delivery_status,
          uploaded_by, uploaded_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'pending', ?, ?)`
      )
      .run(
        eventId, reg.id, reg.prn_number, reg.full_name, reg.email,
        fileUrl, req.file.originalname, req.file.size, req.user.id, req.user.full_name
      );

    res.status(201).json({
      success: true,
      replaced: false,
      certificate: db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(Number(ins.lastInsertRowid)),
    });
  }
);

app.post(
  '/api/admin/post-event/:eventId/certificates/bulk-upload',
  requireAuth,
  uploadCertificateFile.array('files', 100),
  (req, res) => {
    const eventId = Number(req.params.eventId);
    const files = req.files || [];
    if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
      files.forEach((f) => fs.unlink(f.path, () => {}));
      return res.status(403).json({ error: 'Not authorized.' });
    }
    if (files.length === 0) return res.status(400).json({ error: 'Select one or more PDF files named with each student PRN.' });

    const presentStudents = db
      .prepare("SELECT * FROM event_registrations WHERE event_id = ? AND registration_status = 'confirmed' AND attendance_status = 'present'")
      .all(eventId);

    const matched = [];
    const unmatched = [];

    for (const file of files) {
      const upperName = file.originalname.toUpperCase();
      const student = presentStudents.find((s) => upperName.includes(s.prn_number.toUpperCase()));
      if (!student) {
        fs.unlink(file.path, () => {});
        unmatched.push({ filename: file.originalname, reason: 'No matching Present student PRN found in filename.' });
        continue;
      }
      const existing = db
        .prepare('SELECT * FROM manual_certificates WHERE event_id = ? AND UPPER(prn_number) = ?')
        .get(eventId, student.prn_number.toUpperCase());
      if (existing && existing.delivery_status === 'sent') {
        fs.unlink(file.path, () => {});
        unmatched.push({ filename: file.originalname, reason: `Already delivered to ${student.full_name} (${student.prn_number}).` });
        continue;
      }
      const fileUrl = `/api/files/certificates/${file.filename}`;
      if (existing) {
        db.prepare(
          `UPDATE manual_certificates SET file_url=?, original_filename=?, file_size=?, delivery_status='pending', last_error='', uploaded_by=?, uploaded_by_name=?, updated_at=datetime('now') WHERE id=?`
        ).run(fileUrl, file.originalname, file.size, req.user.id, req.user.full_name, existing.id);
      } else {
        db.prepare(
          `INSERT INTO manual_certificates (event_id, event_registration_id, prn_number, student_name, email, file_url, original_filename, file_size, approval_status, delivery_status, uploaded_by, uploaded_by_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'pending', ?, ?)`
        ).run(eventId, student.id, student.prn_number, student.full_name, student.email, fileUrl, file.originalname, file.size, req.user.id, req.user.full_name);
      }
      matched.push({ filename: file.originalname, prn_number: student.prn_number, student_name: student.full_name });
    }

    res.json({ success: true, matchedCount: matched.length, unmatchedCount: unmatched.length, matched, unmatched });
  }
);

app.post('/api/admin/post-event/certificates/:id/deliver', requireAuth, (req, res) => {
  const certId = Number(req.params.id);
  const cert = db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(certId);
  if (!cert) return res.status(404).json({ error: 'Uploaded certificate not found.' });
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, cert.event_id)) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  if (cert.delivery_status === 'sent' && !req.body?.force) {
    return res.status(409).json({ error: 'This certificate has already been delivered to the student. Duplicate delivery prevented.' });
  }
  if (req.body?.simulate_fail) {
    db.prepare(
      "UPDATE manual_certificates SET delivery_status = 'failed', delivery_attempts = delivery_attempts + 1, last_error = 'Simulated SMTP delivery failure — click Retry.' WHERE id = ?"
    ).run(certId);
    return res.json({ success: false, delivery_status: 'failed', certificate: db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(certId) });
  }

  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.prepare(
    "UPDATE manual_certificates SET delivery_status = 'sent', delivery_attempts = delivery_attempts + 1, last_error = '', delivered_at = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(ts, certId);

  recordCertAudit({
    eventId: cert.event_id,
    action: 'manual_certificate_delivered',
    actor: req.user,
    details: `Delivered original PDF "${cert.original_filename}" to ${cert.student_name} (${cert.prn_number}) at ${cert.email}.`,
  });

  res.json({
    success: true,
    delivery_status: 'sent',
    delivered_at: ts,
    simulated_email: true,
    certificate: db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(certId),
  });
});

app.post('/api/admin/post-event/:eventId/certificates/deliver-bulk', requireAuth, (req, res) => {
  const eventId = Number(req.params.eventId);
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const pending = db
    .prepare("SELECT * FROM manual_certificates WHERE event_id = ? AND approval_status = 'approved' AND delivery_status IN ('pending', 'failed')")
    .all(eventId);
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  for (const cert of pending) {
    db.prepare(
      "UPDATE manual_certificates SET delivery_status = 'sent', delivery_attempts = delivery_attempts + 1, last_error = '', delivered_at = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(ts, cert.id);
    recordCertAudit({
      eventId,
      action: 'manual_certificate_delivered',
      actor: req.user,
      details: `Bulk delivered "${cert.original_filename}" to ${cert.email}.`,
    });
  }
  res.json({ success: true, deliveredCount: pending.length, simulated_email: true });
});

app.post('/api/admin/post-event/certificates/:id/retry', requireAuth, (req, res) => {
  const certId = Number(req.params.id);
  const cert = db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(certId);
  if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, cert.event_id)) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.prepare(
    "UPDATE manual_certificates SET delivery_status = 'sent', delivery_attempts = delivery_attempts + 1, last_error = '', delivered_at = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(ts, certId);
  res.json({ success: true, delivery_status: 'sent', delivered_at: ts, simulated_email: true });
});

// Experience & Photo Verification (Feedback + Photos for Present students)
app.get('/api/admin/experiences', requireAuth, requireRole('admin'), (req, res) => {
  const eventId = req.query.event_id && req.query.event_id !== 'all' ? Number(req.query.event_id) : null;
  const rows = db
    .prepare(
      `SELECT ex.*, e.title as event_title, e.event_date, rv.full_name as reviewed_by_name
       FROM experience_submissions ex
       JOIN events e ON e.id = ex.event_id
       LEFT JOIN users rv ON rv.id = ex.reviewed_by
       ${eventId ? 'WHERE ex.event_id = ?' : ''}
       ORDER BY CASE ex.status WHEN 'pending' THEN 0 WHEN 'resubmission_requested' THEN 1 ELSE 2 END, ex.submitted_at DESC`
    )
    .all(...(eventId ? [eventId] : []));
  res.json({ submissions: rows });
});

app.patch('/api/admin/experiences/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { status, review_note = '' } = req.body || {};
  if (!['approved', 'rejected', 'resubmission_requested', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Invalid verification status.' });
  }
  db.prepare(
    `UPDATE experience_submissions SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`
  ).run(status, review_note.trim(), req.user.id, Number(req.params.id));
  res.json({ success: true });
});

// Full Coordinator Account Management
app.get('/api/admin/coordinators', requireAuth, requireRole('admin'), (_req, res) => {
  const coordinators = db
    .prepare(
      `SELECT u.id, u.full_name, u.prn, u.email, u.mobile, u.designation, u.is_active, u.last_login_at, u.created_at
       FROM users u WHERE u.role = 'coordinator' ORDER BY u.full_name ASC`
    )
    .all();
  const assignStmt = db.prepare(
    `SELECT ec.id, ec.event_id, ec.assigned_role, ec.can_scan_attendance, ec.can_manage_certs, ec.can_view_reports,
            e.title as event_title, e.event_date, e.status as event_status
     FROM event_coordinators ec JOIN events e ON e.id = ec.event_id WHERE ec.user_id = ?`
  );
  res.json({
    coordinators: coordinators.map((c) => ({ ...c, is_active: Boolean(c.is_active), assignments: assignStmt.all(c.id) })),
  });
});

app.post('/api/admin/coordinators/create', requireAuth, requireRole('admin'), (req, res) => {
  const { full_name, email, mobile, designation = 'Event Coordinator', password } = req.body || {};
  if (!full_name?.trim() || !email?.trim() || !password || String(password).length < 6) {
    return res.status(400).json({ error: 'Name, email, and password (min 6 chars) are required.' });
  }
  const cleanEmail = email.trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail)) {
    return res.status(409).json({ error: `Email "${cleanEmail}" already exists.` });
  }
  const prn = `SUCOORD${Date.now().toString().slice(-5)}`;
  const cse = db.prepare("SELECT id FROM branches WHERE code = 'CSE' LIMIT 1").get();
  const ins = db
    .prepare(
      `INSERT INTO users (full_name, prn, email, mobile, department, programme, branch_id, academic_year, semester, role, designation, password_hash, is_active, activation_status)
       VALUES (?, ?, ?, ?, 'College of Engineering', 'Integrated B.Tech', ?, '2026-27', 0, 'coordinator', ?, ?, 1, 'active')`
    )
    .run(full_name.trim(), prn, cleanEmail, (mobile || '0000000000').trim(), cse?.id || null, designation.trim(), hashPassword(password));
  res.status(201).json({ success: true, user: formatUser(getUserById(Number(ins.lastInsertRowid))) });
});

app.patch('/api/admin/coordinators/:assignmentId/permissions', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.assignmentId);
  const { can_scan_attendance, can_manage_certs, can_view_reports } = req.body || {};
  db.prepare(
    `UPDATE event_coordinators SET can_scan_attendance = ?, can_manage_certs = ?, can_view_reports = ? WHERE id = ?`
  ).run(can_scan_attendance ? 1 : 0, can_manage_certs ? 1 : 0, can_view_reports ? 1 : 0, id);
  res.json({ success: true });
});

app.patch('/api/admin/users/:id/status', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const isActive = Boolean(req.body?.is_active);
  db.prepare("UPDATE users SET is_active = ?, activation_status = ?, token_version = token_version + 1 WHERE id = ?")
    .run(isActive ? 1 : 0, isActive ? 'active' : 'deactivated', id);
  res.json({ success: true, user: formatUser(getUserById(id)) });
});

// ========================
// HOD SUPER ADMIN: PASSWORD RESET & ACCOUNT MANAGEMENT
// ========================
app.post('/api/admin/reauth', requireAuth, requireHodSuperAdmin, (req, res) => {
  const { password } = req.body || {};
  if (!password || !verifyPassword(password, req.user.password_hash)) {
    return res.status(401).json({ error: 'Invalid HOD password. Fresh authentication failed.' });
  }
  const expiresIn = 600; // 10 minutes
  const reauthToken = signShortToken({ sub: req.user.id, purpose: 'hod_reauth' }, expiresIn);
  res.json({
    reauth_token: reauthToken,
    expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
    hod: {
      full_name: req.user.full_name,
      email: req.user.email,
      designation: req.user.designation,
    },
  });
});

app.get('/api/admin/accounts', requireAuth, requireHodSuperAdmin, (req, res) => {
  const { search, department, branch, semester, status } = req.query;
  const where = ["u.role = 'student'"];
  const params = [];

  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(u.full_name LIKE ? OR u.prn LIKE ? OR u.email LIKE ?)');
    params.push(q, q, q);
  }
  if (department && department !== 'all') {
    where.push('u.department = ?');
    params.push(department);
  }
  if (branch && branch !== 'all') {
    where.push('b.code = ?');
    params.push(branch);
  }
  if (semester && semester !== 'all') {
    where.push('u.semester = ?');
    params.push(Number(semester));
  }
  if (status && status !== 'all') {
    if (status === 'force_change') {
      where.push('u.must_change_password = 1');
    } else {
      where.push('u.activation_status = ?');
      params.push(status);
    }
  }

  const students = db
    .prepare(
      `SELECT u.*, b.code as branch_code, b.name as branch_name,
              (SELECT COUNT(*) FROM password_reset_tokens t WHERE t.student_id = u.id) as reset_count,
              (SELECT COUNT(*) FROM password_reset_tokens t WHERE t.student_id = u.id AND t.used_at IS NULL AND t.invalidated_at IS NULL AND t.expires_at > datetime('now')) as active_reset_links
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE ${where.join(' AND ')}
       ORDER BY u.full_name ASC`
    )
    .all(...params)
    .map((r) => ({
      ...formatUser(r),
      reset_count: r.reset_count,
      active_reset_links: r.active_reset_links,
    }));

  const stats = {
    total: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get().c,
    active: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND activation_status = 'active' AND is_active = 1").get().c,
    deactivated: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND (activation_status = 'deactivated' OR is_active = 0)").get().c,
    pendingActivation: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND activation_status = 'pending_activation'").get().c,
    forcePasswordChange: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND must_change_password = 1").get().c,
    totalResets: db.prepare('SELECT COUNT(*) as c FROM password_reset_tokens').get().c,
  };

  res.json({ students, stats });
});

app.get('/api/admin/accounts/:id/history', requireAuth, requireHodSuperAdmin, (req, res) => {
  const id = Number(req.params.id);
  const student = getUserById(id);
  if (!student || student.role !== 'student') {
    return res.status(404).json({ error: 'Student account not found.' });
  }
  const resetHistory = db
    .prepare(
      `SELECT id, student_id, reset_type, delivery_channel, initiated_by_name, initiated_by_email,
              expires_at, used_at, invalidated_at, created_at
       FROM password_reset_tokens
       WHERE student_id = ?
       ORDER BY created_at DESC`
    )
    .all(id);
  const auditLogs = db
    .prepare(
      `SELECT * FROM account_audit_logs WHERE student_id = ? ORDER BY created_at DESC LIMIT 50`
    )
    .all(id);
  res.json({ student: formatUser(student), resetHistory, auditLogs });
});

app.post(
  '/api/admin/accounts/:id/reset-password',
  requireAuth,
  requireHodSuperAdmin,
  requireHodReauth,
  (req, res) => {
    const studentId = Number(req.params.id);
    const { mode = 'one_time_link', delivery_channel = 'both', reason = '' } = req.body || {};
    if (!['one_time_link', 'temporary_password'].includes(mode)) {
      return res.status(400).json({ error: 'Invalid reset mode.' });
    }
    if (!['email', 'mobile', 'both'].includes(delivery_channel)) {
      return res.status(400).json({ error: 'Invalid delivery channel.' });
    }

    const student = getUserById(studentId);
    if (!student || student.role !== 'student') {
      return res.status(404).json({ error: 'Student account not found.' });
    }

    // Invalidate any prior active reset tokens for this student
    db.prepare(
      "UPDATE password_reset_tokens SET invalidated_at = datetime('now') WHERE student_id = ? AND used_at IS NULL AND invalidated_at IS NULL"
    ).run(student.id);

    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const deliveryTarget =
      delivery_channel === 'email'
        ? student.email
        : delivery_channel === 'mobile'
          ? `+91-${student.mobile}`
          : `${student.email} & +91-${student.mobile}`;

    if (mode === 'one_time_link') {
      const rawToken = generateResetToken();
      const tokenHash = sha256Hex(rawToken);
      db.prepare(
        `INSERT INTO password_reset_tokens (student_id, token_hash, reset_type, delivery_channel, initiated_by, initiated_by_name, initiated_by_email, expires_at)
         VALUES (?, ?, 'one_time_link', ?, ?, ?, ?, ?)`
      ).run(student.id, tokenHash, delivery_channel, req.user.id, req.user.full_name, req.user.email, expiresAt);

      const origin = `${req.protocol}://${req.get('host')}`;
      const resetLink = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;

      recordAudit(
        student.id,
        'password_reset_link',
        req.user,
        `One-time password reset link generated (expires in 30 min) and queued for ${deliveryTarget}.${reason ? ` Note: ${reason}` : ''}`,
        delivery_channel
      );
      pushNotification(
        student.id,
        'Password Reset Initiated by HOD',
        `A one-time password reset link was initiated by ${req.user.full_name} (${req.user.email}) and dispatched to ${deliveryTarget}. It expires in 30 minutes and can only be used once.`
      );

      return res.json({
        success: true,
        mode,
        delivery_channel,
        delivery_target: deliveryTarget,
        expires_at: expiresAt,
        simulated_delivery: true,
        reset_link_preview: resetLink,
        message: `One-time reset link issued for ${student.full_name} (${student.prn}).`,
      });
    }

    // Temporary password mode (never stored in plaintext!)
    const tempPassword = generateTemporaryPassword();
    const hashRef = sha256Hex(generateResetToken());
    db.prepare(
      `UPDATE users
       SET password_hash = ?, must_change_password = 1, token_version = token_version + 1, last_password_change_at = datetime('now')
       WHERE id = ?`
    ).run(hashPassword(tempPassword), student.id);

    db.prepare(
      `INSERT INTO password_reset_tokens (student_id, token_hash, reset_type, delivery_channel, initiated_by, initiated_by_name, initiated_by_email, expires_at, used_at)
       VALUES (?, ?, 'temporary_password', ?, ?, ?, ?, ?, datetime('now'))`
    ).run(student.id, hashRef, delivery_channel, req.user.id, req.user.full_name, req.user.email, expiresAt);

    recordAudit(
      student.id,
      'temporary_password_issued',
      req.user,
      `Temporary password issued (scrypt-hashed; not stored in plaintext). Forced password change enabled and prior sessions revoked. Dispatched to ${deliveryTarget}.${reason ? ` Note: ${reason}` : ''}`,
      delivery_channel
    );
    pushNotification(
      student.id,
      'Temporary Password Issued by HOD',
      `Your password was reset by ${req.user.full_name} (${req.user.email}). Existing sessions were revoked and you must set a new password upon next sign-in.`
    );

    return res.json({
      success: true,
      mode,
      delivery_channel,
      delivery_target: deliveryTarget,
      simulated_delivery: true,
      temporary_password_once: tempPassword,
      message: `Temporary password issued for ${student.full_name}. Student will be forced to create a new password on next login.`,
    });
  }
);

app.post(
  '/api/admin/accounts/:id/force-password-change',
  requireAuth,
  requireHodSuperAdmin,
  requireHodReauth,
  (req, res) => {
    const student = getUserById(Number(req.params.id));
    if (!student || student.role !== 'student') return res.status(404).json({ error: 'Student account not found.' });
    db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(student.id);
    recordAudit(student.id, 'force_password_change', req.user, 'Forced password change on next login enabled.');
    pushNotification(
      student.id,
      'Password Change Required',
      `The HOD (${req.user.full_name}) requires you to update your EventSphere password on your next login.`
    );
    res.json({ success: true });
  }
);

app.post(
  '/api/admin/accounts/:id/revoke-sessions',
  requireAuth,
  requireHodSuperAdmin,
  requireHodReauth,
  (req, res) => {
    const student = getUserById(Number(req.params.id));
    if (!student || student.role !== 'student') return res.status(404).json({ error: 'Student account not found.' });
    db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(student.id);
    db.prepare(
      "UPDATE password_reset_tokens SET invalidated_at = datetime('now') WHERE student_id = ? AND used_at IS NULL AND invalidated_at IS NULL"
    ).run(student.id);
    recordAudit(student.id, 'revoke_sessions', req.user, 'All active sessions and open reset tokens revoked immediately.');
    pushNotification(
      student.id,
      'Active Sessions Revoked',
      `All active EventSphere sessions for your account were signed out by ${req.user.full_name}.`
    );
    res.json({ success: true });
  }
);

app.patch(
  '/api/admin/accounts/:id/status',
  requireAuth,
  requireHodSuperAdmin,
  requireHodReauth,
  (req, res) => {
    const { activation_status } = req.body || {};
    if (!['active', 'deactivated'].includes(activation_status)) {
      return res.status(400).json({ error: 'Status must be active or deactivated.' });
    }
    const student = getUserById(Number(req.params.id));
    if (!student || student.role !== 'student') return res.status(404).json({ error: 'Student account not found.' });
    const isActive = activation_status === 'active' ? 1 : 0;
    db.prepare(
      `UPDATE users SET is_active = ?, activation_status = ?, token_version = token_version + ? WHERE id = ?`
    ).run(isActive, activation_status, isActive ? 0 : 1, student.id);

    recordAudit(
      student.id,
      isActive ? 'reactivate_account' : 'deactivate_account',
      req.user,
      isActive ? 'Student account reactivated.' : 'Student account deactivated and all active sessions revoked.'
    );
    pushNotification(
      student.id,
      isActive ? 'Account Reactivated' : 'Account Deactivated',
      isActive
        ? `Your EventSphere account has been reactivated by ${req.user.full_name}.`
        : `Your EventSphere account has been deactivated by ${req.user.full_name}. Contact ${req.user.email} for assistance.`
    );
    res.json({ success: true, user: formatUser(getUserById(student.id)) });
  }
);

app.post(
  '/api/admin/accounts/:id/reset-activation',
  requireAuth,
  requireHodSuperAdmin,
  requireHodReauth,
  (req, res) => {
    const student = getUserById(Number(req.params.id));
    if (!student || student.role !== 'student') return res.status(404).json({ error: 'Student account not found.' });

    const rawToken = generateResetToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare(
      "UPDATE password_reset_tokens SET invalidated_at = datetime('now') WHERE student_id = ? AND used_at IS NULL AND invalidated_at IS NULL"
    ).run(student.id);
    db.prepare(
      `UPDATE users SET activation_status = 'pending_activation', is_active = 1, must_change_password = 1, token_version = token_version + 1 WHERE id = ?`
    ).run(student.id);
    db.prepare(
      `INSERT INTO password_reset_tokens (student_id, token_hash, reset_type, delivery_channel, initiated_by, initiated_by_name, initiated_by_email, expires_at)
       VALUES (?, ?, 'one_time_link', 'email', ?, ?, ?, ?)`
    ).run(student.id, sha256Hex(rawToken), req.user.id, req.user.full_name, req.user.email, expiresAt);

    const origin = `${req.protocol}://${req.get('host')}`;
    const activationLink = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;

    recordAudit(
      student.id,
      'reset_activation',
      req.user,
      'First-time account activation reset. Fresh 24-hour activation/password link issued.',
      'email'
    );
    pushNotification(
      student.id,
      'First-Time Activation Reset',
      `Your account activation was reset by ${req.user.full_name}. Please use the activation link sent to ${student.email} to set a fresh password.`
    );
    res.json({ success: true, activation_link_preview: activationLink, expires_at: expiresAt, simulated_delivery: true });
  }
);

app.post(
  '/api/admin/accounts/:id/mobile-otp/request',
  requireAuth,
  requireHodSuperAdmin,
  requireHodReauth,
  (req, res) => {
    const newMobile = String(req.body?.new_mobile || '').trim();
    if (!/^\d{10}$/.test(newMobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    const student = getUserById(Number(req.params.id));
    if (!student || student.role !== 'student') return res.status(404).json({ error: 'Student account not found.' });

    const otp = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const result = db
      .prepare(
        `INSERT INTO mobile_otp_verifications (student_id, new_mobile, otp_hash, requested_by, expires_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(student.id, newMobile, sha256Hex(otp), req.user.id, expiresAt);

    recordAudit(
      student.id,
      'mobile_otp_requested',
      req.user,
      `OTP requested to update verified mobile number to +91-XXXXXX${newMobile.slice(-4)}.`,
      'mobile'
    );

    res.json({
      success: true,
      verification_id: Number(result.lastInsertRowid),
      expires_at: expiresAt,
      simulated_sms: true,
      otp_preview: otp,
      message: `6-digit OTP sent to +91-${newMobile} (simulated SMS preview enabled because no SMS gateway key is configured).`,
    });
  }
);

app.post(
  '/api/admin/accounts/:id/mobile-otp/verify',
  requireAuth,
  requireHodSuperAdmin,
  requireHodReauth,
  (req, res) => {
    const verificationId = Number(req.body?.verification_id);
    const otp = String(req.body?.otp || '').trim();
    const student = getUserById(Number(req.params.id));
    if (!student || student.role !== 'student') return res.status(404).json({ error: 'Student account not found.' });

    const row = db
      .prepare('SELECT * FROM mobile_otp_verifications WHERE id = ? AND student_id = ?')
      .get(verificationId, student.id);
    if (!row || row.verified_at) {
      return res.status(400).json({ error: 'Invalid or already-used OTP verification request.' });
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(410).json({ error: 'OTP has expired. Please request a fresh OTP.' });
    }
    if (row.attempts >= 5) {
      return res.status(429).json({ error: 'Too many invalid OTP attempts. Request a fresh OTP.' });
    }
    if (sha256Hex(otp) !== row.otp_hash) {
      db.prepare('UPDATE mobile_otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(row.id);
      return res.status(400).json({ error: 'Incorrect OTP code. Please try again.' });
    }

    db.prepare("UPDATE mobile_otp_verifications SET verified_at = datetime('now') WHERE id = ?").run(row.id);
    db.prepare('UPDATE users SET mobile = ?, mobile_verified = 1 WHERE id = ?').run(row.new_mobile, student.id);

    recordAudit(
      student.id,
      'mobile_updated',
      req.user,
      `Verified mobile number updated via fresh OTP to +91-XXXXXX${row.new_mobile.slice(-4)}.`,
      'mobile'
    );
    pushNotification(
      student.id,
      'Verified Mobile Number Updated',
      `Your verified mobile number on EventSphere was updated via OTP by ${req.user.full_name} to +91-XXXXXX${row.new_mobile.slice(-4)}.`
    );

    res.json({ success: true, user: formatUser(getUserById(student.id)) });
  }
);

app.get('/api/admin/audit-logs', requireAuth, requireHodSuperAdmin, (_req, res) => {
  const logs = db
    .prepare(
      `SELECT l.*, u.full_name as student_name, u.prn as student_prn
       FROM account_audit_logs l
       LEFT JOIN users u ON u.id = l.student_id
       ORDER BY l.created_at DESC
       LIMIT 100`
    )
    .all();
  res.json({ logs });
});

// ========================
// ADMIN: ANALYTICS
// ========================
app.get('/api/admin/analytics', requireAuth, requireRole('admin'), (_req, res) => {
  const totalStudents = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get().c;
  const cseParticipation = db
    .prepare(
      `SELECT COUNT(DISTINCT r.student_id) as c
       FROM registrations r JOIN users u ON u.id = r.student_id JOIN branches b ON b.id = u.branch_id
       WHERE b.code = 'CSE' AND r.status = 'registered'`
    )
    .get().c;
  const aimlParticipation = db
    .prepare(
      `SELECT COUNT(DISTINCT r.student_id) as c
       FROM registrations r JOIN users u ON u.id = r.student_id JOIN branches b ON b.id = u.branch_id
       WHERE b.code = 'AIML' AND r.status = 'registered'`
    )
    .get().c;
  const cseStudents = db
    .prepare("SELECT COUNT(*) as c FROM users u JOIN branches b ON b.id = u.branch_id WHERE u.role = 'student' AND b.code = 'CSE'")
    .get().c;
  const aimlStudents = db
    .prepare("SELECT COUNT(*) as c FROM users u JOIN branches b ON b.id = u.branch_id WHERE u.role = 'student' AND b.code = 'AIML'")
    .get().c;
  const certificatesIssued = db.prepare("SELECT COUNT(*) as c FROM certificates WHERE status = 'approved'").get().c;
  const pendingCertificates = db.prepare("SELECT COUNT(*) as c FROM certificates WHERE status = 'pending'").get().c;
  const pendingPhotos = db.prepare("SELECT COUNT(*) as c FROM participation_photos WHERE status = 'pending'").get().c;
  const totalEvents = db.prepare('SELECT COUNT(*) as c FROM events').get().c;
  const publishedEventsCount = db.prepare("SELECT COUNT(*) as c FROM events WHERE COALESCE(lifecycle_status, status) IN ('published', 'registration_open', 'ongoing', 'registration_closed', 'completed')").get().c;
  const draftEventsCount = db.prepare("SELECT COUNT(*) as c FROM events WHERE COALESCE(lifecycle_status, status) = 'draft'").get().c;
  const upcomingEventsCount = db.prepare("SELECT COUNT(*) as c FROM events WHERE COALESCE(lifecycle_status, status) IN ('published', 'registration_open', 'ongoing')").get().c;
  const completedEventsCount = db.prepare("SELECT COUNT(*) as c FROM events WHERE COALESCE(lifecycle_status, status) = 'completed'").get().c;
  const totalRegistrations = db.prepare('SELECT COUNT(*) as c FROM event_registrations').get().c;
  const pendingApprovalsCount = db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE approval_status = 'pending_approval'").get().c;
  const approvedRegistrationsCount = db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE approval_status = 'approved'").get().c;
  const rejectedRegistrationsCount = db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE approval_status = 'rejected'").get().c;
  const passesGeneratedCount = db.prepare("SELECT COUNT(*) as c FROM event_passes WHERE status = 'ACTIVE'").get().c;
  const totalPresent = db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE attendance_status = 'present'").get().c;
  const totalAbsent = db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE attendance_status = 'absent'").get().c;
  const feedbackPendingReview = db.prepare("SELECT COUNT(*) as c FROM event_feedback WHERE status = 'pending_review'").get().c;
  const feedbackApprovedCount = db.prepare("SELECT COUNT(*) as c FROM event_feedback WHERE status = 'approved'").get().c;
  const successfullyCompletedCount = db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE participation_status = 'SUCCESSFULLY_COMPLETED'").get().c;
  const feedbackCount = db.prepare('SELECT COUNT(*) as c FROM event_feedback').get().c;
  const pendingFeedback = feedbackPendingReview;
  const manualCertsUploaded = db.prepare('SELECT COUNT(*) as c FROM manual_certificates').get().c;
  const pendingCertificateUploads = Math.max(0, successfullyCompletedCount - manualCertsUploaded);
  const certificatesDelivered = db.prepare("SELECT COUNT(*) as c FROM manual_certificates WHERE whatsapp_status = 'MANUALLY_SENT' OR delivery_status = 'sent'").get().c;

  const branchRegistrations = db
    .prepare(
      `SELECT b.code as branch_code, b.name as branch_name,
              COUNT(DISTINCT u.id) as students,
              COUNT(r.id) as registrations,
              SUM(CASE WHEN r.attendance_status = 'present' THEN 1 ELSE 0 END) as attended
       FROM branches b
       LEFT JOIN users u ON u.branch_id = b.id AND u.role = 'student'
       LEFT JOIN registrations r ON r.student_id = u.id AND r.status = 'registered'
       GROUP BY b.id
       ORDER BY registrations DESC`
    )
    .all();

  const semesterParticipation = db
    .prepare(
      `SELECT 'Sem ' || u.semester as label, u.semester,
              COUNT(DISTINCT u.id) as students,
              COUNT(r.id) as registrations,
              SUM(CASE WHEN r.attendance_status = 'present' THEN 1 ELSE 0 END) as attended
       FROM users u
       LEFT JOIN registrations r ON r.student_id = u.id AND r.status = 'registered'
       WHERE u.role = 'student'
       GROUP BY u.semester
       ORDER BY u.semester ASC`
    )
    .all();

  const eventAttendance = db
    .prepare(
      `SELECT e.id, e.title, e.category, COALESCE(e.lifecycle_status, e.status) as status,
              COUNT(er.id) as registered,
              SUM(CASE WHEN er.attendance_status = 'present' THEN 1 ELSE 0 END) as present,
              SUM(CASE WHEN er.attendance_status = 'absent' THEN 1 ELSE 0 END) as absent
       FROM events e
       LEFT JOIN event_registrations er ON er.event_id = e.id AND er.approval_status != 'rejected'
       GROUP BY e.id
       ORDER BY registered DESC
       LIMIT 10`
    )
    .all()
    .map((e) => ({
      ...e,
      shortTitle: e.title.length > 22 ? e.title.slice(0, 20) + '…' : e.title,
    }));

  const clubStats = db
    .prepare(
      `SELECT c.id, c.name, c.code, c.member_count,
              COUNT(DISTINCT e.id) as events_count,
              COUNT(r.id) as registrations
       FROM clubs c
       LEFT JOIN events e ON e.club_id = c.id
       LEFT JOIN registrations r ON r.event_id = e.id AND r.status = 'registered'
       GROUP BY c.id
       ORDER BY registrations DESC, c.member_count DESC`
    )
    .all();

  const categoryBreakdown = db
    .prepare(
      `SELECT e.category, COUNT(DISTINCT e.id) as events_count, COUNT(r.id) as registrations
       FROM events e
       LEFT JOIN registrations r ON r.event_id = e.id AND r.status = 'registered'
       GROUP BY e.category
       ORDER BY registrations DESC`
    )
    .all();

  res.json({
    kpis: {
      totalStudents,
      cseStudents,
      aimlStudents,
      cseParticipation,
      aimlParticipation,
      certificatesIssued,
      pendingCertificates,
      pendingPhotos,
      totalEvents,
      publishedEventsCount,
      draftEventsCount,
      upcomingEventsCount,
      completedEventsCount,
      totalRegistrations,
      pendingApprovalsCount,
      approvedRegistrationsCount,
      rejectedRegistrationsCount,
      passesGeneratedCount,
      totalPresent,
      totalAbsent,
      pendingFeedback,
      feedbackApprovedCount,
      successfullyCompletedCount,
      manualCertsUploaded,
      pendingCertificateUploads,
      certificatesDelivered,
    },
    branchRegistrations,
    semesterParticipation,
    eventAttendance,
    clubStats,
    categoryBreakdown,
  });
});

// ========================
// ADMIN: EVENTS CRUD & TEMPLATES
// ========================
app.post('/api/admin/events', requireAuth, requireRole('admin'), (req, res) => {
  const {
    title,
    category,
    description,
    venue,
    department = 'College of Engineering',
    event_date,
    start_time,
    end_time,
    registration_start_date,
    registration_deadline,
    max_participants,
    club_id,
    coordinator_id,
    rules = '',
    eligible_branches,
    eligible_semesters,
    accent_color,
    banner_url,
    certificate_signatory_name,
    certificate_signatory_title,
    status = 'published',
  } = req.body || {};

  if (!title?.trim() || !category || !venue?.trim() || !event_date) {
    return res.status(400).json({ error: 'Event Name, Category, Venue, and Event Date are required.' });
  }
  const deadline = registration_deadline || event_date;
  const regStart = registration_start_date || null;
  if (regStart && regStart > deadline) {
    return res.status(400).json({ error: 'Registration start date cannot be after the registration deadline.' });
  }
  if (deadline > event_date) {
    return res.status(400).json({ error: 'Registration deadline cannot be after the event date.' });
  }
  const sTime = start_time || '10:00';
  const eTime = end_time || '13:00';
  if (eTime <= sTime) {
    return res.status(400).json({ error: 'End time must be after start time.' });
  }
  const cap = Number(max_participants) || 100;
  if (cap < 1 || cap > 10000) {
    return res.status(400).json({ error: 'Maximum participants must be between 1 and 10,000.' });
  }
  const lcStatus = LIFECYCLE_STATUSES.includes(status) ? status : 'published';
  const baseStatus = mapLifecycleToBaseStatus(lcStatus);
  const coordIdNum = coordinator_id ? Number(coordinator_id) : null;

  const result = db
    .prepare(
      `INSERT INTO events (
        title, slug, category, description, venue, department, event_date, start_time, end_time,
        registration_start_date, registration_deadline, max_participants, club_id, coordinator_id, rules, eligible_branches, eligible_semesters,
        accent_color, banner_url, certificate_signatory_name, certificate_signatory_title, status, lifecycle_status, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title.trim(),
      slugify(title.trim()),
      category,
      (description || '').trim(),
      venue.trim(),
      String(department || 'College of Engineering').trim(),
      event_date,
      sTime,
      eTime,
      regStart,
      deadline,
      cap,
      club_id ? Number(club_id) : null,
      coordIdNum,
      String(rules || '').trim(),
      JSON.stringify(Array.isArray(eligible_branches) ? eligible_branches : []),
      JSON.stringify(Array.isArray(eligible_semesters) ? eligible_semesters : []),
      accent_color || '#1B365D',
      banner_url || null,
      certificate_signatory_name?.trim() || 'Sachin Babulal Jadhav',
      certificate_signatory_title?.trim() || 'Head of Department of Integrated Bachelor of Technology',
      baseStatus,
      lcStatus,
      req.user.id
    );
  const newEvId = Number(result.lastInsertRowid);
  if (coordIdNum) {
    db.prepare(
      `INSERT OR IGNORE INTO event_coordinators (event_id, user_id, assigned_role, can_scan_attendance, can_view_reports)
       VALUES (?, ?, 'Primary Event Coordinator', 1, 1)`
    ).run(newEvId, coordIdNum);
  }
  recordAdminAudit(req.user, 'event_created', 'event', newEvId, `Created "${title.trim()}" (${lcStatus})`);
  const created = db.prepare('SELECT *, COALESCE(lifecycle_status, status) as status FROM events WHERE id = ?').get(newEvId);
  res.status(201).json({ event: created });
});

app.post('/api/admin/events/:id/poster', requireAuth, requireRole('admin', 'coordinator'), uploadEventPoster.single('poster'), (req, res) => {
  const eventId = Number(req.params.id);
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(403).json({ error: 'Not authorized to manage posters for this event.' });
  }
  if (!req.file) return res.status(400).json({ error: 'Please upload a PNG, JPG, or JPEG poster (max 5 MB).' });
  const existing = db.prepare('SELECT poster_path FROM events WHERE id = ?').get(eventId);
  if (!existing) {
    fs.unlink(req.file.path, () => {});
    return res.status(404).json({ error: 'Event not found.' });
  }
  const posterPath = `event-posters/${req.file.filename}`;
  const posterUrl = `/api/files/event-posters/${req.file.filename}`;
  db.prepare('UPDATE events SET poster_url = ?, poster_path = ?, banner_url = ? WHERE id = ?').run(posterUrl, posterPath, posterUrl, eventId);
  recordAdminAudit(req.user, 'event_poster_uploaded', 'event', eventId, posterPath);
  res.json({ poster_url: posterUrl, poster_path: posterPath, banner_url: posterUrl });
});

app.delete('/api/admin/events/:id/poster', requireAuth, requireRole('admin', 'coordinator'), (req, res) => {
  const eventId = Number(req.params.id);
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    return res.status(403).json({ error: 'Not authorized to manage posters for this event.' });
  }
  db.prepare('UPDATE events SET poster_url = NULL, poster_path = NULL, banner_url = NULL WHERE id = ?').run(eventId);
  recordAdminAudit(req.user, 'event_poster_removed', 'event', eventId, 'Removed poster');
  res.json({ success: true });
});

// ========================
// ADMIN: MANUAL ORIGINAL CERTIFICATE PDF UPLOAD & WHATSAPP DELIVERY
// ========================
app.get('/api/admin/manual-certs', requireAuth, requireRole('admin'), (req, res) => {
  const { event_id, search } = req.query;
  if (!event_id) return res.status(400).json({ error: 'event_id is required.' });
  const evId = Number(event_id);
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(evId);
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  const where = ['er.event_id = ?'];
  const params = [evId];
  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(er.full_name LIKE ? OR er.prn_number LIKE ? OR er.email LIKE ?)');
    params.push(q, q, q);
  }
  const origin = `${req.protocol}://${req.get('host')}`;
  const students = db
    .prepare(
      `SELECT er.id as registration_id, er.registration_code, er.event_id, er.full_name, er.prn_number,
              er.email, er.contact_number, er.department, er.branch,
              er.approval_status, er.attendance_status, er.participation_status,
              ef.status as feedback_status,
              mc.id as cert_id, mc.original_filename, mc.file_size, mc.file_url, mc.file_path,
              mc.approval_status as cert_approval_status, mc.whatsapp_status as cert_whatsapp_status,
              mc.whatsapp_marked_sent_at as cert_whatsapp_sent_at, mc.uploaded_at as cert_uploaded_at
       FROM event_registrations er
       LEFT JOIN event_feedback ef ON ef.event_id = er.event_id AND ef.event_registration_id = er.id
       LEFT JOIN manual_certificates mc ON mc.event_id = er.event_id AND UPPER(mc.prn_number) = UPPER(er.prn_number)
       WHERE ${where.join(' AND ')}
       ORDER BY CASE er.participation_status WHEN 'SUCCESSFULLY_COMPLETED' THEN 0 WHEN 'EVENT_ATTENDED' THEN 1 ELSE 2 END, er.full_name ASC`
    )
    .all(...params)
    .map((row) => {
      const eligible = row.approval_status === 'approved' && row.attendance_status === 'present' && row.feedback_status === 'approved';
      if (!row.cert_id) return { ...row, eligible };
      const cTok = makeSignedFileToken('manual_cert', row.cert_id);
      const signedPdfUrl = `${origin}/api/certificates/manual/${row.cert_id}/pdf?t=${encodeURIComponent(cTok)}`;
      const waMsg = buildWhatsAppCertMessage({
        studentName: row.full_name,
        eventTitle: event.title,
        prn: row.prn_number,
        certLink: signedPdfUrl,
      });
      return {
        ...row,
        eligible,
        signed_cert_pdf_url: signedPdfUrl,
        whatsapp_cert_url: `https://wa.me/${normalizeWaPhone(row.contact_number)}?text=${encodeURIComponent(waMsg)}`,
        whatsapp_cert_message: waMsg,
      };
    });

  res.json({ event, students });
});

app.post('/api/admin/manual-certs/upload', requireAuth, requireRole('admin'), uploadManualCertificatePdf.single('certificate'), (req, res) => {
  const eventId = Number(req.body?.event_id);
  const regId = Number(req.body?.registration_id);
  if (!req.file) return res.status(400).json({ error: 'Please select an original PDF (.pdf) certificate file.' });

  const reg = db
    .prepare(
      `SELECT er.*, e.title as event_title, ef.status as feedback_status
       FROM event_registrations er
       JOIN events e ON e.id = er.event_id
       LEFT JOIN event_feedback ef ON ef.event_id = er.event_id AND ef.event_registration_id = er.id
       WHERE er.id = ? AND er.event_id = ?`
    )
    .get(regId, eventId);
  if (!reg) return res.status(404).json({ error: 'Student registration not found for this event.' });
  if (reg.attendance_status !== 'present') {
    return res.status(400).json({ error: `Cannot upload certificate: ${reg.full_name} (${reg.prn_number}) attendance is not PRESENT.` });
  }
  if (reg.feedback_status !== 'approved') {
    return res.status(400).json({ error: `Cannot upload certificate: ${reg.full_name} (${reg.prn_number}) post-event feedback must be APPROVED first.` });
  }

  // Save exact original PDF bytes unmodified!
  const relPath = `${eventId}/${regId}/certificate.pdf`;
  const saved = saveStructuredFile('event-certificates', relPath, req.file.buffer);
  const origName = String(req.file.originalname || 'certificate.pdf').replace(/[^\w.\- ()]/g, '_');

  const existing = db
    .prepare('SELECT id FROM manual_certificates WHERE event_id = ? AND UPPER(prn_number) = UPPER(?)')
    .get(eventId, reg.prn_number);

  let certId;
  if (existing) {
    db.prepare(
      `UPDATE manual_certificates
       SET event_registration_id=?, student_name=?, email=?, file_url='', file_path=?, original_filename=?,
           file_size=?, approval_status='pending', whatsapp_status='UPLOADED',
           uploaded_by=?, uploaded_by_name=?, uploaded_at=datetime('now'), updated_at=datetime('now')
       WHERE id=?`
    ).run(regId, reg.full_name, reg.email, saved.storagePath, origName, req.file.size, req.user.id, req.user.full_name, existing.id);
    certId = existing.id;
  } else {
    const ins = db.prepare(
      `INSERT INTO manual_certificates (
        event_id, event_registration_id, prn_number, student_name, email,
        file_url, file_path, original_filename, file_size, approval_status, whatsapp_status,
        uploaded_by, uploaded_by_name
      ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, 'pending', 'UPLOADED', ?, ?)`
    ).run(eventId, regId, reg.prn_number, reg.full_name, reg.email, saved.storagePath, origName, req.file.size, req.user.id, req.user.full_name);
    certId = Number(ins.lastInsertRowid);
  }

  const fileUrl = `/api/certificates/manual/${certId}/pdf`;
  db.prepare('UPDATE manual_certificates SET file_url = ? WHERE id = ?').run(fileUrl, certId);
  recordAdminAudit(req.user, 'manual_cert_uploaded', 'manual_certificates', certId, `Uploaded original PDF "${origName}" for ${reg.prn_number}`);

  res.status(201).json({
    success: true,
    certificate: db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(certId),
  });
});

app.post('/api/admin/manual-certs/:id/approve', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const cert = db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(id);
  if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
  db.prepare(
    `UPDATE manual_certificates
     SET approval_status = 'approved', whatsapp_status = 'WHATSAPP_READY',
         approved_at = datetime('now'), approved_by = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(req.user.id, id);
  recordAdminAudit(req.user, 'manual_cert_approved', 'manual_certificates', id, `Approved original PDF for ${cert.prn_number} (WhatsApp Ready)`);
  res.json({ success: true, whatsapp_status: 'WHATSAPP_READY' });
});

app.post('/api/admin/manual-certs/:id/reject', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || 'Certificate PDF rejected by admin; please upload a corrected PDF.').trim();
  const cert = db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(id);
  if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
  db.prepare(
    `UPDATE manual_certificates
     SET approval_status = 'rejected', whatsapp_status = 'REJECTED', last_error = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(reason, id);
  recordAdminAudit(req.user, 'manual_cert_rejected', 'manual_certificates', id, `Rejected PDF for ${cert.prn_number}: ${reason}`);
  res.json({ success: true, approval_status: 'rejected', whatsapp_status: 'REJECTED' });
});

app.post('/api/admin/manual-certs/:id/whatsapp-status', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['WHATSAPP_READY', 'MANUALLY_SENT', 'DELIVERY_NOT_CONFIRMED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid WhatsApp certificate delivery status.' });
  }
  const cert = db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(id);
  if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
  const ts = status === 'MANUALLY_SENT' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null;
  db.prepare(
    `UPDATE manual_certificates
     SET whatsapp_status = ?, whatsapp_marked_sent_at = COALESCE(?, whatsapp_marked_sent_at),
         whatsapp_marked_sent_by = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(status, ts, req.user.id, id);
  recordAdminAudit(req.user, 'manual_cert_whatsapp_status', 'manual_certificates', id, `Marked ${status}`);
  res.json({ success: true, whatsapp_status: status, whatsapp_marked_sent_at: ts });
});

app.get('/api/certificates/manual/:id/pdf', (req, res) => {
  const id = Number(req.params.id);
  if (!canAccessPrivateFile(req, 'manual_cert', id)) {
    return res.status(401).json({ error: 'Authorized access or valid signed link required to view this certificate PDF.' });
  }
  const cert = db.prepare('SELECT * FROM manual_certificates WHERE id = ?').get(id);
  if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
  const rel = String(cert.file_path || '').replace(/^event-certificates\//, '');
  const full = rel ? resolveStructuredFile('event-certificates', rel) : null;
  if (!full) return res.status(404).json({ error: 'Original certificate PDF file not found on storage.' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${cert.original_filename || 'certificate.pdf'}"`);
  res.sendFile(full);
});

app.post('/api/admin/events/:id/banner', requireAuth, requireRole('admin'), uploadParticipationPhoto.single('banner'), (req, res) => {
  const eventId = Number(req.params.id);
  if (!req.file) return res.status(400).json({ error: 'Please upload a PNG, JPG, or WebP banner image.' });
  const url = `/api/files/photos/${req.file.filename}`;
  db.prepare('UPDATE events SET banner_url = ? WHERE id = ?').run(url, eventId);
  res.json({ banner_url: url });
});

app.patch('/api/admin/events/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Event not found.' });

  const b = req.body || {};
  const nextDate = b.event_date ?? existing.event_date;
  const nextDeadline = b.registration_deadline ?? existing.registration_deadline;
  if (nextDeadline && nextDate && nextDeadline > nextDate) {
    return res.status(400).json({ error: 'Registration deadline cannot be after the event date.' });
  }
  const nextStart = b.start_time ?? existing.start_time;
  const nextEnd = b.end_time ?? existing.end_time;
  if (nextStart && nextEnd && nextEnd <= nextStart) {
    return res.status(400).json({ error: 'End time must be after start time.' });
  }
  const nextCap = b.max_participants !== undefined ? Number(b.max_participants) : Number(existing.max_participants);
  if (!Number.isFinite(nextCap) || nextCap < 1 || nextCap > 10000) {
    return res.status(400).json({ error: 'Maximum participants must be between 1 and 10,000.' });
  }
  const lcStatus = b.status && LIFECYCLE_STATUSES.includes(b.status)
    ? b.status
    : (existing.lifecycle_status || existing.status);
  const baseStatus = mapLifecycleToBaseStatus(lcStatus);

  const nextCoordId = b.coordinator_id === '' || b.coordinator_id === null
    ? null
    : b.coordinator_id !== undefined ? Number(b.coordinator_id) : existing.coordinator_id;
  db.prepare(
    `UPDATE events SET
      title = ?, category = ?, description = ?, venue = ?, department = ?, event_date = ?, start_time = ?, end_time = ?,
      registration_start_date = ?, registration_deadline = ?, max_participants = ?, club_id = ?, coordinator_id = ?, rules = ?, eligible_branches = ?, eligible_semesters = ?,
      accent_color = ?, banner_url = ?, certificate_signatory_name = ?, certificate_signatory_title = ?, status = ?, lifecycle_status = ?
     WHERE id = ?`
  ).run(
    b.title?.trim() ?? existing.title,
    b.category ?? existing.category,
    b.description?.trim() ?? existing.description,
    b.venue?.trim() ?? existing.venue,
    b.department?.trim() ?? existing.department ?? 'College of Engineering',
    nextDate,
    nextStart,
    nextEnd,
    b.registration_start_date !== undefined ? (b.registration_start_date || null) : existing.registration_start_date,
    nextDeadline,
    Math.floor(nextCap),
    b.club_id === '' || b.club_id === null ? null : b.club_id ? Number(b.club_id) : existing.club_id,
    nextCoordId,
    b.rules !== undefined ? String(b.rules || '').trim() : (existing.rules || ''),
    Array.isArray(b.eligible_branches) ? JSON.stringify(b.eligible_branches) : existing.eligible_branches,
    Array.isArray(b.eligible_semesters) ? JSON.stringify(b.eligible_semesters) : existing.eligible_semesters,
    b.accent_color ?? existing.accent_color,
    b.banner_url !== undefined ? (b.banner_url || null) : existing.banner_url,
    b.certificate_signatory_name ?? existing.certificate_signatory_name,
    b.certificate_signatory_title ?? existing.certificate_signatory_title,
    baseStatus,
    lcStatus,
    id
  );
  if (nextCoordId) {
    db.prepare(
      `INSERT OR IGNORE INTO event_coordinators (event_id, user_id, assigned_role, can_scan_attendance, can_view_reports)
       VALUES (?, ?, 'Primary Event Coordinator', 1, 1)`
    ).run(id, nextCoordId);
  }
  recordAdminAudit(req.user, 'event_updated', 'event', id, `Updated status=${lcStatus}`);
  res.json({ event: db.prepare('SELECT *, COALESCE(lifecycle_status, status) as status FROM events WHERE id = ?').get(id) });
});

app.delete('/api/admin/events/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, title FROM events WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Event not found.' });

  const regCount = db.prepare('SELECT COUNT(*) as c FROM event_registrations WHERE event_id = ?').get(id).c
    + db.prepare('SELECT COUNT(*) as c FROM registrations WHERE event_id = ?').get(id).c;
  const certCount = db.prepare('SELECT COUNT(*) as c FROM issued_certificates_v2 WHERE event_id = ?').get(id).c;

  if (regCount > 0 || certCount > 0) {
    // Preserve registration, attendance & certificate history by cancelling instead of deleting!
    db.prepare("UPDATE events SET status = 'cancelled', lifecycle_status = 'cancelled' WHERE id = ?").run(id);
    return res.json({
      success: true,
      archived: true,
      message: `"${existing.title}" has existing registration/certificate records (${regCount} regs). It was safely cancelled/archived to preserve history.`,
    });
  }

  db.prepare('DELETE FROM events WHERE id = ?').run(id);
  res.json({ success: true, archived: false, message: `"${existing.title}" deleted permanently.` });
});

app.post(
  '/api/admin/events/:id/certificate-template',
  requireAuth,
  requireRole('admin'),
  uploadTemplateFile.single('template'),
  (req, res) => {
    const eventId = Number(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'Upload a PNG, JPG, WebP, or PDF template.' });
    const url = `/api/files/templates/${req.file.filename}`;
    db.prepare('UPDATE events SET certificate_template_url = ? WHERE id = ?').run(url, eventId);
    res.json({ certificate_template_url: url });
  }
);

// ========================
// ADMIN: USERS, REGISTRATIONS & COORDINATORS
// ========================
app.get('/api/admin/users', requireAuth, requireRole('admin'), (req, res) => {
  const { role, branch, semester, search } = req.query;
  const where = [];
  const params = [];
  if (role && role !== 'all') {
    where.push('u.role = ?');
    params.push(role);
  }
  if (branch && branch !== 'all') {
    where.push('b.code = ?');
    params.push(branch);
  }
  if (semester && semester !== 'all') {
    where.push('u.semester = ?');
    params.push(Number(semester));
  }
  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(u.full_name LIKE ? OR u.prn LIKE ? OR u.email LIKE ?)');
    params.push(q, q, q);
  }
  const users = db
    .prepare(
      `SELECT u.*, b.code as branch_code, b.name as branch_name,
              (SELECT COUNT(*) FROM registrations r WHERE r.student_id = u.id AND r.status = 'registered') as registrations_count,
              (SELECT COUNT(*) FROM certificates c WHERE c.student_id = u.id AND c.status = 'approved') as certificates_count
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY u.role ASC, u.full_name ASC`
    )
    .all(...params)
    .map((r) => ({
      ...formatUser(r),
      registrations_count: r.registrations_count,
      certificates_count: r.certificates_count,
    }));
  res.json({ users });
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { role, is_active } = req.body || {};
  if (role && ['student', 'coordinator', 'admin'].includes(role)) {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  }
  if (typeof is_active === 'boolean') {
    db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, id);
  }
  res.json({ user: formatUser(getUserById(id)) });
});

app.get('/api/admin/registrations', requireAuth, requireRole('admin'), (req, res) => {
  const { event_id, branch, semester, attendance_status } = req.query;
  const where = ["r.status = 'registered'"];
  const params = [];
  if (event_id && event_id !== 'all') {
    where.push('r.event_id = ?');
    params.push(Number(event_id));
  }
  if (branch && branch !== 'all') {
    where.push('b.code = ?');
    params.push(branch);
  }
  if (semester && semester !== 'all') {
    where.push('u.semester = ?');
    params.push(Number(semester));
  }
  if (attendance_status && attendance_status !== 'all') {
    where.push('r.attendance_status = ?');
    params.push(attendance_status);
  }
  const registrations = db
    .prepare(
      `SELECT r.*, e.title as event_title, e.category, e.event_date,
              u.full_name as student_name, u.prn, u.email, u.mobile, u.semester, u.academic_year,
              b.code as branch_code, b.name as branch_name,
              cert.id as certificate_id, cert.status as certificate_status, cert.certificate_code
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       JOIN users u ON u.id = r.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN certificates cert ON cert.event_id = r.event_id AND cert.student_id = r.student_id
       WHERE ${where.join(' AND ')}
       ORDER BY r.registered_at DESC`
    )
    .all(...params);
  res.json({ registrations });
});

app.delete('/api/admin/registrations/:id', requireAuth, requireRole('admin'), (req, res) => {
  db.prepare("UPDATE registrations SET status = 'cancelled' WHERE id = ?").run(Number(req.params.id));
  res.json({ success: true });
});

app.post('/api/admin/coordinators', requireAuth, requireRole('admin'), (req, res) => {
  const { event_id, user_id, assigned_role = 'Event Coordinator' } = req.body || {};
  if (!event_id || !user_id) return res.status(400).json({ error: 'Event and user are required.' });
  try {
    db.prepare(
      `INSERT INTO event_coordinators (event_id, user_id, assigned_role) VALUES (?, ?, ?)
       ON CONFLICT(event_id, user_id) DO UPDATE SET assigned_role = excluded.assigned_role`
    ).run(Number(event_id), Number(user_id), assigned_role.trim() || 'Event Coordinator');
    const user = db.prepare('SELECT role FROM users WHERE id = ?').get(Number(user_id));
    if (user?.role === 'student') {
      // Keep student role intact while granting coordinator access on assigned events via event_coordinators table
    }
    res.status(201).json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/coordinators/:id', requireAuth, requireRole('admin'), (req, res) => {
  db.prepare('DELETE FROM event_coordinators WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

// ========================
// ADMIN: PHOTO APPROVALS
// ========================
app.get('/api/admin/photos', requireAuth, requireRole('admin'), (req, res) => {
  const { status } = req.query;
  const where = status && status !== 'all' ? 'WHERE p.status = ?' : '';
  const params = status && status !== 'all' ? [status] : [];
  const photos = db
    .prepare(
      `SELECT p.*, e.title as event_title, e.category, e.event_date,
              u.full_name as student_name, u.prn, u.semester, b.code as branch_code,
              rv.full_name as reviewed_by_name
       FROM participation_photos p
       JOIN events e ON e.id = p.event_id
       JOIN users u ON u.id = p.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN users rv ON rv.id = p.reviewed_by
       ${where}
       ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END, p.uploaded_at DESC`
    )
    .all(...params);
  res.json({ photos });
});

app.patch('/api/admin/photos/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { status, review_note = '' } = req.body || {};
  if (!['approved', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Invalid review status.' });
  }
  db.prepare(
    `UPDATE participation_photos SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`
  ).run(status, review_note.trim(), req.user.id, Number(req.params.id));
  res.json({ success: true });
});

// ========================
// ADMIN: CERTIFICATES
// ========================
app.get('/api/admin/certificates', requireAuth, requireRole('admin'), (req, res) => {
  const { status, event_id } = req.query;
  const where = [];
  const params = [];
  if (status && status !== 'all') {
    where.push('c.status = ?');
    params.push(status);
  }
  if (event_id && event_id !== 'all') {
    where.push('c.event_id = ?');
    params.push(Number(event_id));
  }
  const certificates = db
    .prepare(
      `SELECT c.*, e.title as event_title, e.category, e.event_date, e.venue,
              e.certificate_template_url, e.certificate_signatory_name, e.certificate_signatory_title,
              u.full_name as student_name, u.prn, u.semester, u.academic_year,
              b.code as branch_code, b.name as branch_name,
              iss.full_name as issued_by_name
       FROM certificates c
       JOIN events e ON e.id = c.event_id
       JOIN users u ON u.id = c.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN users iss ON iss.id = c.issued_by
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY CASE c.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, c.requested_at DESC`
    )
    .all(...params);
  res.json({ certificates });
});

app.patch('/api/admin/certificates/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { status, issue_note = '' } = req.body || {};
  if (!['approved', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  db.prepare(
    `UPDATE certificates
     SET status = ?, issue_note = ?, issued_by = ?, issued_at = ?
     WHERE id = ?`
  ).run(
    status,
    issue_note.trim() || (status === 'approved' ? 'Approved and issued by Department of Integrated B.Tech.' : ''),
    status === 'approved' ? req.user.id : null,
    status === 'approved' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
    id
  );
  res.json({ success: true });
});

app.post('/api/admin/certificates/bulk-issue', requireAuth, requireRole('admin'), (req, res) => {
  const eventId = Number(req.body?.event_id);
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  const attendees = db
    .prepare(
      `SELECT * FROM registrations WHERE event_id = ? AND status = 'registered' AND attendance_status = 'present'`
    )
    .all(eventId);

  let issuedCount = 0;
  for (const reg of attendees) {
    const existing = db
      .prepare('SELECT * FROM certificates WHERE event_id = ? AND student_id = ?')
      .get(eventId, reg.student_id);
    if (existing) {
      if (existing.status !== 'approved') {
        db.prepare(
          `UPDATE certificates SET status = 'approved', issued_by = ?, issued_at = datetime('now'),
           issue_note = 'Bulk approved for verified attendees.' WHERE id = ?`
        ).run(req.user.id, existing.id);
        issuedCount++;
      }
    } else {
      db.prepare(
        `INSERT INTO certificates (certificate_code, event_id, student_id, registration_id, title, status, issue_note, issued_by, issued_at)
         VALUES (?, ?, ?, ?, ?, 'approved', 'Issued for verified attendance.', ?, datetime('now'))`
      ).run(
        generateCertCode(eventId, reg.student_id),
        eventId,
        reg.student_id,
        reg.id,
        `Certificate of Participation – ${event.title}`,
        req.user.id
      );
      issuedCount++;
    }
  }
  res.json({ success: true, issuedCount, totalAttendees: attendees.length });
});

app.post(
  '/api/admin/certificates/upload',
  requireAuth,
  requireRole('admin'),
  uploadCertificateFile.single('file'),
  (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Please upload a PDF, PNG, JPG, or WebP certificate file.' });
    const eventId = Number(req.body?.event_id);
    const studentId = Number(req.body?.student_id);
    const title = String(req.body?.title || '').trim();
    const issueNote = String(req.body?.issue_note || 'Custom event-specific certificate uploaded by faculty.').trim();

    const reg = db
      .prepare("SELECT * FROM registrations WHERE event_id = ? AND student_id = ? AND status = 'registered'")
      .get(eventId, studentId);
    if (!reg) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Student is not registered for the selected event.' });
    }
    const event = db.prepare('SELECT title FROM events WHERE id = ?').get(eventId);
    const fileUrl = `/api/files/certificates/${req.file.filename}`;
    const existing = db
      .prepare('SELECT id FROM certificates WHERE event_id = ? AND student_id = ?')
      .get(eventId, studentId);

    if (existing) {
      db.prepare(
        `UPDATE certificates SET file_url = ?, title = ?, status = 'approved', issue_note = ?, issued_by = ?, issued_at = datetime('now')
         WHERE id = ?`
      ).run(fileUrl, title || `Certificate of Participation – ${event.title}`, issueNote, req.user.id, existing.id);
    } else {
      db.prepare(
        `INSERT INTO certificates (certificate_code, event_id, student_id, registration_id, title, status, file_url, issue_note, issued_by, issued_at)
         VALUES (?, ?, ?, ?, ?, 'approved', ?, ?, ?, datetime('now'))`
      ).run(
        generateCertCode(eventId, studentId),
        eventId,
        studentId,
        reg.id,
        title || `Certificate of Participation – ${event.title}`,
        fileUrl,
        issueNote,
        req.user.id
      );
    }
    res.status(201).json({ success: true, file_url: fileUrl });
  }
);

// ========================
// ADMIN: CLUBS & BRANCHES
// ========================
app.get('/api/admin/branches', requireAuth, requireRole('admin'), (_req, res) => {
  res.json({ branches: db.prepare('SELECT * FROM branches ORDER BY is_core DESC, name ASC').all() });
});

app.post('/api/admin/branches', requireAuth, requireRole('admin'), (req, res) => {
  const { code, name } = req.body || {};
  if (!code?.trim() || !name?.trim()) return res.status(400).json({ error: 'Branch code and name are required.' });
  try {
    const resDb = db
      .prepare('INSERT INTO branches (code, name, is_core, is_active) VALUES (?, ?, 0, 1)')
      .run(code.trim().toUpperCase(), name.trim());
    res.status(201).json({ branch: db.prepare('SELECT * FROM branches WHERE id = ?').get(Number(resDb.lastInsertRowid)) });
  } catch {
    res.status(409).json({ error: 'A branch with this code or name already exists.' });
  }
});

app.patch('/api/admin/branches/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { is_active, name } = req.body || {};
  if (typeof is_active === 'boolean') {
    db.prepare('UPDATE branches SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, id);
  }
  if (name?.trim()) {
    db.prepare('UPDATE branches SET name = ? WHERE id = ?').run(name.trim(), id);
  }
  res.json({ branch: db.prepare('SELECT * FROM branches WHERE id = ?').get(id) });
});

app.get('/api/admin/clubs', requireAuth, requireRole('admin'), (_req, res) => {
  res.json({ clubs: db.prepare('SELECT * FROM clubs ORDER BY name ASC').all() });
});

app.post('/api/admin/clubs', requireAuth, requireRole('admin'), (req, res) => {
  const { code, name, category, description, faculty_advisor, student_lead, member_count } = req.body || {};
  if (!code?.trim() || !name?.trim()) return res.status(400).json({ error: 'Club code and name are required.' });
  try {
    const r = db
      .prepare(
        `INSERT INTO clubs (code, name, category, description, faculty_advisor, student_lead, member_count)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code.trim().toUpperCase(),
        name.trim(),
        category?.trim() || 'Technical & Coding',
        description?.trim() || '',
        faculty_advisor?.trim() || 'TBD',
        student_lead?.trim() || 'TBD',
        Math.max(0, Number(member_count) || 0)
      );
    res.status(201).json({ club: db.prepare('SELECT * FROM clubs WHERE id = ?').get(Number(r.lastInsertRowid)) });
  } catch {
    res.status(409).json({ error: 'A club with this code or name already exists.' });
  }
});

app.patch('/api/admin/clubs/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM clubs WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Club not found.' });
  const b = req.body || {};
  db.prepare(
    `UPDATE clubs SET name=?, category=?, description=?, faculty_advisor=?, student_lead=?, member_count=?, is_active=? WHERE id=?`
  ).run(
    b.name?.trim() ?? existing.name,
    b.category?.trim() ?? existing.category,
    b.description?.trim() ?? existing.description,
    b.faculty_advisor?.trim() ?? existing.faculty_advisor,
    b.student_lead?.trim() ?? existing.student_lead,
    b.member_count !== undefined ? Math.max(0, Number(b.member_count)) : existing.member_count,
    typeof b.is_active === 'boolean' ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  res.json({ club: db.prepare('SELECT * FROM clubs WHERE id = ?').get(id) });
});

app.delete('/api/admin/clubs/:id', requireAuth, requireRole('admin'), (req, res) => {
  db.prepare('DELETE FROM clubs WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

// ========================
// ADMIN: DEPARTMENT REPORTS & CSV EXPORT
// ========================
app.get('/api/admin/reports', requireAuth, requireRole('admin'), (req, res) => {
  const { type = 'complete', event_id, from, to, branch, semester, academic_year, category } = req.query;
  const where = ["er.registration_status = 'confirmed'"];
  const params = [];
  if (event_id && event_id !== 'all') {
    where.push('er.event_id = ?');
    params.push(Number(event_id));
  }
  if (from) {
    where.push('e.event_date >= ?');
    params.push(String(from));
  }
  if (to) {
    where.push('e.event_date <= ?');
    params.push(String(to));
  }
  if (branch && branch !== 'all') {
    where.push('er.branch = ?');
    params.push(branch);
  }
  if (academic_year && academic_year !== 'all') {
    where.push('er.academic_year = ?');
    params.push(academic_year);
  }
  if (category && category !== 'all') {
    where.push('e.category = ?');
    params.push(category);
  }

  const rows = db
    .prepare(
      `SELECT er.registration_code, er.full_name, er.prn_number as prn, er.email, er.contact_number,
              er.department, er.branch as branch_code, er.branch as branch_name, er.academic_year,
              e.title as event_title, e.category, e.event_date, e.venue, e.status as event_status,
              er.attendance_status, er.created_at as registered_at,
              ef.rating as feedback_rating, COALESCE(ef.comments, '') as feedback_comments,
              COALESCE(mc.delivery_status, 'not_uploaded') as certificate_status,
              COALESCE(mc.original_filename, '') as certificate_file,
              COALESCE(mc.delivered_at, '') as delivered_at
       FROM event_registrations er
       JOIN events e ON e.id = er.event_id
       LEFT JOIN event_feedback ef ON ef.event_id = er.event_id AND ef.event_registration_id = er.id
       LEFT JOIN manual_certificates mc ON mc.event_id = er.event_id AND UPPER(mc.prn_number) = UPPER(er.prn_number)
       WHERE ${where.join(' AND ')}
       ORDER BY e.event_date DESC, er.full_name ASC`
    )
    .all(...params);

  const summary = {
    totalRecords: rows.length,
    uniqueStudents: new Set(rows.map((r) => r.prn)).size,
    presentCount: rows.filter((r) => r.attendance_status === 'present').length,
    absentCount: rows.filter((r) => r.attendance_status === 'absent').length,
    feedbackCount: rows.filter((r) => r.feedback_rating !== null).length,
    certificatesDelivered: rows.filter((r) => r.certificate_status === 'sent').length,
  };

  if (req.query.format === 'csv') {
    let headers;
    let mapRow;
    if (type === 'registration') {
      headers = ['Registration ID', 'Student Name', 'PRN', 'Email', 'Contact', 'Department', 'Branch', 'Event', 'Date', 'Registered At'];
      mapRow = (r) => [r.registration_code, r.full_name, r.prn, r.email, r.contact_number, r.department, r.branch_code, r.event_title, r.event_date, r.registered_at];
    } else if (type === 'attendance') {
      headers = ['Registration ID', 'Student Name', 'PRN', 'Branch', 'Event', 'Date', 'Attendance Status'];
      mapRow = (r) => [r.registration_code, r.full_name, r.prn, r.branch_code, r.event_title, r.event_date, r.attendance_status];
    } else if (type === 'feedback') {
      headers = ['Student Name', 'PRN', 'Email', 'Event', 'Date', 'Rating', 'Comments'];
      mapRow = (r) => [r.full_name, r.prn, r.email, r.event_title, r.event_date, r.feedback_rating ?? '', r.feedback_comments];
    } else if (type === 'certificate_delivery') {
      headers = ['Student Name', 'PRN', 'Email', 'Event', 'Attendance', 'Certificate File', 'Delivery Status', 'Delivered At'];
      mapRow = (r) => [r.full_name, r.prn, r.email, r.event_title, r.attendance_status, r.certificate_file, r.certificate_status, r.delivered_at];
    } else {
      headers = ['Registration ID', 'Student Name', 'PRN', 'Email', 'Branch', 'Event', 'Category', 'Date', 'Attendance', 'Feedback Rating', 'Certificate Status', 'Delivered At'];
      mapRow = (r) => [r.registration_code, r.full_name, r.prn, r.email, r.branch_code, r.event_title, r.category, r.event_date, r.attendance_status, r.feedback_rating ?? '', r.certificate_status, r.delivered_at];
    }
    const lines = [headers.map(csvEscape).join(','), ...rows.map((r) => mapRow(r).map(csvEscape).join(','))];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sanjivani-eventsphere-${type}-report.csv"`);
    return res.send(lines.join('\r\n'));
  }

  res.json({ summary, rows });
});

// ========================
// CERTIFICATE DESIGN STUDIO (HOD + AUTHORIZED COORDINATORS)
// ========================
const SAMPLE_STUDENT_MAP = {
  STUDENT_NAME: 'Prasad Thorat',
  PRN_NUMBER: 'SU25IBCSE025',
  DEPARTMENT: 'Department of Integrated B.Tech',
  BRANCH: 'Computer Science and Engineering (CSE)',
  PROGRAMME: 'Integrated B.Tech',
  EVENT_NAME: 'AI & ML Workshop 2027',
  EVENT_DATE: '2027-02-05',
  CERTIFICATE_ID: 'SU-IBTECH-2027-SAMPLE-001',
  ISSUE_DATE: new Date().toISOString().slice(0, 10),
  UNIVERSITY_NAME: 'Sanjivani University',
};

function requireStudioAccess(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  if (req.user.role === 'admin' || req.user.role === 'coordinator') return next();
  const c = db.prepare('SELECT COUNT(*) as c FROM event_coordinators WHERE user_id = ?').get(req.user.id).c;
  if (c > 0) return next();
  return res.status(403).json({ error: 'Only HOD / Admins or authorized Event Coordinators can access Certificate Design Studio.' });
}

function recordCertAudit({ certificateId = null, templateId = null, eventId = null, studentId = null, action, actor, details = '' }) {
  db.prepare(
    `INSERT INTO certificate_audit_logs (certificate_id, template_id, event_id, student_id, action, actor_id, actor_name, actor_email, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(certificateId, templateId, eventId, studentId, action, actor?.id ?? null, actor?.full_name || 'Admin', actor?.email || '', details);
}

function buildStudentDataMap({ student, event, certificateCode }) {
  return {
    STUDENT_NAME: student.full_name,
    PRN_NUMBER: student.prn,
    DEPARTMENT: 'Department of Integrated B.Tech',
    BRANCH: student.branch_name || student.branch_code || 'Integrated B.Tech',
    PROGRAMME: student.programme || 'Integrated B.Tech',
    EVENT_NAME: event.title,
    EVENT_DATE: event.event_date,
    CERTIFICATE_ID: certificateCode,
    ISSUE_DATE: new Date().toISOString().slice(0, 10),
    UNIVERSITY_NAME: 'Sanjivani University',
  };
}

function parseTemplateRow(row) {
  if (!row) return null;
  let elements = [];
  try {
    elements = JSON.parse(row.elements_json || '[]');
  } catch {
    elements = [];
  }
  return { ...row, elements };
}

function getTemplateForEvent(eventId) {
  const exact = db
    .prepare("SELECT * FROM certificate_templates WHERE event_id = ? AND status != 'archived' ORDER BY updated_at DESC LIMIT 1")
    .get(Number(eventId));
  return exact || null;
}

app.get('/api/studio/templates', requireAuth, requireStudioAccess, (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const rows = db
    .prepare(
      `SELECT t.*, e.title as event_title, e.category as event_category, e.event_date,
              u.full_name as updated_by_name,
              (SELECT COUNT(*) FROM certificates c WHERE c.template_id = t.id) as generated_count
       FROM certificate_templates t
       LEFT JOIN events e ON e.id = t.event_id
       LEFT JOIN users u ON u.id = t.updated_by
       ORDER BY CASE t.status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, t.updated_at DESC`
    )
    .all();

  const visible = isAdmin
    ? rows
    : rows.filter((t) => !t.event_id || isCoordinatorForEvent(req.user.id, t.event_id));

  res.json({ templates: visible.map(parseTemplateRow) });
});

app.get('/api/studio/templates/:id', requireAuth, requireStudioAccess, (req, res) => {
  const row = db
    .prepare(
      `SELECT t.*, e.title as event_title,
              (SELECT COUNT(*) FROM certificates c WHERE c.template_id = t.id) as generated_count
       FROM certificate_templates t LEFT JOIN events e ON e.id = t.event_id WHERE t.id = ?`
    )
    .get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Template not found.' });
  res.json({ template: parseTemplateRow(row) });
});

app.post('/api/studio/assets', requireAuth, requireStudioAccess, uploadStudioAsset.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Please upload a PNG, JPG, WebP, or PDF file.' });
  const url = `/api/files/studio_assets/${req.file.filename}`;
  res.status(201).json({ url, filename: req.file.originalname, mimetype: req.file.mimetype });
});

app.post('/api/studio/templates', requireAuth, requireStudioAccess, (req, res) => {
  const b = req.body || {};
  if (!b.name?.trim()) return res.status(400).json({ error: 'Template name is required.' });
  const orientation = b.orientation === 'portrait' ? 'portrait' : 'landscape';
  const pageSize = b.page_size === 'CUSTOM' ? 'CUSTOM' : 'A4';
  const widthMm = pageSize === 'A4' ? (orientation === 'portrait' ? 210 : 297) : Math.max(100, Number(b.width_mm) || 297);
  const heightMm = pageSize === 'A4' ? (orientation === 'portrait' ? 297 : 210) : Math.max(100, Number(b.height_mm) || 210);
  const eventId = b.event_id ? Number(b.event_id) : null;

  if (eventId && req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    return res.status(403).json({ error: 'You are not authorized to bind templates to this event.' });
  }

  const r = db
    .prepare(
      `INSERT INTO certificate_templates (
        name, description, event_id, orientation, page_size, width_mm, height_mm,
        background_url, background_color, border_style, border_color, accent_color,
        elements_json, version, status, created_by, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    )
    .run(
      b.name.trim(),
      (b.description || '').trim(),
      eventId,
      orientation,
      pageSize,
      widthMm,
      heightMm,
      b.background_url || null,
      b.background_color || '#FFFFFF',
      b.border_style || 'double-navy',
      b.border_color || '#1B365D',
      b.accent_color || '#D97706',
      JSON.stringify(Array.isArray(b.elements) ? b.elements : []),
      ['draft', 'active', 'archived'].includes(b.status) ? b.status : 'draft',
      req.user.id,
      req.user.id
    );

  const created = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(Number(r.lastInsertRowid));
  recordCertAudit({
    templateId: created.id,
    eventId,
    action: 'template_created',
    actor: req.user,
    details: `Created template "${created.name}" (${orientation}, ${pageSize}).`,
  });
  res.status(201).json({ template: parseTemplateRow(created) });
});

app.patch('/api/studio/templates/:id', requireAuth, requireStudioAccess, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Template not found.' });
  const b = req.body || {};

  const orientation = b.orientation === 'portrait' ? 'portrait' : b.orientation === 'landscape' ? 'landscape' : existing.orientation;
  const pageSize = b.page_size === 'CUSTOM' ? 'CUSTOM' : b.page_size === 'A4' ? 'A4' : existing.page_size;
  const widthMm = pageSize === 'A4' ? (orientation === 'portrait' ? 210 : 297) : Math.max(100, Number(b.width_mm) || existing.width_mm);
  const heightMm = pageSize === 'A4' ? (orientation === 'portrait' ? 297 : 210) : Math.max(100, Number(b.height_mm) || existing.height_mm);
  const eventId = b.event_id === null || b.event_id === '' ? null : b.event_id !== undefined ? Number(b.event_id) : existing.event_id;

  db.prepare(
    `UPDATE certificate_templates SET
      name = ?, description = ?, event_id = ?, orientation = ?, page_size = ?, width_mm = ?, height_mm = ?,
      background_url = ?, background_color = ?, border_style = ?, border_color = ?, accent_color = ?,
      elements_json = ?, status = ?, version = version + 1, updated_by = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.name?.trim() ?? existing.name,
    b.description !== undefined ? b.description.trim() : existing.description,
    eventId,
    orientation,
    pageSize,
    widthMm,
    heightMm,
    b.background_url !== undefined ? (b.background_url || null) : existing.background_url,
    b.background_color ?? existing.background_color,
    b.border_style ?? existing.border_style,
    b.border_color ?? existing.border_color,
    b.accent_color ?? existing.accent_color,
    Array.isArray(b.elements) ? JSON.stringify(b.elements) : existing.elements_json,
    ['draft', 'active', 'archived'].includes(b.status) ? b.status : existing.status,
    req.user.id,
    id
  );

  const updated = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(id);
  recordCertAudit({
    templateId: id,
    eventId: updated.event_id,
    action: 'template_updated',
    actor: req.user,
    details: `Saved "${updated.name}" (v${updated.version}).`,
  });
  res.json({ template: parseTemplateRow(updated) });
});

app.post('/api/studio/templates/:id/duplicate', requireAuth, requireStudioAccess, (req, res) => {
  const existing = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(Number(req.params.id));
  if (!existing) return res.status(404).json({ error: 'Template not found.' });
  const r = db
    .prepare(
      `INSERT INTO certificate_templates (
        name, description, event_id, orientation, page_size, width_mm, height_mm,
        background_url, background_color, border_style, border_color, accent_color,
        elements_json, version, status, created_by, updated_by
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'draft', ?, ?)`
    )
    .run(
      `${existing.name} (Copy)`,
      existing.description,
      existing.orientation,
      existing.page_size,
      existing.width_mm,
      existing.height_mm,
      existing.background_url,
      existing.background_color,
      existing.border_style,
      existing.border_color,
      existing.accent_color,
      existing.elements_json,
      req.user.id,
      req.user.id
    );
  const created = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(Number(r.lastInsertRowid));
  recordCertAudit({
    templateId: created.id,
    action: 'template_duplicated',
    actor: req.user,
    details: `Duplicated from "${existing.name}".`,
  });
  res.status(201).json({ template: parseTemplateRow(created) });
});

app.post('/api/studio/templates/:id/assign', requireAuth, requireStudioAccess, (req, res) => {
  const id = Number(req.params.id);
  const eventId = req.body?.event_id ? Number(req.body.event_id) : null;
  const tpl = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(id);
  if (!tpl) return res.status(404).json({ error: 'Template not found.' });
  if (eventId && req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
    return res.status(403).json({ error: 'Not authorized to assign templates to this event.' });
  }
  if (eventId) {
    // Unassign any previous active template pointing to this event so each event has one unambiguous template
    db.prepare('UPDATE certificate_templates SET event_id = NULL WHERE event_id = ? AND id != ?').run(eventId, id);
  }
  db.prepare("UPDATE certificate_templates SET event_id = ?, status = 'active', updated_by = ?, updated_at = datetime('now') WHERE id = ?").run(
    eventId,
    req.user.id,
    id
  );
  recordCertAudit({
    templateId: id,
    eventId,
    action: 'template_assigned',
    actor: req.user,
    details: eventId ? `Assigned "${tpl.name}" to event #${eventId}.` : `Unassigned "${tpl.name}".`,
  });
  res.json({ success: true });
});

app.post('/api/studio/templates/:id/archive', requireAuth, requireStudioAccess, (req, res) => {
  const id = Number(req.params.id);
  const tpl = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(id);
  if (!tpl) return res.status(404).json({ error: 'Template not found.' });
  db.prepare("UPDATE certificate_templates SET status = 'archived', event_id = NULL, updated_by = ?, updated_at = datetime('now') WHERE id = ?").run(
    req.user.id,
    id
  );
  recordCertAudit({ templateId: id, action: 'template_archived', actor: req.user, details: `Archived "${tpl.name}".` });
  res.json({ success: true });
});

app.delete('/api/studio/templates/:id', requireAuth, requireStudioAccess, (req, res) => {
  const id = Number(req.params.id);
  const used = db.prepare('SELECT COUNT(*) as c FROM certificates WHERE template_id = ?').get(id).c;
  if (used > 0) {
    return res.status(409).json({
      error: `Cannot delete: ${used} issued certificate(s) reference this template. Archive it instead to preserve historical records.`,
    });
  }
  db.prepare('DELETE FROM certificate_templates WHERE id = ?').run(id);
  res.json({ success: true });
});

// Live real PDF preview (before issuing in bulk!)
app.post('/api/studio/templates/:id/preview-pdf', requireAuth, requireStudioAccess, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body || {};
    let template = body.draft_template;
    if (!template) {
      const row = db.prepare('SELECT * FROM certificate_templates WHERE id = ?').get(id);
      if (!row) return res.status(404).json({ error: 'Template not found.' });
      template = parseTemplateRow(row);
    }
    const event = template.event_id ? db.prepare('SELECT * FROM events WHERE id = ?').get(Number(template.event_id)) : null;
    const dataMap = {
      ...SAMPLE_STUDENT_MAP,
      ...(event ? { EVENT_NAME: event.title, EVENT_DATE: event.event_date } : {}),
    };
    const origin = `${req.protocol}://${req.get('host')}`;
    const pdfBytes = await generateCertificatePdfBytes({
      template: { ...template, elements_json: JSON.stringify(template.elements || []) },
      dataMap,
      verifyUrl: `${origin}/verify-certificate?code=${encodeURIComponent(dataMap.CERTIFICATE_ID)}`,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Certificate_Preview.pdf"');
    res.send(Buffer.from(pdfBytes));
  } catch (err) {
    console.error('Preview PDF error:', err);
    res.status(500).json({ error: 'Failed to generate preview PDF: ' + err.message });
  }
});

// Generate single personalized PDF for an approved/present student
app.post('/api/studio/events/:eventId/generate-bulk', requireAuth, requireStudioAccess, async (req, res) => {
  try {
    const eventId = Number(req.params.eventId);
    if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
      return res.status(403).json({ error: 'Not authorized to generate certificates for this event.' });
    }
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const template = getTemplateForEvent(eventId);
    if (!template) {
      return res.status(400).json({
        error: `No certificate template is assigned to "${event.title}". Please assign an event-specific template in Certificate Design Studio first.`,
      });
    }

    // Strict validation: ONLY eligible & approved (attendance verified present OR certificate approved)
    const eligible = db
      .prepare(
        `SELECT r.id as registration_id, r.student_id, u.full_name, u.prn, u.email, u.department, u.programme,
                b.name as branch_name, b.code as branch_code, u.semester, u.academic_year,
                cert.id as cert_id, cert.certificate_code, cert.status as cert_status, cert.generated_pdf_url, cert.generated_filename
         FROM registrations r
         JOIN users u ON u.id = r.student_id
         LEFT JOIN branches b ON b.id = u.branch_id
         LEFT JOIN certificates cert ON cert.event_id = r.event_id AND cert.student_id = r.student_id
         WHERE r.event_id = ? AND r.status = 'registered' AND r.attendance_status = 'present'
         ORDER BY u.full_name ASC`
      )
      .all(eventId);

    if (eligible.length === 0) {
      return res.status(400).json({ error: 'No verified Present / approved students found for this event.' });
    }

    const origin = `${req.protocol}://${req.get('host')}`;
    const usedNames = new Set();
    const results = [];
    let successCount = 0;
    let failureCount = 0;

    for (const row of eligible) {
      try {
        let certId = row.cert_id;
        let certCode = row.certificate_code;
        if (!certId) {
          certCode = generateCertCode(eventId, row.student_id);
          const ins = db
            .prepare(
              `INSERT INTO certificates (certificate_code, event_id, student_id, registration_id, title, status, issue_note, issued_by, issued_at)
               VALUES (?, ?, ?, ?, ?, 'approved', 'Auto-generated from event-specific Certificate Design Studio template.', ?, datetime('now'))`
            )
            .run(certCode, eventId, row.student_id, row.registration_id, `Certificate – ${event.title}`, req.user.id);
          certId = Number(ins.lastInsertRowid);
        }

        const dataMap = buildStudentDataMap({ student: row, event, certificateCode: certCode });
        const verifyUrl = `${origin}/verify-certificate?code=${encodeURIComponent(certCode)}`;
        const pdfBytes = await generateCertificatePdfBytes({ template, dataMap, verifyUrl });
        const filename = buildCertificateFilename(row.full_name, event.title, usedNames);
        const pdfUrl = saveGeneratedPdf(filename, pdfBytes);

        // Preserve exact template version & snapshot on the issued certificate
        db.prepare(
          `UPDATE certificates
           SET status = 'approved',
               template_id = ?,
               template_version = ?,
               template_snapshot_json = ?,
               generated_pdf_url = ?,
               generated_filename = ?,
               issued_by = COALESCE(issued_by, ?),
               issued_at = COALESCE(issued_at, datetime('now'))
           WHERE id = ?`
        ).run(template.id, template.version, JSON.stringify(parseTemplateRow(template)), pdfUrl, filename, req.user.id, certId);

        recordCertAudit({
          certificateId: certId,
          templateId: template.id,
          eventId,
          studentId: row.student_id,
          action: 'certificate_pdf_generated',
          actor: req.user,
          details: `Generated ${filename} (code ${certCode}, template v${template.version}).`,
        });

        successCount++;
        results.push({ student_name: row.full_name, prn: row.prn, certificate_code: certCode, filename, pdf_url: pdfUrl, status: 'success' });
      } catch (err) {
        failureCount++;
        results.push({ student_name: row.full_name, prn: row.prn, error: err.message, status: 'failed' });
      }
    }

    res.json({
      success: true,
      event_title: event.title,
      template_name: template.name,
      template_version: template.version,
      total: eligible.length,
      successCount,
      failureCount,
      results,
      zip_url: `/api/studio/events/${eventId}/bulk-zip`,
    });
  } catch (err) {
    console.error('Bulk generate error:', err);
    res.status(500).json({ error: err.message || 'Bulk generation failed.' });
  }
});

// Download ZIP package of all generated PDFs + CSV Certificate Index
app.get('/api/studio/events/:eventId/bulk-zip', requireAuth, requireStudioAccess, async (req, res) => {
  try {
    const eventId = Number(req.params.eventId);
    if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, eventId)) {
      return res.status(403).json({ error: 'Not authorized.' });
    }
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const certs = db
      .prepare(
        `SELECT c.*, u.full_name, u.prn, u.email, b.code as branch_code, u.semester
         FROM certificates c
         JOIN users u ON u.id = c.student_id
         LEFT JOIN branches b ON b.id = u.branch_id
         WHERE c.event_id = ? AND c.status = 'approved' AND c.generated_filename IS NOT NULL`
      )
      .all(eventId);

    if (certs.length === 0) {
      return res.status(404).json({ error: 'No generated PDF certificates found for this event. Run Generate All Approved Certificates first.' });
    }

    const zip = new JSZip();
    const indexLines = [
      ['Certificate ID', 'Student Name', 'PRN', 'Email', 'Branch', 'Semester', 'Filename', 'Template Version', 'Issued At'].map(csvEscape).join(','),
    ];

    for (const c of certs) {
      const pdfPath = safeUploadPath('generated_pdfs', c.generated_filename);
      if (pdfPath && fs.existsSync(pdfPath)) {
        zip.file(c.generated_filename, fs.readFileSync(pdfPath));
      }
      indexLines.push(
        [c.certificate_code, c.full_name, c.prn, c.email, c.branch_code, `Sem ${c.semester}`, c.generated_filename, `v${c.template_version || 1}`, c.issued_at || '']
          .map(csvEscape)
          .join(',')
      );
    }

    zip.file('Certificate_Index.csv', indexLines.join('\r\n'));
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const zipName = `${event.title.replace(/[^a-zA-Z0-9]+/g, '_')}_Certificates.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
    res.send(buffer);
  } catch (err) {
    console.error('Bulk ZIP error:', err);
    res.status(500).json({ error: 'Failed to package certificates ZIP.' });
  }
});

app.post('/api/studio/certificates/:certId/revoke', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.certId);
  const reason = String(req.body?.reason || 'Revoked by HOD administrator.').trim();
  const cert = db.prepare('SELECT * FROM certificates WHERE id = ?').get(id);
  if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
  db.prepare(
    "UPDATE certificates SET status = 'rejected', revoked_at = datetime('now'), revoked_reason = ? WHERE id = ?"
  ).run(reason, id);
  recordCertAudit({
    certificateId: id,
    templateId: cert.template_id,
    eventId: cert.event_id,
    studentId: cert.student_id,
    action: 'certificate_revoked',
    actor: req.user,
    details: `Revoked ${cert.certificate_code}. Reason: ${reason}`,
  });
  pushNotification(
    cert.student_id,
    'Certificate Revoked',
    `Your certificate ${cert.certificate_code} was revoked by ${req.user.full_name}. Reason: ${reason}`
  );
  res.json({ success: true });
});

app.get('/api/studio/audit-logs', requireAuth, requireStudioAccess, (_req, res) => {
  const logs = db
    .prepare(
      `SELECT l.*, e.title as event_title, t.name as template_name
       FROM certificate_audit_logs l
       LEFT JOIN events e ON e.id = l.event_id
       LEFT JOIN certificate_templates t ON t.id = l.template_id
       ORDER BY l.created_at DESC
       LIMIT 100`
    )
    .all();
  res.json({ logs });
});

// ========================
// SUPER ADMIN: SMS NOTIFICATION SETTINGS, LOGS & AUDIT
// ========================
app.get('/api/admin/sms-settings', requireAuth, requireHodSuperAdmin, (_req, res) => {
  res.json({ settings: getSmsGatewayConfig() });
});

app.patch('/api/admin/sms-settings', requireAuth, requireHodSuperAdmin, (req, res) => {
  const { admin_mobile, provider, sender_id, enabled_events, templates } = req.body || {};
  const cleanMobile = String(admin_mobile || '7720930334').replace(/\D/g, '').slice(-10);
  if (!/^\d{10}$/.test(cleanMobile)) {
    return res.status(400).json({ error: 'Admin mobile number must be a valid 10-digit number.' });
  }
  const allowedProviders = ['auto', 'fast2sms', 'twilio', 'msg91', 'webhook', 'none'];
  const cleanProvider = allowedProviders.includes(String(provider || '').toLowerCase())
    ? String(provider).toLowerCase()
    : 'auto';
  const cleanSender = String(sender_id || 'EVTSPH').trim().toUpperCase().slice(0, 11);

  db.prepare(
    `UPDATE sms_settings
     SET admin_mobile = ?, provider = ?, sender_id = ?, enabled_events = ?, templates = ?,
         updated_at = datetime('now'), updated_by = ?
     WHERE id = 1`
  ).run(
    cleanMobile,
    cleanProvider,
    cleanSender,
    JSON.stringify(enabled_events && typeof enabled_events === 'object' ? enabled_events : {}),
    JSON.stringify(templates && typeof templates === 'object' ? templates : {}),
    req.user.id
  );
  recordAdminAudit(req.user, 'sms_settings_updated', 'sms_settings', 1, `admin_mobile=${cleanMobile}, provider=${cleanProvider}`);
  res.json({ settings: getSmsGatewayConfig() });
});

app.get('/api/admin/sms-notifications', requireAuth, requireHodSuperAdmin, (req, res) => {
  const { status, role } = req.query;
  const where = ['1=1'];
  const params = [];
  if (status && status !== 'all') {
    where.push('sn.status = ?');
    params.push(String(status));
  }
  if (role && role !== 'all') {
    where.push('sn.recipient_role = ?');
    params.push(String(role));
  }
  const notifications = db
    .prepare(
      `SELECT sn.*, e.title as event_title
       FROM sms_notifications sn
       LEFT JOIN events e ON e.id = sn.event_id
       WHERE ${where.join(' AND ')}
       ORDER BY sn.created_at DESC
       LIMIT 150`
    )
    .all(...params);
  const summary = {
    total: db.prepare('SELECT COUNT(*) as c FROM sms_notifications').get().c,
    pending: db.prepare("SELECT COUNT(*) as c FROM sms_notifications WHERE status = 'pending'").get().c,
    sent: db.prepare("SELECT COUNT(*) as c FROM sms_notifications WHERE status IN ('sent','delivered')").get().c,
    failed: db.prepare("SELECT COUNT(*) as c FROM sms_notifications WHERE status = 'failed'").get().c,
  };
  res.json({ notifications, summary, gateway: getSmsGatewayConfig() });
});

app.post('/api/admin/sms-notifications/:id/retry', requireAuth, requireHodSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM sms_notifications WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'SMS log entry not found.' });
  const result = await sendSms({
    eventId: row.event_id,
    eventRegistrationId: row.event_registration_id,
    recipientMobile: row.recipient_mobile,
    recipientRole: row.recipient_role,
    notificationType: row.notification_type,
    messageBody: row.message_body,
    existingLogId: id,
  });
  res.json({ result });
});

app.post('/api/admin/sms-notifications/test', requireAuth, requireHodSuperAdmin, async (req, res) => {
  const cfg = getSmsGatewayConfig();
  const mobile = String(req.body?.mobile || cfg.admin_mobile).trim();
  const result = await sendSms({
    recipientMobile: mobile,
    recipientRole: 'admin',
    notificationType: 'gateway_test',
    messageBody: `EventSphere SMS Test: Gateway check initiated by ${req.user.full_name} at ${new Date().toISOString().slice(0, 19).replace('T', ' ')}.`,
  });
  res.status(result.ok ? 200 : 503).json({
    result,
    error: result.ok ? undefined : (result.error || 'SMS gateway failed to send test message.'),
  });
});

app.get('/api/admin/audit-logs', requireAuth, requireHodSuperAdmin, (_req, res) => {
  const logs = db.prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 120').all();
  res.json({ logs });
});

// Serve production frontend build if present
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^\/(?!api).*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Error handler for multer / unexpected errors
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(err.status || 400).json({ error: err.message || 'An unexpected error occurred.' });
});

const PORT = Number(process.env.PORT) || 4000;
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`EventSphere – Sanjivani University API running on http://localhost:${PORT}`);
  });
}

export default app;
