// Bendros testų priemonės: sistema su atmintine DB, fiksuota data ir netikru DI modeliu.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { AppConfig } from '../src/config.ts';
import type { LanguageModelClient } from '../src/ai/StepSuggester.ts';
import type { AuthUser } from '../src/domain/types.ts';
import { createSystem } from '../src/bootstrap.ts';
import type { System } from '../src/bootstrap.ts';
import { createApp } from '../src/app.ts';

export const TODAY = '2026-10-14';
export const JWT_SECRET = 'test-secret-0123456789';

export const JONAS: AuthUser = { userId: 'user-a-jonas', tenantId: 'org-a', role: 'member' };
export const RASA: AuthUser = { userId: 'user-a-rasa', tenantId: 'org-a', role: 'member' };
export const ADMIN_A: AuthUser = { userId: 'user-a-admin', tenantId: 'org-a', role: 'admin' };
export const EMA: AuthUser = { userId: 'user-b-ema', tenantId: 'org-b', role: 'member' };
export const ADMIN_B: AuthUser = { userId: 'user-b-admin', tenantId: 'org-b', role: 'admin' };

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        port: 0,
        dbPath: ':memory:',
        jwtSecret: JWT_SECRET,
        tokenTtlSeconds: 3600,
        timeZone: 'Europe/Vilnius',
        seedDemoData: true,
        aiProvider: 'none',
        aiApiKey: '',
        aiModel: '',
        aiTimeoutMs: 1000,
        aiTotalBudgetMs: 60_000,
        ...overrides,
    };
}

// Netikras DI modelis: grąžina iš anksto nurodytus atsakymus iš eilės.
// Funkcija (vietoj teksto) leidžia imituoti klaidą, pvz., () => { throw new Error() }.
export class FakeModelClient implements LanguageModelClient {
    readonly name = 'fake';
    calls = 0;
    private readonly responses: (string | (() => string))[];

    constructor(...responses: (string | (() => string))[]) {
        this.responses = responses;
    }

    async complete(): Promise<string> {
        const response = this.responses[Math.min(this.calls, this.responses.length - 1)];
        this.calls++;
        return typeof response === 'function' ? response() : response;
    }
}

export const VALID_AI_RESPONSE = JSON.stringify({
    steps: [
        { title: 'Pakartoti paskaitų medžiagą', hours: 2 },
        { title: 'Išspręsti praktines užduotis', hours: 3 },
        { title: 'Atlikti bandomąjį testą', hours: 1.5 },
    ],
});

// Sistema be pavyzdinių užduočių – testai patys susikuria duomenis.
export function emptySystem(modelClient?: LanguageModelClient): System {
    const system = createSystem(testConfig(), {
        clock: { today: () => TODAY },
        modelClient,
        log: () => {},
    });
    system.db.exec('DELETE FROM tasks');
    return system;
}

export function seededSystem(options: { dbPath?: string; modelClient?: LanguageModelClient } = {}): System {
    return createSystem(testConfig({ dbPath: options.dbPath ?? ':memory:' }), {
        clock: { today: () => TODAY },
        modelClient: options.modelClient,
        log: () => {},
    });
}

export async function startServer(system: System): Promise<{ server: Server; url: string }> {
    const server = createApp(system);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return { server, url: `http://127.0.0.1:${port}` };
}

export async function stopServer(server: Server): Promise<void> {
    await new Promise<void>(resolve => server.close(() => resolve()));
}

export interface ApiResponse {
    status: number;
    body: any;
}

export async function api(url: string, method: string, path: string, options: { token?: string; body?: unknown; rawBody?: string } = {}): Promise<ApiResponse> {
    const headers: Record<string, string> = {};
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.body !== undefined || options.rawBody !== undefined) headers['content-type'] = 'application/json';

    const response = await fetch(`${url}${path}`, {
        method,
        headers,
        body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
}

export async function login(url: string, email: string, password: string): Promise<string> {
    const response = await api(url, 'POST', '/api/auth/login', { body: { email, password } });
    if (response.status !== 200) throw new Error(`Login failed: ${JSON.stringify(response.body)}`);
    return response.body.token;
}
