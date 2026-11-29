import { resolve } from 'node:path';
import { diagnosisFromEnvironment } from './diagnosis.js';
import { createApp } from './app.js';

const host = '127.0.0.1';
const port = 4310;
const workspaceRoot = resolve(process.env.INIT_CWD ?? process.cwd(), process.env.LOCALPULSE_WORKSPACE ?? '.localpulse');
const diagnosis = diagnosisFromEnvironment(process.env);
const app = createApp({
  ...(diagnosis ? { diagnosis } : {}),
  ...(process.argv.includes('--dev') ? { developmentHost: '127.0.0.1:5173' } : {}),
  workspaceRoot,
});

app.listen(port, host, () => {
  console.log(`LocalPulse API listening at http://${host}:${port}`);
});
