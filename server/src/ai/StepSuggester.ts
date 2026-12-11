// DI žingsnių siūlymo sąsaja (Strategy šablonas).
// TaskService žino tik šią sąsają. Realizacijos:
//  - ModelStepSuggester + GeminiClient / OpenAiClient – tikra DI integracija;
//  - DisabledStepSuggester – kai DI nesukonfigūruota;
//  - testuose – ModelStepSuggester su netikru (fake) modelio klientu.
import type { TaskStep } from '../domain/types.ts';

export interface StepSuggestionRequest {
    title: string;
    description: string;
    dueDate: string;
    /** Šiandienos data (YYYY-MM-DD) – pagal ją modeliui nurodoma, kiek laiko liko iki termino. */
    today?: string;
}

export interface StepSuggester {
    suggestSteps(request: StepSuggestionRequest): Promise<TaskStep[]>;
}

// Žemo lygio kalbos modelio klientas: gauna tekstą, grąžina tekstą.
export interface CompletionOptions {
    /** Šio kvietimo laiko limitas (ms); jei nenurodytas – kliento numatytasis. */
    timeoutMs?: number;
}

export interface LanguageModelClient {
    readonly name: string;
    readonly model?: string;
    complete(prompt: string, options?: CompletionOptions): Promise<string>;
}
