// Slaptažodžiai saugomi tik kaip scrypt maiša su atsitiktine druska (salt).
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;

export function hashPassword(password: string): string {
    const salt = randomBytes(16);
    const hash = scryptSync(password, salt, KEY_LENGTH);
    return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
    const [scheme, saltText, hashText] = stored.split('$');
    if (scheme !== 'scrypt' || !saltText || !hashText) return false;

    const expected = Buffer.from(hashText, 'base64url');
    const actual = scryptSync(password, Buffer.from(saltText, 'base64url'), expected.length);
    // timingSafeEqual – palyginimo laikas nepriklauso nuo to, kiek simbolių sutampa.
    return actual.length === expected.length && timingSafeEqual(actual, expected);
}
