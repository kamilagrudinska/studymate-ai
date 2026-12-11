import type { AuthUser, Role } from '../domain/types.ts';
import type { TenantRepository, UserRepository } from '../domain/repositories.ts';
import { hashPassword, verifyPassword } from './password.ts';
import { signToken, verifyToken } from './token.ts';
import { UnauthorizedError, ValidationError } from '../errors.ts';

export interface LoginResult {
    token: string;
    user: { id: string; name: string; email: string; role: Role; tenantId: string; tenantName: string };
}

// Netikra maiša, kad nežinomo el. pašto atveju atsakymo laikas būtų panašus.
const DUMMY_HASH = hashPassword('dummy-password-for-timing');

export class AuthService {
    private readonly users: UserRepository;
    private readonly tenants: TenantRepository;
    private readonly secret: string;
    private readonly ttlSeconds: number;

    constructor(users: UserRepository, tenants: TenantRepository, secret: string, ttlSeconds: number) {
        this.users = users;
        this.tenants = tenants;
        this.secret = secret;
        this.ttlSeconds = ttlSeconds;
    }

    login(email: unknown, password: unknown): LoginResult {
        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
            throw new ValidationError('Įveskite el. paštą ir slaptažodį');
        }

        const user = this.users.findByEmail(email.trim().toLowerCase());
        const passwordOk = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !passwordOk) {
            throw new UnauthorizedError('Neteisingas el. paštas arba slaptažodis');
        }

        const tenant = this.tenants.findById(user.tenantId);
        const token = signToken({ userId: user.id, tenantId: user.tenantId, role: user.role }, this.secret, this.ttlSeconds);

        return {
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                tenantId: user.tenantId,
                tenantName: tenant?.name ?? '',
            },
        };
    }

    // Iš Authorization antraštės gauna prisijungusį naudotoją. Nieko neima iš atminties.
    authenticate(authorizationHeader: string | undefined): AuthUser {
        const match = /^Bearer (.+)$/.exec(authorizationHeader ?? '');
        if (!match) throw new UnauthorizedError();
        return verifyToken(match[1], this.secret);
    }
}
