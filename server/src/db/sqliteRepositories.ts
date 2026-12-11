// SQLite saugyklų realizacijos. Kiekviena užduočių užklausa filtruoja pagal tenant_id –
// tai antras apsaugos lygis greta TaskService prieigos patikros.
// Naudojami parametrizuoti SQL sakiniai (?), todėl SQL injekcija neįmanoma.
import type { DatabaseSync } from 'node:sqlite';
import type { Task, Tenant, TenantSettings, User } from '../domain/types.ts';
import type { TaskRepository, TenantRepository, UserRepository } from '../domain/repositories.ts';

type Row = Record<string, unknown>;

function toTask(row: Row): Task {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        ownerId: String(row.owner_id),
        title: String(row.title),
        description: String(row.description),
        dueDate: String(row.due_date),
        priority: row.priority as Task['priority'],
        status: row.status as Task['status'],
        estimatedHours: row.estimated_hours === null ? null : Number(row.estimated_hours),
        steps: JSON.parse(String(row.steps_json)),
        createdAt: String(row.created_at),
    };
}

export class SqliteTaskRepository implements TaskRepository {
    private readonly db: DatabaseSync;

    constructor(db: DatabaseSync) {
        this.db = db;
    }

    listByTenant(tenantId: string, ownerId?: string): Task[] {
        const rows = ownerId
            ? this.db.prepare('SELECT * FROM tasks WHERE tenant_id = ? AND owner_id = ?').all(tenantId, ownerId)
            : this.db.prepare('SELECT * FROM tasks WHERE tenant_id = ?').all(tenantId);
        return (rows as Row[]).map(toTask);
    }

    findById(tenantId: string, taskId: string): Task | null {
        const row = this.db.prepare('SELECT * FROM tasks WHERE tenant_id = ? AND id = ?').get(tenantId, taskId);
        return row ? toTask(row as Row) : null;
    }

    insert(task: Task): void {
        this.db.prepare(`
            INSERT INTO tasks (id, tenant_id, owner_id, title, description, due_date, priority, status,
                               estimated_hours, steps_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            task.id, task.tenantId, task.ownerId, task.title, task.description, task.dueDate,
            task.priority, task.status, task.estimatedHours, JSON.stringify(task.steps), task.createdAt,
        );
    }

    update(task: Task): void {
        this.db.prepare(`
            UPDATE tasks
               SET title = ?, description = ?, due_date = ?, priority = ?, status = ?,
                   estimated_hours = ?, steps_json = ?
             WHERE tenant_id = ? AND id = ?
        `).run(
            task.title, task.description, task.dueDate, task.priority, task.status,
            task.estimatedHours, JSON.stringify(task.steps), task.tenantId, task.id,
        );
    }

    delete(tenantId: string, taskId: string): void {
        this.db.prepare('DELETE FROM tasks WHERE tenant_id = ? AND id = ?').run(tenantId, taskId);
    }
}

export class SqliteTenantRepository implements TenantRepository {
    private readonly db: DatabaseSync;

    constructor(db: DatabaseSync) {
        this.db = db;
    }

    findById(tenantId: string): Tenant | null {
        const row = this.db.prepare('SELECT * FROM tenants WHERE id = ?').get(tenantId) as Row | undefined;
        if (!row) return null;
        return {
            id: String(row.id),
            name: String(row.name),
            settings: {
                studyHoursPerDay: Number(row.study_hours_per_day),
                aiEnabled: Number(row.ai_enabled) === 1,
            },
        };
    }

    insert(tenant: Tenant): void {
        this.db.prepare('INSERT INTO tenants (id, name, study_hours_per_day, ai_enabled) VALUES (?, ?, ?, ?)')
            .run(tenant.id, tenant.name, tenant.settings.studyHoursPerDay, tenant.settings.aiEnabled ? 1 : 0);
    }

    updateSettings(tenantId: string, settings: TenantSettings): void {
        this.db.prepare('UPDATE tenants SET study_hours_per_day = ?, ai_enabled = ? WHERE id = ?')
            .run(settings.studyHoursPerDay, settings.aiEnabled ? 1 : 0, tenantId);
    }

    count(): number {
        const row = this.db.prepare('SELECT COUNT(*) AS n FROM tenants').get() as Row;
        return Number(row.n);
    }
}

export class SqliteUserRepository implements UserRepository {
    private readonly db: DatabaseSync;

    constructor(db: DatabaseSync) {
        this.db = db;
    }

    findByEmail(email: string): User | null {
        const row = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Row | undefined;
        return row ? this.toUser(row) : null;
    }

    findById(userId: string): User | null {
        const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Row | undefined;
        return row ? this.toUser(row) : null;
    }

    insert(user: User): void {
        this.db.prepare('INSERT INTO users (id, tenant_id, email, name, role, password_hash) VALUES (?, ?, ?, ?, ?, ?)')
            .run(user.id, user.tenantId, user.email, user.name, user.role, user.passwordHash);
    }

    private toUser(row: Row): User {
        return {
            id: String(row.id),
            tenantId: String(row.tenant_id),
            email: String(row.email),
            name: String(row.name),
            role: row.role as User['role'],
            passwordHash: String(row.password_hash),
        };
    }
}
