// Visa konfigūracija gaunama iš aplinkos kintamųjų (12-factor / cloud-first).
// Kode nėra paslapčių; docker-compose.yml perduoda reikšmes iš .env failo.
export type AiProvider = 'gemini' | 'openai' | 'none';

export interface AppConfig {
    port: number;
    dbPath: string;
    jwtSecret: string;
    tokenTtlSeconds: number;
    timeZone: string;
    seedDemoData: boolean;
    aiProvider: AiProvider;
    aiApiKey: string;
    aiModel: string;
    aiTimeoutMs: number;
    /** Visos DI užklausos (visi bandymai ir laukimai) laiko biudžetas, ms. */
    aiTotalBudgetMs: number;
}

const DEFAULT_MODELS: Record<AiProvider, string> = {
    gemini: 'gemini-2.5-flash',
    openai: 'gpt-4o-mini',
    none: '',
};

// Viešai paskelbtos pavyzdinės reikšmės nėra paslaptys: jas žinant būtų galima
// pasirašyti suklastotą žetoną, todėl jos atmetamos.
const KNOWN_PLACEHOLDER_SECRETS = new Set([
    'pakeiskite-mane-i-ilga-atsitiktini-teksta',
    'vietinis-raktas-1234567890',
]);
const MIN_SECRET_LENGTH = 16;
const MIN_DISTINCT_SECRET_CHARS = 8;

export const JWT_SECRET_HINT =
    'Sugeneruokite atsitiktinį raktą: node -e "console.log(require(\'node:crypto\').randomBytes(32).toString(\'hex\'))"';

export function validateJwtSecret(secret: string): void {
    if (secret.length < MIN_SECRET_LENGTH) {
        throw new Error(`JWT_SECRET turi būti nustatytas ir ne trumpesnis nei ${MIN_SECRET_LENGTH} simbolių. ${JWT_SECRET_HINT}`);
    }
    if (KNOWN_PLACEHOLDER_SECRETS.has(secret.trim().toLowerCase())) {
        throw new Error(`JWT_SECRET negali būti pavyzdinė reikšmė iš dokumentacijos. ${JWT_SECRET_HINT}`);
    }
    if (new Set(secret).size < MIN_DISTINCT_SECRET_CHARS) {
        throw new Error(`JWT_SECRET per lengvai atspėjamas (per mažai skirtingų simbolių). ${JWT_SECRET_HINT}`);
    }
}

// Vienos DI modelio užklausos laiko limitas. Nemokamo plano Gemini modeliai kartais
// atsako per ~60 s ir ilgiau.
export const DEFAULT_AI_TIMEOUT_MS = 120_000;

// Visos DI užklausos biudžetas: visi kvietimai, pakartojimai ir laukimai tarp jų.
// Turi būti mažesnis už nginx suggest-steps limitą (300 s) ir sutapti su sąsajoje
// nurodytu ilgiausiu laukimu (4 min.).
export const AI_TOTAL_BUDGET_MS = 240_000;

export function parseAiTimeoutMs(value: string | undefined): number {
    if (value === undefined || value.trim() === '') return DEFAULT_AI_TIMEOUT_MS;
    const ms = Number(value);
    if (!Number.isInteger(ms) || ms <= 0) {
        throw new Error('AI_TIMEOUT_MS turi būti teigiamas sveikasis skaičius (milisekundės)');
    }
    if (ms > AI_TOTAL_BUDGET_MS) {
        throw new Error(`AI_TIMEOUT_MS negali viršyti visos DI užklausos biudžeto (${AI_TOTAL_BUDGET_MS} ms)`);
    }
    return ms;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
    const jwtSecret = env.JWT_SECRET ?? '';
    validateJwtSecret(jwtSecret);

    const aiApiKey = env.AI_API_KEY ?? '';
    const requestedProvider = (env.AI_PROVIDER ?? 'gemini') as AiProvider;
    if (!['gemini', 'openai', 'none'].includes(requestedProvider)) {
        throw new Error('AI_PROVIDER turi būti gemini, openai arba none');
    }
    const aiProvider: AiProvider = aiApiKey ? requestedProvider : 'none';

    return {
        port: Number(env.PORT ?? 3000),
        dbPath: env.DB_PATH ?? './data/studyplanner.db',
        jwtSecret,
        tokenTtlSeconds: Number(env.TOKEN_TTL_SECONDS ?? 8 * 60 * 60),
        timeZone: env.APP_TIMEZONE ?? 'Europe/Vilnius',
        seedDemoData: (env.SEED_DEMO_DATA ?? 'true') === 'true',
        aiProvider,
        aiApiKey,
        aiModel: env.AI_MODEL || DEFAULT_MODELS[aiProvider],
        aiTimeoutMs: parseAiTimeoutMs(env.AI_TIMEOUT_MS),
        aiTotalBudgetMs: AI_TOTAL_BUDGET_MS,
    };
}
