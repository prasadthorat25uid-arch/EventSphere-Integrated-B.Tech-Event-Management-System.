import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.VERCEL ? path.join('/tmp', 'eventsphere-data') : path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'eventsphere.db');

export const EVENT_CATEGORIES = [
  'Technical Events',
  'Coding Competitions',
  'Hackathons',
  'AI & ML Workshops',
  'Cybersecurity Events',
  'Research & Innovation',
  'Seminars and Guest Lectures',
  'Cultural Events',
  'Sports Events',
  'Club Activities',
  'Department Activities',
  'Industrial Visits',
];

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      is_core INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      prn TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      mobile TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'College of Engineering',
      programme TEXT NOT NULL DEFAULT 'Integrated B.Tech',
      branch_id INTEGER REFERENCES branches(id),
      academic_year TEXT NOT NULL DEFAULT '2026-27',
      semester INTEGER NOT NULL DEFAULT 1,
      role TEXT NOT NULL CHECK(role IN ('student', 'coordinator', 'admin')) DEFAULT 'student',
      designation TEXT DEFAULT 'Student',
      password_hash TEXT NOT NULL,
      photo_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clubs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      faculty_advisor TEXT NOT NULL,
      student_lead TEXT NOT NULL,
      member_count INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      venue TEXT NOT NULL,
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      registration_deadline TEXT NOT NULL,
      max_participants INTEGER NOT NULL DEFAULT 100,
      club_id INTEGER REFERENCES clubs(id) ON DELETE SET NULL,
      eligible_branches TEXT NOT NULL DEFAULT '[]',
      eligible_semesters TEXT NOT NULL DEFAULT '[]',
      accent_color TEXT NOT NULL DEFAULT '#1B365D',
      certificate_template_url TEXT,
      certificate_signatory_name TEXT NOT NULL DEFAULT 'Sachin Babulal Jadhav',
      certificate_signatory_title TEXT NOT NULL DEFAULT 'Head of Department of Integrated Bachelor of Technology',
      status TEXT NOT NULL CHECK(status IN ('draft', 'published', 'completed', 'cancelled')) DEFAULT 'published',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_coordinators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assigned_role TEXT NOT NULL DEFAULT 'Event Coordinator',
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      qr_token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK(status IN ('registered', 'cancelled')) DEFAULT 'registered',
      attendance_status TEXT NOT NULL CHECK(attendance_status IN ('pending', 'present', 'absent')) DEFAULT 'pending',
      attendance_verified_at TEXT,
      attendance_verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      registered_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS participation_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      registration_id INTEGER REFERENCES registrations(id) ON DELETE SET NULL,
      image_url TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      certificate_code TEXT NOT NULL UNIQUE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
      file_url TEXT,
      issue_note TEXT NOT NULL DEFAULT '',
      issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      issued_at TEXT,
      requested_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      reset_type TEXT NOT NULL CHECK(reset_type IN ('one_time_link', 'temporary_password')),
      delivery_channel TEXT NOT NULL CHECK(delivery_channel IN ('email', 'mobile', 'both')) DEFAULT 'email',
      initiated_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      initiated_by_name TEXT NOT NULL,
      initiated_by_email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      invalidated_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS account_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      delivery_channel TEXT,
      initiated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      initiated_by_name TEXT NOT NULL,
      initiated_by_email TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'security',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mobile_otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      new_mobile TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS certificate_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
      orientation TEXT NOT NULL CHECK(orientation IN ('landscape', 'portrait')) DEFAULT 'landscape',
      page_size TEXT NOT NULL CHECK(page_size IN ('A4', 'CUSTOM')) DEFAULT 'A4',
      width_mm REAL NOT NULL DEFAULT 297,
      height_mm REAL NOT NULL DEFAULT 210,
      background_url TEXT,
      background_color TEXT NOT NULL DEFAULT '#FFFFFF',
      border_style TEXT NOT NULL DEFAULT 'double-navy',
      border_color TEXT NOT NULL DEFAULT '#1B365D',
      accent_color TEXT NOT NULL DEFAULT '#D97706',
      elements_json TEXT NOT NULL DEFAULT '[]',
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK(status IN ('draft', 'active', 'archived')) DEFAULT 'active',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS certificate_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      certificate_id INTEGER REFERENCES certificates(id) ON DELETE SET NULL,
      template_id INTEGER REFERENCES certificate_templates(id) ON DELETE SET NULL,
      event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
      student_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Section 14: Event-Wise Student Registration with Email OTP (No Permanent Student Accounts)
    CREATE TABLE IF NOT EXISTS event_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_code TEXT NOT NULL UNIQUE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      prn_number TEXT NOT NULL,
      email TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'College of Engineering',
      branch TEXT NOT NULL,
      academic_year TEXT NOT NULL DEFAULT '2026-27',
      qr_token TEXT NOT NULL UNIQUE,
      registration_status TEXT NOT NULL CHECK(registration_status IN ('confirmed', 'cancelled')) DEFAULT 'confirmed',
      attendance_status TEXT NOT NULL CHECK(attendance_status IN ('pending', 'present', 'absent')) DEFAULT 'pending',
      attendance_verified_at TEXT,
      attendance_verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, prn_number)
    );

    CREATE TABLE IF NOT EXISTS student_otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      prn_number TEXT NOT NULL,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN ('register', 'retrieve_pass')) DEFAULT 'register',
      payload_json TEXT NOT NULL DEFAULT '{}',
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_event_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_registration_id INTEGER NOT NULL REFERENCES event_registrations(id) ON DELETE CASCADE,
      session_token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      event_registration_id INTEGER NOT NULL REFERENCES event_registrations(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comments TEXT NOT NULL DEFAULT '',
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, event_registration_id)
    );
  `);

  // Safe idempotent migrations for existing SQLite databases
  const userCols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  const migrations = [
    ['mobile_verified', 'ALTER TABLE users ADD COLUMN mobile_verified INTEGER NOT NULL DEFAULT 1'],
    ['activation_status', "ALTER TABLE users ADD COLUMN activation_status TEXT NOT NULL DEFAULT 'active'"],
    ['must_change_password', 'ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0'],
    ['token_version', 'ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1'],
    ['last_login_at', 'ALTER TABLE users ADD COLUMN last_login_at TEXT'],
    ['last_password_change_at', 'ALTER TABLE users ADD COLUMN last_password_change_at TEXT'],
  ];
  for (const [col, sql] of migrations) {
    if (!userCols.has(col)) db.exec(sql);
  }
  db.exec(`UPDATE users SET last_password_change_at = created_at WHERE last_password_change_at IS NULL`);
  db.exec(`UPDATE users SET activation_status = CASE WHEN is_active = 1 THEN 'active' ELSE 'deactivated' END WHERE activation_status IS NULL OR activation_status = ''`);

  // Safe idempotent migrations for events table (Post-Event & Registration window)
  const eventCols = new Set(db.prepare('PRAGMA table_info(events)').all().map((c) => c.name));
  const eventMigrations = [
    ['registration_start_date', 'ALTER TABLE events ADD COLUMN registration_start_date TEXT'],
    ['attendance_finalized_at', 'ALTER TABLE events ADD COLUMN attendance_finalized_at TEXT'],
    ['attendance_finalized_by', 'ALTER TABLE events ADD COLUMN attendance_finalized_by INTEGER REFERENCES users(id) ON DELETE SET NULL'],
    ['department', "ALTER TABLE events ADD COLUMN department TEXT NOT NULL DEFAULT 'College of Engineering'"],
    ['banner_url', 'ALTER TABLE events ADD COLUMN banner_url TEXT'],
    ['poster_url', 'ALTER TABLE events ADD COLUMN poster_url TEXT'],
    ['poster_path', 'ALTER TABLE events ADD COLUMN poster_path TEXT'],
    ['lifecycle_status', "ALTER TABLE events ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'published'"],
    ['rules', "ALTER TABLE events ADD COLUMN rules TEXT NOT NULL DEFAULT ''"],
    ['coordinator_id', 'ALTER TABLE events ADD COLUMN coordinator_id INTEGER REFERENCES users(id) ON DELETE SET NULL'],
  ];
  for (const [col, sql] of eventMigrations) {
    if (!eventCols.has(col)) db.exec(sql);
  }
  db.exec(`UPDATE events SET lifecycle_status = status WHERE lifecycle_status IS NULL OR lifecycle_status = ''`);

  // Safe idempotent migrations for event_registrations SMS delivery tracking
  const erSmsCols = new Set(db.prepare('PRAGMA table_info(event_registrations)').all().map((c) => c.name));
  const erSmsMigrations = [
    ['pass_sms_status', "ALTER TABLE event_registrations ADD COLUMN pass_sms_status TEXT NOT NULL DEFAULT 'pending'"],
    ['pass_sms_attempts', 'ALTER TABLE event_registrations ADD COLUMN pass_sms_attempts INTEGER NOT NULL DEFAULT 0'],
    ['pass_sms_sent_at', 'ALTER TABLE event_registrations ADD COLUMN pass_sms_sent_at TEXT'],
    ['pass_sms_error', "ALTER TABLE event_registrations ADD COLUMN pass_sms_error TEXT NOT NULL DEFAULT ''"],
    ['participation_status', "ALTER TABLE event_registrations ADD COLUMN participation_status TEXT NOT NULL DEFAULT 'REGISTERED'"],
    ['whatsapp_pass_status', "ALTER TABLE event_registrations ADD COLUMN whatsapp_pass_status TEXT NOT NULL DEFAULT 'PASS_GENERATED'"],
    ['whatsapp_pass_sent_at', 'ALTER TABLE event_registrations ADD COLUMN whatsapp_pass_sent_at TEXT'],
    ['pass_pdf_url', 'ALTER TABLE event_registrations ADD COLUMN pass_pdf_url TEXT'],
    ['pass_qr_url', 'ALTER TABLE event_registrations ADD COLUMN pass_qr_url TEXT'],
  ];
  for (const [col, sql] of erSmsMigrations) {
    if (!erSmsCols.has(col)) db.exec(sql);
  }

  // Dedicated Event Passes & Manual WhatsApp Delivery Tracking
  db.exec(`
    CREATE TABLE IF NOT EXISTS event_passes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pass_id TEXT NOT NULL UNIQUE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      event_registration_id INTEGER NOT NULL UNIQUE REFERENCES event_registrations(id) ON DELETE CASCADE,
      qr_token TEXT NOT NULL UNIQUE,
      pdf_path TEXT NOT NULL DEFAULT '',
      pdf_url TEXT NOT NULL DEFAULT '',
      qr_path TEXT NOT NULL DEFAULT '',
      qr_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('ACTIVE', 'REVOKED')) DEFAULT 'ACTIVE',
      whatsapp_status TEXT NOT NULL CHECK(whatsapp_status IN ('PASS_GENERATED', 'WHATSAPP_READY', 'MANUALLY_SENT', 'DELIVERY_NOT_CONFIRMED')) DEFAULT 'WHATSAPP_READY',
      whatsapp_marked_sent_at TEXT,
      whatsapp_marked_sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      revoked_at TEXT,
      revoked_reason TEXT NOT NULL DEFAULT '',
      generated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // SMS Settings, SMS Delivery Logs, Login Rate Limiting & Admin Audit Logs
  db.exec(`
    CREATE TABLE IF NOT EXISTS sms_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      admin_mobile TEXT NOT NULL DEFAULT '7720930334',
      provider TEXT NOT NULL DEFAULT 'auto',
      sender_id TEXT NOT NULL DEFAULT 'EVTSPH',
      enabled_events TEXT NOT NULL DEFAULT '{"new_registration":true,"registration_decision":true,"pass_generated":true,"new_feedback":true,"feedback_decision":true,"certificate_generated":true,"sms_failure":true}',
      templates TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );
    INSERT OR IGNORE INTO sms_settings (id, admin_mobile) VALUES (1, '7720930334');

    CREATE TABLE IF NOT EXISTS sms_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
      event_registration_id INTEGER REFERENCES event_registrations(id) ON DELETE SET NULL,
      recipient_mobile TEXT NOT NULL,
      recipient_role TEXT NOT NULL CHECK(recipient_role IN ('student', 'admin')) DEFAULT 'student',
      notification_type TEXT NOT NULL,
      message_body TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'none',
      provider_message_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('pending', 'sent', 'delivered', 'failed')) DEFAULT 'pending',
      error_message TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 1,
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      identifier_key TEXT PRIMARY KEY,
      ip TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_feedback_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      feedback_id INTEGER NOT NULL,
      event_id INTEGER NOT NULL,
      event_registration_id INTEGER NOT NULL,
      rating INTEGER,
      what_learned TEXT,
      what_liked TEXT,
      suggestions TEXT,
      comments TEXT,
      photo_url TEXT,
      previous_status TEXT,
      review_note TEXT,
      archived_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS home_posters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      image_path TEXT NOT NULL DEFAULT '',
      cta_label TEXT NOT NULL DEFAULT 'Register Now',
      cta_link TEXT NOT NULL DEFAULT '/events',
      event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      hero_title TEXT NOT NULL DEFAULT 'EventSphere',
      hero_subtitle TEXT NOT NULL DEFAULT 'Integrated B.Tech Event Management System',
      hero_description TEXT NOT NULL DEFAULT 'Seamlessly register for department hackathons, AI/ML workshops, coding contests, and seminars with QR entry passes, verified attendance, and Sanjivani University certificates.',
      announcement_text TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT OR IGNORE INTO site_settings (id) VALUES (1);
  `);

  // Safe idempotent migrations for coordinator permissions
  const ecCols = new Set(db.prepare('PRAGMA table_info(event_coordinators)').all().map((c) => c.name));
  if (!ecCols.has('can_scan_attendance')) {
    db.exec('ALTER TABLE event_coordinators ADD COLUMN can_scan_attendance INTEGER NOT NULL DEFAULT 1');
  }
  if (!ecCols.has('can_manage_certs')) {
    db.exec('ALTER TABLE event_coordinators ADD COLUMN can_manage_certs INTEGER NOT NULL DEFAULT 0');
  }
  if (!ecCols.has('can_view_reports')) {
    db.exec('ALTER TABLE event_coordinators ADD COLUMN can_view_reports INTEGER NOT NULL DEFAULT 1');
  }

  // Manual Certificates & Delivery Tracking (replaces automatic generation!)
  db.exec(`
    CREATE TABLE IF NOT EXISTS manual_certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      event_registration_id INTEGER REFERENCES event_registrations(id) ON DELETE SET NULL,
      prn_number TEXT NOT NULL,
      student_name TEXT NOT NULL,
      email TEXT NOT NULL,
      file_url TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      approval_status TEXT NOT NULL CHECK(approval_status IN ('pending', 'approved', 'rejected')) DEFAULT 'approved',
      delivery_status TEXT NOT NULL CHECK(delivery_status IN ('pending', 'sent', 'failed')) DEFAULT 'pending',
      delivery_attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      delivered_at TEXT,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      uploaded_by_name TEXT NOT NULL DEFAULT '',
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, prn_number)
    );
  `);

  // Safe idempotent migrations for manual_certificates (WhatsApp Certificate Delivery)
  const mcCols = new Set(db.prepare('PRAGMA table_info(manual_certificates)').all().map((c) => c.name));
  const mcMigrations = [
    ['file_path', "ALTER TABLE manual_certificates ADD COLUMN file_path TEXT NOT NULL DEFAULT ''"],
    ['whatsapp_status', "ALTER TABLE manual_certificates ADD COLUMN whatsapp_status TEXT NOT NULL DEFAULT 'UPLOADED'"],
    ['whatsapp_marked_sent_at', 'ALTER TABLE manual_certificates ADD COLUMN whatsapp_marked_sent_at TEXT'],
    ['whatsapp_marked_sent_by', 'ALTER TABLE manual_certificates ADD COLUMN whatsapp_marked_sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL'],
    ['approved_at', 'ALTER TABLE manual_certificates ADD COLUMN approved_at TEXT'],
    ['approved_by', 'ALTER TABLE manual_certificates ADD COLUMN approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL'],
  ];
  for (const [col, sql] of mcMigrations) {
    if (!mcCols.has(col)) db.exec(sql);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS experience_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      event_registration_id INTEGER REFERENCES event_registrations(id) ON DELETE SET NULL,
      prn_number TEXT NOT NULL,
      student_name TEXT NOT NULL,
      email TEXT NOT NULL,
      feedback_text TEXT NOT NULL DEFAULT '',
      rating INTEGER CHECK(rating BETWEEN 1 AND 5),
      photo_url TEXT,
      status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected', 'resubmission_requested')) DEFAULT 'pending',
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_manual_certs_event ON manual_certificates(event_id);
    CREATE INDEX IF NOT EXISTS idx_manual_certs_prn ON manual_certificates(prn_number);
    CREATE INDEX IF NOT EXISTS idx_exp_sub_event ON experience_submissions(event_id);
  `);

  const erCols = new Set(db.prepare('PRAGMA table_info(event_registrations)').all().map((c) => c.name));
  const erMigrations = [
    ['approval_status', "ALTER TABLE event_registrations ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'pending_approval'"],
    ['pass_id', 'ALTER TABLE event_registrations ADD COLUMN pass_id TEXT'],
    ['pass_email_status', "ALTER TABLE event_registrations ADD COLUMN pass_email_status TEXT NOT NULL DEFAULT 'pending'"],
    ['pass_email_attempts', 'ALTER TABLE event_registrations ADD COLUMN pass_email_attempts INTEGER NOT NULL DEFAULT 0'],
    ['pass_email_sent_at', 'ALTER TABLE event_registrations ADD COLUMN pass_email_sent_at TEXT'],
    ['pass_email_error', "ALTER TABLE event_registrations ADD COLUMN pass_email_error TEXT NOT NULL DEFAULT ''"],
    ['reviewed_by', 'ALTER TABLE event_registrations ADD COLUMN reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL'],
    ['reviewed_at', 'ALTER TABLE event_registrations ADD COLUMN reviewed_at TEXT'],
    ['review_note', "ALTER TABLE event_registrations ADD COLUMN review_note TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, sql] of erMigrations) {
    if (!erCols.has(col)) db.exec(sql);
  }
  // Ensure existing seeded/confirmed records remain approved with a pass_id
  db.exec(`UPDATE event_registrations SET approval_status = 'approved' WHERE registration_status = 'confirmed' AND (approval_status IS NULL OR approval_status = 'pending_approval') AND pass_id IS NULL AND reviewed_at IS NULL AND id <= 88`);
  db.exec(`UPDATE event_registrations SET pass_id = 'PASS-' || registration_code WHERE approval_status = 'approved' AND pass_id IS NULL`);

  const fbCols = new Set(db.prepare('PRAGMA table_info(event_feedback)').all().map((c) => c.name));
  const fbMigrations = [
    ['what_learned', "ALTER TABLE event_feedback ADD COLUMN what_learned TEXT NOT NULL DEFAULT ''"],
    ['what_liked', "ALTER TABLE event_feedback ADD COLUMN what_liked TEXT NOT NULL DEFAULT ''"],
    ['suggestions', "ALTER TABLE event_feedback ADD COLUMN suggestions TEXT NOT NULL DEFAULT ''"],
    ['photo_url', 'ALTER TABLE event_feedback ADD COLUMN photo_url TEXT'],
    ['status', "ALTER TABLE event_feedback ADD COLUMN status TEXT NOT NULL DEFAULT 'pending_review'"],
    ['review_note', "ALTER TABLE event_feedback ADD COLUMN review_note TEXT NOT NULL DEFAULT ''"],
    ['reviewed_by', 'ALTER TABLE event_feedback ADD COLUMN reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL'],
    ['reviewed_at', 'ALTER TABLE event_feedback ADD COLUMN reviewed_at TEXT'],
    ['updated_at', "ALTER TABLE event_feedback ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, sql] of fbMigrations) {
    if (!fbCols.has(col)) db.exec(sql);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS email_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
      event_registration_id INTEGER REFERENCES event_registrations(id) ON DELETE CASCADE,
      prn_number TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      notification_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      attachment_url TEXT,
      status TEXT NOT NULL CHECK(status IN ('pending', 'sent', 'failed')) DEFAULT 'sent',
      attempts INTEGER NOT NULL DEFAULT 1,
      last_error TEXT NOT NULL DEFAULT '',
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS issued_certificates_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      certificate_code TEXT NOT NULL UNIQUE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      event_registration_id INTEGER NOT NULL UNIQUE REFERENCES event_registrations(id) ON DELETE CASCADE,
      prn_number TEXT NOT NULL,
      student_name TEXT NOT NULL,
      email TEXT NOT NULL,
      template_id INTEGER REFERENCES certificate_templates(id) ON DELETE SET NULL,
      pdf_url TEXT NOT NULL,
      filename TEXT NOT NULL,
      email_status TEXT NOT NULL CHECK(email_status IN ('pending', 'sent', 'failed')) DEFAULT 'pending',
      email_attempts INTEGER NOT NULL DEFAULT 0,
      email_sent_at TEXT,
      email_error TEXT NOT NULL DEFAULT '',
      issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      issued_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_er_pass_id_unique ON event_registrations(pass_id) WHERE pass_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_email_notif_reg ON email_notifications(event_registration_id);
    CREATE INDEX IF NOT EXISTS idx_issued_v2_event ON issued_certificates_v2(event_id);
    CREATE INDEX IF NOT EXISTS idx_issued_v2_prn ON issued_certificates_v2(prn_number);
  `);

  // Safe idempotent migrations for certificates table
  const certCols = new Set(db.prepare('PRAGMA table_info(certificates)').all().map((c) => c.name));
  const certMigrations = [
    ['template_id', 'ALTER TABLE certificates ADD COLUMN template_id INTEGER REFERENCES certificate_templates(id) ON DELETE SET NULL'],
    ['template_version', 'ALTER TABLE certificates ADD COLUMN template_version INTEGER'],
    ['template_snapshot_json', 'ALTER TABLE certificates ADD COLUMN template_snapshot_json TEXT'],
    ['generated_pdf_url', 'ALTER TABLE certificates ADD COLUMN generated_pdf_url TEXT'],
    ['generated_filename', 'ALTER TABLE certificates ADD COLUMN generated_filename TEXT'],
    ['revoked_at', 'ALTER TABLE certificates ADD COLUMN revoked_at TEXT'],
    ['revoked_reason', 'ALTER TABLE certificates ADD COLUMN revoked_reason TEXT'],
  ];
  for (const [col, sql] of certMigrations) {
    if (!certCols.has(col)) db.exec(sql);
  }

  // Indexes for audit / reset / studio lookups
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_pwd_reset_student ON password_reset_tokens(student_id);
    CREATE INDEX IF NOT EXISTS idx_audit_student ON account_audit_logs(student_id);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON student_notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_mobile_otp_student ON mobile_otp_verifications(student_id);
    CREATE INDEX IF NOT EXISTS idx_cert_tpl_event ON certificate_templates(event_id);
    CREATE INDEX IF NOT EXISTS idx_cert_audit_event ON certificate_audit_logs(event_id);
    CREATE INDEX IF NOT EXISTS idx_ev_reg_event_prn ON event_registrations(event_id, prn_number);
    CREATE INDEX IF NOT EXISTS idx_ev_reg_email ON event_registrations(email);
    CREATE INDEX IF NOT EXISTS idx_st_otp_lookup ON student_otp_verifications(event_id, email, prn_number);
    CREATE INDEX IF NOT EXISTS idx_st_sess_hash ON student_event_sessions(session_token_hash);
    CREATE INDEX IF NOT EXISTS idx_ev_fb_event ON event_feedback(event_id);
  `);

  const branchCount = db.prepare('SELECT COUNT(*) as c FROM branches').get().c;
  if (branchCount === 0) {
    seedDatabase();
  }
  const tplCount = db.prepare('SELECT COUNT(*) as c FROM certificate_templates').get().c;
  if (tplCount === 0) {
    seedCertificateTemplates();
  }
  const evRegCount = db.prepare('SELECT COUNT(*) as c FROM event_registrations').get().c;
  if (evRegCount === 0) {
    seedEventRegistrations();
  }
}

export function generateEventRegCode() {
  const count = db.prepare('SELECT COUNT(*) as c FROM event_registrations').get().c + 1;
  return `EVT-${String(count).padStart(3, '0')}`;
}

function seedEventRegistrations() {
  // Mirror existing student registrations into event_registrations so OTP pass retrieval works immediately for demo records
  const rows = db
    .prepare(
      `SELECT r.event_id, r.qr_token, r.attendance_status, r.attendance_verified_at, r.attendance_verified_by,
              u.full_name, u.prn, u.email, u.mobile, u.department, COALESCE(b.code, 'CSE') as branch_code, u.academic_year
       FROM registrations r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE r.status = 'registered'
       ORDER BY r.id ASC`
    )
    .all();

  const ins = db.prepare(`
    INSERT OR IGNORE INTO event_registrations (
      registration_code, event_id, full_name, prn_number, email, contact_number,
      department, branch, academic_year, qr_token, registration_status,
      attendance_status, attendance_verified_at, attendance_verified_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)
  `);

  let seq = 1;
  for (const r of rows) {
    const code = `EVT-${String(seq).padStart(3, '0')}`;
    ins.run(
      code,
      r.event_id,
      r.full_name,
      r.prn.toUpperCase(),
      r.email.toLowerCase(),
      r.mobile,
      r.department || 'College of Engineering',
      r.branch_code,
      r.academic_year || '2026-27',
      r.qr_token,
      r.attendance_status || 'pending',
      r.attendance_verified_at || null,
      r.attendance_verified_by || null
    );
    seq++;
  }
}

export function buildDefaultElements({ title, body, borderColor = '#1B365D', accentColor = '#D97706', badgeText = '' }) {
  return [
    {
      id: 'el-univ-logo',
      type: 'image',
      label: 'University Logo',
      src: '/branding/sanjivani-university-logo.png',
      x: 34, y: 6, w: 32, h: 12,
    },
    {
      id: 'el-dept',
      type: 'text',
      label: 'Department Header',
      content: 'COLLEGE OF ENGINEERING • {{DEPARTMENT}}',
      x: 10, y: 19.5, w: 80, h: 5,
      fontSize: 13, fontFamily: 'sans', fontWeight: 'bold',
      color: borderColor, align: 'center',
    },
    ...(badgeText
      ? [{
          id: 'el-badge',
          type: 'text',
          label: 'Edition Ribbon',
          content: badgeText,
          x: 25, y: 24.5, w: 50, h: 4,
          fontSize: 11, fontFamily: 'sans', fontWeight: 'bold',
          color: accentColor, align: 'center',
        }]
      : []),
    {
      id: 'el-title',
      type: 'text',
      label: 'Certificate Title',
      content: title,
      x: 10, y: 30, w: 80, h: 9,
      fontSize: 34, fontFamily: 'serif', fontWeight: 'bold',
      color: borderColor, align: 'center',
    },
    {
      id: 'el-subtitle',
      type: 'text',
      label: 'Presented To Label',
      content: 'THIS CERTIFICATE IS PROUDLY PRESENTED TO',
      x: 15, y: 40, w: 70, h: 4,
      fontSize: 11, fontFamily: 'sans', fontWeight: 'bold',
      color: '#64748B', align: 'center',
    },
    {
      id: 'el-student-name',
      type: 'text',
      label: 'Student Name',
      content: '{{STUDENT_NAME}}',
      x: 10, y: 44.5, w: 80, h: 8.5,
      fontSize: 30, fontFamily: 'serif', fontWeight: 'bold',
      color: '#0F172A', align: 'center',
    },
    {
      id: 'el-prn-branch',
      type: 'text',
      label: 'PRN & Branch Line',
      content: 'PRN: {{PRN_NUMBER}}  •  {{PROGRAMME}} ({{BRANCH}})',
      x: 10, y: 53.5, w: 80, h: 4.5,
      fontSize: 12, fontFamily: 'sans', fontWeight: 'bold',
      color: borderColor, align: 'center',
    },
    {
      id: 'el-desc',
      type: 'text',
      label: 'Certificate Description',
      content: body,
      x: 12, y: 60, w: 76, h: 12,
      fontSize: 13.5, fontFamily: 'sans', fontWeight: 'normal',
      color: '#334155', align: 'center',
    },
    {
      id: 'el-qr',
      type: 'qr',
      label: 'Verification QR Code',
      x: 8, y: 74, w: 11.5, h: 17,
    },
    {
      id: 'el-cert-meta',
      type: 'text',
      label: 'Certificate ID & Issue Date',
      content: 'Certificate ID: {{CERTIFICATE_ID}}\nIssued On: {{ISSUE_DATE}}',
      x: 20.5, y: 78.5, w: 30, h: 9,
      fontSize: 10, fontFamily: 'mono', fontWeight: 'normal',
      color: '#334155', align: 'left',
    },
    {
      id: 'el-sig-line',
      type: 'text',
      label: 'Signatory Line',
      content: '___________________________',
      x: 60, y: 78, w: 32, h: 4,
      fontSize: 12, fontFamily: 'sans', fontWeight: 'normal',
      color: '#94A3B8', align: 'center',
    },
    {
      id: 'el-signatory',
      type: 'text',
      label: 'Signatory Name & Designation',
      content: 'Sachin Babulal Jadhav\nHOD – Integrated B.Tech, {{UNIVERSITY_NAME}}',
      x: 56, y: 81.5, w: 38, h: 9,
      fontSize: 11, fontFamily: 'sans', fontWeight: 'bold',
      color: borderColor, align: 'center',
    },
  ];
}

function seedCertificateTemplates() {
  const hod = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  const hodId = hod?.id || null;
  const findEventId = (pattern) =>
    db.prepare('SELECT id FROM events WHERE title LIKE ? LIMIT 1').get(`%${pattern}%`)?.id || null;

  const insertTpl = db.prepare(`
    INSERT INTO certificate_templates (
      name, description, event_id, orientation, page_size, width_mm, height_mm,
      background_color, border_style, border_color, accent_color, elements_json, status, created_by, updated_by
    ) VALUES (?, ?, ?, 'landscape', 'A4', 297, 210, ?, ?, ?, ?, ?, 'active', ?, ?)
  `);

  insertTpl.run(
    'Official Technical Fest Design',
    'Standard Sanjivani University College of Engineering formal certificate template for technical exhibitions and coding events.',
    findEventId('TechExpo'),
    '#FFFFFF', 'double-navy', '#1B365D', '#D97706',
    JSON.stringify(buildDefaultElements({
      title: 'Certificate of Participation',
      badgeText: 'TECHNICAL EXCELLENCE EDITION',
      body: 'for actively participating in {{EVENT_NAME}}, held on {{EVENT_DATE}} at {{UNIVERSITY_NAME}}. This recognition celebrates technical innovation and engineering spirit within {{DEPARTMENT}}.',
      borderColor: '#1B365D', accentColor: '#D97706',
    })),
    hodId, hodId
  );

  insertTpl.run(
    'AI & ML Workshop Certificate Design',
    'Modern academic certificate crafted for Generative AI, Deep Learning, and LLM Engineering workshops.',
    findEventId('Generative AI'),
    '#F8FAFC', 'modern-accent', '#0F4C81', '#EA580C',
    JSON.stringify(buildDefaultElements({
      title: 'Certificate of Completion',
      badgeText: 'AI & ML WORKSHOP SERIES',
      body: 'for successfully completing the hands-on workshop on {{EVENT_NAME}}, conducted on {{EVENT_DATE}} by {{DEPARTMENT}}, {{UNIVERSITY_NAME}}.',
      borderColor: '#0F4C81', accentColor: '#EA580C',
    })),
    hodId, hodId
  );

  insertTpl.run(
    'SmartCampus Hackathon Design',
    'High-impact innovation certificate designed for Integrated B.Tech hackathons and prototype sprints.',
    findEventId('Hackathon'),
    '#FFFBEB', 'corner-gold', '#1B365D', '#B45309',
    JSON.stringify(buildDefaultElements({
      title: 'Hackathon Merit Certificate',
      badgeText: 'INNOVATION & BUILD SPRINT',
      body: 'in recognition of dedication, creativity, and teamwork demonstrated during {{EVENT_NAME}} held on {{EVENT_DATE}} at {{UNIVERSITY_NAME}}.',
      borderColor: '#1B365D', accentColor: '#B45309',
    })),
    hodId, hodId
  );

  insertTpl.run(
    'Cybersecurity Defense & CTF Design',
    'Dark-slate bordered security guild template tailored for Cybersecurity workshops and CTF arenas.',
    findEventId('Cyber Defense'),
    '#F8FAFC', 'solid-navy', '#0F172A', '#0284C7',
    JSON.stringify(buildDefaultElements({
      title: 'Certificate of Cyber Defense',
      badgeText: 'CYBERSECURITY & CTF ARENA',
      body: 'for demonstrating analytical rigor and defensive security skills in {{EVENT_NAME}}, organized by {{DEPARTMENT}}, {{UNIVERSITY_NAME}} on {{EVENT_DATE}}.',
      borderColor: '#0F172A', accentColor: '#0284C7',
    })),
    hodId, hodId
  );
}

export function generateQrToken(eventId, studentId) {
  const rand = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `SU-EV${eventId}-ST${studentId}-${rand}`;
}

export function generateCertCode(eventId, studentId) {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SU-IBTECH-2026-E${String(eventId).padStart(2, '0')}S${String(studentId).padStart(3, '0')}-${rand}`;
}

function seedDatabase() {
  // 1. Branches
  const insertBranch = db.prepare(
    'INSERT INTO branches (code, name, is_core, is_active) VALUES (?, ?, ?, ?)'
  );
  insertBranch.run('CSE', 'Computer Science and Engineering (CSE)', 1, 1);
  insertBranch.run('AIML', 'Artificial Intelligence and Machine Learning (AIML)', 1, 1);
  insertBranch.run('DS', 'Data Science (DS)', 0, 1);
  insertBranch.run('CYB', 'Cybersecurity & Digital Forensics', 0, 1);

  const getBranchId = (code) => db.prepare('SELECT id FROM branches WHERE code = ?').get(code).id;
  const cseId = getBranchId('CSE');
  const aimlId = getBranchId('AIML');
  const dsId = getBranchId('DS');
  const cybId = getBranchId('CYB');

  // 2. Users (admin, coordinator, 16 realistic Integrated B.Tech students)
  const insertUser = db.prepare(`
    INSERT INTO users (full_name, prn, email, mobile, department, programme, branch_id, academic_year, semester, role, designation, password_hash)
    VALUES (?, ?, ?, ?, 'College of Engineering', 'Integrated B.Tech', ?, ?, ?, ?, ?, ?)
  `);

  const adminHash = hashPassword(process.env.INITIAL_HOD_PASSWORD || crypto.randomBytes(24).toString('hex'));
  const coordHash = hashPassword(process.env.INITIAL_COORDINATOR_PASSWORD || crypto.randomBytes(24).toString('hex'));
  const studentHash = hashPassword(crypto.randomBytes(24).toString('hex'));

  const adminRes = insertUser.run(
    'Sachin Babulal Jadhav',
    'SUFAC001',
    'hodibtech@sanjivani.edu.in',
    '9823011001',
    cseId,
    '2026-27',
    0,
    'admin',
    'Head of Department of Integrated Bachelor of Technology, School of Engineering and Technology',
    adminHash
  );
  const adminId = Number(adminRes.lastInsertRowid);

  const coordRes = insertUser.run(
    'Prof. Sneha Deshmukh',
    'SUFAC012',
    'coord.ibtech@sanjivani.edu.in',
    '9823011012',
    aimlId,
    '2026-27',
    0,
    'coordinator',
    'Assistant Professor & Event Coordinator',
    coordHash
  );
  const coordId = Number(coordRes.lastInsertRowid);

  const studentsSeed = [
    ['Aarav Patil', 'SU24IBCSE001', 'aarav.patil@sanjivani.edu.in', '9876500101', cseId, '2026-27', 4],
    ['Diya Sharma', 'SU24IBAIML014', 'diya.sharma@sanjivani.edu.in', '9876500102', aimlId, '2026-27', 4],
    ['Rohan Joshi', 'SU24IBCSE008', 'rohan.joshi@sanjivani.edu.in', '9876500103', cseId, '2026-27', 4],
    ['Ananya Kulkarni', 'SU23IBAIML005', 'ananya.kulkarni@sanjivani.edu.in', '9876500104', aimlId, '2026-27', 6],
    ['Siddharth More', 'SU23IBCSE019', 'siddharth.more@sanjivani.edu.in', '9876500105', cseId, '2026-27', 6],
    ['Meera Nair', 'SU25IBAIML022', 'meera.nair@sanjivani.edu.in', '9876500106', aimlId, '2026-27', 2],
    ['Omkar Sawant', 'SU25IBCSE031', 'omkar.sawant@sanjivani.edu.in', '9876500107', cseId, '2026-27', 2],
    ['Ishita Verma', 'SU24IBDS004', 'ishita.verma@sanjivani.edu.in', '9876500108', dsId, '2026-27', 4],
    ['Pranav Shinde', 'SU23IBCYB009', 'pranav.shinde@sanjivani.edu.in', '9876500109', cybId, '2026-27', 6],
    ['Tanvi Gaikwad', 'SU22IBCSE011', 'tanvi.gaikwad@sanjivani.edu.in', '9876500110', cseId, '2026-27', 8],
    ['Vivaan Deshpande', 'SU22IBAIML003', 'vivaan.deshpande@sanjivani.edu.in', '9876500111', aimlId, '2026-27', 8],
    ['Kalyani Raut', 'SU25IBCSE045', 'kalyani.raut@sanjivani.edu.in', '9876500112', cseId, '2026-27', 2],
    ['Harshvardhan Kale', 'SU24IBAIML029', 'harshvardhan.kale@sanjivani.edu.in', '9876500113', aimlId, '2026-27', 4],
    ['Neha Bhosale', 'SU23IBDS012', 'neha.bhosale@sanjivani.edu.in', '9876500114', dsId, '2026-27', 6],
    ['Aditya Chavan', 'SU26IBCSE007', 'aditya.chavan@sanjivani.edu.in', '9876500115', cseId, '2026-27', 1],
    ['Riya Jadhav', 'SU26IBAIML011', 'riya.jadhav@sanjivani.edu.in', '9876500116', aimlId, '2026-27', 1],
  ];

  const studentIds = [];
  for (const s of studentsSeed) {
    const res = insertUser.run(s[0], s[1], s[2], s[3], s[4], s[5], s[6], 'student', 'Integrated B.Tech Student', studentHash);
    studentIds.push(Number(res.lastInsertRowid));
  }

  // 3. Clubs & Committees
  const insertClub = db.prepare(`
    INSERT INTO clubs (code, name, category, description, faculty_advisor, student_lead, member_count)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const clubsSeed = [
    ['SIBSA', "Sanjivani Integrated B.Tech Students' Association (SIBSA)", 'Department-Level Committee', 'Official apex student-led committee of the Department of Integrated B.Tech coordinating flagship technical, academic, cultural, and sports initiatives.', 'Sachin Babulal Jadhav', 'SIBSA President', 320],
    ['SU-COD', 'CodeForge Developers Club', 'Technical & Coding', 'Competitive programming, open-source sprints, and peer mentorship for Integrated B.Tech students.', 'Prof. Milind Pawar', 'Aarav Patil', 142],
    ['SU-AIML', 'NeuralNex AI & ML Society', 'Artificial Intelligence', 'Deep learning study jams, generative AI labs, and Kaggle research challenges.', 'Prof. Sneha Deshmukh', 'Diya Sharma', 128],
    ['SU-CYB', 'CyberShield Security Guild', 'Cybersecurity', 'Capture the Flag (CTF) teams, ethical hacking workshops, and network defense drills.', 'Prof. Vivek Gokhale', 'Pranav Shinde', 86],
    ['SU-RES', 'InnovateX Research & IP Cell', 'Research & Innovation', 'Undergraduate paper publishing, patent drafting clinics, and Smart India Hackathon readiness.', 'Sachin Babulal Jadhav', 'Ananya Kulkarni', 74],
    ['SU-CUL', 'Spandan Cultural & Arts Forum', 'Cultural & Sports', 'Annual fests, performing arts, photography, music, and student wellness initiatives.', 'Prof. Madhuri Joshi', 'Tanvi Gaikwad', 165],
    ['SU-SPT', 'Sanjivani Athletics Committee', 'Cultural & Sports', 'Inter-department cricket, football, badminton, and indoor sports championships.', 'Prof. Santosh Naik', 'Omkar Sawant', 110],
  ];
  const clubIds = [];
  for (const c of clubsSeed) {
    clubIds.push(Number(insertClub.run(...c).lastInsertRowid));
  }

  // 4. Events spanning all 12 required categories (upcoming + completed)
  const insertEvent = db.prepare(`
    INSERT INTO events (
      title, slug, category, description, venue, event_date, start_time, end_time,
      registration_deadline, max_participants, club_id, eligible_branches, eligible_semesters,
      accent_color, status, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const eventsSeed = [
    [
      'Sanjivani CodeSprint 2027',
      'sanjivani-codesprint-2027',
      'Coding Competitions',
      'Flagship 4-hour algorithmic programming contest testing data structures, dynamic programming, and graph theory across Integrated B.Tech batches.',
      'CS Computing Lab 1 & 2, Engineering Block A',
      '2027-01-18', '09:30', '13:30', '2027-01-16', 120, clubIds[0],
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]),
      '#1B365D', 'published', adminId,
    ],
    [
      'SmartCampus 36-Hour Hackathon',
      'smartcampus-36h-hackathon',
      'Hackathons',
      'Build AI-assisted campus sustainability, student mobility, and smart education solutions in teams of up to 4 with industry mentors.',
      'Central Innovation Arena, Sanjivani University',
      '2027-01-29', '09:00', '21:00', '2027-01-25', 160, clubIds[3],
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([2, 3, 4, 5, 6, 7, 8]),
      '#0F4C81', 'published', adminId,
    ],
    [
      'Generative AI & LLM Engineering Workshop',
      'generative-ai-llm-workshop',
      'AI & ML Workshops',
      'Hands-on lab covering RAG pipelines, vector embeddings, evaluation metrics, and safe enterprise deployment using modern Python toolchains.',
      'AIML Research Studio, Floor 3',
      '2027-02-05', '10:00', '16:00', '2027-02-03', 80, clubIds[1],
      JSON.stringify(['AIML', 'CSE', 'DS']), JSON.stringify([3, 4, 5, 6, 7, 8]),
      '#C2410C', 'published', adminId,
    ],
    [
      'Zero-Trust Cyber Defense & CTF Arena',
      'zero-trust-cyber-defense-ctf',
      'Cybersecurity Events',
      'Jeopardy-style Capture The Flag challenge with web exploitation, packet forensics, cryptography, and cloud IAM defense scenarios.',
      'Network Security Lab 4',
      '2027-02-12', '10:00', '17:00', '2027-02-10', 90, clubIds[2],
      JSON.stringify(['CSE', 'CYB', 'AIML']), JSON.stringify([2, 4, 6, 8]),
      '#1E293B', 'published', adminId,
    ],
    [
      'Industry Guest Lecture: Scaling Distributed Systems',
      'guest-lecture-distributed-systems',
      'Seminars and Guest Lectures',
      'Keynote session by Principal Systems Architects from Pune & Bengaluru covering fault-tolerant microservices and cloud observability.',
      'University Auditorium, Main Block',
      '2027-02-19', '11:00', '13:00', '2027-02-18', 250, null,
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]),
      '#1B365D', 'published', adminId,
    ],
    [
      'Industrial Visit: Persistent & InfoPark Pune',
      'industrial-visit-pune-2027',
      'Industrial Visits',
      'Full-day guided engineering exposure visit to cloud engineering pods, AI innovation labs, and career mentorship Q&A.',
      'Hinjawadi Phase II, Pune (Departure: Main Gate 06:00 AM)',
      '2027-02-26', '06:00', '20:00', '2027-02-20', 60, null,
      JSON.stringify(['CSE', 'AIML']), JSON.stringify([4, 6, 8]),
      '#0F766E', 'published', adminId,
    ],
    [
      'TechExpo 2026: Integrated B.Tech Project Showcase',
      'techexpo-2026-project-showcase',
      'Technical Events',
      'Annual exhibition of working prototypes, IoT systems, and software products developed by Integrated B.Tech cohorts.',
      'Engineering Atrium & Seminar Halls',
      '2026-11-14', '09:30', '16:30', '2026-11-10', 180, clubIds[0],
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]),
      '#1B365D', 'completed', adminId,
    ],
    [
      'Research Paper Writing & Patent Clinic',
      'research-paper-patent-clinic',
      'Research & Innovation',
      'Structured mentoring on IEEE paper formatting, literature review tooling, ethics, and Indian provisional patent filing.',
      'Seminar Hall B, College of Engineering',
      '2026-11-28', '10:00', '15:00', '2026-11-25', 100, clubIds[3],
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([4, 6, 8]),
      '#4338CA', 'completed', adminId,
    ],
    [
      'Spandan Cultural Evening & Talent Fest',
      'spandan-cultural-evening-2026',
      'Cultural Events',
      'Celebrating student music, drama, classical dance, photography exhibition, and literary recitals across College of Engineering.',
      'Open Air Amphitheatre, Sanjivani Campus',
      '2026-12-06', '16:00', '21:00', '2026-12-04', 300, clubIds[4],
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]),
      '#B45309', 'completed', adminId,
    ],
    [
      'Inter-Branch Badminton & Table Tennis Cup',
      'inter-branch-sports-cup-2026',
      'Sports Events',
      'Departmental indoor sports championship featuring singles and doubles brackets representing CSE, AIML, DS, and CYB.',
      'Sanjivani Indoor Sports Complex',
      '2026-12-12', '08:30', '17:30', '2026-12-10', 120, clubIds[5],
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]),
      '#15803D', 'completed', adminId,
    ],
    [
      'Git, Open Source & Club Induction Meet',
      'git-opensource-club-induction',
      'Club Activities',
      'Interactive CodeForge and NeuralNex onboarding session introducing pull requests, issue triage, and semester project tracks.',
      'Room 204, Integrated B.Tech Wing',
      '2026-10-18', '14:00', '16:30', '2026-10-17', 140, clubIds[0],
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([1, 2, 3, 4]),
      '#1D4ED8', 'completed', adminId,
    ],
    [
      'Integrated B.Tech Freshers Orientation & Honours Day',
      'ibtech-orientation-honours-day',
      'Department Activities',
      'Official department assembly welcoming new Integrated B.Tech scholars and recognizing academic excellence awards.',
      'University Auditorium, Main Block',
      '2026-09-12', '09:30', '13:00', '2026-09-10', 280, null,
      JSON.stringify(['CSE', 'AIML', 'DS', 'CYB']), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]),
      '#1B365D', 'completed', adminId,
    ],
  ];

  const eventIds = [];
  for (const e of eventsSeed) {
    eventIds.push(Number(insertEvent.run(...e).lastInsertRowid));
  }

  // 5. Assign event coordinators (Prof. Sneha + student Aarav on CodeSprint)
  const insertCoord = db.prepare(
    'INSERT OR IGNORE INTO event_coordinators (event_id, user_id, assigned_role) VALUES (?, ?, ?)'
  );
  insertCoord.run(eventIds[0], coordId, 'Faculty Coordinator');
  insertCoord.run(eventIds[1], coordId, 'Faculty Coordinator');
  insertCoord.run(eventIds[2], coordId, 'Lead Workshop Coordinator');
  insertCoord.run(eventIds[3], coordId, 'Security Lab Coordinator');
  insertCoord.run(eventIds[6], coordId, 'Faculty Coordinator');
  insertCoord.run(eventIds[7], coordId, 'Faculty Coordinator');
  insertCoord.run(eventIds[0], studentIds[0], 'Student Event Lead');

  // 6. Registrations, attendance, and certificates for rich realistic analytics
  const insertReg = db.prepare(`
    INSERT INTO registrations (event_id, student_id, qr_token, status, attendance_status, attendance_verified_at, attendance_verified_by)
    VALUES (?, ?, ?, 'registered', ?, ?, ?)
  `);
  const insertCert = db.prepare(`
    INSERT INTO certificates (certificate_code, event_id, student_id, registration_id, title, status, issue_note, issued_by, issued_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const addReg = (evIdx, stIdx, attendance, certStatus = null) => {
    const evId = eventIds[evIdx];
    const stId = studentIds[stIdx];
    const verifiedAt = attendance !== 'pending' ? '2026-12-15 14:30:00' : null;
    const verifiedBy = attendance !== 'pending' ? coordId : null;
    const regRes = insertReg.run(evId, stId, generateQrToken(evId, stId), attendance, verifiedAt, verifiedBy);
    const regId = Number(regRes.lastInsertRowid);
    if (certStatus) {
      const evTitle = eventsSeed[evIdx][0];
      insertCert.run(
        generateCertCode(evId, stId),
        evId,
        stId,
        regId,
        `Certificate of Participation – ${evTitle}`,
        certStatus,
        certStatus === 'approved' ? 'Verified attendance and approved by HOD – Integrated B.Tech.' : 'Awaiting faculty verification.',
        certStatus === 'approved' ? adminId : null,
        certStatus === 'approved' ? '2026-12-20 11:00:00' : null
      );
    }
  };

  // Aarav (studentIds[0], CSE Sem 4) — rich showcase
  addReg(0, 0, 'pending'); // Upcoming CodeSprint (has QR pass!)
  addReg(1, 0, 'pending'); // Upcoming Hackathon (has QR pass!)
  addReg(2, 0, 'pending'); // Upcoming AI/ML Workshop
  addReg(6, 0, 'present', 'approved'); // TechExpo — Approved Certificate
  addReg(7, 0, 'present', 'pending');  // Research Clinic — Pending Certificate Approval
  addReg(10, 0, 'present', 'approved'); // Club Induction — Approved Certificate
  addReg(9, 0, 'absent');

  // Diya (studentIds[1], AIML Sem 4)
  addReg(1, 1, 'pending');
  addReg(2, 1, 'pending');
  addReg(4, 1, 'pending');
  addReg(6, 1, 'present', 'approved');
  addReg(7, 1, 'present', 'approved');
  addReg(8, 1, 'present', 'pending');

  // Other students across events for vibrant charts
  const batchRegistrations = [
    [0, 2, 'pending'], [0, 3, 'pending'], [0, 4, 'pending'], [0, 5, 'pending'], [0, 7, 'pending'], [0, 9, 'pending'], [0, 12, 'pending'],
    [1, 2, 'pending'], [1, 3, 'pending'], [1, 4, 'pending'], [1, 7, 'pending'], [1, 8, 'pending'], [1, 10, 'pending'], [1, 12, 'pending'],
    [2, 3, 'pending'], [2, 5, 'pending'], [2, 7, 'pending'], [2, 10, 'pending'], [2, 12, 'pending'], [2, 13, 'pending'],
    [3, 2, 'pending'], [3, 4, 'pending'], [3, 8, 'pending'], [3, 9, 'pending'],
    [4, 2, 'pending'], [4, 5, 'pending'], [4, 6, 'pending'], [4, 11, 'pending'], [4, 14, 'pending'], [4, 15, 'pending'],
    [5, 3, 'pending'], [5, 4, 'pending'], [5, 9, 'pending'], [5, 10, 'pending'],
    [6, 2, 'present', 'approved'], [6, 3, 'present', 'approved'], [6, 4, 'present', 'approved'], [6, 5, 'present', 'approved'], [6, 6, 'absent'], [6, 7, 'present', 'pending'], [6, 8, 'present', 'approved'], [6, 9, 'present', 'approved'], [6, 10, 'present', 'approved'], [6, 12, 'present', 'pending'],
    [7, 3, 'present', 'approved'], [7, 4, 'present', 'approved'], [7, 7, 'present', 'pending'], [7, 8, 'absent'], [7, 9, 'present', 'approved'], [7, 10, 'present', 'approved'], [7, 13, 'present', 'approved'],
    [8, 2, 'present', 'approved'], [8, 5, 'present', 'approved'], [8, 6, 'present', 'pending'], [8, 9, 'present', 'approved'], [8, 11, 'present', 'approved'], [8, 14, 'present'], [8, 15, 'present'],
    [9, 2, 'present', 'approved'], [9, 6, 'present', 'approved'], [9, 8, 'present', 'approved'], [9, 10, 'present'], [9, 11, 'absent'],
    [10, 2, 'present', 'approved'], [10, 5, 'present', 'approved'], [10, 6, 'present', 'approved'], [10, 11, 'present'], [10, 14, 'present'], [10, 15, 'present'],
    [11, 5, 'present', 'approved'], [11, 6, 'present', 'approved'], [11, 11, 'present', 'approved'], [11, 14, 'present', 'approved'], [11, 15, 'present', 'approved'],
  ];

  for (const row of batchRegistrations) {
    addReg(row[0], row[1], row[2], row[3] || null);
  }
}
