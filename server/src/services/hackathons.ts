import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { v4 as uuidv4 } from 'uuid';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { createNotification, writeAuditLog } from './audit.js';
import { assertSeatsAvailableInTx, expireStaleHolds, getSystemSettings } from './availability.js';
import { generateBookingCode, getBookingById } from './booking.js';

export function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR) return process.env.UPLOADS_DIR;
  if (/onedrive/i.test(process.cwd())) {
    return path.join(os.homedir(), '.stemup-booking', 'uploads');
  }
  return path.resolve(process.cwd(), 'data', 'uploads');
}

const ALLOWED_IMAGE_TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/png': {
    ext: '.png',
    magic: (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  'image/jpeg': {
    ext: '.jpg',
    magic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/webp': {
    ext: '.webp',
    magic: (b) =>
      b.length >= 12 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP',
  },
};

const ALLOWED_PDF_MAGIC = (b: Buffer) => b.length >= 5 && b.toString('ascii', 0, 5) === '%PDF-';

export function saveUploadedFile(params: {
  dataBase64: string;
  mimeType: string;
  originalName: string;
  kind: 'banner' | 'problem_pdf';
}): { url: string; filename: string; mimeType: string; size: number } {
  const cleanB64 = params.dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'Uploaded file is empty');
  }

  let ext = '';
  if (params.kind === 'banner') {
    if (buf.length > 4 * 1024 * 1024) {
      throw new AppError(400, 'FILE_TOO_LARGE', 'Banner image must be 4 MB or smaller');
    }
    const spec = ALLOWED_IMAGE_TYPES[params.mimeType];
    if (!spec || !spec.magic(buf)) {
      throw new AppError(400, 'INVALID_IMAGE', 'Only valid PNG, JPG, or WebP images are allowed');
    }
    ext = spec.ext;
  } else {
    if (buf.length > 8 * 1024 * 1024) {
      throw new AppError(400, 'FILE_TOO_LARGE', 'Problem statement PDF must be 8 MB or smaller');
    }
    if (params.mimeType !== 'application/pdf' || !ALLOWED_PDF_MAGIC(buf)) {
      throw new AppError(400, 'INVALID_PDF', 'Only valid PDF documents are allowed');
    }
    ext = '.pdf';
  }

  const uploadsDir = resolveUploadsDir();
  fs.mkdirSync(uploadsDir, { recursive: true });
  const storedName = `${uuidv4()}${ext}`;
  fs.writeFileSync(path.join(uploadsDir, storedName), buf);

  const safeOrig = path
    .basename(params.originalName || storedName)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 100);

  return {
    url: `/api/uploads/${storedName}`,
    filename: safeOrig || storedName,
    mimeType: params.mimeType,
    size: buf.length,
  };
}

export function computeTimerSnapshot(row: {
  timer_status: string;
  timer_duration_seconds: number | null;
  timer_started_at: string | null;
  timer_remaining_seconds: number | null;
  submission_deadline: string | null;
}, now = new Date()) {
  const nowMs = now.getTime();
  let remainingSeconds = row.timer_remaining_seconds ?? row.timer_duration_seconds ?? 0;
  let effectiveStatus = row.timer_status;

  if (row.timer_status === 'running' && row.timer_started_at) {
    const startedMs = new Date(row.timer_started_at).getTime();
    const base = row.timer_remaining_seconds ?? row.timer_duration_seconds ?? 0;
    const elapsedSec = Math.floor((nowMs - startedMs) / 1000);
    remainingSeconds = Math.max(0, base - elapsedSec);
    if (remainingSeconds === 0) {
      effectiveStatus = 'ended';
    }
  }

  const submissionDeadlineRemainingSeconds = row.submission_deadline
    ? Math.max(0, Math.floor((new Date(row.submission_deadline).getTime() - nowMs) / 1000))
    : null;

  return {
    status: effectiveStatus,
    durationSeconds: row.timer_duration_seconds ?? 0,
    startedAt: row.timer_started_at,
    remainingSeconds,
    submissionDeadline: row.submission_deadline,
    submissionDeadlineRemainingSeconds,
    serverNow: now.toISOString(),
  };
}

async function assertHackathonAccess(
  db: DbClient,
  hackathonId: string,
  userId: string,
  isAdmin: boolean
) {
  const res = await db.query<{ user_id: string; booking_code: string; event_name: string }>(
    `SELECT b.user_id, b.booking_code, ed.event_name
     FROM hackathon_details hd
     JOIN bookings b ON b.id = hd.booking_id
     JOIN event_details ed ON ed.booking_id = hd.booking_id
     WHERE hd.booking_id = $1`,
    [hackathonId]
  );
  if (res.rowCount === 0) {
    throw new AppError(404, 'HACKATHON_NOT_FOUND', 'Hackathon not found');
  }
  const owner = res.rows[0];
  if (!isAdmin && owner.user_id !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the hackathon organizer or an administrator can manage this hackathon');
  }
  return owner;
}

export interface CreateHackathonInput {
  userId: string;
  name: string;
  bannerUrl?: string | null;
  description: string;
  themeCategory: string;
  startAt: string;
  endAt: string;
  mode: 'online' | 'offline' | 'hybrid';
  venueDetails?: string;
  registrationMode: 'internal' | 'external';
  externalRegistrationUrl?: string;
  minTeamSize: number;
  maxTeamSize: number;
  maxTeams: number;
  registrationDeadline: string;
  prizePool?: string;
  rulesRegulations?: string;
  submissionDeadline?: string;
  organizerName: string;
  organizerPhone: string;
  organizerEmail: string;
  isPublished?: boolean;
  problemStatements?: Array<{
    title: string;
    category: string;
    description: string;
    pdfUrl?: string;
    pdfFilename?: string;
    isPublished?: boolean;
  }>;
}

export async function createHackathon(db: DbAdapter, params: CreateHackathonInput) {
  const startAt = new Date(params.startAt);
  const endAt = new Date(params.endAt);
  const regDeadline = new Date(params.registrationDeadline);

  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
    throw new AppError(400, 'INVALID_RANGE', 'End date/time must be after start date/time');
  }
  if (Number.isNaN(regDeadline.getTime())) {
    throw new AppError(400, 'INVALID_DEADLINE', 'Provide a valid registration deadline');
  }
  if (params.minTeamSize < 1 || params.maxTeamSize < params.minTeamSize) {
    throw new AppError(400, 'INVALID_TEAM_SIZE', 'Maximum team size must be >= minimum team size');
  }
  if (params.maxTeams < 1 || params.maxTeams > 500) {
    throw new AppError(400, 'INVALID_MAX_TEAMS', 'Maximum teams must be between 1 and 500');
  }
  if (params.registrationMode === 'external' && !params.externalRegistrationUrl?.trim()) {
    throw new AppError(400, 'EXTERNAL_URL_REQUIRED', 'Provide an external registration URL or switch to internal team registration');
  }

  const durationSeconds = Math.max(60, Math.round((endAt.getTime() - startAt.getTime()) / 1000));
  const durationHours = durationSeconds / 3600;
  if (durationHours > 168) {
    throw new AppError(400, 'MAX_DURATION_VIOLATION', 'Hackathon duration cannot exceed 7 days');
  }

  const submissionDeadline = params.submissionDeadline ? new Date(params.submissionDeadline) : endAt;
  if (Number.isNaN(submissionDeadline.getTime())) {
    throw new AppError(400, 'INVALID_SUBMISSION_DEADLINE', 'Invalid submission deadline');
  }

  return db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);
    const settings = await getSystemSettings(tx);
    const isOnline = params.mode === 'online';

    let assignedSeatIds: number[] = [];

    if (!isOnline) {
      // Check room availability for offline/hybrid hackathons hosted at STEMUP
      assignedSeatIds = await assertSeatsAvailableInTx(tx, {
        startAt,
        endAt,
        seatCount: 48,
        isFullRoom: true,
      });
    }

    const bookingId = uuidv4();
    const bookingCode = generateBookingCode();
    const expectedAudience = Math.min(48, Math.max(1, Math.min(params.maxTeams * params.maxTeamSize, 48)));

    await tx.query(
      `INSERT INTO bookings (
        id, booking_code, user_id, room_id, booking_type, is_full_room, seat_count,
        start_at, end_at, buffer_minutes, status, booking_status, approval_status, payment_status,
        room_subtotal_inr, total_price_inr, deposit_required_inr, purpose, qr_pass_code
      ) VALUES (
        $1, $2, $3, 1, 'weekend_event', $4, $5,
        $6, $7, $8, 'confirmed', 'upcoming', 'approved', 'paid',
        $9, $9, 0, $10, $11
      )`,
      [
        bookingId,
        bookingCode,
        params.userId,
        !isOnline,
        isOnline ? 1 : 48,
        startAt.toISOString(),
        endAt.toISOString(),
        isOnline ? 0 : settings.buffer_minutes,
        0,
        `Hackathon: ${params.name}`,
        `PASS-${bookingCode}`,
      ]
    );

    if (!isOnline) {
      for (const sid of assignedSeatIds) {
        await tx.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [bookingId, sid]);
      }
    }

    await tx.query(
      `INSERT INTO event_details (
        booking_id, event_name, category, description, organizer_name, organizer_phone, organizer_email,
        expected_audience, seating_requirements, technical_requirements, is_published, ticket_price_inr, public_capacity, event_type
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, $8, 'hackathon')`,
      [
        bookingId,
        params.name,
        params.themeCategory,
        params.description,
        params.organizerName,
        params.organizerPhone,
        params.organizerEmail,
        expectedAudience,
        isOnline ? 'Online event — no physical seating' : 'Full 48-seat hackathon floor layout',
        isOnline ? 'Remote / Online' : 'Power at every desk, Ethernet + Wi-Fi, Presentation display',
        params.isPublished !== false,
      ]
    );

    await tx.query(
      `INSERT INTO hackathon_details (
        booking_id, banner_url, theme_category, mode, venue_details, external_registration_url,
        registration_mode, min_team_size, max_team_size, max_teams, registration_deadline,
        prize_pool, rules_regulations, submission_deadline, timer_status,
        timer_duration_seconds, timer_remaining_seconds
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'not_started', $15, $15)`,
      [
        bookingId,
        params.bannerUrl ?? null,
        params.themeCategory,
        params.mode,
        params.venueDetails ?? (isOnline ? 'Online' : 'StemUp Jayanagar, Bengaluru'),
        params.externalRegistrationUrl?.trim() || null,
        params.registrationMode,
        params.minTeamSize,
        params.maxTeamSize,
        params.maxTeams,
        regDeadline.toISOString(),
        params.prizePool ?? null,
        params.rulesRegulations ?? null,
        submissionDeadline.toISOString(),
        durationSeconds,
      ]
    );

    if (params.problemStatements && params.problemStatements.length > 0) {
      for (const ps of params.problemStatements) {
        await tx.query(
          `INSERT INTO hackathon_problem_statements (
            id, hackathon_booking_id, title, category, description, pdf_url, pdf_filename, is_published
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            uuidv4(),
            bookingId,
            ps.title,
            ps.category,
            ps.description,
            ps.pdfUrl ?? null,
            ps.pdfFilename ?? null,
            Boolean(ps.isPublished),
          ]
        );
      }
    }

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      entityType: 'hackathon',
      entityId: bookingId,
      action: 'hackathon_created',
      newState: { name: params.name, mode: params.mode, maxTeams: params.maxTeams, registrationMode: params.registrationMode },
    });

    await createNotification(tx, {
      userId: params.userId,
      bookingId,
      audience: 'admin',
      title: `Hackathon Published: ${params.name}`,
      message: `Your hackathon (${bookingCode}) is live and ready to manage.`,
    });

    const booking = await getBookingById(tx, bookingId);
    const hd = await tx.query(`SELECT * FROM hackathon_details WHERE booking_id = $1`, [bookingId]);
    return { ...booking, hackathon: hd.rows[0] };
  });
}

export async function listPublishedHackathons(db: DbClient) {
  const res = await db.query<Record<string, unknown>>(
    `SELECT
       b.id, b.id AS booking_id, b.booking_code, b.start_at, b.end_at, b.status,
       ed.event_name, ed.description, ed.organizer_name, ed.organizer_email, ed.organizer_phone, ed.is_published,
       hd.banner_url, hd.theme_category, hd.mode, hd.venue_details, hd.external_registration_url,
       hd.registration_mode, hd.min_team_size, hd.max_team_size, hd.max_teams,
       hd.registration_deadline, hd.prize_pool, hd.results_published, hd.timer_status,
       (SELECT COUNT(*)::int FROM hackathon_teams ht WHERE ht.hackathon_booking_id = b.id AND ht.status IN ('pending', 'approved')) AS registered_teams_count
     FROM bookings b
     JOIN event_details ed ON ed.booking_id = b.id
     JOIN hackathon_details hd ON hd.booking_id = b.id
     WHERE ed.is_published = TRUE AND b.status = 'confirmed'
     ORDER BY b.start_at ASC`
  );
  return res.rows;
}

export async function listUserHackathonsAndTeams(db: DbClient, userId: string) {
  const hosted = await db.query<Record<string, unknown>>(
    `SELECT
       b.id, b.booking_code, b.start_at, b.end_at, b.status, b.approval_status, b.payment_status,
       ed.event_name, ed.is_published,
       hd.banner_url, hd.theme_category, hd.mode, hd.max_teams, hd.registration_deadline, hd.timer_status, hd.results_published,
       (SELECT COUNT(*)::int FROM hackathon_teams ht WHERE ht.hackathon_booking_id = b.id AND ht.status IN ('pending', 'approved')) AS registered_teams_count
     FROM bookings b
     JOIN event_details ed ON ed.booking_id = b.id
     JOIN hackathon_details hd ON hd.booking_id = b.id
     WHERE b.user_id = $1
     ORDER BY b.created_at DESC`,
    [userId]
  );

  const joined = await db.query<Record<string, unknown>>(
    `SELECT
       ht.id AS team_id, ht.hackathon_booking_id, ht.team_name, ht.status AS team_status, ht.created_at,
       ed.event_name, b.start_at, b.end_at, hd.theme_category, hd.mode,
       (SELECT COUNT(*)::int FROM hackathon_team_members htm WHERE htm.team_id = ht.id) AS team_size
     FROM hackathon_teams ht
     JOIN bookings b ON b.id = ht.hackathon_booking_id
     JOIN event_details ed ON ed.booking_id = b.id
     JOIN hackathon_details hd ON hd.booking_id = b.id
     WHERE ht.leader_user_id = $1
     ORDER BY ht.created_at DESC`,
    [userId]
  );

  return { hostedHackathons: hosted.rows, registeredTeams: joined.rows };
}

export async function getHackathonPublicDetail(
  db: DbClient,
  hackathonId: string,
  viewer?: { id: string; role: string } | null
) {
  await sweepHackathonTimers(db);
  const res = await db.query<Record<string, unknown>>(
    `SELECT
       b.id, b.booking_code, b.user_id AS organizer_user_id, b.start_at, b.end_at, b.status, b.approval_status,
       ed.event_name, ed.category, ed.description, ed.organizer_name, ed.organizer_phone, ed.organizer_email, ed.is_published,
       hd.*
     FROM hackathon_details hd
     JOIN bookings b ON b.id = hd.booking_id
     JOIN event_details ed ON ed.booking_id = hd.booking_id
     WHERE hd.booking_id = $1`,
    [hackathonId]
  );

  if (res.rowCount === 0) {
    throw new AppError(404, 'HACKATHON_NOT_FOUND', 'Hackathon not found');
  }
  const h = res.rows[0];
  const isOwnerOrAdmin =
    Boolean(viewer) && (viewer!.role === 'admin' || viewer!.id === String(h.organizer_user_id));

  if ((!h.is_published || h.status !== 'confirmed') && !isOwnerOrAdmin) {
    throw new AppError(404, 'HACKATHON_NOT_FOUND', 'This hackathon is not publicly available yet');
  }

  const teamStats = await db.query<{ team_count: number; participant_count: number }>(
    `SELECT
       COUNT(DISTINCT ht.id)::int AS team_count,
       COUNT(htm.id)::int AS participant_count
     FROM hackathon_teams ht
     LEFT JOIN hackathon_team_members htm ON htm.team_id = ht.id
     WHERE ht.hackathon_booking_id = $1 AND ht.status IN ('pending', 'approved')`,
    [hackathonId]
  );

  const problems = await db.query(
    `SELECT id, title, category, description, pdf_url, pdf_filename, is_published, created_at
     FROM hackathon_problem_statements
     WHERE hackathon_booking_id = $1 AND ($2::boolean = TRUE OR is_published = TRUE)
     ORDER BY created_at ASC`,
    [hackathonId, isOwnerOrAdmin]
  );

  const announcements = await db.query(
    `SELECT id, title, message, priority, created_at
     FROM hackathon_announcements
     WHERE hackathon_booking_id = $1
     ORDER BY created_at DESC`,
    [hackathonId]
  );

  const results =
    h.results_published || isOwnerOrAdmin
      ? await db.query(
          `SELECT id, team_id, team_name, rank_label, rank_order, prize, project_summary, created_at
           FROM hackathon_results
           WHERE hackathon_booking_id = $1
           ORDER BY rank_order ASC, created_at ASC`,
          [hackathonId]
        )
      : { rows: [] };

  let myTeam: Record<string, unknown> | null = null;
  if (viewer) {
    const myTeamRes = await db.query<Record<string, unknown>>(
      `SELECT ht.*,
         COALESCE(
           (SELECT json_agg(json_build_object('id', m.id, 'name', m.member_name, 'email', m.member_email, 'phone', m.member_phone, 'role', m.role))
            FROM hackathon_team_members m WHERE m.team_id = ht.id),
           '[]'::json
         ) AS members
       FROM hackathon_teams ht
       WHERE ht.hackathon_booking_id = $1 AND ht.leader_user_id = $2 AND ht.status <> 'removed'
       ORDER BY ht.created_at DESC LIMIT 1`,
      [hackathonId, viewer.id]
    );
    myTeam = myTeamRes.rows[0] ?? null;
  }

  const maxTeams = Number(h.max_teams);
  const registeredTeams = teamStats.rows[0]?.team_count ?? 0;
  const totalParticipants = teamStats.rows[0]?.participant_count ?? 0;
  const deadlinePassed = new Date(String(h.registration_deadline)).getTime() <= Date.now();
  const registrationOpen =
    h.status === 'confirmed' &&
    Boolean(h.is_published) &&
    !deadlinePassed &&
    (h.registration_mode === 'external' || registeredTeams < maxTeams);

  return {
    hackathon: {
      ...h,
      registeredTeamsCount: registeredTeams,
      totalParticipantsCount: totalParticipants,
      availableTeamSlots: Math.max(0, maxTeams - registeredTeams),
      registrationOpen,
      registrationClosedReason:
        h.status !== 'confirmed'
          ? 'Pending approval'
          : deadlinePassed
            ? 'Registration deadline passed'
            : h.registration_mode === 'internal' && registeredTeams >= maxTeams
              ? 'All team slots filled'
              : null,
    },
    timer: computeTimerSnapshot({
      timer_status: String(h.timer_status),
      timer_duration_seconds: h.timer_duration_seconds != null ? Number(h.timer_duration_seconds) : null,
      timer_started_at: h.timer_started_at ? String(h.timer_started_at) : null,
      timer_remaining_seconds: h.timer_remaining_seconds != null ? Number(h.timer_remaining_seconds) : null,
      submission_deadline: h.submission_deadline ? String(h.submission_deadline) : null,
    }),
    problemStatements: problems.rows,
    announcements: announcements.rows,
    results: results.rows,
    myTeam,
    canManage: isOwnerOrAdmin,
  };
}

export async function getHackathonDashboard(
  db: DbClient,
  hackathonId: string,
  userId: string,
  isAdmin: boolean
) {
  await assertHackathonAccess(db, hackathonId, userId, isAdmin);
  const detail = await getHackathonPublicDetail(db, hackathonId, { id: userId, role: isAdmin ? 'admin' : 'organizer' });

  const teamsRes = await db.query<Record<string, unknown>>(
    `SELECT ht.*,
       COALESCE(
         (SELECT json_agg(json_build_object('id', m.id, 'name', m.member_name, 'email', m.member_email, 'phone', m.member_phone, 'role', m.role) ORDER BY CASE WHEN m.role = 'leader' THEN 0 ELSE 1 END, m.created_at ASC)
          FROM hackathon_team_members m WHERE m.team_id = ht.id),
         '[]'::json
       ) AS members,
       (SELECT COUNT(*)::int FROM hackathon_team_members m WHERE m.team_id = ht.id) AS team_size
     FROM hackathon_teams ht
     WHERE ht.hackathon_booking_id = $1 AND ht.status <> 'removed'
     ORDER BY ht.created_at DESC`,
    [hackathonId]
  );

  return {
    ...detail,
    teams: teamsRes.rows,
  };
}

export async function registerHackathonTeam(
  db: DbAdapter,
  params: {
    hackathonId: string;
    userId: string | null;
    teamName: string;
    leaderName: string;
    leaderEmail: string;
    leaderPhone: string;
    members: Array<{ name: string; email: string; phone?: string }>;
  }
) {
  return db.withTransaction(async (tx) => {
    const hRes = await tx.query<{
      booking_id: string;
      event_name: string;
      status: string;
      is_published: boolean;
      registration_mode: string;
      min_team_size: number;
      max_team_size: number;
      max_teams: number;
      registration_deadline: string;
      organizer_user_id: string;
    }>(
      `SELECT hd.booking_id, ed.event_name, b.status, ed.is_published, hd.registration_mode,
              hd.min_team_size, hd.max_team_size, hd.max_teams, hd.registration_deadline,
              b.user_id AS organizer_user_id
       FROM hackathon_details hd
       JOIN bookings b ON b.id = hd.booking_id
       JOIN event_details ed ON ed.booking_id = hd.booking_id
       WHERE hd.booking_id = $1 FOR UPDATE`,
      [params.hackathonId]
    );

    if (hRes.rowCount === 0) {
      throw new AppError(404, 'HACKATHON_NOT_FOUND', 'Hackathon not found');
    }
    const h = hRes.rows[0];
    if (!h.is_published || h.status !== 'confirmed') {
      throw new AppError(400, 'REGISTRATION_NOT_OPEN', 'Hackathon is not open for registration yet');
    }
    if (h.registration_mode === 'external') {
      throw new AppError(400, 'EXTERNAL_REGISTRATION', 'This hackathon uses an external registration link');
    }
    if (new Date(h.registration_deadline).getTime() <= Date.now()) {
      throw new AppError(400, 'DEADLINE_PASSED', 'The registration deadline for this hackathon has passed');
    }

    // Count leader + additional members
    const cleanedMembers = params.members.filter((m) => m.name.trim().length > 0);
    const totalSize = 1 + cleanedMembers.length;
    if (totalSize < h.min_team_size || totalSize > h.max_team_size) {
      throw new AppError(
        400,
        'INVALID_TEAM_SIZE',
        `Team size must be between ${h.min_team_size} and ${h.max_team_size} members (including leader)`
      );
    }

    const cntRes = await tx.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM hackathon_teams
       WHERE hackathon_booking_id = $1 AND status IN ('pending', 'approved')`,
      [params.hackathonId]
    );
    if (cntRes.rows[0].cnt >= h.max_teams) {
      throw new AppError(409, 'MAX_TEAMS_REACHED', `Registration full: maximum of ${h.max_teams} teams reached`);
    }

    const dupRes = await tx.query(
      `SELECT id FROM hackathon_teams
       WHERE hackathon_booking_id = $1 AND LOWER(team_name) = LOWER($2) AND status NOT IN ('rejected', 'removed')`,
      [params.hackathonId, params.teamName.trim()]
    );
    if (dupRes.rowCount > 0) {
      throw new AppError(409, 'DUPLICATE_TEAM_NAME', 'A team with this name is already registered');
    }

    const teamId = uuidv4();
    await tx.query(
      `INSERT INTO hackathon_teams (
        id, hackathon_booking_id, team_name, leader_user_id, leader_name, leader_email, leader_phone, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
      [
        teamId,
        params.hackathonId,
        params.teamName.trim(),
        params.userId,
        params.leaderName.trim(),
        params.leaderEmail.trim(),
        params.leaderPhone.trim(),
      ]
    );

    await tx.query(
      `INSERT INTO hackathon_team_members (id, team_id, member_name, member_email, member_phone, role)
       VALUES ($1, $2, $3, $4, $5, 'leader')`,
      [uuidv4(), teamId, params.leaderName.trim(), params.leaderEmail.trim(), params.leaderPhone.trim()]
    );

    for (const m of cleanedMembers) {
      await tx.query(
        `INSERT INTO hackathon_team_members (id, team_id, member_name, member_email, member_phone, role)
         VALUES ($1, $2, $3, $4, $5, 'member')`,
        [uuidv4(), teamId, m.name.trim(), m.email.trim(), m.phone?.trim() || null]
      );
    }

    if (params.userId) {
      await createNotification(tx, {
        userId: params.userId,
        bookingId: params.hackathonId,
        title: `Team Registered: ${params.teamName.trim()}`,
        message: `Your team is registered for ${h.event_name} and awaiting organizer review.`,
      });
    }

    await createNotification(tx, {
      userId: h.organizer_user_id,
      bookingId: params.hackathonId,
      title: `New Team: ${params.teamName.trim()}`,
      message: `${params.leaderName.trim()} registered a team of ${totalSize} for ${h.event_name}.`,
    });

    return {
      teamId,
      teamName: params.teamName.trim(),
      status: 'pending',
      teamSize: totalSize,
    };
  });
}

export async function updateHackathonTeamStatus(
  db: DbAdapter,
  params: { hackathonId: string; teamId: string; status: 'approved' | 'rejected'; actorUserId: string; isAdmin: boolean }
) {
  const owner = await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const res = await db.query<{ id: string; team_name: string; leader_user_id: string | null }>(
    `UPDATE hackathon_teams
     SET status = $1, updated_at = NOW()
     WHERE id = $2 AND hackathon_booking_id = $3 AND status <> 'removed'
     RETURNING id, team_name, leader_user_id`,
    [params.status, params.teamId, params.hackathonId]
  );
  if (res.rowCount === 0) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
  const t = res.rows[0];
  if (t.leader_user_id) {
    await createNotification(db, {
      userId: t.leader_user_id,
      bookingId: params.hackathonId,
      title: `Team ${params.status === 'approved' ? 'Approved' : 'Rejected'}: ${t.team_name}`,
      message:
        params.status === 'approved'
          ? `Your team "${t.team_name}" is confirmed for ${owner.event_name}!`
          : `Your team "${t.team_name}" registration for ${owner.event_name} was rejected by the organizer.`,
    });
  }
  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    entityType: 'hackathon_team',
    entityId: t.id,
    action: `team_${params.status}`,
  });
  return { ok: true, id: t.id, status: params.status };
}

export async function removeHackathonTeam(
  db: DbAdapter,
  params: { hackathonId: string; teamId: string; actorUserId: string; isAdmin: boolean }
) {
  await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const res = await db.query<{ id: string }>(
    `UPDATE hackathon_teams SET status = 'removed', updated_at = NOW()
     WHERE id = $1 AND hackathon_booking_id = $2 RETURNING id`,
    [params.teamId, params.hackathonId]
  );
  if (res.rowCount === 0) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    entityType: 'hackathon_team',
    entityId: params.teamId,
    action: 'team_removed',
  });
  return { ok: true, id: params.teamId };
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  // Mitigate spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function exportHackathonTeamsCsv(
  db: DbClient,
  hackathonId: string,
  userId: string,
  isAdmin: boolean
): Promise<string> {
  const data = await getHackathonDashboard(db, hackathonId, userId, isAdmin);
  const lines = [
    ['Team Name', 'Status', 'Team Size', 'Leader Name', 'Leader Email', 'Leader Phone', 'Members', 'Registered At']
      .map(csvCell)
      .join(','),
  ];
  for (const t of data.teams) {
    const members = Array.isArray(t.members)
      ? (t.members as Array<{ name: string; email: string; role: string }>)
          .map((m) => `${m.name} (${m.email})`)
          .join('; ')
      : '';
    lines.push(
      [
        t.team_name,
        t.status,
        t.team_size,
        t.leader_name,
        t.leader_email,
        t.leader_phone,
        members,
        t.created_at,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

export async function addProblemStatement(
  db: DbAdapter,
  params: {
    hackathonId: string;
    actorUserId: string;
    isAdmin: boolean;
    title: string;
    category: string;
    description: string;
    pdfUrl?: string | null;
    pdfFilename?: string | null;
    isPublished?: boolean;
  }
) {
  await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const id = uuidv4();
  await db.query(
    `INSERT INTO hackathon_problem_statements (
      id, hackathon_booking_id, title, category, description, pdf_url, pdf_filename, is_published
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      params.hackathonId,
      params.title,
      params.category,
      params.description,
      params.pdfUrl ?? null,
      params.pdfFilename ?? null,
      Boolean(params.isPublished),
    ]
  );
  const created = await db.query(`SELECT * FROM hackathon_problem_statements WHERE id = $1`, [id]);
  return created.rows[0];
}

export async function updateProblemStatement(
  db: DbAdapter,
  params: {
    hackathonId: string;
    problemId: string;
    actorUserId: string;
    isAdmin: boolean;
    title?: string;
    category?: string;
    description?: string;
    pdfUrl?: string | null;
    pdfFilename?: string | null;
    isPublished?: boolean;
  }
) {
  await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const res = await db.query(
    `UPDATE hackathon_problem_statements
     SET title = COALESCE($1, title),
         category = COALESCE($2, category),
         description = COALESCE($3, description),
         pdf_url = COALESCE($4, pdf_url),
         pdf_filename = COALESCE($5, pdf_filename),
         is_published = COALESCE($6, is_published),
         updated_at = NOW()
     WHERE id = $7 AND hackathon_booking_id = $8
     RETURNING *`,
    [
      params.title ?? null,
      params.category ?? null,
      params.description ?? null,
      params.pdfUrl === undefined ? null : params.pdfUrl,
      params.pdfFilename === undefined ? null : params.pdfFilename,
      params.isPublished ?? null,
      params.problemId,
      params.hackathonId,
    ]
  );
  if (res.rowCount === 0) throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem statement not found');
  return res.rows[0];
}

export async function deleteProblemStatement(
  db: DbAdapter,
  params: { hackathonId: string; problemId: string; actorUserId: string; isAdmin: boolean }
) {
  await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const res = await db.query(
    `DELETE FROM hackathon_problem_statements WHERE id = $1 AND hackathon_booking_id = $2 RETURNING id`,
    [params.problemId, params.hackathonId]
  );
  if (res.rowCount === 0) throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem statement not found');
  return { ok: true, id: params.problemId };
}

export async function controlHackathonTimer(
  db: DbAdapter,
  params: {
    hackathonId: string;
    actorUserId: string;
    isAdmin: boolean;
    action: 'start' | 'pause' | 'resume' | 'reset' | 'configure';
    durationSeconds?: number;
    submissionDeadline?: string | null;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const curRes = await db.query<{
    timer_status: string;
    timer_duration_seconds: number | null;
    timer_started_at: string | null;
    timer_remaining_seconds: number | null;
    submission_deadline: string | null;
  }>(
    `SELECT timer_status, timer_duration_seconds, timer_started_at, timer_remaining_seconds, submission_deadline
     FROM hackathon_details WHERE booking_id = $1`,
    [params.hackathonId]
  );
  const cur = curRes.rows[0];
  const snap = computeTimerSnapshot(cur, now);

  if (params.action === 'start') {
    const dur = params.durationSeconds ?? (cur.timer_duration_seconds || 3600);
    await db.query(
      `UPDATE hackathon_details
       SET timer_status = 'running',
           timer_duration_seconds = $1,
           timer_remaining_seconds = $1,
           timer_started_at = $2,
           timer_warning_sent = FALSE,
           timer_ended_sent = FALSE,
           updated_at = NOW()
       WHERE booking_id = $3`,
      [dur, now.toISOString(), params.hackathonId]
    );
  } else if (params.action === 'pause') {
    if (cur.timer_status !== 'running') {
      throw new AppError(400, 'TIMER_NOT_RUNNING', 'Timer is not currently running');
    }
    await db.query(
      `UPDATE hackathon_details
       SET timer_status = 'paused',
           timer_remaining_seconds = $1,
           timer_started_at = NULL,
           updated_at = NOW()
       WHERE booking_id = $2`,
      [snap.remainingSeconds, params.hackathonId]
    );
  } else if (params.action === 'resume') {
    if (cur.timer_status !== 'paused') {
      throw new AppError(400, 'TIMER_NOT_PAUSED', 'Timer is not currently paused');
    }
    await db.query(
      `UPDATE hackathon_details
       SET timer_status = 'running',
           timer_started_at = $1,
           updated_at = NOW()
       WHERE booking_id = $2`,
      [now.toISOString(), params.hackathonId]
    );
  } else if (params.action === 'reset') {
    const dur = params.durationSeconds ?? (cur.timer_duration_seconds || 3600);
    await db.query(
      `UPDATE hackathon_details
       SET timer_status = 'not_started',
           timer_duration_seconds = $1,
           timer_remaining_seconds = $1,
           timer_started_at = NULL,
           timer_warning_sent = FALSE,
           timer_ended_sent = FALSE,
           updated_at = NOW()
       WHERE booking_id = $2`,
      [dur, params.hackathonId]
    );
  } else if (params.action === 'configure') {
    const dur = params.durationSeconds ?? cur.timer_duration_seconds;
    const deadlineIso =
      params.submissionDeadline === undefined
        ? cur.submission_deadline
        : params.submissionDeadline
          ? new Date(params.submissionDeadline).toISOString()
          : null;
    await db.query(
      `UPDATE hackathon_details
       SET timer_duration_seconds = COALESCE($1, timer_duration_seconds),
           timer_remaining_seconds = CASE WHEN timer_status = 'not_started' THEN COALESCE($1, timer_remaining_seconds) ELSE timer_remaining_seconds END,
           submission_deadline = $2,
           updated_at = NOW()
       WHERE booking_id = $3`,
      [dur ?? null, deadlineIso, params.hackathonId]
    );
  }

  const updated = await db.query<{
    timer_status: string;
    timer_duration_seconds: number | null;
    timer_started_at: string | null;
    timer_remaining_seconds: number | null;
    submission_deadline: string | null;
  }>(
    `SELECT timer_status, timer_duration_seconds, timer_started_at, timer_remaining_seconds, submission_deadline
     FROM hackathon_details WHERE booking_id = $1`,
    [params.hackathonId]
  );

  return { timer: computeTimerSnapshot(updated.rows[0], now) };
}

async function notifyRegisteredHackathonUsers(
  db: DbClient,
  hackathonId: string,
  title: string,
  message: string
) {
  const leaders = await db.query<{ leader_user_id: string }>(
    `SELECT DISTINCT leader_user_id FROM hackathon_teams
     WHERE hackathon_booking_id = $1 AND leader_user_id IS NOT NULL AND status IN ('pending', 'approved')`,
    [hackathonId]
  );
  for (const l of leaders.rows) {
    await createNotification(db, {
      userId: l.leader_user_id,
      bookingId: hackathonId,
      title,
      message,
    });
  }
}

export async function publishAnnouncement(
  db: DbAdapter,
  params: {
    hackathonId: string;
    actorUserId: string;
    isAdmin: boolean;
    title: string;
    message: string;
    priority: 'info' | 'schedule' | 'deadline' | 'urgent';
  }
) {
  const owner = await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const id = uuidv4();
  await db.query(
    `INSERT INTO hackathon_announcements (id, hackathon_booking_id, title, message, priority, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, params.hackathonId, params.title, params.message, params.priority, params.actorUserId]
  );
  await notifyRegisteredHackathonUsers(
    db,
    params.hackathonId,
    `[${owner.event_name}] ${params.title}`,
    params.message
  );
  const created = await db.query(`SELECT * FROM hackathon_announcements WHERE id = $1`, [id]);
  return created.rows[0];
}

export async function addHackathonResult(
  db: DbAdapter,
  params: {
    hackathonId: string;
    actorUserId: string;
    isAdmin: boolean;
    teamId?: string | null;
    teamName: string;
    rankLabel: string;
    rankOrder: number;
    prize?: string | null;
    projectSummary?: string | null;
  }
) {
  await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  const id = uuidv4();
  await db.query(
    `INSERT INTO hackathon_results (
      id, hackathon_booking_id, team_id, team_name, rank_label, rank_order, prize, project_summary
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      params.hackathonId,
      params.teamId ?? null,
      params.teamName,
      params.rankLabel,
      params.rankOrder,
      params.prize ?? null,
      params.projectSummary ?? null,
    ]
  );
  const created = await db.query(`SELECT * FROM hackathon_results WHERE id = $1`, [id]);
  return created.rows[0];
}

export async function deleteHackathonResult(
  db: DbAdapter,
  params: { hackathonId: string; resultId: string; actorUserId: string; isAdmin: boolean }
) {
  await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  await db.query(`DELETE FROM hackathon_results WHERE id = $1 AND hackathon_booking_id = $2`, [
    params.resultId,
    params.hackathonId,
  ]);
  return { ok: true };
}

export async function setHackathonResultsPublished(
  db: DbAdapter,
  params: { hackathonId: string; actorUserId: string; isAdmin: boolean; published: boolean }
) {
  const owner = await assertHackathonAccess(db, params.hackathonId, params.actorUserId, params.isAdmin);
  await db.query(
    `UPDATE hackathon_details SET results_published = $1, updated_at = NOW() WHERE booking_id = $2`,
    [params.published, params.hackathonId]
  );
  if (params.published) {
    await notifyRegisteredHackathonUsers(
      db,
      params.hackathonId,
      `Results Published: ${owner.event_name}`,
      `Final winners and results for ${owner.event_name} are now live on the hackathon page!`
    );
  }
  return { ok: true, resultsPublished: params.published };
}

/** Background sweep for running hackathon timers (30-min ending warning + timer ended notification). */
export async function sweepHackathonTimers(db: DbClient, nowInput?: Date) {
  const now = nowInput ?? new Date();
  const running = await db.query<{
    booking_id: string;
    event_name: string;
    timer_status: string;
    timer_duration_seconds: number | null;
    timer_started_at: string | null;
    timer_remaining_seconds: number | null;
    submission_deadline: string | null;
    timer_warning_sent: boolean;
    timer_ended_sent: boolean;
  }>(
    `SELECT hd.booking_id, ed.event_name, hd.timer_status, hd.timer_duration_seconds,
            hd.timer_started_at, hd.timer_remaining_seconds, hd.submission_deadline,
            hd.timer_warning_sent, hd.timer_ended_sent
     FROM hackathon_details hd
     JOIN event_details ed ON ed.booking_id = hd.booking_id
     WHERE hd.timer_status = 'running'`
  );

  for (const row of running.rows) {
    const snap = computeTimerSnapshot(row, now);
    if (snap.remainingSeconds <= 0 && !row.timer_ended_sent) {
      await db.query(
        `UPDATE hackathon_details
         SET timer_status = 'ended', timer_remaining_seconds = 0, timer_started_at = NULL, timer_ended_sent = TRUE, updated_at = NOW()
         WHERE booking_id = $1 AND timer_ended_sent = FALSE`,
        [row.booking_id]
      );
      await notifyRegisteredHackathonUsers(
        db,
        row.booking_id,
        `Hackathon Ended: ${row.event_name}`,
        `The hackathon timer has ended. Please finalize your submission!`
      );
    } else if (snap.remainingSeconds > 0 && snap.remainingSeconds <= 30 * 60 && !row.timer_warning_sent) {
      await db.query(
        `UPDATE hackathon_details SET timer_warning_sent = TRUE, updated_at = NOW()
         WHERE booking_id = $1 AND timer_warning_sent = FALSE`,
        [row.booking_id]
      );
      const minsLeft = Math.ceil(snap.remainingSeconds / 60);
      await notifyRegisteredHackathonUsers(
        db,
        row.booking_id,
        `Hackathon Ending Soon: ${row.event_name}`,
        `About ${minsLeft} minutes remaining on the hackathon timer.`
      );
    }
  }
}
