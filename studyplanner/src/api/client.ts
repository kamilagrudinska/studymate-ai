// Vienintelė vieta, kur sąsaja kreipiasi į serverį.
// Kiekviena užklausa siunčia žetoną Authorization antraštėje.
// Organizacija (tenant) niekada nesiunčiama – serveris ją nustato iš žetono.
import type { Session, Task, TaskList, TaskStatus, TaskStep, TenantSettings } from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface TaskPayload {
  title: string;
  description: string;
  dueDate: string;
  priority: string;
  estimatedHours: number | null;
}

export class ApiClient {
  private readonly token: string;
  private readonly onUnauthorized: () => void;

  constructor(token: string, onUnauthorized: () => void) {
    this.token = token;
    this.onUnauthorized = onUnauthorized;
  }

  static async login(email: string, password: string): Promise<Session> {
    return request<Session>('POST', '/api/auth/login', undefined, { email, password });
  }

  listTasks(): Promise<TaskList> {
    return this.call<TaskList>('GET', '/api/tasks');
  }

  createTask(payload: TaskPayload): Promise<Task> {
    return this.call<Task>('POST', '/api/tasks', payload);
  }

  updateTask(id: string, payload: TaskPayload): Promise<Task> {
    return this.call<Task>('PUT', `/api/tasks/${id}`, payload);
  }

  changeStatus(id: string, status: TaskStatus): Promise<Task> {
    return this.call<Task>('PATCH', `/api/tasks/${id}/status`, { status });
  }

  deleteTask(id: string): Promise<void> {
    return this.call<void>('DELETE', `/api/tasks/${id}`);
  }

  suggestSteps(id: string): Promise<{ steps: TaskStep[] }> {
    return this.call<{ steps: TaskStep[] }>('POST', `/api/tasks/${id}/suggest-steps`);
  }

  saveSteps(id: string, steps: TaskStep[]): Promise<Task> {
    return this.call<Task>('PUT', `/api/tasks/${id}/steps`, { steps });
  }

  updateSettings(settings: TenantSettings): Promise<TenantSettings> {
    return this.call<TenantSettings>('PUT', '/api/organization/settings', settings);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      return await request<T>(method, path, this.token, body);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) this.onUnauthorized();
      throw error;
    }
  }
}

async function request<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Serveris nepasiekiamas. Patikrinkite, ar paleistas API.');
  }

  if (response.status === 204) return undefined as T;

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'ERROR',
      data?.error?.message ?? fallbackMessage(response.status),
    );
  }
  return data as T;
}

// Kai atsakymas ne iš API (pvz., nginx 504 HTML puslapis), parodomas suprantamas pranešimas.
function fallbackMessage(status: number): string {
  if (status === 504) return 'Serveris per ilgai laukė atsakymo. Bandykite vėliau.';
  return `Klaida (HTTP ${status})`;
}
