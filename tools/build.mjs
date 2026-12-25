// `npm run build`. On Cloudflare's own build machines (WORKERS_CI is set there) it makes the whole city, so the default build command works.
import { execSync } from 'node:child_process';
const run = (c, env = {}) => execSync(c, { stdio: 'inherit', env: { ...process.env, ...env } });
if (process.env.WORKERS_CI && !process.env.CITY_BUILD) run('npm run build:cf', { CITY_BUILD: '1', CITY: process.env.CITY || 'victoria' });
else run("tsc --noEmit -p tsconfig.json && vite build --config web/vite.config.ts");
