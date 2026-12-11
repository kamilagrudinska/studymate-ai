// Paleidžia kokybės atributo bandymą ir išsaugo rezultatą į docs/rezultatai/.
// Naudojimas: npm run test:reliability   arba   npm run test:security
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SUITES: Record<string, { title: string; file: string; tests: string[]; criterion: string }> = {
    reliability: {
        title: 'Patikimumas (pagrindinis kokybės atributas)',
        file: 'patikimumas.txt',
        tests: ['test/taskRules.test.ts', 'test/taskService.test.ts', 'test/aiSuggestion.test.ts', 'test/modelClients.test.ts', 'test/aiRetry.test.ts', 'test/api.reliability.test.ts'],
        criterion: 'Visi testai praeina (I etapo tikslas – ne mažiau kaip 12 testų); DI gedimo metu pagrindinės funkcijos veikia.',
    },
    security: {
        title: 'Saugumas (antras kokybės atributas)',
        file: 'saugumas.txt',
        tests: ['test/api.security.test.ts'],
        criterion: '100 % atakos scenarijų užblokuota (0 nesėkmingų), duomenys nepakito.',
    },
};

const name = process.argv[2] ?? '';
const suite = SUITES[name];
if (!suite) {
    console.error(`Nežinomas bandymas „${name}“. Galimi: ${Object.keys(SUITES).join(', ')}`);
    process.exit(2);
}

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const started = Date.now();
const result = spawnSync(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', '--test', '--test-reporter=spec', ...suite.tests],
    { cwd: serverDir, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } },
);
const output = `${result.stdout}${result.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');

const count = (label: string) => Number(new RegExp(`ℹ ${label} (\\d+)`).exec(output)?.[1] ?? 0);
const total = count('tests');
const passed = count('pass');
const failed = count('fail');
const success = result.status === 0 && failed === 0 && total > 0;

const report = [
    `StudyPlanner – kokybės atributo bandymas: ${suite.title}`,
    `Data: ${new Date().toISOString()}`,
    `Aplinka: Node.js ${process.version}, ${process.platform}`,
    `Komanda: npm run test:${name === 'reliability' ? 'reliability' : 'security'} (serverio aplanke)`,
    `Sėkmės kriterijus: ${suite.criterion}`,
    `Rezultatas: ${passed}/${total} praėjo, ${failed} nepraėjo, trukmė ${((Date.now() - started) / 1000).toFixed(1)} s`,
    `Išvada: ${success ? 'KRITERIJUS PASIEKTAS' : 'KRITERIJUS NEPASIEKTAS'}`,
    '',
    '--- Testų išvestis ---',
    output.trim(),
    '',
].join('\n');

const outDir = join(serverDir, '..', 'docs', 'rezultatai');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, suite.file), report, 'utf8');

console.log(report.split('\n--- Testų išvestis ---')[0]);
console.log(`Išsaugota: docs/rezultatai/${suite.file}`);
process.exit(success ? 0 : 1);
