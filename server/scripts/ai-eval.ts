// DI atsakymų kokybės vertinimas su TIKRU modeliu ir projekto pavyzdžiais.
// Naudojimas (serverio aplanke):
//   AI_PROVIDER=gemini AI_API_KEY=... npm run ai:eval
// Rezultatas: docs/rezultatai/di-vertinimas.md
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { AI_TOTAL_BUDGET_MS, parseAiTimeoutMs } from '../src/config.ts';
import type { AppConfig } from '../src/config.ts';
import { createModelClient, systemClock } from '../src/bootstrap.ts';
import { ModelStepSuggester } from '../src/ai/ModelStepSuggester.ts';
import { addDays } from '../src/db/seed.ts';
import { EVAL_SAMPLES, evaluateSteps, MIN_RELATED_SHARE } from './aiQuality.ts';

const SAMPLES = EVAL_SAMPLES;

const env = process.env;
const config = {
    aiProvider: (env.AI_PROVIDER ?? 'gemini'),
    aiApiKey: env.AI_API_KEY ?? '',
    aiModel: env.AI_MODEL || (env.AI_PROVIDER === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash'),
    aiTimeoutMs: parseAiTimeoutMs(env.AI_TIMEOUT_MS),
    aiTotalBudgetMs: AI_TOTAL_BUDGET_MS,
} as AppConfig;

const client = config.aiApiKey ? createModelClient(config) : null;
if (!client) {
    console.error('Nustatykite AI_API_KEY (ir AI_PROVIDER=gemini arba openai).');
    process.exit(2);
}

const today = systemClock(env.APP_TIMEZONE ?? 'Europe/Vilnius').today();
// Tie patys nustatymai kaip API: tas pats laiko biudžetas, pakartojimai po laikinų klaidų
// ir atmestų atsakymų kartojimas. Visi įvykiai (be API rakto) įrašomi į ataskaitą.
const events: string[] = [];
const suggester = new ModelStepSuggester(client, {
    callTimeoutMs: config.aiTimeoutMs,
    totalBudgetMs: config.aiTotalBudgetMs,
}, message => {
    events.push(message);
    console.warn(message);
});
const rows: string[] = [];
const details: string[] = [];
let good = 0;

const mark = (ok: boolean) => (ok ? '✅' : '❌');

for (const sample of SAMPLES) {
    const dueDate = addDays(today, sample.daysAhead);
    const started = performance.now();
    try {
        events.push(`(${sample.title})`);
        const steps = await suggester.suggestSteps({ title: sample.title, description: sample.description, dueDate, today });
        const ms = Math.round(performance.now() - started);
        const q = evaluateSteps(steps, sample);
        if (q.ok) good++;
        rows.push(`| ${sample.title} | ✅ ${steps.length} žingsn. | ${mark(q.k2.ok)} ${q.k2.detail} | ${mark(q.k3.ok)} ${q.k3.detail} | ${mark(q.k4.ok)} ${q.k4.detail} | ${mark(q.k5.ok)} ${q.k5.detail} | ${ms} ms | ${q.ok ? '**Taip**' : 'Ne'} |`);
        details.push(`### ${sample.title} (terminas ${dueDate})\n\n${steps.map((s, i) => `${i + 1}. ${s.title} – ${s.hours} val.`).join('\n')}\n`);
    } catch (error) {
        const ms = Math.round(performance.now() - started);
        const message = error instanceof Error ? error.message : String(error);
        rows.push(`| ${sample.title} | ❌ ${message} | – | – | – | – | ${ms} ms | Ne (atmesta) |`);
        details.push(`### ${sample.title} (terminas ${dueDate})\n\nAtsakymas atmestas: ${message}\n`);
    }
    console.log(rows[rows.length - 1]);
}

// Pavyzdžių antraštės paliekamos tik tiems pavyzdžiams, kuriems buvo įvykių.
function problemEvents(): string[] {
    return events.filter((line, index) => !line.startsWith('(') || (events[index + 1] !== undefined && !events[index + 1].startsWith('(')));
}

const percent = Math.round((good / SAMPLES.length) * 100);
const report = `# DI atsakymų kokybės vertinimas

- Data: ${new Date().toISOString()} (terminai skaičiuoti nuo ${today})
- Modelis: ${client.name} / ${config.aiModel}
- Komanda: \`AI_PROVIDER=${config.aiProvider} AI_API_KEY=... npm run ai:eval\` (aplanke \`server/\`)
- Kriterijai (taisyklės – \`server/scripts/aiQuality.ts\`):
  - K1 formatas – praėjo sistemos validaciją (3–8 unikalūs žingsniai, 0,25–40 val.);
  - K2 aktualumas – ≥ ${MIN_RELATED_SHARE * 100} % žingsnių susiję su užduotimi (bendra šaknis arba užduočiai būdinga tema);
  - K3 aprėptis – žingsniai apima ≥ pusę iš anksto numatytų užduoties aspektų;
  - K4 konkretumas – kiekviename žingsnyje ≥ 2 prasminiai žodžiai, nėra beveik vienodų žingsnių;
  - K5 trukmė – bendra trukmė 1–60 val., telpa iki termino (≤ 8 val./d.), joks žingsnis neužima > 60 % laiko.
- Tikslas: ≥ 80 % pavyzdžių tenkina K1–K5.

| Užduotis | K1 formatas | K2 aktualumas | K3 aprėptis | K4 konkretumas | K5 trukmė | Laikas | Kokybiškas |
|---|---|---|---|---|---|---|---|
${rows.join('\n')}

**Rezultatas: ${good}/${SAMPLES.length} (${percent} %) – ${percent >= 80 ? 'tikslas pasiektas' : 'tikslas nepasiektas'}.**

## DI paslaugos klaidos, pakartojimai ir atmesti atsakymai

Laikinos tiekėjo klaidos (429, 500, 502, 503, 504, tinklo klaida) kartojamos iki 2 kartų su laukimu
(Retry-After arba 2 s, 4 s), netinkamas atsakymas – 1 kartą; visa užklausa telpa į ${config.aiTotalBudgetMs / 1000} s biudžetą.

${problemEvents().length === 0 ? 'Įvykių nebuvo.' : problemEvents().map(line => `- ${line}`).join('\n')}

## Gauti žingsniai (rankinei peržiūrai)

Automatiniai kriterijai tikrina formą, temą ir trukmę, bet ne tai, ar patarimai dalykiškai teisingi – tai įvertinama perskaičius žingsnius žemiau.

${details.join('\n')}
`;

// Numatyta – docs/rezultatai/di-vertinimas.md (perrašomas). Kitas failas nurodomas
// kintamuoju AI_EVAL_OUTPUT, pvz., AI_EVAL_OUTPUT=../docs/rezultatai/di-vertinimas-N-bandymas.md
const outFile = env.AI_EVAL_OUTPUT
    ? resolve(env.AI_EVAL_OUTPUT)
    : join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'rezultatai', 'di-vertinimas.md');
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, report, 'utf8');
console.log(`\nRezultatas: ${good}/${SAMPLES.length} (${percent} %). Išsaugota ${outFile}`);
