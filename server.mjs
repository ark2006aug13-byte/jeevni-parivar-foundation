import { createServer } from 'node:http';
import { db, DB_PATH, bootstrapAdmin } from './db.mjs';
import { createApp } from './src/server/app.mjs';

const PORT = Number(process.env.PORT || process.env.JPF_PORT || 4173);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('Invalid PORT / JPF_PORT');
}

const HOST = process.env.JPF_HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const bootstrap = bootstrapAdmin();

const server = createServer(createApp());
server.requestTimeout = 60_000;
server.headersTimeout = 15_000;
server.maxHeadersCount = 80;

server.listen(PORT, HOST, () => {
  console.log(`JPF local platform: http://${HOST}:${PORT}`);
  console.log(`Database: ${DB_PATH}`);
  if (!bootstrap.configured) {
    console.log('No active administrator. Set JPF_ADMIN_EMAIL, JPF_ADMIN_PASSWORD (12+ chars) and restart to create one.');
  } else if (bootstrap.created) {
    console.log(`Administrator created: ${bootstrap.email}`);
  }
  console.log('Live payments and outgoing email are not configured.');
});

server.on('error', (error) => {
  console.error('Unable to start local server:', error.code || error.message);
  process.exitCode = 1;
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
