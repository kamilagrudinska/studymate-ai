// Sistemos „surinkimas“ (Composition Root): čia vienintelėje vietoje
// pasirenkamos konkrečios realizacijos ir perduodamos servisams per konstruktorius.
// Testai naudoja tą pačią funkciją, tik su :memory: DB ir netikru DI klientu.
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from './config.ts';
import type { Clock } from './domain/types.ts';
import type { LanguageModelClient, StepSuggester } from './ai/StepSuggester.ts';
import { openDatabase } from './db/database.ts';
import { SqliteTaskRepository, SqliteTenantRepository, SqliteUserRepository } from './db/sqliteRepositories.ts';
import { seedDemoData } from './db/seed.ts';
import { TaskService } from './domain/TaskService.ts';
import { OrganizationService } from './domain/OrganizationService.ts';
import { AuthService } from './auth/AuthService.ts';
import { DisabledStepSuggester, ModelStepSuggester } from './ai/ModelStepSuggester.ts';
import type { SuggesterOptions } from './ai/ModelStepSuggester.ts';
import { GeminiClient, OpenAiClient } from './ai/modelClients.ts';

export interface System {
    db: DatabaseSync;
    authService: AuthService;
    taskService: TaskService;
    organizationService: OrganizationService;
    clock: Clock;
}

export interface SystemOverrides {
    modelClient?: LanguageModelClient; // testams – netikras DI modelis
    clock?: Clock;
    log?: (message: string) => void;
    suggesterOptions?: Partial<SuggesterOptions>; // testams – greiti laukimai, fiksuotas laikas
}

export function systemClock(timeZone: string): Clock {
    // en-CA lokalė grąžina datą YYYY-MM-DD formatu.
    return { today: () => new Date().toLocaleDateString('en-CA', { timeZone }) };
}

export function createModelClient(config: AppConfig): LanguageModelClient | null {
    const options = { apiKey: config.aiApiKey, model: config.aiModel, timeoutMs: config.aiTimeoutMs };
    if (config.aiProvider === 'gemini') return new GeminiClient(options);
    if (config.aiProvider === 'openai') return new OpenAiClient(options);
    return null;
}

export function createSystem(config: AppConfig, overrides: SystemOverrides = {}): System {
    const db = openDatabase(config.dbPath);
    const tasks = new SqliteTaskRepository(db);
    const tenants = new SqliteTenantRepository(db);
    const users = new SqliteUserRepository(db);
    const clock = overrides.clock ?? systemClock(config.timeZone);

    const modelClient = overrides.modelClient ?? createModelClient(config);
    const suggester: StepSuggester = modelClient
        ? new ModelStepSuggester(modelClient, {
            callTimeoutMs: config.aiTimeoutMs,
            totalBudgetMs: config.aiTotalBudgetMs,
            ...overrides.suggesterOptions,
        }, overrides.log)
        : new DisabledStepSuggester();

    if (config.seedDemoData) {
        seedDemoData({ tenants, users, tasks }, clock.today());
    }

    return {
        db,
        clock,
        authService: new AuthService(users, tenants, config.jwtSecret, config.tokenTtlSeconds),
        taskService: new TaskService({ tasks, tenants, suggester, clock }),
        organizationService: new OrganizationService(tenants),
    };
}
