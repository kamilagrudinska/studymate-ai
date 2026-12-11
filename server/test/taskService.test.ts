// Pagrindinio modulio (TaskService) testai su tikra SQLite saugykla atmintyje.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_A, ADMIN_B, EMA, JONAS, RASA, TODAY, emptySystem, seededSystem } from './helpers.ts';

const input = (overrides: Record<string, unknown> = {}) => ({
    title: 'Parengti laboratorinį darbą',
    description: 'Java užduotis',
    dueDate: '2026-10-20',
    priority: 'high',
    ...overrides,
});

describe('TaskService – II etapo scenarijai', () => {
    it('įprastas atvejis: sukuria užduotį, ji nevėluoja', () => {
        const { taskService } = emptySystem();
        const task = taskService.createTask(JONAS, input());

        assert.equal(task.title, 'Parengti laboratorinį darbą');
        assert.equal(task.status, 'todo');
        assert.equal(task.overdue, false);
        assert.equal(task.tenantId, 'org-a');
        assert.equal(taskService.listTasks(JONAS).tasks.length, 1);
    });

    it('teisingai apskaičiuoja pažangą (1 iš 2 = 50 %)', () => {
        const { taskService } = emptySystem();
        const first = taskService.createTask(JONAS, input({ title: 'Pirma' }));
        taskService.createTask(JONAS, input({ title: 'Antra' }));
        taskService.changeStatus(JONAS, first.id, 'done');

        assert.equal(taskService.listTasks(JONAS).progress, 50);
    });

    it('klaida: užduotis be pavadinimo ar be termino neišsaugoma', () => {
        const { taskService } = emptySystem();
        assert.throws(() => taskService.createTask(JONAS, input({ title: '   ' })), /pavadinimas privalomas/);
        assert.throws(() => taskService.createTask(JONAS, input({ dueDate: '' })), /tinkamą terminą/);
        assert.equal(taskService.listTasks(JONAS).tasks.length, 0);
    });

    it('ribinis atvejis: terminas šiandien – nevėluoja; po termino – vėluoja, atlikta – ne', () => {
        const { taskService } = emptySystem();
        const dueToday = taskService.createTask(JONAS, input({ dueDate: TODAY }));
        const late = taskService.createTask(JONAS, input({ dueDate: '2026-10-10' }));

        assert.equal(dueToday.overdue, false);
        assert.equal(late.overdue, true);
        assert.equal(taskService.changeStatus(JONAS, late.id, 'done').overdue, false);
    });

    it('netinkamas prioritetas ir būsena atmetami, duomenys nepakinta', () => {
        const { taskService } = emptySystem();
        assert.throws(() => taskService.createTask(JONAS, input({ priority: 'urgent' })), /prioritetas/);
        const task = taskService.createTask(JONAS, input({ priority: 'low' }));
        assert.throws(() => taskService.updateTask(JONAS, task.id, { priority: 'urgent' }), /prioritetas/);
        assert.throws(() => taskService.changeStatus(JONAS, task.id, 'finished'), /būsena/);
        assert.equal(taskService.getTask(JONAS, task.id).priority, 'low');
        assert.equal(taskService.getTask(JONAS, task.id).status, 'todo');
    });
});

describe('Klientų (organizacijų) izoliacija', () => {
    it('organizacijos B naudotojas negali skaityti, keisti ar trinti organizacijos A užduoties', () => {
        const { taskService } = emptySystem();
        const taskA = taskService.createTask(JONAS, input({ title: 'Kliento A užduotis' }));

        assert.throws(() => taskService.getTask(EMA, taskA.id), /nerasta arba neturite prieigos/);
        assert.throws(() => taskService.updateTask(EMA, taskA.id, { title: 'Pakeista' }), /nerasta/);
        assert.throws(() => taskService.changeStatus(EMA, taskA.id, 'done'), /nerasta/);
        assert.throws(() => taskService.deleteTask(EMA, taskA.id), /nerasta/);
        // net B administratorius
        assert.throws(() => taskService.getTask(ADMIN_B, taskA.id), /nerasta/);

        assert.equal(taskService.listTasks(EMA).tasks.length, 0);
        assert.equal(taskService.getTask(JONAS, taskA.id).title, 'Kliento A užduotis');
    });

    it('naujai užduočiai organizacija priskiriama iš prisijungusio naudotojo, ne iš įvesties', () => {
        const { taskService } = emptySystem();
        const task = taskService.createTask(EMA, { ...input(), tenantId: 'org-a', ownerId: 'user-a-jonas' } as never);
        assert.equal(task.tenantId, 'org-b');
        assert.equal(task.ownerId, 'user-b-ema');
        assert.equal(taskService.listTasks(JONAS).tasks.length, 0);
    });
});

describe('Rolės organizacijos viduje', () => {
    it('narys mato tik savo užduotis, administratorius – visas organizacijos', () => {
        const { taskService } = emptySystem();
        taskService.createTask(JONAS, input({ title: 'Jono' }));
        const rasos = taskService.createTask(RASA, input({ title: 'Rasos' }));

        assert.deepEqual(taskService.listTasks(JONAS).tasks.map(t => t.title), ['Jono']);
        assert.equal(taskService.listTasks(ADMIN_A).tasks.length, 2);
        assert.throws(() => taskService.getTask(JONAS, rasos.id), /nerasta/);
        assert.equal(taskService.getTask(ADMIN_A, rasos.id).title, 'Rasos');
    });

    it('nustatymus keisti gali tik administratorius', () => {
        const { organizationService } = emptySystem();
        assert.throws(() => organizationService.updateSettings(JONAS, { studyHoursPerDay: 6, aiEnabled: true }), /Tik organizacijos administratorius/);
        assert.deepEqual(organizationService.updateSettings(ADMIN_A, { studyHoursPerDay: 6, aiEnabled: true }), { studyHoursPerDay: 6, aiEnabled: true });
    });
});

describe('Kliento nustatymas keičia tik to kliento rezultatą', () => {
    it('ta pati 10 val. užduotis: A (2 val./d.) – rizika, B (4 val./d.) – ne; pakeitus A į 3 val./d. B nepakinta', () => {
        const { taskService, organizationService } = seededSystem();
        const risk = (actor: typeof JONAS, id: string) => taskService.getTask(actor, id).atRisk;

        assert.equal(risk(JONAS, 'task-a-1'), true);
        assert.equal(risk(EMA, 'task-b-1'), false);

        organizationService.updateSettings(ADMIN_A, { studyHoursPerDay: 3, aiEnabled: true });

        assert.equal(risk(JONAS, 'task-a-1'), false); // 4 d. × 3 = 12 ≥ 10
        assert.equal(risk(EMA, 'task-b-1'), false);
        assert.equal(organizationService.getOrganization(EMA).settings.studyHoursPerDay, 4);
    });

    it('A administratoriui išjungus DI, A nariai jos naudoti negali, B – gali', async () => {
        const { taskService, organizationService } = seededSystem();
        organizationService.updateSettings(ADMIN_A, { studyHoursPerDay: 2, aiEnabled: false });

        await assert.rejects(taskService.suggestSteps(JONAS, 'task-a-1'), /DI funkcija jūsų organizacijoje išjungta/);
        // B organizacijoje DI įjungta; DI nesukonfigūruota, todėl gaunama kita (503) klaida, ne 403
        await assert.rejects(taskService.suggestSteps(EMA, 'task-b-1'), /nesukonfigūruota/);
    });
});

describe('Žingsnių išsaugojimas', () => {
    it('patvirtinti žingsniai tampa planu, jų suma – darbo trukme ir lemia riziką', () => {
        const { taskService } = emptySystem();
        const task = taskService.createTask(JONAS, input({ dueDate: '2026-10-15' })); // org-a: 2 d. × 2 val. = 4 val.
        const saved = taskService.saveSteps(JONAS, task.id, [
            { title: 'Perskaityti užduoties sąlygą', hours: 1 },
            { title: 'Parašyti programą', hours: 4 },
            { title: 'Parengti ataskaitą', hours: 2 },
        ]);
        assert.equal(saved.steps.length, 3);
        assert.equal(saved.estimatedHours, 7);
        assert.equal(saved.atRisk, true); // 7 > 4
    });

    it('netinkami žingsniai neišsaugomi', () => {
        const { taskService } = emptySystem();
        const task = taskService.createTask(JONAS, input());
        assert.throws(() => taskService.saveSteps(JONAS, task.id, [{ title: 'Tik vienas', hours: 1 }]), /nuo 3 iki 8/);
        assert.deepEqual(taskService.getTask(JONAS, task.id).steps, []);
    });
});
