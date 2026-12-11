// Užduoties žingsnių (plano) taisyklės. Tos pačios taisyklės taikomos
// ir DI atsakymui, ir naudotojo patvirtintiems / redaguotiems žingsniams.
import type { TaskStep } from './types.ts';
import { ValidationError } from '../errors.ts';

export const MIN_STEPS = 3;
export const MAX_STEPS = 8;
export const MIN_STEP_HOURS = 0.25;
export const MAX_STEP_HOURS = 40;

export function parseSteps(value: unknown): TaskStep[] {
    if (!Array.isArray(value)) {
        throw new ValidationError('Žingsniai turi būti sąrašas');
    }
    if (value.length < MIN_STEPS || value.length > MAX_STEPS) {
        throw new ValidationError(`Turi būti nuo ${MIN_STEPS} iki ${MAX_STEPS} žingsnių (gauta ${value.length})`);
    }

    const seen = new Set<string>();
    return value.map((raw, index) => {
        const item = (raw ?? {}) as Record<string, unknown>;
        const title = typeof item.title === 'string' ? item.title.trim() : '';
        const hours = item.hours;

        if (title.length < 3 || title.length > 160) {
            throw new ValidationError(`${index + 1} žingsnio pavadinimas turi būti 3–160 simbolių`);
        }
        if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < MIN_STEP_HOURS || hours > MAX_STEP_HOURS) {
            throw new ValidationError(`${index + 1} žingsnio trukmė turi būti ${MIN_STEP_HOURS}–${MAX_STEP_HOURS} val.`);
        }

        const key = normalize(title);
        if (seen.has(key)) {
            throw new ValidationError(`Žingsnis „${title}“ kartojasi`);
        }
        seen.add(key);

        return { title, hours: Math.round(hours * 4) / 4 };
    });
}

export function totalHours(steps: TaskStep[]): number {
    return Math.round(steps.reduce((sum, step) => sum + step.hours, 0) * 100) / 100;
}

export function normalize(text: string): string {
    return text.toLocaleLowerCase('lt').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
