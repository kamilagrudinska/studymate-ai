// Pavyzdiniai duomenys demonstracijai: 2 organizacijos (klientai), jų naudotojai ir užduotys.
// Terminai skaičiuojami nuo šiandienos, kad demonstracija visada atrodytų vienodai.
import type { Task, TaskPriority, TaskStatus } from '../domain/types.ts';
import type { TaskRepository, TenantRepository, UserRepository } from '../domain/repositories.ts';
import { hashPassword } from '../auth/password.ts';

export const DEMO_USERS = [
    { id: 'user-a-admin', tenantId: 'org-a', email: 'admin@vu.lt', name: 'Ona Administratorė', role: 'admin', password: 'Admin123!' },
    { id: 'user-a-jonas', tenantId: 'org-a', email: 'jonas@vu.lt', name: 'Jonas Studentas', role: 'member', password: 'Studentas123!' },
    { id: 'user-a-rasa', tenantId: 'org-a', email: 'rasa@vu.lt', name: 'Rasa Studentė', role: 'member', password: 'Studentas123!' },
    { id: 'user-b-admin', tenantId: 'org-b', email: 'admin@ktu.lt', name: 'Petras Administratorius', role: 'admin', password: 'Admin123!' },
    { id: 'user-b-ema', tenantId: 'org-b', email: 'ema@ktu.lt', name: 'Ema Studentė', role: 'member', password: 'Studentas123!' },
] as const;

export function addDays(today: string, days: number): string {
    const [y, m, d] = today.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function seedDemoData(
    repos: { tenants: TenantRepository; users: UserRepository; tasks: TaskRepository },
    today: string,
): boolean {
    if (repos.tenants.count() > 0) return false;

    repos.tenants.insert({ id: 'org-a', name: 'VU studentų grupė (A)', settings: { studyHoursPerDay: 2, aiEnabled: true } });
    repos.tenants.insert({ id: 'org-b', name: 'KTU studentų grupė (B)', settings: { studyHoursPerDay: 4, aiEnabled: true } });

    for (const user of DEMO_USERS) {
        repos.users.insert({
            id: user.id,
            tenantId: user.tenantId,
            email: user.email,
            name: user.name,
            role: user.role,
            passwordHash: hashPassword(user.password),
        });
    }

    const task = (
        id: string, tenantId: string, ownerId: string, title: string, dueInDays: number,
        priority: TaskPriority, status: TaskStatus, estimatedHours: number | null, description = '',
    ): Task => ({
        id, tenantId, ownerId, title, description, priority, status, estimatedHours,
        dueDate: addDays(today, dueInDays),
        steps: [],
        createdAt: new Date().toISOString(),
    });

    const tasks: Task[] = [
        // Ta pati 10 val. užduotis su terminu po 3 d. abiejose organizacijose:
        // A (2 val./d.): 4 d. × 2 = 8 val. < 10 -> „rizika nespėti“; B (4 val./d.): 16 val. -> rizikos nėra.
        task('task-a-1', 'org-a', 'user-a-jonas', 'Kursinio darbo III dalis', 3, 'high', 'in-progress', 10, 'Backend, Docker ir architektūros dokumentas'),
        task('task-a-2', 'org-a', 'user-a-jonas', 'Pasiruošti koliokviumui', 7, 'medium', 'todo', null, 'Pakartoti SOLID ir projektavimo šablonus'),
        task('task-a-3', 'org-a', 'user-a-jonas', 'Parengti Java laboratorinį darbą', -2, 'high', 'todo', null, 'Užbaigti programą ir ataskaitą'),
        task('task-a-4', 'org-a', 'user-a-jonas', 'Pakartoti duomenų struktūras', 1, 'low', 'done', 3),
        task('task-a-5', 'org-a', 'user-a-rasa', 'Matematikos namų darbai', 5, 'medium', 'todo', 4),
        task('task-b-1', 'org-b', 'user-b-ema', 'Kursinio darbo III dalis', 3, 'high', 'in-progress', 10, 'Backend, Docker ir architektūros dokumentas'),
        task('task-b-2', 'org-b', 'user-b-ema', 'Atlikti duomenų bazių užduotį', 6, 'low', 'in-progress', null, 'Sukurti SQL užklausas'),
    ];
    tasks.forEach(item => repos.tasks.insert(item));
    return true;
}
