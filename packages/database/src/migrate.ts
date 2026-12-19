import { getDatabase } from './db';
import { runMigrations } from './schema';
import { logger } from '@aat/observability';

async function main() {
  const db = getDatabase();
  try {
    await runMigrations(db);
    logger.info('Standalone migration completed successfully.');
  } finally {
    await db.close();
  }
}

main().catch(err => {
  logger.error('Standalone migration failed', err);
  process.exit(1);
});
