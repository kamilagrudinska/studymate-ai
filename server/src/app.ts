// REST API. Kiekviena užklausa apdorojama nepriklausomai (stateless):
//  1) naudotojas ir organizacija nustatomi iš Authorization: Bearer žetono;
//  2) duomenys skaitomi iš DB;
//  3) serverio procese tarp užklausų nieko nesaugoma.
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { System } from './bootstrap.ts';
import type { AuthUser } from './domain/types.ts';
import { Router, readJson, sendError, sendJson } from './http/http.ts';
import type { RouteContext } from './http/http.ts';
import { AppError } from './errors.ts';

export function createApp(system: System, options: { logRequests?: boolean } = {}): Server {
    const { authService, taskService, organizationService } = system;
    const router = new Router();

    // Visi apsaugoti maršrutai gauna naudotoją tik iš patikrinto žetono.
    const user = (ctx: RouteContext): AuthUser => authService.authenticate(ctx.req.headers.authorization);

    router
        .add('GET', '/api/health', () => ({ status: 200, body: { status: 'ok' } }))

        .add('POST', '/api/auth/login', async ctx => {
            const body = await readJson(ctx.req);
            return { status: 200, body: authService.login(body.email, body.password) };
        })

        .add('GET', '/api/me', ctx => {
            const actor = user(ctx);
            return { status: 200, body: { ...actor, organization: organizationService.getOrganization(actor) } };
        })

        .add('GET', '/api/organization', ctx => ({
            status: 200, body: organizationService.getOrganization(user(ctx)),
        }))

        .add('PUT', '/api/organization/settings', async ctx => {
            const actor = user(ctx);
            const body = await readJson(ctx.req);
            return { status: 200, body: organizationService.updateSettings(actor, body) };
        })

        .add('GET', '/api/tasks', ctx => ({ status: 200, body: taskService.listTasks(user(ctx)) }))

        .add('POST', '/api/tasks', async ctx => {
            const actor = user(ctx);
            const body = await readJson(ctx.req);
            return { status: 201, body: taskService.createTask(actor, body) };
        })

        .add('GET', '/api/tasks/:id', ctx => ({ status: 200, body: taskService.getTask(user(ctx), ctx.params.id) }))

        .add('PUT', '/api/tasks/:id', async ctx => {
            const actor = user(ctx);
            const body = await readJson(ctx.req);
            return { status: 200, body: taskService.updateTask(actor, ctx.params.id, body) };
        })

        .add('PATCH', '/api/tasks/:id/status', async ctx => {
            const actor = user(ctx);
            const body = await readJson(ctx.req);
            return { status: 200, body: taskService.changeStatus(actor, ctx.params.id, body.status) };
        })

        .add('DELETE', '/api/tasks/:id', ctx => {
            taskService.deleteTask(user(ctx), ctx.params.id);
            return { status: 204, body: null };
        })

        .add('POST', '/api/tasks/:id/suggest-steps', async ctx => {
            const steps = await taskService.suggestSteps(user(ctx), ctx.params.id);
            return { status: 200, body: { steps } };
        })

        .add('PUT', '/api/tasks/:id/steps', async ctx => {
            const actor = user(ctx);
            const body = await readJson(ctx.req);
            return { status: 200, body: taskService.saveSteps(actor, ctx.params.id, body.steps) };
        });

    return createServer(async (req, res) => {
        const started = performance.now();
        const url = new URL(req.url ?? '/', 'http://localhost');
        try {
            const match = router.match(req.method ?? 'GET', url.pathname);
            if (match === null) throw new AppError(404, 'NOT_FOUND', 'Maršrutas nerastas');
            if (match === 'method-not-allowed') throw new AppError(405, 'METHOD_NOT_ALLOWED', 'Metodas neleidžiamas');

            const result = await match.handler({ req, params: match.params });
            sendJson(res, result.status, result.body);
        } catch (error) {
            sendError(res, error);
        } finally {
            if (options.logRequests) {
                const ms = (performance.now() - started).toFixed(1);
                console.log(`[api] ${req.method} ${url.pathname} -> ${res.statusCode} (${ms} ms, pid ${process.pid})`);
            }
        }
    });
}
