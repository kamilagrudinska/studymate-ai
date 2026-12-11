// ANTRAS KOKYBĖS ATRIBUTAS – SAUGUMAS.
// Kiekvienas testas yra atakos scenarijus per tikrą HTTP API.
// Sėkmės kriterijus: 100 % scenarijų užblokuota ir duomenys nepakito.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { JWT_SECRET, api, login, seededSystem, startServer, stopServer } from './helpers.ts';
import { signToken } from '../src/auth/token.ts';
import type { System } from '../src/bootstrap.ts';

let system: System;
let server: Server;
let url: string;
let jonas: string; // org-a narys
let rasa: string; // org-a narė
let adminA: string;
let ema: string; // org-b narė

before(async () => {
    system = seededSystem();
    ({ server, url } = await startServer(system));
    jonas = await login(url, 'jonas@vu.lt', 'Studentas123!');
    rasa = await login(url, 'rasa@vu.lt', 'Studentas123!');
    adminA = await login(url, 'admin@vu.lt', 'Admin123!');
    ema = await login(url, 'ema@ktu.lt', 'Studentas123!');
});

after(async () => {
    await stopServer(server);
});

describe('S1. Autentifikacija', () => {
    it('S1.1 be žetono – 401', async () => {
        assert.equal((await api(url, 'GET', '/api/tasks')).status, 401);
    });

    it('S1.2 suklastotas žetonas (pakeista rolė į admin) – 401', async () => {
        const [header, , signature] = jonas.split('.');
        const fakePayload = Buffer.from(JSON.stringify({ sub: 'user-a-jonas', tenantId: 'org-a', role: 'admin', exp: 9999999999 })).toString('base64url');
        const response = await api(url, 'PUT', '/api/organization/settings', {
            token: `${header}.${fakePayload}.${signature}`,
            body: { studyHoursPerDay: 12, aiEnabled: true },
        });
        assert.equal(response.status, 401);
    });

    it('S1.3 žetonas, pasirašytas kitu raktu – 401', async () => {
        const token = signToken({ userId: 'user-a-admin', tenantId: 'org-a', role: 'admin' }, 'kitas-raktas-0123456789', 3600);
        assert.equal((await api(url, 'GET', '/api/tasks', { token })).status, 401);
    });

    it('S1.4 pasibaigęs žetonas – 401', async () => {
        const token = signToken({ userId: 'user-a-jonas', tenantId: 'org-a', role: 'member' }, JWT_SECRET, 60, 1_000_000);
        const response = await api(url, 'GET', '/api/tasks', { token });
        assert.equal(response.status, 401);
        assert.match(response.body.error.message, /baigėsi/);
    });

    it('S1.5 neteisingas slaptažodis ir nežinomas el. paštas – vienodas 401 atsakymas', async () => {
        const wrongPassword = await api(url, 'POST', '/api/auth/login', { body: { email: 'jonas@vu.lt', password: 'blogas' } });
        const unknownEmail = await api(url, 'POST', '/api/auth/login', { body: { email: 'nera@vu.lt', password: 'blogas' } });
        assert.equal(wrongPassword.status, 401);
        assert.deepEqual(wrongPassword.body, unknownEmail.body);
    });

    it('S1.6 SQL injekcija prisijungimo formoje neveikia – 401, ne 500', async () => {
        const response = await api(url, 'POST', '/api/auth/login', { body: { email: "' OR '1'='1", password: "' OR '1'='1" } });
        assert.equal(response.status, 401);
    });

    it('S1.7 slaptažodžiai DB saugomi tik kaip scrypt maiša', () => {
        const rows = system.db.prepare('SELECT password_hash FROM users').all() as { password_hash: string }[];
        assert.ok(rows.length > 0);
        for (const row of rows) {
            assert.match(row.password_hash, /^scrypt\$/);
            assert.doesNotMatch(row.password_hash, /123!/);
        }
    });
});

describe('S2. Klientų izoliacija (A organizacijos naudotojas prieš B duomenis)', () => {
    it('S2.1 skaityti svetimą užduotį pagal ID – 404', async () => {
        assert.equal((await api(url, 'GET', '/api/tasks/task-b-1', { token: jonas })).status, 404);
    });

    it('S2.2 keisti, keisti būseną ir trinti svetimą užduotį – 404, duomenys nepakito', async () => {
        const update = await api(url, 'PUT', '/api/tasks/task-b-1', { token: adminA, body: { title: 'Įsilaužta' } });
        const status = await api(url, 'PATCH', '/api/tasks/task-b-1/status', { token: adminA, body: { status: 'done' } });
        const steps = await api(url, 'PUT', '/api/tasks/task-b-1/steps', { token: adminA, body: { steps: [] } });
        const remove = await api(url, 'DELETE', '/api/tasks/task-b-1', { token: adminA });
        assert.deepEqual([update.status, status.status, steps.status, remove.status], [404, 404, 404, 404]);

        const original = await api(url, 'GET', '/api/tasks/task-b-1', { token: ema });
        assert.equal(original.body.title, 'Kursinio darbo III dalis');
        assert.equal(original.body.status, 'in-progress');
    });

    it('S2.3 tenantId užklausos kūne ignoruojamas – užduotis sukuriama savo organizacijoje', async () => {
        const created = await api(url, 'POST', '/api/tasks', {
            token: jonas,
            body: { title: 'Bandymas', dueDate: '2026-10-20', priority: 'low', tenantId: 'org-b', ownerId: 'user-b-ema' },
        });
        assert.equal(created.status, 201);
        assert.equal(created.body.tenantId, 'org-a');
        assert.equal(created.body.ownerId, 'user-a-jonas');
        const bList = await api(url, 'GET', '/api/tasks', { token: ema });
        assert.ok(!bList.body.tasks.some((task: any) => task.title === 'Bandymas'));
    });

    it('S2.4 užduočių sąraše tik savos organizacijos įrašai', async () => {
        const list = await api(url, 'GET', '/api/tasks', { token: adminA });
        assert.ok(list.body.tasks.length > 0);
        assert.ok(list.body.tasks.every((task: any) => task.tenantId === 'org-a'));
    });
});

describe('S3. Rolės', () => {
    it('S3.1 narys negali keisti organizacijos nustatymų – 403, nustatymai nepakito', async () => {
        const response = await api(url, 'PUT', '/api/organization/settings', { token: jonas, body: { studyHoursPerDay: 12, aiEnabled: true } });
        assert.equal(response.status, 403);
        const org = await api(url, 'GET', '/api/organization', { token: jonas });
        assert.equal(org.body.settings.studyHoursPerDay, 2);
    });

    it('S3.2 administratorius gali keisti savo organizacijos nustatymus – 200, B nepakinta', async () => {
        const response = await api(url, 'PUT', '/api/organization/settings', { token: adminA, body: { studyHoursPerDay: 3, aiEnabled: true } });
        assert.equal(response.status, 200);
        const orgB = await api(url, 'GET', '/api/organization', { token: ema });
        assert.equal(orgB.body.settings.studyHoursPerDay, 4);
        await api(url, 'PUT', '/api/organization/settings', { token: adminA, body: { studyHoursPerDay: 2, aiEnabled: true } });
    });

    it('S3.3 narys negali pasiekti kito tos pačios organizacijos nario užduoties – 404', async () => {
        assert.equal((await api(url, 'GET', '/api/tasks/task-a-5', { token: jonas })).status, 404);
        assert.equal((await api(url, 'GET', '/api/tasks/task-a-5', { token: rasa })).status, 200);
        assert.equal((await api(url, 'GET', '/api/tasks/task-a-5', { token: adminA })).status, 200);
    });
});

describe('S4. Įvesties tikrinimas', () => {
    it('S4.1 sugadintas JSON – 400, ne 500', async () => {
        assert.equal((await api(url, 'POST', '/api/tasks', { token: jonas, rawBody: '{blogas json' })).status, 400);
    });

    it('S4.2 per didelė užklausa (>100 KB) – 413', async () => {
        const response = await api(url, 'POST', '/api/tasks', { token: jonas, body: { title: 'x'.repeat(120_000), dueDate: '2026-10-20' } });
        assert.equal(response.status, 413);
    });

    it('S4.3 klaidos atsakyme neatskleidžiama vidinė informacija (stack trace)', async () => {
        const response = await api(url, 'POST', '/api/tasks', { token: jonas, body: { title: '', dueDate: 'x' } });
        assert.equal(response.status, 400);
        assert.deepEqual(Object.keys(response.body.error).sort(), ['code', 'message']);
    });
});
