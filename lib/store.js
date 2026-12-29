import pg from 'pg';
const { Pool } = pg;
let pool;
function db() {
  if (!process.env.DATABASE_URL) { const e = new Error('Database is not configured. Add DATABASE_URL in Render.'); e.status = 503; throw e; }
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000 });
  return pool;
}
export function requireDatabase() { db(); }
export async function initStore() {
  if (!process.env.DATABASE_URL) return;
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const schema = await fs.readFile(path.join(here, '..', 'db', 'schema.sql'), 'utf8');
  await db().query(schema);
}
const mapUser = r => r && ({ email:r.email, name:r.name, passwordHash:r.password_hash, plan:["free","pro","premium"].includes(r.plan) ? r.plan : "free", usage:Number(r.usage || 0), chatUsage:Number(r.chat_usage || 0), videoUsage:Number(r.video_usage || 0), period:r.period || "", stripeCustomer:r.stripe_customer_id, stripeSubscription:r.stripe_subscription_id, emailVerified:!!r.email_verified });
export async function getCurrentAccount(email) {
  const account = await findAccount(email);
  if (!account) return null;
  const period = new Date().toISOString().slice(0, 7);
  if (account.period !== period) {
    account.period = period;
    account.usage = 0;
    account.chatUsage = 0;
    account.videoUsage = 0;
    await updateAccount(account);
  }
  return account;
}
export async function findAccount(email) { const { rows } = await db().query('SELECT * FROM users WHERE email=$1', [email]); return mapUser(rows[0]); }
export async function createAccount(u) { const { rows } = await db().query('INSERT INTO users(email,name,password_hash,period) VALUES($1,$2,$3,$4) RETURNING *',[u.email,u.name || '',u.passwordHash,u.period || '']); return mapUser(rows[0]); }
export async function updateAccount(u) { await db().query('UPDATE users SET name=$2,password_hash=$3,plan=$4,usage=$5,chat_usage=$6,video_usage=$7,period=$8,stripe_customer_id=$9,stripe_subscription_id=$10,email_verified=$11 WHERE email=$1',[u.email,u.name||'',u.passwordHash||null,u.plan||'free',u.usage||0,u.chatUsage||0,u.videoUsage||0,u.period||'',u.stripeCustomer||null,u.stripeSubscription||null,!!u.emailVerified]); }
export async function findAccountByStripeCustomer(id) { const { rows }=await db().query('SELECT * FROM users WHERE stripe_customer_id=$1',[id]); return mapUser(rows[0]); }
export async function createSession(tokenHash,email) { await db().query("INSERT INTO sessions(token_hash,email,expires_at) VALUES($1,$2,now()+interval '30 days')",[tokenHash,email]); }
export async function findSessionEmail(tokenHash) { const { rows }=await db().query('SELECT email FROM sessions WHERE token_hash=$1 AND expires_at>now()',[tokenHash]); return rows[0]?.email || ''; }
export async function deleteSession(tokenHash) { await db().query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash]); }
export async function deleteAllSessions(email) { await db().query('DELETE FROM sessions WHERE email=$1',[email]); }
export async function setPasswordHash(email,hash) { await db().query('UPDATE users SET password_hash=$2 WHERE email=$1',[email,hash]); }
export async function saveActionToken(kind,hash,email,minutes) { await db().query('DELETE FROM action_tokens WHERE email=$1 AND kind=$2',[email,kind]); await db().query("INSERT INTO action_tokens(token_hash,kind,email,expires_at) VALUES($1,$2,$3,now()+($4::text||' minutes')::interval)",[hash,kind,email,minutes]); }
export async function consumeActionToken(kind,hash) { const { rows }=await db().query('DELETE FROM action_tokens WHERE token_hash=$1 AND kind=$2 AND expires_at>now() RETURNING email',[hash,kind]); return rows[0]?.email || null; }
export async function markEmailVerified(email) { await db().query('UPDATE users SET email_verified=true WHERE email=$1',[email]); }
export const LIB_MAX = 300;
export async function listLibrary(email) { const { rows }=await db().query('SELECT id,title,kind,body,created_at FROM projects WHERE user_email=$1 ORDER BY created_at DESC',[email]); return rows; }
export async function countLibrary(email) { const { rows }=await db().query('SELECT count(*)::int AS n FROM projects WHERE user_email=$1',[email]); return rows[0].n; }
export async function addLibraryItem(email,item) { const { rows }=await db().query('INSERT INTO projects(user_email,title,kind,body) VALUES($1,$2,$3,$4) RETURNING id,title,kind,body,created_at',[email,item.title,item.kind,item.body]); return rows[0]; }
export async function deleteLibraryItem(email,id) { const { rowCount }=await db().query('DELETE FROM projects WHERE user_email=$1 AND id=$2',[email,id]); return rowCount>0; }
