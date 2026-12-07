import { createApp } from './app';
import { config } from './config';
import { migrate } from './db';
import { seedIfEmpty } from './seed';
import { seedCmsIfEmpty } from './seedCms';
import { backfillDemoPasswords } from './utils/passwords';
import { normaliseStaffBatches, syncBatchesFromData } from './utils/batches';

migrate();
seedIfEmpty();
seedCmsIfEmpty();
backfillDemoPasswords();
syncBatchesFromData();
normaliseStaffBatches();

const server = createApp().listen(config.port, '0.0.0.0', () => {
  console.log(`Chess Academy API running on http://localhost:${config.port}  (health: /api/health)`);
  console.log(`  Website:      http://localhost:${config.port}/        (after "npm run build" in ../web)`);
  console.log(`  Admin panel:  http://localhost:${config.port}/admin`);
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `\nPort ${config.port} is already in use – the server is probably already running in another terminal.\n` +
      `  Find it:   Get-NetTCPConnection -LocalPort ${config.port} -State Listen | Select OwningProcess\n` +
      `  Stop it:   Stop-Process -Id <OwningProcess>\n` +
      `  Or use another port: set PORT=4001 in .env\n`,
    );
    process.exit(1);
  }
  throw err;
});
