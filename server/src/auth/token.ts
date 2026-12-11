// Pasirašytas prieigos žetonas (JWT, HS256).
// Serveris nesaugo sesijų atmintyje: visa reikalinga informacija (naudotojas,
// organizacija, rolė, galiojimas) yra žetone, o parašas apsaugo nuo jos keitimo.
// Todėl bet kuris serverio procesas su tuo pačiu JWT_SECRET gali aptarnauti užklausą.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthUser, Role } from '../domain/types.ts';
import { UnauthorizedError } from '../errors.ts';

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

interface TokenPayload {
    sub: string;
    tenantId: string;
    role: Role;
    exp: number;
}

function sign(data: string, secret: string): Buffer {
    return createHmac('sha256', secret).update(data).digest();
}

export function signToken(user: AuthUser, secret: string, ttlSeconds: number, nowSeconds = Math.floor(Date.now() / 1000)): string {
    const payload: TokenPayload = {
        sub: user.userId,
        tenantId: user.tenantId,
        role: user.role,
        exp: nowSeconds + ttlSeconds,
    };
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = sign(`${HEADER}.${body}`, secret).toString('base64url');
    return `${HEADER}.${body}.${signature}`;
}

export function verifyToken(token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): AuthUser {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== HEADER) {
        throw new UnauthorizedError('Netinkamas prisijungimo žetonas');
    }

    const expected = sign(`${parts[0]}.${parts[1]}`, secret);
    const actual = Buffer.from(parts[2], 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        throw new UnauthorizedError('Netinkamas prisijungimo žetonas');
    }

    let payload: TokenPayload;
    try {
        payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    } catch {
        throw new UnauthorizedError('Netinkamas prisijungimo žetonas');
    }

    if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
        throw new UnauthorizedError('Prisijungimo laikas baigėsi, prisijunkite iš naujo');
    }
    if (typeof payload.sub !== 'string' || typeof payload.tenantId !== 'string' ||
        (payload.role !== 'admin' && payload.role !== 'member')) {
        throw new UnauthorizedError('Netinkamas prisijungimo žetonas');
    }

    return { userId: payload.sub, tenantId: payload.tenantId, role: payload.role };
}
