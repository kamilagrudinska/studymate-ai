// Saugyklų sąsajos (Repository šablonas + DIP).
// Servisai priklauso nuo šių sąsajų, o ne nuo SQLite. Konkreti realizacija
// (db/sqliteRepositories.ts) perduodama per konstruktorių bootstrap.ts faile.
// Kiekvienas užduočių metodas reikalauja tenantId – užklausa negali „pamiršti“ kliento.
import type { Task, Tenant, TenantSettings, User } from './types.ts';

export interface TaskRepository {
    listByTenant(tenantId: string, ownerId?: string): Task[];
    findById(tenantId: string, taskId: string): Task | null;
    insert(task: Task): void;
    update(task: Task): void;
    delete(tenantId: string, taskId: string): void;
}

export interface TenantRepository {
    findById(tenantId: string): Tenant | null;
    insert(tenant: Tenant): void;
    updateSettings(tenantId: string, settings: TenantSettings): void;
    count(): number;
}

export interface UserRepository {
    findByEmail(email: string): User | null;
    findById(userId: string): User | null;
    insert(user: User): void;
}
