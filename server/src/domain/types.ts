export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in-progress' | 'done';
export type Role = 'admin' | 'member';

export interface TaskStep {
    title: string;
    hours: number;
}

export interface Task {
    id: string;
    tenantId: string; // organizacija (klientas), kuriai priklauso užduotis
    ownerId: string; // naudotojas, sukūręs užduotį
    title: string;
    description: string;
    dueDate: string; // YYYY-MM-DD
    priority: TaskPriority;
    status: TaskStatus;
    estimatedHours: number | null; // kiek valandų reikia darbui (ranka arba iš DI žingsnių)
    steps: TaskStep[];
    createdAt: string;
}

// Kliento (organizacijos) nustatymai – kiekviena organizacija turi savo.
export interface TenantSettings {
    studyHoursPerDay: number; // kiek valandų per dieną studentas gali skirti mokymuisi
    aiEnabled: boolean; // ar organizacijoje leidžiama DI žingsnių funkcija
}

export interface Tenant {
    id: string;
    name: string;
    settings: TenantSettings;
}

export interface User {
    id: string;
    tenantId: string;
    email: string;
    name: string;
    role: Role;
    passwordHash: string;
}

// Prisijungęs naudotojas – gaunamas TIK iš patikrinto žetono (token).
export interface AuthUser {
    userId: string;
    tenantId: string;
    role: Role;
}

// Užduotis su apskaičiuotomis reikšmėmis, kurios grąžinamos per API.
export interface TaskView extends Task {
    overdue: boolean;
    atRisk: boolean;
    availableHours: number;
}

export interface Clock {
    today(): string; // YYYY-MM-DD
}
