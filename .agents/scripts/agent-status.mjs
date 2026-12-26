import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const registry = JSON.parse(readFileSync(join(ROOT, '.agents', 'registry.json'), 'utf8'));

function summarizeMemory(relPath) {
  try {
    const abs = join(ROOT, relPath);
    const stat = statSync(abs);
    const text = readFileSync(abs, 'utf8');
    const headings = [...text.matchAll(/^###\s+(.+)$/gm)].map((m) => m[1]);
    return {
      exists: true,
      updatedAt: stat.mtime.toISOString().slice(0, 19).replace('T', ' '),
      latestEntry: headings.at(-1) || 'Initialized'
    };
  } catch {
    return { exists: false, updatedAt: 'missing', latestEntry: 'missing' };
  }
}

console.log(`\n=== ${registry.project} — Agent Organization (${registry.specialists.length + 1} agents) ===\n`);
const headMem = summarizeMemory(registry.headAgent.memoryPath);
console.log(`[HEAD] ${registry.headAgent.id} (${registry.headAgent.status})`);
console.log(`       Memory: ${registry.headAgent.memoryPath} | Updated: ${headMem.updatedAt} | Latest: ${headMem.latestEntry}\n`);

for (const agent of registry.specialists) {
  const mem = summarizeMemory(agent.memoryPath);
  console.log(`[${agent.group}] ${agent.id} (${agent.status})`);
  console.log(`       Owns: ${agent.ownedPaths.join(', ')}`);
  console.log(`       Memory: ${agent.memoryPath} | Updated: ${mem.updatedAt} | Latest: ${mem.latestEntry}`);
}
console.log('');
