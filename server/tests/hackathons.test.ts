import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createDbAdapter, DbAdapter, runMigrations } from '../src/db/client.js';
import { DEMO_USERS, seedDatabase } from '../src/db/seed.js';
import { signAuthToken } from '../src/middleware/auth.js';

describe('Hackathon Hosting & Management End-to-End', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  let organizerToken: string;
  let studentToken: string;
  let proToken: string;
  let adminToken: string;

  beforeEach(async () => {
    db = await createDbAdapter({ pgliteDir: 'memory://' });
    await runMigrations(db);
    await seedDatabase(db, { minimal: true });
    app = createApp(db);

    organizerToken = signAuthToken({ id: DEMO_USERS.organizer, role: 'organizer', fullName: 'Vikramaditya Joshi' });
    studentToken = signAuthToken({ id: DEMO_USERS.student, role: 'student', fullName: 'Ananya Rao' });
    proToken = signAuthToken({ id: DEMO_USERS.professional, role: 'professional', fullName: 'Rohan Kulkarni' });
    adminToken = signAuthToken({ id: DEMO_USERS.admin, role: 'admin', fullName: 'StemUp Admin' });
  });

  afterEach(async () => {
    await db.close();
  });

  it('completes full hackathon lifecycle: create -> approve -> publish -> problems -> team limit -> manage -> timer -> announce -> results', async () => {
    const startAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const endAt = new Date(Date.now() + 4 * 86_400_000).toISOString();
    const regDeadline = new Date(Date.now() + 2 * 86_400_000).toISOString();

    // Non-admin cannot create a hackathon (hosting is admin-only)
    const denied = await request(app)
      .post('/api/hackathons')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        name: 'Unauthorized Hack',
        description: 'Should be rejected because only admins host hackathons.',
        themeCategory: 'AI/ML',
        startAt,
        endAt,
        mode: 'online',
        registrationMode: 'internal',
        minTeamSize: 1,
        maxTeamSize: 3,
        maxTeams: 2,
        registrationDeadline: regDeadline,
        organizerName: 'Bengaluru Tech Circle',
        organizerPhone: '+919845044444',
        organizerEmail: 'hack@blrcircle.org',
      });
    expect(denied.status).toBe(403);

    // 1. Admin creates online hackathon (confirmed & published immediately)
    const createRes = await request(app)
      .post('/api/hackathons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'StemUp AI Buildathon 2026',
        description: 'Build practical AI solutions for education and local communities in 24 hours.',
        themeCategory: 'AI/ML',
        startAt,
        endAt,
        mode: 'online',
        registrationMode: 'internal',
        minTeamSize: 1,
        maxTeamSize: 3,
        maxTeams: 2,
        registrationDeadline: regDeadline,
        prizePool: '₹50,000',
        rulesRegulations: 'Original work only. Open source libraries permitted.',
        organizerName: 'StemUp Admin',
        organizerPhone: '+919845044444',
        organizerEmail: 'admin@stemup.in',
        isPublished: true,
      });
    expect(createRes.status).toBe(201);
    const hackId = createRes.body.id;
    expect(createRes.body.status).toBe('confirmed');

    // 3. Appears in public hackathons list
    const listRes = await request(app).get('/api/hackathons');
    expect(listRes.status).toBe(200);
    expect(listRes.body.hackathons.some((h: { id: string }) => h.id === hackId)).toBe(true);

    // Non-organizer cannot access management dashboard
    const unauthDash = await request(app)
      .get(`/api/hackathons/${hackId}/dashboard`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(unauthDash.status).toBe(403);

    // 4. Add hidden and published problem statements
    const psHidden = await request(app)
      .post(`/api/hackathons/${hackId}/problems`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Secret Track', category: 'AI/ML', description: 'Hidden until kickoff.', isPublished: false });
    expect(psHidden.status).toBe(201);

    const psPub = await request(app)
      .post(`/api/hackathons/${hackId}/problems`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Smart Study Tutor', category: 'AI/ML', description: 'Build an adaptive tutor.', isPublished: true });
    expect(psPub.status).toBe(201);

    // Public viewer only sees published problem statement
    const pubView = await request(app).get(`/api/hackathons/${hackId}`);
    expect(pubView.status).toBe(200);
    expect(pubView.body.problemStatements).toHaveLength(1);
    expect(pubView.body.problemStatements[0].title).toBe('Smart Study Tutor');

    // 5. Register teams (enforce maxTeams = 2)
    const t1 = await request(app)
      .post(`/api/hackathons/${hackId}/teams`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        teamName: 'Neural Ninjas',
        leaderName: 'Ananya Rao',
        leaderEmail: 'ananya@example.com',
        leaderPhone: '9845011111',
        members: [{ name: 'Meera K', email: 'meera@example.com' }],
      });
    expect(t1.status).toBe(201);

    const t2 = await request(app)
      .post(`/api/hackathons/${hackId}/teams`)
      .set('Authorization', `Bearer ${proToken}`)
      .send({
        teamName: 'Byte Builders',
        leaderName: 'Rohan Kulkarni',
        leaderEmail: 'rohan@example.com',
        leaderPhone: '9845022222',
        members: [],
      });
    expect(t2.status).toBe(201);

    // 6. 3rd team rejected due to max_teams limit
    const t3 = await request(app)
      .post(`/api/hackathons/${hackId}/teams`)
      .set('Authorization', `Bearer ${proToken}`)
      .send({
        teamName: 'Overflow Squad',
        leaderName: 'Third Leader',
        leaderEmail: 'third@example.com',
        leaderPhone: '9845033333',
        members: [],
      });
    expect(t3.status).toBe(409);
    expect(t3.body.error.code).toBe('MAX_TEAMS_REACHED');

    // 7. Approve team & export CSV
    const approveTeam = await request(app)
      .patch(`/api/hackathons/${hackId}/teams/${t1.body.teamId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'approved' });
    expect(approveTeam.status).toBe(200);

    const csvRes = await request(app)
      .get(`/api/hackathons/${hackId}/teams/export`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Neural Ninjas');
    expect(csvRes.text).toContain('Byte Builders');

    // 8. Timer start -> pause -> resume
    const startTimer = await request(app)
      .post(`/api/hackathons/${hackId}/timer`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start', durationSeconds: 3600 });
    expect(startTimer.status).toBe(200);
    expect(startTimer.body.timer.status).toBe('running');

    const pauseTimer = await request(app)
      .post(`/api/hackathons/${hackId}/timer`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'pause' });
    expect(pauseTimer.status).toBe(200);
    expect(pauseTimer.body.timer.status).toBe('paused');

    const resumeTimer = await request(app)
      .post(`/api/hackathons/${hackId}/timer`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'resume' });
    expect(resumeTimer.status).toBe(200);
    expect(resumeTimer.body.timer.status).toBe('running');

    // 9. Publish announcement and confirm registered team leader received notification
    const ann = await request(app)
      .post(`/api/hackathons/${hackId}/announcements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Midway Check-in', message: 'Mentors are live now.', priority: 'schedule' });
    expect(ann.status).toBe(201);

    const notes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(notes.body.notifications.some((n: { title: string }) => n.title.includes('Midway Check-in'))).toBe(true);

    // 10. Add & publish results
    const addRes = await request(app)
      .post(`/api/hackathons/${hackId}/results`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teamId: t1.body.teamId, teamName: 'Neural Ninjas', rankLabel: 'Winner', rankOrder: 1, prize: '₹30,000' });
    expect(addRes.status).toBe(201);

    // Hidden before publishing
    const beforePub = await request(app).get(`/api/hackathons/${hackId}`);
    expect(beforePub.body.results).toHaveLength(0);

    const pubResults = await request(app)
      .post(`/api/hackathons/${hackId}/results/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ published: true });
    expect(pubResults.status).toBe(200);

    const afterPub = await request(app).get(`/api/hackathons/${hackId}`);
    expect(afterPub.body.results).toHaveLength(1);
    expect(afterPub.body.results[0].team_name).toBe('Neural Ninjas');
  });

  it('validates uploaded file magic bytes and rejects spoofed PDFs', async () => {
    const bad = await request(app)
      .post('/api/hackathons/upload')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        dataBase64: Buffer.from('not a real pdf').toString('base64'),
        mimeType: 'application/pdf',
        originalName: 'evil.pdf',
        kind: 'problem_pdf',
      });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_PDF');

    const goodPdf = await request(app)
      .post('/api/hackathons/upload')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        dataBase64: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF').toString('base64'),
        mimeType: 'application/pdf',
        originalName: 'problem.pdf',
        kind: 'problem_pdf',
      });
    expect(goodPdf.status).toBe(201);
    expect(goodPdf.body.url).toMatch(/^\/api\/uploads\/[a-f0-9-]{36}\.pdf$/);
  });
});
