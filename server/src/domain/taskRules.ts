// PAGRINDINIO MODULIO TAISYKLĖS.
// Grynosios funkcijos: negauna duomenų iš DB, HTTP ar DI – tik parametrus.
// Todėl jas lengva testuoti (test/taskRules.test.ts).
import type { Task, TaskPriority, TaskStatus, TaskView, TenantSettings } from './types.ts';
import { ValidationError } from '../errors.ts';

export const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];
export const STATUSES: TaskStatus[] = ['todo', 'in-progress', 'done'];

const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
const DAY_MS = 24 * 60 * 60 * 1000;

// 1 taisyklė. Privalomi laukai: pavadinimas ir galiojanti data.
export function validateTask(title: unknown, dueDate: unknown): void {
    if (typeof title !== 'string' || !title.trim()) {
        throw new ValidationError('Užduoties pavadinimas privalomas');
    }
    if (title.trim().length > 200) {
        throw new ValidationError('Pavadinimas per ilgas (daugiausia 200 simbolių)');
    }
    if (typeof dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
        throw new ValidationError('Nurodykite tinkamą terminą');
    }
    if (!isRealDate(dueDate)) {
        throw new ValidationError('Nurodykite galiojančią datą');
    }
}

function isRealDate(value: string): boolean {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() + 1 === month &&
        date.getUTCDate() === day
    );
}

export function validatePriority(priority: unknown): asserts priority is TaskPriority {
    if (!PRIORITIES.includes(priority as TaskPriority)) {
        throw new ValidationError('Neteisingas užduoties prioritetas');
    }
}

export function validateStatus(status: unknown): asserts status is TaskStatus {
    if (!STATUSES.includes(status as TaskStatus)) {
        throw new ValidationError('Neteisinga užduoties būsena');
    }
}

export function validateEstimatedHours(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0.5 || value > 200) {
        throw new ValidationError('Darbo trukmė turi būti nuo 0,5 iki 200 valandų');
    }
    return value;
}

// 2 taisyklė. Vėluojanti – neatlikta ir terminas ankstesnis už šiandien.
// Terminas šiandien dar nėra vėluojantis.
export function isOverdue(task: Pick<Task, 'status' | 'dueDate'>, today: string): boolean {
    return task.status !== 'done' && task.dueDate < today;
}

// Kiek kalendorinių dienų liko iki termino (šiandien = 0).
export function daysUntil(dueDate: string, today: string): number {
    return Math.round((toUtc(dueDate) - toUtc(today)) / DAY_MS);
}

function toUtc(value: string): number {
    const [y, m, d] = value.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
}

// Kiek valandų studentas dar turi iki termino pagal SAVO ORGANIZACIJOS nustatymą.
// Skaičiuojama ir šiandienos diena.
export function availableStudyHours(dueDate: string, today: string, settings: TenantSettings): number {
    const days = Math.max(0, daysUntil(dueDate, today) + 1);
    return days * settings.studyHoursPerDay;
}

// 5 taisyklė. Rizika nespėti: užduotis nevėluoja, bet jai reikia daugiau
// valandų, nei organizacijos nustatymas leidžia skirti iki termino.
export function isAtRisk(task: Task, today: string, settings: TenantSettings): boolean {
    if (task.status === 'done' || isOverdue(task, today) || task.estimatedHours === null) {
        return false;
    }
    return task.estimatedHours > availableStudyHours(task.dueDate, today, settings);
}

// 3 taisyklė. Rikiavimas: aktyvios prieš atliktas; tarp aktyvių – vėluojančios,
// tada rizikingos, tada pagal prioritetą, tada pagal artimiausią terminą.
export function sortTasks<T extends Task>(tasks: T[], today: string, settings: TenantSettings): T[] {
    return [...tasks].sort((a, b) => {
        const aDone = a.status === 'done';
        const bDone = b.status === 'done';
        if (aDone !== bDone) return aDone ? 1 : -1;

        const aLate = isOverdue(a, today);
        const bLate = isOverdue(b, today);
        if (aLate !== bLate) return aLate ? -1 : 1;

        const aRisk = isAtRisk(a, today, settings);
        const bRisk = isAtRisk(b, today, settings);
        if (aRisk !== bRisk) return aRisk ? -1 : 1;

        const byPriority = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (byPriority !== 0) return byPriority;

        return a.dueDate.localeCompare(b.dueDate);
    });
}

// 4 taisyklė. Pažanga = atliktos / visos × 100, vienas skaitmuo po kablelio; tuščias sąrašas – 0.
export function calculateProgress(tasks: Pick<Task, 'status'>[]): number {
    if (tasks.length === 0) return 0;
    const completed = tasks.filter(task => task.status === 'done').length;
    return Math.round((completed / tasks.length) * 1000) / 10;
}

export function toTaskView(task: Task, today: string, settings: TenantSettings): TaskView {
    return {
        ...task,
        overdue: isOverdue(task, today),
        atRisk: isAtRisk(task, today, settings),
        availableHours: availableStudyHours(task.dueDate, today, settings),
    };
}

// Kliento nustatymų validacija.
export function validateSettings(input: unknown): TenantSettings {
    const value = (input ?? {}) as Record<string, unknown>;
    const hours = value.studyHoursPerDay;
    if (typeof hours !== 'number' || !Number.isInteger(hours) || hours < 1 || hours > 12) {
        throw new ValidationError('Mokymosi valandų per dieną skaičius turi būti sveikas nuo 1 iki 12');
    }
    if (typeof value.aiEnabled !== 'boolean') {
        throw new ValidationError('Nurodykite, ar DI funkcija įjungta (true / false)');
    }
    return { studyHoursPerDay: hours, aiEnabled: value.aiEnabled };
}
