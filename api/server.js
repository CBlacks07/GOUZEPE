// server.js — GOUZEPE Gaming Club API (Express + PostgreSQL + Socket.IO)
require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const cors = require('cors');
const helmet = require('helmet');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const dayjs = require('dayjs');
const crypto = require('crypto');
const { spawn } = require('child_process');
let vercelBlob = null;
try { vercelBlob = require('@vercel/blob'); } catch (_) { /* optionnel : dispo seulement si le paquet est installé */ }

/* ====== Config ====== */
const PORT = parseInt(process.env.PORT || '3005', 10);
const HOST = process.env.HOST || '0.0.0.0'; // 0.0.0.0 pour accepter les connexions réseau, localhost pour local uniquement
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('Missing JWT_SECRET env var');
const EMAIL_DOMAIN = process.env.EMAIL_DOMAIN || 'gz.local';

/* ====== Envoi d'emails (Resend) ====== */
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const EMAIL_FROM = process.env.EMAIL_FROM || 'GOUZEPE Gaming Club <no-reply@gouzepe-gaming.com>';
// Boîte réelle (Zoho) où atterrissent les réponses aux emails automatiques — vide = pas de Reply-To.
const EMAIL_REPLY_TO = process.env.EMAIL_REPLY_TO || 'contact@gouzepe-gaming.com';
const SITE_URL = String(process.env.SITE_URL || 'https://gouzepe-gaming.com').replace(/\/+$/, '');
const EMAIL_LOGO_URL = `${SITE_URL}/assets/icons/icon-192x192.png`;
// Logo joint à l'e-mail (image intégrée, référencée en cid:) : il s'affiche même quand la
// messagerie ne va pas chercher les images distantes. Lien distant en secours.
const EMAIL_LOGO_CID = 'gz-logo';
const EMAIL_LOGO_B64 = (() => {
  try { return fs.readFileSync(path.join(__dirname, 'assets', 'email-logo.png')).toString('base64'); }
  catch (_) { return null; }
})();

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Habillage HTML commun (logo + charte GOUZEPE) pour tous les emails transactionnels.
function emailShell(title, bodyHtml) {
  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:0;background:#0b1220;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b1220;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background:#0f1a30;padding:28px 24px;text-align:center;">
                <img src="__EMAIL_LOGO_SRC__" alt="GOUZEPE" width="56" height="56" style="border-radius:12px;display:block;margin:0 auto 10px;" />
                <div style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:.04em;">GOUZEPE <span style="color:#3b82f6;">GAMING CLUB</span></div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px;color:#1b1b1f;font-size:15px;line-height:1.6;">
                <h1 style="font-size:18px;margin:0 0 14px;color:#0f1a30;">${escapeHtml(title)}</h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;border-top:1px solid #eceff3;color:#8a94a6;font-size:12px;text-align:center;">
                GOUZEPE Gaming Club &middot; <a href="${SITE_URL}" style="color:#3b82f6;text-decoration:none;">${SITE_URL.replace(/^https?:\/\//, '')}</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

// Envoi best-effort : n'empêche jamais la requête HTTP appelante d'échouer si l'email ne part pas
// (clé API absente, service indisponible...). Se dégrade en simple log, comme le fallback Blob.
async function sendEmail({ to, subject, html }) {
  if (!RESEND_API_KEY) {
    console.warn('[email] RESEND_API_KEY manquant — email non envoyé:', subject, '->', to);
    return false;
  }
  const post = (payload) => fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: EMAIL_FROM, to, subject,
      ...(EMAIL_REPLY_TO ? { reply_to: EMAIL_REPLY_TO } : {}),
      ...payload,
    }),
  });
  try {
    let r;
    if (EMAIL_LOGO_B64) {
      r = await post({
        html: html.replaceAll('__EMAIL_LOGO_SRC__', `cid:${EMAIL_LOGO_CID}`),
        attachments: [{ filename: 'gouzepe-logo.png', content: EMAIL_LOGO_B64, content_id: EMAIL_LOGO_CID, content_type: 'image/png' }],
      });
      // Pièce jointe refusée par Resend : on n'empêche jamais l'envoi pour un logo.
      if (!r.ok && r.status >= 400 && r.status < 500) {
        console.warn('[email] logo intégré refusé, envoi avec le lien distant', r.status, await r.text().catch(() => ''));
        r = null;
      }
    }
    if (!r) r = await post({ html: html.replaceAll('__EMAIL_LOGO_SRC__', EMAIL_LOGO_URL) });
    if (!r.ok) {
      const errText = await r.text().catch(() => '');
      console.error('[email] échec envoi', r.status, errText);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[email] erreur envoi', e.message);
    return false;
  }
}

function membershipReceivedEmail(name) {
  return emailShell('Ta demande a bien été reçue !', `
    <p>Salut ${escapeHtml(name)},</p>
    <p>Ta demande d'adhésion au <strong>GOUZEPE Gaming Club</strong> a bien été enregistrée. Un admin va l'examiner et reviendra vers toi rapidement.</p>
    <p>Merci pour ton intérêt, à très vite dans l'arène !</p>
  `);
}

function membershipRejectedEmail(name, message) {
  return emailShell("Concernant ta demande d'adhésion", `
    <p>Salut ${escapeHtml(name)},</p>
    <p>Après examen, nous ne pouvons pas donner suite à ta demande d'adhésion au <strong>GOUZEPE Gaming Club</strong> pour le moment.</p>
    ${message ? `<p style="background:#f4f5f8;border-radius:10px;padding:12px 14px;margin:14px 0;white-space:pre-wrap;">${escapeHtml(message)}</p>` : ''}
    <p>Merci pour ta demande, et bonne continuation.</p>
  `);
}

/* ====== Database ====== */
const localHosts = new Set(['localhost','127.0.0.1']);
const parsedDbUrl = (()=>{ try { return process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null; } catch(_) { return null; } })();
const inferLocal = parsedDbUrl ? localHosts.has(parsedDbUrl.hostname) : localHosts.has(String(process.env.PGHOST||'').toLowerCase());

const forceSSL = process.env.PGSSL_FORCE === 'true';
const useSSL = forceSSL ? true : (inferLocal ? false : process.env.PGSSL === 'true');

const pgOpts = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL, ssl: useSSL ? { rejectUnauthorized:false } : false }
  : {
      host: process.env.PGHOST || '127.0.0.1',
      port: +(process.env.PGPORT || 5432),
      database: process.env.PGDATABASE || 'EFOOTBALL',
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || undefined,
      ssl: useSSL ? { rejectUnauthorized:false } : false,
    };

const pool = new Pool(pgOpts);
// Sans ce handler, une connexion inactive coupée par la base (ex: Neon qui
// ferme les connexions idle) fait planter tout le process Node ("Unhandled
// 'error' event"). On journalise et on laisse le pool recréer une connexion.
pool.on('error', (err) => {
  console.error('[pg pool] erreur sur une connexion inactive:', err.message);
});

/* ====== App ====== */
const app = express();
const server = http.createServer(app);

// Configuration CORS
const defaultCorsOrigins = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://gouzepe.vercel.app'
].join(',');
// Normalise ("https://Exemple.com/" -> "https://exemple.com") pour que les
// différences de casse/slash final dans CORS_ORIGIN (config Render) ne cassent
// jamais la comparaison — c'est exactement le genre de faute de frappe qui a
// bloqué le domaine de prod en silence.
const stripTrailingSlash = (s) => String(s || '').trim().replace(/\/+$/, '');
const allowedOrigins = (process.env.CORS_ORIGIN || defaultCorsOrigins)
  .split(',')
  .map(stripTrailingSlash)
  .filter(Boolean);

function isAllowedOrigin(origin) {
  // Pas d'origin = requete serveur-a-serveur, curl, Electron, etc.
  if (!origin) return true;
  if (allowedOrigins.includes('*')) return true;
  if (allowedOrigins.includes(stripTrailingSlash(origin))) return true;

  try {
    const originUrl = new URL(origin);
    const hostname = originUrl.hostname;

    // Localhost
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;

    // Reseau local
    if (
      /^192\.168\.\d+\.\d+$/.test(hostname) ||
      /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\.\d+\.\d+$/.test(hostname)
    ) {
      return true;
    }

    // Vercel previews du projet gouzepe (ex: gouzepe-git-main-xxx.vercel.app)
    if (/^gouzepe(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(hostname)) return true;

    // Domaine de production (avec ou sans www) — toujours autorisé, quel que
    // soit le contenu de CORS_ORIGIN, pour ne plus jamais dépendre d'une
    // variable d'env correctement recopiée.
    if (/^(www\.)?gouzepe-gaming\.com$/i.test(hostname)) return true;
  } catch (_e) {
    // Invalid origin URL
  }

  return false;
}

const corsOptions = {
  origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
  credentials: false,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Authorization','Content-Type'],
  exposedHeaders: ['Content-Length'],
  maxAge: 86400,
  optionsSuccessStatus: 204
};

const io = require('socket.io')(server, {
  cors: {
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
    methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS']
  }
});

/* ====== Middlewares ====== */
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

/* ====== Uploads ====== */
const UP = path.join(__dirname, 'uploads');
const UP_PLAYERS = path.join(UP, 'players');
fs.mkdirSync(UP_PLAYERS, { recursive:true });
app.use('/uploads', express.static(UP));

const BACKUP_DIR = path.join(__dirname, 'backups');
const BACKUP_UPLOADS_DIR = path.join(BACKUP_DIR, '_uploads');
fs.mkdirSync(BACKUP_DIR, { recursive: true });
fs.mkdirSync(BACKUP_UPLOADS_DIR, { recursive: true });

/* ====== Static files (web) ====== */
const WEB_DIR = path.join(__dirname, '../web');
app.use('/assets', express.static(path.join(WEB_DIR, 'assets')));
app.use('/fonds', express.static(path.join(WEB_DIR, 'fonds')));
app.use(express.static(WEB_DIR));
app.use('/web', express.static(WEB_DIR));
app.get('/', (_req, res) => res.redirect('/login.html'));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb)=> cb(null, UP_PLAYERS),
    filename: (req, file, cb)=>{
      const ext = (file.originalname||'jpg').toLowerCase().split('.').pop();
      const who = req.user?.player_id || 'unknown';
      cb(null, `${who}_${Date.now().toString(36)}.${ext}`);
    }
  }),
  fileFilter: (_req,file,cb)=> cb(/^image\/(png|jpe?g|webp|gif)$/i.test(file.mimetype||'')?null:new Error('image requise'), true),
  limits:{ fileSize: 2*1024*1024 }
});

const UP_SITE = path.join(UP, 'site');
fs.mkdirSync(UP_SITE, { recursive: true });
// En mémoire : le fichier part soit vers Vercel Blob, soit vers le disque local
// (saveSiteMedia ci-dessous décide), jamais écrit directement par multer.
const siteUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => cb(/^(image\/(png|jpe?g|webp|gif|svg\+xml)|video\/(mp4|webm))$/i.test(file.mimetype || '') ? null : new Error('image ou vidéo requise'), true),
  limits: { fileSize: 60 * 1024 * 1024 } // 60 MB (vidéos de fond)
});

// Stockage des médias du site (logo, fond, vignettes, vidéos hero).
// Utilise Vercel Blob si BLOB_READ_WRITE_TOKEN est configuré (persiste entre les
// redéploiements — nécessaire en prod sur un hébergement sans disque persistant).
// Sinon, repli sur le disque local (suffisant en dev / Docker local avec volume).
async function saveSiteMedia(file) {
  const ext = (file.originalname || 'bin').toLowerCase().split('.').pop().replace(/[^a-z0-9]/g, '') || 'bin';
  const filename = `site_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
  if (vercelBlob && process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await vercelBlob.put(`site/${filename}`, file.buffer, {
      access: 'public',
      contentType: file.mimetype,
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });
    return blob.url;
  }
  fs.writeFileSync(path.join(UP_SITE, filename), file.buffer);
  return `/uploads/site/${filename}`;
}

const restoreUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, BACKUP_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const base = String(file.originalname || 'restore.sql')
        .replace(/[^a-zA-Z0-9_.-]/g, '_')
        .replace(/\.+/g, '.');
      cb(null, `${Date.now()}_${base}`);
    }
  }),
  fileFilter: (_req, file, cb) => {
    const name = String(file.originalname || '').toLowerCase();
    if (!name.endsWith('.sql')) return cb(new Error('Fichier .sql requis'));
    cb(null, true);
  },
  limits: { fileSize: 1024 * 1024 * 500 } // 500 MB
});

/* ====== Helpers ====== */
const q   = (sql, params=[]) => pool.query(sql, params);
const ok  = (res, data={}) => res.json(data);
const bad = (res, code=400, msg='Bad request') => res.status(code).json({ error: String(msg) });
const normEmail = (x)=>{ x=String(x||'').trim().toLowerCase(); if(!x) return x; if(!x.includes('@')) x=`${x}@${EMAIL_DOMAIN}`; return x; };
const newId = ()=> (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36)+Math.random().toString(36).slice(2,10)));
const clientIp = (req)=> (req.headers['x-forwarded-for']||req.socket.remoteAddress||'').toString().split(',')[0].trim();
const deviceLabel = (req)=> { const d=(req.headers['x-device-name']||'').toString().trim(); const ua=(req.headers['user-agent']||'').toString().trim(); return [d,ua].filter(Boolean).join(' â€¢ ').slice(0,180) || 'Appareil'; };

const AUTO_BACKUP_ENABLED = process.env.AUTO_BACKUP_ENABLED !== 'false';
const BACKUP_AUTO_DAY = Number(process.env.BACKUP_AUTO_DAY || 6); // samedi
const BACKUP_AUTO_HOUR = Number(process.env.BACKUP_AUTO_HOUR || 23);
const BACKUP_AUTO_MINUTE = Number(process.env.BACKUP_AUTO_MINUTE || 0);
const BACKUP_RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 30);
const BACKUP_TICK_MS = 30 * 1000;

let backupJobRunning = false;
let lastAutoBackupSlot = '';

function findWindowsPgBinary(executableName) {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  for (const root of roots) {
    const pgRoot = path.join(root, 'PostgreSQL');
    if (!fs.existsSync(pgRoot)) continue;
    let versions = [];
    try {
      versions = fs.readdirSync(pgRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }));
    } catch (_) {
      versions = [];
    }
    for (const version of versions) {
      const candidate = path.join(pgRoot, version, 'bin', executableName);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function resolvePgCommand(command) {
  const isWin = process.platform === 'win32';
  const executable = isWin ? `${command}.exe` : command;
  const byCommandEnv =
    command === 'pg_dump'
      ? process.env.PG_DUMP_PATH
      : (command === 'psql' ? process.env.PSQL_PATH : '');

  if (byCommandEnv && fs.existsSync(byCommandEnv)) return byCommandEnv;

  if (process.env.PG_BIN_DIR) {
    const fromBinDir = path.join(process.env.PG_BIN_DIR, executable);
    if (fs.existsSync(fromBinDir)) return fromBinDir;
  }

  if (isWin) {
    const autoFound = findWindowsPgBinary(executable);
    if (autoFound) return autoFound;
  }

  return executable;
}

function runProcess(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.on('error', (err) => {
      if (err && err.code === 'ENOENT') {
        return reject(new Error(
          `${path.basename(command)} introuvable. Configure PG_BIN_DIR (ex: C:\\Program Files\\PostgreSQL\\18\\bin) ou ajoute PostgreSQL au PATH.`
        ));
      }
      return reject(err);
    });
    child.on('close', (code) => {
      if (code === 0) return resolve({ stdout, stderr });
      reject(new Error(`${command} failed (${code}): ${stderr || stdout}`));
    });
  });
}

function pgCommandEnv() {
  const env = { ...process.env };
  const password = process.env.PGPASSWORD || pgOpts.password;
  if (password) env.PGPASSWORD = String(password);
  env.PGSSLMODE = useSSL ? 'require' : 'disable';
  return env;
}

function pgConnectionArgs() {
  if (process.env.DATABASE_URL) {
    return ['--dbname', process.env.DATABASE_URL];
  }
  return [
    '--host', String(process.env.PGHOST || '127.0.0.1'),
    '--port', String(process.env.PGPORT || 5432),
    '--username', String(process.env.PGUSER || 'postgres'),
    '--dbname', String(process.env.PGDATABASE || 'EFOOTBALL'),
  ];
}

function sanitizeSqlFileName(name) {
  const base = path.basename(String(name || ''));
  if (!/^[a-zA-Z0-9_.-]+\.sql$/.test(base)) return null;
  return base;
}

/* ================================================================
   BACKUP SYSTEM — Pure Node.js (sans pg_dump / sans disque)
   Stockage dans la table backups_store (Neon compatible)
   ================================================================ */

// Ordre d'insertion respectant les FK.
// (backups_store est volontairement exclu : on ne sauvegarde pas la liste des
//  sauvegardes elle-même.)
const BACKUP_TABLE_ORDER = [
  'players','seasons','users','season_totals','matchday','draft','sessions','site_settings','news',
  'champion_result','guest_season_stats','membership_requests',
  'tournaments','tournament_participants','tournament_matches',
  'tournament_match_attachments','tournament_match_comments',
  'tournament_groups','tournament_participant_stats','tournament_pool_participants',
  'duels','handoff_requests','match_attachments','match_comments','match_games',
  'tekken_ladder','tekken_duels','tekken_elo_corrections',
];

function escVal(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return String(v);
  if (v instanceof Date) return `'${v.toISOString()}'`;
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function generateSqlDump() {
  const lines = [];
  const stamp = new Date().toISOString();
  lines.push(`-- GOUZEPE backup ${stamp}`);
  lines.push(`-- Generated by Node.js (no pg_dump)`);
  lines.push(`SET session_replication_role = 'replica';`);

  // Récupère les séquences
  const seqRes = await q(`
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema = 'public'
  `);

  for (const tableName of BACKUP_TABLE_ORDER) {
    // Vérifie que la table existe
    const exists = await q(`
      SELECT 1 FROM information_schema.tables
      WHERE table_schema='public' AND table_name=$1
    `, [tableName]);
    if (!exists.rowCount) continue;

    // Colonnes
    const colRes = await q(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name=$1
      ORDER BY ordinal_position
    `, [tableName]);
    const cols = colRes.rows.map(r => r.column_name);
    if (!cols.length) continue;

    const rows = await q(`SELECT * FROM "${tableName}"`);
    lines.push(`\n-- Table: ${tableName} (${rows.rowCount} rows)`);
    lines.push(`TRUNCATE TABLE "${tableName}" RESTART IDENTITY CASCADE;`);

    for (const row of rows.rows) {
      const vals = cols.map(c => escVal(row[c])).join(', ');
      lines.push(`INSERT INTO "${tableName}" (${cols.map(c=>`"${c}"`).join(', ')}) VALUES (${vals});`);
    }
  }

  // Réinitialise les séquences
  lines.push('\n-- Reset sequences');
  for (const seq of seqRes.rows) {
    const sname = seq.sequence_name;
    // Trouve la valeur max actuelle
    try {
      const cur = await q(`SELECT last_value FROM "${sname}"`);
      if (cur.rowCount) lines.push(`SELECT setval('${sname}', ${cur.rows[0].last_value}, true);`);
    } catch (_) {}
  }

  lines.push(`SET session_replication_role = 'origin';`);
  return lines.join('\n');
}

async function restoreFromSqlString(sql) {
  if (!sql || !sql.trim()) throw new Error('SQL vide');
  const client = await pool.connect();
  try {
    const normalized = sql.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // Retire UNIQUEMENT les lignes de commentaire EN TÊTE d'un bloc (le dump place
    // "-- Table: X" juste avant chaque TRUNCATE). Sans ça, le bloc "commentaire +
    // TRUNCATE" était jeté et les TRUNCATE ne s'exécutaient pas -> doublons au restore.
    const cleanStmt = (raw) => String(raw || '').trim().replace(/^(?:[ \t]*--[^\n]*(?:\n|$))+/, '').trim();
    const stmts = [];
    let current = '';
    let inString = false;
    for (let i = 0; i < normalized.length; i++) {
      const ch = normalized[i];
      if (ch === "'" ) {
        if (inString && normalized[i + 1] === "'") {
          current += "''"; i++; continue;
        }
        inString = !inString;
        current += ch;
        continue;
      }
      if (ch === ';' && !inString) {
        const stmt = cleanStmt(current);
        if (stmt && !stmt.startsWith('--')) stmts.push(stmt);
        current = '';
        continue;
      }
      current += ch;
    }
    const last = cleanStmt(current);
    if (last && !last.startsWith('--')) stmts.push(last);

    await client.query('BEGIN');
    await client.query(`SET session_replication_role = 'replica'`);
    for (let si = 0; si < stmts.length; si++) {
      const line = stmts[si];
      if (!line) continue;
      try {
        await client.query(line);
      } catch (stmtErr) {
        console.error(`[RESTORE] stmt #${si} failed:`, line.slice(0, 120));
        console.error(`[RESTORE] error:`, stmtErr.message);
        throw stmtErr;
      }
    }
    await client.query(`SET session_replication_role = 'origin'`);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function listBackups() {
  // Combine: fichiers disque (si dispo) + backups_store en DB
  const result = [];

  // Depuis la DB
  try {
    const r = await q(`SELECT id, name, size_bytes, source, created_at FROM backups_store ORDER BY created_at DESC`);
    for (const row of r.rows) {
      result.push({
        name: row.name,
        sizeBytes: row.size_bytes || 0,
        updatedAt: row.created_at,
        source: row.source || 'manual',
        storage: 'db',
        id: row.id,
      });
    }
  } catch (_) {}

  // Depuis le disque local (fallback Docker)
  try {
    const entries = fs.readdirSync(BACKUP_DIR, { withFileTypes: true })
      .filter(e => e.isFile() && e.name.endsWith('.sql') && !e.name.startsWith('uploaded_'))
      .map(e => {
        const st = fs.statSync(path.join(BACKUP_DIR, e.name));
        return { name: e.name, sizeBytes: st.size, updatedAt: st.mtime.toISOString(), source: e.name.startsWith('auto_') ? 'auto' : 'manual', storage: 'disk' };
      });
    result.push(...entries);
  } catch (_) {}

  // Déduplique : si un backup existe en DB ET sur disque, garde seulement la version DB
  const seen = new Set()
  const deduped = result.filter(b => {
    if (seen.has(b.name)) return false
    seen.add(b.name)
    return true
  })
  deduped.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
  return deduped
}

async function createDatabaseBackup(kind = 'manual') {
  if (backupJobRunning) throw new Error('Une operation de sauvegarde/restauration est deja en cours');
  backupJobRunning = true;
  try {
    const stamp = new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
    const fileName = `${kind}_${stamp}.sql`;

    const sql = await generateSqlDump();
    const sizeBytes = Buffer.byteLength(sql, 'utf8');

    // Stocker en DB (fonctionne sur Render + Neon)
    await q(`
      INSERT INTO backups_store(name, size_bytes, source, data, created_at)
      VALUES($1, $2, $3, $4, now())
    `, [fileName, sizeBytes, kind, sql]);

    // Pruning auto: garde 10 backups auto max
    if (kind === 'auto') {
      await q(`
        DELETE FROM backups_store WHERE id IN (
          SELECT id FROM backups_store WHERE source='auto'
          ORDER BY created_at DESC OFFSET 10
        )
      `);
    }

    // Aussi sur disque si disponible (local Docker)
    try {
      fs.writeFileSync(path.join(BACKUP_DIR, fileName), sql, 'utf8');
    } catch (_) {}

    return { name: fileName, sizeBytes, updatedAt: new Date().toISOString(), source: kind };
  } finally {
    backupJobRunning = false;
  }
}

async function restoreFromBackupName(fileName) {
  if (backupJobRunning) throw new Error('Une operation de sauvegarde/restauration est deja en cours');
  backupJobRunning = true;
  try {
    // Cherche en DB d'abord
    let sql = null;
    const dbRow = await q(`SELECT data FROM backups_store WHERE name=$1 LIMIT 1`, [fileName]);
    if (dbRow.rowCount) {
      sql = dbRow.rows[0].data;
    } else {
      // Fallback disque
      const filePath = path.join(BACKUP_DIR, sanitizeSqlFileName(fileName) || '');
      if (fs.existsSync(filePath)) sql = fs.readFileSync(filePath, 'utf8');
    }
    if (!sql) throw new Error('Backup introuvable: ' + fileName);
    await restoreFromSqlString(sql);
  } finally {
    backupJobRunning = false;
  }
}

function nextAutoBackupDate(from = new Date()) {
  const next = new Date(from);
  next.setUTCSeconds(0, 0);
  next.setUTCHours(BACKUP_AUTO_HOUR, BACKUP_AUTO_MINUTE, 0, 0);
  const shift = (BACKUP_AUTO_DAY - next.getUTCDay() + 7) % 7;
  next.setUTCDate(next.getUTCDate() + shift);
  if (next <= from) next.setUTCDate(next.getUTCDate() + 7);
  return next;
}

async function runAutoBackupTick() {
  if (!AUTO_BACKUP_ENABLED) return;
  const now = new Date();
  if (now.getUTCDay() !== BACKUP_AUTO_DAY) return;
  if (now.getUTCHours() !== BACKUP_AUTO_HOUR) return;
  if (now.getUTCMinutes() !== BACKUP_AUTO_MINUTE) return;

  const slot = now.toISOString().slice(0, 16); // YYYY-MM-DDTHH:mm UTC
  if (slot === lastAutoBackupSlot) return;
  lastAutoBackupSlot = slot;

  try {
    const b = await createDatabaseBackup('auto');
    console.log(`[backup] auto backup created: ${b.name}`);
  } catch (e) {
    console.error('[backup] auto backup failed:', e.message || e);
  }
}

/* ====== Presence (in-memory) ====== */
const PRESENCE_TTL_MS = 70 * 1000;
const presence = { players: new Map() }; // player_id -> lastSeen (ms)

/* ====== Team key helper ====== */
const TEAM_KEY_LEN = parseInt(process.env.TEAM_KEY_LEN || '4', 10);
function teamKey(raw){
  if(!raw) return '';
  let s = String(raw)
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')                 // accents
    .replace(/\p{Emoji_Presentation}|\p{Extended_Pictographic}/gu,'')// emoji/drapeaux
    .toUpperCase()
    .replace(/\b(FC|CF|SC|AC|REAL|THE)\b/g, ' ')
    .replace(/[^A-Z0-9]+/g,'')
    .trim();
  return s.slice(0, TEAM_KEY_LEN);
}

/* ====== Schema (tolérant) ====== */
async function ensureSchema(){
  /* duels */
  await q(`CREATE TABLE IF NOT EXISTS duels(
    id SERIAL PRIMARY KEY,
    p1_id TEXT NOT NULL,
    p2_id TEXT NOT NULL,
    score_a INT NOT NULL,
    score_b INT NOT NULL,
    played_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
  )`);

  /* users (ajouts "soft") */
  await q(`CREATE TABLE IF NOT EXISTS users(
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    player_id TEXT,
    created_at TIMESTAMP DEFAULT now(),
    last_login TIMESTAMP
  )`);
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT now()`);
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMP`);
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS player_id TEXT`);
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT`);
  await q(`
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='id') THEN
      IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relkind='S' AND relname='users_id_seq') THEN
        CREATE SEQUENCE users_id_seq;
      END IF;
      ALTER TABLE users ADD COLUMN id INTEGER;
      ALTER TABLE users ALTER COLUMN id SET DEFAULT nextval('users_id_seq');
      UPDATE users SET id = nextval('users_id_seq') WHERE id IS NULL;
      BEGIN
        ALTER TABLE users ADD PRIMARY KEY (id);
      EXCEPTION WHEN duplicate_table THEN
      END;
    END IF;
  END$$;
  `);

  /* sessions */
  await q(`CREATE TABLE IF NOT EXISTS sessions(
    id TEXT PRIMARY KEY,
    user_id INTEGER,
    device TEXT,
    user_agent TEXT,
    ip TEXT,
    created_at TIMESTAMP DEFAULT now(),
    last_seen TIMESTAMP DEFAULT now(),
    is_active BOOLEAN NOT NULL DEFAULT true,
    revoked_at TIMESTAMP,
    logout_at TIMESTAMP,
    cleaned_after_logout BOOLEAN NOT NULL DEFAULT false
  )`);
  await q(`CREATE INDEX IF NOT EXISTS sessions_user_active ON sessions(user_id) WHERE is_active`);

  /* seasons */
  await q(`CREATE TABLE IF NOT EXISTS seasons(
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ,
    is_closed BOOLEAN NOT NULL DEFAULT false
  )`);
  // Noms de saison saisis entre guillemets ("2025-2026") : on les retire une fois pour toutes
  await q(`UPDATE seasons SET name = btrim(name, ' "''«»') WHERE name ~ '^[ "''«]|[ "''»]$' AND btrim(name, ' "''«»') <> ''`);

  /* matchday */
  await q(`CREATE TABLE IF NOT EXISTS matchday(
    day DATE PRIMARY KEY,
    season_id INTEGER,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  )`);

  /* draft */
  await q(`CREATE TABLE IF NOT EXISTS draft(
    day DATE PRIMARY KEY,
    payload JSONB NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now(),
    author_user_id INTEGER
  )`);
  await q(`CREATE INDEX IF NOT EXISTS draft_author_idx ON draft(author_user_id)`);

  /* players */
  await q(`CREATE TABLE IF NOT EXISTS players(
    player_id TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    role      TEXT NOT NULL DEFAULT 'MEMBRE',
    profile_pic_url TEXT,
    created_at TIMESTAMP DEFAULT now()
  )`);
  await q(`ALTER TABLE players ADD COLUMN IF NOT EXISTS profile_pic_url TEXT`);
  await q(`ALTER TABLE players ADD COLUMN IF NOT EXISTS profile_pic_data TEXT`);
  await q(`ALTER TABLE players ADD COLUMN IF NOT EXISTS profile_pic_mime TEXT`);
  await q(`ALTER TABLE players ADD COLUMN IF NOT EXISTS admission_year INT`);
  await q(`UPDATE players SET admission_year = EXTRACT(YEAR FROM created_at)::INT WHERE admission_year IS NULL`);
  await q(`ALTER TABLE players ADD COLUMN IF NOT EXISTS main_game TEXT NOT NULL DEFAULT 'efoot'`);
  // Date de promotion invité -> membre. NULL = toujours membre (aucun filtrage rétroactif).
  // Sert à exclure définitivement les journées jouées en tant qu'invité des stats/classements/records,
  // même après la promotion (sans ça, un invité promu voit tout son historique de guest recompté d'un coup).
  await q(`ALTER TABLE players ADD COLUMN IF NOT EXISTS member_since TIMESTAMPTZ`);

  /* tournaments (single elimination v1) */
  await q(`CREATE TABLE IF NOT EXISTS tournaments(
    id SERIAL PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'single_elimination',
    status TEXT NOT NULL DEFAULT 'draft',
    starts_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    winner_player_id TEXT REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE SET NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    season_id INTEGER REFERENCES seasons(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (format IN ('single_elimination')),
    CHECK (status IN ('draft','live','completed','archived'))
  )`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS winner_player_id TEXT REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE SET NULL`);
  await q(`CREATE INDEX IF NOT EXISTS tournaments_status_idx ON tournaments(status)`);
  await q(`CREATE INDEX IF NOT EXISTS tournaments_created_at_idx ON tournaments(created_at DESC)`);

  await q(`CREATE TABLE IF NOT EXISTS tournament_participants(
    id SERIAL PRIMARY KEY,
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    seed INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(tournament_id, player_id)
  )`);
  await q(`CREATE UNIQUE INDEX IF NOT EXISTS tournament_participants_seed_uniq
           ON tournament_participants(tournament_id, seed)
           WHERE seed IS NOT NULL`);

  await q(`CREATE TABLE IF NOT EXISTS tournament_matches(
    id SERIAL PRIMARY KEY,
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    round_no INTEGER NOT NULL,
    slot_no INTEGER NOT NULL,
    best_of INTEGER NOT NULL DEFAULT 1,
    p1_participant_id INTEGER REFERENCES tournament_participants(id) ON DELETE SET NULL,
    p2_participant_id INTEGER REFERENCES tournament_participants(id) ON DELETE SET NULL,
    score_p1 INTEGER,
    score_p2 INTEGER,
    winner_participant_id INTEGER REFERENCES tournament_participants(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    walkover BOOLEAN NOT NULL DEFAULT false,
    next_match_id INTEGER REFERENCES tournament_matches(id) ON DELETE SET NULL,
    next_match_slot SMALLINT CHECK (next_match_slot IN (1,2)),
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (round_no > 0),
    CHECK (slot_no > 0),
    CHECK (best_of > 0),
    CHECK (status IN ('pending','ready','completed')),
    UNIQUE(tournament_id, round_no, slot_no)
  )`);
  await q(`CREATE INDEX IF NOT EXISTS tournament_matches_tournament_round_idx
           ON tournament_matches(tournament_id, round_no, slot_no)`);

  /* migrations: nouvelles colonnes pour double élimination */
  await q(`ALTER TABLE tournament_matches
    ADD COLUMN IF NOT EXISTS bracket_side TEXT NOT NULL DEFAULT 'W',
    ADD COLUMN IF NOT EXISTS loser_next_match_id INTEGER REFERENCES tournament_matches(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS loser_next_match_slot SMALLINT`);

  /* migrations: phase de groupe */
  await q(`ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS group_no SMALLINT`);
  await q(`ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS group_no SMALLINT`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS nb_groups SMALLINT`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS qualifiers_per_group SMALLINT`);

  /* migrations: participants libres (style Challonge) */
  await q(`ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT ''`);
  // Backfill display_name from players table for existing participants
  await q(`UPDATE tournament_participants tp SET display_name = COALESCE(p.name, tp.player_id)
    FROM players p WHERE p.player_id = tp.player_id AND tp.display_name = ''`);
  // Make player_id optional
  await q(`DO $$ BEGIN ALTER TABLE tournament_participants ALTER COLUMN player_id DROP NOT NULL;
    EXCEPTION WHEN OTHERS THEN NULL; END$$`);
  // Drop old unique on (tournament_id, player_id) â€” incompatible avec NULLs multiples
  await q(`ALTER TABLE tournament_participants DROP CONSTRAINT IF EXISTS tournament_participants_tournament_id_player_id_key`);
  // New unique: un nom unique (insensible casse) par tournoi
  await q(`CREATE UNIQUE INDEX IF NOT EXISTS tp_display_name_uniq
    ON tournament_participants(tournament_id, lower(display_name))`);
  // winner_name text sur tournaments (remplace le JOIN players pour le vainqueur)
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS winner_name TEXT`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS member_tournament BOOLEAN NOT NULL DEFAULT true`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS day_comment TEXT`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS rr_match_mode TEXT NOT NULL DEFAULT 'single'`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS category TEXT`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS rr_standings_mode TEXT NOT NULL DEFAULT 'goals'`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS season_id INTEGER REFERENCES seasons(id) ON DELETE SET NULL`);
  await q(`CREATE INDEX IF NOT EXISTS tournaments_season_idx ON tournaments(season_id)`);
  /* migration: tournoi comptant pour le titre D1 */
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS counts_for_title BOOLEAN NOT NULL DEFAULT FALSE`);
  /* migration: pole de jeu (efoot / tekken) */
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS game_type TEXT NOT NULL DEFAULT 'efoot'`);
  /* migration: journées Tekken = tournois « kind=journee » rattachés à une saison, avec barème de points */
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'tournament'`);
  await q(`ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS scoring JSONB`);
  await q(`CREATE INDEX IF NOT EXISTS tournaments_game_kind_season_idx ON tournaments(game_type, kind, season_id)`);
  // Tekken n'a pas de notion de "buts" : le classement round robin / groupes y est toujours aux victoires.
  await q(`UPDATE tournaments SET rr_standings_mode='wins' WHERE game_type='tekken' AND rr_standings_mode <> 'wins'`);
  // Backfill winner_name depuis winner_player_id existants
  await q(`UPDATE tournaments t SET winner_name = p.name
    FROM players p WHERE p.player_id = t.winner_player_id AND t.winner_name IS NULL`);

  /* migration: contrainte format étendue */
  await q(`DO $$
  DECLARE v_cname TEXT;
  BEGIN
    SELECT constraint_name INTO v_cname
    FROM information_schema.table_constraints
    WHERE table_name='tournaments' AND constraint_type='CHECK'
      AND constraint_name ILIKE '%format%' LIMIT 1;
    IF v_cname IS NOT NULL THEN
      EXECUTE format('ALTER TABLE tournaments DROP CONSTRAINT %I', v_cname);
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END$$`);
  await q(`DO $$
  BEGIN
    ALTER TABLE tournaments ADD CONSTRAINT tournaments_format_chk
      CHECK (format IN ('single_elimination','round_robin','double_elimination','groups_knockout'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END$$`);
  await q(`DO $$
  BEGIN
    ALTER TABLE tournaments ADD CONSTRAINT tournaments_rr_match_mode_chk
      CHECK (rr_match_mode IN ('single','home_away'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END$$`);
  await q(`DO $$
  BEGIN
    ALTER TABLE tournaments ADD CONSTRAINT tournaments_rr_standings_mode_chk
      CHECK (rr_standings_mode IN ('goals','wins'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END$$`);

  /* migration: contrainte status étendue (ajout cancelled) */
  await q(`DO $$
  DECLARE v_cname TEXT;
  BEGIN
    SELECT constraint_name INTO v_cname
    FROM information_schema.table_constraints
    WHERE table_name='tournaments' AND constraint_type='CHECK'
      AND (constraint_name ILIKE '%status%' OR constraint_name ILIKE '%tournaments_status_chk%') LIMIT 1;
    IF v_cname IS NOT NULL THEN
      EXECUTE format('ALTER TABLE tournaments DROP CONSTRAINT %I', v_cname);
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END$$`);
  await q(`DO $$
  BEGIN
    ALTER TABLE tournaments ADD CONSTRAINT tournaments_status_chk
      CHECK (status IN ('draft','live','completed','archived','cancelled'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END$$`);

  /* table stockage backups en DB (Render/Neon compatible, sans disque) */
  await q(`CREATE TABLE IF NOT EXISTS backups_store (
    id         SERIAL PRIMARY KEY,
    name       TEXT NOT NULL,
    size_bytes INTEGER,
    source     TEXT DEFAULT 'manual',
    data       TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_backups_store_created ON backups_store(created_at DESC)`);

  /* table demandes de membre */
  await q(`CREATE TABLE IF NOT EXISTS membership_requests (
    id          SERIAL PRIMARY KEY,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL,
    message     TEXT,
    extra       JSONB,
    status      TEXT NOT NULL DEFAULT 'pending',
    created_at  TIMESTAMPTZ DEFAULT now(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by INTEGER,
    CONSTRAINT membership_requests_status_chk CHECK (status IN ('pending','approved','rejected'))
  )`);
  await q(`ALTER TABLE membership_requests ADD COLUMN IF NOT EXISTS extra JSONB`);
  // Trace le joueur créé lors de l'approbation (traçabilité — pas de FK stricte,
  // la demande reste consultable même si le joueur est supprimé plus tard).
  await q(`ALTER TABLE membership_requests ADD COLUMN IF NOT EXISTS player_id TEXT`);
  // Message de refus renvoyé par mail au demandeur.
  await q(`ALTER TABLE membership_requests ADD COLUMN IF NOT EXISTS review_message TEXT`);
  await q(`CREATE INDEX IF NOT EXISTS idx_membership_requests_status ON membership_requests(status)`);

  /* table réglages du site (mini-CMS apparence/contenu) — un seul document */
  await q(`CREATE TABLE IF NOT EXISTS site_settings (
    id         INTEGER PRIMARY KEY DEFAULT 1,
    data       JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT site_settings_single CHECK (id = 1)
  )`);
  await q(`INSERT INTO site_settings (id, data) VALUES (1, '{}'::jsonb) ON CONFLICT (id) DO NOTHING`);

  /* Actualités / annonces du club */
  await q(`CREATE TABLE IF NOT EXISTS news (
    id         SERIAL PRIMARY KEY,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL DEFAULT '',
    tag        TEXT,
    pinned     BOOLEAN NOT NULL DEFAULT false,
    published  BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);

  /* table stats invités — VESTIGIALE : le classement invités est désormais
     calculé en direct (computeGuestStandings). Conservée volontairement (plus
     écrite ni lue par l'app) pour ne pas casser la restauration d'anciens
     backups qui la référencent (cf. BACKUP_TABLE_ORDER). Ne pas dropper. */
  await q(`CREATE TABLE IF NOT EXISTS guest_season_stats (
    player_id  TEXT NOT NULL,
    season_id  INTEGER NOT NULL,
    journees   INTEGER NOT NULL DEFAULT 0,
    pts        INTEGER NOT NULL DEFAULT 0,
    wins       INTEGER NOT NULL DEFAULT 0,
    draws      INTEGER NOT NULL DEFAULT 0,
    losses     INTEGER NOT NULL DEFAULT 0,
    bp         INTEGER NOT NULL DEFAULT 0,
    bc         INTEGER NOT NULL DEFAULT 0,
    last_date  DATE,
    last_div   TEXT,
    last_rank  INTEGER,
    last_total INTEGER,
    updated_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (player_id, season_id)
  )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_guest_stats_season ON guest_season_stats(season_id)`);

  /* ── Tekken : ladder ELO + duels ────────────────────────────────── */
  await q(`CREATE TABLE IF NOT EXISTS tekken_ladder (
    player_id   TEXT PRIMARY KEY REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE CASCADE,
    elo         INTEGER NOT NULL DEFAULT 1200,
    wins        INTEGER NOT NULL DEFAULT 0,
    losses      INTEGER NOT NULL DEFAULT 0,
    streak      INTEGER NOT NULL DEFAULT 0,
    best_streak INTEGER NOT NULL DEFAULT 0,
    peak_elo    INTEGER NOT NULL DEFAULT 1200,
    joined_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);

  await q(`CREATE TABLE IF NOT EXISTS tekken_duels (
    id          SERIAL PRIMARY KEY,
    p1_id       TEXT NOT NULL REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE CASCADE,
    p2_id       TEXT NOT NULL REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE CASCADE,
    score_p1    INTEGER NOT NULL,
    score_p2    INTEGER NOT NULL,
    best_of     INTEGER NOT NULL DEFAULT 3,
    winner_id   TEXT REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE SET NULL,
    elo_p1_before INTEGER,
    elo_p2_before INTEGER,
    elo_p1_after  INTEGER,
    elo_p2_after  INTEGER,
    played_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_tekken_duels_played ON tekken_duels(played_at DESC)`);
  await q(`CREATE INDEX IF NOT EXISTS idx_tekken_duels_p1 ON tekken_duels(p1_id)`);
  await q(`CREATE INDEX IF NOT EXISTS idx_tekken_duels_p2 ON tekken_duels(p2_id)`);

  /* migration : ELO auto depuis les matchs de tournoi Tekken (en plus des duels libres) */
  await q(`ALTER TABLE tekken_duels ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'duel'`);
  await q(`DO $$ BEGIN
    ALTER TABLE tekken_duels ADD CONSTRAINT tekken_duels_source_chk CHECK (source IN ('duel','tournament'));
  EXCEPTION WHEN duplicate_object THEN NULL; END$$`);
  await q(`ALTER TABLE tekken_duels ADD COLUMN IF NOT EXISTS tournament_id INTEGER REFERENCES tournaments(id) ON DELETE SET NULL`);
  await q(`ALTER TABLE tekken_duels ADD COLUMN IF NOT EXISTS tournament_match_id INTEGER REFERENCES tournament_matches(id) ON DELETE SET NULL`);
  // Un seul enregistrement ELO par match de tournoi (empêche un double-comptage si le hook est rejoué).
  await q(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_tekken_duels_tournament_match
           ON tekken_duels(tournament_match_id) WHERE tournament_match_id IS NOT NULL`);

  /* correctifs manuels d'ELO — action explicite tracée, plus de champ ELO libre-service */
  await q(`CREATE TABLE IF NOT EXISTS tekken_elo_corrections (
    id           SERIAL PRIMARY KEY,
    player_id    TEXT NOT NULL REFERENCES players(player_id) ON UPDATE CASCADE ON DELETE CASCADE,
    elo_before   INTEGER NOT NULL,
    elo_after    INTEGER NOT NULL,
    reason       TEXT NOT NULL,
    corrected_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    corrected_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_tekken_elo_corrections_player ON tekken_elo_corrections(player_id)`);

  /* seed admin (optional) */
  const seedAdmin = process.env.SEED_ADMIN_ON_BOOT === 'true';
  if (seedAdmin) {
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@gz.local';
    const adminPass  = process.env.ADMIN_PASSWORD || 'Admin123';
    const row = await q(`SELECT id FROM users WHERE email=$1`,[adminEmail]);
    if(row.rowCount===0){
      const hash = await bcrypt.hash(adminPass,10);
      await q(`INSERT INTO users(email,password_hash,role) VALUES ($1,$2,'admin')`,[adminEmail,hash]);
      console.log(`Seed admin user ${adminEmail}`);
    }
  }

  /* season par défaut */
  const s = await q(`SELECT id FROM seasons WHERE is_closed=false ORDER BY id DESC LIMIT 1`);
  let activeSeasonId = s.rows[0]?.id || null;
  if (s.rowCount === 0) {
    const ins = await q(`INSERT INTO seasons(name,is_closed) VALUES ('Saison courante', false) RETURNING id`);
    activeSeasonId = ins.rows[0]?.id || null;
  }
  if (activeSeasonId) {
    await q(`UPDATE tournaments SET season_id=$1 WHERE season_id IS NULL`, [activeSeasonId]);
  }
}

/* ====== Auth & sessions ====== */
function signToken(user, sessionId){
  return jwt.sign(
    { uid:user.id, role:user.role, email:user.email, sid:sessionId },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}
function auth(req,res,next){
  (async ()=>{
    try{
      const h=req.headers.authorization||'';
      const tok=h.startsWith('Bearer ')?h.slice(7):'';
      if(!tok) return bad(res,401,'No token');
      const p = jwt.verify(tok, JWT_SECRET);

      const r = await q(`SELECT is_active,last_seen FROM sessions WHERE id=$1`, [p.sid]);
      if(!r.rowCount || !r.rows[0].is_active) return bad(res,401,'Session revoked');

      const last = r.rows[0].last_seen;
      if (last && Date.now() - new Date(last).getTime() > 24*3600*1000){
        await q(`UPDATE sessions SET is_active=false, revoked_at=now() WHERE id=$1`, [p.sid]);
        return bad(res,401,'Session expired');
      }

      req.user = p;
      q(`UPDATE sessions SET last_seen=now(), ip=$2, user_agent=$3 WHERE id=$1`,
        [p.sid, clientIp(req), (req.headers['user-agent']||'').slice(0,200)]).catch(()=>{});
      next();
    }catch(e){ return bad(res,401,'Invalid token'); }
  })();
}
function adminOnly(req,res,next){
  if((req.user?.role||'member')!=='admin') return bad(res,403,'Admin only');
  next();
}

/* ====== Health ====== */
app.get('/healthz', (_req,res)=> ok(res,{ ok:true, service:'gouzepe-api', ts:Date.now() }));
app.get('/health',  (_req,res)=> ok(res,{ ok:true, service:'gouzepe-api', ts:Date.now() }));

/* ====== Rate limiter (in-memory, no dep) ====== */
const _rlStore = new Map()
function makeRateLimit(maxReqs, windowMs) {
  return function rateLimit(req, res, next) {
    const key = req.ip || 'unknown'
    const now = Date.now()
    let entry = _rlStore.get(key)
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs }
      _rlStore.set(key, entry)
    }
    entry.count++
    if (entry.count > maxReqs) {
      res.set('Retry-After', Math.ceil((entry.resetAt - now) / 1000))
      return res.status(429).json({ error: 'Trop de tentatives. Réessayez plus tard.' })
    }
    next()
  }
}
const loginRateLimit = makeRateLimit(10, 15 * 60 * 1000) // 10 essais / 15 min par IP

/* ====== Auth (single-session simple) ====== */
app.post('/auth/login', loginRateLimit, async (req,res)=>{
  let {email,password}=req.body||{};
  email = normEmail(email);
  if(!email||!password) return bad(res,400,'email/password requis');

  const r=await q(`SELECT id,email,role,password_hash FROM users WHERE email=$1`,[email]);
  // Message générique volontaire dans les deux cas (email inconnu / mot de passe faux) :
  // évite de révéler si un email est enregistré (énumération de comptes).
  if(r.rowCount===0) return bad(res,401,'Utilisateur ou mot de passe incorrect');
  const u=r.rows[0];
  const match = await bcrypt.compare(password, u.password_hash);
  if(!match) return bad(res,401,'Utilisateur ou mot de passe incorrect');

  await q(`UPDATE sessions SET is_active=false, revoked_at=now() WHERE user_id=$1 AND is_active=true`, [u.id]);

  const sid = newId();
  await q(`INSERT INTO sessions(id,user_id,device,user_agent,ip) VALUES ($1,$2,$3,$4,$5)`,
    [sid, u.id, deviceLabel(req), (req.headers['user-agent']||'').slice(0,200), clientIp(req)]);

  const token = signToken(u, sid);
  await q(`UPDATE users SET last_login=now() WHERE id=$1`, [u.id]);
  ok(res,{ token, user:{id:u.id,email:u.email,role:u.role}, expHours:24 });
});
app.get('/auth/me', auth, async (req,res)=>{
  const r=await q(`
    SELECT u.id, u.email, u.role, u.player_id, COALESCE(p.main_game, 'efoot') AS main_game
    FROM users u LEFT JOIN players p ON p.player_id = u.player_id
    WHERE u.id=$1
  `,[req.user.uid]);
  if(!r.rowCount) return bad(res,404,'User not found');
  ok(res,{ user:r.rows[0] });
});
app.post('/auth/logout', auth, async (req,res)=>{
  await q(`UPDATE sessions SET is_active=false, revoked_at=now(), logout_at=now() WHERE id=$1`, [req.user.sid]);
  ok(res,{ ok:true });
});

/* ====== Presence ====== */
async function getLinkedPlayerId(userId){
  const r=await q(`SELECT player_id FROM users WHERE id=$1`,[userId]);
  return r.rows[0]?.player_id || null;
}
app.post('/presence/ping', auth, async (req,res)=>{
  const pid = await getLinkedPlayerId(req.user.uid);
  if(pid){ presence.players.set(pid, Date.now()); }
  ok(res,{ ok:true, now:Date.now() });
});
app.get('/presence/online', auth, async (_req,res)=>{
  const now=Date.now();
  const online=[];
  for(const [pid,ts] of presence.players){
    if(now - ts < PRESENCE_TTL_MS) online.push({ player_id:pid, lastSeen:ts });
  }
  ok(res,{ online });
});

/* ====== Admin users ====== */
app.get('/admin/users', auth, adminOnly, async (_req,res)=>{
  const r=await q(`SELECT id,email,role,player_id,created_at FROM users ORDER BY created_at DESC NULLS LAST, id DESC`);
  ok(res,{ users:r.rows });
});
app.post('/admin/users', auth, adminOnly, async (req,res)=>{
  let { email, password, role } = req.body||{};
  email = normEmail(email);
  role = (role||'member').toLowerCase()==='admin'?'admin':'member';
  if(!email||!password) return bad(res,400,'email/password requis');
  try{
    const hash=await bcrypt.hash(password,10);
    const r=await q(`INSERT INTO users(email,password_hash,role) VALUES ($1,$2,$3)
                     ON CONFLICT(email) DO UPDATE SET password_hash=EXCLUDED.password_hash, role=EXCLUDED.role
                     RETURNING id,email,role,created_at`,[email,hash,role]);
    ok(res,{ user:r.rows[0] });
  }catch(e){
    if(e.code==='23505') return bad(res,409,'email déjÃ  utilisé');
    throw e;
  }
});
app.put('/admin/users/:id', auth, adminOnly, async (req,res)=>{
  const id=+req.params.id;
  let { email, role, password, player_id } = req.body||{};
  email = email ? normEmail(email) : undefined;
  const u=(await q(`SELECT id,email,role,player_id FROM users WHERE id=$1`,[id])).rows[0];
  if(!u) return bad(res,404,'introuvable');
  const newEmail = email || u.email;
  const newRole  = (role||u.role)==='admin'?'admin':'member';

  // player_id : n'est modifié que si la clé est présente dans le body (permet de
  // distinguer "ne pas toucher" de "délier" — le front envoie toujours la clé).
  let newPlayerId = u.player_id;
  if (Object.prototype.hasOwnProperty.call(req.body||{}, 'player_id')) {
    const trimmed = player_id ? String(player_id).trim() : '';
    if (!trimmed) {
      newPlayerId = null; // délier
    } else {
      const pcheck = await q(`SELECT player_id FROM players WHERE player_id=$1`,[trimmed]);
      if (!pcheck.rowCount) return bad(res,404,'Joueur introuvable');
      const conflict = await q(`SELECT id FROM users WHERE player_id=$1 AND id<>$2`,[trimmed,id]);
      if (conflict.rowCount) return bad(res,409,'Ce joueur est déjà lié à un autre compte');
      newPlayerId = trimmed;
    }
  }

  try {
    if(password){
      const hash=await bcrypt.hash(password,10);
      await q(`UPDATE users SET email=$1, role=$2, password_hash=$3, player_id=$4 WHERE id=$5`,[newEmail,newRole,hash,newPlayerId,id]);
    }else{
      await q(`UPDATE users SET email=$1, role=$2, player_id=$3 WHERE id=$4`,[newEmail,newRole,newPlayerId,id]);
    }
  } catch (e) {
    if (e.code === '23505') return bad(res,409,'Ce joueur est déjà lié à un autre compte');
    if (e.code === '23503') return bad(res,404,'Joueur introuvable');
    console.error('PUT /admin/users/:id', e);
    return bad(res,500,'Enregistrement impossible');
  }
  const r=await q(`SELECT id,email,role,player_id,created_at FROM users WHERE id=$1`,[id]);
  ok(res,{ user:r.rows[0] });
});
app.delete('/admin/users/:id', auth, adminOnly, async (req,res)=>{
  await q(`DELETE FROM users WHERE id=$1`,[+req.params.id]);
  ok(res,{ ok:true });
});

/* ====== Admin backups ====== */
app.get('/admin/backups', auth, adminOnly, async (_req, res) => {
  try {
    const nextRun = AUTO_BACKUP_ENABLED ? nextAutoBackupDate() : null;
    ok(res, {
      backups: await listBackups(),
      running: backupJobRunning,
      schedule: {
        enabled: AUTO_BACKUP_ENABLED,
        dayOfWeek: BACKUP_AUTO_DAY,
        hour: BACKUP_AUTO_HOUR,
        minute: BACKUP_AUTO_MINUTE,
        nextRun: nextRun ? nextRun.toISOString() : null,
        timezone: 'UTC',
      }
    });
  } catch (e) {
    bad(res, 500, e.message || 'Erreur backup');
  }
});

app.post('/admin/backups/create', auth, adminOnly, async (_req, res) => {
  try {
    const backup = await createDatabaseBackup('manual');
    ok(res, { ok: true, backup });
  } catch (e) {
    bad(res, 500, e.message || 'Creation sauvegarde impossible');
  }
});

// Téléchargement — sert depuis DB ou disque
app.get('/admin/backups/:fileName/download', auth, adminOnly, async (req, res) => {
  try {
    const fileName = sanitizeSqlFileName(req.params.fileName);
    if (!fileName) return bad(res, 400, 'Nom invalide');

    // Cherche en DB
    const dbRow = await q(`SELECT data FROM backups_store WHERE name=$1 LIMIT 1`, [fileName]);
    if (dbRow.rowCount) {
      res.setHeader('Content-Type', 'application/sql');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(dbRow.rows[0].data);
    }

    // Fallback disque
    const fullPath = path.join(BACKUP_DIR, fileName);
    if (fs.existsSync(fullPath)) return res.download(fullPath, fileName);

    bad(res, 404, 'Backup introuvable');
  } catch (e) {
    bad(res, 500, e.message || 'Erreur téléchargement');
  }
});

app.delete('/admin/backups/:fileName', auth, adminOnly, async (req, res) => {
  try {
    if (backupJobRunning) return bad(res, 409, 'Operation sauvegarde/restauration en cours');
    const fileName = sanitizeSqlFileName(req.params.fileName);
    if (!fileName) return bad(res, 400, 'Nom invalide');

    // Supprime en DB
    await q(`DELETE FROM backups_store WHERE name=$1`, [fileName]);

    // Supprime sur disque si présent
    const fullPath = path.join(BACKUP_DIR, fileName);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);

    ok(res, { ok: true, deleted: fileName });
  } catch (e) {
    bad(res, 500, e.message || 'Suppression impossible');
  }
});

app.post('/admin/backups/restore-existing', auth, adminOnly, async (req, res) => {
  try {
    const fileName = String(req.body?.file || '');
    await restoreFromBackupName(fileName);
    ok(res, { ok: true, restoredFrom: fileName });
  } catch (e) {
    bad(res, 500, e.message || 'Restauration impossible');
  }
});

app.post('/admin/backups/restore-upload', auth, adminOnly, restoreUpload.single('sqlFile'), async (req, res) => {
  try {
    if (!req.file) return bad(res, 400, 'Fichier .sql requis');
    const sql = fs.readFileSync(req.file.path, 'utf8');
    // Nettoyage fichier temporaire
    try { fs.unlinkSync(req.file.path); } catch (_) {}

    if (backupJobRunning) return bad(res, 409, 'Operation sauvegarde/restauration en cours');
    backupJobRunning = true;
    try {
      await restoreFromSqlString(sql);
    } finally {
      backupJobRunning = false;
    }

    ok(res, { ok: true, restoredFrom: req.file.originalname });
  } catch (e) {
    if (req.file?.path) try { fs.unlinkSync(req.file.path); } catch (_) {}
    bad(res, 500, e.message || 'Restauration upload impossible');
  }
});

/* ====== Tournaments (single elimination v1) ====== */
function sanitizeTournamentName(raw) {
  const name = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!name) return '';
  return name.slice(0, 120);
}

function slugifyTournamentName(raw) {
  const base = sanitizeTournamentName(raw)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || 'tournoi'}-${suffix}`;
}

function nextPowerOfTwo(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function seededBracketOrder(size) {
  if (size <= 1) return [1];
  let arr = [1, 2];
  let current = 2;
  while (current < size) {
    const max = current * 2 + 1;
    const next = [];
    for (const v of arr) {
      next.push(v);
      next.push(max - v);
    }
    arr = next;
    current *= 2;
  }
  return arr;
}

function parseScoreValue(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return null;
  return n;
}

async function getTournamentBundle(tournamentId) {
  const t = await q(`
    SELECT
      t.id, t.slug, t.name, t.format, t.status, t.starts_at, t.ended_at,
      t.winner_name, t.member_tournament, t.counts_for_title, t.day_comment, t.season_id,
      t.rr_match_mode, t.rr_standings_mode,
      t.nb_groups, t.qualifiers_per_group,
      t.game_type, t.kind, t.scoring,
      t.created_at, t.updated_at,
      (SELECT COUNT(*)::int FROM tournament_participants tp WHERE tp.tournament_id=t.id) AS participants_count
    FROM tournaments t
    WHERE t.id=$1
  `, [tournamentId]);
  if (!t.rowCount) return null;

  const participants = await q(`
    SELECT tp.id, tp.display_name AS name, tp.display_name, tp.player_id, tp.seed, tp.group_no
    FROM tournament_participants tp
    WHERE tp.tournament_id=$1
    ORDER BY tp.seed ASC NULLS LAST, tp.id ASC
  `, [tournamentId]);

  const matches = await q(`
    SELECT
      m.id, m.round_no, m.slot_no, m.group_no, m.best_of, m.score_p1, m.score_p2, m.status,
      m.walkover, m.next_match_id, m.next_match_slot, m.started_at, m.finished_at,
      m.bracket_side, m.loser_next_match_id, m.loser_next_match_slot,
      m.p1_participant_id, m.p2_participant_id, m.winner_participant_id,
      tp1.display_name AS p1_name,
      tp2.display_name AS p2_name,
      tpw.display_name AS winner_name,
      tp1.player_id AS p1_player_id,
      tp2.player_id AS p2_player_id,
      tpw.player_id AS winner_player_id
    FROM tournament_matches m
    LEFT JOIN tournament_participants tp1 ON tp1.id=m.p1_participant_id
    LEFT JOIN tournament_participants tp2 ON tp2.id=m.p2_participant_id
    LEFT JOIN tournament_participants tpw ON tpw.id=m.winner_participant_id
    WHERE m.tournament_id=$1
    ORDER BY m.round_no ASC, m.slot_no ASC
  `, [tournamentId]);

  return {
    tournament: t.rows[0],
    participants: participants.rows,
    matches: matches.rows,
  };
}

function normalizeDateKey(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const short = raw.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(short)) return short;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function emitTournamentRealtime(tournamentLike, reason = 'updated') {
  const t = tournamentLike?.tournament || tournamentLike || {};
  const tournamentId = Number(t.id);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) return;

  const day = normalizeDateKey(t.starts_at);
  const payload = {
    tournamentId,
    reason,
    status: t.status || null,
    member_tournament: t.member_tournament !== false,
    date: day || null,
    at: new Date().toISOString(),
  };

  // Un seul envoi, à tous les clients : l'ancien code émettait aussi vers la salle du tournoi, si
  // bien qu'un client déjà dans cette salle recevait chaque événement en double (deux rechargements).
  io.emit('tournament:changed', payload);
  if (day) io.emit('tournaments:day:update', payload);
}

async function assignWinnerToNextMatch(client, tournamentId, matchRow, winnerParticipantId) {
  if (!matchRow.next_match_id) {
    // Ne pas marquer terminé si c'est un match de phase de groupe
    if (matchRow.bracket_side === 'G') return;
    await client.query(`
      UPDATE tournaments t
      SET
        winner_name = tp.display_name,
        status='completed',
        ended_at=COALESCE(t.ended_at, now()),
        updated_at=now()
      FROM tournament_participants tp
      WHERE t.id=$1 AND tp.id=$2
    `, [tournamentId, winnerParticipantId]);
    return;
  }

  const next = await client.query(`
    SELECT id, status, p1_participant_id, p2_participant_id
    FROM tournament_matches
    WHERE id=$1 AND tournament_id=$2
    FOR UPDATE
  `, [matchRow.next_match_id, tournamentId]);
  if (!next.rowCount) return;
  const nx = next.rows[0];
  const slotCol = matchRow.next_match_slot === 2 ? 'p2_participant_id' : 'p1_participant_id';
  const existing = slotCol === 'p1_participant_id' ? nx.p1_participant_id : nx.p2_participant_id;
  if (existing && existing !== winnerParticipantId) {
    throw new Error('Bracket inconsistant: slot suivant déjÃ  occupé');
  }

  let p1 = nx.p1_participant_id;
  let p2 = nx.p2_participant_id;
  if (slotCol === 'p1_participant_id') p1 = winnerParticipantId;
  else p2 = winnerParticipantId;

  const newStatus = nx.status === 'completed' ? nx.status : (p1 && p2 ? 'ready' : 'pending');
  await client.query(`
    UPDATE tournament_matches
    SET p1_participant_id=$1, p2_participant_id=$2, status=$3, updated_at=now()
    WHERE id=$4
  `, [p1, p2, newStatus, nx.id]);
}

/* Réinitialise en cascade tous les matchs downstream qui dépendaient d'un participant */
async function cascadeResetWinner(client, tournamentId, startNextMatchId, removedParticipantId) {
  const queue = [];
  const visited = new Set();
  if (startNextMatchId && removedParticipantId) {
    queue.push({ matchId: startNextMatchId, participantId: removedParticipantId });
  }

  while (queue.length) {
    const current = queue.shift();
    if (!current?.matchId || !current?.participantId) continue;

    const visitKey = `${current.matchId}:${current.participantId}`;
    if (visited.has(visitKey)) continue;
    visited.add(visitKey);

    const r = await client.query(`
      SELECT id, p1_participant_id, p2_participant_id, winner_participant_id,
             status, next_match_id, loser_next_match_id
      FROM tournament_matches WHERE id=$1 AND tournament_id=$2 FOR UPDATE
    `, [current.matchId, tournamentId]);
    if (!r.rowCount) continue;
    const nx = r.rows[0];

    const isP1 = nx.p1_participant_id === current.participantId;
    const isP2 = nx.p2_participant_id === current.participantId;
    if (!isP1 && !isP2) continue;

    const previousWinner = nx.winner_participant_id;
    const previousLoser = previousWinner
      ? (previousWinner === nx.p1_participant_id ? nx.p2_participant_id : nx.p1_participant_id)
      : null;
    const slotCol = isP1 ? 'p1_participant_id' : 'p2_participant_id';

    await client.query(`
      UPDATE tournament_matches
      SET ${slotCol}=NULL, winner_participant_id=NULL, score_p1=NULL, score_p2=NULL,
          status='pending', walkover=false, finished_at=NULL, updated_at=now()
      WHERE id=$1
    `, [nx.id]);

    // Si le tournoi avait été complété par ce participant, le remettre live
    await client.query(`
      UPDATE tournaments SET status='live', winner_name=NULL, ended_at=NULL, updated_at=now()
      WHERE id=$1 AND status='completed'
    `, [tournamentId]);

    if (previousWinner && nx.next_match_id) {
      queue.push({ matchId: nx.next_match_id, participantId: previousWinner });
    }
    if (previousLoser && nx.loser_next_match_id) {
      queue.push({ matchId: nx.loser_next_match_id, participantId: previousLoser });
    }
  }
}

async function resolveLoserRoute(client, tournamentId, matchRow) {
  let targetMatchId = Number(matchRow?.loser_next_match_id || 0) || null;
  let targetSlot = Number(matchRow?.loser_next_match_slot || 1) === 2 ? 2 : 1;

  const side = String(matchRow?.bracket_side || '').toUpperCase();
  if (side !== 'W') return { targetMatchId, targetSlot };

  const wbRound = Number(matchRow?.round_no || 0);
  const wbSlot = Number(matchRow?.slot_no || 0);
  if (!Number.isInteger(wbRound) || wbRound <= 0 || !Number.isInteger(wbSlot) || wbSlot <= 0) {
    return { targetMatchId, targetSlot };
  }

  const maxWbRes = await client.query(`
    SELECT MAX(round_no)::int AS max_round
    FROM tournament_matches
    WHERE tournament_id=$1 AND bracket_side='W'
  `, [tournamentId]);
  const wbMaxRound = Number(maxWbRes.rows?.[0]?.max_round || 0);
  if (!wbMaxRound) return { targetMatchId, targetSlot };

  // 🔧 FIX: Handle 2-player edge case (WB final only, no LB needed)
  if (wbMaxRound === 1) {
    // Only 2 players: WB final is the only match, no loser route
    return { targetMatchId: null, targetSlot };
  }

  let expectedLbRound;
  let expectedLbSlot;
  let expectedLbEntrySlot;

  if (wbRound === 1) {
    expectedLbRound = 11;
    expectedLbSlot = Math.ceil(wbSlot / 2);
    expectedLbEntrySlot = wbSlot % 2 === 1 ? 1 : 2;
  } else if (wbRound < wbMaxRound) {
    // WB round r losers feed LB round k = 2*(r-1), i.e. round_no = 10 + k.
    expectedLbRound = 10 + (2 * (wbRound - 1));
    expectedLbSlot = wbSlot;
    expectedLbEntrySlot = 2;
  } else {
    // WB final loser feeds LB final as slot 2.
    expectedLbRound = 10 + (2 * (wbMaxRound - 1));
    expectedLbSlot = 1;
    expectedLbEntrySlot = 2;
  }

  const lb = await client.query(`
    SELECT id
    FROM tournament_matches
    WHERE tournament_id=$1 AND bracket_side='L' AND round_no=$2 AND slot_no=$3
    LIMIT 1
  `, [tournamentId, expectedLbRound, expectedLbSlot]);

  if (!lb.rowCount) return { targetMatchId, targetSlot };

  const expectedMatchId = lb.rows[0].id;
  if (targetMatchId !== expectedMatchId || targetSlot !== expectedLbEntrySlot) {
    await client.query(`
      UPDATE tournament_matches
      SET loser_next_match_id=$1, loser_next_match_slot=$2, updated_at=now()
      WHERE id=$3
    `, [expectedMatchId, expectedLbEntrySlot, matchRow.id]);
    targetMatchId = expectedMatchId;
    targetSlot = expectedLbEntrySlot;
  }

  return { targetMatchId, targetSlot };
}

async function autoAdvanceWalkovers(client, tournamentId) {
  function feederCanStillProduce(rows, feeder) {
    if (!feeder || feeder.status === 'completed') return false;
    if (feeder.p1_participant_id || feeder.p2_participant_id) return true;
    const upstream = rows.filter(
      (other) => other.next_match_id === feeder.id || other.loser_next_match_id === feeder.id
    );
    if (!upstream.length) return false;
    return upstream.some((other) => other.status !== 'completed');
  }

  for (;;) {
    const rows = await client.query(`
      SELECT id, tournament_id, round_no, slot_no, p1_participant_id, p2_participant_id, status,
             next_match_id, next_match_slot, bracket_side, loser_next_match_id, loser_next_match_slot
      FROM tournament_matches
      WHERE tournament_id=$1
      ORDER BY round_no ASC, slot_no ASC
      FOR UPDATE
    `, [tournamentId]);

    let progressed = false;
    for (const m of rows.rows) {
      if (m.status === 'completed') continue;
      const hasP1 = !!m.p1_participant_id;
      const hasP2 = !!m.p2_participant_id;
      if ((hasP1 ? 1 : 0) + (hasP2 ? 1 : 0) !== 1) continue;

      // Ne pas auto-compléter si un match amont (winner ou loser route) n'est pas terminé
      const hasPendingFeeder = rows.rows.some((other) => {
        if (!(other.next_match_id === m.id || other.loser_next_match_id === m.id)) return false;
        return feederCanStillProduce(rows.rows, other);
      });
      if (hasPendingFeeder) continue;

      const winner = m.p1_participant_id || m.p2_participant_id;
      const score1 = m.p1_participant_id ? 1 : 0;
      const score2 = m.p2_participant_id ? 1 : 0;
      await client.query(`
        UPDATE tournament_matches
        SET winner_participant_id=$1, score_p1=$2, score_p2=$3, status='completed',
            walkover=true, finished_at=COALESCE(finished_at, now()), updated_at=now()
        WHERE id=$4
      `, [winner, score1, score2, m.id]);

      await assignWinnerToNextMatch(client, tournamentId, m, winner);
      progressed = true;
    }
    if (!progressed) break;
  }

  await client.query(`
    UPDATE tournament_matches
    SET status='ready', updated_at=now()
    WHERE tournament_id=$1
      AND status='pending'
      AND p1_participant_id IS NOT NULL
      AND p2_participant_id IS NOT NULL
  `, [tournamentId]);
}

/* â”€â”€ assignLoserToNextMatch â”€â”€ */
async function assignLoserToNextMatch(client, tournamentId, matchRow, loserParticipantId, resolvedRoute = null) {
  if (!loserParticipantId) return;
  const route = resolvedRoute || await resolveLoserRoute(client, tournamentId, matchRow);
  if (!route?.targetMatchId) return;
  const next = await client.query(`
    SELECT id, status, p1_participant_id, p2_participant_id
    FROM tournament_matches WHERE id=$1 AND tournament_id=$2 FOR UPDATE
  `, [route.targetMatchId, tournamentId]);
  if (!next.rowCount) return;
  const nx = next.rows[0];
  let targetSlot = route.targetSlot === 2 ? 2 : 1;
  let slotCol = targetSlot === 2 ? 'p2_participant_id' : 'p1_participant_id';
  let existing = slotCol === 'p1_participant_id' ? nx.p1_participant_id : nx.p2_participant_id;
  if (existing && existing !== loserParticipantId) {
    const altSlot = targetSlot === 1 ? 2 : 1;
    const altCol = altSlot === 2 ? 'p2_participant_id' : 'p1_participant_id';
    const altExisting = altCol === 'p1_participant_id' ? nx.p1_participant_id : nx.p2_participant_id;
    if (!altExisting || altExisting === loserParticipantId) {
      targetSlot = altSlot;
      slotCol = altCol;
      existing = altExisting;
      await client.query(`
        UPDATE tournament_matches
        SET loser_next_match_slot=$1, updated_at=now()
        WHERE id=$2
      `, [targetSlot, matchRow.id]);
    } else {
      throw new Error('Bracket inconsistant: slot loser déjà occupé');
    }
  }
  let p1 = nx.p1_participant_id;
  let p2 = nx.p2_participant_id;
  if (slotCol === 'p2_participant_id') p2 = loserParticipantId;
  else p1 = loserParticipantId;
  const newStatus = nx.status === 'completed' ? nx.status : (p1 && p2 ? 'ready' : 'pending');
  await client.query(`
    UPDATE tournament_matches SET p1_participant_id=$1, p2_participant_id=$2, status=$3, updated_at=now()
    WHERE id=$4
  `, [p1, p2, newStatus, nx.id]);
}

/* â”€â”€ Round Robin standings â”€â”€ */
async function computeRoundRobinStandings(clientOrPool, tournamentId) {
  const db = clientOrPool || pool;
  const tCfg = await db.query(`
    SELECT rr_standings_mode
    FROM tournaments
    WHERE id=$1
  `, [tournamentId]);
  const standingsMode = String(tCfg.rows?.[0]?.rr_standings_mode || 'goals');
  const parts = await db.query(`
    SELECT tp.id AS participant_id, tp.display_name AS name, tp.player_id
    FROM tournament_participants tp
    WHERE tp.tournament_id=$1 ORDER BY tp.seed ASC NULLS LAST, tp.id ASC
  `, [tournamentId]);
  const stats = new Map();
  parts.rows.forEach(r => {
    stats.set(r.participant_id, { participant_id:r.participant_id, name:r.name, player_id:r.player_id, pts:0, w:0, d:0, l:0, bf:0, bc:0, played:0 });
  });
  const matches = await db.query(`
    SELECT m.score_p1, m.score_p2,
           m.p1_participant_id AS p1_pid, m.p2_participant_id AS p2_pid
    FROM tournament_matches m
    WHERE m.tournament_id=$1 AND m.status='completed'
  `, [tournamentId]);
  matches.rows.forEach(m => {
    const p1 = stats.get(m.p1_pid);
    const p2 = stats.get(m.p2_pid);
    if (!p1 || !p2) return;
    p1.played++; p2.played++;
    p1.bf += m.score_p1; p1.bc += m.score_p2;
    p2.bf += m.score_p2; p2.bc += m.score_p1;
    if (m.score_p1 > m.score_p2)      { p1.w++; p2.l++; }
    else if (m.score_p2 > m.score_p1) { p2.w++; p1.l++; }
    else                               { p1.d++; p2.d++; }
  });
  return [...stats.values()].map((s) => {
    const diff = s.bf - s.bc;
    const pts = standingsMode === 'wins' ? s.w : (s.w * 3 + s.d);
    return { ...s, diff, pts };
  }).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (standingsMode === 'wins') {
      if (b.w !== a.w) return b.w - a.w;
      if (a.played !== b.played) return a.played - b.played;
      return String(a.name || '').localeCompare(String(b.name || ''), 'fr');
    }
    if (b.diff !== a.diff) return b.diff - a.diff;
    if (b.bf !== a.bf) return b.bf - a.bf;
    return String(a.name || '').localeCompare(String(b.name || ''), 'fr');
  });
}

async function computeGroupStandings(clientOrPool, tournamentId, group_no) {
  const db = clientOrPool || pool;
  const parts = await db.query(`
    SELECT tp.id AS participant_id, tp.display_name AS name, tp.player_id
    FROM tournament_participants tp
    WHERE tp.tournament_id=$1 AND tp.group_no=$2
    ORDER BY tp.seed ASC NULLS LAST, tp.id ASC
  `, [tournamentId, group_no]);
  const stats = new Map();
  parts.rows.forEach(r => {
    stats.set(r.participant_id, { participant_id:r.participant_id, name:r.name, player_id:r.player_id, pts:0, w:0, d:0, l:0, bf:0, bc:0, played:0 });
  });
  const matches = await db.query(`
    SELECT m.score_p1, m.score_p2, m.p1_participant_id AS p1_pid, m.p2_participant_id AS p2_pid
    FROM tournament_matches m
    WHERE m.tournament_id=$1 AND m.group_no=$2 AND m.status='completed'
  `, [tournamentId, group_no]);
  matches.rows.forEach(m => {
    const p1 = stats.get(m.p1_pid), p2 = stats.get(m.p2_pid);
    if (!p1 || !p2) return;
    p1.played++; p2.played++;
    p1.bf += m.score_p1; p1.bc += m.score_p2;
    p2.bf += m.score_p2; p2.bc += m.score_p1;
    if (m.score_p1 > m.score_p2)      { p1.pts+=3; p1.w++; p2.l++; }
    else if (m.score_p2 > m.score_p1) { p2.pts+=3; p2.w++; p1.l++; }
    else                               { p1.pts+=1; p1.d++; p2.pts+=1; p2.d++; }
  });
  return [...stats.values()].map(s => ({ ...s, diff: s.bf - s.bc })).sort((a,b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.diff !== a.diff) return b.diff - a.diff;
    return b.bf - a.bf;
  });
}

/* â”€â”€ Bracket generation: Groups + Knockout â”€â”€ */
async function generateGroupsKnockout(client, id, participants, nb_groups, qual_per_group) {
  const rows = participants.rows;
  const count = rows.length;
  // Distribute players across groups: player[i] â†’ group (i % nb_groups)
  for (let i = 0; i < count; i++) {
    const gn = i % nb_groups;
    await client.query(`UPDATE tournament_participants SET group_no=$1 WHERE id=$2`, [gn, rows[i].id]);
  }
  // Generate round-robin matches per group with bracket_side='G'
  let slot = 1;
  for (let gn = 0; gn < nb_groups; gn++) {
    const gPlayers = rows.filter((_, i) => i % nb_groups === gn);
    for (let i = 0; i < gPlayers.length - 1; i++) {
      for (let j = i + 1; j < gPlayers.length; j++) {
        await client.query(`
          INSERT INTO tournament_matches(tournament_id,round_no,slot_no,p1_participant_id,p2_participant_id,status,bracket_side,group_no)
          VALUES($1,1,$2,$3,$4,'ready','G',$5)
        `, [id, slot++, gPlayers[i].id, gPlayers[j].id, gn]);
      }
    }
  }
}

async function checkRoundRobinCompletion(client, tournamentId) {
  const rem = await client.query(`
    SELECT COUNT(*) FROM tournament_matches WHERE tournament_id=$1 AND status!='completed'
  `, [tournamentId]);
  await client.query(`UPDATE tournaments SET status='live', updated_at=now() WHERE id=$1 AND status='draft'`, [tournamentId]);
  if (Number(rem.rows[0].count) === 0) {
    const standings = await computeRoundRobinStandings(client, tournamentId);
    const winner = standings[0];
    await client.query(`
      UPDATE tournaments SET status='completed', winner_name=$1, ended_at=now(), updated_at=now()
      WHERE id=$2
    `, [winner?.name || null, tournamentId]);
  }
}

// 🔧 FIX Bug #7: Recompute Round Robin standings when match is re-edited
async function updateRoundRobinStandings(client, tournamentId) {
  const standings = await computeRoundRobinStandings(client, tournamentId);
  if (standings.length > 0) {
    const winner = standings[0];
    // Update stored winner in tournament for live display
    await client.query(`
      UPDATE tournaments SET winner_name=$1, updated_at=now() WHERE id=$2
    `, [winner?.name || null, tournamentId]);
  }
}

// 🔧 FIX Bug #8: Check if all group matches are completed and mark tournament as completed
async function checkGroupTournamentCompletion(client, tournamentId) {
  const t = await client.query(`SELECT format, nb_groups FROM tournaments WHERE id=$1`, [tournamentId]);
  if (!t.rowCount) return;
  const tournament = t.rows[0];
  if (tournament.format !== 'groups_knockout') return;
  
  // Count all group matches and completed group matches
  const groupMatches = await client.query(`
    SELECT COUNT(*) as total, 
           SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) as completed
    FROM tournament_matches 
    WHERE tournament_id=$1 AND (bracket_side='G' OR group_no IS NOT NULL)
  `, [tournamentId]);
  
  const total = Number(groupMatches.rows[0]?.total || 0);
  const completed = Number(groupMatches.rows[0]?.completed || 0);
  
  // If all group matches are completed, transition to knockout phase
  if (total > 0 && total === completed) {
    await client.query(`UPDATE tournaments SET status='live', updated_at=now() WHERE id=$1 AND status='draft'`, [tournamentId]);
  }
}

function shuffleArray(list) {
  const arr = Array.isArray(list) ? [...list] : [];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildSeededSlots(bracketSize, participantRows) {
  const ids = shuffleArray((participantRows || []).map((p) => p?.id).filter(Boolean));
  const seedingOrder = seededBracketOrder(bracketSize);
  const seedToIndex = new Map(seedingOrder.map((seed, idx) => [seed, idx]));
  const slots = new Array(bracketSize).fill(null);
  for (let rank = 1; rank <= ids.length; rank += 1) {
    const slotIndex = seedToIndex.get(rank);
    if (slotIndex === undefined) continue;
    slots[slotIndex] = ids[rank - 1];
  }
  return slots;
}

/* â”€â”€ Bracket generation: Single Elimination â”€â”€ */
async function generateSingleElimination(client, id, participants, roundOffset = 0) {
  const count = participants.rowCount;
  const bracketSize = nextPowerOfTwo(count);
  const rounds = Math.log2(bracketSize);
  const slots = buildSeededSlots(bracketSize, participants.rows);
  const keyToMatch = new Map();
  for (let roundNo = 1; roundNo <= rounds; roundNo++) {
    const matchesInRound = bracketSize >> roundNo;
    for (let slotNo = 1; slotNo <= matchesInRound; slotNo++) {
      const p1 = roundNo === 1 ? slots[(slotNo - 1) * 2] : null;
      const p2 = roundNo === 1 ? slots[(slotNo - 1) * 2 + 1] : null;
      const status = roundNo === 1 && p1 && p2 ? 'ready' : 'pending';
      const ins = await client.query(`
        INSERT INTO tournament_matches(tournament_id,round_no,slot_no,p1_participant_id,p2_participant_id,status,bracket_side)
        VALUES($1,$2,$3,$4,$5,$6,'W') RETURNING id,round_no,slot_no
      `, [id, roundNo + roundOffset, slotNo, p1, p2, status]);
      keyToMatch.set(`${roundNo}:${slotNo}`, ins.rows[0].id);
    }
  }
  for (let roundNo = 1; roundNo < rounds; roundNo++) {
    for (let slotNo = 1; slotNo <= bracketSize >> roundNo; slotNo++) {
      await client.query(`UPDATE tournament_matches SET next_match_id=$1,next_match_slot=$2,updated_at=now() WHERE id=$3`,
        [keyToMatch.get(`${roundNo + 1}:${Math.ceil(slotNo / 2)}`), slotNo % 2 === 1 ? 1 : 2, keyToMatch.get(`${roundNo}:${slotNo}`)]);
    }
  }
}

/* â”€â”€ Bracket generation: Round Robin â”€â”€ */
async function generateRoundRobin(client, id, participants, rrMatchMode = 'single') {
  const rows = participants.rows;
  let slot = 1;
  const withHomeAway = String(rrMatchMode || 'single') === 'home_away';
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      await client.query(`
        INSERT INTO tournament_matches(tournament_id,round_no,slot_no,p1_participant_id,p2_participant_id,status,bracket_side)
        VALUES($1,1,$2,$3,$4,'ready','W')
      `, [id, slot++, rows[i].id, rows[j].id]);
      if (withHomeAway) {
        await client.query(`
          INSERT INTO tournament_matches(tournament_id,round_no,slot_no,p1_participant_id,p2_participant_id,status,bracket_side)
          VALUES($1,2,$2,$3,$4,'ready','W')
        `, [id, slot++, rows[j].id, rows[i].id]);
      }
    }
  }
}

/* â”€â”€ Bracket generation: Double Elimination â”€â”€ */
async function generateDoubleElimination(client, id, participants) {
  const count = participants.rowCount;
  const bracketSize = nextPowerOfTwo(count);
  const wbRounds = Math.log2(bracketSize);
  const slots = buildSeededSlots(bracketSize, participants.rows);
  const wbRoundMatchCounts = [];
  for (let rn = 1; rn <= wbRounds; rn += 1) wbRoundMatchCounts.push(bracketSize >> rn);

  // Winner Bracket
  const wbKey = new Map();
  for (let rn = 1; rn <= wbRounds; rn++) {
    const matchCount = wbRoundMatchCounts[rn - 1];
    for (let sn = 1; sn <= matchCount; sn++) {
      const p1 = rn === 1 ? slots[(sn - 1) * 2] : null;
      const p2 = rn === 1 ? slots[(sn - 1) * 2 + 1] : null;
      const st = rn === 1 && p1 && p2 ? 'ready' : 'pending';
      const ins = await client.query(`
        INSERT INTO tournament_matches(tournament_id,round_no,slot_no,p1_participant_id,p2_participant_id,status,bracket_side)
        VALUES($1,$2,$3,$4,$5,$6,'W') RETURNING id
      `, [id, rn, sn, p1, p2, st]);
      wbKey.set(`${rn}:${sn}`, ins.rows[0].id);
    }
  }
  // WB internal winner links (WB final links to GF below)
  for (let rn = 1; rn < wbRounds; rn++) {
    const fromCount = wbRoundMatchCounts[rn - 1];
    for (let sn = 1; sn <= fromCount; sn++) {
      await client.query(`UPDATE tournament_matches SET next_match_id=$1,next_match_slot=$2,updated_at=now() WHERE id=$3`,
        [wbKey.get(`${rn + 1}:${Math.ceil(sn / 2)}`), sn % 2 === 1 ? 1 : 2, wbKey.get(`${rn}:${sn}`)]);
    }
  }

  if (wbRounds < 2) {
    // Only 2 players: WB final IS the GF, no LB needed
    return;
  }

  // Loser Bracket
  const lbRounds = 2 * (wbRounds - 1);
  const lbRoundMatchCounts = [];
  for (let k = 1; k <= lbRounds; k++) {
    const j = Math.ceil(k / 2);
    lbRoundMatchCounts.push(bracketSize >> (j + 1));
  }
  const lbKey = new Map();
  for (let k = 1; k <= lbRounds; k++) {
    const lbRound = 10 + k;
    const matchCount = lbRoundMatchCounts[k - 1];
    for (let s = 1; s <= matchCount; s++) {
      const ins = await client.query(`
        INSERT INTO tournament_matches(tournament_id,round_no,slot_no,status,bracket_side)
        VALUES($1,$2,$3,'pending','L') RETURNING id
      `, [id, lbRound, s]);
      lbKey.set(`${lbRound}:${s}`, ins.rows[0].id);
    }
  }

  // Grand Final
  const gfIns = await client.query(`
    INSERT INTO tournament_matches(tournament_id,round_no,slot_no,status,bracket_side)
    VALUES($1,20,1,'pending','GF') RETURNING id
  `, [id]);
  const gfId = gfIns.rows[0].id;

  // WB R1 losers -> LB R11 (play each other)
  for (let s = 1; s <= wbRoundMatchCounts[0]; s++) {
    const lbSlot = Math.ceil(s / 2);
    const lbPSlot = s % 2 === 1 ? 1 : 2;
    const lbId = lbKey.get(`11:${lbSlot}`);
    if (lbId) await client.query(`UPDATE tournament_matches SET loser_next_match_id=$1,loser_next_match_slot=$2,updated_at=now() WHERE id=$3`,
      [lbId, lbPSlot, wbKey.get(`1:${s}`)]);
  }
  // WB R2..R(n-1) losers -> LB even rounds as p2
  for (let wbK = 2; wbK <= wbRounds - 1; wbK++) {
    const lbRound = 10 + (2 * (wbK - 1));
    const loserCount = wbRoundMatchCounts[wbK - 1];
    for (let s = 1; s <= loserCount; s++) {
      const lbId = lbKey.get(`${lbRound}:${s}`);
      if (lbId) await client.query(`UPDATE tournament_matches SET loser_next_match_id=$1,loser_next_match_slot=2,updated_at=now() WHERE id=$2`,
        [lbId, wbKey.get(`${wbK}:${s}`)]);
    }
  }
  // WB Final loser -> LB Final as p2
  const lbFinalRound = 10 + lbRounds;
  const lbFinalId = lbKey.get(`${lbFinalRound}:1`);
  if (lbFinalId) await client.query(`UPDATE tournament_matches SET loser_next_match_id=$1,loser_next_match_slot=2,updated_at=now() WHERE id=$2`,
    [lbFinalId, wbKey.get(`${wbRounds}:1`)]);

  // LB internal links (winner progression)
  for (let k = 1; k < lbRounds; k++) {
    const fromRound = 10 + k;
    const toRound = 10 + k + 1;
    const fromCount = lbRoundMatchCounts[k - 1];
    const toCount = lbRoundMatchCounts[k];
    for (let s = 1; s <= fromCount; s++) {
      const fromId = lbKey.get(`${fromRound}:${s}`);
      let toSlot, toPSlot;
      if (fromCount === toCount) { toSlot = s; toPSlot = 1; }
      else                       { toSlot = Math.ceil(s/2); toPSlot = s%2===1?1:2; }
      const toId = lbKey.get(`${toRound}:${toSlot}`);
      if (fromId && toId) await client.query(`UPDATE tournament_matches SET next_match_id=$1,next_match_slot=$2,updated_at=now() WHERE id=$3`,
        [toId, toPSlot, fromId]);
    }
  }

  // LB Final â†’ GF as p2, WB Final â†’ GF as p1
  if (lbFinalId) await client.query(`UPDATE tournament_matches SET next_match_id=$1,next_match_slot=2,updated_at=now() WHERE id=$2`, [gfId, lbFinalId]);
  await client.query(`UPDATE tournament_matches SET next_match_id=$1,next_match_slot=1,updated_at=now() WHERE id=$2`, [gfId, wbKey.get(`${wbRounds}:1`)]);
}

app.get('/tournaments/:id/standings', auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  try {
    const t = await q(`SELECT format, nb_groups, rr_match_mode, rr_standings_mode FROM tournaments WHERE id=$1`, [id]);
    if (!t.rowCount) return bad(res, 404, 'Tournoi introuvable');
    const { format, nb_groups, rr_match_mode, rr_standings_mode } = t.rows[0];
    if (format === 'round_robin') {
      const standings = await computeRoundRobinStandings(null, id);
      return ok(res, {
        standings,
        standings_mode: rr_standings_mode || 'goals',
        match_mode: rr_match_mode || 'single',
      });
    }
    if (format === 'groups_knockout') {
      const count = nb_groups || 2;
      const groups = [];
      for (let gn = 0; gn < count; gn++) {
        const standings = await computeGroupStandings(null, id, gn);
        groups.push({ group_no: gn, standings });
      }
      return ok(res, { groups });
    }
    return bad(res, 400, 'Classement disponible pour round robin / groupes uniquement');
  } catch(e) { bad(res, 500, e.message); }
});

function listTournamentsHandler(gameType) {
  return async (req, res) => {
    try {
      const includeArchived = req.user?.role === 'admin' && String(req.query.all || '') === '1';
      const rows = await q(`
        SELECT
          t.id, t.slug, t.name, t.format, t.status, t.starts_at, t.ended_at,
          t.winner_name, t.winner_player_id, t.member_tournament, t.counts_for_title, t.day_comment, t.season_id,
          t.rr_match_mode, t.rr_standings_mode, t.kind,
          t.created_at, t.updated_at,
          (SELECT COUNT(*)::int FROM tournament_participants tp WHERE tp.tournament_id=t.id) AS participants_count
        FROM tournaments t
        WHERE t.game_type=$1 AND t.kind=$2 ${includeArchived ? '' : `AND t.status <> 'archived'`}
        ORDER BY
          CASE t.status WHEN 'live' THEN 0 WHEN 'draft' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
          t.created_at DESC
      `, [gameType, req.query.kind === 'journee' ? 'journee' : 'tournament']);
      ok(res, { tournaments: rows.rows });
    } catch (e) {
      bad(res, 500, e.message || 'Impossible de charger les tournois');
    }
  };
}
app.get('/tournaments', auth, listTournamentsHandler('efoot'));

app.get('/tournaments/:id', auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  try {
    const bundle = await getTournamentBundle(id);
    if (!bundle) return bad(res, 404, 'Tournoi introuvable');
    ok(res, bundle);
  } catch (e) {
    bad(res, 500, e.message || 'Impossible de charger le tournoi');
  }
});

function createTournamentHandler(gameType) {
  return async (req, res) => {
  const name = sanitizeTournamentName(req.body?.name);
  const startsAt = req.body?.starts_at ? new Date(req.body.starts_at) : null;
  if (!name) return bad(res, 400, 'Nom du tournoi requis');
  const allowedFormats = ['single_elimination','round_robin','double_elimination','groups_knockout'];
  const format = allowedFormats.includes(req.body?.format) ? req.body.format : 'single_elimination';
  const rrMatchMode = req.body?.rr_match_mode === 'home_away' ? 'home_away' : 'single';
  // Tekken n'a pas de "buts" : le classement y est toujours aux victoires, quoi qu'envoie le client.
  const rrStandingsMode = gameType === 'tekken' ? 'wins' : (req.body?.rr_standings_mode === 'wins' ? 'wins' : 'goals');
  const memberTournament = gameType === 'tekken' ? true : (req.body?.member_tournament === undefined ? false : !!req.body.member_tournament);
  const kind = gameType === 'tekken' && req.body?.kind === 'journee' ? 'journee' : 'tournament';
  // Journée Tekken : chaque match met à jour l'ELO (le hook ELO s'appuie sur counts_for_title).
  const countsForTitle = kind === 'journee' ? true : (memberTournament ? !!req.body?.counts_for_title : false);
  const scoring = kind === 'journee' ? normalizeTekkenDayScoring(req.body?.scoring) : null;
  const dayComment = String(req.body?.day_comment || '').trim() || null;
  const slug = slugifyTournamentName(name);
  try {
    let seasonId = null;
    if (req.body?.season_id !== undefined && req.body?.season_id !== null && req.body?.season_id !== '') {
      seasonId = Number(req.body.season_id);
      if (!Number.isInteger(seasonId) || seasonId <= 0) return bad(res, 400, 'season_id invalide');
      const chk = await q(`SELECT 1 FROM seasons WHERE id=$1`, [seasonId]);
      if (!chk.rowCount) return bad(res, 404, 'Saison introuvable');
    } else {
      seasonId = await currentSeasonId();
    }

    const created = await q(`
      INSERT INTO tournaments(slug,name,format,status,starts_at,created_by,member_tournament,counts_for_title,season_id,day_comment,rr_match_mode,rr_standings_mode,game_type,kind,scoring)
      VALUES($1,$2,$3,'draft',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING id
    `, [slug, name, format, (startsAt && !Number.isNaN(startsAt.getTime())) ? startsAt.toISOString() : null, req.user.uid, memberTournament, countsForTitle, seasonId, dayComment, rrMatchMode, rrStandingsMode, gameType, kind, scoring ? JSON.stringify(scoring) : null]);
    const bundle = await getTournamentBundle(created.rows[0].id);
    emitTournamentRealtime(bundle, 'created');
    ok(res, bundle);
  } catch (e) {
    bad(res, 500, e.message || 'Création du tournoi impossible');
  }
  };
}
app.post('/admin/tournaments', auth, adminOnly, createTournamentHandler('efoot'));

const updateTournamentHandler = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  const fields = [];
  const values = [];

  if (req.body?.name !== undefined) {
    const nm = sanitizeTournamentName(req.body.name);
    if (!nm) return bad(res, 400, 'Nom invalide');
    fields.push(`name=$${values.length + 1}`);
    values.push(nm);
  }
  if (req.body?.starts_at !== undefined) {
    const dt = req.body.starts_at ? new Date(req.body.starts_at) : null;
    if (dt && Number.isNaN(dt.getTime())) return bad(res, 400, 'Date de début invalide');
    fields.push(`starts_at=$${values.length + 1}`);
    values.push(dt ? dt.toISOString() : null);
  }
  if (req.body?.status !== undefined) {
    const st = String(req.body.status || '').toLowerCase();
    if (!['draft', 'live', 'completed', 'archived', 'cancelled'].includes(st)) return bad(res, 400, 'Statut invalide');
    fields.push(`status=$${values.length + 1}`);
    values.push(st);
    // Réinitialiser le vainqueur et la date de fin si on repasse en live/draft
    if (st === 'live' || st === 'draft') {
      fields.push(`winner_name=NULL`);
      fields.push(`ended_at=NULL`);
    }
  }
  let countsForTitleAlreadySet = false;
  if (req.body?.member_tournament !== undefined) {
    const memberVal = !!req.body.member_tournament;
    fields.push(`member_tournament=$${values.length + 1}`);
    values.push(memberVal);
    // Si on décoche "membre", on force counts_for_title à false directement ici
    if (!memberVal) {
      fields.push(`counts_for_title=$${values.length + 1}`);
      values.push(false);
      countsForTitleAlreadySet = true;
    }
  }
  if (req.body?.counts_for_title !== undefined && !countsForTitleAlreadySet) {
    fields.push(`counts_for_title=$${values.length + 1}`);
    values.push(!!req.body.counts_for_title);
  }
  if (req.body?.day_comment !== undefined) {
    const text = String(req.body.day_comment || '').trim();
    fields.push(`day_comment=$${values.length + 1}`);
    values.push(text || null);
  }
  if (req.body?.season_id !== undefined) {
    const raw = req.body.season_id;
    if (raw === null || raw === '') {
      fields.push(`season_id=NULL`);
    } else {
      const seasonId = Number(raw);
      if (!Number.isInteger(seasonId) || seasonId <= 0) return bad(res, 400, 'season_id invalide');
      const chk = await q(`SELECT 1 FROM seasons WHERE id=$1`, [seasonId]);
      if (!chk.rowCount) return bad(res, 404, 'Saison introuvable');
      fields.push(`season_id=$${values.length + 1}`);
      values.push(seasonId);
    }
  }
  if (req.body?.rr_match_mode !== undefined) {
    const mode = req.body.rr_match_mode === 'home_away'
      ? 'home_away'
      : (req.body.rr_match_mode === 'single' ? 'single' : null);
    if (!mode) return bad(res, 400, 'rr_match_mode invalide');
    fields.push(`rr_match_mode=$${values.length + 1}`);
    values.push(mode);
  }
  if (req.body?.rr_standings_mode !== undefined) {
    const mode = req.body.rr_standings_mode === 'wins'
      ? 'wins'
      : (req.body.rr_standings_mode === 'goals' ? 'goals' : null);
    if (!mode) return bad(res, 400, 'rr_standings_mode invalide');
    fields.push(`rr_standings_mode=$${values.length + 1}`);
    values.push(mode);
  }
  if (!fields.length) return bad(res, 400, 'Aucune modification demandée');
  fields.push(`updated_at=now()`);
  values.push(id);

  try {
    const upd = await q(`UPDATE tournaments SET ${fields.join(', ')} WHERE id=$${values.length} RETURNING id`, values);
    if (!upd.rowCount) return bad(res, 404, 'Tournoi introuvable');
    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'updated');
    ok(res, bundle);
  } catch (e) {
    bad(res, 500, e.message || 'Mise Ã  jour impossible');
  }
};

app.patch('/admin/tournaments/:id', auth, adminOnly, updateTournamentHandler);
app.put('/admin/tournaments/:id', auth, adminOnly, updateTournamentHandler);

app.delete('/admin/tournaments/:id', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  try {
    const t = await q(`SELECT id, name, status, member_tournament, starts_at FROM tournaments WHERE id=$1`, [id]);
    if (!t.rowCount) return bad(res, 404, 'Tournoi introuvable');
    const row = t.rows[0];
    if (row.member_tournament) {
      const ackDelete = req.body?.confirm_member_delete === true;
      const ackPoints = req.body?.confirm_points_reset === true;
      if (!ackDelete || !ackPoints) {
        return bad(res, 400, 'Suppression protégée: confirme la suppression et la réinitialisation des points du classement.');
      }
    }
    await q(`DELETE FROM tournaments WHERE id=$1`, [id]);
    emitTournamentRealtime(row, 'deleted');
    if (row.member_tournament) io.emit('season:changed');
    ok(res, {
      ok: true,
      deleted: {
        id: row.id,
        name: row.name,
        member_tournament: row.member_tournament
      },
      standings_recomputed: true
    });
  } catch (e) {
    bad(res, 500, e.message || 'Suppression impossible');
  }
});

app.get('/tournaments/member/day/:date', auth, async (req, res) => {
  const date = String(req.params.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad(res, 400, 'date invalide (YYYY-MM-DD)');
  try {
    const rows = await q(`
      SELECT id
      FROM tournaments
      WHERE member_tournament=true
        AND status <> 'archived'
        AND starts_at IS NOT NULL
        AND starts_at >= $1::date
        AND starts_at < ($1::date + INTERVAL '1 day')
      ORDER BY starts_at ASC, id ASC
    `, [date]);

    const tournaments = [];
    for (const r of rows.rows) {
      const bundle = await getTournamentBundle(r.id);
      if (!bundle?.tournament) continue;

      let standings = null;
      if (bundle.tournament.format === 'round_robin') {
        standings = await computeRoundRobinStandings(null, bundle.tournament.id);
      } else if (bundle.tournament.format === 'groups_knockout') {
        const count = bundle.tournament.nb_groups || 2;
        const groups = [];
        for (let gn = 0; gn < count; gn++) {
          const st = await computeGroupStandings(null, bundle.tournament.id, gn);
          groups.push({ group_no: gn, standings: st });
        }
        standings = { groups };
      }

      const finalRanking = rankTournamentParticipants(bundle.tournament, bundle.participants || [], bundle.matches || []);
      tournaments.push({
        ...bundle,
        standings,
        final_ranking: finalRanking
      });
    }
    ok(res, { date, tournaments });
  } catch (e) {
    bad(res, 500, e.message || 'Impossible de charger les tournois du jour');
  }
});

/* Modifier les participants d'un tournoi « toutes rondes » EN COURS (retard, forfait, oubli).
   Contrairement à PUT .../participants (qui repart de zéro et efface tous les scores), on applique
   seulement la différence avec la liste actuelle :
   - un joueur ajouté reçoit ses matchs contre tous les autres (aller/retour selon le tournoi) ;
   - un joueur retiré perd ses matchs et ses résultats ;
   - tous les autres scores restent intacts.
   Les formats à élimination / groupes ne sont pas concernés : leur tableau dépend de la liste. */
function liveParticipantsHandler(gameType) {
  return async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
    const raw = Array.isArray(req.body?.names) ? req.body.names : [];
    const names = raw.map((x) => String(x || '').trim()).filter(Boolean);
    if (names.length < 2) return bad(res, 400, 'Au moins 2 participants requis');
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return bad(res, 400, 'Noms en doublon');
    if (names.some((n) => n.length > 64)) return bad(res, 400, 'Nom trop long (max 64)');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const t = await client.query(
        `SELECT id, status, format, rr_match_mode, member_tournament FROM tournaments WHERE id=$1 AND game_type=$2 FOR UPDATE`,
        [id, gameType]
      );
      if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
      const trn = t.rows[0];
      if (['completed', 'archived'].includes(trn.status)) {
        await client.query('ROLLBACK');
        return bad(res, 400, 'Tournoi verrouillé : repasse-le d\'abord « En direct » pour modifier les participants');
      }
      if (trn.status === 'draft') {
        await client.query('ROLLBACK');
        return bad(res, 400, 'Le tournoi n\'est pas encore lancé : modifie les participants avant de générer le tableau');
      }
      if (trn.format !== 'round_robin') {
        await client.query('ROLLBACK');
        return bad(res, 400, 'En cours, seuls les tournois « Toutes rondes » acceptent un changement de participants (le tableau des autres formats dépend de la liste)');
      }
      const withHomeAway = String(trn.rr_match_mode || 'single') === 'home_away';

      // Liste souhaitée : joueurs du club (pôle vérifié pour Tekken) ou noms libres.
      const memberMode = gameType === 'tekken' ? true : trn.member_tournament !== false;
      const desired = [];
      const seen = new Set();
      for (const token of names) {
        if (!memberMode) { desired.push({ display_name: token, player_id: null }); continue; }
        const found = await client.query(`
          SELECT player_id, name, main_game FROM players
          WHERE lower(player_id)=lower($1) OR lower(name)=lower($1)
          ORDER BY CASE WHEN lower(player_id)=lower($1) THEN 0 ELSE 1 END, player_id ASC LIMIT 3
        `, [token]);
        if (!found.rowCount) { await client.query('ROLLBACK'); return bad(res, 400, `Joueur introuvable: ${token}`); }
        const exact = found.rows.some((r) => String(r.player_id).toLowerCase() === token.toLowerCase());
        if (!exact && found.rowCount > 1) { await client.query('ROLLBACK'); return bad(res, 400, `Nom ambigu: ${token}`); }
        const picked = found.rows[0];
        if (gameType === 'tekken') {
          const pg = picked.main_game || 'efoot';
          if (pg !== 'tekken' && pg !== 'both') { await client.query('ROLLBACK'); return bad(res, 403, `${picked.name || picked.player_id} n'est pas du pole Tekken`); }
        }
        if (seen.has(picked.player_id)) { await client.query('ROLLBACK'); return bad(res, 400, `Doublon joueur: ${picked.name || picked.player_id}`); }
        seen.add(picked.player_id);
        desired.push({ display_name: picked.name || picked.player_id, player_id: picked.player_id });
      }
      if (desired.length < 2) { await client.query('ROLLBACK'); return bad(res, 400, 'Au moins 2 participants requis'); }

      const keyOf = (p) => (p.player_id ? `p:${String(p.player_id).toLowerCase()}` : `n:${String(p.display_name).toLowerCase()}`);
      const cur = await client.query(
        `SELECT id, display_name, player_id, seed FROM tournament_participants WHERE tournament_id=$1 ORDER BY seed ASC NULLS LAST, id ASC`, [id]);
      const desiredKeys = new Set(desired.map(keyOf));
      const curKeys = new Set(cur.rows.map(keyOf));
      const removed = cur.rows.filter((p) => !desiredKeys.has(keyOf(p)));
      const added = desired.filter((p) => !curKeys.has(keyOf(p)));

      // Retraits : leurs matchs (et résultats) disparaissent avec eux.
      let removedMatches = 0;
      for (const p of removed) {
        const d = await client.query(
          `DELETE FROM tournament_matches WHERE tournament_id=$1 AND (p1_participant_id=$2 OR p2_participant_id=$2)`, [id, p.id]);
        removedMatches += d.rowCount;
        await client.query(`DELETE FROM tournament_participants WHERE id=$1`, [p.id]);
      }

      // Ajouts : un nouveau participant joue contre chacun des autres.
      const slots = await client.query(`SELECT round_no, MAX(slot_no)::int AS m FROM tournament_matches WHERE tournament_id=$1 GROUP BY round_no`, [id]);
      const nextSlot = { 1: 1, 2: 1 };
      for (const r of slots.rows) nextSlot[r.round_no] = r.m + 1;
      let seedMax = (await client.query(`SELECT COALESCE(MAX(seed),0)::int AS m FROM tournament_participants WHERE tournament_id=$1`, [id])).rows[0].m;
      let addedMatches = 0;
      for (const p of added) {
        const ins = await client.query(
          `INSERT INTO tournament_participants(tournament_id, display_name, player_id, seed) VALUES($1,$2,$3,$4) RETURNING id`,
          [id, p.display_name, p.player_id, ++seedMax]);
        const newId = ins.rows[0].id;
        const others = await client.query(`SELECT id FROM tournament_participants WHERE tournament_id=$1 AND id<>$2 ORDER BY seed ASC NULLS LAST, id ASC`, [id, newId]);
        for (const o of others.rows) {
          await client.query(`
            INSERT INTO tournament_matches(tournament_id,round_no,slot_no,p1_participant_id,p2_participant_id,status,bracket_side)
            VALUES($1,1,$2,$3,$4,'ready','W')`, [id, nextSlot[1]++, o.id, newId]);
          addedMatches++;
          if (withHomeAway) {
            await client.query(`
              INSERT INTO tournament_matches(tournament_id,round_no,slot_no,p1_participant_id,p2_participant_id,status,bracket_side)
              VALUES($1,2,$2,$3,$4,'ready','W')`, [id, nextSlot[2]++, newId, o.id]);
            addedMatches++;
          }
        }
      }

      // Plus aucun match restant à jouer (retrait) : le tournoi se termine ; sinon on rafraîchit le leader.
      await checkRoundRobinCompletion(client, id);
      await updateRoundRobinStandings(client, id);
      await client.query('COMMIT');
      const bundle = await getTournamentBundle(id);
      emitTournamentRealtime(bundle, 'participants');
      ok(res, { ...bundle, changes: { added: added.length, removed: removed.length, added_matches: addedMatches, removed_matches: removedMatches } });
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      bad(res, 500, e.message || 'Modification des participants impossible');
    } finally {
      client.release();
    }
  };
}
app.put('/admin/tournaments/:id/participants/live', auth, adminOnly, liveParticipantsHandler('efoot'));
app.put('/admin/tekken/tournaments/:id/participants/live', auth, adminOnly, liveParticipantsHandler('tekken'));

app.put('/admin/tournaments/:id/participants', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  // Accept array of free-text names (Challonge style)
  const raw = Array.isArray(req.body?.names) ? req.body.names : [];
  const names = raw.map((x) => String(x || '').trim()).filter(Boolean);
  if (names.length < 2) return bad(res, 400, 'Au moins 2 participants requis');
  const lowerNames = names.map(n => n.toLowerCase());
  if (new Set(lowerNames).size !== names.length) return bad(res, 400, 'Noms en doublon');
  if (names.some(n => n.length > 64)) return bad(res, 400, 'Nom trop long (max 64 caractÃ¨res)');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, status, member_tournament FROM tournaments WHERE id=$1 FOR UPDATE`, [id]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    if (['completed', 'archived'].includes(t.rows[0].status)) {
      await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi verrouillé');
    }
    const isMemberTournament = t.rows[0].member_tournament !== false;

    await client.query(`DELETE FROM tournament_matches WHERE tournament_id=$1`, [id]);
    await client.query(`DELETE FROM tournament_participants WHERE tournament_id=$1`, [id]);

    let rowsToInsert = [];
    if (isMemberTournament) {
      const seenPlayerIds = new Set();
      for (const token of names) {
        const ref = String(token || '').trim();
        const found = await client.query(`
          SELECT player_id, name
          FROM players
          WHERE lower(player_id)=lower($1) OR lower(name)=lower($1)
          ORDER BY CASE WHEN lower(player_id)=lower($1) THEN 0 ELSE 1 END, player_id ASC
          LIMIT 3
        `, [ref]);
        if (!found.rowCount) {
          await client.query('ROLLBACK');
          return bad(res, 400, `Joueur introuvable: ${ref}`);
        }
        const hasExactPlayerId = found.rows.some((r) => String(r.player_id || '').toLowerCase() === ref.toLowerCase());
        if (!hasExactPlayerId && found.rowCount > 1) {
          await client.query('ROLLBACK');
          return bad(res, 400, `Nom ambigu: ${ref}`);
        }
        const picked = found.rows[0];
        if (seenPlayerIds.has(picked.player_id)) {
          await client.query('ROLLBACK');
          return bad(res, 400, `Doublon joueur: ${picked.name || picked.player_id}`);
        }
        seenPlayerIds.add(picked.player_id);
        rowsToInsert.push({
          display_name: picked.name || picked.player_id,
          player_id: picked.player_id,
        });
      }
    } else {
      rowsToInsert = names.map((displayName) => ({ display_name: displayName, player_id: null }));
    }

    if (rowsToInsert.length < 2) {
      await client.query('ROLLBACK');
      return bad(res, 400, 'Au moins 2 participants requis');
    }

    for (let i = 0; i < rowsToInsert.length; i++) {
      await client.query(`
        INSERT INTO tournament_participants(tournament_id, display_name, player_id, seed)
        VALUES($1,$2,$3,$4)
      `, [id, rowsToInsert[i].display_name, rowsToInsert[i].player_id, i + 1]);
    }

    await client.query(`
      UPDATE tournaments SET status='draft', winner_name=NULL, ended_at=NULL, updated_at=now()
      WHERE id=$1
    `, [id]);
    await client.query('COMMIT');

    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'participants');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message || 'Mise Ã  jour des participants impossible');
  } finally {
    client.release();
  }
});

app.post('/admin/tournaments/:id/generate', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const t = await client.query(`
      SELECT id, format, status, rr_match_mode FROM tournaments WHERE id=$1 FOR UPDATE
    `, [id]);
    if (!t.rowCount) {
      await client.query('ROLLBACK');
      return bad(res, 404, 'Tournoi introuvable');
    }
    const fmt = t.rows[0].format;
    const rrMatchMode = t.rows[0].rr_match_mode || 'single';
    if (t.rows[0].status === 'archived') {
      await client.query('ROLLBACK');
      return bad(res, 400, 'Tournoi archivé');
    }

    const participants = await client.query(`
      SELECT id, seed
      FROM tournament_participants
      WHERE tournament_id=$1
      ORDER BY seed ASC NULLS LAST, id ASC
    `, [id]);
    const count = participants.rowCount;
    if (count < 2) {
      await client.query('ROLLBACK');
      return bad(res, 400, 'Il faut au moins 2 participants');
    }

    // 🔧 FIX: Validate bracket generation constraints
    if (fmt === 'groups_knockout') {
      const nb_groups = Math.max(2, parseInt(req.body?.nb_groups || 2, 10));
      const qual_per_group = Math.max(1, parseInt(req.body?.qualifiers_per_group || 2, 10));
      
      if (nb_groups > count) {
        await client.query('ROLLBACK');
        return bad(res, 400, `Impossible d'avoir ${nb_groups} groupes avec ${count} participants`);
      }
      if (qual_per_group > Math.floor(count / nb_groups)) {
        await client.query('ROLLBACK');
        return bad(res, 400, `Impossible d'avoir ${qual_per_group} qualifiés/groupe avec ${count} participants et ${nb_groups} groupes`);
      }
    }
    
    if (fmt === 'double_elimination' && count < 2) {
      await client.query('ROLLBACK');
      return bad(res, 400, 'La double élimination nécessite au moins 2 participants');
    }

    await client.query(`DELETE FROM tournament_matches WHERE tournament_id=$1`, [id]);

    if (fmt === 'round_robin') {
      await generateRoundRobin(client, id, participants, rrMatchMode);
    } else if (fmt === 'double_elimination') {
      await generateDoubleElimination(client, id, participants);
    } else if (fmt === 'groups_knockout') {
      const nb_groups = Math.max(2, parseInt(req.body?.nb_groups || 2, 10));
      const qual_per_group = Math.max(1, parseInt(req.body?.qualifiers_per_group || 2, 10));
      await client.query(`UPDATE tournaments SET nb_groups=$1, qualifiers_per_group=$2, updated_at=now() WHERE id=$3`, [nb_groups, qual_per_group, id]);
      await generateGroupsKnockout(client, id, participants, nb_groups, qual_per_group);
    } else {
      await generateSingleElimination(client, id, participants);
    }

    if (fmt !== 'round_robin' && fmt !== 'groups_knockout') {
      await autoAdvanceWalkovers(client, id);
    }
    await client.query(`
      UPDATE tournaments
      SET status = CASE WHEN status='completed' THEN status ELSE 'live' END, updated_at=now()
      WHERE id=$1
    `, [id]);

    await client.query('COMMIT');
    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'generated');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message || 'Génération du bracket impossible');
  } finally {
    client.release();
  }
});

app.post('/admin/tournaments/:id/generate-knockout', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`
      SELECT id, format, status, nb_groups, qualifiers_per_group FROM tournaments WHERE id=$1 FOR UPDATE
    `, [id]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    const { format, status, nb_groups, qualifiers_per_group } = t.rows[0];
    if (format !== 'groups_knockout') { await client.query('ROLLBACK'); return bad(res, 400, 'Format non applicable'); }
    if (status === 'archived') { await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi archivé'); }
    const nbG = nb_groups || 2;
    const qualPG = qualifiers_per_group || 2;
    // Vérifier que tous les matchs de groupe sont terminés
    const pending = await client.query(`
      SELECT COUNT(*) FROM tournament_matches WHERE tournament_id=$1 AND bracket_side='G' AND status!='completed'
    `, [id]);
    if (Number(pending.rows[0].count) > 0) {
      await client.query('ROLLBACK');
      return bad(res, 400, 'La phase de groupes n\'est pas encore terminée');
    }
    // Construire la liste des qualifiés : G0-1er, G1-1er, ..., G0-2e, G1-2e, ...
    const perGroup = [];
    for (let gn = 0; gn < nbG; gn++) {
      const standings = await computeGroupStandings(client, id, gn);
      perGroup.push(standings.slice(0, qualPG));
    }
    const qualifiers = [];
    for (let rank = 0; rank < qualPG; rank++) {
      for (let gn = 0; gn < nbG; gn++) {
        if (perGroup[gn][rank]) qualifiers.push({ id: perGroup[gn][rank].participant_id });
      }
    }
    if (qualifiers.length < 2) {
      await client.query('ROLLBACK');
      return bad(res, 400, 'Pas assez de qualifiés pour générer le tableau final');
    }
    // Supprimer les matchs knockout existants (garder les matchs de groupe)
    await client.query(`DELETE FROM tournament_matches WHERE tournament_id=$1 AND (bracket_side IS NULL OR bracket_side != 'G')`, [id]);
    // Générer le bracket SE depuis les qualifiés (round_no offset 100 pour éviter conflit avec les matchs de groupe)
    const fakeParticipants = { rows: qualifiers, rowCount: qualifiers.length };
    await generateSingleElimination(client, id, fakeParticipants, 100);
    await autoAdvanceWalkovers(client, id);
    await client.query('COMMIT');
    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'knockout-generated');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message || 'Génération du tableau final impossible');
  } finally {
    client.release();
  }
});

app.post('/admin/tournaments/:id/matches/:matchId/result', auth, adminOnly, async (req, res) => {
  const tournamentId = Number(req.params.id);
  const matchId = Number(req.params.matchId);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) return bad(res, 400, 'id tournoi invalide');
  if (!Number.isInteger(matchId) || matchId <= 0) return bad(res, 400, 'id match invalide');

  const score1 = parseScoreValue(req.body?.score_p1);
  const score2 = parseScoreValue(req.body?.score_p2);
  if (score1 === null || score2 === null) return bad(res, 400, 'Scores invalides');
  
  // 🔧 FIX: Validate score bounds (prevent database/UI corruption from extreme values)
  const MAX_SCORE = 99;
  if (score1 < 0 || score2 < 0 || score1 > MAX_SCORE || score2 > MAX_SCORE) {
    return bad(res, 400, `Scores doivent être entre 0 et ${MAX_SCORE}`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, status, format FROM tournaments WHERE id=$1 FOR UPDATE`, [tournamentId]);
    if (!t.rowCount) {
      await client.query('ROLLBACK');
      return bad(res, 404, 'Tournoi introuvable');
    }
    if (t.rows[0].status === 'archived') {
      await client.query('ROLLBACK');
      return bad(res, 400, 'Tournoi archivé');
    }

    const format = t.rows[0].format;
    const m = await client.query(`
      SELECT id, tournament_id, status, p1_participant_id, p2_participant_id,
             winner_participant_id, next_match_id, next_match_slot,
             bracket_side, loser_next_match_id, loser_next_match_slot, group_no
      FROM tournament_matches
      WHERE id=$1 AND tournament_id=$2
      FOR UPDATE
    `, [matchId, tournamentId]);
    if (!m.rowCount) {
      await client.query('ROLLBACK');
      return bad(res, 404, 'Match introuvable');
    }
    const match = m.rows[0];
    if (!match.p1_participant_id || !match.p2_participant_id) {
      await client.query('ROLLBACK');
      return bad(res, 400, 'Le match n\'a pas encore 2 participants');
    }

    const isReedit = match.status === 'completed';
    const isGroupMatch = match.group_no !== null && match.group_no !== undefined;
    // Pour SE/DE : bloquer seulement si le match suivant a déjÃ  été joué
    // Pas de blocage pour la ré-édition : le cascade reset gÃ¨re les matchs aval

    if (format === 'round_robin' || isGroupMatch) {
      // Match nul autorisé en round robin / phase de groupes
      const winnerRR = score1 > score2 ? match.p1_participant_id : (score2 > score1 ? match.p2_participant_id : null);
      await client.query(`
        UPDATE tournament_matches
        SET score_p1=$1, score_p2=$2, winner_participant_id=$3, status='completed',
            walkover=false, finished_at=COALESCE(finished_at, now()), updated_at=now()
        WHERE id=$4
      `, [score1, score2, winnerRR, match.id]);
      if (format === 'round_robin') {
        await checkRoundRobinCompletion(client, tournamentId);
        // 🔧 FIX Bug #7: Always recompute standings when a match is updated (even if re-editing)
        if (isReedit) {
          await updateRoundRobinStandings(client, tournamentId);
        }
      } else if (format === 'groups_knockout') {
        // 🔧 FIX Bug #8: Check if all group matches are completed
        await checkGroupTournamentCompletion(client, tournamentId);
      } else {
        // Phase de groupes (standalone): s'assurer que le tournoi est live
        await client.query(`UPDATE tournaments SET status='live', updated_at=now() WHERE id=$1 AND status='draft'`, [tournamentId]);
      }
    } else {
      // Ã‰limination : match nul interdit
      if (score1 === score2) {
        await client.query('ROLLBACK');
        return bad(res, 400, 'Match nul interdit en élimination directe');
      }
      const newWinner = score1 > score2 ? match.p1_participant_id : match.p2_participant_id;
      const newLoser  = score1 > score2 ? match.p2_participant_id : match.p1_participant_id;
      
      // 🔧 FIX: Validate winner exists in tournament_participants
      if (!newWinner) {
        await client.query('ROLLBACK');
        return bad(res, 400, 'Vainqueur invalide: participant introuvable');
      }
      
      const winnerCheck = await client.query(
        'SELECT id FROM tournament_participants WHERE id=$1 AND tournament_id=$2',
        [newWinner, tournamentId]
      );
      if (!winnerCheck.rowCount) {
        await client.query('ROLLBACK');
        return bad(res, 400, 'Vainqueur invalide: participant inexistant');
      }
      
      const oldWinner = match.winner_participant_id;
      const oldLoser = oldWinner
        ? (oldWinner === match.p1_participant_id ? match.p2_participant_id : match.p1_participant_id)
        : null;
      await client.query(`
        UPDATE tournament_matches
        SET score_p1=$1, score_p2=$2, winner_participant_id=$3, status='completed',
            walkover=false, finished_at=COALESCE(finished_at, now()), updated_at=now()
        WHERE id=$4
      `, [score1, score2, newWinner, match.id]);
      // Mise Ã  jour de la progression dans le bracket
      if (!isReedit || newWinner !== oldWinner) {
        if (isReedit && oldWinner && newWinner !== oldWinner) {
          // Cascade reset : annuler tous les matchs aval qui dépendaient de l'ancien vainqueur
          await cascadeResetWinner(client, tournamentId, match.next_match_id, oldWinner);
        }
        await assignWinnerToNextMatch(client, tournamentId, match, newWinner);
      }
      const loserRoute = format === 'double_elimination'
        ? await resolveLoserRoute(client, tournamentId, match)
        : null;
      if (format === 'double_elimination' && loserRoute?.targetMatchId && newLoser) {
        if (isReedit && oldLoser && newLoser !== oldLoser) {
          await cascadeResetWinner(client, tournamentId, loserRoute.targetMatchId, oldLoser);
        }
        if (!isReedit || newLoser !== oldLoser) {
          await assignLoserToNextMatch(client, tournamentId, match, newLoser, loserRoute);
        }
      }
      await autoAdvanceWalkovers(client, tournamentId);
      await client.query(`
        UPDATE tournaments
        SET status = CASE WHEN status='draft' THEN 'live' ELSE status END, updated_at=now()
        WHERE id=$1
      `, [tournamentId]);
    }

    await client.query('COMMIT');
    const bundle = await getTournamentBundle(tournamentId);
    emitTournamentRealtime(bundle, 'score');
    if (bundle?.tournament?.member_tournament && bundle?.tournament?.status === 'completed') {
      io.emit('season:changed');
    }
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message || 'Validation du match impossible');
  } finally {
    client.release();
  }
});

// Sauvegarde en lot (saisie rapide round robin / groupes) : un seul BEGIN/COMMIT et un seul
// verrou sur la ligne du tournoi pour tous les scores, au lieu d'une requête + un verrou par
// match. Une rafale de N requêtes individuelles (même en parallèle côté client) se heurtait de
// toute façon à ce même verrou une par une -- avec un gros lot (ex. 42 scores) ça épuisait en
// prime le pool de connexions (chaque requête bloquée sur le verrou gardait sa connexion
// ouverte), d'où des saisies qui semblaient bloquées indéfiniment. Limité au round robin /
// phase de groupes : ce sont les seuls formats sans logique de progression de bracket
// (next_match_id, etc.) qui dépendrait de l'ordre de traitement des matchs du lot.
app.post('/admin/tournaments/:id/matches/batch-result', auth, adminOnly, async (req, res) => {
  const tournamentId = Number(req.params.id);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) return bad(res, 400, 'id tournoi invalide');

  const raw = Array.isArray(req.body?.results) ? req.body.results : [];
  if (!raw.length) return bad(res, 400, 'Aucun résultat à enregistrer');
  if (raw.length > 300) return bad(res, 400, 'Trop de résultats en un seul envoi');

  const MAX_SCORE = 99;
  const parsed = [];
  for (const r of raw) {
    const matchId = Number(r?.matchId);
    const score1 = parseScoreValue(r?.score_p1);
    const score2 = parseScoreValue(r?.score_p2);
    if (!Number.isInteger(matchId) || matchId <= 0) return bad(res, 400, 'id match invalide');
    if (score1 === null || score2 === null) return bad(res, 400, 'Scores invalides');
    if (score1 < 0 || score2 < 0 || score1 > MAX_SCORE || score2 > MAX_SCORE) {
      return bad(res, 400, `Scores doivent être entre 0 et ${MAX_SCORE}`);
    }
    parsed.push({ matchId, score1, score2 });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, status, format FROM tournaments WHERE id=$1 FOR UPDATE`, [tournamentId]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    if (t.rows[0].status === 'archived') { await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi archivé'); }
    const format = t.rows[0].format;
    if (format !== 'round_robin' && format !== 'groups_knockout') {
      await client.query('ROLLBACK');
      return bad(res, 400, 'La sauvegarde en lot n\'est disponible que pour le round robin et les groupes');
    }

    for (const { matchId, score1, score2 } of parsed) {
      const m = await client.query(`
        SELECT id, p1_participant_id, p2_participant_id, group_no
        FROM tournament_matches WHERE id=$1 AND tournament_id=$2 FOR UPDATE
      `, [matchId, tournamentId]);
      if (!m.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, `Match ${matchId} introuvable`); }
      const match = m.rows[0];
      if (!match.p1_participant_id || !match.p2_participant_id) {
        await client.query('ROLLBACK');
        return bad(res, 400, `Match ${matchId} sans 2 participants`);
      }
      const winnerRR = score1 > score2 ? match.p1_participant_id : (score2 > score1 ? match.p2_participant_id : null);
      await client.query(`
        UPDATE tournament_matches
        SET score_p1=$1, score_p2=$2, winner_participant_id=$3, status='completed',
            walkover=false, finished_at=COALESCE(finished_at, now()), updated_at=now()
        WHERE id=$4
      `, [score1, score2, winnerRR, match.id]);
    }

    if (format === 'round_robin') {
      await checkRoundRobinCompletion(client, tournamentId);
      await updateRoundRobinStandings(client, tournamentId);
    } else {
      await checkGroupTournamentCompletion(client, tournamentId);
      await client.query(`UPDATE tournaments SET status = CASE WHEN status='draft' THEN 'live' ELSE status END, updated_at=now() WHERE id=$1`, [tournamentId]);
    }

    await client.query('COMMIT');
    const bundle = await getTournamentBundle(tournamentId);
    emitTournamentRealtime(bundle, 'score');
    if (bundle?.tournament?.member_tournament && bundle?.tournament?.status === 'completed') {
      io.emit('season:changed');
    }
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message || 'Enregistrement en lot impossible');
  } finally {
    client.release();
  }
});

/* ====== Players ====== */
function markOnlineField(rows){
  const now=Date.now();
  return rows.map(p=>{
    const ts = presence.players.get(p.player_id);
    const online = ts && (now - ts < PRESENCE_TTL_MS);
    return { ...p, online: !!online };
  });
}
app.get('/players', auth, async (_req,res)=>{
  const r = await q(`
    SELECT p.player_id, p.name, p.role, p.profile_pic_url, p.admission_year, p.main_game, u.email AS user_email
    FROM players p
    LEFT JOIN users u ON u.player_id = p.player_id
    ORDER BY p.name ASC
  `);
  ok(res,{ players: markOnlineField(r.rows) });
});
app.get('/players/search', auth, async (req,res)=>{
  const qv=(req.query.q||'').trim();
  if(!qv) return ok(res,{ players:[] });
  const r=await q(`
    SELECT p.player_id, p.name, p.role, p.profile_pic_url, u.email AS user_email
    FROM players p
    LEFT JOIN users u ON u.player_id = p.player_id
    WHERE p.player_id ILIKE $1 OR p.name ILIKE $1
    ORDER BY p.name ASC
    LIMIT 20
  `, ['%'+qv+'%']);
  ok(res,{ players: markOnlineField(r.rows) });
});
/* Confrontations head-to-head entre deux joueurs (depuis les journées) */
/* ====== Routes publiques (sans authentification) ====== */

// Tournois en cours / récents (public) — avec podium et nb participants
function publicTournamentsHandler(gameType) {
  return async (_req, res) => {
  const r = await q(`
    SELECT t.id, t.slug, t.name, t.format, t.status,
           t.starts_at, t.ended_at, t.winner_name,
           t.rr_match_mode, t.member_tournament, t.counts_for_title,
           (SELECT COUNT(*) FROM tournament_participants tp WHERE tp.tournament_id = t.id) AS participants_count
    FROM tournaments t
    WHERE t.status IN ('live','completed') AND t.game_type=$1 AND t.kind='tournament'
    ORDER BY COALESCE(t.starts_at, t.created_at) DESC
    LIMIT 12
  `, [gameType])

  // Pour chaque tournoi, récupérer le top 3 du classement
  const tournaments = []
  for (const t of r.rows) {
    const entry = { ...t, participants_count: Number(t.participants_count || 0), podium: [] }

    if (t.status === 'completed' || t.status === 'live') {
      try {
        const parts = await q(`SELECT id, display_name, player_id, seed FROM tournament_participants WHERE tournament_id=$1 ORDER BY seed ASC NULLS LAST, id ASC`, [t.id])
        const matches = await q(`SELECT id, round_no, slot_no, p1_participant_id, p2_participant_id, score_p1, score_p2, winner_participant_id, status, bracket_side FROM tournament_matches WHERE tournament_id=$1 ORDER BY round_no ASC, slot_no ASC`, [t.id])
        const ranking = rankTournamentParticipants(t, parts.rows, matches.rows)
        entry.podium = ranking.slice(0, 3).map(r => ({ rank: r.rank, name: r.display_name, player_id: r.player_id }))
      } catch (_) {}
    }
    tournaments.push(entry)
  }

  ok(res, { tournaments })
  };
}
app.get('/public/tournaments', publicTournamentsHandler('efoot'));

// Dernière journée confirmée (public) — classements D1 et D2 complets
// Vue publique d'une journée eFootball confirmée (classements D1/D2, champions, résultats).
async function buildPublicMatchday(row) {
  const p = row.payload || {}
  const inviteIds = collectInviteIdsFromPayload(p)
  const roles = await getPlayersRoles()

  const buildStandings = (matches, invites) => {
    const all = computeStandings(matches)
    const members = all.filter(r => isEligibleMember(r.id, roles, invites, row.day))
    const guests  = all.filter(r => !isEligibleMember(r.id, roles, invites, row.day))
    const toRow = (r, i) => ({ rank: i+1, id: r.id, J: r.J, V: r.V, N: r.N, D: r.D, BP: r.BP, BC: r.BC, PTS: r.PTS, DIFF: r.DIFF })
    return {
      members: members.map(toRow),
      guests:  guests.map(toRow),
    }
  }

  // Résultats des matchs (seulement ceux avec scores)
  const buildResults = (matches) => (matches || [])
    .filter(m => m.p1 && m.p2 && (m.a1 != null || m.r1 != null))
    .map(m => ({
      p1: m.p1, p2: m.p2,
      a1: m.a1 ?? null, a2: m.a2 ?? null,
      r1: m.r1 ?? null, r2: m.r2 ?? null,
    }))

  const d1 = buildStandings(p.d1 || [], inviteIds)
  const d2 = buildStandings(p.d2 || [], inviteIds)

  return {
    day:       dayjs(row.day).format('YYYY-MM-DD'),
    status:    'confirmed',
    champions: p.champions || {},
    barrage:   p.barrage   || {},
    d1_count:  (p.d1 || []).length,
    d2_count:  (p.d2 || []).length,
    d1,
    d2,
    results_d1: buildResults(p.d1),
    results_d2: buildResults(p.d2),
  }
}

app.get('/public/latest-day', async (_req, res) => {
  const s = await q(`SELECT id FROM seasons WHERE is_closed=false ORDER BY id DESC LIMIT 1`)
  if (!s.rowCount) return ok(res, { day: null })
  const r = await q(`SELECT day, payload FROM matchday WHERE season_id=$1 ORDER BY day DESC LIMIT 1`, [s.rows[0].id])
  if (!r.rowCount) return ok(res, { day: null })
  ok(res, await buildPublicMatchday(r.rows[0]))
})

// Journées confirmées d'une saison (la plus récente d'abord).
app.get('/public/matchdays', async (req, res) => {
  try {
    const sid = await resolveTekkenSeasonId(req.query.season_id)
    if (!sid) return ok(res, { season_id: null, days: [] })
    const r = await q(`SELECT day, payload FROM matchday WHERE season_id=$1 ORDER BY day DESC`, [sid])
    const days = r.rows.map((row) => {
      const c = (row.payload || {}).champions || {}
      return { day: dayjs(row.day).format('YYYY-MM-DD'), champion_d1: c.d1?.id || null, champion_d2: c.d2?.id || null }
    })
    ok(res, { season_id: sid, days })
  } catch (e) { bad(res, 500, e.message || 'Journées indisponibles') }
})

app.get('/public/matchday/:date', async (req, res) => {
  const d = String(req.params.date || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return bad(res, 400, 'Date invalide')
  try {
    const r = await q(`SELECT day, payload FROM matchday WHERE day=$1`, [d])
    if (!r.rowCount) return bad(res, 404, 'Journée introuvable')
    ok(res, await buildPublicMatchday(r.rows[0]))
  } catch (e) { bad(res, 500, e.message || 'Journée indisponible') }
})

// Demande de membre (public)
// ── Réglages du site (mini-CMS) ──────────────────────────────
app.get('/public/site-settings', async (_req, res) => {
  try {
    const r = await q(`SELECT data FROM site_settings WHERE id=1`)
    ok(res, { settings: r.rows[0]?.data || {} })
  } catch (e) {
    console.error('GET /public/site-settings', e)
    ok(res, { settings: {} })
  }
})

app.put('/admin/site-settings', auth, adminOnly, async (req, res) => {
  try {
    const data = (req.body && typeof req.body === 'object' && req.body.settings && typeof req.body.settings === 'object')
      ? req.body.settings
      : (req.body || {})
    await q(
      `INSERT INTO site_settings (id, data, updated_at) VALUES (1, $1::jsonb, now())
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [JSON.stringify(data)]
    )
    ok(res, { ok: true, settings: data })
  } catch (e) {
    console.error('PUT /admin/site-settings', e)
    bad(res, 500, 'Enregistrement impossible')
  }
})

app.post('/admin/site-media', auth, adminOnly, siteUpload.single('file'), async (req, res) => {
  if (!req.file) return bad(res, 400, 'Aucun fichier')
  try {
    const url = await saveSiteMedia(req.file)
    ok(res, { url })
  } catch (e) {
    console.error('POST /admin/site-media', e)
    bad(res, 500, 'Upload impossible')
  }
})

// ── Actualités / annonces du club ────────────────────────────
app.get('/public/news', async (_req, res) => {
  try {
    const r = await q(
      `SELECT id, title, body, tag, pinned, created_at, updated_at FROM news
       WHERE published = true ORDER BY pinned DESC, created_at DESC LIMIT 20`
    )
    ok(res, { news: r.rows })
  } catch (e) {
    console.error('GET /public/news', e)
    bad(res, 500, 'Impossible de charger les actualités')
  }
})

app.get('/admin/news', auth, adminOnly, async (_req, res) => {
  try {
    const r = await q(`SELECT * FROM news ORDER BY pinned DESC, created_at DESC`)
    ok(res, { news: r.rows })
  } catch (e) {
    console.error('GET /admin/news', e)
    bad(res, 500, 'Impossible de charger les actualités')
  }
})

app.post('/admin/news', auth, adminOnly, async (req, res) => {
  try {
    const { title, body, tag, pinned, published } = req.body || {}
    if (!title || !String(title).trim()) return bad(res, 400, 'Titre requis')
    const r = await q(
      `INSERT INTO news (title, body, tag, pinned, published) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [String(title).trim(), String(body || ''), tag ? String(tag).trim() : null, !!pinned, published !== false]
    )
    ok(res, { news: r.rows[0] })
  } catch (e) {
    console.error('POST /admin/news', e)
    bad(res, 500, 'Création impossible')
  }
})

app.put('/admin/news/:id', auth, adminOnly, async (req, res) => {
  try {
    const { title, body, tag, pinned, published } = req.body || {}
    if (!title || !String(title).trim()) return bad(res, 400, 'Titre requis')
    const r = await q(
      `UPDATE news SET title=$1, body=$2, tag=$3, pinned=$4, published=$5, updated_at=now()
       WHERE id=$6 RETURNING *`,
      [String(title).trim(), String(body || ''), tag ? String(tag).trim() : null, !!pinned, published !== false, req.params.id]
    )
    if (!r.rows[0]) return bad(res, 404, 'Introuvable')
    ok(res, { news: r.rows[0] })
  } catch (e) {
    console.error('PUT /admin/news/:id', e)
    bad(res, 500, 'Modification impossible')
  }
})

app.delete('/admin/news/:id', auth, adminOnly, async (req, res) => {
  try {
    await q(`DELETE FROM news WHERE id=$1`, [req.params.id])
    ok(res, { ok: true })
  } catch (e) {
    console.error('DELETE /admin/news/:id', e)
    bad(res, 500, 'Suppression impossible')
  }
})

// Classement général public (par jeu). game=efoot (défaut) | tekken
app.get('/public/standings', async (req, res) => {
  try {
    const game = String(req.query.game || 'efoot').toLowerCase() === 'tekken' ? 'tekken' : 'efoot'

    // Pôle Tekken en préparation — pas encore de classement
    if (game === 'tekken') {
      const ladder = await q(`
        SELECT tl.player_id, p.name, p.profile_pic_url,
               tl.elo, tl.wins, tl.losses, tl.streak, tl.best_streak, tl.peak_elo
        FROM tekken_ladder tl
        JOIN players p ON p.player_id = tl.player_id
        ORDER BY tl.elo DESC, tl.wins DESC
      `);
      return ok(res, { game, available: true, ladder: ladder.rows })
    }

    let season = (await q(`SELECT id, name FROM seasons WHERE is_closed=false ORDER BY id DESC LIMIT 1`)).rows[0]
    if (!season) season = (await q(`SELECT id, name FROM seasons ORDER BY id DESC LIMIT 1`)).rows[0]
    if (!season) return ok(res, { game, available: true, season: null, days_count: 0, threshold: 0, classed_count: 0, standings: [] })

    const all = await computeSeasonStandings(season.id)
    const daysCount = (await q(`SELECT COUNT(*)::int AS c FROM matchday WHERE season_id=$1`, [season.id])).rows[0]?.c || 0
    const threshold = daysCount ? Math.ceil(daysCount * 0.25) : 0
    // Vitrine publique : uniquement le Top 10 des joueurs classés (le détail complet reste réservé aux membres)
    const classed = all.filter(r => (r.participations || 0) >= threshold)
    const top = classed.slice(0, 10).map(r => ({
      id: r.id, name: r.name, total: r.total, participations: r.participations,
      moyenne: r.moyenne, won_d1: r.won_d1, won_d2: r.won_d2,
    }))
    ok(res, { game, available: true, season: { id: season.id, name: season.name }, days_count: daysCount, threshold, classed_count: classed.length, standings: top })
  } catch (e) {
    console.error('GET /public/standings', e)
    ok(res, { game: 'efoot', available: true, season: null, days_count: 0, standings: [] })
  }
})

// Palmarès : champions (podium) de chaque saison
app.get('/public/palmares', async (_req, res) => {
  try {
    const seasons = (await q(`SELECT id, name, is_closed, started_at, ended_at FROM seasons ORDER BY id DESC`)).rows
    const out = []
    for (const s of seasons) {
      const daysCount = (await q(`SELECT COUNT(*)::int AS c FROM matchday WHERE season_id=$1`, [s.id])).rows[0]?.c || 0
      const threshold = daysCount ? Math.ceil(daysCount * 0.25) : 0
      const standings = await computeSeasonStandings(s.id)
      const classed = standings.filter(r => (r.participations || 0) >= threshold)
      const podium = classed.slice(0, 3).map(r => ({
        id: r.id, name: r.name, moyenne: r.moyenne, total: r.total,
        participations: r.participations, won_d1: r.won_d1, won_d2: r.won_d2,
      }))
      const tk = await computeTekkenSeasonStandings(s.id)
      out.push({
        id: s.id, name: s.name, is_closed: s.is_closed, ended_at: s.ended_at,
        journees: daysCount, classed_count: classed.length, podium,
        tekken: {
          journees: tk.journees_count,
          podium: tk.standings.slice(0, 3).map((r) => ({ id: r.player_id, name: r.name, points: r.points, titles: r.titles, wins: r.wins })),
        },
      })
    }
    ok(res, { seasons: out })
  } catch (e) {
    console.error('GET /public/palmares', e)
    bad(res, 500, 'Impossible de charger le palmarès')
  }
})

// Records all-time du club
app.get('/public/records', async (_req, res) => {
  try {
    const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v)
    const days = (await q(`SELECT day, payload FROM matchday ORDER BY day ASC`)).rows
    const roles = await getPlayersRoles() // pour exclure les invités des records du club

    let carton = null              // plus large victoire (une manche)
    let topJournee = null          // plus de buts sur une journée
    const d1Titles = new Map()     // titres D1 par joueur
    const d1Seq = []               // séquence chrono des champions D1

    for (const row of days) {
      const day = dayjs(row.day).format('YYYY-MM-DD')
      const p = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
      const inviteIds = collectInviteIdsFromPayload(p)
      const isMember = id => isEligibleMember(id, roles, inviteIds, row.day)
      const goalsByPlayer = new Map()

      for (const div of ['d1', 'd2']) {
        for (const m of (p[div] || [])) {
          if (!m?.p1 || !m?.p2) continue
          const legs = [
            [num(m.a1), num(m.a2)],
            [num(m.r1), num(m.r2)],
          ]
          for (const [g1, g2] of legs) {
            if (g1 === null || g2 === null) continue
            if (isMember(m.p1)) goalsByPlayer.set(m.p1, (goalsByPlayer.get(m.p1) || 0) + g1)
            if (isMember(m.p2)) goalsByPlayer.set(m.p2, (goalsByPlayer.get(m.p2) || 0) + g2)
            if (g1 !== g2 && isMember(m.p1) && isMember(m.p2)) {
              const margin = Math.abs(g1 - g2)
              if (!carton || margin > carton.margin) {
                const p1Win = g1 > g2
                carton = {
                  margin, date: day, div: div.toUpperCase(),
                  winner: p1Win ? m.p1 : m.p2, loser: p1Win ? m.p2 : m.p1,
                  wScore: Math.max(g1, g2), lScore: Math.min(g1, g2),
                }
              }
            }
          }
        }
      }
      for (const [pid, g] of goalsByPlayer) {
        if (!topJournee || g > topJournee.goals) topJournee = { id: pid, goals: g, date: day }
      }
      const c1 = p?.champions?.d1?.id
      if (c1 && isMember(c1)) { d1Titles.set(c1, (d1Titles.get(c1) || 0) + 1); d1Seq.push({ id: c1, date: day }) }
    }

    // Meilleure série D1
    d1Seq.sort((a, b) => String(a.date).localeCompare(String(b.date)))
    let bestStreak = null, sCur = null, sLen = 0
    for (const c of d1Seq) {
      if (c.id === sCur) sLen++; else { sCur = c.id; sLen = 1 }
      if (!bestStreak || sLen > bestStreak.streak) bestStreak = { id: sCur, streak: sLen }
    }

    // Plus de titres D1
    let mostTitles = null
    for (const [id, n] of d1Titles) if (!mostTitles || n > mostTitles.count) mostTitles = { id, count: n }

    // Meilleure moyenne de saison (parmi les classés)
    const seasons = (await q(`SELECT id, name FROM seasons ORDER BY id ASC`)).rows
    let bestAvg = null
    for (const s of seasons) {
      const daysCount = (await q(`SELECT COUNT(*)::int c FROM matchday WHERE season_id=$1`, [s.id])).rows[0]?.c || 0
      const threshold = daysCount ? Math.ceil(daysCount * 0.25) : 0
      const st = await computeSeasonStandings(s.id)
      const top = st.filter(r => (r.participations || 0) >= threshold)[0]
      if (top && (!bestAvg || top.moyenne > bestAvg.moyenne)) {
        bestAvg = { id: top.id, moyenne: top.moyenne, season: String(s.name || '').replace(/^"|"$/g, '') }
      }
    }

    // Noms des joueurs impliqués
    const ids = [...new Set([carton?.winner, carton?.loser, topJournee?.id, bestStreak?.id, mostTitles?.id, bestAvg?.id].filter(Boolean))]
    const nameById = new Map()
    if (ids.length) {
      const r = await q(`SELECT player_id, name FROM players WHERE player_id = ANY($1::text[])`, [ids])
      for (const row of r.rows) nameById.set(row.player_id, row.name)
    }
    const nm = id => nameById.get(id) || id

    // Tekken : ELO record, plus longue série, plus de titres de journée.
    const peak = (await q(`SELECT l.player_id, p.name, l.peak_elo FROM tekken_ladder l JOIN players p ON p.player_id=l.player_id
                           ORDER BY l.peak_elo DESC, l.wins DESC LIMIT 1`)).rows[0] || null
    const tkStreak = (await q(`SELECT l.player_id, p.name, l.best_streak FROM tekken_ladder l JOIN players p ON p.player_id=l.player_id
                               WHERE l.best_streak > 0 ORDER BY l.best_streak DESC, l.elo DESC LIMIT 1`)).rows[0] || null
    const tkTitles = (await q(`
      SELECT tp.player_id, MAX(tp.display_name) AS name, COUNT(*)::int AS count
      FROM tournaments t JOIN tournament_participants tp ON tp.tournament_id=t.id AND tp.display_name=t.winner_name
      WHERE t.game_type='tekken' AND t.kind='journee' AND t.status IN ('completed','archived') AND tp.player_id IS NOT NULL
      GROUP BY tp.player_id ORDER BY count DESC LIMIT 1`)).rows[0] || null

    ok(res, {
      tekken: {
        peak_elo: peak && peak.peak_elo > 1200 ? { id: peak.player_id, name: peak.name, elo: peak.peak_elo } : null,
        best_streak: tkStreak ? { id: tkStreak.player_id, name: tkStreak.name, streak: tkStreak.best_streak } : null,
        most_titles: tkTitles ? { id: tkTitles.player_id, name: tkTitles.name, count: tkTitles.count } : null,
      },
      records: {
        carton: carton ? { ...carton, winner_name: nm(carton.winner), loser_name: nm(carton.loser) } : null,
        top_journee: topJournee ? { ...topJournee, name: nm(topJournee.id) } : null,
        best_streak: bestStreak ? { ...bestStreak, name: nm(bestStreak.id) } : null,
        most_titles: mostTitles ? { ...mostTitles, name: nm(mostTitles.id) } : null,
        best_avg: bestAvg ? { ...bestAvg, name: nm(bestAvg.id) } : null,
      },
    })
  } catch (e) {
    console.error('GET /public/records', e)
    bad(res, 500, 'Impossible de charger les records')
  }
})

// Profil public d'un joueur : stats saison, titres, forme
app.get('/public/player/:id', async (req, res) => {
  try {
    const id = String(req.params.id)
    const pr = await q(`SELECT player_id, name, role, profile_pic_url, created_at FROM players WHERE player_id=$1`, [id])
    if (!pr.rowCount) return bad(res, 404, 'joueur inconnu')
    const player = pr.rows[0]
    const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v)

    let season = (await q(`SELECT id, name FROM seasons WHERE is_closed=false ORDER BY id DESC LIMIT 1`)).rows[0]
      || (await q(`SELECT id, name FROM seasons ORDER BY id DESC LIMIT 1`)).rows[0]
    let stats = null
    if (season) {
      const standings = await computeSeasonStandings(season.id)
      const idx = standings.findIndex(r => r.id === id)
      if (idx >= 0) stats = { moyenne: standings[idx].moyenne, total: standings[idx].total, participations: standings[idx].participations, rank: idx + 1, classed: standings.length }
    }

    const agg = { J: 0, V: 0, N: 0, D: 0, BP: 0, BC: 0 }
    const form = []
    const titles = { d1: 0, d2: 0, list: [] }
    const allDays = (await q(`SELECT day, season_id, payload FROM matchday ORDER BY day ASC`)).rows
    for (const row of allDays) {
      const day = dayjs(row.day).format('YYYY-MM-DD')
      const p = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
      if (p?.champions?.d1?.id === id) { titles.d1++; titles.list.push({ date: day, div: 'D1' }) }
      if (p?.champions?.d2?.id === id) { titles.d2++; titles.list.push({ date: day, div: 'D2' }) }
      if (season && row.season_id === season.id) {
        for (const div of ['d1', 'd2']) {
          for (const m of (p[div] || [])) {
            if (m.p1 !== id && m.p2 !== id) continue
            const isP1 = m.p1 === id
            const legs = []
            const a1 = num(m.a1), a2 = num(m.a2), r1 = num(m.r1), r2 = num(m.r2)
            if (a1 !== null && a2 !== null) legs.push(isP1 ? [a1, a2] : [a2, a1])
            if (r1 !== null && r2 !== null) legs.push(isP1 ? [r1, r2] : [r2, r1])
            for (const [gf, ga] of legs) {
              agg.J++; agg.BP += gf; agg.BC += ga
              const rr = gf > ga ? 'V' : (gf < ga ? 'D' : 'N')
              agg[rr]++; form.push(rr)
            }
          }
        }
      }
    }
    titles.list.reverse()

    ok(res, {
      player: { id: player.player_id, name: player.name, role: player.role, avatar: player.profile_pic_url },
      season: season ? { id: season.id, name: String(season.name || '').replace(/^"|"$/g, '') } : null,
      stats, agg, form: form.slice(-8), titles: { d1: titles.d1, d2: titles.d2, list: titles.list.slice(0, 12) },
    })
  } catch (e) {
    console.error('GET /public/player/:id', e)
    bad(res, 500, 'Impossible de charger le profil')
  }
})

// Face-à-face public entre deux joueurs (toutes journées)
app.get('/public/faceoff/:a/:b', async (req, res) => {
  try {
    const a = String(req.params.a), b = String(req.params.b)
    const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v)
    const nm = await q(`SELECT player_id, name FROM players WHERE player_id = ANY($1::text[])`, [[a, b]])
    const nameById = new Map(nm.rows.map(r => [r.player_id, r.name]))
    const t = { legs: 0, aWins: 0, bWins: 0, draws: 0, aGoals: 0, bGoals: 0, matches: [] }
    const days = (await q(`SELECT day, payload FROM matchday ORDER BY day DESC`)).rows
    for (const row of days) {
      const day = dayjs(row.day).format('YYYY-MM-DD')
      const p = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
      for (const div of ['d1', 'd2']) {
        for (const m of (p[div] || [])) {
          if (!((m.p1 === a && m.p2 === b) || (m.p1 === b && m.p2 === a))) continue
          const aIsP1 = m.p1 === a
          const legs = []
          const a1 = num(m.a1), a2 = num(m.a2), r1 = num(m.r1), r2 = num(m.r2)
          if (a1 !== null && a2 !== null) legs.push(aIsP1 ? [a1, a2] : [a2, a1])
          if (r1 !== null && r2 !== null) legs.push(aIsP1 ? [r1, r2] : [r2, r1])
          for (const [ga, gb] of legs) {
            t.legs++; t.aGoals += ga; t.bGoals += gb
            if (ga > gb) t.aWins++; else if (gb > ga) t.bWins++; else t.draws++
            if (t.matches.length < 10) t.matches.push({ date: day, div: div.toUpperCase(), a: ga, b: gb })
          }
        }
      }
    }
    ok(res, { a, b, a_name: nameById.get(a) || a, b_name: nameById.get(b) || b, ...t })
  } catch (e) {
    console.error('GET /public/faceoff', e)
    bad(res, 500, 'Impossible de charger le face-à-face')
  }
})

// Annuaire public des membres (hors invités)
app.get('/public/members', async (_req, res) => {
  const r = await q(`
    SELECT player_id, name, role, profile_pic_url, created_at, COALESCE(main_game, 'efoot') AS main_game,
           COALESCE(admission_year, EXTRACT(YEAR FROM created_at)::INT) AS admission_year
    FROM players
    WHERE UPPER(COALESCE(role,'MEMBRE')) <> 'INVITE'
    ORDER BY name ASC
  `)
  ok(res, { members: r.rows })
})

app.post('/public/inscription', async (req, res) => {
  const { name, email, phone, birthdate, profession, address, platform, frequency, message, games } = req.body || {}
  if (!name || !name.trim()) return bad(res, 400, 'Nom requis')
  if (!email || !email.trim()) return bad(res, 400, 'Email requis')
  if (!phone || !phone.trim()) return bad(res, 400, 'Téléphone requis')
  const existing = await q(`SELECT id FROM membership_requests WHERE email=$1 AND status='pending'`, [email.trim().toLowerCase()])
  if (existing.rowCount) return bad(res, 409, 'Une demande est déjà en attente pour cet email')
  const gamesArr = Array.isArray(games) ? games.filter(Boolean) : (games ? [games] : [])
  // Le club ne pratique qu'eFootball (console) et Tekken.
  if (!gamesArr.length || gamesArr.some((g) => g !== 'efoot' && g !== 'tekken')) {
    return bad(res, 400, 'Le club est réservé aux joueurs eFootball (console) et Tekken')
  }
  if (String(platform || '').toLowerCase() === 'mobile') {
    return bad(res, 400, 'eFootball se joue sur console au club : la version mobile n’est pas acceptée')
  }
  const extra = JSON.stringify({
    phone: phone.trim(), birthdate: birthdate || null,
    profession: (profession || '').trim() || null, address: (address || '').trim() || null,
    platform: platform||null, frequency: frequency||null, games: gamesArr,
  })
  const r = await q(`
    INSERT INTO membership_requests(name, email, message, extra)
    VALUES($1, $2, $3, $4) RETURNING id, created_at
  `, [name.trim(), email.trim().toLowerCase(), (message || '').trim() || null, extra])

  // Notifier les admins connectés en temps réel
  const count = await q(`SELECT COUNT(*) FROM membership_requests WHERE status='pending'`)
  io.emit('membership:new', {
    id: r.rows[0].id,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    platform: platform || null,
    pendingCount: Number(count.rows[0].count),
  })

  // Accusé de réception au demandeur (best-effort, ne bloque jamais la réponse HTTP)
  sendEmail({
    to: email.trim().toLowerCase(),
    subject: 'Ta demande d\'adhésion GOUZEPE Gaming Club a bien été reçue',
    html: membershipReceivedEmail(name.trim()),
  }).catch(() => {})

  ok(res, { id: r.rows[0].id, message: 'Demande envoyée, un admin la traitera prochainement.' })
})

// Comptage des demandes en attente (pour le badge nav)
app.get('/admin/membership-requests/count', auth, adminOnly, async (_req, res) => {
  const r = await q(`SELECT COUNT(*) FROM membership_requests WHERE status='pending'`)
  ok(res, { count: Number(r.rows[0].count) })
})

// Admin : liste des demandes
app.get('/admin/membership-requests', auth, adminOnly, async (req, res) => {
  const status = req.query.status || 'pending'
  const r = await q(`
    SELECT id, name, email, message, extra, status, created_at, reviewed_at, player_id, review_message
    FROM membership_requests
    WHERE status=$1
    ORDER BY created_at DESC
  `, [status])
  ok(res, { requests: r.rows })
})

// Admin : rejeter une demande (l'approbation passe par /approve ci-dessous,
// qui crée le joueur + le compte en plus de changer le statut)
app.patch('/admin/membership-requests/:id', auth, adminOnly, async (req, res) => {
  const id = +req.params.id
  const { status } = req.body || {}
  if (!['approved', 'rejected'].includes(status)) return bad(res, 400, 'status invalide')
  if (status === 'approved') return bad(res, 400, 'Utilise /admin/membership-requests/:id/approve pour approuver')
  const reviewMessage = String(req.body?.message || '').trim() || null
  const r = await q(`
    UPDATE membership_requests
    SET status=$1, reviewed_at=now(), reviewed_by=$2, review_message=$4
    WHERE id=$3 RETURNING id, name, email, status, review_message
  `, [status, req.user.uid, id, reviewMessage])
  if (!r.rowCount) return bad(res, 404, 'Demande introuvable')

  // Message de refus envoyé au demandeur (best-effort, ne bloque jamais la réponse HTTP)
  if (status === 'rejected') {
    sendEmail({
      to: r.rows[0].email,
      subject: 'Concernant ta demande d\'adhésion GOUZEPE Gaming Club',
      html: membershipRejectedEmail(r.rows[0].name, reviewMessage),
    }).catch(() => {})
  }

  ok(res, { request: r.rows[0] })
})

// Admin : approuver une demande — crée le joueur + le compte de connexion et
// les lie, en un seul geste (au lieu de tout retaper dans Admin Joueurs puis
// Admin Utilisateurs). Les champs sont pré-remplis côté front depuis la
// demande, mais restent modifiables par l'admin avant confirmation.
app.post('/admin/membership-requests/:id/approve', auth, adminOnly, async (req, res) => {
  try {
    const id = +req.params.id
    const reqRow = (await q(`SELECT * FROM membership_requests WHERE id=$1`, [id])).rows[0]
    if (!reqRow) return bad(res, 404, 'Demande introuvable')
    if (reqRow.status !== 'pending') return bad(res, 409, 'Cette demande a déjà été traitée')

    let { player_id, name, main_game, admission_year, email, password } = req.body || {}
    player_id = String(player_id || '').trim()
    name = String(name || reqRow.name || '').trim()
    email = normEmail(email || reqRow.email)
    main_game = ['efoot', 'tekken', 'both'].includes(main_game) ? main_game : 'efoot'
    const year = admission_year ? parseInt(admission_year) || new Date().getFullYear() : new Date().getFullYear()
    password = String(password || '').trim() || '1234'

    if (!player_id) return bad(res, 400, 'ID joueur requis')
    if (!name) return bad(res, 400, 'Nom requis')
    if (!email) return bad(res, 400, 'Email requis')

    const existingPlayer = await q(`SELECT player_id FROM players WHERE player_id=$1`, [player_id])
    if (existingPlayer.rowCount) return bad(res, 409, 'Ce joueur existe déjà')

    // Crée le joueur
    const playerRow = (await q(
      `INSERT INTO players (player_id, name, role, admission_year, main_game) VALUES ($1,$2,'MEMBRE',$3,$4) RETURNING *`,
      [player_id, name, year, main_game]
    )).rows[0]

    // Crée ou relie le compte de connexion
    const existingUser = (await q(`SELECT id, player_id FROM users WHERE email=$1`, [email])).rows[0]
    let userId
    if (existingUser) {
      if (existingUser.player_id && existingUser.player_id !== player_id) {
        return bad(res, 409, `Cet email est déjà lié au joueur ${existingUser.player_id}`)
      }
      const hash = await bcrypt.hash(password, 10)
      await q(`UPDATE users SET password_hash=$2, player_id=$3 WHERE id=$1`, [existingUser.id, hash, player_id])
      userId = existingUser.id
    } else {
      const hash = await bcrypt.hash(password, 10)
      const newUser = (await q(
        `INSERT INTO users (email, password_hash, role, player_id) VALUES ($1,$2,'member',$3) RETURNING id`,
        [email, hash, player_id]
      )).rows[0]
      userId = newUser.id
    }

    const updated = (await q(`
      UPDATE membership_requests
      SET status='approved', reviewed_at=now(), reviewed_by=$2, player_id=$3
      WHERE id=$1 RETURNING id, name, email, status, player_id
    `, [id, req.user.uid, player_id])).rows[0]

    ok(res, { request: updated, player: playerRow, user: { id: userId, email, password } })
  } catch (e) {
    console.error('POST /admin/membership-requests/:id/approve', e)
    if (e.code === '23505') return bad(res, 409, 'Ce joueur ou ce compte existe déjà')
    bad(res, 500, 'Approbation impossible')
  }
})

app.get('/players/h2h', auth, async (req, res) => {
  const { p1: pid1, p2: pid2, season } = req.query
  if (!pid1 || !pid2) return bad(res, 400, 'p1 et p2 requis')
  if (pid1 === pid2) return bad(res, 400, 'joueurs identiques')

  const sid = season ? +season : null
  const whereClause = sid
    ? `WHERE season_id = $1 ORDER BY day ASC`
    : `ORDER BY day ASC`
  const days = await q(
    `SELECT day, payload FROM matchday ${whereClause}`,
    sid ? [sid] : []
  )

  const sc = v => (v !== null && v !== undefined && v !== '') ? Number(v) : null

  const stats1 = { wins: 0, draws: 0, losses: 0, gf: 0, ga: 0, legs: 0 }
  const stats2 = { wins: 0, draws: 0, losses: 0, gf: 0, ga: 0, legs: 0 }
  const byDiv  = { D1: { legs:0, gf1:0, ga1:0, wins1:0, draws:0, wins2:0 }, D2: { legs:0, gf1:0, ga1:0, wins1:0, draws:0, wins2:0 } }
  const bySource = {
    journee: { legs:0, wins1:0, draws:0, wins2:0, gf1:0, ga1:0 },
    tournoi: { legs:0, wins1:0, draws:0, wins2:0, gf1:0, ga1:0 },
    duel:    { legs:0, wins1:0, draws:0, wins2:0, gf1:0, ga1:0 },
  }
  const matches = []

  // Ajoute un match du point de vue du joueur 1 (gf1 = buts marqués par p1)
  const addLeg = (gf1, ga1, { date, source, context, div = null }) => {
    if (gf1 === null || ga1 === null || Number.isNaN(gf1) || Number.isNaN(ga1)) return
    stats1.legs++; stats1.gf += gf1; stats1.ga += ga1
    stats2.legs++; stats2.gf += ga1; stats2.ga += gf1
    const bs = bySource[source]
    if (bs) { bs.legs++; bs.gf1 += gf1; bs.ga1 += ga1 }
    if (gf1 > ga1)      { stats1.wins++; stats2.losses++; if (bs) bs.wins1++ }
    else if (ga1 > gf1) { stats2.wins++; stats1.losses++; if (bs) bs.wins2++ }
    else                { stats1.draws++; stats2.draws++; if (bs) bs.draws++ }
    if (div && byDiv[div]) {
      byDiv[div].legs++; byDiv[div].gf1 += gf1; byDiv[div].ga1 += ga1
      if (gf1 > ga1) byDiv[div].wins1++
      else if (ga1 > gf1) byDiv[div].wins2++
      else byDiv[div].draws++
    }
    matches.push({ date, source, context, gf1, ga1 })
  }

  // ── Journées (matchday) ───────────────────────────────────────
  for (const row of days.rows) {
    const p = row.payload || {}
    const dateStr = dayjs(row.day).format('YYYY-MM-DD')
    for (const divKey of ['d1', 'd2']) {
      const div = divKey.toUpperCase()
      for (const m of (p[divKey] || [])) {
        if (!m?.p1 || !m?.p2) continue
        const ab = m.p1 === pid1 && m.p2 === pid2
        const ba = m.p1 === pid2 && m.p2 === pid1
        if (!ab && !ba) continue
        if (ab) {
          addLeg(sc(m.a1), sc(m.a2), { date: dateStr, source: 'journee', context: `${div} · Aller`, div })
          addLeg(sc(m.r1), sc(m.r2), { date: dateStr, source: 'journee', context: `${div} · Retour`, div })
        } else {
          addLeg(sc(m.a2), sc(m.a1), { date: dateStr, source: 'journee', context: `${div} · Aller`, div })
          addLeg(sc(m.r2), sc(m.r1), { date: dateStr, source: 'journee', context: `${div} · Retour`, div })
        }
      }
    }
  }

  // Période de la saison (pour borner les duels qui n'ont pas de season_id)
  let seasonRange = null
  if (sid) {
    const sr = await q(`SELECT started_at, ended_at FROM seasons WHERE id=$1`, [sid])
    seasonRange = sr.rows[0] || null
  }

  // ── Duels exhibition ──────────────────────────────────────────
  const dcond = ['((p1_id=$1 AND p2_id=$2) OR (p1_id=$2 AND p2_id=$1))']
  const dvals = [pid1, pid2]
  if (seasonRange?.started_at) { dcond.push(`played_at >= $${dvals.length + 1}`); dvals.push(seasonRange.started_at) }
  if (seasonRange?.ended_at)   { dcond.push(`played_at <= $${dvals.length + 1}`); dvals.push(seasonRange.ended_at) }
  const duelRows = await q(
    `SELECT p1_id, p2_id, score_a, score_b, played_at FROM duels WHERE ${dcond.join(' AND ')}`,
    dvals
  )
  for (const d of duelRows.rows) {
    const ab = d.p1_id === pid1
    const gf1 = Number(ab ? d.score_a : d.score_b)
    const ga1 = Number(ab ? d.score_b : d.score_a)
    addLeg(gf1, ga1, { date: d.played_at ? dayjs(d.played_at).format('YYYY-MM-DD') : null, source: 'duel', context: 'Duel exhibition' })
  }

  // ── Matchs de tournoi ─────────────────────────────────────────
  const tcond = [
    `tm.status='completed'`,
    `tm.score_p1 IS NOT NULL AND tm.score_p2 IS NOT NULL`,
    `((tp1.player_id=$1 AND tp2.player_id=$2) OR (tp1.player_id=$2 AND tp2.player_id=$1))`,
  ]
  const tvals = [pid1, pid2]
  if (sid) { tcond.push(`t.season_id = $${tvals.length + 1}`); tvals.push(sid) }
  const tRows = await q(
    `SELECT tm.score_p1, tm.score_p2, COALESCE(tm.finished_at, tm.updated_at) AS played_at,
            tp1.player_id AS pl1, tp2.player_id AS pl2, t.name AS tname
     FROM tournament_matches tm
     JOIN tournament_participants tp1 ON tp1.id = tm.p1_participant_id
     JOIN tournament_participants tp2 ON tp2.id = tm.p2_participant_id
     JOIN tournaments t ON t.id = tm.tournament_id
     WHERE ${tcond.join(' AND ')}`,
    tvals
  )
  for (const r of tRows.rows) {
    const ab = r.pl1 === pid1
    const gf1 = Number(ab ? r.score_p1 : r.score_p2)
    const ga1 = Number(ab ? r.score_p2 : r.score_p1)
    addLeg(gf1, ga1, { date: r.played_at ? dayjs(r.played_at).format('YYYY-MM-DD') : null, source: 'tournoi', context: r.tname || 'Tournoi' })
  }

  const p1r = await q(`SELECT player_id, name FROM players WHERE player_id=$1`, [pid1])
  const p2r = await q(`SELECT player_id, name FROM players WHERE player_id=$1`, [pid2])
  const name1 = p1r.rows[0]?.name || pid1
  const name2 = p2r.rows[0]?.name || pid2

  matches.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))

  ok(res, {
    p1: { id: pid1, name: name1, ...stats1 },
    p2: { id: pid2, name: name2, ...stats2 },
    total_legs: stats1.legs,
    by_division: byDiv,
    by_source: bySource,
    recent: matches.slice(0, 50),
  })
})

app.get('/players/:pid', auth, async (req,res)=>{
  const r=await q(`SELECT player_id,name,role,profile_pic_url FROM players WHERE player_id=$1`,[req.params.pid]);
  if(!r.rowCount) return bad(res,404,'not found');
  const row = r.rows[0];
  const ts = presence.players.get(row.player_id);
  const online = ts && (Date.now()-ts < PRESENCE_TTL_MS);
  ok(res,{ player:{...row, online: !!online} });
});

/* ====== Tekken : Tournois ====== */

async function ensureTekkenTournament(id) {
  const r = await q(`SELECT id FROM tournaments WHERE id=$1 AND game_type='tekken'`, [id]);
  return r.rowCount > 0;
}

app.get('/tekken/tournaments', auth, listTournamentsHandler('tekken'));
app.get('/tekken/tournaments/:id', auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  try {
    if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi introuvable');
    const bundle = await getTournamentBundle(id);
    if (!bundle) return bad(res, 404, 'Tournoi introuvable');
    ok(res, bundle);
  } catch (e) { bad(res, 500, e.message); }
});
app.get('/tekken/tournaments/:id/standings', auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi introuvable');
  const t = await q(`SELECT format, nb_groups FROM tournaments WHERE id=$1`, [id]);
  if (!t.rowCount) return bad(res, 404, 'Tournoi introuvable');
  const fmt = t.rows[0].format;
  try {
    if (fmt === 'round_robin') {
      const standings = await computeRoundRobinStandings(null, id);
      ok(res, { standings });
    } else if (fmt === 'groups_knockout') {
      const nbG = t.rows[0].nb_groups || 2;
      const groups = [];
      for (let gn = 0; gn < nbG; gn++) groups.push({ group_no: gn, standings: await computeGroupStandings(null, id, gn) });
      ok(res, { groups });
    } else {
      return bad(res, 404, 'Pas de classement pour ce format');
    }
  } catch (e) { bad(res, 500, e.message); }
});
app.get('/public/tekken/tournaments', publicTournamentsHandler('tekken'));
app.get('/public/tournaments/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide')
  try {
    const bundle = await getTournamentBundle(id)
    if (!bundle || bundle.tournament.kind !== 'tournament' || !['live', 'completed', 'archived'].includes(bundle.tournament.status)) {
      return bad(res, 404, 'Tournoi introuvable')
    }
    const ranking = rankTournamentParticipants(bundle.tournament, bundle.participants.map((p) => ({ ...p, display_name: p.name })), bundle.matches)
      .map((r) => ({ rank: r.rank, name: r.display_name, player_id: r.player_id || null }))
    ok(res, { ...bundle, ranking })
  } catch (e) { bad(res, 500, e.message || 'Tournoi indisponible') }
})

// Saisons (lecture publique) : sélecteur de saison des pages Journées / Classement Tekken.
app.get('/public/seasons', async (_req, res) => {
  try {
    const r = await q(`SELECT id, name, is_closed, started_at, ended_at FROM seasons ORDER BY id DESC`);
    ok(res, { seasons: r.rows });
  } catch (e) { bad(res, 500, e.message || 'Saisons indisponibles'); }
});

app.post('/admin/tekken/tournaments', auth, adminOnly, createTournamentHandler('tekken'));

const updateTekkenTournamentHandler = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi Tekken introuvable');
  req.params.id = String(id);
  // Tekken n'a pas de "buts" : le classement y est toujours aux victoires, quoi qu'envoie le client.
  if (req.body?.rr_standings_mode !== undefined) req.body.rr_standings_mode = 'wins';
  // Une journée compte toujours pour l'ELO : on ignore toute tentative de la passer en amicale.
  const k = await q(`SELECT kind FROM tournaments WHERE id=$1`, [id]);
  if (k.rows[0]?.kind === 'journee' && req.body) {
    delete req.body.counts_for_title;
    delete req.body.member_tournament;
  }
  updateTournamentHandler(req, res);
};
app.patch('/admin/tekken/tournaments/:id', auth, adminOnly, updateTekkenTournamentHandler);
// PUT aussi, comme pour eFootball : l'écran admin change le statut en PUT.
app.put('/admin/tekken/tournaments/:id', auth, adminOnly, updateTekkenTournamentHandler);

app.delete('/admin/tekken/tournaments/:id', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi Tekken introuvable');
  try {
    const t = await q(`SELECT id, name, status, member_tournament, starts_at FROM tournaments WHERE id=$1`, [id]);
    await q(`DELETE FROM tournaments WHERE id=$1`, [id]);
    emitTournamentRealtime(t.rows[0], 'deleted');
    ok(res, { ok: true, deleted: { id: t.rows[0].id, name: t.rows[0].name } });
  } catch (e) { bad(res, 500, e.message); }
});

app.put('/admin/tekken/tournaments/:id/participants', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi Tekken introuvable');
  const raw = Array.isArray(req.body?.names) ? req.body.names : [];
  const names = raw.map(x => String(x || '').trim()).filter(Boolean);
  if (names.length < 2) return bad(res, 400, 'Au moins 2 participants requis');
  if (new Set(names.map(n => n.toLowerCase())).size !== names.length) return bad(res, 400, 'Noms en doublon');
  if (names.some(n => n.length > 64)) return bad(res, 400, 'Nom trop long (max 64)');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, status FROM tournaments WHERE id=$1 FOR UPDATE`, [id]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    if (['completed','archived'].includes(t.rows[0].status)) { await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi verrouille'); }
    await client.query(`DELETE FROM tournament_matches WHERE tournament_id=$1`, [id]);
    await client.query(`DELETE FROM tournament_participants WHERE tournament_id=$1`, [id]);
    const seenPlayerIds = new Set();
    for (const token of names) {
      const ref = String(token).trim();
      const found = await client.query(`
        SELECT player_id, name, main_game FROM players
        WHERE (lower(player_id)=lower($1) OR lower(name)=lower($1))
        ORDER BY CASE WHEN lower(player_id)=lower($1) THEN 0 ELSE 1 END, player_id ASC LIMIT 3
      `, [ref]);
      if (!found.rowCount) { await client.query('ROLLBACK'); return bad(res, 400, `Joueur introuvable: ${ref}`); }
      const hasExact = found.rows.some(r => r.player_id.toLowerCase() === ref.toLowerCase());
      if (!hasExact && found.rowCount > 1) { await client.query('ROLLBACK'); return bad(res, 400, `Nom ambigu: ${ref}`); }
      const picked = found.rows[0];
      const pg = picked.main_game || 'efoot';
      if (pg !== 'tekken' && pg !== 'both') { await client.query('ROLLBACK'); return bad(res, 403, `${picked.name || picked.player_id} n'est pas du pole Tekken`); }
      if (seenPlayerIds.has(picked.player_id)) { await client.query('ROLLBACK'); return bad(res, 400, `Doublon: ${picked.name}`); }
      seenPlayerIds.add(picked.player_id);
      await client.query(`INSERT INTO tournament_participants(tournament_id, display_name, player_id, seed) VALUES($1,$2,$3,$4)`,
        [id, picked.name || picked.player_id, picked.player_id, seenPlayerIds.size]);
    }
    await client.query(`UPDATE tournaments SET status='draft', winner_name=NULL, ended_at=NULL, updated_at=now() WHERE id=$1`, [id]);
    await client.query('COMMIT');
    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'participants');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message);
  } finally { client.release(); }
});

app.post('/admin/tekken/tournaments/:id/generate', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi Tekken introuvable');
  req.params.id = String(id);
  // Delegate to existing generate handler
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, format, status, rr_match_mode FROM tournaments WHERE id=$1 FOR UPDATE`, [id]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    const fmt = t.rows[0].format;
    const rrMatchMode = t.rows[0].rr_match_mode || 'single';
    if (t.rows[0].status === 'archived') { await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi archive'); }
    const participants = await client.query(`SELECT id, seed FROM tournament_participants WHERE tournament_id=$1 ORDER BY seed ASC NULLS LAST, id ASC`, [id]);
    if (participants.rowCount < 2) { await client.query('ROLLBACK'); return bad(res, 400, 'Il faut au moins 2 participants'); }
    if (fmt === 'groups_knockout') {
      const nb_groups = Math.max(2, parseInt(req.body?.nb_groups || 2, 10));
      const qual_per_group = Math.max(1, parseInt(req.body?.qualifiers_per_group || 2, 10));
      if (nb_groups > participants.rowCount) { await client.query('ROLLBACK'); return bad(res, 400, 'Trop de groupes'); }
      if (qual_per_group > Math.floor(participants.rowCount / nb_groups)) { await client.query('ROLLBACK'); return bad(res, 400, 'Trop de qualifies/groupe'); }
    }
    await client.query(`DELETE FROM tournament_matches WHERE tournament_id=$1`, [id]);
    if (fmt === 'round_robin') await generateRoundRobin(client, id, participants, rrMatchMode);
    else if (fmt === 'double_elimination') await generateDoubleElimination(client, id, participants);
    else if (fmt === 'groups_knockout') {
      const nb_groups = Math.max(2, parseInt(req.body?.nb_groups || 2, 10));
      const qual_per_group = Math.max(1, parseInt(req.body?.qualifiers_per_group || 2, 10));
      await client.query(`UPDATE tournaments SET nb_groups=$1, qualifiers_per_group=$2, updated_at=now() WHERE id=$3`, [nb_groups, qual_per_group, id]);
      await generateGroupsKnockout(client, id, participants, nb_groups, qual_per_group);
    } else await generateSingleElimination(client, id, participants);
    if (fmt !== 'round_robin' && fmt !== 'groups_knockout') await autoAdvanceWalkovers(client, id);
    await client.query(`UPDATE tournaments SET status = CASE WHEN status='completed' THEN status ELSE 'live' END, updated_at=now() WHERE id=$1`, [id]);
    await client.query('COMMIT');
    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'generated');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message);
  } finally { client.release(); }
});

app.post('/admin/tekken/tournaments/:id/generate-knockout', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi Tekken introuvable');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, format, status, nb_groups, qualifiers_per_group FROM tournaments WHERE id=$1 FOR UPDATE`, [id]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    const { format, status, nb_groups, qualifiers_per_group } = t.rows[0];
    if (format !== 'groups_knockout') { await client.query('ROLLBACK'); return bad(res, 400, 'Format non applicable'); }
    if (status === 'archived') { await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi archive'); }
    const nbG = nb_groups || 2;
    const qualPG = qualifiers_per_group || 2;
    const pending = await client.query(`SELECT COUNT(*) FROM tournament_matches WHERE tournament_id=$1 AND bracket_side='G' AND status!='completed'`, [id]);
    if (Number(pending.rows[0].count) > 0) { await client.query('ROLLBACK'); return bad(res, 400, 'Phase de groupes non terminee'); }
    const perGroup = [];
    for (let gn = 0; gn < nbG; gn++) perGroup.push(await computeGroupStandings(client, id, gn));
    const qualifiers = [];
    for (let rank = 0; rank < qualPG; rank++) for (let gn = 0; gn < nbG; gn++) if (perGroup[gn][rank]) qualifiers.push({ id: perGroup[gn][rank].participant_id });
    if (qualifiers.length < 2) { await client.query('ROLLBACK'); return bad(res, 400, 'Pas assez de qualifies'); }
    await client.query(`DELETE FROM tournament_matches WHERE tournament_id=$1 AND (bracket_side IS NULL OR bracket_side != 'G')`, [id]);
    await generateSingleElimination(client, id, { rows: qualifiers, rowCount: qualifiers.length }, 100);
    await autoAdvanceWalkovers(client, id);
    await client.query('COMMIT');
    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'knockout-generated');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message);
  } finally { client.release(); }
});

app.post('/admin/tekken/tournaments/:id/matches/:matchId/result', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(id)) return bad(res, 404, 'Tournoi Tekken introuvable');
  req.params.id = String(id);
  // Forward to the shared match result handler logic
  const tournamentId = id;
  const matchId = Number(req.params.matchId);
  if (!Number.isInteger(matchId) || matchId <= 0) return bad(res, 400, 'id match invalide');
  const score1 = parseScoreValue(req.body?.score_p1);
  const score2 = parseScoreValue(req.body?.score_p2);
  if (score1 === null || score2 === null) return bad(res, 400, 'Scores invalides');
  if (score1 < 0 || score2 < 0 || score1 > 99 || score2 > 99) return bad(res, 400, 'Scores doivent etre entre 0 et 99');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, status, format, counts_for_title FROM tournaments WHERE id=$1 FOR UPDATE`, [tournamentId]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    if (t.rows[0].status === 'archived') { await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi archive'); }
    const format = t.rows[0].format;
    const countsForTitle = t.rows[0].counts_for_title;
    const m = await client.query(`SELECT id, tournament_id, status, best_of, p1_participant_id, p2_participant_id, winner_participant_id, next_match_id, next_match_slot, bracket_side, loser_next_match_id, loser_next_match_slot, group_no FROM tournament_matches WHERE id=$1 AND tournament_id=$2 FOR UPDATE`, [matchId, tournamentId]);
    if (!m.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Match introuvable'); }
    const match = m.rows[0];
    if (!match.p1_participant_id || !match.p2_participant_id) { await client.query('ROLLBACK'); return bad(res, 400, 'Match sans 2 participants'); }
    const isReedit = match.status === 'completed';
    const isGroupMatch = match.group_no !== null && match.group_no !== undefined;
    if (format === 'round_robin' || isGroupMatch) {
      const winnerRR = score1 > score2 ? match.p1_participant_id : (score2 > score1 ? match.p2_participant_id : null);
      await client.query(`UPDATE tournament_matches SET score_p1=$1, score_p2=$2, winner_participant_id=$3, status='completed', walkover=false, finished_at=COALESCE(finished_at, now()), updated_at=now() WHERE id=$4`, [score1, score2, winnerRR, match.id]);
      if (!isReedit && countsForTitle && winnerRR) await applyTekkenTournamentMatchElo(client, tournamentId, match, score1, score2);
      if (format === 'round_robin') { await checkRoundRobinCompletion(client, tournamentId); if (isReedit) await updateRoundRobinStandings(client, tournamentId); }
      else if (format === 'groups_knockout') await checkGroupTournamentCompletion(client, tournamentId);
    } else {
      if (score1 === score2) { await client.query('ROLLBACK'); return bad(res, 400, 'Match nul interdit en elimination'); }
      const newWinner = score1 > score2 ? match.p1_participant_id : match.p2_participant_id;
      const newLoser = score1 > score2 ? match.p2_participant_id : match.p1_participant_id;
      const oldWinner = match.winner_participant_id;
      const oldLoser = oldWinner ? (oldWinner === match.p1_participant_id ? match.p2_participant_id : match.p1_participant_id) : null;
      await client.query(`UPDATE tournament_matches SET score_p1=$1, score_p2=$2, winner_participant_id=$3, status='completed', walkover=false, finished_at=COALESCE(finished_at, now()), updated_at=now() WHERE id=$4`, [score1, score2, newWinner, match.id]);
      if (!isReedit && countsForTitle) await applyTekkenTournamentMatchElo(client, tournamentId, match, score1, score2);
      if (!isReedit || newWinner !== oldWinner) {
        if (isReedit && oldWinner && newWinner !== oldWinner) await cascadeResetWinner(client, tournamentId, match.next_match_id, oldWinner);
        await assignWinnerToNextMatch(client, tournamentId, match, newWinner);
      }
      const loserRoute = format === 'double_elimination' ? await resolveLoserRoute(client, tournamentId, match) : null;
      if (format === 'double_elimination' && loserRoute?.targetMatchId && newLoser) {
        if (isReedit && oldLoser && newLoser !== oldLoser) await cascadeResetWinner(client, tournamentId, loserRoute.targetMatchId, oldLoser);
        if (!isReedit || newLoser !== oldLoser) await assignLoserToNextMatch(client, tournamentId, match, newLoser, loserRoute);
      }
      await autoAdvanceWalkovers(client, tournamentId);
      await client.query(`UPDATE tournaments SET status = CASE WHEN status='draft' THEN 'live' ELSE status END, updated_at=now() WHERE id=$1`, [tournamentId]);
    }
    await client.query('COMMIT');
    const bundle = await getTournamentBundle(tournamentId);
    emitTournamentRealtime(bundle, 'score');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message);
  } finally { client.release(); }
});

// Sauvegarde en lot Tekken (voir la version eFootball juste au-dessus pour le contexte complet
// du fix) : un seul BEGIN/COMMIT et un seul verrou de tournoi pour tout le lot de scores.
app.post('/admin/tekken/tournaments/:id/matches/batch-result', auth, adminOnly, async (req, res) => {
  const tournamentId = Number(req.params.id);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) return bad(res, 400, 'id invalide');
  if (!await ensureTekkenTournament(tournamentId)) return bad(res, 404, 'Tournoi Tekken introuvable');

  const raw = Array.isArray(req.body?.results) ? req.body.results : [];
  if (!raw.length) return bad(res, 400, 'Aucun résultat à enregistrer');
  if (raw.length > 300) return bad(res, 400, 'Trop de résultats en un seul envoi');

  const MAX_SCORE = 99;
  const parsed = [];
  for (const r of raw) {
    const matchId = Number(r?.matchId);
    const score1 = parseScoreValue(r?.score_p1);
    const score2 = parseScoreValue(r?.score_p2);
    if (!Number.isInteger(matchId) || matchId <= 0) return bad(res, 400, 'id match invalide');
    if (score1 === null || score2 === null) return bad(res, 400, 'Scores invalides');
    if (score1 < 0 || score2 < 0 || score1 > MAX_SCORE || score2 > MAX_SCORE) {
      return bad(res, 400, `Scores doivent être entre 0 et ${MAX_SCORE}`);
    }
    parsed.push({ matchId, score1, score2 });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const t = await client.query(`SELECT id, status, format, counts_for_title FROM tournaments WHERE id=$1 FOR UPDATE`, [tournamentId]);
    if (!t.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, 'Tournoi introuvable'); }
    if (t.rows[0].status === 'archived') { await client.query('ROLLBACK'); return bad(res, 400, 'Tournoi archive'); }
    const format = t.rows[0].format;
    const countsForTitle = t.rows[0].counts_for_title;
    if (format !== 'round_robin' && format !== 'groups_knockout') {
      await client.query('ROLLBACK');
      return bad(res, 400, 'La sauvegarde en lot n\'est disponible que pour le round robin et les groupes');
    }

    for (const { matchId, score1, score2 } of parsed) {
      const m = await client.query(`
        SELECT id, best_of, p1_participant_id, p2_participant_id, group_no
        FROM tournament_matches WHERE id=$1 AND tournament_id=$2 FOR UPDATE
      `, [matchId, tournamentId]);
      if (!m.rowCount) { await client.query('ROLLBACK'); return bad(res, 404, `Match ${matchId} introuvable`); }
      const match = m.rows[0];
      if (!match.p1_participant_id || !match.p2_participant_id) {
        await client.query('ROLLBACK');
        return bad(res, 400, `Match ${matchId} sans 2 participants`);
      }
      const winnerRR = score1 > score2 ? match.p1_participant_id : (score2 > score1 ? match.p2_participant_id : null);
      await client.query(`
        UPDATE tournament_matches
        SET score_p1=$1, score_p2=$2, winner_participant_id=$3, status='completed',
            walkover=false, finished_at=COALESCE(finished_at, now()), updated_at=now()
        WHERE id=$4
      `, [score1, score2, winnerRR, match.id]);
      if (countsForTitle && winnerRR) await applyTekkenTournamentMatchElo(client, tournamentId, match, score1, score2);
    }

    if (format === 'round_robin') {
      await checkRoundRobinCompletion(client, tournamentId);
      await updateRoundRobinStandings(client, tournamentId);
    } else {
      await checkGroupTournamentCompletion(client, tournamentId);
      await client.query(`UPDATE tournaments SET status = CASE WHEN status='draft' THEN 'live' ELSE status END, updated_at=now() WHERE id=$1`, [tournamentId]);
    }

    await client.query('COMMIT');
    const bundle = await getTournamentBundle(tournamentId);
    emitTournamentRealtime(bundle, 'score');
    ok(res, bundle);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    bad(res, 500, e.message || 'Enregistrement en lot impossible');
  } finally {
    client.release();
  }
});

/* ====== Tekken : Journées (championnat) ======
   Une journée est un tournoi Tekken kind='journee', rattaché à une saison. Ses points ne sont
   pas stockés : ils sont recalculés depuis les matchs et le barème de la journée, si bien
   qu'une correction de score ou de barème se répercute partout (journée et saison). */
const TEKKEN_DAY_SCORING_DEFAULT = Object.freeze({ groupWin: 1, bracketWin: 2, losersWin: 1, championBonus: 3 });

function normalizeTekkenDayScoring(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const key of Object.keys(TEKKEN_DAY_SCORING_DEFAULT)) {
    const v = Number(src[key]);
    // Pas de 0,25, borné à [0, 50] : un barème absurde ne doit pas écraser le championnat.
    out[key] = Number.isFinite(v) && src[key] !== '' && src[key] !== null
      ? Math.min(50, Math.max(0, Math.round(v * 4) / 4))
      : TEKKEN_DAY_SCORING_DEFAULT[key];
  }
  return out;
}

// Phase d'un match, qui fixe les points de la victoire.
function tekkenMatchStage(format, m) {
  if (format === 'round_robin') return 'group';
  if (m.bracket_side === 'G' || (m.group_no !== null && m.group_no !== undefined)) return 'group';
  if (m.bracket_side === 'L') return 'losers';
  return 'bracket';
}

function computeTekkenDayPoints(tournament, participants, matches) {
  const scoring = normalizeTekkenDayScoring(tournament.scoring);
  const perStage = { group: scoring.groupWin, bracket: scoring.bracketWin, losers: scoring.losersWin };
  const rows = new Map();
  for (const p of participants) {
    rows.set(p.id, {
      participant_id: p.id, player_id: p.player_id || null, name: p.name || p.display_name,
      points: 0, wins: 0, losses: 0, rounds_diff: 0, champion: false,
    });
  }
  for (const m of matches) {
    // Exemptions et forfaits ne rapportent rien : il faut un vrai match joué entre deux joueurs.
    if (m.status !== 'completed' || m.walkover || !m.p1_participant_id || !m.p2_participant_id) continue;
    const a = rows.get(m.p1_participant_id);
    const b = rows.get(m.p2_participant_id);
    if (!a || !b) continue;
    const s1 = Number(m.score_p1) || 0;
    const s2 = Number(m.score_p2) || 0;
    a.rounds_diff += s1 - s2;
    b.rounds_diff += s2 - s1;
    if (!m.winner_participant_id) continue; // nul (round robin) : aucun point
    const winner = m.winner_participant_id === a.participant_id ? a : b;
    const loser = winner === a ? b : a;
    winner.wins += 1;
    loser.losses += 1;
    winner.points += perStage[tekkenMatchStage(tournament.format, m)] || 0;
  }
  if (tournament.status === 'completed' || tournament.status === 'archived') {
    const champ = [...rows.values()].find((r) => r.name && r.name === tournament.winner_name);
    if (champ) { champ.champion = true; champ.points += scoring.championBonus; }
  }
  const list = [...rows.values()].map((r) => ({ ...r, points: Math.round(r.points * 100) / 100 }));
  list.sort((x, y) => (y.champion - x.champion) || (y.points - x.points) || (y.wins - x.wins)
    || (y.rounds_diff - x.rounds_diff) || String(x.name).localeCompare(String(y.name), 'fr'));
  return { scoring, standings: list.map((r, i) => ({ rank: i + 1, ...r })) };
}

async function resolveTekkenSeasonId(raw) {
  const n = Number(raw);
  if (Number.isInteger(n) && n > 0) return n;
  return currentSeasonId();
}

async function computeTekkenSeasonStandings(seasonId) {
  const days = await q(`
    SELECT id
    FROM tournaments
    WHERE game_type='tekken' AND kind='journee' AND season_id=$1 AND status IN ('completed','archived')
    ORDER BY COALESCE(starts_at, created_at) ASC
  `, [seasonId]);
  const totals = new Map();
  for (const d of days.rows) {
    const bundle = await getTournamentBundle(d.id);
    if (!bundle) continue;
    const { standings } = computeTekkenDayPoints(bundle.tournament, bundle.participants, bundle.matches);
    for (const r of standings) {
      // Clé joueur du club si elle existe, sinon le nom (participant libre).
      const key = r.player_id ? `p:${r.player_id}` : `n:${String(r.name).toLowerCase()}`;
      if (!totals.has(key)) {
        totals.set(key, { player_id: r.player_id, name: r.name, points: 0, journees: 0, titles: 0, wins: 0, losses: 0, rounds_diff: 0 });
      }
      const t = totals.get(key);
      t.points += r.points; t.journees += 1; t.wins += r.wins; t.losses += r.losses; t.rounds_diff += r.rounds_diff;
      if (r.champion) t.titles += 1;
    }
  }
  const list = [...totals.values()].map((t) => ({ ...t, points: Math.round(t.points * 100) / 100 }));
  list.sort((x, y) => (y.points - x.points) || (y.titles - x.titles) || (y.wins - x.wins) || (y.rounds_diff - x.rounds_diff));
  return { journees_count: days.rowCount, standings: list.map((t, i) => ({ rank: i + 1, ...t })) };
}

// Lecture publique (visiteurs compris) : liste des journées, détail en direct, classement de saison.
app.get('/tekken/journees', async (req, res) => {
  try {
    const seasonId = await resolveTekkenSeasonId(req.query.season_id);
    const r = await q(`
      SELECT t.id, t.name, t.format, t.status, t.starts_at, t.ended_at, t.winner_name, t.season_id,
             t.rr_match_mode, t.day_comment, t.scoring,
             (SELECT COUNT(*)::int FROM tournament_participants tp WHERE tp.tournament_id=t.id) AS participants_count
      FROM tournaments t
      WHERE t.game_type='tekken' AND t.kind='journee' AND t.season_id=$1 AND t.status <> 'archived'
      ORDER BY CASE t.status WHEN 'live' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
               COALESCE(t.starts_at, t.created_at) DESC
    `, [seasonId]);
    ok(res, { season_id: seasonId, journees: r.rows });
  } catch (e) { bad(res, 500, e.message || 'Impossible de charger les journées'); }
});

app.get('/tekken/journees/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  try {
    const bundle = await getTournamentBundle(id);
    if (!bundle || bundle.tournament.game_type !== 'tekken' || bundle.tournament.kind !== 'journee') {
      return bad(res, 404, 'Journée introuvable');
    }
    const day = computeTekkenDayPoints(bundle.tournament, bundle.participants, bundle.matches);
    ok(res, { ...bundle, day_scoring: day.scoring, day_standings: day.standings });
  } catch (e) { bad(res, 500, e.message || 'Impossible de charger la journée'); }
});

app.get('/tekken/season-standings', async (req, res) => {
  try {
    const seasonId = await resolveTekkenSeasonId(req.query.season_id);
    if (!seasonId) return ok(res, { season_id: null, journees_count: 0, standings: [] });
    const data = await computeTekkenSeasonStandings(seasonId);
    ok(res, { season_id: seasonId, ...data });
  } catch (e) { bad(res, 500, e.message || 'Classement indisponible'); }
});

app.put('/admin/tekken/journees/:id/scoring', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return bad(res, 400, 'id invalide');
  try {
    const scoring = normalizeTekkenDayScoring(req.body?.scoring || req.body);
    const r = await q(`UPDATE tournaments SET scoring=$2, updated_at=now()
                       WHERE id=$1 AND game_type='tekken' AND kind='journee' RETURNING id`, [id, JSON.stringify(scoring)]);
    if (!r.rowCount) return bad(res, 404, 'Journée introuvable');
    const bundle = await getTournamentBundle(id);
    emitTournamentRealtime(bundle, 'scoring');
    ok(res, { scoring });
  } catch (e) { bad(res, 500, e.message || 'Mise à jour du barème impossible'); }
});

/* ====== Tekken : Ladder ELO + Duels ====== */

function computeElo(rA, rB, scoreA, scoreB, K = 32) {
  const eA = 1 / (1 + Math.pow(10, (rB - rA) / 400));
  const eB = 1 - eA;
  const sA = scoreA > scoreB ? 1 : scoreA < scoreB ? 0 : 0.5;
  const sB = 1 - sA;
  return {
    newA: Math.round(rA + K * (sA - eA)),
    newB: Math.round(rB + K * (sB - eB)),
  };
}

// Applique le même calcul ELO qu'un duel libre à un match de tournoi Tekken (bracket compté au
// ladder), uniquement la toute première fois que ce match précis est complété : une correction de
// score ultérieure sur ce même match ne rejoue pas l'ELO (même limite qu'un duel supprimé, qui ne
// restaure pas non plus l'ELO). Un écart constaté se corrige via /admin/tekken/ladder/:pid/correct.
// Appelé par le handler dans une transaction déjà ouverte (client) -- aucun COMMIT ici.
async function applyTekkenTournamentMatchElo(client, tournamentId, match, score1, score2) {
  if (score1 === score2) return; // sécurité : pas d'ELO sur un nul (round robin/groupes)

  const parts = await client.query(
    `SELECT id, player_id FROM tournament_participants WHERE id IN ($1,$2)`,
    [match.p1_participant_id, match.p2_participant_id]
  );
  const byId = new Map(parts.rows.map(r => [r.id, r.player_id]));
  const p1_id = byId.get(match.p1_participant_id);
  const p2_id = byId.get(match.p2_participant_id);
  if (!p1_id || !p2_id) return; // participant libre (non lié à un joueur du club) -> pas d'ELO

  let r1 = await client.query(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p1_id]);
  if (!r1.rowCount) {
    await client.query(`INSERT INTO tekken_ladder(player_id) VALUES($1) ON CONFLICT DO NOTHING`, [p1_id]);
    r1 = await client.query(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p1_id]);
  }
  let r2 = await client.query(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p2_id]);
  if (!r2.rowCount) {
    await client.query(`INSERT INTO tekken_ladder(player_id) VALUES($1) ON CONFLICT DO NOTHING`, [p2_id]);
    r2 = await client.query(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p2_id]);
  }

  const eloBefore1 = r1.rows[0].elo;
  const eloBefore2 = r2.rows[0].elo;
  const { newA, newB } = computeElo(eloBefore1, eloBefore2, score1, score2);
  const winnerId = score1 > score2 ? p1_id : p2_id;

  const inserted = await client.query(`
    INSERT INTO tekken_duels(p1_id, p2_id, score_p1, score_p2, best_of, winner_id,
      elo_p1_before, elo_p2_before, elo_p1_after, elo_p2_after, played_at,
      source, tournament_id, tournament_match_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),'tournament',$11,$12)
    ON CONFLICT (tournament_match_id) WHERE tournament_match_id IS NOT NULL DO NOTHING
    RETURNING id
  `, [p1_id, p2_id, score1, score2, match.best_of || 1, winnerId, eloBefore1, eloBefore2, newA, newB, tournamentId, match.id]);
  if (!inserted.rowCount) return; // déjà appliqué pour ce match (filet de sécurité anti double-ELO)

  if (winnerId === p1_id) {
    await client.query(`UPDATE tekken_ladder SET elo=$2, wins=wins+1, streak=GREATEST(streak+1,1),
             best_streak=GREATEST(best_streak, GREATEST(streak+1,1)), peak_elo=GREATEST(peak_elo,$2), updated_at=now()
             WHERE player_id=$1`, [p1_id, newA]);
    await client.query(`UPDATE tekken_ladder SET elo=$2, losses=losses+1, streak=LEAST(streak-1,-1), updated_at=now()
             WHERE player_id=$1`, [p2_id, newB]);
  } else {
    await client.query(`UPDATE tekken_ladder SET elo=$2, losses=losses+1, streak=LEAST(streak-1,-1), updated_at=now()
             WHERE player_id=$1`, [p1_id, newA]);
    await client.query(`UPDATE tekken_ladder SET elo=$2, wins=wins+1, streak=GREATEST(streak+1,1),
             best_streak=GREATEST(best_streak, GREATEST(streak+1,1)), peak_elo=GREATEST(peak_elo,$2), updated_at=now()
             WHERE player_id=$1`, [p2_id, newB]);
  }
}

app.get('/tekken/ladder', async (_req, res) => {
  const r = await q(`
    SELECT tl.player_id, p.name, p.profile_pic_url,
           tl.elo, tl.wins, tl.losses, tl.streak, tl.best_streak, tl.peak_elo, tl.joined_at
    FROM tekken_ladder tl
    JOIN players p ON p.player_id = tl.player_id
    ORDER BY tl.elo DESC, tl.wins DESC
  `);
  ok(res, { ladder: r.rows });
});

app.get('/tekken/duels', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);
  const r = await q(`
    SELECT d.id, d.p1_id, d.p2_id, d.score_p1, d.score_p2, d.best_of, d.winner_id,
           d.elo_p1_before, d.elo_p2_before, d.elo_p1_after, d.elo_p2_after, d.played_at,
           d.source, d.tournament_id, t.name AS tournament_name,
           p1.name AS p1_name, p2.name AS p2_name, w.name AS winner_name
    FROM tekken_duels d
    JOIN players p1 ON p1.player_id = d.p1_id
    JOIN players p2 ON p2.player_id = d.p2_id
    LEFT JOIN players w ON w.player_id = d.winner_id
    LEFT JOIN tournaments t ON t.id = d.tournament_id
    ORDER BY d.played_at DESC
    LIMIT $1
  `, [limit]);
  ok(res, { duels: r.rows });
});

app.get('/tekken/duels/h2h', async (req, res) => {
  const { p1, p2 } = req.query;
  if (!p1 || !p2) return bad(res, 400, 'p1 et p2 requis');
  const r = await q(`
    SELECT d.id, d.p1_id, d.p2_id, d.score_p1, d.score_p2, d.best_of, d.winner_id,
           d.elo_p1_before, d.elo_p2_before, d.elo_p1_after, d.elo_p2_after, d.played_at,
           d.source, d.tournament_id, t.name AS tournament_name
    FROM tekken_duels d
    LEFT JOIN tournaments t ON t.id = d.tournament_id
    WHERE (d.p1_id=$1 AND d.p2_id=$2) OR (d.p1_id=$2 AND d.p2_id=$1)
    ORDER BY d.played_at DESC
  `, [p1, p2]);
  ok(res, { duels: r.rows });
});

app.delete('/admin/tekken/ladder/:pid', auth, adminOnly, async (req, res) => {
  await q(`DELETE FROM tekken_ladder WHERE player_id=$1`, [req.params.pid]);
  ok(res, { ok: true });
});

// Correctif manuel d'ELO : action explicite et tracée (motif obligatoire, historisé dans
// tekken_elo_corrections), réservée aux erreurs de saisie / litiges. L'attribution normale des
// points passe uniquement par les duels et les matchs de tournoi comptant pour le ladder.
app.post('/admin/tekken/ladder/:pid/correct', auth, adminOnly, async (req, res) => {
  const { elo, reason } = req.body || {};
  const pid = req.params.pid;
  if (elo === undefined || elo === null || isNaN(elo)) return bad(res, 400, 'elo requis');
  const newElo = parseInt(elo);
  if (!Number.isFinite(newElo)) return bad(res, 400, 'elo invalide');
  const trimmedReason = String(reason || '').trim();
  if (!trimmedReason) return bad(res, 400, 'Motif du correctif requis');

  const current = await q(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [pid]);
  if (!current.rowCount) return bad(res, 404, 'Joueur absent du ladder');
  const eloBefore = current.rows[0].elo;

  await q(`UPDATE tekken_ladder SET elo=$2, peak_elo=GREATEST(peak_elo,$2), updated_at=now() WHERE player_id=$1`,
    [pid, newElo]);
  await q(`
    INSERT INTO tekken_elo_corrections(player_id, elo_before, elo_after, reason, corrected_by)
    VALUES ($1,$2,$3,$4,$5)
  `, [pid, eloBefore, newElo, trimmedReason, req.user.uid]);

  ok(res, { ok: true, elo_before: eloBefore, elo_after: newElo });
});

app.get('/admin/tekken/ladder/:pid/corrections', auth, adminOnly, async (req, res) => {
  const r = await q(`
    SELECT c.id, c.elo_before, c.elo_after, c.reason, c.corrected_at, u.email AS corrected_by_email
    FROM tekken_elo_corrections c
    LEFT JOIN users u ON u.id = c.corrected_by
    WHERE c.player_id=$1
    ORDER BY c.corrected_at DESC
  `, [req.params.pid]);
  ok(res, { corrections: r.rows });
});

app.post('/admin/tekken/duels', auth, adminOnly, async (req, res) => {
  const { p1_id, p2_id, score_p1, score_p2, best_of, played_at } = req.body || {};
  if (!p1_id || !p2_id) return bad(res, 400, 'p1_id et p2_id requis');
  if (p1_id === p2_id) return bad(res, 400, 'joueurs identiques');
  const pCheck = await q(`SELECT player_id, main_game FROM players WHERE player_id IN ($1,$2)`, [p1_id, p2_id]);
  for (const p of pCheck.rows) {
    const g = p.main_game || 'efoot';
    if (g !== 'tekken' && g !== 'both') return bad(res, 403, `${p.player_id} n'est pas rattache au pole Tekken`);
  }
  const s1 = parseInt(score_p1); const s2 = parseInt(score_p2);
  if (isNaN(s1) || isNaN(s2) || s1 < 0 || s2 < 0) return bad(res, 400, 'scores invalides');
  const bo = parseInt(best_of) || 3;
  const winnerId = s1 > s2 ? p1_id : s2 > s1 ? p2_id : null;

  let r1 = await q(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p1_id]);
  if (!r1.rowCount) {
    await q(`INSERT INTO tekken_ladder(player_id) VALUES($1) ON CONFLICT DO NOTHING`, [p1_id]);
    r1 = await q(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p1_id]);
  }
  let r2 = await q(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p2_id]);
  if (!r2.rowCount) {
    await q(`INSERT INTO tekken_ladder(player_id) VALUES($1) ON CONFLICT DO NOTHING`, [p2_id]);
    r2 = await q(`SELECT elo FROM tekken_ladder WHERE player_id=$1`, [p2_id]);
  }

  const eloBefore1 = r1.rows[0].elo;
  const eloBefore2 = r2.rows[0].elo;
  const { newA, newB } = computeElo(eloBefore1, eloBefore2, s1, s2);

  const duel = await q(`
    INSERT INTO tekken_duels(p1_id, p2_id, score_p1, score_p2, best_of, winner_id,
      elo_p1_before, elo_p2_before, elo_p1_after, elo_p2_after, played_at, recorded_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id
  `, [p1_id, p2_id, s1, s2, bo, winnerId,
      eloBefore1, eloBefore2, newA, newB,
      played_at || new Date().toISOString(), req.user.uid]);

  if (winnerId === p1_id) {
    await q(`UPDATE tekken_ladder SET elo=$2, wins=wins+1, streak=GREATEST(streak+1,1),
             best_streak=GREATEST(best_streak, GREATEST(streak+1,1)), peak_elo=GREATEST(peak_elo,$2), updated_at=now()
             WHERE player_id=$1`, [p1_id, newA]);
    await q(`UPDATE tekken_ladder SET elo=$2, losses=losses+1, streak=LEAST(streak-1,-1), updated_at=now()
             WHERE player_id=$1`, [p2_id, newB]);
  } else if (winnerId === p2_id) {
    await q(`UPDATE tekken_ladder SET elo=$2, losses=losses+1, streak=LEAST(streak-1,-1), updated_at=now()
             WHERE player_id=$1`, [p1_id, newA]);
    await q(`UPDATE tekken_ladder SET elo=$2, wins=wins+1, streak=GREATEST(streak+1,1),
             best_streak=GREATEST(best_streak, GREATEST(streak+1,1)), peak_elo=GREATEST(peak_elo,$2), updated_at=now()
             WHERE player_id=$1`, [p2_id, newB]);
  }

  ok(res, {
    duel_id: duel.rows[0].id,
    winner_id: winnerId,
    elo: { p1: { before: eloBefore1, after: newA }, p2: { before: eloBefore2, after: newB } }
  });
});

app.delete('/admin/tekken/duels/:id', auth, adminOnly, async (req, res) => {
  await q(`DELETE FROM tekken_duels WHERE id=$1`, [req.params.id]);
  ok(res, { ok: true });
});

app.get('/tekken/player/:pid/stats', async (req, res) => {
  const { pid } = req.params;
  const ladder = await q(`SELECT * FROM tekken_ladder WHERE player_id=$1`, [pid]);
  if (!ladder.rowCount) return bad(res, 404, 'pas dans le ladder');
  const recent = await q(`
    SELECT d.id, d.p1_id, d.p2_id, d.score_p1, d.score_p2, d.winner_id,
           d.elo_p1_before, d.elo_p2_before, d.elo_p1_after, d.elo_p2_after, d.played_at,
           d.source, d.tournament_id, t.name AS tournament_name,
           p1.name AS p1_name, p2.name AS p2_name
    FROM tekken_duels d
    JOIN players p1 ON p1.player_id = d.p1_id
    JOIN players p2 ON p2.player_id = d.p2_id
    LEFT JOIN tournaments t ON t.id = d.tournament_id
    WHERE d.p1_id=$1 OR d.p2_id=$1
    ORDER BY d.played_at DESC LIMIT 20
  `, [pid]);
  ok(res, { ladder: ladder.rows[0], recent_duels: recent.rows });
});

// Mettre Ã  jour un joueur (admin seulement)
app.put('/admin/players/:oldId', auth, adminOnly, async (req, res) => {
  const oldId = req.params.oldId;
  const { player_id: newId, name, role, admission_year, main_game } = req.body || {};

  // Vérifier que le joueur existe
  const existing = await q(`SELECT player_id, name, role, admission_year, main_game FROM players WHERE player_id = $1`, [oldId]);
  if (!existing.rowCount) return bad(res, 404, 'Joueur introuvable');

  const player = existing.rows[0];
  const updatedName = name !== undefined ? name : player.name;
  const updatedRole = role !== undefined ? role : player.role;
  const updatedYear = admission_year !== undefined ? (parseInt(admission_year) || null) : player.admission_year;
  const updatedGame = main_game !== undefined ? String(main_game) : (player.main_game || 'efoot');

  // Un passage invité -> membre fige la date de promotion : les journées jouées avant restent
  // exclues du classement/records même après le changement de statut (voir isEligibleMember).
  // Un retour en invité efface cette date, pour qu'une repromotion future reparte proprement.
  const oldRoleUpper = String(player.role || 'MEMBRE').toUpperCase();
  const newRoleUpper = String(updatedRole || 'MEMBRE').toUpperCase();
  const promotedToMember = oldRoleUpper === 'INVITE' && newRoleUpper !== 'INVITE';
  const demotedToInvite = oldRoleUpper !== 'INVITE' && newRoleUpper === 'INVITE';
  const memberSinceClause = promotedToMember ? `, member_since = now()` : (demotedToInvite ? `, member_since = NULL` : '');

  // Si l'ID change
  if (newId && newId !== oldId) {
    // Vérifier que le nouvel ID n'existe pas déjÃ 
    const conflict = await q(`SELECT player_id FROM players WHERE player_id = $1`, [newId]);
    if (conflict.rowCount) return bad(res, 409, 'Ce nouvel ID existe déjÃ ');

    // Fonction helper pour mettre Ã  jour les player_id dans un JSONB
    function updatePlayerIdInPayload(payload, oldId, newId) {
      if (!payload) return payload;
      let updated = false;

      // Mettre Ã  jour d1 et d2 (matchs)
      for (const div of ['d1', 'd2']) {
        if (Array.isArray(payload[div])) {
          payload[div].forEach(match => {
            if (match.p1 === oldId) { match.p1 = newId; updated = true; }
            if (match.p2 === oldId) { match.p2 = newId; updated = true; }
          });
        }
      }

      // Mettre Ã  jour champions
      if (payload.champions) {
        if (payload.champions.d1?.id === oldId) {
          payload.champions.d1.id = newId;
          updated = true;
        }
        if (payload.champions.d2?.id === oldId) {
          payload.champions.d2.id = newId;
          updated = true;
        }
      }

      // Mettre Ã  jour barrage
      if (payload.barrage?.winner === oldId) {
        payload.barrage.winner = newId;
        updated = true;
      }

      return updated ? payload : null;
    }

    // Mettre Ã  jour les matchdays
    const matchdays = await q(`SELECT day, payload FROM matchday ORDER BY day ASC`);
    for (const row of matchdays.rows) {
      const updatedPayload = updatePlayerIdInPayload(JSON.parse(JSON.stringify(row.payload)), oldId, newId);
      if (updatedPayload) {
        await q(`UPDATE matchday SET payload = $1 WHERE day = $2`, [JSON.stringify(updatedPayload), row.day]);
      }
    }

    // Mettre Ã  jour les drafts
    const drafts = await q(`SELECT day, payload FROM draft ORDER BY day ASC`);
    for (const row of drafts.rows) {
      const updatedPayload = updatePlayerIdInPayload(JSON.parse(JSON.stringify(row.payload)), oldId, newId);
      if (updatedPayload) {
        await q(`UPDATE draft SET payload = $1 WHERE day = $2`, [JSON.stringify(updatedPayload), row.day]);
      }
    }

    // Mettre Ã  jour la table players (CASCADE vers users et champion_result)
    await q(`UPDATE players SET player_id = $1, name = $2, role = $3, main_game = $4${memberSinceClause} WHERE player_id = $5`,
      [newId, updatedName, updatedRole, updatedGame, oldId]);

    // Mettre Ã  jour la présence
    if (presence.players.has(oldId)) {
      const ts = presence.players.get(oldId);
      presence.players.delete(oldId);
      presence.players.set(newId, ts);
    }

    ok(res, { player: { player_id: newId, name: updatedName, role: updatedRole } });
  } else {
    // Mise Ã  jour simple sans changement d'ID
    await q(`UPDATE players SET name = $1, role = $2, admission_year = $3, main_game = $4${memberSinceClause} WHERE player_id = $5`,
      [updatedName, updatedRole, updatedYear, updatedGame, oldId]);
    ok(res, { player: { player_id: oldId, name: updatedName, role: updatedRole, admission_year: updatedYear, main_game: updatedGame } });
  }
});

// POST /admin/players - Créer un nouveau joueur
app.post('/admin/players', auth, adminOnly, async (req, res) => {
  try {
    const { player_id, name, role, admission_year, main_game } = req.body || {};

    if (!player_id || !player_id.trim()) {
      return bad(res, 400, 'player_id requis');
    }

    if (!name || !name.trim()) {
      return bad(res, 400, 'name requis');
    }

    const trimmedId = player_id.trim();
    const trimmedName = name.trim();
    const playerRole = (role || 'MEMBRE').toUpperCase();
    const year = admission_year ? parseInt(admission_year) || new Date().getFullYear() : new Date().getFullYear();
    const game = main_game || 'efoot';

    // Vérifier que le player_id n'existe pas déjÃ 
    const existing = await q(`SELECT player_id FROM players WHERE player_id = $1`, [trimmedId]);
    if (existing.rowCount > 0) {
      return bad(res, 409, 'Ce player_id existe déjÃ ');
    }

    // Créer le joueur
    const result = await q(
      `INSERT INTO players (player_id, name, role, admission_year, main_game) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [trimmedId, trimmedName, playerRole, year, game]
    );

    ok(res, {
      message: 'Joueur créé',
      player: result.rows[0]
    });
  } catch (error) {
    console.error('Error creating player:', error);
    bad(res, 500, error.message || 'Erreur serveur');
  }
});

app.post('/admin/players/:playerId/photo', auth, adminOnly, upload.single('photo'), async (req, res) => {
  const { playerId } = req.params;
  const check = await q(`SELECT player_id FROM players WHERE player_id=$1`, [playerId]);
  if (!check.rowCount) return bad(res, 404, 'Joueur introuvable');
  if (!req.file) return bad(res, 400, 'fichier requis');
  const buf = fs.readFileSync(req.file.path);
  const b64 = buf.toString('base64');
  const mime = req.file.mimetype || 'image/jpeg';
  try { fs.unlinkSync(req.file.path); } catch(_){}
  const url = `/avatar/${encodeURIComponent(playerId)}`;
  await q(`UPDATE players SET profile_pic_url=$2, profile_pic_data=$3, profile_pic_mime=$4 WHERE player_id=$1`,
    [playerId, url, b64, mime]);
  ok(res, { ok: true, profile_pic_url: url });
});

// POST /admin/players/:playerId/attach_user - Lier/créer un compte utilisateur
app.post('/admin/players/:playerId/attach_user', auth, adminOnly, async (req, res) => {
  try {
    const { playerId } = req.params;
    const { email, password } = req.body || {};

    if (!email || !email.trim()) {
      return bad(res, 400, 'Email requis');
    }

    // Vérifier que le joueur existe
    const playerCheck = await q(`SELECT player_id, name FROM players WHERE player_id = $1`, [playerId]);
    if (!playerCheck.rowCount) {
      return bad(res, 404, 'Joueur introuvable');
    }

    // Vérifier si un utilisateur existe déjÃ  avec cet email
    const existingUser = await q(`SELECT id, email, player_id FROM users WHERE email = $1`, [email.trim()]);

    let userId;
    if (existingUser.rowCount > 0) {
      // Utilisateur existe, le lier au joueur
      userId = existingUser.rows[0].id;

      // Vérifier si déjÃ  lié Ã  un autre joueur
      if (existingUser.rows[0].player_id && existingUser.rows[0].player_id !== playerId) {
        return bad(res, 409, `Cet email est déjÃ  lié au joueur ${existingUser.rows[0].player_id}`);
      }

      // Lier le joueur
      await q(`UPDATE users SET player_id = $1 WHERE id = $2`, [playerId, userId]);
    } else {
      // Créer un nouveau compte utilisateur
      if (!password || !password.trim()) {
        return bad(res, 400, 'Mot de passe requis pour créer un nouveau compte');
      }

      const hash = await bcrypt.hash(password.trim(), 10);
      const newUser = await q(
        `INSERT INTO users (email, password_hash, role, player_id) VALUES ($1, $2, 'member', $3) RETURNING id, email`,
        [email.trim(), hash, playerId]
      );
      userId = newUser.rows[0].id;
    }

    ok(res, {
      message: 'Compte lié avec succÃ¨s',
      user: { id: userId, email: email.trim() },
      player_id: playerId
    });
  } catch (error) {
    console.error('Error attaching user:', error);
    bad(res, 500, error.message || 'Erreur serveur');
  }
});

// POST /admin/players/:playerId/detach_user - Dissocier le compte utilisateur d'un joueur
app.post('/admin/players/:playerId/detach_user', auth, adminOnly, async (req, res) => {
  try {
    const { playerId } = req.params;

    const playerCheck = await q(`SELECT player_id FROM players WHERE player_id = $1`, [playerId]);
    if (!playerCheck.rowCount) {
      return bad(res, 404, 'Joueur introuvable');
    }

    const userCheck = await q(`SELECT id, email FROM users WHERE player_id = $1`, [playerId]);
    if (!userCheck.rowCount) {
      return bad(res, 404, 'Aucun compte lié à ce joueur');
    }

    await q(`UPDATE users SET player_id = NULL WHERE player_id = $1`, [playerId]);

    ok(res, { message: 'Compte dissocié', player_id: playerId });
  } catch (error) {
    console.error('Error detaching user:', error);
    bad(res, 500, error.message || 'Erreur serveur');
  }
});

// DELETE /admin/players/:playerId - Supprimer un joueur
app.delete('/admin/players/:playerId', auth, adminOnly, async (req, res) => {
  try {
    const { playerId } = req.params;

    // Vérifier que le joueur existe
    const playerCheck = await q(`SELECT player_id, name, role FROM players WHERE player_id = $1`, [playerId]);
    if (!playerCheck.rowCount) {
      return bad(res, 404, 'Joueur introuvable');
    }

    const player = playerCheck.rows[0];

    // Supprimer le joueur (CASCADE supprimera les dépendances)
    // ATTENTION: Supprime toutes les références dans matchdays, stats, tournois, etc.
    await q(`DELETE FROM players WHERE player_id = $1`, [playerId]);

    // Retirer de la présence
    if (presence.players.has(playerId)) {
      presence.players.delete(playerId);
    }

    ok(res, {
      message: 'Joueur supprimé',
      player_id: playerId,
      name: player.name
    });
  } catch (error) {
    console.error('Error deleting player:', error);
    if (error && error.code === '23503') {
      return bad(res, 409, 'Impossible de supprimer ce joueur: il est utilise dans un tournoi');
    }
    bad(res, 500, error.message || 'Erreur serveur');
  }
});

/* ====== Standings helpers ====== */
async function currentSeasonId(){
  const r=await q(`SELECT id FROM seasons WHERE is_closed=false ORDER BY id DESC LIMIT 1`);
  return r.rows[0]?.id;
}
async function previousSeasonId(){
  const r=await q(`SELECT id FROM seasons WHERE is_closed=true ORDER BY id DESC LIMIT 1`);
  return r.rows[0]?.id || null;
}
async function resolveSeasonId(qv){
  if(!qv || String(qv).toLowerCase()==='current') return await currentSeasonId();
  if(String(qv).toLowerCase()==='previous') {
    const p = await previousSeasonId(); return p || await currentSeasonId();
  }
  if(/^\d+$/.test(String(qv))){
    const sid = +qv;
    const r=await q(`SELECT id FROM seasons WHERE id=$1`,[sid]);
    return r.rowCount ? sid : await currentSeasonId();
  }
  const r=await q(`SELECT id FROM seasons WHERE name ILIKE $1 ORDER BY id DESC LIMIT 1`, ['%'+qv+'%']);
  return r.rowCount ? r.rows[0].id : await currentSeasonId();
}
async function getPlayersRoles(){
  const r=await q(`SELECT player_id,role,member_since FROM players`);
  const map=new Map();
  r.rows.forEach(p=>map.set(p.player_id, {
    role: (p.role||'MEMBRE').toUpperCase(),
    memberSince: p.member_since || null,
  }));
  return map;
}
function collectInviteIdsFromPayload(payload){
  const ids = new Set();
  const p = payload || {};
  for (const g of (p.tempGuests || [])) {
    const id = String(g?.player_id || '').trim();
    if (id) ids.add(id);
  }
  const scan = (matches=[]) => {
    for (const m of matches) {
      const p1 = String(m?.p1 || '').trim();
      const p2 = String(m?.p2 || '').trim();
      if (p1.startsWith('G_')) ids.add(p1);
      if (p2.startsWith('G_')) ids.add(p2);
    }
  };
  scan(p.d1 || []);
  scan(p.d2 || []);
  return ids;
}
// Compare deux dates au jour près (pas à la milliseconde) : une journée n'a qu'une date, sans heure,
// alors que member_since a une heure précise -- comparer les timestamps bruts exclurait à tort une
// journée jouée le jour même de la promotion si elle a été enregistrée avant l'heure exacte du switch.
function toDateOnly(d){
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}
// asOfDate (optionnel) : date de la journée/du tournoi évalué. Un joueur promu invité -> membre ne
// compte qu'à partir de sa date de promotion (member_since) -- ses journées jouées comme invité
// restent exclues pour toujours, même après la promotion.
function isEligibleMember(id, roles, inviteIds, asOfDate){
  const pid = String(id || '').trim();
  if (!pid || pid === '-' || pid === 'â€”') return false;
  if (inviteIds?.has(pid)) return false;
  if (pid.startsWith('G_')) return false;
  const info = roles.get(pid);
  if (!info) return false; // inconnu => considÃ¨re comme invité/éphémÃ¨re
  if (info.role === 'INVITE') return false;
  if (info.memberSince && asOfDate) {
    const asOfDay = toDateOnly(asOfDate), sinceDay = toDateOnly(info.memberSince);
    if (asOfDay && sinceDay && asOfDay < sinceDay) return false;
  }
  return true;
}
function computeStandings(matches){
  const agg={};
  function add(A,B,ga,gb){
    if(ga==null||gb==null) return;
    if(!agg[A]) agg[A]={J:0,V:0,N:0,D:0,BP:0,BC:0};
    if(!agg[B]) agg[B]={J:0,V:0,N:0,D:0,BP:0,BC:0};
    agg[A].J++; agg[B].J++;
    agg[A].BP+=ga; agg[A].BC+=gb;
    agg[B].BP+=gb; agg[B].BC+=ga;
    if(ga>gb){ agg[A].V++; agg[B].D++; }
    else if(ga<gb){ agg[B].V++; agg[A].D++; }
    else { agg[A].N++; agg[B].N++; }
  }
  for(const m of matches||[]){
    if(!m.p1||!m.p2) continue;
    if(m.a1!=null&&m.a2!=null) add(m.p1,m.p2,m.a1,m.a2);
    if(m.r1!=null&&m.r2!=null) add(m.p2,m.p1,m.r2,m.r1); // retour inversé
  }
  const arr = Object.entries(agg).map(([id,x])=>({id,...x,PTS:x.V*3+x.N,DIFF:x.BP-x.BC}));
  arr.sort((a,b)=>b.PTS-a.PTS||b.DIFF-a.DIFF||b.BP-a.BP||a.id.localeCompare(b.id));
  return arr;
}
const BONUS_D1_CHAMPION = 1;
function pointsD1(nPlayers, rank){
  if(rank<1||rank>nPlayers) return 0;
  const basePoints = 15;
  if(rank === 1) return basePoints;
  return basePoints - rank;
}
function pointsD2(rank){ const table=[10,8,7,6,5,4,3,2,1,1,1]; return rank>0 && rank<=table.length ? table[rank-1] : 1; }
function normalizeTournamentBracketSide(raw, format, roundNo){
  const side = String(raw || '').trim().toUpperCase();
  if (side === 'W' || side === 'WB') return 'W';
  if (side === 'L' || side === 'LB') return 'L';
  if (side === 'GF' || side === 'FINAL' || side === 'GRAND_FINAL') return 'GF';
  if (side === 'G' || side === 'GROUP') return 'G';
  if (format === 'double_elimination') {
    if (Number(roundNo) >= 20) return 'GF';
    if (Number(roundNo) >= 10) return 'L';
    return 'W';
  }
  if (format === 'groups_knockout') {
    if (Number(roundNo) >= 100) return 'W';
    return 'G';
  }
  return 'W';
}
function isEligibleTournamentMember(playerId, roles, asOfDate){
  const pid = String(playerId || '').trim();
  if (!pid || pid.startsWith('G_')) return false;
  const info = roles.get(pid);
  if (!info) return false;
  if (info.role === 'INVITE') return false;
  if (info.memberSince && asOfDate) {
    const asOfDay = toDateOnly(asOfDate), sinceDay = toDateOnly(info.memberSince);
    if (asOfDay && sinceDay && asOfDay < sinceDay) return false;
  }
  return true;
}
function rankTournamentParticipants(tournament, participants, matches){
  const rrWinsOnly = tournament?.format === 'round_robin' && String(tournament?.rr_standings_mode || 'goals') === 'wins';
  const stats = new Map();
  for (const p of (participants || [])) {
    const pid = Number(p?.id);
    if (!Number.isInteger(pid)) continue;
    const seedNum = Number(p?.seed);
    stats.set(pid, {
      participant_id: pid,
      player_id: p?.player_id || null,
      display_name: String(p?.display_name || p?.name || '').trim() || String(pid),
      seed: Number.isInteger(seedNum) ? seedNum : null,
      points: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      gf: 0,
      ga: 0,
      played: 0,
    });
  }

  const completed = [];
  for (const m of (matches || [])) {
    const p1 = Number(m?.p1_participant_id);
    const p2 = Number(m?.p2_participant_id);
    if (!Number.isInteger(p1) || !Number.isInteger(p2)) continue;
    const s1 = Number(m?.score_p1);
    const s2 = Number(m?.score_p2);
    const status = String(m?.status || '').toLowerCase();
    if (!(status === 'completed' || status === 'done')) continue;
    if (!Number.isFinite(s1) || !Number.isFinite(s2)) continue;
    if (!stats.has(p1) || !stats.has(p2)) continue;

    const a = stats.get(p1);
    const b = stats.get(p2);
    a.played += 1; b.played += 1;
    a.gf += s1; a.ga += s2;
    b.gf += s2; b.ga += s1;
    if (s1 > s2) {
      a.points += rrWinsOnly ? 1 : 3; a.wins += 1; b.losses += 1;
    } else if (s2 > s1) {
      b.points += rrWinsOnly ? 1 : 3; b.wins += 1; a.losses += 1;
    } else {
      a.points += rrWinsOnly ? 0 : 1; b.points += rrWinsOnly ? 0 : 1; a.draws += 1; b.draws += 1;
    }
    completed.push(m);
  }

  // For round_robin, rank is purely standings-based — no bracket finals detection
  if (tournament?.format === 'round_robin') {
    const rows = [...stats.values()];
    rows.sort((a, b) => {
      const diffA = a.gf - a.ga;
      const diffB = b.gf - b.ga;
      const seedA = Number.isInteger(a.seed) ? a.seed : Number.MAX_SAFE_INTEGER;
      const seedB = Number.isInteger(b.seed) ? b.seed : Number.MAX_SAFE_INTEGER;
      if (rrWinsOnly) {
        return b.wins - a.wins
          || a.played - b.played
          || seedA - seedB
          || String(a.display_name).localeCompare(String(b.display_name), 'fr');
      }
      return b.points - a.points
        || b.wins - a.wins
        || diffB - diffA
        || b.gf - a.gf
        || b.played - a.played
        || seedA - seedB
        || String(a.display_name).localeCompare(String(b.display_name), 'fr');
    });
    return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }

  let championId = null;
  let runnerId = null;
  const finals = completed
    .filter((m) => {
      const side = normalizeTournamentBracketSide(m?.bracket_side, tournament?.format, m?.round_no);
      const winner = Number(m?.winner_participant_id);
      return side !== 'G' && Number.isInteger(winner) && !m?.next_match_id;
    })
    .sort((a, b) => {
      const p = (mm) => {
        const s = normalizeTournamentBracketSide(mm?.bracket_side, tournament?.format, mm?.round_no);
        if (s === 'GF') return 3;
        if (s === 'W') return 2;
        if (s === 'L') return 1;
        return 0;
      };
      return p(b) - p(a) || Number(b?.round_no || 0) - Number(a?.round_no || 0) || Number(b?.id || 0) - Number(a?.id || 0);
    });

  if (finals.length) {
    const fm = finals[0];
    const w = Number(fm?.winner_participant_id);
    const p1 = Number(fm?.p1_participant_id);
    const p2 = Number(fm?.p2_participant_id);
    if (Number.isInteger(w)) championId = w;
    if (Number.isInteger(championId)) runnerId = championId === p1 ? p2 : p1;
  } else if (tournament?.winner_name) {
    const byName = String(tournament.winner_name).trim().toLowerCase();
    for (const row of stats.values()) {
      if (String(row.display_name || '').trim().toLowerCase() === byName) {
        championId = row.participant_id;
        break;
      }
    }
  }

  const rows = [...stats.values()];
  rows.sort((a, b) => {
    const tier = (x) => {
      if (Number.isInteger(championId) && x.participant_id === championId) return 0;
      if (Number.isInteger(runnerId) && x.participant_id === runnerId) return 1;
      return 2;
    };
    const t = tier(a) - tier(b);
    if (t !== 0) return t;
    const diffA = a.gf - a.ga;
    const diffB = b.gf - b.ga;
    const seedA = Number.isInteger(a.seed) ? a.seed : Number.MAX_SAFE_INTEGER;
    const seedB = Number.isInteger(b.seed) ? b.seed : Number.MAX_SAFE_INTEGER;
    return b.points - a.points
      || b.wins - a.wins
      || diffB - diffA
      || b.gf - a.gf
      || b.played - a.played
      || seedA - seedB
      || String(a.display_name).localeCompare(String(b.display_name), 'fr');
  });
  return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
}
async function attachPlayerIdsByDisplayName(rows){
  const keys = [...new Set(
    (rows || [])
      .filter((r) => !r?.player_id)
      .map((r) => String(r?.display_name || '').trim().toLowerCase())
      .filter(Boolean)
  )];
  if (!keys.length) return rows;

  const found = await q(`
    SELECT player_id, name
    FROM players
    WHERE lower(name)=ANY($1::text[])
  `, [keys]);

  const byName = new Map();
  for (const row of found.rows) {
    const key = String(row?.name || '').trim().toLowerCase();
    if (!key) continue;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(row);
  }

  return (rows || []).map((row) => {
    if (row?.player_id) return row;
    const key = String(row?.display_name || '').trim().toLowerCase();
    const candidates = byName.get(key) || [];
    if (candidates.length === 1) {
      return { ...row, player_id: candidates[0].player_id };
    }
    return row;
  });
}
async function computeSeasonStandings(seasonId){
  const days = await q(`SELECT day,payload FROM matchday WHERE season_id=$1 ORDER BY day ASC`,[seasonId]);
  const roles = await getPlayersRoles();
  const totals = new Map(); // id -> {id,total,participations,won_d1,won_d2,teams:Set}
  const ensure = id=>{ if(!totals.has(id)) totals.set(id,{id,total:0,participations:0,won_d1:0,won_d2:0,teams:new Set()}); return totals.get(id); };

  for(const row of days.rows){
    const p=row.payload||{};
    const inviteIds = collectInviteIdsFromPayload(p);
    const st1Full=computeStandings(p.d1||[]);
    const st2Full=computeStandings(p.d2||[]);

    const st1 = st1Full.filter(r => isEligibleMember(r.id, roles, inviteIds, row.day));
    const st2 = st2Full.filter(r => isEligibleMember(r.id, roles, inviteIds, row.day));

    const n1=st1.length, n2=st2.length;

    st1.forEach((r,idx)=>{ const o=ensure(r.id); o.total += pointsD1(n1, idx+1); o.participations+=1; });
    st2.forEach((r,idx)=>{ const o=ensure(r.id); o.total += pointsD2(idx+1);   o.participations+=1; });

    const champD1=p?.champions?.d1?.id||null;
    if(champD1 && isEligibleMember(champD1, roles, inviteIds, row.day)){ ensure(champD1).total += BONUS_D1_CHAMPION; ensure(champD1).won_d1++; }
    const champD2=p?.champions?.d2?.id||null;
    if(champD2 && isEligibleMember(champD2, roles, inviteIds, row.day)){ ensure(champD2).won_d2++; }

    const teamD1 = p?.champions?.d1?.team;
    if (champD1 && teamD1 && isEligibleMember(champD1, roles, inviteIds, row.day)){ const k = teamKey(teamD1); if (k) ensure(champD1).teams.add(k); }
    // D2 teams intentionally excluded from teams_used count
  }

  // Tournois membres terminés:
  // - ajout de points selon le barème D1
  // - impact sur TOTAL, PARTICIP. et donc MOYENNE
  const tournaments = await q(`
    SELECT id, format, winner_name, rr_standings_mode,
           COALESCE(ended_at, updated_at, created_at) AS played_at
    FROM tournaments
    WHERE season_id=$1
      AND game_type='efoot'
      AND status='completed'
      AND member_tournament=true
      AND counts_for_title=true
    ORDER BY COALESCE(ended_at, updated_at, created_at) ASC, id ASC
  `, [seasonId]);

  for (const t of tournaments.rows) {
    const parts = await q(`
      SELECT id, player_id, display_name, seed
      FROM tournament_participants
      WHERE tournament_id=$1
      ORDER BY seed ASC NULLS LAST, id ASC
    `, [t.id]);
    if (!parts.rowCount) continue;

    const matches = await q(`
      SELECT
        id, round_no, bracket_side, group_no, status, next_match_id,
        p1_participant_id, p2_participant_id, winner_participant_id,
        score_p1, score_p2
      FROM tournament_matches
      WHERE tournament_id=$1
      ORDER BY round_no ASC, slot_no ASC
    `, [t.id]);

    let ranking = rankTournamentParticipants(t, parts.rows, matches.rows);
    ranking = await attachPlayerIdsByDisplayName(ranking);
    const eligible = ranking.filter((row) => isEligibleTournamentMember(row.player_id, roles, t.played_at));
    const n = eligible.length;
    if (!n) continue;

    eligible.forEach((row, idx) => {
      const pts = pointsD1(n, idx + 1);
      const o = ensure(row.player_id);
      o.total += pts;
      o.participations += 1;
    });
  }

  const allIds=[...totals.keys()];
  if(allIds.length){
    const r=await q(`SELECT player_id,name FROM players WHERE player_id=ANY($1::text[])`,[allIds]);
    const nameById=new Map(r.rows.map(x=>[x.player_id,x.name]));
    for(const o of totals.values()){
      o.name = nameById.get(o.id)||o.id;
      o.moyenne = o.participations>0 ? +(o.total/o.participations).toFixed(2) : 0;
    }
  }
  const arr=[...totals.values()].map(o=>({
    id:o.id, name:o.name, total:o.total, participations:o.participations,
    moyenne:o.moyenne, won_d1:o.won_d1, won_d2:o.won_d2,
    teams_used: o.teams ? o.teams.size : 0
  }));
  arr.sort((a,b)=> b.moyenne-a.moyenne || b.total-a.total || a.name.localeCompare(b.name));
  return arr;
}

/* ====== /leaderboard (alias pour tes pages) ====== */
app.get('/leaderboard', auth, async (req,res)=>{
  const sid = await resolveSeasonId(req.query.season);
  const list = await computeSeasonStandings(sid);
  // adapte aux besoins front : name, player_id, points (=total), games (=participations)
  const leaderboard = list.map(x=>({
    player_id: x.id,
    name: x.name,
    points: x.total,
    games: x.participations,
    wins: undefined, draws: undefined, losses: undefined, // non calculés au niveau saison (optionnel)
    gf: undefined, ga: undefined, gd: undefined
  }));
  ok(res,{ season_id:sid, leaderboard });
});

/* ====== Member panel (/me*) ====== */
async function loadDaysForSeason(seasonId){
  const r = await q(`SELECT day,payload FROM matchday WHERE season_id=$1 ORDER BY day ASC`, [seasonId]);
  return { season_id: seasonId, rows: r.rows };
}
function rowsForPlayer(payload, pid, date){
  const out=[];
  for(const div of ['d1','d2']){
    for(const m of (payload?.[div]||[])){
      if(!m?.p1 || !m?.p2) continue;
      if(m.p1!==pid && m.p2!==pid) continue;
      const home=(m.p1===pid), opp=home?m.p2:m.p1;
      const aller =(m.a1!=null&&m.a2!=null)?{gf:home?m.a1:m.a2,ga:home?m.a2:m.a1}:null;
      const retour=(m.r1!=null&&m.r2!=null)?{gf:home?m.r1:m.r2,ga:home?m.r2:m.r1}:null;
      out.push({date, division:div.toUpperCase(), opponent:opp, aller, retour});
    }
  }
  return out;
}
app.get('/me/player', auth, async (req,res)=>{
  const r=await q(`SELECT id,email,role,player_id FROM users WHERE id=$1`,[req.user.uid]);
  const user = r.rows[0];
  if(!user?.player_id) return bad(res,404,'Aucun joueur lié');
  const p = await q(`SELECT player_id,name,role,profile_pic_url,main_game FROM players WHERE player_id=$1`,[user.player_id]);
  ok(res,{ player:p.rows[0]||null });
});
app.get('/me/matches', auth, async (req,res)=>{
  const pid = await getLinkedPlayerId(req.user.uid);
  if(!pid) return bad(res,404,'Aucun joueur lié');
  const sid = await resolveSeasonId(req.query.season);
  const { rows } = await loadDaysForSeason(sid);
  const out=[];
  for(const d of rows) out.push(...rowsForPlayer(d.payload, pid, d.day));
  const uniq=[...new Set(out.map(x=>x.opponent))];
  if(uniq.length){
    const r=await q(`SELECT player_id,name FROM players WHERE player_id=ANY($1::text[])`,[uniq]);
    const map=new Map(r.rows.map(x=>[x.player_id,x.name]));
    out.forEach(x=> x.opponent_name = map.get(x.opponent)||x.opponent);
  }
  ok(res,{ season_id:sid, matches: out });
});
app.get('/me/stats', auth, async (req,res)=>{
  const pid = await getLinkedPlayerId(req.user.uid);
  if(!pid) return bad(res,404,'player not linked');
  const sid = await resolveSeasonId(req.query.season);
  const { rows } = await loadDaysForSeason(sid);

  let played=0, GF=0, GA=0;
  let best={gf:0,ga:0,date:null,opp:null,leg:null,division:null};
  for(const d of rows){
    const R = rowsForPlayer(d.payload, pid, d.day);
    for(const r of R){
      if(r.aller){ played++; GF+=r.aller.gf; GA+=r.aller.ga;
        if(r.aller.gf>best.gf) best={gf:r.aller.gf,ga:r.aller.ga,date:r.date,opp:r.opponent,leg:'Aller',division:r.division}; }
      if(r.retour){ played++; GF+=r.retour.gf; GA+=r.retour.ga;
        if(r.retour.gf>best.gf) best={gf:r.retour.gf,ga:r.retour.ga,date:r.date,opp:r.opponent,leg:'Retour',division:r.division}; }
    }
  }

  let rank=null, points=null, moyenne=null;
  try{
    const st=await computeSeasonStandings(sid);
    const ix=st.findIndex(x=>x.id===pid);
    if(ix>=0){ rank=ix+1; points=st[ix].total; moyenne=st[ix].moyenne; }
  }catch(_){}

  if(best.opp){
    const r=await q(`SELECT name FROM players WHERE player_id=$1`,[best.opp]);
    best.opp_name = r.rows[0]?.name || best.opp;
  }
  ok(res,{ season_id:sid, played_legs:played, goals_for:GF, goals_against:GA, best_single:best, season_rank:rank, season_points:points, season_average:moyenne });
});
app.put('/me/name', auth, async (req,res)=>{
  const { name } = req.body||{};
  if(!name || name.trim().length<2) return bad(res,400,'nom invalide');
  const pid = await getLinkedPlayerId(req.user.uid);
  if(!pid) return bad(res,404,'player not linked');
  const r = await q(`UPDATE players SET name=$2 WHERE player_id=$1 RETURNING player_id,name,role,profile_pic_url`, [pid, name.trim()]);
  ok(res,{ player:r.rows[0] });
});
app.put('/me/password', auth, async (req,res)=>{
  const { currentPassword, newPassword } = req.body||{};
  if(!newPassword || newPassword.length<6) return bad(res,400,'mot de passe trop court');
  const u = await q(`SELECT id,password_hash FROM users WHERE id=$1`,[req.user.uid]);
  if(!u.rowCount) return bad(res,404,'user not found');
  if(currentPassword){
    const okc = await bcrypt.compare(currentPassword, u.rows[0].password_hash);
    if(!okc) return bad(res,403,'mot de passe actuel incorrect');
  }
  const newHash = await bcrypt.hash(newPassword,10);
  await q(`UPDATE users SET password_hash=$2 WHERE id=$1`,[req.user.uid,newHash]);
  ok(res,{ ok:true });
});
app.put('/me/email', auth, async (req,res)=>{
  const { email } = req.body||{};
  if(!email || !email.includes('@')) return bad(res,400,'email invalide');
  const dup = await q(`SELECT id FROM users WHERE LOWER(email)=LOWER($1) AND id!=$2`,[email.trim(), req.user.uid]);
  if(dup.rowCount) return bad(res,409,'cet email est déjà utilisé');
  await q(`UPDATE users SET email=$2 WHERE id=$1`,[req.user.uid, email.trim().toLowerCase()]);
  ok(res,{ ok:true, email: email.trim().toLowerCase() });
});
app.post('/me/photo', auth, upload.single('photo'), async (req,res)=>{
  const pid = await getLinkedPlayerId(req.user.uid);
  if(!pid) return bad(res,404,'player not linked');
  if(!req.file) return bad(res,400,'fichier requis');
  const buf = fs.readFileSync(req.file.path);
  const b64 = buf.toString('base64');
  const mime = req.file.mimetype || 'image/jpeg';
  try { fs.unlinkSync(req.file.path); } catch(_){}
  const url = `/avatar/${encodeURIComponent(pid)}`;
  const r = await q(
    `UPDATE players SET profile_pic_url=$2, profile_pic_data=$3, profile_pic_mime=$4
     WHERE player_id=$1 RETURNING player_id,name,role,profile_pic_url`,
    [pid, url, b64, mime]
  );
  ok(res,{ player:r.rows[0] });
});

app.get('/avatar/:pid', async (req,res)=>{
  const r = await q(`SELECT profile_pic_data, profile_pic_mime FROM players WHERE player_id=$1`, [req.params.pid]);
  if(!r.rowCount || !r.rows[0].profile_pic_data) return res.status(404).send('no photo');
  const buf = Buffer.from(r.rows[0].profile_pic_data, 'base64');
  res.set('Content-Type', r.rows[0].profile_pic_mime || 'image/jpeg');
  res.set('Cache-Control', 'public, max-age=3600');
  res.send(buf);
});

/* ====== Presence (beat & list) ====== */
app.post('/presence/beat', auth, async (req,res)=>{
  const r = await q(`SELECT player_id FROM users WHERE id=$1`,[req.user.uid]);
  const pid = r.rows[0]?.player_id;
  if(pid){ presence.players.set(pid, Date.now()); }
  ok(res,{ ok:true });
});
app.get('/presence/players', auth, async (_req,res)=>{
  const now=Date.now(), TTL=PRESENCE_TTL_MS;
  const online=[];
  for(const [pid,ts] of presence.players.entries()){
    if(now - ts <= TTL) online.push(pid);
  }
  ok(res,{ online });
});

/* ====== Matchdays ====== */
app.get('/matchdays', auth, async (req,res)=>{
  const sid = await resolveSeasonId(req.query.season);
  const r = await q(
    `SELECT day FROM matchday
     WHERE season_id=$1
     ORDER BY day ASC`,
    [sid]
  );
  ok(res, { season_id: sid, days: r.rows.map(x=>dayjs(x.day).format('YYYY-MM-DD')) });
});
app.get('/matchdays/:date', auth, async (req,res)=>{
  const d = req.params.date;
  const r = await q(`SELECT payload FROM matchday WHERE day=$1`,[d]);
  if (!r.rowCount) return bad(res,404,'introuvable');
  res.json(r.rows[0].payload);
});

/* ====== Drafts temps réel ====== */
app.get('/matchdays/draft/:date', auth, async (req,res)=>{
  const d = req.params.date;
  try{
    const r = await q('SELECT payload FROM draft WHERE day=$1',[d]);
    if(!r.rowCount) return bad(res,404,'no draft');
    ok(res,{ payload: r.rows[0].payload });
  }catch(e){ bad(res,500,'draft get error'); }
});
app.put('/matchdays/draft/:date', auth, adminOnly, async (req,res)=>{
  const d = req.params.date;
  // âœ… FIX: Validation de la date et du payload
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return bad(res,400,'Invalid date format (YYYY-MM-DD expected)');
  if(!req.body || typeof req.body !== 'object') return bad(res,400,'Invalid payload');

  const payload = req.body;
  try{
    await q(`INSERT INTO draft(day,payload,updated_at,author_user_id)
         VALUES ($1,$2,now(),$3)
         ON CONFLICT (day) DO UPDATE
         SET payload=EXCLUDED.payload, updated_at=now(), author_user_id=EXCLUDED.author_user_id`,
       [d, payload, req.user?.uid || null]);

    io.to(`draft:${d}`).emit('draft:update', { date:d });
    io.to(`day:${d}`).emit('day:updated', { date:d, source:'draft' });
    ok(res,{ ok:true });
  }catch(e){ bad(res,500,'draft save error'); }
});
app.delete('/matchdays/draft/:date', auth, adminOnly, async (req,res)=>{
  try{
    await q('DELETE FROM draft WHERE day=$1',[req.params.date]);
    ok(res,{ ok:true });
  }catch(e){ bad(res,500,'draft delete error'); }
});

app.put('/matchdays/:day/season', auth, adminOnly, async (req,res)=>{
  const day = req.params.day;
  const { season_id } = req.body||{};
  if(!season_id) return bad(res,400,'season_id requis');
  const chk = await q(`SELECT 1 FROM seasons WHERE id=$1`,[+season_id]);
  if(!chk.rowCount) return bad(res,404,'saison inconnue');
  await q(`UPDATE matchday SET season_id=$2 WHERE day=$1`,[day,+season_id]);
  ok(res,{ ok:true });
});
app.post('/matchdays/confirm', auth, adminOnly, async (req,res)=>{
  const { date, d1=[], d2=[], barrage={}, champions={}, season_id } = req.body||{};
  if(!date) return bad(res,400,'date requise');

  // âœ… FIX: Utiliser une transaction pour garantir l'atomicité
  try{
    await q('BEGIN');

    const sid = season_id ? +season_id : await currentSeasonId();
    const payload = { d1, d2, barrage, champions };

    await q(`INSERT INTO matchday(day,season_id,payload,created_at)
             VALUES ($1,$2,$3,now())
             ON CONFLICT (day) DO UPDATE SET season_id=EXCLUDED.season_id, payload=EXCLUDED.payload`,
             [date, sid, payload]);

    await q('DELETE FROM draft WHERE day=$1',[date]);

    await q('COMMIT');

    io.to(`draft:${date}`).emit('day:confirmed', { date });
    io.to(`day:${date}`).emit('day:updated', { date, source:'confirmed' });
    io.emit('season:changed');
    ok(res,{ ok:true });
  }catch(e){
    await q('ROLLBACK');
    console.error('[matchdays/confirm] Error:', e);
    bad(res,500,'Failed to confirm matchday');
  }
});
// Corrige la date d'une journée déjà confirmée (erreur de saisie). La date est la clé de la
// journée : on la déplace d'un bloc, sans jamais écraser une autre journée.
const isRealDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
app.put('/admin/matchdays/:day/date', auth, adminOnly, async (req,res)=>{
  const from = String(req.params.day || '');
  const to = String(req.body?.new_day || '').trim();
  if(!isRealDay(from) || !isRealDay(to)) return bad(res,400,'Date invalide (AAAA-MM-JJ attendu)');
  if(from === to) return ok(res,{ ok:true, day: to, unchanged: true });
  const client = await pool.connect();
  try{
    await client.query('BEGIN');
    const src = await client.query(`SELECT 1 FROM matchday WHERE day=$1 FOR UPDATE`,[from]);
    if(!src.rowCount){ await client.query('ROLLBACK'); return bad(res,404,'Journée introuvable'); }
    const clash = await client.query(`SELECT 1 FROM matchday WHERE day=$1`,[to]);
    if(clash.rowCount){
      await client.query('ROLLBACK');
      const toFr = new Date(`${to}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday:'long', day:'numeric', month:'long', year:'numeric', timeZone:'UTC' });
      return bad(res,409,`Une journée existe déjà le ${toFr}. Change d'abord la date de celle-ci, ou supprime-la.`);
    }
    await client.query(`UPDATE matchday SET day=$2 WHERE day=$1`,[from,to]);
    // Brouillon éventuel : il suit la journée, sauf si la nouvelle date en a déjà un.
    await client.query(`UPDATE draft SET day=$2 WHERE day=$1 AND NOT EXISTS (SELECT 1 FROM draft WHERE day=$2)`,[from,to]);
    await client.query('COMMIT');
    io.to(`day:${from}`).emit('day:updated', { date:from, source:'moved' });
    io.to(`day:${to}`).emit('day:updated', { date:to, source:'moved' });
    io.emit('season:changed');
    ok(res,{ ok:true, day: to, from });
  }catch(e){
    try{ await client.query('ROLLBACK'); }catch(_){}
    console.error('PUT /admin/matchdays/:day/date', e);
    bad(res,500,'Changement de date impossible');
  }finally{
    client.release();
  }
});
app.delete('/matchdays/:date', auth, adminOnly, async (req,res)=>{
  await q(`DELETE FROM matchday WHERE day=$1`,[req.params.date]);
  io.to(`day:${req.params.date}`).emit('day:updated', { date:req.params.date, source:'deleted' });
  io.emit('season:changed');
  ok(res,{ ok:true });
});

/* ====== Standings exposés ====== */
app.get('/standings', auth, async (req,res)=>{
  const sid = await resolveSeasonId(req.query.season);
  const list = await computeSeasonStandings(sid);
  ok(res,{ season_id:sid, standings:list });
});
app.get('/season/standings', auth, async (req,res)=>{
  const sid = await resolveSeasonId(req.query.season);
  const list = await computeSeasonStandings(sid);
  ok(res,{ season_id:sid, standings:list });
});
app.get('/seasons/:id/standings', auth, async (req,res)=>{
  const sid = +req.params.id;
  const chk = await q(`SELECT 1 FROM seasons WHERE id=$1`,[sid]);
  if(!chk.rowCount) return bad(res,404,'saison inconnue');
  const list = await computeSeasonStandings(sid);
  ok(res,{ season_id:sid, standings:list });
});

/* Détail des tournois comptant pour le titre : participants, points saison & moyenne */
app.get('/seasons/:id/tournaments-breakdown', auth, async (req, res) => {
  try {
    const sid = +req.params.id;
    const chk = await q(`SELECT 1 FROM seasons WHERE id=$1`, [sid]);
    if (!chk.rowCount) return bad(res, 404, 'saison inconnue');
    const roles = await getPlayersRoles();

    const tournaments = await q(`
      SELECT id, name, slug, format, status, winner_name, rr_standings_mode,
             starts_at, COALESCE(ended_at, updated_at, created_at) AS played_at
      FROM tournaments
      WHERE season_id=$1 AND game_type='efoot' AND status='completed'
        AND member_tournament=true AND counts_for_title=true
      ORDER BY COALESCE(ended_at, updated_at, created_at) ASC, id ASC
    `, [sid]);

    const out = [];
    for (const t of tournaments.rows) {
      const parts = await q(`
        SELECT id, player_id, display_name, seed
        FROM tournament_participants
        WHERE tournament_id=$1
        ORDER BY seed ASC NULLS LAST, id ASC
      `, [t.id]);
      if (!parts.rowCount) continue;

      const matches = await q(`
        SELECT id, round_no, bracket_side, group_no, status, next_match_id,
               p1_participant_id, p2_participant_id, winner_participant_id,
               score_p1, score_p2
        FROM tournament_matches
        WHERE tournament_id=$1
        ORDER BY round_no ASC, slot_no ASC
      `, [t.id]);

      let ranking = rankTournamentParticipants(t, parts.rows, matches.rows);
      ranking = await attachPlayerIdsByDisplayName(ranking);

      // Points saison : barème D1 sur le sous-classement des membres éligibles
      const eligible = ranking.filter(r => isEligibleTournamentMember(r.player_id, roles, t.played_at));
      const nElig = eligible.length;
      const ptsByPid = new Map();
      eligible.forEach((row, idx) => ptsByPid.set(row.participant_id, pointsD1(nElig, idx + 1)));

      const rows = ranking.map(r => {
        const elig = ptsByPid.has(r.participant_id);
        const pts = elig ? ptsByPid.get(r.participant_id) : null;
        const played = r.played || 0;
        return {
          rank: r.rank,
          player_id: r.player_id || null,
          name: r.display_name,
          eligible: elig,
          played,
          wins: r.wins, draws: r.draws, losses: r.losses,
          gf: r.gf, ga: r.ga,
          season_points: pts,
        };
      });

      out.push({
        id: t.id, name: t.name, slug: t.slug, format: t.format,
        winner_name: t.winner_name || null,
        starts_at: t.starts_at, played_at: t.played_at,
        participants_count: parts.rowCount,
        eligible_count: nElig,
        rows,
      });
    }

    ok(res, { season_id: sid, tournaments: out });
  } catch (e) {
    console.error('GET /seasons/:id/tournaments-breakdown error', e);
    bad(res, 500, 'Server error');
  }
});

/* ====== Saisons (CRUD & helpers) ====== */
app.get('/seasons', auth, async (_req,res)=>{
  const r=await q(`SELECT id,name,is_closed,started_at,ended_at FROM seasons ORDER BY id DESC`);
  ok(res,{ seasons:r.rows });
});
app.get('/season/list', auth, async (_req,res)=>{
  const r=await q(`SELECT id,name FROM seasons ORDER BY id DESC`);
  ok(res,{ seasons:r.rows });
});
app.get('/season/ids', auth, async (_req,res)=>{
  const r=await q(`SELECT id FROM seasons ORDER BY id DESC`);
  // âœ… FIX: Retourner un objet JSON cohérent avec les autres endpoints
  ok(res, { ids: r.rows.map(x=>x.id) });
});
app.post('/seasons', auth, adminOnly, async (req,res)=>{
  // Guillemets et espaces autour du nom retirés (ils s'affichaient tels quels partout)
  const name = String((req.body||{}).name || '').trim().replace(/^["'«\s]+|["'»\s]+$/g, '');
  if(!name) return bad(res,400,'nom requis');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Démarrer une nouvelle saison clôture la/les saison(s) encore ouverte(s)
    // (sinon plusieurs saisons restent "ouvertes" et la "saison précédente"
    //  n'est jamais résolue).
    const closed = await client.query(`UPDATE seasons SET is_closed=true, ended_at=now() WHERE is_closed=false RETURNING id`);
    const r = await client.query(
      `INSERT INTO seasons(name,is_closed) VALUES ($1,false) RETURNING id,name,is_closed,started_at,ended_at`,
      [name]
    );
    await client.query('COMMIT');
    ok(res,{ season:r.rows[0], closed_previous: closed.rowCount });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('POST /seasons', e);
    bad(res, 500, 'Création de saison impossible');
  } finally {
    client.release();
  }
});
app.get('/season/current', auth, async (_req,res)=>{
  const r=await q(`SELECT id,name FROM seasons WHERE is_closed=false ORDER BY id DESC LIMIT 1`);
  if(!r.rowCount) return bad(res,404,'aucune saison en cours');
  ok(res, r.rows[0]);
});
app.get('/seasons/:id/matchdays', auth, async (req,res)=>{
  const sid = +req.params.id;
  const chk = await q(`SELECT 1 FROM seasons WHERE id=$1`,[sid]);
  if(!chk.rowCount) return bad(res,404,'saison inconnue');
  const r = await q(`SELECT day FROM matchday WHERE season_id=$1 ORDER BY day ASC`,[sid]);
  ok(res,{ days: r.rows.map(x=>dayjs(x.day).format('YYYY-MM-DD')) });
});

/* ====== Stats invités ====== */
app.get('/season/guest-stats', auth, async (req, res) => {
  const sid = req.query.season_id ? +req.query.season_id : null
  let seasonId
  if (sid) {
    seasonId = sid
  } else {
    const sRes = await q(`SELECT id FROM seasons WHERE is_closed=false ORDER BY id DESC LIMIT 1`)
    if (!sRes.rowCount) return ok(res, { guests: [] })
    seasonId = sRes.rows[0].id
  }
  try {
    const guests = await computeGuestStandings(seasonId)
    ok(res, { season_id: seasonId, guests, min_apps: GUEST_MIN_APPS })
  } catch (e) {
    console.error('GET /season/guest-stats', e)
    ok(res, { season_id: seasonId, guests: [], min_apps: GUEST_MIN_APPS })
  }
})

// Détail d'un invité : timeline chronologique des sorties (journées + tournois)
app.get('/season/guest/:playerId', auth, async (req, res) => {
  try {
    const playerId = String(req.params.playerId || '')
    const seasonId = await resolveSeasonId(req.query.season)
    const pr = await q(`SELECT player_id, name, role FROM players WHERE player_id=$1`, [playerId])
    if (!pr.rowCount) return bad(res, 404, 'joueur inconnu')
    const player = pr.rows[0]

    const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v)
    const sorties = []

    // Journées (matchdays) — points au classement de la journée (barème membre)
    const days = await q(`SELECT day, payload FROM matchday WHERE season_id=$1 ORDER BY day ASC`, [seasonId])
    for (const row of days.rows) {
      const day = dayjs(row.day).format('YYYY-MM-DD')
      const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
      for (const div of ['d1', 'd2']) {
        const agg = new Map()
        const e2 = id => { if (!agg.has(id)) agg.set(id, { v: 0, n: 0, d: 0, bp: 0, bc: 0 }); return agg.get(id) }
        for (const m of (payload[div] || [])) {
          const a1 = num(m.a1), a2 = num(m.a2), r1 = num(m.r1), r2 = num(m.r2)
          if (a1 !== null && a2 !== null) { const A = e2(m.p1), B = e2(m.p2); A.bp += a1; A.bc += a2; B.bp += a2; B.bc += a1; if (a1 > a2) { A.v++; B.d++ } else if (a1 < a2) { B.v++; A.d++ } else { A.n++; B.n++ } }
          if (r1 !== null && r2 !== null) { const A = e2(m.p2), B = e2(m.p1); A.bp += r2; A.bc += r1; B.bp += r1; B.bc += r2; if (r2 > r1) { A.v++; B.d++ } else if (r2 < r1) { B.v++; A.d++ } else { A.n++; B.n++ } }
        }
        if (!agg.has(playerId)) continue
        const ranked = [...agg.entries()].map(([id, s]) => ({ id, mp: s.v * 3 + s.n, ...s }))
          .sort((a, b) => b.mp - a.mp || (b.bp - b.bc) - (a.bp - a.bc) || b.bp - a.bp)
        const idx = ranked.findIndex(r => String(r.id) === playerId)
        if (idx < 0) continue
        const g = ranked[idx]
        const isD1 = div === 'd1'
        sorties.push({
          type: 'journee', date: day, label: `Journée ${div.toUpperCase()}`, div: div.toUpperCase(),
          rank: idx + 1, total: ranked.length, v: g.v, n: g.n, d: g.d, bp: g.bp, bc: g.bc,
          pts: isD1 ? pointsD1(ranked.length, idx + 1) : pointsD2(idx + 1),
        })
      }
    }

    // Tournois membres terminés (hors archivés) — points au classement final
    const tlist = await q(`
      SELECT DISTINCT t.id, t.name, t.format, t.rr_standings_mode, t.winner_name,
             COALESCE(t.ended_at, t.updated_at, t.created_at) AS dt
      FROM tournaments t
      JOIN tournament_participants tp ON tp.tournament_id = t.id
      WHERE t.season_id=$1 AND t.game_type='efoot' AND t.member_tournament=true AND t.status='completed'
        AND t.counts_for_title=true AND tp.player_id=$2
    `, [seasonId, playerId])
    for (const t of tlist.rows) {
      const parts = await q(`SELECT id, player_id, display_name, seed FROM tournament_participants WHERE tournament_id=$1 ORDER BY seed ASC NULLS LAST, id ASC`, [t.id])
      const matchesT = await q(`SELECT id, round_no, slot_no, bracket_side, group_no, status, next_match_id, p1_participant_id, p2_participant_id, winner_participant_id, score_p1, score_p2 FROM tournament_matches WHERE tournament_id=$1 ORDER BY round_no ASC, slot_no ASC`, [t.id])
      let ranking = rankTournamentParticipants(t, parts.rows, matchesT.rows)
      ranking = await attachPlayerIdsByDisplayName(ranking)
      const n = ranking.length
      const idx = ranking.findIndex(r => String(r.player_id) === playerId)
      if (idx < 0 || !n) continue
      const pidByPart = new Map(parts.rows.map(p => [p.id, p.player_id]))
      let v = 0, nn = 0, d = 0, bp = 0, bc = 0
      for (const m of matchesT.rows) {
        if (m.status !== 'completed' || m.score_p1 == null || m.score_p2 == null) continue
        const p1 = pidByPart.get(m.p1_participant_id), p2 = pidByPart.get(m.p2_participant_id)
        if (p1 !== playerId && p2 !== playerId) continue
        const isP1 = p1 === playerId
        const gf = isP1 ? Number(m.score_p1) : Number(m.score_p2)
        const ga = isP1 ? Number(m.score_p2) : Number(m.score_p1)
        bp += gf; bc += ga; if (gf > ga) v++; else if (gf < ga) d++; else nn++
      }
      sorties.push({
        type: 'tournoi', date: dayjs(t.dt).format('YYYY-MM-DD'), label: t.name,
        rank: idx + 1, total: n, v, n: nn, d, bp, bc, pts: pointsD1(n, idx + 1),
      })
    }

    sorties.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

    const summary = sorties.reduce((s, x) => ({
      sorties: s.sorties + 1, pts: s.pts + x.pts, v: s.v + x.v, n: s.n + x.n, d: s.d + x.d, bp: s.bp + x.bp, bc: s.bc + x.bc,
    }), { sorties: 0, pts: 0, v: 0, n: 0, d: 0, bp: 0, bc: 0 })
    summary.diff = summary.bp - summary.bc
    summary.moy = summary.sorties ? +(summary.pts / summary.sorties).toFixed(2) : 0

    ok(res, {
      season_id: seasonId,
      player_id: player.player_id,
      name: player.name,
      is_invite: String(player.role || '').toUpperCase() === 'INVITE',
      summary,
      sorties,
    })
  } catch (e) {
    console.error('GET /season/guest/:playerId', e)
    bad(res, 500, 'Impossible de charger le détail invité')
  }
})


// Seuil minimum de participations (journées + tournois) pour être classé.
const GUEST_MIN_APPS = 5

// Classement des invités calculé EN DIRECT : journées + tournois membres
// terminés (hors archivés). 1 tournoi = 1 participation. pts = 3*V + N.
async function computeGuestStandings(seasonId) {
  const inviteRoles = await q(`SELECT player_id, name FROM players WHERE UPPER(role)='INVITE'`)
  const inviteIds = new Set(inviteRoles.rows.map(r => r.player_id))
  const nameById = new Map(inviteRoles.rows.map(r => [r.player_id, r.name]))
  if (!inviteIds.size) return []

  const stats = new Map()
  const ensure = id => {
    if (!stats.has(id)) stats.set(id, {
      player_id: id, name: nameById.get(id) || id,
      journees: 0, pts: 0, wins: 0, draws: 0, losses: 0, bp: 0, bc: 0,
      last_date: null, last_div: null, last_rank: null, last_total: null,
    })
    return stats.get(id)
  }

  // 1) Journées (matchdays)
  const days = await q(`SELECT day, payload FROM matchday WHERE season_id=$1 ORDER BY day ASC`, [seasonId])
  for (const row of days.rows) {
    const day = dayjs(row.day).format('YYYY-MM-DD')
    const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
    for (const divKey of ['d1', 'd2']) {
      const matches = payload[divKey] || []
      const agg = new Map()
      const e2 = id => { if (!agg.has(id)) agg.set(id, { v: 0, n: 0, d: 0, bp: 0, bc: 0 }); return agg.get(id) }
      for (const m of matches) {
        const a1 = m.a1 != null && m.a1 !== '' ? +m.a1 : null
        const a2 = m.a2 != null && m.a2 !== '' ? +m.a2 : null
        const r1 = m.r1 != null && m.r1 !== '' ? +m.r1 : null
        const r2 = m.r2 != null && m.r2 !== '' ? +m.r2 : null
        if (a1 !== null && a2 !== null) {
          const A = e2(m.p1), B = e2(m.p2)
          A.bp += a1; A.bc += a2; B.bp += a2; B.bc += a1
          if (a1 > a2) { A.v++; B.d++ } else if (a1 < a2) { B.v++; A.d++ } else { A.n++; B.n++ }
        }
        if (r1 !== null && r2 !== null) {
          const A = e2(m.p2), B = e2(m.p1)
          A.bp += r2; A.bc += r1; B.bp += r1; B.bc += r2
          if (r2 > r1) { A.v++; B.d++ } else if (r2 < r1) { B.v++; A.d++ } else { A.n++; B.n++ }
        }
      }
      const ranked = [...agg.entries()]
        .map(([id, s]) => ({ id, mp: s.v * 3 + s.n, ...s }))
        .sort((a, b) => b.mp - a.mp || (b.bp - b.bc) - (a.bp - a.bc) || b.bp - a.bp)
      const isD1 = divKey === 'd1'
      ranked.forEach((rr, idx) => {
        if (!inviteIds.has(rr.id)) return
        const s = ensure(rr.id)
        s.journees += 1
        // Barème membre : points selon le classement de la journée (base 15 en D1)
        s.pts += isD1 ? pointsD1(ranked.length, idx + 1) : pointsD2(idx + 1)
        s.wins += rr.v; s.draws += rr.n; s.losses += rr.d; s.bp += rr.bp; s.bc += rr.bc
        if (!s.last_date || day > s.last_date) { s.last_date = day; s.last_div = divKey.toUpperCase(); s.last_rank = idx + 1; s.last_total = ranked.length }
      })
    }
  }

  // 2) Tournois membres TERMINÉS (hors archivés) — 1 tournoi = 1 participation,
  //    points selon le classement final (barème membre, base 15).
  const tournaments = await q(`
    SELECT id, format, winner_name, rr_standings_mode
    FROM tournaments
    WHERE season_id=$1 AND game_type='efoot' AND member_tournament=true AND status='completed' AND counts_for_title=true
    ORDER BY COALESCE(ended_at, updated_at, created_at) ASC, id ASC
  `, [seasonId])
  for (const t of tournaments.rows) {
    const parts = await q(`SELECT id, player_id, display_name, seed FROM tournament_participants WHERE tournament_id=$1 ORDER BY seed ASC NULLS LAST, id ASC`, [t.id])
    if (!parts.rowCount) continue
    const matchesT = await q(`SELECT id, round_no, slot_no, bracket_side, group_no, status, next_match_id, p1_participant_id, p2_participant_id, winner_participant_id, score_p1, score_p2 FROM tournament_matches WHERE tournament_id=$1 ORDER BY round_no ASC, slot_no ASC`, [t.id])
    let ranking = rankTournamentParticipants(t, parts.rows, matchesT.rows)
    ranking = await attachPlayerIdsByDisplayName(ranking)
    const n = ranking.length
    if (!n) continue

    // Stats de match par joueur (V/N/D/BP/BC, pour l'affichage)
    const pidByPart = new Map(parts.rows.map(p => [p.id, p.player_id]))
    const tstat = new Map()
    const tEnsure = pid => { if (!tstat.has(pid)) tstat.set(pid, { v: 0, n: 0, d: 0, bp: 0, bc: 0 }); return tstat.get(pid) }
    for (const m of matchesT.rows) {
      if (m.status !== 'completed' || m.score_p1 == null || m.score_p2 == null) continue
      const p1 = pidByPart.get(m.p1_participant_id)
      const p2 = pidByPart.get(m.p2_participant_id)
      if (!p1 || !p2) continue
      const s1 = Number(m.score_p1), s2 = Number(m.score_p2)
      const A = tEnsure(p1), B = tEnsure(p2)
      A.bp += s1; A.bc += s2; B.bp += s2; B.bc += s1
      if (s1 > s2) { A.v++; B.d++ } else if (s2 > s1) { B.v++; A.d++ } else { A.n++; B.n++ }
    }

    ranking.forEach((row, idx) => {
      if (!inviteIds.has(row.player_id)) return
      const s = ensure(row.player_id)
      s.journees += 1
      s.pts += pointsD1(n, idx + 1)
      const ts = tstat.get(row.player_id)
      if (ts) { s.wins += ts.v; s.draws += ts.n; s.losses += ts.d; s.bp += ts.bp; s.bc += ts.bc }
    })
  }

  return [...stats.values()]
    .filter(s => s.journees >= GUEST_MIN_APPS)
    .map(s => ({ ...s, avg_pts: s.journees > 0 ? +(s.pts / s.journees).toFixed(2) : 0 }))
    .sort((a, b) => b.avg_pts - a.avg_pts || b.pts - a.pts || b.journees - a.journees)
}

/* ====== Face-Ã -face ====== */
app.get('/faceoff/:oppId', auth, async (req,res)=>{
  const mePid = await getLinkedPlayerId(req.user.uid);
  const oppId = req.params.oppId;
  if(!mePid) return bad(res,404,'Aucun joueur lié');
  if(!oppId) return bad(res,400,'oppId requis');

  const sid = await resolveSeasonId(req.query.season);
  const days = await q(`SELECT day,payload FROM matchday WHERE season_id=$1 ORDER BY day ASC`,[sid]);

  const legs=[];
  let totals={legs:0,wins:0,draws:0,losses:0,gf:0,ga:0};
  let best_me=null, best_opp=null;

  function pushLeg(date, division, leg, gf, ga){
    const result = gf>ga?'W':(gf<ga?'L':'D');
    legs.push({date,division,leg,gf,ga,result});
    totals.legs++; totals.gf+=gf; totals.ga+=ga;
    if(result==='W') totals.wins++; else if(result==='L') totals.losses++; else totals.draws++;
  }

  for(const d of days.rows){
    const P=d.payload||{};
    for(const div of ['d1','d2']){
      for(const m of (P[div]||[])){
        if(!m?.p1 || !m?.p2) continue;
        const a = m.p1, b = m.p2;
        const matchAB = (a===mePid && b===oppId);
        const matchBA = (a===oppId && b===mePid);
        if(!matchAB && !matchBA) continue;

        const homeIsMe = matchAB;
        if(m.a1!=null && m.a2!=null){
          const gf = homeIsMe? m.a1 : m.a2;
          const ga = homeIsMe? m.a2 : m.a1;
          pushLeg(d.day, div.toUpperCase(), 'Aller', gf, ga);
          if(!best_me || gf>best_me.gf){ best_me={gf,ga,leg:'Aller',division:div.toUpperCase(),date:d.day}; }
          if(!best_opp || ga>best_opp.gf){ best_opp={gf:ga,ga:gf,leg:'Aller',division:div.toUpperCase(),date:d.day}; }
        }
        if(m.r1!=null && m.r2!=null){
          const gf = homeIsMe? m.r1 : m.r2;
          const ga = homeIsMe? m.r2 : m.r1;
          pushLeg(d.day, div.toUpperCase(), 'Retour', gf, ga);
          if(!best_me || gf>best_me.gf){ best_me={gf,ga,leg:'Retour',division:div.toUpperCase(),date:d.day}; }
          if(!best_opp || ga>best_opp.gf){ best_opp={gf:ga,ga:gf,leg:'Retour',division:div.toUpperCase(),date:d.day}; }
        }
      }
    }
  }

  const meName  = (await q(`SELECT name FROM players WHERE player_id=$1`,[mePid])).rows[0]?.name || mePid;
  const oppName = (await q(`SELECT name FROM players WHERE player_id=$1`,[oppId])).rows[0]?.name || oppId;

  let leader='draw';
  if(totals.wins>totals.losses) leader='me';
  else if(totals.losses>totals.wins) leader='opponent';

  ok(res,{
    me:{ id:mePid, name:meName },
    opponent:{ id:oppId, name:oppName },
    totals, legs, best_me, best_opp, leader
  });
});

/* ====== Duels (additive) ====== */
function normalizeDuelBody(body){
  const src = body && typeof body==='object' ? (body.duel && typeof body.duel==='object' ? body.duel : body) : {};
  const val = (v)=> (v===undefined || v===null ? undefined : (typeof v==='string' ? v.trim() : v));
  const pick = (o, ...keys)=>{ for(const k of keys){ const v = val(o[k]); if(v!==undefined && v!=='') return v; } return undefined; };
  const p1 = pick(src, 'p1','player_a','A','a','p1_id','id1','idA','id_a','joueur1','player1');
  const p2 = pick(src, 'p2','player_b','B','b','p2_id','id2','idB','id_b','joueur2','player2');
  let sa = pick(src, 'score_a','score1','but1','sA','sa','a_score','goals1');
  let sb = pick(src, 'score_b','score2','but2','sB','sb','b_score','goals2');
  const when = pick(src, 'played_at','date','when','playedAt','match_date');
  const n = (x)=>{ const i = parseInt(x,10); return Number.isFinite(i) ? i : NaN; };
  return { p1, p2, score_a: n(sa), score_b: n(sb), played_at: when };
}
/* Create duel */
app.post('/duels', auth, async (req,res)=>{
  try{
    const { p1, p2, score_a, score_b, played_at } = normalizeDuelBody(req.body);
    if(!p1 || !p2 || !Number.isFinite(score_a) || !Number.isFinite(score_b)){
      return bad(res,400,'Missing fields: p1, p2, score_a, score_b');
    }
    const dt = played_at ? new Date(played_at) : null;
    const r = await q(
      'INSERT INTO duels(p1_id,p2_id,score_a,score_b,played_at) VALUES($1,$2,$3,$4,COALESCE($5, now())) RETURNING id',
      [String(p1), String(p2), score_a, score_b, (dt && !isNaN(dt)) ? dt : null]
    );
    ok(res,{ ok:true, id: r.rows[0].id });
  }catch(e){
    console.error('POST /duels error', e);
    bad(res,500,'Server error');
  }
});
function appendDuelDateFilters(query, cond, vals) {
  const fromRaw = query?.from ? String(query.from).trim() : '';
  const toRaw = query?.to ? String(query.to).trim() : '';
  const dateOnlyRe = /^\d{4}-\d{2}-\d{2}$/;

  if (fromRaw) {
    if (dateOnlyRe.test(fromRaw)) {
      cond.push(`played_at >= $${vals.length + 1}::date`);
      vals.push(fromRaw);
    } else {
      const fromDate = new Date(fromRaw);
      if (!Number.isNaN(fromDate.getTime())) {
        cond.push(`played_at >= $${vals.length + 1}`);
        vals.push(fromDate);
      }
    }
  }

  if (toRaw) {
    if (dateOnlyRe.test(toRaw)) {
      cond.push(`played_at < ($${vals.length + 1}::date + INTERVAL '1 day')`);
      vals.push(toRaw);
    } else {
      const toDate = new Date(toRaw);
      if (!Number.isNaN(toDate.getTime())) {
        cond.push(`played_at <= $${vals.length + 1}`);
        vals.push(toDate);
      }
    }
  }
}

function csvEscape(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (!/[",\r\n]/.test(s)) return s;
  return `"${s.replace(/"/g, '""')}"`;
}

function htmlEscape(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* Recent duels */
app.get('/duels/recent', auth, async (req,res)=>{
  try{
    const player = req.query.player || req.query.p;
    const { limit } = req.query;
    const lim = Math.max(1, Math.min(parseInt(limit||'20',10), 200));
    const cond = []; const vals = [];
    if(player){ cond.push('(p1_id = $'+(vals.length+1)+' OR p2_id = $'+(vals.length+1)+')'); vals.push(String(player)); }
    appendDuelDateFilters(req.query, cond, vals);
    const where = cond.length ? ('WHERE '+cond.join(' AND ')) : '';

    const limitParam = '$'+(vals.push(lim));

    const sql = `SELECT d.id, d.p1_id, d.p2_id, d.score_a, d.score_b, d.played_at,
                        p1.name AS p1_name, p2.name AS p2_name
                 FROM duels d
                 LEFT JOIN players p1 ON p1.player_id = d.p1_id
                 LEFT JOIN players p2 ON p2.player_id = d.p2_id
                 ${where}
                 ORDER BY d.played_at DESC, d.id DESC
                 LIMIT ${limitParam}`;
    const r = await q(sql, vals);
    ok(res,{ duels: r.rows });
  }catch(e){
    console.error('GET /duels/recent error', e);
    bad(res,500,'Server error');
  }
});

/* Export duels CSV */
app.get('/duels/export.csv', auth, async (req,res)=>{
  try{
    const player = req.query.player || req.query.p;
    const lim = Math.max(1, Math.min(parseInt(req.query.limit || '2000', 10), 5000));
    const cond = []; const vals = [];
    if (player) {
      cond.push('(d.p1_id = $'+(vals.length+1)+' OR d.p2_id = $'+(vals.length+1)+')');
      vals.push(String(player));
    }
    appendDuelDateFilters(req.query, cond, vals);
    const where = cond.length ? ('WHERE '+cond.join(' AND ')) : '';
    const limitParam = '$'+(vals.push(lim));

    const sql = `SELECT d.id, d.p1_id, d.p2_id, d.score_a, d.score_b, d.played_at,
                        p1.name AS p1_name, p2.name AS p2_name
                 FROM duels d
                 LEFT JOIN players p1 ON p1.player_id = d.p1_id
                 LEFT JOIN players p2 ON p2.player_id = d.p2_id
                 ${where}
                 ORDER BY d.played_at DESC, d.id DESC
                 LIMIT ${limitParam}`;
    const r = await q(sql, vals);
    const rows = r.rows || [];

    const header = ['id','played_at','p1_id','p1_name','score_a','score_b','p2_id','p2_name','leader','result'];
    const lines = [header.join(',')];
    for (const d of rows) {
      const a = Number(d.score_a || 0);
      const b = Number(d.score_b || 0);
      const leader = a > b ? (d.p1_name || d.p1_id) : a < b ? (d.p2_name || d.p2_id) : 'Egalite';
      const result = a > b ? 'A gagne' : a < b ? 'B gagne' : 'Nul';
      const row = [
        d.id,
        d.played_at ? new Date(d.played_at).toISOString() : '',
        d.p1_id,
        d.p1_name || '',
        a,
        b,
        d.p2_id,
        d.p2_name || '',
        leader,
        result,
      ];
      lines.push(row.map(csvEscape).join(','));
    }

    const nowIso = new Date().toISOString().replace(/[:.]/g, '-');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="duels_${nowIso}.csv"`);
    return res.status(200).send(lines.join('\n'));
  }catch(e){
    console.error('GET /duels/export.csv error', e);
    bad(res,500,'Server error');
  }
});

/* Export duels HTML (print/PDF) */
app.get('/duels/export.html', auth, async (req,res)=>{
  try{
    const player = req.query.player || req.query.p;
    const lim = Math.max(1, Math.min(parseInt(req.query.limit || '2000', 10), 5000));
    const cond = []; const vals = [];
    if (player) {
      cond.push('(d.p1_id = $'+(vals.length+1)+' OR d.p2_id = $'+(vals.length+1)+')');
      vals.push(String(player));
    }
    appendDuelDateFilters(req.query, cond, vals);
    const where = cond.length ? ('WHERE '+cond.join(' AND ')) : '';
    const limitParam = '$'+(vals.push(lim));

    const sql = `SELECT d.id, d.p1_id, d.p2_id, d.score_a, d.score_b, d.played_at,
                        p1.name AS p1_name, p2.name AS p2_name
                 FROM duels d
                 LEFT JOIN players p1 ON p1.player_id = d.p1_id
                 LEFT JOIN players p2 ON p2.player_id = d.p2_id
                 ${where}
                 ORDER BY d.played_at DESC, d.id DESC
                 LIMIT ${limitParam}`;
    const r = await q(sql, vals);
    const rows = r.rows || [];

    const periodLabel = [
      req.query.from ? `du ${htmlEscape(req.query.from)}` : null,
      req.query.to ? `au ${htmlEscape(req.query.to)}` : null,
    ].filter(Boolean).join(' ');
    const title = `Historique des duels${periodLabel ? ' (' + periodLabel + ')' : ''}`;

    const htmlRows = rows.map((d, idx) => {
      const a = Number(d.score_a || 0);
      const b = Number(d.score_b || 0);
      const leader = a > b ? (d.p1_name || d.p1_id) : a < b ? (d.p2_name || d.p2_id) : 'Egalite';
      const result = a > b ? 'A gagne' : a < b ? 'B gagne' : 'Nul';
      return `<tr>
        <td>${idx + 1}</td>
        <td>${htmlEscape(d.played_at ? new Date(d.played_at).toLocaleString('fr-FR') : '')}</td>
        <td>${htmlEscape(d.p1_name || d.p1_id || '')}</td>
        <td>${a}</td>
        <td>${b}</td>
        <td>${htmlEscape(d.p2_name || d.p2_id || '')}</td>
        <td>${htmlEscape(result)}</td>
        <td>${htmlEscape(leader)}</td>
      </tr>`;
    }).join('\n');

    const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body{font-family:Arial,Helvetica,sans-serif;margin:20px;color:#111}
    h1{margin:0 0 6px;font-size:20px}
    .meta{margin:0 0 16px;color:#555;font-size:12px}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}
    th{background:#f3f4f6}
    @media print{body{margin:10mm}}
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="meta">Genere le ${htmlEscape(new Date().toLocaleString('fr-FR'))}</p>
  <table>
    <thead>
      <tr><th>#</th><th>Date</th><th>Joueur A</th><th>SA</th><th>SB</th><th>Joueur B</th><th>Resultat</th><th>Leader</th></tr>
    </thead>
    <tbody>
      ${htmlRows}
    </tbody>
  </table>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(html);
  }catch(e){
    console.error('GET /duels/export.html error', e);
    bad(res,500,'Server error');
  }
});
/* Head-to-head */
app.get('/duels/compare', auth, async (req,res)=>{
  try{
    const p1 = req.query.p1 || req.query.A || req.query.a || req.query.player_a;
    const p2 = req.query.p2 || req.query.B || req.query.b || req.query.player_b;
    if(!p1 || !p2) return bad(res,400,'p1 and p2 required');

    const names = await q(
      `SELECT 
         (SELECT name FROM players WHERE player_id=$1) AS p1_name,
         (SELECT name FROM players WHERE player_id=$2) AS p2_name`,
      [String(p1), String(p2)]
    );
    const n = names.rows[0] || {};

    const cond = ['((p1_id=$1 AND p2_id=$2) OR (p1_id=$2 AND p2_id=$1))'];
    const vals = [String(p1), String(p2)];
    appendDuelDateFilters(req.query, cond, vals);

    const stats = await q(
      `SELECT
         SUM(CASE WHEN p1_id=$1 AND score_a>score_b THEN 1 WHEN p2_id=$1 AND score_b>score_a THEN 1 ELSE 0 END) AS wins_p1,
         SUM(CASE WHEN score_a=score_b THEN 1 ELSE 0 END) AS draws,
         SUM(CASE WHEN p1_id=$2 AND score_a>score_b THEN 1 WHEN p2_id=$2 AND score_b>score_a THEN 1 ELSE 0 END) AS wins_p2,
         SUM(score_a) FILTER (WHERE p1_id=$1) + SUM(score_b) FILTER (WHERE p2_id=$1) AS gf_p1,
         SUM(score_b) FILTER (WHERE p1_id=$1) + SUM(score_a) FILTER (WHERE p2_id=$1) AS ga_p1,
         COUNT(*) AS legs
       FROM duels
       WHERE ${cond.join(' AND ')}`,
      vals
    );
    const s = stats.rows[0] || {};
    const wins = Number(s.wins_p1||0);
    const draws = Number(s.draws||0);
    const losses = Number(s.wins_p2||0);
    const gf = Number(s.gf_p1||0);
    const ga = Number(s.ga_p1||0);
    const legs = Number(s.legs||0);

    ok(res,{
      p1: { id:String(p1), name: n.p1_name || null },
      p2: { id:String(p2), name: n.p2_name || null },
      totals: { wins, draws, losses, gf, ga, legs }
    });
  }catch(e){
    console.error('GET /duels/compare error', e);
    bad(res,500,'Server error');
  }
});
/* Delete duel (admin) */
app.delete('/duels/:id', auth, adminOnly, async (req,res)=>{
  try{
    const id = parseInt(req.params.id, 10);
    if(!id) return bad(res,400,'Invalid id');
    await q('DELETE FROM duels WHERE id=$1', [id]);
    ok(res,{ ok:true });
  }catch(e){
    console.error('DELETE /duels/:id error', e);
    bad(res,500,'Server error');
  }
});

/* ====== WebSockets (no handoff) ====== */
io.on('connection', (socket)=>{
  socket.on('join', ({room} = {})=>{
    if(room && typeof room === 'string') socket.join(room);
  });
  socket.on('leave', ({room} = {})=>{
    if(room && typeof room === 'string') socket.leave(room);
  });
  socket.on('draft:update', ({date} = {})=>{
    if(!date) return;
    io.to(`draft:${date}`).emit('draft:update', { date });
  });
});

/* ====== Start ====== */
(async ()=>{
  try{
    await ensureSchema();
    server.listen(PORT, HOST, ()=> {
      console.log(`API OK on ${HOST}:${PORT}`);
      if (AUTO_BACKUP_ENABLED) {
        const nextRun = nextAutoBackupDate();
        console.log(`[backup] auto backup active (samedi 23:00). Prochaine execution: ${nextRun.toString()}`);
      } else {
        console.log('[backup] auto backup desactive');
      }

      // Afficher l'IP locale pour les connexions réseau
      if (HOST === '0.0.0.0') {
        const networkInterfaces = os.networkInterfaces();
        const localIPs = [];

        Object.keys(networkInterfaces).forEach(interfaceName => {
          networkInterfaces[interfaceName].forEach(iface => {
            if (iface.family === 'IPv4' && !iface.internal) {
              localIPs.push(iface.address);
            }
          });
        });

        if (localIPs.length > 0) {
          console.log('\n[RESEAU] Serveur accessible depuis le réseau local :');
          localIPs.forEach(ip => {
            console.log(`   http://${ip}:${PORT}`);
          });
          console.log('\n[INFO] Les autres appareils peuvent se connecter avec ces URLs\n');
        }
      }
    });
  }catch(e){
    console.error('Schema init error', e);
    process.exit(1);
  }
})();

/* ====== Auto backup scheduler ====== */
setInterval(()=>{
  runAutoBackupTick().catch((e)=> console.error('[backup] tick error', e));
}, BACKUP_TICK_MS);

/* ====== Janitor ====== */
// Toutes les 60s en continu empêchait Neon de jamais suspendre le compute
// (autosuspend), ce qui a épuisé le quota de compute mensuel avant la fin
// du mois. Le nettoyage des sessions n'a pas besoin d'une telle précision.
const JANITOR_EVERY_MS = 15*60*1000;
setInterval(async ()=>{
  try{
    await q(`UPDATE sessions
             SET is_active=false, revoked_at=now()
             WHERE is_active=true AND last_seen < now() - interval '24 hours'`);

    const uids = await q(`
      SELECT DISTINCT user_id
      FROM sessions
      WHERE logout_at IS NOT NULL
        AND cleaned_after_logout = false
        AND logout_at < now() - interval '5 minutes'
    `);

    for(const row of uids.rows){
      await q(`DELETE FROM draft WHERE author_user_id=$1`, [row.user_id]);
      await q(`UPDATE sessions
               SET cleaned_after_logout=true
               WHERE user_id=$1
                 AND logout_at IS NOT NULL
                 AND logout_at < now() - interval '5 minutes'`,
              [row.user_id]);
    }
  }catch(e){ console.error('janitor error', e); }
}, JANITOR_EVERY_MS);

