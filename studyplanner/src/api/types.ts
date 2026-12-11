// API duomenų tipai (atitinka server/src/domain/types.ts).
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in-progress' | 'done';
export type Role = 'admin' | 'member';

export interface TaskStep {
  title: string;
  hours: number;
}

export interface Task {
  id: string;
  tenantId: string;
  ownerId: string;
  title: string;
  description: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  estimatedHours: number | null;
  steps: TaskStep[];
  overdue: boolean;
  atRisk: boolean;
  availableHours: number;
}

export interface TenantSettings {
  studyHoursPerDay: number;
  aiEnabled: boolean;
}

export interface TaskList {
  today: string;
  settings: TenantSettings;
  progress: number;
  tasks: Task[];
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  tenantId: string;
  tenantName: string;
}

export interface Session {
  token: string;
  user: SessionUser;
}

export interface TaskForm {
  title: string;
  description: string;
  dueDate: string;
  priority: TaskPriority;
  estimatedHours: string;
}
