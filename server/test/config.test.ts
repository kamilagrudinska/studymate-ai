// Konfigūracijos testai: JWT_SECRET neturi numatytosios reikšmės, o žinomi,
// trumpi ar lengvai atspėjami raktai atmetami dar prieš paleidžiant serverį.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AI_TOTAL_BUDGET_MS, DEFAULT_AI_TIMEOUT_MS, loadConfig, parseAiTimeoutMs, validateJwtSecret } from '../src/config.ts';
import { DEFAULT_SUGGESTER_OPTIONS } from '../src/ai/ModelStepSuggester.ts';

const STRONG_SECRET = '9f2c4e1a7b3d8065c1e2f4a6b8d0c3e5f7a9b1d3e5f7091b2c3d4e5f6a7b8c9d';

describe('JWT_SECRET konfigūracija', () => {
    it('be JWT_SECRET serveris nepasileidžia', () => {
        assert.throws(() => loadConfig({}), /JWT_SECRET turi būti nustatytas/);
        assert.throws(() => loadConfig({ JWT_SECRET: '' }), /JWT_SECRET turi būti nustatytas/);
    });

    it('trumpesnis nei 16 simbolių raktas atmetamas', () => {
        assert.throws(() => validateJwtSecret('a1b2c3d4e5f6g7h'), /ne trumpesnis nei 16/);
        assert.doesNotThrow(() => validateJwtSecret('a1b2c3d4e5f6g7h8'));
    });

    it('viešai žinomos pavyzdinės reikšmės atmetamos (ir kitokiu raidžių dydžiu)', () => {
        for (const secret of ['pakeiskite-mane-i-ilga-atsitiktini-teksta', 'vietinis-raktas-1234567890', ' Vietinis-Raktas-1234567890 ']) {
            assert.throws(() => validateJwtSecret(secret), /pavyzdinė reikšmė/, secret);
        }
    });

    it('raktas iš kelių pasikartojančių simbolių atmetamas', () => {
        assert.throws(() => validateJwtSecret('a'.repeat(32)), /per lengvai atspėjamas/);
        assert.throws(() => validateJwtSecret('abababababababababab'), /per lengvai atspėjamas/);
    });

    it('klaidos pranešimas nurodo, kaip sugeneruoti raktą', () => {
        assert.throws(() => validateJwtSecret('trumpas'), /randomBytes\(32\)/);
    });

    it('atsitiktinis raktas priimamas ir perduodamas konfigūracijai', () => {
        const config = loadConfig({ JWT_SECRET: STRONG_SECRET });
        assert.equal(config.jwtSecret, STRONG_SECRET);
    });

    it('.env.example neturi JWT_SECRET reikšmės, todėl jo nepakeitus serveris nepasileidžia', () => {
        const example = readFileSync(fileURLToPath(new URL('../../.env.example', import.meta.url)), 'utf8');
        const line = example.split(/\r?\n/).find(row => row.startsWith('JWT_SECRET='));
        assert.equal(line, 'JWT_SECRET=');
    });
});

const readRepoFile = (path: string) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

describe('DI užklausos laiko limitas (AI_TIMEOUT_MS)', () => {
    it('numatytasis limitas – 120 s (lėti nemokamo plano modeliai atsako per ~65 s)', () => {
        assert.equal(DEFAULT_AI_TIMEOUT_MS, 120_000);
        assert.equal(loadConfig({ JWT_SECRET: STRONG_SECRET }).aiTimeoutMs, 120_000);
        assert.equal(loadConfig({ JWT_SECRET: STRONG_SECRET, AI_TIMEOUT_MS: '' }).aiTimeoutMs, 120_000);
    });

    it('limitą galima pakeisti aplinkos kintamuoju', () => {
        assert.equal(loadConfig({ JWT_SECRET: STRONG_SECRET, AI_TIMEOUT_MS: '90000' }).aiTimeoutMs, 90_000);
    });

    it('netinkama reikšmė atmetama paleidžiant, o ne tyliai virsta NaN', () => {
        for (const value of ['abc', '0', '-5', '1.5']) {
            assert.throws(() => parseAiTimeoutMs(value), /AI_TIMEOUT_MS/, value);
        }
    });

    it('docker-compose.yml numatytoji reikšmė sutampa su serverio numatytąja', () => {
        const match = /AI_TIMEOUT_MS:\s*\$\{AI_TIMEOUT_MS:-(\d+)\}/.exec(readRepoFile('docker-compose.yml'));
        assert.ok(match, 'docker-compose.yml turi perduoti AI_TIMEOUT_MS');
        assert.equal(Number(match[1]), DEFAULT_AI_TIMEOUT_MS);
    });

    it('AI_TIMEOUT_MS negali viršyti visos užklausos biudžeto (240 s)', () => {
        assert.equal(parseAiTimeoutMs(String(AI_TOTAL_BUDGET_MS)), AI_TOTAL_BUDGET_MS);
        assert.throws(() => parseAiTimeoutMs(String(AI_TOTAL_BUDGET_MS + 1)), /negali viršyti/);
        assert.equal(loadConfig({ JWT_SECRET: STRONG_SECRET }).aiTotalBudgetMs, AI_TOTAL_BUDGET_MS);
        assert.equal(DEFAULT_SUGGESTER_OPTIONS.totalBudgetMs, AI_TOTAL_BUDGET_MS);
        assert.equal(DEFAULT_SUGGESTER_OPTIONS.callTimeoutMs, DEFAULT_AI_TIMEOUT_MS);
    });

    it('sąsajos laukimo pranešimas atitinka realų maksimalų laukimą (AI_TOTAL_BUDGET_MS)', () => {
        const match = /AI_MAX_WAIT_SECONDS\s*=\s*(\d+)/.exec(readRepoFile('studyplanner/src/api/aiLimits.ts'));
        assert.ok(match);
        assert.equal(Number(match[1]) * 1000, AI_TOTAL_BUDGET_MS);
    });

    it('nginx nenutraukia DI užklausos anksčiau nei API (biudžetas + atsarga)', () => {
        const nginx = readRepoFile('studyplanner/nginx.conf');
        const block = /location ~ \^\/api\/tasks\/\[\^\/\]\+\/suggest-steps\$ \{([^}]*)\}/.exec(nginx);
        assert.ok(block, 'nginx.conf turi atskirą vietą suggest-steps maršrutui');
        const readTimeout = /proxy_read_timeout\s+(\d+)s;/.exec(block[1]);
        assert.ok(readTimeout);
        // ≥ 30 s atsarga: biudžetas tikrinamas prieš kiekvieną kvietimą, plius JSON apdorojimas ir tinklas.
        assert.ok(Number(readTimeout[1]) * 1000 >= AI_TOTAL_BUDGET_MS + 30_000, `proxy_read_timeout ${readTimeout[1]}s per trumpas`);
    });
});
