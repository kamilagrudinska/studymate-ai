// PAGRINDINIS KOKYBĖS ATRIBUTAS – PATIKIMUMAS (integraciniai bandymai per HTTP API).
// P1: DI gedimas nesutrikdo pagrindinių funkcijų.
// P2: netinkami duomenys neišsaugomi, serveris toliau veikia.
// P3: duomenys išlieka paleidus serverį iš naujo; API neturi būsenos procese.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { AiUnavailableError } from '../src/errors.ts';
import { FakeModelClient, api, login, seededSystem, startServer, stopServer } from './helpers.ts';

describe('P1. DI paslaugos gedimas nesutrikdo pagrindinių funkcijų', () => {
    let server: Server;
    let url: string;
    let token: string;

    before(async () => {
        const deadAi = new FakeModelClient(() => { throw new AiUnavailableError('DI paslauga nepasiekiama'); });
        ({ server, url } = await startServer(seededSystem({ modelClient: deadAi })));
        token = await login(url, 'jonas@vu.lt', 'Studentas123!');
    });
    after(() => stopServer(server));

    it('P1.1 DI užklausa grąžina 503 su aiškiu pranešimu', async () => {
        const response = await api(url, 'POST', '/api/tasks/task-a-1/suggest-steps', { token });
        assert.equal(response.status, 503);
        assert.equal(response.body.error.code, 'AI_UNAVAILABLE');
    });

    it('P1.2 po DI klaidos galima kurti, redaguoti, keisti būseną, filtruoti (sąrašas) ir trinti', async () => {
        const created = await api(url, 'POST', '/api/tasks', { token, body: { title: 'Nauja', dueDate: '2026-10-20', priority: 'high' } });
        assert.equal(created.status, 201);
        const id = created.body.id;
        assert.equal((await api(url, 'PUT', `/api/tasks/${id}`, { token, body: { title: 'Pakeista', estimatedHours: 3 } })).body.title, 'Pakeista');
        assert.equal((await api(url, 'PATCH', `/api/tasks/${id}/status`, { token, body: { status: 'done' } })).body.status, 'done');
        const list = await api(url, 'GET', '/api/tasks', { token });
        assert.equal(list.status, 200);
        assert.ok(list.body.tasks.some((task: any) => task.id === id));
        assert.equal((await api(url, 'DELETE', `/api/tasks/${id}`, { token })).status, 204);
    });

    it('P1.3 be DI darbo trukmę galima įvesti ranka – rizikos taisyklė veikia', async () => {
        const created = await api(url, 'POST', '/api/tasks', { token, body: { title: 'Ranka', dueDate: '2026-10-15', priority: 'low', estimatedHours: 6 } });
        assert.equal(created.body.atRisk, true); // 2 d. × 2 val. = 4 < 6
    });
});

describe('P2. Netinkami duomenys ir netinkami DI atsakymai', () => {
    let server: Server;
    let url: string;
    let token: string;

    before(async () => {
        ({ server, url } = await startServer(seededSystem({ modelClient: new FakeModelClient('{"steps":"ne sąrašas"}') })));
        token = await login(url, 'jonas@vu.lt', 'Studentas123!');
    });
    after(() => stopServer(server));

    it('P2.1 netinkamas DI atsakymas – 502, užduotis nepakito', async () => {
        const before = await api(url, 'GET', '/api/tasks/task-a-1', { token });
        const response = await api(url, 'POST', '/api/tasks/task-a-1/suggest-steps', { token });
        assert.equal(response.status, 502);
        assert.equal(response.body.error.code, 'AI_INVALID_RESPONSE');
        assert.deepEqual((await api(url, 'GET', '/api/tasks/task-a-1', { token })).body, before.body);
    });

    it('P2.2 užduotis be pavadinimo / termino / su neteisinga data neišsaugoma', async () => {
        const countBefore = (await api(url, 'GET', '/api/tasks', { token })).body.tasks.length;
        for (const body of [
            { title: '', dueDate: '2026-10-20' },
            { title: 'Be termino' },
            { title: 'Bloga data', dueDate: '2026-02-30' },
            { title: 'Blogas prioritetas', dueDate: '2026-10-20', priority: 'urgent' },
        ]) {
            assert.equal((await api(url, 'POST', '/api/tasks', { token, body })).status, 400);
        }
        assert.equal((await api(url, 'GET', '/api/tasks', { token })).body.tasks.length, countBefore);
    });

    it('P2.3 po klaidų serveris toliau aptarnauja užklausas', async () => {
        assert.equal((await api(url, 'GET', '/api/health')).status, 200);
    });

    it('P2.4 pažanga apskaičiuojama teisingai (seed: 1 atlikta iš 4 = 25 %)', async () => {
        const list = await api(url, 'GET', '/api/tasks', { token });
        assert.equal(list.body.progress, 25);
    });
});

describe('P3. Duomenų išlikimas ir API be būsenos (stateless)', () => {
    let dir: string;
    before(() => { dir = mkdtempSync(join(tmpdir(), 'studyplanner-')); });
    after(() => rmSync(dir, { recursive: true, force: true }));

    it('P3.1 duomenys išlieka sustabdžius ir vėl paleidus serverį', async () => {
        const dbPath = join(dir, 'restart.db');
        const first = seededSystem({ dbPath });
        const a = await startServer(first);
        const token = await login(a.url, 'jonas@vu.lt', 'Studentas123!');
        const created = await api(a.url, 'POST', '/api/tasks', { token, body: { title: 'Išliekanti', dueDate: '2026-10-20' } });
        await stopServer(a.server);
        first.db.close();

        const second = seededSystem({ dbPath });
        const b = await startServer(second);
        // tas pats žetonas veikia naujame procese – sesija nebuvo saugoma atmintyje
        const found = await api(b.url, 'GET', `/api/tasks/${created.body.id}`, { token });
        assert.equal(found.status, 200);
        assert.equal(found.body.title, 'Išliekanti');
        await stopServer(b.server);
        second.db.close();
    });

    it('P3.2 du API egzemplioriai su ta pačia DB: prisijungus prie vieno, kitas aptarnauja užklausas', async () => {
        const dbPath = join(dir, 'two.db');
        const systemA = seededSystem({ dbPath });
        const systemB = seededSystem({ dbPath });
        const a = await startServer(systemA);
        const b = await startServer(systemB);

        const token = await login(a.url, 'jonas@vu.lt', 'Studentas123!');
        const created = await api(b.url, 'POST', '/api/tasks', { token, body: { title: 'Per B', dueDate: '2026-10-20' } });
        assert.equal(created.status, 201);
        const statusChanged = await api(a.url, 'PATCH', `/api/tasks/${created.body.id}/status`, { token, body: { status: 'done' } });
        assert.equal(statusChanged.body.status, 'done');
        assert.equal((await api(b.url, 'GET', `/api/tasks/${created.body.id}`, { token })).body.status, 'done');

        await stopServer(a.server);
        await stopServer(b.server);
        systemA.db.close();
        systemB.db.close();
    });
});
