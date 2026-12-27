import pg from 'pg';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const q = async (sql, args) => (await pool.query(sql, args)).rows;
export const init = () => q(`
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan');
CREATE TABLE IF NOT EXISTS balls(seq INT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS predictions(user_id INT REFERENCES users(id), cycle INT, innings INT, over INT, bucket TEXT, points INT, PRIMARY KEY(user_id, cycle, innings, over));
CREATE TABLE IF NOT EXISTS chat(id SERIAL PRIMARY KEY, name TEXT, text TEXT, created TIMESTAMPTZ DEFAULT now());`);
