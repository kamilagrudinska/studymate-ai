// PAGRINDINIS MODULIS – užduočių planavimo servisas.
// Koordinuoja taisykles (taskRules.ts, stepRules.ts), saugyklą ir DI.
// Kiekvienas metodas gauna `actor` – prisijungusį naudotoją iš patikrinto žetono.
// Kliento (tenant) ID niekada neimamas iš užklausos kūno ar URL.
import type { AuthUser, Clock, Task, TaskPriority, TaskStatus, TaskStep, TaskView, TenantSettings } from './types.ts';
import type { TaskRepository, TenantRepository } from './repositories.ts';
import type { StepSuggester } from '../ai/StepSuggester.ts';
import {
    calculateProgress,
    sortTasks,
    toTaskView,
    validateEstimatedHours,
    validatePriority,
    validateStatus,
    validateTask,
} from './taskRules.ts';
import { parseSteps, totalHours } from './stepRules.ts';
import { ForbiddenError, NotFoundError } from '../errors.ts';
import { randomUUID } from 'node:crypto';

export interface TaskInput {
    title?: unknown;
    description?: unknown;
    dueDate?: unknown;
    priority?: unknown;
    estimatedHours?: unknown;
}

export interface TaskListResult {
    today: string;
    settings: TenantSettings;
    progress: number;
    tasks: TaskView[];
}

export interface TaskServiceDeps {
    tasks: TaskRepository;
    tenants: TenantRepository;
    suggester: StepSuggester;
    clock: Clock;
}

export class TaskService {
    private readonly tasks: TaskRepository;
    private readonly tenants: TenantRepository;
    private readonly suggester: StepSuggester;
    private readonly clock: Clock;

    constructor(deps: TaskServiceDeps) {
        this.tasks = deps.tasks;
        this.tenants = deps.tenants;
        this.suggester = deps.suggester;
        this.clock = deps.clock;
    }

    listTasks(actor: AuthUser): TaskListResult {
        const settings = this.settingsOf(actor);
        const today = this.clock.today();
        // Administratorius mato visas savo organizacijos užduotis, narys – tik savo.
        const visible = actor.role === 'admin'
            ? this.tasks.listByTenant(actor.tenantId)
            : this.tasks.listByTenant(actor.tenantId, actor.userId);

        return {
            today,
            settings,
            progress: calculateProgress(visible),
            tasks: sortTasks(visible, today, settings).map(task => toTaskView(task, today, settings)),
        };
    }

    getTask(actor: AuthUser, taskId: string): TaskView {
        return this.view(actor, this.findAccessibleTask(actor, taskId));
    }

    createTask(actor: AuthUser, input: TaskInput): TaskView {
        validateTask(input.title, input.dueDate);
        const priority = input.priority ?? 'medium';
        validatePriority(priority);

        const task: Task = {
            id: randomUUID(),
            tenantId: actor.tenantId,
            ownerId: actor.userId,
            title: String(input.title).trim(),
            description: typeof input.description === 'string' ? input.description.trim() : '',
            dueDate: String(input.dueDate),
            priority,
            status: 'todo',
            estimatedHours: validateEstimatedHours(input.estimatedHours),
            steps: [],
            createdAt: new Date().toISOString(),
        };

        this.tasks.insert(task);
        return this.view(actor, task);
    }

    updateTask(actor: AuthUser, taskId: string, changes: TaskInput): TaskView {
        const task = this.findAccessibleTask(actor, taskId);

        const title = changes.title ?? task.title;
        const dueDate = changes.dueDate ?? task.dueDate;
        const priority = changes.priority ?? task.priority;
        validateTask(title, dueDate);
        validatePriority(priority);

        const updated: Task = {
            ...task,
            title: String(title).trim(),
            dueDate: String(dueDate),
            priority: priority as TaskPriority,
            description: typeof changes.description === 'string' ? changes.description.trim() : task.description,
            estimatedHours: 'estimatedHours' in changes
                ? validateEstimatedHours(changes.estimatedHours)
                : task.estimatedHours,
        };

        this.tasks.update(updated);
        return this.view(actor, updated);
    }

    changeStatus(actor: AuthUser, taskId: string, status: unknown): TaskView {
        const task = this.findAccessibleTask(actor, taskId);
        validateStatus(status);
        const updated: Task = { ...task, status: status as TaskStatus };
        this.tasks.update(updated);
        return this.view(actor, updated);
    }

    deleteTask(actor: AuthUser, taskId: string): void {
        this.findAccessibleTask(actor, taskId);
        this.tasks.delete(actor.tenantId, taskId);
    }

    // DI pasiūlo žingsnius. Rezultatas NEIŠSAUGOMAS – naudotojas pats jį patvirtina.
    async suggestSteps(actor: AuthUser, taskId: string): Promise<TaskStep[]> {
        const task = this.findAccessibleTask(actor, taskId);
        if (!this.settingsOf(actor).aiEnabled) {
            throw new ForbiddenError('DI funkcija jūsų organizacijoje išjungta');
        }
        return this.suggester.suggestSteps({
            title: task.title,
            description: task.description,
            dueDate: task.dueDate,
            today: this.clock.today(),
        });
    }

    // Naudotojo patvirtinti (galbūt redaguoti) žingsniai tampa užduoties planu.
    // Žingsnių valandų suma tampa darbo trukme -> nuo jos priklauso „rizika nespėti“.
    saveSteps(actor: AuthUser, taskId: string, rawSteps: unknown): TaskView {
        const task = this.findAccessibleTask(actor, taskId);
        const steps = parseSteps(rawSteps);
        const updated: Task = { ...task, steps, estimatedHours: totalHours(steps) };
        this.tasks.update(updated);
        return this.view(actor, updated);
    }

    // PRIEIGOS PATIKRA – vienoje vietoje visiems veiksmams.
    // 1) saugykla ieško tik prisijungusio naudotojo organizacijoje (tenantId iš žetono);
    // 2) narys gali pasiekti tik savo užduotis, administratorius – visas organizacijos.
    // Svetimos užduoties atveju grąžiname 404, kad nebūtų atskleista, jog ji egzistuoja.
    private findAccessibleTask(actor: AuthUser, taskId: string): Task {
        const task = this.tasks.findById(actor.tenantId, taskId);
        if (!task || (actor.role !== 'admin' && task.ownerId !== actor.userId)) {
            throw new NotFoundError('Užduotis nerasta arba neturite prieigos');
        }
        return task;
    }

    private settingsOf(actor: AuthUser): TenantSettings {
        const tenant = this.tenants.findById(actor.tenantId);
        if (!tenant) throw new NotFoundError('Organizacija nerasta');
        return tenant.settings;
    }

    private view(actor: AuthUser, task: Task): TaskView {
        return toTaskView(task, this.clock.today(), this.settingsOf(actor));
    }
}
