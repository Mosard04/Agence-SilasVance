const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL manquant dans server/.env — voir migrations/001_init.sql.');
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

pool.on('error', err => console.error('Erreur inattendue sur une connexion PostgreSQL inactive :', err.message));

// Requête paramétrée simple : query(text, params) -> { rows, rowCount }.
function query(text, params) {
  return pool.query(text, params);
}

// Transaction : run(async client => { ... client.query(...) ... }).
async function run(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { query, run, pool };
