// Saugus DI klaidų registravimas: į žurnalą niekada nepatenka API raktas.
// Raktas siunčiamas tik antraštėje (ne URL), antraštės neregistruojamos, o tiekėjo
// klaidos tekstas prieš registruojant išvalomas nuo bet ko, kas panašu į raktą.
const SECRET_PATTERNS: RegExp[] = [
    /AIza[0-9A-Za-z_-]{20,}/g, // Google API raktai
    /sk-[0-9A-Za-z_-]{16,}/g, // OpenAI raktai
    /Bearer\s+[^\s"',]+/gi,
    /([?&](?:key|api_key|apikey)=)[^&\s"']+/gi,
];
const MAX_DETAIL_LENGTH = 300;

export function redactSecrets(text: string, secrets: string[] = []): string {
    let result = text;
    for (const secret of secrets) {
        if (secret && secret.length >= 8) result = result.split(secret).join('[paslėpta]');
    }
    for (const pattern of SECRET_PATTERNS) {
        result = result.replace(pattern, (match, prefix?: string) =>
            typeof prefix === 'string' && match.startsWith(prefix) ? `${prefix}[paslėpta]` : '[paslėpta]');
    }
    result = result.replace(/\s+/g, ' ').trim();
    return result.length > MAX_DETAIL_LENGTH ? `${result.slice(0, MAX_DETAIL_LENGTH)}…` : result;
}

// Iš tiekėjo klaidos kūno ištraukia kodą ir pranešimą. Gemini ir OpenAI abu naudoja
// formatą {"error": {"code"|"status"|"type", "message"}}; kitu atveju – pradžia teksto.
export function describeProviderError(body: string, secrets: string[] = []): string {
    try {
        const error = (JSON.parse(body) as { error?: { status?: unknown; code?: unknown; type?: unknown; message?: unknown } }).error;
        if (error) {
            const code = [error.status, error.type, error.code].find(value => typeof value === 'string' && value) as string | undefined;
            const message = typeof error.message === 'string' ? error.message : '';
            return redactSecrets([code, message].filter(Boolean).join(': '), secrets);
        }
    } catch {
        // ne JSON – registruojama teksto pradžia
    }
    return redactSecrets(body, secrets);
}

// Retry-After antraštė: sekundės arba HTTP data. Gemini dar nurodo RetryInfo.retryDelay ("37s").
export function parseRetryAfterMs(header: string | null, body: string, nowMs = Date.now()): number | null {
    if (header) {
        const seconds = Number(header.trim());
        if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
        const date = Date.parse(header);
        if (Number.isFinite(date)) return Math.max(0, date - nowMs);
    }
    const match = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body);
    return match ? Math.round(Number(match[1]) * 1000) : null;
}
