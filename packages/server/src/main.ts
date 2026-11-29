import { createApp } from './app.js';

const host = '127.0.0.1';
const port = 4310;
const app = createApp(process.argv.includes('--dev') ? { developmentHost: '127.0.0.1:5173' } : {});

app.listen(port, host, () => {
  console.log(`LocalPulse API listening at http://${host}:${port}`);
});
