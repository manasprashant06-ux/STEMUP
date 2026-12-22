import { api } from './auth';

export interface HackathonSummary {
  id: string;
  booking_id: string;
  booking_code: string;
  event_name: string;
  description: string;
  organizer_name: string;
  organizer_email: string;
  organizer_phone: string;
  is_published: boolean;
  status: string;
  start_at: string;
  end_at: string;
  banner_url: string | null;
  theme_category: string;
  mode: 'online' | 'offline' | 'hybrid';
  venue_details: string | null;
  external_registration_url: string | null;
  registration_mode: 'internal' | 'external';
  min_team_size: number;
  max_team_size: number;
  max_teams: number;
  registration_deadline: string;
  prize_pool: string | null;
  rules_regulations: string | null;
  submission_deadline: string | null;
  results_published: boolean;
  timer_status: 'not_started' | 'running' | 'paused' | 'ended';
  registeredTeamsCount?: number;
  registered_teams_count?: number;
  totalParticipantsCount?: number;
  availableTeamSlots?: number;
  registrationOpen?: boolean;
  registrationClosedReason?: string | null;
}

export interface HackathonTimerSnapshot {
  status: 'not_started' | 'running' | 'paused' | 'ended';
  durationSeconds: number;
  startedAt: string | null;
  remainingSeconds: number;
  submissionDeadline: string | null;
  submissionDeadlineRemainingSeconds: number | null;
  serverNow: string;
}

export interface HackathonProblemStatement {
  id: string;
  title: string;
  category: string;
  description: string;
  pdf_url: string | null;
  pdf_filename: string | null;
  is_published: boolean;
  created_at: string;
}

export interface HackathonAnnouncement {
  id: string;
  title: string;
  message: string;
  priority: 'info' | 'schedule' | 'deadline' | 'urgent';
  created_at: string;
}

export interface HackathonResultItem {
  id: string;
  team_id: string | null;
  team_name: string;
  rank_label: string;
  rank_order: number;
  prize: string | null;
  project_summary: string | null;
}

export interface HackathonTeamMember {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: 'leader' | 'member';
}

export interface HackathonTeam {
  id: string;
  team_name: string;
  leader_name: string;
  leader_email: string;
  leader_phone: string;
  status: 'pending' | 'approved' | 'rejected' | 'removed';
  team_size: number;
  members: HackathonTeamMember[];
  created_at: string;
}

export interface HackathonDetailResponse {
  hackathon: HackathonSummary;
  timer: HackathonTimerSnapshot;
  problemStatements: HackathonProblemStatement[];
  announcements: HackathonAnnouncement[];
  results: HackathonResultItem[];
  myTeam: HackathonTeam | null;
  canManage: boolean;
}

export interface HackathonDashboardResponse extends HackathonDetailResponse {
  teams: HackathonTeam[];
}

export const HACKATHON_THEMES = [
  'AI/ML',
  'Web Development',
  'IoT',
  'Cybersecurity',
  'Blockchain',
  'FinTech',
  'HealthTech',
  'EdTech',
  'Climate & Sustainability',
  'Open Innovation',
];

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const hms = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return d > 0 ? `${d}d ${hms}` : hms;
}

export function formatEventDurationLabel(startAt: string, endAt: string): string {
  const hrs = Math.max(1, Math.round((new Date(endAt).getTime() - new Date(startAt).getTime()) / 3600000));
  if (hrs >= 24 && hrs % 24 === 0) {
    const days = hrs / 24;
    return `${hrs} hrs (${days} ${days === 1 ? 'day' : 'days'})`;
  }
  return `${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
}

export async function uploadHackathonFile(
  file: File,
  kind: 'banner' | 'problem_pdf',
): Promise<{ url: string; filename: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.readAsDataURL(file);
  });
  return api<{ url: string; filename: string }>('/hackathons/upload', {
    dataBase64: dataUrl,
    mimeType: file.type || (kind === 'problem_pdf' ? 'application/pdf' : 'image/png'),
    originalName: file.name,
    kind,
  });
}
