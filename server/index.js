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
} from './db.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  extractToken,
} from './auth.js';
import {
  uploadProfilePhoto,
  uploadParticipationPhoto,
  uploadCertificateFile,
  uploadTemplateFile,
  safeUploadPath,
} from './uploads.js';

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

// Helper: sanitize user object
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
    created_at: row.created_at,
  };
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

// Auth middleware
function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  const payload = verifyToken(token);
  if (!payload?.sub) return res.status(401).json({ error: 'Invalid or expired session.' });
  const user = getUserById(payload.sub);
  if (!user || !user.is_active) {
    return res.status(401).json({ error: 'Account not found or deactivated.' });
  }
  req.user = user;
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
  const token = extractToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload?.sub) {
      const user = getUserById(payload.sub);
      if (user && user.is_active) req.user = user;
    }
  }
  next();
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
// PUBLIC META & LANDING
// ========================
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

// Public certificate verification
app.get('/api/certificates/verify/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const cert = db
    .prepare(
      `SELECT c.*, e.title as event_title, e.category as event_category, e.event_date, e.venue,
              e.certificate_signatory_name, e.certificate_signatory_title, e.certificate_template_url,
              u.full_name as student_name, u.prn, u.department, u.programme, u.academic_year, u.semester,
              b.name as branch_name, b.code as branch_code,
              iss.full_name as issued_by_name
       FROM certificates c
       JOIN events e ON e.id = c.event_id
       JOIN users u ON u.id = c.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN users iss ON iss.id = c.issued_by
       WHERE UPPER(c.certificate_code) = ? AND c.status = 'approved'`
    )
    .get(code);
  if (!cert) {
    return res.status(404).json({ error: 'No approved certificate found with this verification code.' });
  }
  res.json({ verified: true, certificate: cert });
});

// ========================
// AUTH ROUTES
// ========================
app.post('/api/auth/register', (req, res) => {
  try {
    const {
      full_name,
      prn,
      email,
      mobile,
      department = 'College of Engineering',
      programme = 'Integrated B.Tech',
      branch_id,
      academic_year,
      semester,
      password,
      confirm_password,
    } = req.body || {};

    if (!full_name?.trim()) return res.status(400).json({ error: 'Full Name is required.' });
    if (!prn?.trim()) return res.status(400).json({ error: 'PRN Number is required.' });
    if (!email?.trim()) return res.status(400).json({ error: 'Sanjivani University Email is required.' });
    if (!mobile?.trim() || !/^\d{10}$/.test(String(mobile).trim())) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    if (!branch_id) return res.status(400).json({ error: 'Branch selection is required.' });
    if (!academic_year?.trim()) return res.status(400).json({ error: 'Academic Year is required.' });
    const semNum = Number(semester);
    if (!semNum || semNum < 1 || semNum > 10) {
      return res.status(400).json({ error: 'Current Semester must be between 1 and 10.' });
    }
    if (!password || String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    if (password !== confirm_password) {
      return res.status(400).json({ error: 'Password and Confirm Password do not match.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPrn = String(prn).trim().toUpperCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    const branch = db.prepare('SELECT id FROM branches WHERE id = ? AND is_active = 1').get(Number(branch_id));
    if (!branch) return res.status(400).json({ error: 'Selected branch is not available.' });

    const existingPrn = db.prepare('SELECT id FROM users WHERE UPPER(prn) = ?').get(cleanPrn);
    if (existingPrn) {
      return res.status(409).json({ error: `PRN Number "${cleanPrn}" is already registered.` });
    }
    const existingEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (existingEmail) {
      return res.status(409).json({ error: `Email "${cleanEmail}" is already registered.` });
    }

    const result = db
      .prepare(
        `INSERT INTO users (full_name, prn, email, mobile, department, programme, branch_id, academic_year, semester, role, designation, password_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'student', 'Integrated B.Tech Student', ?)`
      )
      .run(
        full_name.trim(),
        cleanPrn,
        cleanEmail,
        String(mobile).trim(),
        department.trim() || 'College of Engineering',
        programme.trim() || 'Integrated B.Tech',
        Number(branch_id),
        academic_year.trim(),
        semNum,
        hashPassword(password)
      );

    const user = getUserById(Number(result.lastInsertRowid));
    const token = signToken({ sub: user.id, role: user.role });
    res.status(201).json({ token, user: formatUser(user) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'PRN Number or Email is already registered.' });
    }
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, email, password } = req.body || {};
  const loginKey = String(identifier || email || '').trim();
  if (!loginKey || !password) {
    return res.status(400).json({ error: 'University Email or PRN and password are required.' });
  }

  const user = db
    .prepare(
      `SELECT u.*, b.code as branch_code, b.name as branch_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE LOWER(u.email) = LOWER(?) OR UPPER(u.prn) = UPPER(?)`
    )
    .get(loginKey, loginKey);

  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials. Please check your email/PRN and password.' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'This account has been deactivated by the department administrator.' });
  }

  const token = signToken({ sub: user.id, role: user.role });
  const coordCount = db
    .prepare('SELECT COUNT(*) as c FROM event_coordinators WHERE user_id = ?')
    .get(user.id).c;
  res.json({
    token,
    user: { ...formatUser(user), coordinated_events_count: coordCount },
  });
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
app.get('/api/events', optionalAuth, (req, res) => {
  const { category, status, search, branch, club_id } = req.query;
  const where = [];
  const params = [];

  if (req.user?.role === 'admin' && status) {
    if (status !== 'all') {
      where.push('e.status = ?');
      params.push(status);
    }
  } else if (req.user?.role === 'admin' && !status) {
    // admin gets all by default
  } else {
    if (status && ['published', 'completed'].includes(status)) {
      where.push('e.status = ?');
      params.push(status);
    } else {
      where.push("e.status IN ('published', 'completed')");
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

  const sql = `
    SELECT e.*, c.name as club_name, c.code as club_code,
           (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'registered') as registered_count,
           (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.attendance_status = 'present') as attended_count
    FROM events e
    LEFT JOIN clubs c ON c.id = e.club_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY
      CASE e.status WHEN 'published' THEN 0 WHEN 'completed' THEN 1 WHEN 'draft' THEN 2 ELSE 3 END,
      e.event_date ASC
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
  res.json({ roster });
});

app.post('/api/attendance/verify-qr', requireAuth, (req, res) => {
  const qrToken = String(req.body?.qr_token || '').trim();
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

  if (!reg) {
    return res.status(404).json({ error: 'Invalid QR entry pass or cancelled registration.' });
  }
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, reg.event_id)) {
    return res.status(403).json({ error: 'You are not assigned as coordinator for this event.' });
  }

  db.prepare(
    `UPDATE registrations SET attendance_status = 'present', attendance_verified_at = datetime('now'), attendance_verified_by = ?
     WHERE id = ?`
  ).run(req.user.id, reg.id);

  res.json({
    verified: true,
    alreadyPresent: reg.attendance_status === 'present',
    record: {
      ...reg,
      attendance_status: 'present',
      verified_by: req.user.full_name,
    },
  });
});

app.patch('/api/attendance/:registrationId', requireAuth, (req, res) => {
  const regId = Number(req.params.registrationId);
  const { attendance_status } = req.body || {};
  if (!['present', 'absent', 'pending'].includes(attendance_status)) {
    return res.status(400).json({ error: 'Invalid attendance status.' });
  }
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  if (!reg) return res.status(404).json({ error: 'Registration not found.' });
  if (req.user.role !== 'admin' && !isCoordinatorForEvent(req.user.id, reg.event_id)) {
    return res.status(403).json({ error: 'Not authorized to verify attendance for this event.' });
  }
  db.prepare(
    `UPDATE registrations
     SET attendance_status = ?, attendance_verified_at = ?, attendance_verified_by = ?
     WHERE id = ?`
  ).run(
    attendance_status,
    attendance_status === 'pending' ? null : new Date().toISOString().slice(0, 19).replace('T', ' '),
    attendance_status === 'pending' ? null : req.user.id,
    regId
  );
  res.json({ success: true, attendance_status });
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
  const totalRegistrations = db.prepare("SELECT COUNT(*) as c FROM registrations WHERE status = 'registered'").get().c;
  const totalPresent = db.prepare("SELECT COUNT(*) as c FROM registrations WHERE attendance_status = 'present'").get().c;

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
      `SELECT e.id, e.title, e.category, e.status,
              COUNT(r.id) as registered,
              SUM(CASE WHEN r.attendance_status = 'present' THEN 1 ELSE 0 END) as present,
              SUM(CASE WHEN r.attendance_status = 'absent' THEN 1 ELSE 0 END) as absent
       FROM events e
       LEFT JOIN registrations r ON r.event_id = e.id AND r.status = 'registered'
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
      totalRegistrations,
      totalPresent,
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
    event_date,
    start_time,
    end_time,
    registration_deadline,
    max_participants,
    club_id,
    eligible_branches,
    eligible_semesters,
    accent_color,
    certificate_signatory_name,
    certificate_signatory_title,
    status = 'published',
  } = req.body || {};

  if (!title?.trim() || !category || !venue?.trim() || !event_date) {
    return res.status(400).json({ error: 'Title, category, venue, and event date are required.' });
  }
  const result = db
    .prepare(
      `INSERT INTO events (
        title, slug, category, description, venue, event_date, start_time, end_time,
        registration_deadline, max_participants, club_id, eligible_branches, eligible_semesters,
        accent_color, certificate_signatory_name, certificate_signatory_title, status, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title.trim(),
      slugify(title.trim()),
      category,
      (description || '').trim(),
      venue.trim(),
      event_date,
      start_time || '10:00',
      end_time || '13:00',
      registration_deadline || event_date,
      Math.max(1, Number(max_participants) || 100),
      club_id ? Number(club_id) : null,
      JSON.stringify(Array.isArray(eligible_branches) ? eligible_branches : []),
      JSON.stringify(Array.isArray(eligible_semesters) ? eligible_semesters : []),
      accent_color || '#1B365D',
      certificate_signatory_name?.trim() || 'Sachin Babulal Jadhav',
      certificate_signatory_title?.trim() || 'Head of Department of Integrated Bachelor of Technology',
      ['draft', 'published', 'completed', 'cancelled'].includes(status) ? status : 'published',
      req.user.id
    );
  const created = db.prepare('SELECT * FROM events WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ event: created });
});

app.patch('/api/admin/events/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Event not found.' });

  const b = req.body || {};
  db.prepare(
    `UPDATE events SET
      title = ?, category = ?, description = ?, venue = ?, event_date = ?, start_time = ?, end_time = ?,
      registration_deadline = ?, max_participants = ?, club_id = ?, eligible_branches = ?, eligible_semesters = ?,
      accent_color = ?, certificate_signatory_name = ?, certificate_signatory_title = ?, status = ?
     WHERE id = ?`
  ).run(
    b.title?.trim() ?? existing.title,
    b.category ?? existing.category,
    b.description?.trim() ?? existing.description,
    b.venue?.trim() ?? existing.venue,
    b.event_date ?? existing.event_date,
    b.start_time ?? existing.start_time,
    b.end_time ?? existing.end_time,
    b.registration_deadline ?? existing.registration_deadline,
    b.max_participants ? Math.max(1, Number(b.max_participants)) : existing.max_participants,
    b.club_id === '' || b.club_id === null ? null : b.club_id ? Number(b.club_id) : existing.club_id,
    Array.isArray(b.eligible_branches) ? JSON.stringify(b.eligible_branches) : existing.eligible_branches,
    Array.isArray(b.eligible_semesters) ? JSON.stringify(b.eligible_semesters) : existing.eligible_semesters,
    b.accent_color ?? existing.accent_color,
    b.certificate_signatory_name ?? existing.certificate_signatory_name,
    b.certificate_signatory_title ?? existing.certificate_signatory_title,
    ['draft', 'published', 'completed', 'cancelled'].includes(b.status) ? b.status : existing.status,
    id
  );
  res.json({ event: db.prepare('SELECT * FROM events WHERE id = ?').get(id) });
});

app.delete('/api/admin/events/:id', requireAuth, requireRole('admin'), (req, res) => {
  db.prepare('DELETE FROM events WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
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
  const { branch, semester, academic_year, category } = req.query;
  const where = ["r.status = 'registered'"];
  const params = [];
  if (branch && branch !== 'all') {
    where.push('b.code = ?');
    params.push(branch);
  }
  if (semester && semester !== 'all') {
    where.push('u.semester = ?');
    params.push(Number(semester));
  }
  if (academic_year && academic_year !== 'all') {
    where.push('u.academic_year = ?');
    params.push(academic_year);
  }
  if (category && category !== 'all') {
    where.push('e.category = ?');
    params.push(category);
  }

  const rows = db
    .prepare(
      `SELECT u.full_name, u.prn, u.email, b.code as branch_code, b.name as branch_name,
              u.academic_year, u.semester, e.title as event_title, e.category, e.event_date,
              e.venue, r.attendance_status, r.registered_at,
              COALESCE(cert.status, 'not_issued') as certificate_status,
              COALESCE(cert.certificate_code, '') as certificate_code
       FROM registrations r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       JOIN events e ON e.id = r.event_id
       LEFT JOIN certificates cert ON cert.event_id = r.event_id AND cert.student_id = r.student_id
       WHERE ${where.join(' AND ')}
       ORDER BY e.event_date DESC, b.code ASC, u.full_name ASC`
    )
    .all(...params);

  const summary = {
    totalRecords: rows.length,
    uniqueStudents: new Set(rows.map((r) => r.prn)).size,
    presentCount: rows.filter((r) => r.attendance_status === 'present').length,
    certificatesApproved: rows.filter((r) => r.certificate_status === 'approved').length,
  };

  if (req.query.format === 'csv') {
    const headers = [
      'Student Name', 'PRN', 'University Email', 'Branch', 'Academic Year', 'Semester',
      'Event Title', 'Category', 'Event Date', 'Venue', 'Attendance Status', 'Certificate Status', 'Certificate Code',
    ];
    const lines = [
      headers.map(csvEscape).join(','),
      ...rows.map((r) =>
        [
          r.full_name, r.prn, r.email, r.branch_name, r.academic_year, `Sem ${r.semester}`,
          r.event_title, r.category, r.event_date, r.venue, r.attendance_status, r.certificate_status, r.certificate_code,
        ]
          .map(csvEscape)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sanjivani-ibtech-eventsphere-report.csv"');
    return res.send(lines.join('\r\n'));
  }

  res.json({ summary, rows });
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
app.listen(PORT, () => {
  console.log(`EventSphere – Sanjivani University API running on http://localhost:${PORT}`);
});
