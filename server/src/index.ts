import { createApp } from './app.js';
import { env } from './config/env.js';
import { createDbAdapter, runMigrations } from './db/client.js';
import { seedDatabase } from './db/seed.js';
import { expireStaleHolds } from './services/availability.js';
import { sweepBookingLifecycle } from './services/bookingLifecycle.js';
import { sweepHackathonTimers } from './services/hackathons.js';

async function main() {
  const db = await createDbAdapter();
  await runMigrations(db);
  await seedDatabase(db);

  const app = createApp(db);

  // Periodic sweep every 15s for payment holds, booking check-in reminders/overdue/no-show, and hackathon timers
  const sweepInterval = setInterval(() => {
    expireStaleHolds(db).catch((err) => console.error('[Hold Sweeper]', err));
    sweepBookingLifecycle(db).catch((err) => console.error('[Booking Lifecycle]', err));
    sweepHackathonTimers(db).catch((err) => console.error('[Hackathon Timer]', err));
  }, 15_000);

  const server = app.listen(env.port, () => {
    console.log(`StemUp Booking Engine listening on http://localhost:${env.port} (${db.driver})`);
  });

  const shutdown = async () => {
    clearInterval(sweepInterval);
    server.close();
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start StemUp server:', err);
  process.exit(1);
});
