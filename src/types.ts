export interface Branch {
  id: number;
  code: string;
  name: string;
  is_core: number;
  is_active: number;
}

export interface Club {
  id: number;
  code: string;
  name: string;
  category: string;
  description: string;
  faculty_advisor: string;
  student_lead: string;
  member_count: number;
  is_active: number;
}

export interface User {
  id: number;
  full_name: string;
  prn: string;
  email: string;
  mobile: string;
  department: string;
  programme: string;
  branch_id: number;
  branch_code: string | null;
  branch_name: string | null;
  academic_year: string;
  semester: number;
  role: 'student' | 'coordinator' | 'admin';
  designation: string;
  photo_url: string | null;
  is_active: boolean;
  coordinated_events_count?: number;
  registrations_count?: number;
  certificates_count?: number;
  created_at?: string;
}

export interface Registration {
  id: number;
  event_id: number;
  student_id: number;
  qr_token: string;
  status: 'registered' | 'cancelled';
  attendance_status: 'pending' | 'present' | 'absent';
  attendance_verified_at: string | null;
  verified_by_name?: string | null;
  registered_at: string;
  event_title?: string;
  category?: string;
  venue?: string;
  event_date?: string;
  start_time?: string;
  end_time?: string;
  event_status?: string;
  accent_color?: string;
  club_name?: string | null;
  student_name?: string;
  full_name?: string;
  prn?: string;
  email?: string;
  mobile?: string;
  semester?: number;
  academic_year?: string;
  branch_code?: string;
  branch_name?: string;
  photo_url?: string | null;
  certificate_id?: number | null;
  certificate_status?: string | null;
  certificate_code?: string | null;
}

export interface EventCoordinator {
  id: number;
  user_id: number;
  assigned_role: string;
  full_name: string;
  email: string;
  role: string;
  designation: string;
}

export interface EventItem {
  id: number;
  title: string;
  slug: string;
  category: string;
  description: string;
  venue: string;
  event_date: string;
  start_time: string;
  end_time: string;
  registration_deadline: string;
  max_participants: number;
  club_id: number | null;
  club_name?: string | null;
  club_code?: string | null;
  eligible_branches: string[];
  eligible_semesters: number[];
  accent_color: string;
  certificate_template_url: string | null;
  certificate_signatory_name: string;
  certificate_signatory_title: string;
  status: 'draft' | 'published' | 'completed' | 'cancelled';
  registered_count?: number;
  attended_count?: number;
  my_registration?: Registration | null;
  my_qr_token?: string | null;
  coordinators?: EventCoordinator[];
  assigned_role?: string;
}

export interface ParticipationPhoto {
  id: number;
  event_id: number;
  student_id: number;
  image_url: string;
  caption: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  uploaded_at: string;
  event_title?: string;
  category?: string;
  event_date?: string;
  student_name?: string;
  prn?: string;
  semester?: number;
  branch_code?: string;
}

export interface Certificate {
  id: number;
  certificate_code: string;
  event_id: number;
  student_id: number;
  registration_id: number;
  title: string;
  status: 'pending' | 'approved' | 'rejected';
  file_url: string | null;
  issue_note: string;
  issued_by_name?: string | null;
  issued_at: string | null;
  requested_at: string;
  event_title?: string;
  event_category?: string;
  category?: string;
  event_date?: string;
  venue?: string;
  certificate_template_url?: string | null;
  certificate_signatory_name?: string;
  certificate_signatory_title?: string;
  student_name?: string;
  prn?: string;
  department?: string;
  programme?: string;
  semester?: number;
  academic_year?: string;
  branch_code?: string;
  branch_name?: string;
}

export interface MetaData {
  institution: {
    university: string;
    college: string;
    department: string;
    platform: string;
    tagline: string;
    fullName: string;
    footer: string;
    logoUrl: string;
  };
  categories: string[];
  academicYears: string[];
  semesters: number[];
  branches: Branch[];
  clubs: Club[];
  stats: {
    totalStudents: number;
    totalEvents: number;
    upcomingEvents: number;
    certificatesIssued: number;
    totalClubs: number;
  };
}
