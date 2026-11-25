// Runs `astro preview` (the production build in dist/) for the length of one task, then stops it,
// so screenshot scripts don't leave a server running. Build first (npm run build).
import { spawn, spawnSync } from 'node:child_process';

export async function withPreview(fn, port = 4323) {
  const server = spawn('npx', ['astro', 'preview', '--port', String(port)], { shell: true, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  try {
    const deadline = Date.now() + 60_000;
    for (;;) {
      try {
        if ((await fetch(base)).ok) break;
      } catch {
        // not up yet
      }
      if (Date.now() > deadline) throw new Error(`astro preview did not start on ${base}`);
      await new Promise((r) => setTimeout(r, 300));
    }
    return await fn(base);
  } finally {
    // On Windows the shell wrapper's children need the whole tree killed, and synchronously:
    // an async kill can be cut off when the script exits, leaving the server running.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    else server.kill();
  }
}
