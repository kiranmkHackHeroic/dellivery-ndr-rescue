import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';

const MAGIC = Buffer.from('NDRBK1');
function derive(passphrase, salt) {
  if (typeof passphrase !== 'string' || passphrase.length < 16 || passphrase.length > 256) {
    throw new Error('Backup passphrase must be 16–256 characters');
  }
  return scryptSync(passphrase, salt, 32);
}

export function encryptBackup(data, passphrase) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derive(passphrase, salt), iv);
  cipher.setAAD(MAGIC);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptBackup(data, passphrase) {
  if (!data.subarray(0, 6).equals(MAGIC) || data.length < 50) throw new Error('Invalid backup format');
  const decipher = createDecipheriv('aes-256-gcm', derive(passphrase, data.subarray(6, 22)), data.subarray(22, 34));
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(data.subarray(34, 50));
  return Buffer.concat([decipher.update(data.subarray(50)), decipher.final()]);
}
