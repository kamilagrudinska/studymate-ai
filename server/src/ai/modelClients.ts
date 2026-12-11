// Konkretūs DI paslaugų klientai (Adapter šablonas): kiekvienas paverčia
// savo API formatą į bendrą LanguageModelClient.complete(prompt) -> string.
// Naudojamas Node.js įtaisytas fetch, todėl SDK bibliotekų nereikia.
import type { CompletionOptions, LanguageModelClient } from './StepSuggester.ts';
import { AiInvalidResponseError, AiServiceError } from '../errors.ts';
import { describeProviderError, parseRetryAfterMs } from './safeLog.ts';

export interface ModelClientOptions {
    apiKey: string;
    model: string;
    timeoutMs: number;
}

// Laikinos tiekėjo klaidos: verta kartoti po trumpo laukimo.
// 400 (bloga užklausa), 401/403 (raktas), 404 (modelis) – nuolatinės, nekartojamos.
export const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);

const MAX_ERROR_BODY_CHARS = 4000;

async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number, apiKey: string): Promise<unknown> {
    let response: Response;
    try {
        response = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...headers },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === 'TimeoutError';
        throw new AiServiceError('DI paslauga nepasiekiama arba neatsakė laiku', {
            upstreamStatus: null,
            // Laiko limitas nekartojamas: jis jau išnaudojo didžiąją laiko biudžeto dalį.
            transient: !timedOut,
            detail: timedOut ? `laiko limitas ${timeoutMs} ms` : `tinklo klaida: ${error instanceof Error ? error.name : 'nežinoma'}`,
        });
    }
    if (!response.ok) {
        const text = (await response.text().catch(() => '')).slice(0, MAX_ERROR_BODY_CHARS);
        throw new AiServiceError(`DI paslauga grąžino klaidą (HTTP ${response.status})`, {
            upstreamStatus: response.status,
            transient: TRANSIENT_HTTP_STATUSES.has(response.status),
            retryAfterMs: parseRetryAfterMs(response.headers.get('retry-after'), text),
            detail: describeProviderError(text, [apiKey]),
        });
    }
    try {
        return await response.json();
    } catch {
        throw new AiInvalidResponseError('DI paslaugos atsakymas nėra JSON');
    }
}

export class GeminiClient implements LanguageModelClient {
    readonly name = 'gemini';
    readonly model: string;
    private readonly options: ModelClientOptions;

    constructor(options: ModelClientOptions) {
        this.options = options;
        this.model = options.model;
    }

    async complete(prompt: string, completion: CompletionOptions = {}): Promise<string> {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.options.model)}:generateContent`;
        const data = await postJson(
            url,
            { 'x-goog-api-key': this.options.apiKey },
            {
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
            },
            completion.timeoutMs ?? this.options.timeoutMs,
            this.options.apiKey,
        ) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };

        const text = data.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('');
        if (!text) throw new AiInvalidResponseError('DI paslauga grąžino tuščią atsakymą');
        return text;
    }
}

export class OpenAiClient implements LanguageModelClient {
    readonly name = 'openai';
    readonly model: string;
    private readonly options: ModelClientOptions;

    constructor(options: ModelClientOptions) {
        this.options = options;
        this.model = options.model;
    }

    async complete(prompt: string, completion: CompletionOptions = {}): Promise<string> {
        const data = await postJson(
            'https://api.openai.com/v1/chat/completions',
            { authorization: `Bearer ${this.options.apiKey}` },
            {
                model: this.options.model,
                temperature: 0.3,
                response_format: { type: 'json_object' },
                messages: [{ role: 'user', content: prompt }],
            },
            completion.timeoutMs ?? this.options.timeoutMs,
            this.options.apiKey,
        ) as { choices?: { message?: { content?: string } }[] };

        const text = data.choices?.[0]?.message?.content;
        if (!text) throw new AiInvalidResponseError('DI paslauga grąžino tuščią atsakymą');
        return text;
    }
}
