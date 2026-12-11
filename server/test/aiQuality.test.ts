// DI atsakymų kokybės vertinimo taisyklių (scripts/aiQuality.ts) testai.
// Žingsniai čia sugalvoti ranka – tikrinamos vertinimo taisyklės, ne modelis.
// Tikro modelio vertinimas: npm run ai:eval (reikia AI_API_KEY).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EVAL_SAMPLES, evaluateSteps, isRelated } from '../scripts/aiQuality.ts';
import type { EvalSample } from '../scripts/aiQuality.ts';
import type { TaskStep } from '../src/domain/types.ts';

const java = EVAL_SAMPLES.find(sample => sample.title === 'Pasiruošti Java egzaminui') as EvalSample;

const goodPlan: TaskStep[] = [
    { title: 'Pakartoti OOP principus: paveldėjimas ir polimorfizmas', hours: 3 },
    { title: 'Išnagrinėti kolekcijas ArrayList ir HashMap', hours: 3 },
    { title: 'Suprasti išimčių valdymą su try ir catch', hours: 2 },
    { title: 'Išspręsti ankstesnių metų egzamino uždavinius', hours: 4 },
];

describe('DI kokybės vertinimo pavyzdžiai', () => {
    it('yra 6 pavyzdžiai, kiekvienas su terminu ateityje ir bent 3 aspektais', () => {
        assert.equal(EVAL_SAMPLES.length, 6);
        for (const sample of EVAL_SAMPLES) {
            assert.ok(sample.daysAhead >= 1, sample.title);
            assert.ok(sample.aspects.length >= 3, sample.title);
            assert.ok(sample.aspects.every(aspect => aspect.length > 0), sample.title);
        }
    });
});

describe('DI kokybės vertinimo kriterijai K2–K5', () => {
    it('konkretus, temas apimantis ir realistiškas planas tenkina visus kriterijus', () => {
        const result = evaluateSteps(goodPlan, java);
        assert.deepEqual(
            { k2: result.k2.ok, k3: result.k3.ok, k4: result.k4.ok, k5: result.k5.ok, ok: result.ok },
            { k2: true, k3: true, k4: true, k5: true, ok: true },
        );
        assert.equal(result.k3.detail, '4/4 (reikia 2)');
        assert.equal(result.k5.detail, '12 val.');
    });

    it('K2: žingsnis susijęs per bendrą šaknį arba per užduočiai būdingą temą', () => {
        assert.equal(isRelated('Perskaityti Java vadovėlio įvadą', java), true);
        assert.equal(isRelated('Pasikartoti polimorfizmą', java), true);
        assert.equal(isRelated('Nusipirkti kavos', java), false);
    });

    it('K2 ir K4: bendriniai žingsniai atmetami, nors vienas jų mini užduotį', () => {
        const result = evaluateSteps([
            { title: 'Pradėti ruoštis Java egzaminui', hours: 2 },
            { title: 'Tęsti darbą', hours: 3 },
            { title: 'Baigti užduotį', hours: 2 },
        ], java);
        assert.equal(result.k2.ok, false);
        assert.equal(result.k2.detail, '1/3');
        assert.equal(result.k4.ok, false);
        assert.match(result.k4.detail, /per bendras: „Tęsti darbą“/);
        assert.equal(result.ok, false);
    });

    it('K3: susiję, bet užduoties temų (OOP, kolekcijos, išimtys) neapimantys žingsniai atmetami', () => {
        const result = evaluateSteps([
            { title: 'Perskaityti Java vadovėlio įvadą', hours: 2 },
            { title: 'Įsidiegti Java programavimo aplinką', hours: 1 },
            { title: 'Peržiūrėti Java sintaksės pagrindus', hours: 2 },
        ], java);
        assert.equal(result.k2.ok, true);
        assert.equal(result.k3.ok, false);
        assert.equal(result.k3.detail, '0/4 (reikia 2)');
    });

    it('K4: beveik vienodi žingsniai atmetami', () => {
        const result = evaluateSteps([
            { title: 'Pakartoti OOP principus', hours: 2 },
            { title: 'Dar kartą pakartoti OOP principus', hours: 2 },
            { title: 'Išnagrinėti kolekcijas ir išimtis', hours: 2 },
        ], java);
        assert.equal(result.k4.ok, false);
        assert.match(result.k4.detail, /panašūs/);
    });

    it('K4: trumpi žodžiai kaip „galutinis“ nelaikomi bendriniais', () => {
        const result = evaluateSteps([
            { title: 'Pakartoti OOP principus ir klases', hours: 2 },
            { title: 'Išnagrinėti kolekcijas List ir Map', hours: 2 },
            { title: 'Galutinis išimčių pakartojimas', hours: 1 },
        ], java);
        assert.equal(result.k4.ok, true);
    });

    it('K5: plano trukmė turi tilpti iki termino ir 1–60 val. ribose', () => {
        const result = evaluateSteps([
            { title: 'Pakartoti OOP principus ir klases', hours: 40 },
            { title: 'Išnagrinėti kolekcijas List ir Map', hours: 30 },
            { title: 'Išimčių valdymo pratimai', hours: 20 },
        ], java);
        assert.equal(result.k5.ok, false);
        assert.match(result.k5.detail, /ne 1–60 val\./);
        assert.match(result.k5.detail, /netelpa iki termino \(80 val\.\)/);
    });

    it('K5: vienas žingsnis negali užimti daugiau kaip 60 % viso laiko', () => {
        const result = evaluateSteps([
            { title: 'Pakartoti OOP principus ir klases', hours: 10 },
            { title: 'Išnagrinėti kolekcijas List ir Map', hours: 1 },
            { title: 'Išimčių valdymo pratimai', hours: 1 },
        ], java);
        assert.equal(result.k5.ok, false);
        assert.match(result.k5.detail, /vienas žingsnis > 60 % laiko/);
    });
});
