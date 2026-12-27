import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Users, Award, CheckCircle2, Cpu, Sparkles, Clock, Image as ImageIcon } from 'lucide-react';
import { StatCard } from '../../components/Ui';

interface AnalyticsProps {
  analytics: any;
  onJump: (tab: string) => void;
}

export const AnalyticsPanel: React.FC<AnalyticsProps> = ({ analytics, onJump }) => {
  if (!analytics) return null;
  const { kpis, branchRegistrations, semesterParticipation, eventAttendance, clubStats } = analytics;

  return (
    <div className="space-y-6">
      {/* Complete 15 Real Supabase KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard label="Total Events" value={kpis.totalEvents} icon={<Cpu className="w-4 h-4" />} accent="navy" />
        <StatCard label="Published Events" value={kpis.publishedEventsCount ?? kpis.upcomingEventsCount ?? 0} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
        <StatCard label="Draft Events" value={kpis.draftEventsCount ?? 0} icon={<Clock className="w-4 h-4" />} accent="teal" />
        <StatCard label="Total Registrations" value={kpis.totalRegistrations} icon={<Users className="w-4 h-4" />} accent="indigo" />
        <StatCard label="Pending Approvals" value={kpis.pendingApprovalsCount ?? 0} icon={<Clock className="w-4 h-4" />} accent="gold" />
        <StatCard label="Approved Regs" value={kpis.approvedRegistrationsCount ?? 0} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
        <StatCard label="Rejected Regs" value={kpis.rejectedRegistrationsCount ?? 0} icon={<Users className="w-4 h-4" />} accent="rose" />
        <StatCard label="Passes Generated" value={kpis.passesGeneratedCount ?? 0} icon={<Sparkles className="w-4 h-4" />} accent="navy" />
        <StatCard label="Attendance Present" value={kpis.totalPresent} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
        <StatCard label="Attendance Absent" value={kpis.totalAbsent ?? 0} icon={<Users className="w-4 h-4" />} accent="rose" />
        <StatCard label="Feedback Pending" value={kpis.pendingFeedback ?? 0} icon={<Clock className="w-4 h-4" />} accent="gold" />
        <StatCard label="Feedback Approved" value={kpis.feedbackApprovedCount ?? 0} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
        <StatCard label="Successfully Completed" value={kpis.successfullyCompletedCount ?? 0} icon={<Award className="w-4 h-4" />} accent="indigo" />
        <StatCard label="Certificates Uploaded" value={kpis.manualCertsUploaded ?? 0} icon={<Award className="w-4 h-4" />} accent="navy" />
        <StatCard label="Certificates Sent" value={kpis.certificatesDelivered ?? 0} icon={<Sparkles className="w-4 h-4" />} accent="gold" />
      </div>

      {/* Action Alert Banner */}
      {(kpis.pendingCertificates > 0 || kpis.pendingPhotos > 0) && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-4 text-amber-900">
            {kpis.pendingCertificates > 0 && (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Clock className="w-4 h-4 text-amber-700" />
                {kpis.pendingCertificates} certificate approval(s) waiting
              </span>
            )}
            {kpis.pendingPhotos > 0 && (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ImageIcon className="w-4 h-4 text-amber-700" />
                {kpis.pendingPhotos} participation photo(s) waiting review
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {kpis.pendingCertificates > 0 && (
              <button onClick={() => onJump('certificates')} className="su-btn-accent text-xs py-1.5 px-3">
                Review Certificates
              </button>
            )}
            {kpis.pendingPhotos > 0 && (
              <button onClick={() => onJump('photos')} className="su-btn-secondary text-xs py-1.5 px-3">
                Review Photos
              </button>
            )}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Branch-wise event registrations */}
        <div className="su-card p-5">
          <h3 className="text-sm font-bold text-[#1B365D]">Branch-Wise Event Registrations</h3>
          <p className="text-xs text-slate-500 mb-4">Registrations vs verified attendance across Integrated B.Tech branches</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={branchRegistrations} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="branch_code" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="registrations" name="Registrations" fill="#1B365D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="attended" name="Attended" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Semester-wise participation */}
        <div className="su-card p-5">
          <h3 className="text-sm font-bold text-[#1B365D]">Semester-Wise Participation</h3>
          <p className="text-xs text-slate-500 mb-4">Event registrations and attendance grouped by current semester</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={semesterParticipation} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="registrations" name="Registrations" fill="#2B4C7E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="attended" name="Verified Present" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Event-wise attendance */}
        <div className="su-card p-5">
          <h3 className="text-sm font-bold text-[#1B365D]">Event-Wise Attendance</h3>
          <p className="text-xs text-slate-500 mb-4">Top events by registered participants and verified attendance</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={eventAttendance.slice(0, 7)} layout="vertical" margin={{ top: 5, right: 15, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                <YAxis dataKey="shortTitle" type="category" width={130} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="registered" name="Registered" fill="#1B365D" radius={[0, 4, 4, 0]} />
                <Bar dataKey="present" name="Present" fill="#059669" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Club participation statistics */}
        <div className="su-card p-5">
          <h3 className="text-sm font-bold text-[#1B365D]">Club Participation Statistics</h3>
          <p className="text-xs text-slate-500 mb-4">Registrations generated by Integrated B.Tech clubs & committees</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clubStats} margin={{ top: 5, right: 10, left: -15, bottom: 35 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="member_count" name="Members" fill="#6366F1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="registrations" name="Event Regs" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="su-card p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          Overall Attendance Rate:{' '}
          {kpis.totalRegistrations > 0
            ? `${Math.round((kpis.totalPresent / kpis.totalRegistrations) * 100)}%`
            : '0%'}{' '}
          ({kpis.totalPresent} verified / {kpis.totalRegistrations} total registrations across {kpis.totalEvents} events)
        </span>
        <button onClick={() => onJump('reports')} className="text-[#1B365D] font-bold hover:underline">
          Generate Department-Wise Report →
        </button>
      </div>
    </div>
  );
};
