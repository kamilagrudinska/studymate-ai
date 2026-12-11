// Visos programos klaidos turi HTTP būseną ir mašininį kodą.
// Domeno logika meta šias klaidas, o HTTP sluoksnis (http/http.ts)
// jas paverčia JSON atsakymu. Taip verslo logika nežino nieko apie HTTP.
export class AppError extends Error {
    status: number;
    code: string;

    constructor(status: number, code: string, message: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export class ValidationError extends AppError {
    constructor(message: string) {
        super(400, 'VALIDATION_ERROR', message);
    }
}

export class UnauthorizedError extends AppError {
    constructor(message = 'Reikia prisijungti') {
        super(401, 'UNAUTHORIZED', message);
    }
}

export class ForbiddenError extends AppError {
    constructor(message: string) {
        super(403, 'FORBIDDEN', message);
    }
}

export class NotFoundError extends AppError {
    constructor(message: string) {
        super(404, 'NOT_FOUND', message);
    }
}

// DI paslauga nepasiekiama (tinklo klaida, laiko limitas, 5xx, nėra rakto).
export class AiUnavailableError extends AppError {
    constructor(message: string) {
        super(503, 'AI_UNAVAILABLE', message);
    }
}

// DI paslauga atsakė, bet atsakymas netinkamas (ne JSON, per mažai žingsnių ir pan.).
export class AiInvalidResponseError extends AppError {
    constructor(message: string) {
        super(502, 'AI_INVALID_RESPONSE', message);
    }
}

// DI tiekėjo (Gemini / OpenAI) klaida su informacija, reikalinga sprendimui kartoti
// ir saugiam registravimui. Naudotojui grąžinama kaip įprasta 503 klaida.
export class AiServiceError extends AiUnavailableError {
    /** Tiekėjo HTTP būsena; null – tinklo klaida arba laiko limitas. */
    readonly upstreamStatus: number | null;
    /** Ar verta kartoti (429, 5xx, tinklo klaida). Autentifikacijos / konfigūracijos klaidos – ne. */
    readonly transient: boolean;
    /** Tiekėjo nurodytas laukimas prieš kartojant (Retry-After / RetryInfo), ms. */
    readonly retryAfterMs: number | null;
    /** Tik registravimui: tiekėjo klaidos kodas ir pranešimas be paslapčių. */
    readonly detail: string;

    constructor(message: string, info: { upstreamStatus: number | null; transient: boolean; retryAfterMs?: number | null; detail?: string }) {
        super(message);
        this.upstreamStatus = info.upstreamStatus;
        this.transient = info.transient;
        this.retryAfterMs = info.retryAfterMs ?? null;
        this.detail = info.detail ?? '';
    }
}
