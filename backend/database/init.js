import { initDatabase } from './db.js';

console.log('🔧 Initializing PKAG Event database...');
await initDatabase();
console.log('✅ Done!');
process.exit(0);
