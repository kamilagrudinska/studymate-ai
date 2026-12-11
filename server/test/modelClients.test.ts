// DI paslaugų adapterių testai: imituojamas fetch, todėl tikras raktas nereikalingas.
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GeminiClient, OpenAiClient } from '../src/ai/modelClients.ts';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function mockFetch(status: number, body: unknown, capture?: (url: string, init: RequestInit) => void) {
    globalThis.fetch = (async (url: string, init: RequestInit) => {
        capture?.(String(url), init);
        return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
    }) as typeof fetch;
}

const options = { apiKey: 'test-key', model: 'test-model', timeoutMs: 1000 };

describe('GeminiClient', () => {
    it('siunčia raktą antraštėje ir grąžina modelio tekstą', async () => {
        let seen: { url: string; init: RequestInit } | undefined;
        mockFetch(200, { candidates: [{ content: { parts: [{ text: '{"steps":[]}' }] } }] }, (url, init) => { seen = { url, init }; });
        assert.equal(await new GeminiClient(options).complete('labas'), '{"steps":[]}');
        assert.match(seen!.url, /models\/test-model:generateContent$/);
        assert.equal((seen!.init.headers as Record<string, string>)['x-goog-api-key'], 'test-key');
        assert.doesNotMatch(seen!.url, /test-key/); // raktas neperduodamas URL adrese, todėl nepatenka į žurnalus
    });

    it('HTTP 429 / 500 -> 503 AI_UNAVAILABLE', async () => {
        mockFetch(429, { error: 'quota' });
        await assert.rejects(new GeminiClient(options).complete('x'), (e: any) => e.status === 503 && /HTTP 429/.test(e.message));
    });

    it('tuščias atsakymas -> 502', async () => {
        mockFetch(200, { candidates: [] });
        await assert.rejects(new GeminiClient(options).complete('x'), (e: any) => e.status === 502);
    });

    it('tinklo klaida -> 503', async () => {
        globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
        await assert.rejects(new GeminiClient(options).complete('x'), (e: any) => e.status === 503);
    });
});

// Imituojamas lėtas modelis: atsako po delayMs, bet gerbia AbortSignal (kaip tikras fetch).
function mockSlowFetch(delayMs: number, body: unknown) {
    globalThis.fetch = ((_url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response(JSON.stringify(body))), delayMs);
        init.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(init.signal?.reason);
        });
    })) as typeof fetch;
}

describe('DI užklausos laiko limitas', () => {
    const okBody = { candidates: [{ content: { parts: [{ text: '{"steps":[]}' }] } }] };

    it('lėtas, bet limito neviršijantis atsakymas priimamas', async () => {
        mockSlowFetch(150, okBody);
        const client = new GeminiClient({ ...options, timeoutMs: 1000 });
        assert.equal(await client.complete('x'), '{"steps":[]}');
    });

    it('viršijus limitą užklausa nutraukiama -> 503 su pranešimu apie laiką', async () => {
        mockSlowFetch(1000, okBody);
        const client = new GeminiClient({ ...options, timeoutMs: 50 });
        await assert.rejects(client.complete('x'), (e: any) => e.status === 503 && /neatsakė laiku/.test(e.message));
    });
});

describe('OpenAiClient', () => {
    it('naudoja Bearer raktą ir JSON režimą', async () => {
        let body: any;
        let headers: Record<string, string> = {};
        mockFetch(200, { choices: [{ message: { content: '{"steps":[]}' } }] }, (_, init) => {
            body = JSON.parse(String(init.body));
            headers = init.headers as Record<string, string>;
        });
        assert.equal(await new OpenAiClient(options).complete('labas'), '{"steps":[]}');
        assert.equal(headers.authorization, 'Bearer test-key');
        assert.deepEqual(body.response_format, { type: 'json_object' });
        assert.equal(body.model, 'test-model');
    });

    it('atsakymas ne JSON -> 502', async () => {
        mockFetch(200, '<html>klaida</html>');
        await assert.rejects(new OpenAiClient(options).complete('x'), (e: any) => e.status === 502);
    });
});
