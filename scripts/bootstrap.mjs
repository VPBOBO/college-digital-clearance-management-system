import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(root, 'backend');
const webDir = path.join(root, 'web');
const envPath = path.join(backendDir, '.env');
const envExamplePath = path.join(backendDir, '.env.example');
const isWin = process.platform === 'win32';
const nodeMajor = Number.parseInt(process.versions.node.split('.')[0], 10);
if (Number.isFinite(nodeMajor) && nodeMajor < 20) {
  console.error(`Node.js 20+ is required (detected v${process.versions.node}). Install Node.js 22 LTS from https://nodejs.org/ and try again.`);
  process.exit(1);
}

function runNpm(args, cwd) {
  const res = spawnSync(isWin ? 'npm.cmd' : 'npm', args, {
    cwd,
    stdio: 'inherit',
    shell: isWin
  });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

function getLanIp() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const addr of list ?? []) {
      if (addr.family === 'IPv4' && !addr.internal && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(addr.address)) {
        return addr.address;
      }
    }
  }
  return null;
}

function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

async function promptAndSaveEnv(isRetry = false) {
  let envText = fs.readFileSync(envPath, 'utf8');
  console.log(isRetry ? '\n=== Re-enter PostgreSQL Credentials ===' : '\n=== First-Time Setup ===');
  console.log('Enter the local PostgreSQL account you created when installing PostgreSQL.\n');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const pgUser = (await rl.question('PostgreSQL username [postgres]: ')).trim() || 'postgres';
  const pgPass = (await rl.question('PostgreSQL password: ')).trim();
  const dbName = (await rl.question('Database name (must end in _dev) [cdcms_dev]: ')).trim() || 'cdcms_dev';
  const lanAns = (await rl.question('Allow Android phone on the same Wi-Fi to connect? (y/N): ')).trim().toLowerCase();
  rl.close();

  if (!/^[a-zA-Z0-9_]+_dev$/.test(dbName)) {
    console.error('Database name must use letters/numbers/underscores and end in _dev (e.g., cdcms_dev).');
    process.exit(1);
  }
  const creds = pgPass ? `${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPass)}` : encodeURIComponent(pgUser);
  const dbUrl = `postgres://${creds}@127.0.0.1:5432/${dbName}`;
  envText = envText.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${dbUrl}`);
  if (lanAns === 'y' || lanAns === 'yes') {
    envText = envText.replace(/^HOST=.*$/m, 'HOST=0.0.0.0').replace(/^ALLOW_LAN=.*$/m, 'ALLOW_LAN=YES');
  } else {
    envText = envText.replace(/^HOST=.*$/m, 'HOST=127.0.0.1').replace(/^ALLOW_LAN=.*$/m, 'ALLOW_LAN=NO');
  }
  fs.writeFileSync(envPath, envText);
  console.log('Saved backend/.env\n');
}

if (!fs.existsSync(envPath)) {
  fs.copyFileSync(envExamplePath, envPath);
  console.log('Created backend/.env from backend/.env.example');
}

const initialEnv = parseEnv(fs.readFileSync(envPath, 'utf8'));
if (!initialEnv.DATABASE_URL || initialEnv.DATABASE_URL.includes('CHANGE_THIS_LOCAL_PASSWORD')) {
  await promptAndSaveEnv(false);
}

if (!fs.existsSync(path.join(backendDir, 'node_modules'))) {
  console.log('Installing backend dependencies...');
  runNpm(['ci'], backendDir);
}
if (!fs.existsSync(path.join(webDir, 'node_modules'))) {
  console.log('Installing web dependencies...');
  runNpm(['ci'], webDir);
}

const { Client } = createRequire(path.join(backendDir, 'package.json'))('pg');

async function ensureDatabase() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const env = parseEnv(fs.readFileSync(envPath, 'utf8'));
    const targetUrl = new URL(env.DATABASE_URL);
    const dbName = targetUrl.pathname.replace(/^\//, '');
    const client = new Client({ connectionString: env.DATABASE_URL });
    try {
      await client.connect();
      await client.end();
      return env;
    } catch (err) {
      if (err.code === '3D000' && /^[a-zA-Z0-9_]+$/.test(dbName)) {
        console.log(`Database "${dbName}" does not exist yet — creating it automatically...`);
        const adminUrl = new URL(env.DATABASE_URL);
        adminUrl.pathname = '/postgres';
        const admin = new Client({ connectionString: adminUrl.toString() });
        try {
          await admin.connect();
          await admin.query(`CREATE DATABASE "${dbName}"`);
          await admin.end();
          return env;
        } catch (createErr) {
          console.error('\nCould not auto-create database:', createErr.message);
          console.error(`Create "${dbName}" manually in pgAdmin 4 or psql, then re-run the starter.`);
          process.exit(1);
        }
      }
      if ((err.code === '28P01' || err.code === '28000') && attempt < 2) {
        console.error('\nPostgreSQL rejected those credentials:', err.message);
        await promptAndSaveEnv(true);
        continue;
      }
      console.error('\nCould not connect to PostgreSQL:', err.message);
      if (err.code === 'ECONNREFUSED') {
        console.error(isWin
          ? 'PostgreSQL does not appear to be running. Open Services (services.msc), start "postgresql-x64-*", and run start-windows.bat again.'
          : 'PostgreSQL does not appear to be running. Start it (e.g., "sudo systemctl start postgresql") and run ./start-linux.sh again.');
      } else {
        console.error('Check that PostgreSQL is running on port 5432 and DATABASE_URL in backend/.env is correct.');
      }
      process.exit(1);
    }
  }
}

const env = await ensureDatabase();
runNpm(['run', 'db:migrate'], backendDir);

const checkClient = new Client({ connectionString: env.DATABASE_URL });
await checkClient.connect();
const { rows } = await checkClient.query('SELECT COUNT(*)::int AS cnt FROM user_accounts');
await checkClient.end();

if (rows[0].cnt === 0) {
  console.log('Loading sample campus demo data...');
  runNpm(['run', 'db:seed:campus'], backendDir);
}

const lanIp = getLanIp();
console.log('\nReady!');
console.log('  Web portal : http://127.0.0.1:5173');
console.log('  API server : http://127.0.0.1:3000');
if (lanIp) {
  console.log(`  Wi-Fi IP   : ${lanIp}  ${env.ALLOW_LAN === 'YES' ? '(LAN enabled for Android)' : '(set HOST=0.0.0.0 & ALLOW_LAN=YES in backend/.env for Wi-Fi)'}`);
}
console.log('  Demo users : student1 | librarian | instructor1 | adviser1 | admin  (password: test123)\n');
