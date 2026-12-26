// Run offline and restore to a NEW path. Never overwrite an active database.
import { readFileSync, writeFileSync } from 'node:fs';
import { decryptBackup } from '../backup.js';
const [input, output] = process.argv.slice(2);
if (!input || !output || !process.env.BACKUP_PASSPHRASE) throw new Error('Usage: set BACKUP_PASSPHRASE and run node scripts/restore-backup.mjs INPUT.ndrbak NEW.db');
const data = decryptBackup(readFileSync(input), process.env.BACKUP_PASSPHRASE);
if (data.subarray(0, 16).toString() !== 'SQLite format 3\0') throw new Error('Backup does not contain SQLite');
writeFileSync(output, data, { flag: 'wx', mode: 0o600 });
console.log('Restored to a new local database. Set DB_PATH to it before restarting the server.');
