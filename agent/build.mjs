import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const agentDir = fileURLToPath(new URL('.', import.meta.url));
const directory = path.join(agentDir, 'dist');
mkdirSync(directory, { recursive: true });
const checksums = {};
for (const os of ['windows', 'linux', 'darwin']) {
  for (const arch of ['amd64', 'arm64']) {
    const name = os + '-' + arch;
    const target = path.join(directory, name + (os === 'windows' ? '.exe' : ''));
    const result = spawnSync('go', ['build', '-trimpath', '-ldflags=-s -w', '-o', target + '.building', '.'], {
      cwd: agentDir, env: { ...process.env, GOOS: os, GOARCH: arch, CGO_ENABLED: '0' }, stdio: 'inherit',
    });
    if (result.status !== 0) throw new Error('Go build failed (' + name + '). Check the Go toolchain.');
    renameSync(target + '.building', target);
    checksums[name] = createHash('sha256').update(readFileSync(target)).digest('hex');
    console.log(name + ' built');
  }
}
writeFileSync(path.join(directory, 'checksums.tmp'), JSON.stringify(checksums, null, 2));
renameSync(path.join(directory, 'checksums.tmp'), path.join(directory, 'checksums.json'));
