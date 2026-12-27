import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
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
  `);

  const branchCount = db.prepare('SELECT COUNT(*) as c FROM branches').get().c;
  if (branchCount === 0) {
    seedDatabase();
  }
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

  const adminHash = hashPassword('Admin@2026');
  const coordHash = hashPassword('Coord@2026');
  const studentHash = hashPassword('Student@2026');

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
