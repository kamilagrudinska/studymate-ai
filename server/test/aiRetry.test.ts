// DI paslaugos laikinų klaidų pakartojimas, laiko biudžetas ir saugus registravimas.
// Naudojamas netikras laikrodis ir netikras „sleep“, todėl testai trunka milisekundes,
// o tikrinami tie patys sprendimai, kuriuos sistema priima su tikru Gemini.
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CompletionOptions, LanguageModelClient } from '../src/ai/StepSuggester.ts';
import { ModelStepSuggester, buildPrompt, retryDelayMs, DEFAULT_SUGGESTER_OPTIONS } from '../src/ai/ModelStepSuggester.ts';
import type { SuggesterOptions } from '../src/ai/ModelStepSuggester.ts';
import { GeminiClient, OpenAiClient } from '../src/ai/modelClients.ts';
import { describeProviderError, parseRetryAfterMs, redactSecrets } from '../src/ai/safeLog.ts';
import { AiInvalidResponseError, AiServiceError } from '../src/errors.ts';
import { createSystem } from '../src/bootstrap.ts';
import { JONAS, TODAY, VALID_AI_RESPONSE, testConfig } from './helpers.ts';

const request = { title: 'Pasiruošti Java egzaminui', description: 'OOP ir kolekcijos', dueDate: '2026-10-20' };

const transient = (status: number, retryAfterMs: number | null = null) =>
    new AiServiceError(`DI paslauga grąžino klaidą (HTTP ${status})`, { upstreamStatus: status, transient: true, retryAfterMs, detail: 'UNAVAILABLE: The model is overloaded.' });
const permanent = (status: number) =>
    new AiServiceError(`DI paslauga grąžino klaidą (HTTP ${status})`, { upstreamStatus: status, transient: false });

type Step = string | Error | ((options: CompletionOptions) => string);

// Netikras modelis su netikru laikrodžiu: kiekvienas kvietimas „užtrunka“ durationMs
// (bet ne ilgiau nei jam leistas timeoutMs), sleep tik pastumia laikrodį.
class ScriptedClient implements LanguageModelClient {
    readonly name = 'fake';
    readonly model = 'fake-model';
    calls: CompletionOptions[] = [];
    private readonly steps: Step[];
    private readonly clock: { now: number };
    private readonly durationMs: number;

    constructor(clock: { now: number }, durationMs: number, ...steps: Step[]) {
        this.clock = clock;
        this.durationMs = durationMs;
        this.steps = steps;
    }

    async complete(_prompt: string, options: CompletionOptions = {}): Promise<string> {
        const step = this.steps[Math.min(this.calls.length, this.steps.length - 1)];
        this.calls.push(options);
        this.clock.now += Math.min(this.durationMs, options.timeoutMs ?? Infinity);
        if (step instanceof Error) throw step;
        return typeof step === 'function' ? step(options) : step;
    }
}

function setup(durationMs: number, steps: Step[], overrides: Partial<SuggesterOptions> = {}) {
    const clock = { now: 0 };
    const sleeps: number[] = [];
    const logs: string[] = [];
    const client = new ScriptedClient(clock, durationMs, ...steps);
    const suggester = new ModelStepSuggester(client, {
        now: () => clock.now,
        sleep: async ms => { sleeps.push(ms); clock.now += ms; },
        random: () => 1, // be atsitiktinumo: laukimas = 2^n × bazė
        ...overrides,
    }, message => logs.push(message));
    return { clock, sleeps, logs, client, suggester };
}

describe('Laikinų DI klaidų pakartojimas', () => {
    for (const status of [429, 500, 502, 503, 504]) {
        it(`HTTP ${status} kartojamas, ir antras bandymas grąžina žingsnius`, async () => {
            const { client, suggester, sleeps } = setup(900, [transient(status), VALID_AI_RESPONSE]);
            assert.equal((await suggester.suggestSteps(request)).length, 3);
            assert.equal(client.calls.length, 2);
            assert.deepEqual(sleeps, [2000]);
        });
    }

    it('tinklo klaida (be HTTP atsakymo) taip pat kartojama', async () => {
        const network = new AiServiceError('DI paslauga nepasiekiama arba neatsakė laiku', { upstreamStatus: null, transient: true });
        const { client, suggester } = setup(100, [network, VALID_AI_RESPONSE]);
        assert.equal((await suggester.suggestSteps(request)).length, 3);
        assert.equal(client.calls.length, 2);
    });

    it('kartojama ribotai: daugiausia 2 kartus su didėjančiu laukimu (2 s, 4 s), tada 503', async () => {
        const { client, suggester, sleeps } = setup(900, [transient(503)]);
        await assert.rejects(suggester.suggestSteps(request), (e: any) => e.status === 503 && /HTTP 503/.test(e.message));
        assert.equal(client.calls.length, 3);
        assert.deepEqual(sleeps, [2000, 4000]);
    });

    it('atsitiktinumas sumažina laukimą iki 50–100 % (kad daug klientų nekartotų vienu metu)', () => {
        const options = { ...DEFAULT_SUGGESTER_OPTIONS, random: () => 0 };
        assert.equal(retryDelayMs(transient(503), 0, options), 1000);
        assert.equal(retryDelayMs(transient(503), 1, options), 2000);
        assert.equal(retryDelayMs(transient(503), 10, { ...options, random: () => 1 }), DEFAULT_SUGGESTER_OPTIONS.maxDelayMs);
    });

    it('Retry-After paisoma: laukiama tiek, kiek nurodė tiekėjas', async () => {
        const { suggester, sleeps } = setup(500, [transient(429, 7000), VALID_AI_RESPONSE]);
        await suggester.suggestSteps(request);
        assert.deepEqual(sleeps, [7000]);
    });

    it('per ilgas Retry-After (> 30 s, pvz., baigta dienos kvota) – nekartojama, 503 iškart', async () => {
        const { client, suggester, sleeps, logs } = setup(500, [transient(429, 3_600_000), VALID_AI_RESPONSE]);
        await assert.rejects(suggester.suggestSteps(request), (e: any) => e.status === 503);
        assert.equal(client.calls.length, 1);
        assert.deepEqual(sleeps, []);
        assert.match(logs.join('\n'), /Retry-After 3600000 ms viršija/);
    });

    for (const status of [400, 401, 403, 404]) {
        it(`nuolatinė klaida HTTP ${status} (raktas, konfigūracija) nekartojama`, async () => {
            const { client, suggester, sleeps } = setup(300, [permanent(status), VALID_AI_RESPONSE]);
            await assert.rejects(suggester.suggestSteps(request), (e: any) => e.status === 503 && e.message.includes(`HTTP ${status}`));
            assert.equal(client.calls.length, 1);
            assert.deepEqual(sleeps, []);
        });
    }

    it('viršytas laiko limitas nekartojamas (jau išnaudota didžioji biudžeto dalis)', async () => {
        const timeout = new AiServiceError('DI paslauga nepasiekiama arba neatsakė laiku', { upstreamStatus: null, transient: false, detail: 'laiko limitas 120000 ms' });
        const { client, suggester } = setup(120_000, [timeout, VALID_AI_RESPONSE]);
        await assert.rejects(suggester.suggestSteps(request), (e: any) => e.status === 503);
        assert.equal(client.calls.length, 1);
    });

    it('netinkamas atsakymas (502) vis dar kartojamas 1 kartą, laikina klaida – atskirai', async () => {
        const { client, suggester } = setup(1000, ['ne JSON', transient(503), VALID_AI_RESPONSE]);
        assert.equal((await suggester.suggestSteps(request)).length, 3);
        assert.equal(client.calls.length, 3);
    });
});

describe('Bendras DI užklausos laiko biudžetas', () => {
    it('kiekvienas kvietimas gauna min(AI_TIMEOUT_MS, likęs biudžetas)', async () => {
        const { client, suggester } = setup(150_000, ['ne JSON', VALID_AI_RESPONSE]);
        await suggester.suggestSteps(request);
        assert.equal(client.calls[0].timeoutMs, 120_000); // 1 kvietimas: pilnas limitas
        assert.equal(client.calls[1].timeoutMs, 120_000); // likę 240 − 120 = 120 s
    });

    it('lėtas modelis + klaidos: visa užklausa neviršija 240 s biudžeto (nginx laukia 300 s)', async () => {
        // Blogiausias atvejis: modelis visada „kabo“ iki limito, o tada grąžina laikiną klaidą.
        for (const duration of [1_000, 30_000, 65_000, 110_000, 119_000, 120_000, 200_000]) {
            const { clock, suggester } = setup(duration, [transient(503)]);
            await assert.rejects(suggester.suggestSteps(request));
            assert.ok(clock.now <= DEFAULT_SUGGESTER_OPTIONS.totalBudgetMs, `${duration} ms kvietimai: ${clock.now} ms > biudžetas`);
        }
        for (const duration of [1_000, 65_000, 120_000]) {
            const { clock, suggester } = setup(duration, ['ne JSON']);
            await assert.rejects(suggester.suggestSteps(request), (e: any) => e.status === 502);
            assert.ok(clock.now <= DEFAULT_SUGGESTER_OPTIONS.totalBudgetMs);
        }
    });

    it('jei laukimas nebetelpa į biudžetą – nekartojama ir grąžinama 503', async () => {
        const { client, suggester, logs } = setup(235_000, [transient(503), VALID_AI_RESPONSE], { callTimeoutMs: 240_000 });
        await assert.rejects(suggester.suggestSteps(request), (e: any) => e.status === 503);
        assert.equal(client.calls.length, 1);
        assert.match(logs.join('\n'), /nepakanka laiko biudžeto/);
    });

    it('pakartotinis bandymas po netinkamo atsakymo praleidžiamas, jei liko per mažai laiko', async () => {
        const { client, suggester } = setup(235_000, ['ne JSON', VALID_AI_RESPONSE], { callTimeoutMs: 240_000 });
        await assert.rejects(suggester.suggestSteps(request), (e: any) => e instanceof AiInvalidResponseError);
        assert.equal(client.calls.length, 1);
    });
});

describe('Pakartojimas per pagrindinį modulį (bootstrap su konfigūracija)', () => {
    it('Gemini 503, tada sėkmė -> naudotojas gauna žingsnius, užduotis nepakeičiama', async () => {
        const clock = { now: 0 };
        const client = new ScriptedClient(clock, 900, transient(503), VALID_AI_RESPONSE);
        const system = createSystem(testConfig(), {
            clock: { today: () => TODAY },
            modelClient: client,
            log: () => {},
            suggesterOptions: { sleep: async () => {}, now: () => clock.now },
        });
        const steps = await system.taskService.suggestSteps(JONAS, 'task-a-2');
        assert.equal(steps.length, 3);
        assert.equal(client.calls.length, 2);
        assert.deepEqual(system.taskService.getTask(JONAS, 'task-a-2').steps, []);
    });
});

describe('Gemini / OpenAI klaidų klasifikavimas ir saugus registravimas', () => {
    const realFetch = globalThis.fetch;
    afterEach(() => { globalThis.fetch = realFetch; });
    const SECRET = 'AIzaSyD-TEST-0123456789abcdefghijklmnopq';

    // Niekada neatsakantis tiekėjas. Laikmatis laiko įvykių ciklą gyvą, kol nutraukia AbortSignal.
    function mockHangingFetch() {
        globalThis.fetch = ((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
            const keepAlive = setTimeout(() => {}, 10_000);
            init.signal?.addEventListener('abort', () => {
                clearTimeout(keepAlive);
                reject(init.signal?.reason);
            });
        })) as typeof fetch;
    }

    function mockError(status: number, body: string, headers: Record<string, string> = {}) {
        globalThis.fetch = (async () => new Response(body, { status, headers })) as typeof fetch;
    }

    it('Gemini 503 -> laikina klaida su tiekėjo kodu ir pranešimu', async () => {
        mockError(503, JSON.stringify({ error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } }));
        const client = new GeminiClient({ apiKey: SECRET, model: 'gemini-flash-latest', timeoutMs: 1000 });
        await assert.rejects(client.complete('x'), (e: any) => {
            assert.ok(e instanceof AiServiceError);
            assert.equal(e.status, 503); // naudotojui – įprasta 503 klaida
            assert.equal(e.upstreamStatus, 503);
            assert.equal(e.transient, true);
            assert.equal(e.detail, 'UNAVAILABLE: The model is overloaded. Please try again later.');
            return true;
        });
    });

    it('Gemini 429 su RetryInfo ir Retry-After -> laukimo trukmė perskaitoma', async () => {
        mockError(429, JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12s' }] } }));
        await assert.rejects(new GeminiClient({ apiKey: SECRET, model: 'm', timeoutMs: 1000 }).complete('x'), (e: any) => e.transient && e.retryAfterMs === 12_000);
        mockError(429, '{}', { 'retry-after': '3' });
        await assert.rejects(new OpenAiClient({ apiKey: 'sk-test', model: 'm', timeoutMs: 1000 }).complete('x'), (e: any) => e.transient && e.retryAfterMs === 3000);
    });

    it('400 / 401 / 403 / 404 -> nuolatinė klaida (nekartojama)', async () => {
        for (const status of [400, 401, 403, 404]) {
            mockError(status, '{"error":{"status":"PERMISSION_DENIED","message":"denied"}}');
            await assert.rejects(new GeminiClient({ apiKey: SECRET, model: 'm', timeoutMs: 1000 }).complete('x'), (e: any) => e.transient === false && e.upstreamStatus === status);
        }
    });

    it('laiko limitas -> nekartojama; tinklo klaida -> kartojama', async () => {
        mockHangingFetch();
        await assert.rejects(new GeminiClient({ apiKey: SECRET, model: 'm', timeoutMs: 20 }).complete('x'), (e: any) => e.transient === false && /laiko limitas 20 ms/.test(e.detail));
        globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
        await assert.rejects(new GeminiClient({ apiKey: SECRET, model: 'm', timeoutMs: 1000 }).complete('x'), (e: any) => e.transient === true);
    });

    it('per kvietimą perduotas laiko limitas turi pirmenybę prieš numatytąjį', async () => {
        mockHangingFetch();
        const started = Date.now();
        await assert.rejects(new GeminiClient({ apiKey: SECRET, model: 'm', timeoutMs: 60_000 }).complete('x', { timeoutMs: 20 }));
        assert.ok(Date.now() - started < 5_000);
    });

    it('API raktas nepatenka į žurnalą, net jei tiekėjas jį grąžina klaidos tekste', async () => {
        mockError(400, JSON.stringify({ error: { status: 'INVALID_ARGUMENT', message: `API key not valid: ${SECRET}. Bearer ${SECRET} https://x?key=${SECRET}` } }));
        const logs: string[] = [];
        const client = new GeminiClient({ apiKey: SECRET, model: 'gemini-flash-latest', timeoutMs: 1000 });
        const suggester = new ModelStepSuggester(client, { sleep: async () => {} }, message => logs.push(message));
        await assert.rejects(suggester.suggestSteps(request), (e: any) => {
            assert.doesNotMatch(e.message, /AIza/);
            return true;
        });
        const log = logs.join('\n');
        assert.match(log, /gemini\/gemini-flash-latest: kvietimas 1 nepavyko po \d+ ms – HTTP 400 \(INVALID_ARGUMENT: API key not valid/);
        assert.match(log, /nekartojama \(nuolatinė klaida\)/);
        assert.ok(!log.includes(SECRET), log);
        assert.doesNotMatch(log, /AIza/);
    });
});

describe('Saugaus registravimo pagalbinės funkcijos', () => {
    it('redactSecrets paslepia žinomą raktą, Google / OpenAI raktų formas, Bearer ir ?key=', () => {
        const text = 'a my-secret-value b AIzaSyABCDEFGHIJKLMNOPQRSTUVWX c sk-proj-ABCDEFGHIJKLMNOP1234 d Bearer abc.def e https://h/p?key=zzz&x=1';
        const result = redactSecrets(text, ['my-secret-value']);
        for (const leaked of ['my-secret-value', 'AIzaSy', 'sk-proj', 'abc.def', 'zzz']) assert.ok(!result.includes(leaked), `${leaked}: ${result}`);
        assert.match(result, /\?key=\[paslėpta\]&x=1/);
    });

    it('ilgas tekstas sutrumpinamas, tarpai suglaudinami', () => {
        assert.ok(redactSecrets('x'.repeat(1000)).length <= 301);
        assert.equal(redactSecrets('a\n\n  b'), 'a b');
    });

    it('describeProviderError: JSON klaida -> „KODAS: pranešimas“; ne JSON -> teksto pradžia', () => {
        assert.equal(describeProviderError('{"error":{"code":503,"status":"UNAVAILABLE","message":"overloaded"}}'), 'UNAVAILABLE: overloaded');
        assert.equal(describeProviderError('<html>Bad Gateway</html>'), '<html>Bad Gateway</html>');
    });

    it('parseRetryAfterMs: sekundės, HTTP data, Gemini retryDelay', () => {
        assert.equal(parseRetryAfterMs('5', ''), 5000);
        assert.equal(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:10 GMT', '', Date.parse('Wed, 21 Oct 2026 07:28:00 GMT')), 10_000);
        assert.equal(parseRetryAfterMs(null, '{"retryDelay": "1.5s"}'), 1500);
        assert.equal(parseRetryAfterMs(null, '{}'), null);
    });
});

describe('DI užklausa (prompt) pagal K1–K5', () => {
    const prompt = buildPrompt({ ...request, today: '2026-10-14' });

    it('aiškiai nurodo, kad joks žingsnis negali viršyti 60 % bendros trukmės, ir liepia skaidyti', () => {
        assert.match(prompt, /Joks veiksmas negali sudaryti daugiau kaip 60 % bendros visų veiksmų trukmės/);
        assert.match(prompt, /suskaidyk ją į kelis mažesnius veiksmus/);
        assert.match(prompt, /didžiausio veiksmo trukmė ≤ 0.6 × visų trukmių suma/);
    });

    it('skaidant prašo skirtingo turinio, kad dalys nebūtų beveik vienodos (K4)', () => {
        assert.match(prompt, /įvardyk skirtingą jos turinį, o ne tik numerį/);
        assert.match(prompt, /nėra beveik vienodi/);
    });

    it('nurodo aktualumą, aprėptį ir konkretumą (K2–K4) bei formatą (K1)', () => {
        assert.match(prompt, /3–8 konkrečius, nesikartojančius veiksmus/);
        assert.match(prompt, /vartok užduoties pavadinimo ir aprašymo žodžius/);
        assert.match(prompt, /apima visas aprašyme paminėtas temas/);
        assert.match(prompt, /bent du prasminiai žodžiai/);
        assert.match(prompt, /\{"steps":\[\{"title":"veiksmo aprašymas","hours":1.5\}\]\}/);
    });

    it('bendra trukmė apribota pagal terminą (≤ 8 val./d.) ir 60 val. (K5)', () => {
        assert.match(prompt, /nuo 1 iki 48 val\. \(iki termino liko 6 d\./); // 6 d. × 8 val.
        assert.match(buildPrompt({ ...request, dueDate: '2026-12-31', today: '2026-10-14' }), /nuo 1 iki 60 val\./);
        assert.match(buildPrompt({ ...request, dueDate: '2026-10-14', today: '2026-10-14' }), /nuo 1 iki 8 val\. \(iki termino liko 1 d\./);
        assert.match(buildPrompt(request), /nuo 1 iki 60 val\.$/m); // be šiandienos datos
    });
});
