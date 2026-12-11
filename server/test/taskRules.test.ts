// Pagrindinio modulio taisyklių vienetų testai, įskaitant „rizikos nespėti“ taisyklę,
// kuri priklauso nuo organizacijos nustatymo.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Task, TenantSettings } from '../src/domain/types.ts';
import {
    availableStudyHours,
    calculateProgress,
    isAtRisk,
    isOverdue,
    sortTasks,
    validateSettings,
    validateTask,
} from '../src/domain/taskRules.ts';
import { parseSteps, totalHours } from '../src/domain/stepRules.ts';

const today = '2026-10-14';
const SETTINGS: TenantSettings = { studyHoursPerDay: 3, aiEnabled: true };

function makeTask(overrides: Partial<Task>): Task {
    return {
        id: 'id',
        tenantId: 'org-a',
        ownerId: 'user-a-jonas',
        title: 'Užduotis',
        description: '',
        dueDate: '2026-10-20',
        priority: 'medium',
        status: 'todo',
        estimatedHours: null,
        steps: [],
        createdAt: '2026-10-01T00:00:00.000Z',
        ...overrides,
    };
}

const ids = (tasks: Task[]) => tasks.map(task => task.id);

describe('Rikiavimas (II etapas)', () => {
    it('vėluojanti žemo prioriteto užduotis rodoma prieš aukšto prioriteto nevėluojančią', () => {
        const late = makeTask({ id: 'late', priority: 'low', dueDate: '2026-10-10' });
        const high = makeTask({ id: 'high', priority: 'high', dueDate: '2026-10-20' });
        assert.deepEqual(ids(sortTasks([high, late], today, SETTINGS)), ['late', 'high']);
    });

    it('atliktos užduotys rodomos paskutinės, net jei terminas ankstesnis', () => {
        const done = makeTask({ id: 'done', status: 'done', dueDate: '2026-10-01', priority: 'high' });
        const active = makeTask({ id: 'active', dueDate: '2026-10-30', priority: 'low' });
        assert.deepEqual(ids(sortTasks([done, active], today, SETTINGS)), ['active', 'done']);
    });

    it('esant vienodam prioritetui rikiuoja pagal artimiausią terminą', () => {
        const later = makeTask({ id: 'later', dueDate: '2026-10-25' });
        const sooner = makeTask({ id: 'sooner', dueDate: '2026-10-16' });
        assert.deepEqual(ids(sortTasks([later, sooner], today, SETTINGS)), ['sooner', 'later']);
    });

    it('terminas šiandien nelaikomas vėluojančiu ir rikiuojamas pagal prioritetą', () => {
        const dueToday = makeTask({ id: 'today', dueDate: today, priority: 'low' });
        const high = makeTask({ id: 'high', dueDate: '2026-10-20', priority: 'high' });
        assert.deepEqual(ids(sortTasks([dueToday, high], today, SETTINGS)), ['high', 'today']);
    });

    it('nekeičia pradinio masyvo', () => {
        const input = [makeTask({ id: 'a', priority: 'low' }), makeTask({ id: 'b', priority: 'high' })];
        sortTasks(input, today, SETTINGS);
        assert.deepEqual(ids(input), ['a', 'b']);
    });

    it('rizikinga užduotis rodoma po vėluojančių, bet prieš aukštesnio prioriteto', () => {
        const late = makeTask({ id: 'late', dueDate: '2026-10-12', priority: 'low' });
        const risky = makeTask({ id: 'risky', dueDate: '2026-10-15', priority: 'low', estimatedHours: 20 });
        const high = makeTask({ id: 'high', dueDate: '2026-10-16', priority: 'high' });
        assert.deepEqual(ids(sortTasks([high, risky, late], today, SETTINGS)), ['late', 'risky', 'high']);
    });
});

describe('Terminai ir pažanga (II etapas)', () => {
    it('termino būsena: vakar – vėluoja, šiandien – ne, atlikta – ne', () => {
        assert.equal(isOverdue(makeTask({ dueDate: '2026-10-13' }), today), true);
        assert.equal(isOverdue(makeTask({ dueDate: today }), today), false);
        assert.equal(isOverdue(makeTask({ dueDate: '2026-10-13', status: 'done' }), today), false);
    });

    it('1 atlikta iš 3 užduočių – 33,3 %', () => {
        const tasks = [makeTask({ status: 'done' }), makeTask({}), makeTask({ status: 'in-progress' })];
        assert.equal(calculateProgress(tasks), 33.3);
    });

    it('tuščias sąrašas – 0 %', () => {
        assert.equal(calculateProgress([]), 0);
    });

    it('negaliojanti data atmetama', () => {
        assert.throws(() => validateTask('Pavadinimas', '2026-02-30'), /Nurodykite galiojančią datą/);
        assert.throws(() => validateTask('Pavadinimas', 'netinkama'), /Nurodykite tinkamą terminą/);
        assert.throws(() => validateTask('Pavadinimas', ''), /Nurodykite tinkamą terminą/);
    });

    it('tuščias pavadinimas atmetamas', () => {
        assert.throws(() => validateTask('   ', '2026-10-20'), /pavadinimas privalomas/);
    });
});

describe('Rizika nespėti – priklauso nuo kliento nustatymo (III etapas)', () => {
    const task = makeTask({ dueDate: '2026-10-17', estimatedHours: 10 }); // liko 4 dienos su šiandiena

    it('2 val./d. organizacijoje: 4 × 2 = 8 < 10 – rizika', () => {
        assert.equal(availableStudyHours(task.dueDate, today, { studyHoursPerDay: 2, aiEnabled: true }), 8);
        assert.equal(isAtRisk(task, today, { studyHoursPerDay: 2, aiEnabled: true }), true);
    });

    it('4 val./d. organizacijoje: 4 × 4 = 16 ≥ 10 – rizikos nėra', () => {
        assert.equal(isAtRisk(task, today, { studyHoursPerDay: 4, aiEnabled: true }), false);
    });

    it('ribinis atvejis: valandų lygiai tiek, kiek reikia – rizikos nėra', () => {
        const exact = makeTask({ dueDate: '2026-10-17', estimatedHours: 8 });
        assert.equal(isAtRisk(exact, today, { studyHoursPerDay: 2, aiEnabled: true }), false);
    });

    it('atlikta, vėluojanti arba be įvertinimo užduotis nelaikoma rizikinga', () => {
        const settings = { studyHoursPerDay: 1, aiEnabled: true };
        assert.equal(isAtRisk(makeTask({ estimatedHours: 99, status: 'done' }), today, settings), false);
        assert.equal(isAtRisk(makeTask({ estimatedHours: 99, dueDate: '2026-10-01' }), today, settings), false);
        assert.equal(isAtRisk(makeTask({ estimatedHours: null }), today, settings), false);
    });

    it('nustatymų validacija atmeta netinkamas reikšmes', () => {
        assert.deepEqual(validateSettings({ studyHoursPerDay: 5, aiEnabled: false }), { studyHoursPerDay: 5, aiEnabled: false });
        assert.throws(() => validateSettings({ studyHoursPerDay: 0, aiEnabled: true }), /nuo 1 iki 12/);
        assert.throws(() => validateSettings({ studyHoursPerDay: 2.5, aiEnabled: true }), /nuo 1 iki 12/);
        assert.throws(() => validateSettings({ studyHoursPerDay: 3, aiEnabled: 'taip' }), /true \/ false/);
    });
});

describe('Žingsnių taisyklės', () => {
    it('tinkami žingsniai priimami, suapvalinami iki 15 min., suskaičiuojama trukmė', () => {
        const steps = parseSteps([
            { title: 'Pirmas žingsnis', hours: 1.1 },
            { title: 'Antras žingsnis', hours: 2 },
            { title: 'Trečias žingsnis', hours: 0.5 },
        ]);
        assert.deepEqual(steps.map(s => s.hours), [1, 2, 0.5]);
        assert.equal(totalHours(steps), 3.5);
    });

    it('pasikartojantys žingsniai atmetami (nepaisant raidžių dydžio ir skyrybos)', () => {
        assert.throws(() => parseSteps([
            { title: 'Parašyti testus', hours: 1 },
            { title: 'parašyti TESTUS!', hours: 1 },
            { title: 'Kitas', hours: 1 },
        ]), /kartojasi/);
    });
});
