import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertProductionConfig, loadConfig } from './config.mjs';
import { createCloudSaveApp } from './app.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = loadConfig({ cwd: ROOT });
assertProductionConfig(config);

const app = createCloudSaveApp(config);

app.server.listen(config.port, config.host, () => {
  console.log(
    `[unseen-blade-save] listening on http://${config.host}:${config.port} (db=${config.dbPath}, devLogin=${config.allowDevLogin})`,
  );
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[unseen-blade-save] received ${signal}, shutting down...`);
  try {
    await app.close();
    process.exit(0);
  } catch (err) {
    console.error('[unseen-blade-save] shutdown error:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
