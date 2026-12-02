// Crea la BD si falta + migrate deploy + seed. Requiere contraseña real en DATABASE_URL (.env).
require('dotenv').config();
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');

const url = process.env.DATABASE_URL;
if (!url) { console.error('Falta DATABASE_URL en .env'); process.exit(1); }
const u = new URL(url);
const password = decodeURIComponent(u.password);
if (!password || password === 'CAMBIAR_PASSWORD') {
  console.error('Edita backend/.env y pon la contraseña real de PostgreSQL en DATABASE_URL (en lugar de CAMBIAR_PASSWORD).');
  process.exit(1);
}
const dbName = u.pathname.replace('/', '');
const bin = 'C:\\Program Files\\PostgreSQL\\19\\bin';
const psql = fs.existsSync(bin + '\\psql.exe') ? bin + '\\psql.exe' : 'psql';
const env = { ...process.env, PGPASSWORD: password };
const base = ['-h', u.hostname, '-p', u.port || '5432', '-U', decodeURIComponent(u.username), '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];

const exists = execFileSync(psql, [...base, '-tAc', `SELECT 1 FROM pg_database WHERE datname='${dbName}'`], { env }).toString().trim();
if (exists !== '1') {
  console.log(`Creando base de datos ${dbName}...`);
  execFileSync(psql, [...base, '-c', `CREATE DATABASE "${dbName}"`], { env, stdio: 'inherit' });
} else console.log(`BD ${dbName} ya existe.`);

const run = (args) => {
  const r = spawnSync('cmd.exe', ['/c', 'npx.cmd', ...args], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status || 1);
};
const path = require('path');
const hasMigrations = fs.existsSync(path.join(__dirname, '..', 'prisma', 'migrations'));
if (hasMigrations) {
  run(['prisma', 'migrate', 'deploy']);
} else {
  run(['prisma', 'db', 'push', '--skip-generate']);
}
run(['prisma', 'generate']);
run(['ts-node', 'prisma/seed.ts']);
console.log('db:setup completado.');
