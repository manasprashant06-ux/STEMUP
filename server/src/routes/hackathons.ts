import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { optionalAuth, requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  addHackathonResult,
  addProblemStatement,
  controlHackathonTimer,
  createHackathon,
  deleteHackathonResult,
  deleteProblemStatement,
  exportHackathonTeamsCsv,
  getHackathonDashboard,
  getHackathonPublicDetail,
  listPublishedHackathons,
  listUserHackathonsAndTeams,
  publishAnnouncement,
  registerHackathonTeam,
  removeHackathonTeam,
  saveUploadedFile,
  setHackathonResultsPublished,
  updateHackathonTeamStatus,
  updateProblemStatement,
} from '../services/hackathons.js';
import { AppError } from '../utils/errors.js';

export function createHackathonsRouter(db: DbAdapter) {
  const router = Router();

  // Dedicated JSON parser with higher limit for base64 banner image / PDF upload only
  router.post('/upload', requireAuth, (req, res, next) => {
    try {
      const body = z
        .object({
          dataBase64: z.string().min(10),
          mimeType: z.string().min(3),
          originalName: z.string().max(180).default('upload'),
          kind: z.enum(['banner', 'problem_pdf']),
        })
        .parse(req.body);
      const saved = saveUploadedFile(body);
      res.status(201).json(saved);
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (_req, res, next) => {
    try {
      const hackathons = await listPublishedHackathons(db);
      res.json({ hackathons });
    } catch (err) {
      next(err);
    }
  });

  router.get('/my', requireAuth, async (req, res, next) => {
    try {
      const data = await listUserHackathonsAndTeams(db, req.user!.id);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAdmin, async (req, res, next) => {
    try {
      const body = z
        .object({
          name: z.string().min(3).max(160),
          bannerUrl: z.string().max(500).nullable().optional(),
          description: z.string().min(10).max(5000),
          themeCategory: z.string().min(2).max(100),
          startAt: z.string(),
          endAt: z.string(),
          mode: z.enum(['online', 'offline', 'hybrid']),
          venueDetails: z.string().max(400).optional(),
          registrationMode: z.enum(['internal', 'external']).default('internal'),
          externalRegistrationUrl: z.string().max(500).optional(),
          minTeamSize: z.number().int().min(1).max(20).default(1),
          maxTeamSize: z.number().int().min(1).max(20).default(4),
          maxTeams: z.number().int().min(1).max(500).default(12),
          registrationDeadline: z.string(),
          prizePool: z.string().max(300).optional(),
          rulesRegulations: z.string().max(5000).optional(),
          submissionDeadline: z.string().optional(),
          organizerName: z.string().min(2).max(140),
          organizerPhone: z.string().min(8).max(30),
          organizerEmail: z.string().email(),
          isPublished: z.boolean().optional(),
          problemStatements: z
            .array(
              z.object({
                title: z.string().min(2).max(200),
                category: z.string().min(2).max(100),
                description: z.string().min(5).max(4000),
                pdfUrl: z.string().max(500).optional(),
                pdfFilename: z.string().max(180).optional(),
                isPublished: z.boolean().optional(),
              })
            )
            .optional(),
        })
        .parse(req.body);

      const created = await createHackathon(db, {
        userId: req.user!.id,
        ...body,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', optionalAuth, async (req, res, next) => {
    try {
      const detail = await getHackathonPublicDetail(
        db,
        String(req.params.id),
        req.user ? { id: req.user.id, role: req.user.role } : null
      );
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/dashboard', requireAuth, async (req, res, next) => {
    try {
      const data = await getHackathonDashboard(
        db,
        String(req.params.id),
        req.user!.id,
        req.user!.role === 'admin'
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/teams', optionalAuth, async (req, res, next) => {
    try {
      if (req.user?.role === 'admin') {
        throw new AppError(403, 'ADMIN_CANNOT_BOOK', 'Administrator accounts cannot register hackathon teams.');
      }
      const body = z
        .object({
          teamName: z.string().min(2).max(120),
          leaderName: z.string().min(2).max(120),
          leaderEmail: z.string().email(),
          leaderPhone: z.string().min(8).max(30),
          members: z
            .array(
              z.object({
                name: z.string().min(1).max(120),
                email: z.string().email(),
                phone: z.string().max(30).optional(),
              })
            )
            .default([]),
        })
        .parse(req.body);

      const result = await registerHackathonTeam(db, {
        hackathonId: String(req.params.id),
        userId: req.user?.id ?? null,
        ...body,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/teams/:teamId', requireAuth, async (req, res, next) => {
    try {
      const body = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);
      const result = await updateHackathonTeamStatus(db, {
        hackathonId: String(req.params.id),
        teamId: String(req.params.teamId),
        status: body.status,
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/teams/:teamId', requireAuth, async (req, res, next) => {
    try {
      const result = await removeHackathonTeam(db, {
        hackathonId: String(req.params.id),
        teamId: String(req.params.teamId),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/teams/export', requireAuth, async (req, res, next) => {
    try {
      const csv = await exportHackathonTeamsCsv(
        db,
        String(req.params.id),
        req.user!.id,
        req.user!.role === 'admin'
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="hackathon-teams-${String(req.params.id).slice(0, 8)}.csv"`);
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/problems', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          title: z.string().min(2).max(200),
          category: z.string().min(2).max(100),
          description: z.string().min(5).max(4000),
          pdfUrl: z.string().max(500).nullable().optional(),
          pdfFilename: z.string().max(180).nullable().optional(),
          isPublished: z.boolean().optional(),
        })
        .parse(req.body);
      const created = await addProblemStatement(db, {
        hackathonId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        ...body,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/problems/:problemId', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          title: z.string().min(2).max(200).optional(),
          category: z.string().min(2).max(100).optional(),
          description: z.string().min(5).max(4000).optional(),
          pdfUrl: z.string().max(500).nullable().optional(),
          pdfFilename: z.string().max(180).nullable().optional(),
          isPublished: z.boolean().optional(),
        })
        .parse(req.body);
      const updated = await updateProblemStatement(db, {
        hackathonId: String(req.params.id),
        problemId: String(req.params.problemId),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        ...body,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/problems/:problemId', requireAuth, async (req, res, next) => {
    try {
      const result = await deleteProblemStatement(db, {
        hackathonId: String(req.params.id),
        problemId: String(req.params.problemId),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/timer', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          action: z.enum(['start', 'pause', 'resume', 'reset', 'configure']),
          durationSeconds: z.number().int().min(60).max(7 * 86400).optional(),
          submissionDeadline: z.string().nullable().optional(),
        })
        .parse(req.body);
      const result = await controlHackathonTimer(db, {
        hackathonId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        ...body,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/announcements', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          title: z.string().min(2).max(160),
          message: z.string().min(4).max(3000),
          priority: z.enum(['info', 'schedule', 'deadline', 'urgent']).default('info'),
        })
        .parse(req.body);
      const created = await publishAnnouncement(db, {
        hackathonId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        ...body,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/results', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          teamId: z.string().uuid().nullable().optional(),
          teamName: z.string().min(1).max(160),
          rankLabel: z.string().min(1).max(80),
          rankOrder: z.number().int().min(1).max(100).default(1),
          prize: z.string().max(160).nullable().optional(),
          projectSummary: z.string().max(1000).nullable().optional(),
        })
        .parse(req.body);
      const created = await addHackathonResult(db, {
        hackathonId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        ...body,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/results/:resultId', requireAuth, async (req, res, next) => {
    try {
      const result = await deleteHackathonResult(db, {
        hackathonId: String(req.params.id),
        resultId: String(req.params.resultId),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/results/publish', requireAuth, async (req, res, next) => {
    try {
      const body = z.object({ published: z.boolean() }).parse(req.body);
      const result = await setHackathonResultsPublished(db, {
        hackathonId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        published: body.published,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
