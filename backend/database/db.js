import { createClient } from '@libsql/client';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Turso connection
const client = createClient({
  url: process.env.TURSO_DATABASE_URL || 'libsql://pkag-event-dansiapa.aws-ap-northeast-1.turso.io',
  authToken: process.env.TURSO_AUTH_TOKEN || ''
});

// Wrapper to match better-sqlite3 API (synchronous-like but actually async)
const dbWrapper = {
  prepare: (sql) => ({
    run: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return { lastInsertRowid: Number(result.lastInsertRowid) || 0, changes: result.rowsAffected };
      } catch (e) {
        console.error('SQL run error:', e.message, sql);
        throw e;
      }
    },
    get: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return result.rows[0] || undefined;
      } catch (e) {
        console.error('SQL get error:', e.message, sql);
        throw e;
      }
    },
    all: async (...params) => {
      try {
        const result = await client.execute({ sql, args: params });
        return result.rows;
      } catch (e) {
        console.error('SQL all error:', e.message, sql);
        throw e;
      }
    }
  }),
  exec: async (sql) => {
    await client.execute(sql);
  },
  execute: async (sql, params = []) => {
    return await client.execute({ sql, args: params });
  }
};

// Initialize database
export async function initDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf-8');
  
  const statements = schema
    .replace(/--.*$/gm, '')
    .split(/;[\s]*\n/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  
  for (const stmt of statements) {
    try {
      await client.execute(stmt);
    } catch (e) {
      if (!e.message.includes('already exists')) {
        console.error('Schema error:', e.message);
      }
    }
  }
  
  // Migration: Add ticket_count column if not exists
  try {
    await client.execute('ALTER TABLE registrations ADD COLUMN ticket_count INTEGER DEFAULT 1');
    console.log('✅ Added ticket_count column');
  } catch (e) {
    // Column already exists - ignore
  }
  
  console.log('✅ Database initialized (Turso)');
}

export default dbWrapper;

