// Create/update the database tables: `npm run migrate` (needs DATABASE_URL).
// Same SQL as db/schema.sql, which you can also paste into Supabase > SQL Editor.
import { migrate, sql } from '../src/db.js';

await migrate();
console.log('Database is up to date.');
await sql.end();
