import initSqlJs from 'sql.js';
import config from '../config.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure database directory exists
const dbDir = path.dirname(config.dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

let db = null;
let SQL = null;

// Save database to file
function saveDb() {
  if (db) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(config.dbPath, buffer);
  }
}

// Auto-save every 5 seconds
let saveInterval = setInterval(saveDb, 5000);
process.on('exit', saveDb);
process.on('SIGINT', () => { saveDb(); process.exit(); });

// Wrapper to match better-sqlite3 API
const dbWrapper = {
  prepare: (sql) => ({
    run: (...params) => {
      try {
        db.run(sql, params);
        saveDb();
        const lastId = db.exec("SELECT last_insert_rowid()");
        return { 
          lastInsertRowid: lastId[0]?.values[0]?.[0] || 0, 
          changes: db.getRowsModified() 
        };
      } catch (e) {
        console.error('SQL run error:', e.message, sql);
        throw e;
      }
    },
    get: (...params) => {
      try {
        const stmt = db.prepare(sql);
        if (params.length > 0) stmt.bind(params);
        if (stmt.step()) {
          const cols = stmt.getColumnNames();
          const vals = stmt.get();
          stmt.free();
          return cols.reduce((obj, col, i) => ({ ...obj, [col]: vals[i] }), {});
        }
        stmt.free();
        return undefined;
      } catch (e) {
        console.error('SQL get error:', e.message, sql);
        throw e;
      }
    },
    all: (...params) => {
      try {
        const results = [];
        const stmt = db.prepare(sql);
        if (params.length > 0) stmt.bind(params);
        while (stmt.step()) {
          const cols = stmt.getColumnNames();
          const vals = stmt.get();
          results.push(cols.reduce((obj, col, i) => ({ ...obj, [col]: vals[i] }), {}));
        }
        stmt.free();
        return results;
      } catch (e) {
        console.error('SQL all error:', e.message, sql);
        throw e;
      }
    }
  }),
  exec: (sql) => { 
    db.run(sql); 
    saveDb(); 
  },
  transaction: (fn) => () => {
    db.run('BEGIN TRANSACTION');
    try { 
      const result = fn(); 
      db.run('COMMIT'); 
      saveDb(); 
      return result;
    } catch (e) { 
      db.run('ROLLBACK'); 
      throw e; 
    }
  }
};

// Initialize database
export async function initDatabase() {
  SQL = await initSqlJs();
  
  // Load existing or create new
  if (fs.existsSync(config.dbPath)) {
    const buffer = fs.readFileSync(config.dbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }
  
  // Run schema - execute each statement
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf-8');
  
  // Split by semicolon but handle multi-line statements
  const statements = schema
    .replace(/--.*$/gm, '') // Remove comments
    .split(/;[\s]*\n/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  
  for (const stmt of statements) {
    try {
      db.run(stmt);
    } catch (e) {
      // Ignore "table already exists" errors
      if (!e.message.includes('already exists')) {
        console.error('Schema error:', e.message);
      }
    }
  }
  
  saveDb();
  console.log('✅ Database initialized');
}

export default dbWrapper;
