import { access } from 'node:fs/promises';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diagnosisFromEnvironment } from './diagnosis.js';
import { createApp } from './app.js';
import { createExampleFixture, examplePort } from './example-fixture.js';

const host = '127.0.0.1';
const dev = process.argv.includes('--dev');
const example = !dev && process.argv.includes('--example');
const webRoot = fileURLToPath(new URL('../../web/dist', import.meta.url));
const workspaceRoot = example
  ? fileURLToPath(new URL('../../../examples/workspace', import.meta.url))
  : resolve(process.env.INIT_CWD ?? process.cwd(), process.env.LOCALPULSE_WORKSPACE ?? '.localpulse');
const diagnosis = diagnosisFromEnvironment(process.env);

async function listen(server: Server, port: number) {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
}

async function main() {
  const port = dev ? 4310 : Number(process.env.LOCALPULSE_PORT ?? '4310');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('LOCALPULSE_PORT must be an integer from 1 to 65535.');
  }
  if (!dev) {
    await access(resolve(webRoot, 'index.html')).catch(() => {
      throw new Error('Web build is missing. Run npm run build before starting LocalPulse.');
    });
  }
  const app = createApp({
    ...(diagnosis ? { diagnosis } : {}),
    ...(dev ? { developmentHost: '127.0.0.1:5173' } : { webRoot }),
    workspaceRoot,
  });
  await listen(app, port);
  if (example) {
    try {
      await listen(createExampleFixture(), examplePort);
    } catch (error) {
      app.close();
      throw error;
    }
    console.log(`Example fixture listening at http://${host}:${examplePort}`);
  }
  console.log(`LocalPulse ${dev ? 'API' : 'workbench'} listening at http://${host}:${port}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
