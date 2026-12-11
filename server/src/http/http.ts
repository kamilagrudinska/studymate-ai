// Pagalbinės HTTP funkcijos: JSON skaitymas/siuntimas ir paprastas maršrutizatorius.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AppError, ValidationError } from '../errors.ts';

const MAX_BODY_BYTES = 100 * 1024;

export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > MAX_BODY_BYTES) throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Užklausa per didelė');
        chunks.push(chunk as Buffer);
    }
    if (chunks.length === 0) return {};

    try {
        const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (typeof data !== 'object' || data === null || Array.isArray(data)) {
            throw new Error('not an object');
        }
        return data as Record<string, unknown>;
    } catch {
        throw new ValidationError('Užklausos kūnas turi būti JSON objektas');
    }
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
    const payload = status === 204 ? '' : JSON.stringify(body);
    res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
    });
    res.end(payload);
}

export function sendError(res: ServerResponse, error: unknown): void {
    if (error instanceof AppError) {
        sendJson(res, error.status, { error: { code: error.code, message: error.message } });
        return;
    }
    console.error('[api] netikėta klaida', error);
    sendJson(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Serverio klaida' } });
}

// ---- Maršrutizatorius ----
export interface RouteContext {
    req: IncomingMessage;
    params: Record<string, string>;
}

export type RouteHandler = (ctx: RouteContext) => Promise<{ status: number; body: unknown }> | { status: number; body: unknown };

interface Route {
    method: string;
    pattern: RegExp;
    keys: string[];
    handler: RouteHandler;
}

export class Router {
    private readonly routes: Route[] = [];

    add(method: string, path: string, handler: RouteHandler): this {
        const keys: string[] = [];
        const source = path.replace(/:(\w+)/g, (_, key: string) => {
            keys.push(key);
            return '([^/]+)';
        });
        this.routes.push({ method, pattern: new RegExp(`^${source}$`), keys, handler });
        return this;
    }

    match(method: string, pathname: string): { handler: RouteHandler; params: Record<string, string> } | 'method-not-allowed' | null {
        let pathMatched = false;
        for (const route of this.routes) {
            const match = route.pattern.exec(pathname);
            if (!match) continue;
            pathMatched = true;
            if (route.method !== method) continue;
            const params: Record<string, string> = {};
            route.keys.forEach((key, index) => {
                params[key] = decodeURIComponent(match[index + 1]);
            });
            return { handler: route.handler, params };
        }
        return pathMatched ? 'method-not-allowed' : null;
    }
}
