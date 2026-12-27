# EventSphere-Integrated-B.Tech-Event-Management-System.

**EventSphere – Integrated B.Tech Event Management System**  
Official Departmental Event Portal for:

**SANJIVANI UNIVERSITY**  
**COLLEGE OF ENGINEERING**  
**DEPARTMENT OF INTEGRATED B.TECH**

*Smart Event Registration, Attendance & Certification Portal.*

## Features

- **Official University Branding** using the official Sanjivani University logo (`public/branding/sanjivani-university-logo.png`), institutional headers, and footer: `© 2026 Sanjivani University – Integrated B.Tech. All Rights Reserved.`
- **Student Registration (11 Fields)** with unique `PRN Number` and `Sanjivani University Email` enforcement, fixed Department (`College of Engineering`) and Programme (`Integrated B.Tech`), and dynamic admin-configurable Branches (`CSE`, `AIML`, plus other branches).
- **Integrated B.Tech Student Portal** with profile photo upload, PRN/branch/semester/year details, registered & upcoming events, scannable **QR entry passes** (PNG download & print), attendance history, event participation photo uploads, approved certificates, and pending certificate approvals.
- **12 Official Event Categories**: Technical Events, Coding Competitions, Hackathons, AI & ML Workshops, Cybersecurity Events, Research & Innovation, Seminars and Guest Lectures, Cultural Events, Sports Events, Club Activities, Department Activities, and Industrial Visits.
- **Faculty & Admin Console** with event publishing, registration management, coordinator assignment, QR & manual attendance verification, participation photo review, event-specific certificate template & file uploads, bulk certificate issuance, club & branch management, and filterable department reports (CSV export & Print PDF).
- **Department-Based Analytics** powered by interactive charts: Total Integrated B.Tech students, CSE/AIML participation, Branch-wise registrations, Semester-wise participation, Event-wise attendance, Certificates issued, and Club statistics.
- **Public Certificate Verification** via unique certificate codes and embedded QR codes (`/verify-certificate`).

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router v7, Recharts, QRCode, Lucide Icons
- **Backend:** Express 5, Node built-in `node:sqlite` (`DatabaseSync`), Multer uploads, `crypto.scryptSync` password hashing, HMAC-SHA256 JWT tokens
- **Supabase Ready:** Environment configuration template (`.env.example`) and PostgreSQL schema + RLS migration (`supabase/migrations/0001_eventsphere_schema.sql`)

## Local Development

```bash
npm install
npm run dev
```

Or build and run the production bundle directly:

```bash
npm run build
npm start
```

Server runs at `http://localhost:4000` (Vite dev client runs at `http://localhost:5173` proxying `/api` to `:4000`).

## Pre-Seeded Demo Accounts

| Role | Email / PRN | Password |
| --- | --- | --- |
| Faculty Admin (HOD) | `hodibtech@sanjivani.edu.in` | `8010989708` |
| Event Coordinator | `coord.ibtech@sanjivani.edu.in` | `Coord@2026` |
| Student – CSE (Sem 4) | `aarav.patil@sanjivani.edu.in` / `SU24IBCSE001` | `Student@2026` |
| Student – AIML (Sem 4) | `diya.sharma@sanjivani.edu.in` / `SU24IBAIML014` | `Student@2026` |

## Supabase Setup

1. Copy `.env.example` to `.env.local` and configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. Run `supabase/migrations/0001_eventsphere_schema.sql` in your Supabase project's **SQL Editor** to create the PostgreSQL tables, indexes, and Row Level Security (RLS) policies.

---

© 2026 Sanjivani University – Integrated B.Tech. All Rights Reserved.
