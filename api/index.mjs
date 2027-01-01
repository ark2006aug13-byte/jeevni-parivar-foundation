import { bootstrapAdmin, ensureReady } from '../db.mjs';
import { createApp } from '../src/server/app.mjs';

const app = createApp();
let readyPromise = null;

export default async function handler(req, res) {
  if (!readyPromise) {
    readyPromise = (async () => {
      await ensureReady();
      await bootstrapAdmin();
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  await readyPromise;
  return app(req, res);
}
