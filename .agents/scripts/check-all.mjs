import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const targets = ['server.mjs', 'db.mjs', 'backend-smoke.mjs'];
for (const dir of ['api', 'src', 'admin', 'public', 'test', '.agents/scripts']) {
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:mjs|js)$/.test(entry.name)) targets.push(full);
    }
  };
  walk(dir);
}

for (const file of targets) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    console.error(`Syntax check failed in ${file}:\n${res.stderr}`);
    process.exit(1);
  }
}
console.log(`Syntax check passed for ${targets.length} files.`);
