import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptBackup, decryptBackup } from '../backup.js';
test('backup round-trips, encrypts customer content, and rejects tampering and wrong passphrases', () => {
  const payload = Buffer.from('private test content');
  const encrypted = encryptBackup(payload, 'long-backup-passphrase');
  assert.equal(encrypted.includes(payload), false);
  assert.deepEqual(decryptBackup(encrypted, 'long-backup-passphrase'), payload);
  assert.throws(() => decryptBackup(encrypted, 'wrong-backup-passphrase'));
  encrypted[encrypted.length-1] ^= 1;
  assert.throws(() => decryptBackup(encrypted, 'long-backup-passphrase'));
});
