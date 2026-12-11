import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { ApiClient } from '../api/client';
import type { SessionUser, Task, TaskForm, TaskList, TaskPriority, TaskStatus, TaskStep, TenantSettings } from '../api/types';
import { SettingsPanel } from '../components/SettingsPanel';
import { StepSuggestions } from '../components/StepSuggestions';
import { AiWaitNotice } from '../components/AiWaitNotice';

interface Props {
  client: ApiClient;
  user: SessionUser;
  onLogout: () => void;
}

const emptyForm: TaskForm = { title: '', description: '', dueDate: '', priority: 'medium', estimatedHours: '' };

const priorityNames: Record<TaskPriority, string> = { low: 'Žemas', medium: 'Vidutinis', high: 'Aukštas' };
const statusNames: Record<TaskStatus, string> = { todo: 'Neatlikta', 'in-progress': 'Vykdoma', done: 'Atlikta' };

// Sąsaja neskaičiuoja verslo taisyklių: vėlavimą, riziką, rikiavimą ir pažangą
// apskaičiuoja serveris (pagrindinis modulis), čia jie tik atvaizduojami.
export function TasksPage({ client, user, onLogout }: Props) {
  const [data, setData] = useState<TaskList | null>(null);
  const [form, setForm] = useState<TaskForm>({ ...emptyForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [suggestions, setSuggestions] = useState<{ taskId: string; steps: TaskStep[] } | null>(null);
  const [loadingAi, setLoadingAi] = useState<string | null>(null);
  // Sinchroninis užraktas: neleidžia pradėti antros DI užklausos dar prieš
  // React atnaujinant mygtukų būseną (pvz., greitas dvigubas paspaudimas).
  const aiRequestInFlight = useRef(false);
  const [aiError, setAiError] = useState<{ taskId: string; message: string } | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const reload = useCallback(async () => {
    try {
      setData(await client.listTasks());
    } catch (err) {
      setError(messageOf(err));
    }
  }, [client]);

  // Pradinis užduočių įkėlimas. Būsena keičiama tik gavus atsakymą; jis ignoruojamas,
  // jei komponentas jau pašalintas arba pasikeitė organizacija.
  useEffect(() => {
    let active = true;
    client.listTasks().then(
      list => { if (active) setData(list); },
      err => { if (active) setError(messageOf(err)); },
    );
    return () => { active = false; };
  }, [client]);

  async function run(action: () => Promise<unknown>, successMessage: string) {
    setError('');
    setSuccess('');
    try {
      await action();
      setSuccess(successMessage);
      await reload();
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      title: form.title,
      description: form.description,
      dueDate: form.dueDate,
      priority: form.priority,
      estimatedHours: form.estimatedHours === '' ? null : Number(form.estimatedHours),
    };
    const ok = await run(
      () => (editingId ? client.updateTask(editingId, payload) : client.createTask(payload)),
      editingId ? 'Užduotis atnaujinta' : 'Užduotis sukurta',
    );
    if (ok) {
      setForm({ ...emptyForm });
      setEditingId(null);
    }
  }

  function handleEdit(task: Task) {
    setEditingId(task.id);
    setForm({
      title: task.title,
      description: task.description,
      dueDate: task.dueDate,
      priority: task.priority,
      estimatedHours: task.estimatedHours === null ? '' : String(task.estimatedHours),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleDelete(taskId: string) {
    if (!window.confirm('Ar tikrai norite pašalinti užduotį?')) return;
    await run(() => client.deleteTask(taskId), 'Užduotis pašalinta');
  }

  async function handleSuggest(taskId: string) {
    // Vienu metu vykdoma tik viena DI užklausa (su pakartojimais ji gali trukti iki 4 min.).
    if (aiRequestInFlight.current) return;
    aiRequestInFlight.current = true;
    setError('');
    setSuccess('');
    setAiError(null);
    setLoadingAi(taskId);
    try {
      const result = await client.suggestSteps(taskId);
      setSuggestions({ taskId, steps: result.steps });
    } catch (err) {
      // DI klaida neblokuoja kitų funkcijų – parodomas pranešimas prie užduoties.
      setAiError({ taskId, message: `${messageOf(err)} Kitos funkcijos veikia įprastai – darbo trukmę galite įvesti ranka.` });
    } finally {
      aiRequestInFlight.current = false;
      setLoadingAi(null);
    }
  }

  async function handleAcceptSteps(taskId: string, steps: TaskStep[]) {
    const ok = await run(() => client.saveSteps(taskId, steps), 'Žingsniai įtraukti į planą');
    if (ok) setSuggestions(null);
  }

  async function handleSaveSettings(settings: TenantSettings) {
    await run(() => client.updateSettings(settings), 'Organizacijos nustatymai išsaugoti');
  }

  const tasks = data?.tasks ?? [];
  const visibleTasks = statusFilter === 'all' ? tasks : tasks.filter(task => task.status === statusFilter);
  const doneCount = tasks.filter(task => task.status === 'done').length;
  const progress = data?.progress ?? 0;

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>StudyPlanner</h1>
          <p>{user.tenantName}</p>
        </div>
        <div className="user-box">
          <span>
            {user.name} · <strong>{user.role === 'admin' ? 'administratorius' : 'narys'}</strong>
          </span>
          <button className="secondary-button" onClick={onLogout}>
            Atsijungti
          </button>
        </div>
      </header>

      <main className="container">
        <section className="progress-card">
          <div className="progress-heading">
            <h2>{user.role === 'admin' ? 'Organizacijos pažanga' : 'Mano pažanga'}</h2>
            <strong>{progress.toFixed(1)} %</strong>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <p>
            Atlikta {doneCount} iš {tasks.length} užduočių
          </p>
        </section>

        {error && <div className="message error">{error}</div>}
        {success && <div className="message success">{success}</div>}

        {data && (
          <SettingsPanel
            key={`${data.settings.studyHoursPerDay}-${data.settings.aiEnabled}`}
            role={user.role}
            tenantName={user.tenantName}
            settings={data.settings}
            onSave={handleSaveSettings}
          />
        )}

        <section className="card">
          <h2>{editingId ? 'Redaguoti užduotį' : 'Nauja užduotis'}</h2>
          <form onSubmit={handleSubmit} className="task-form" noValidate>
            <label>
              Pavadinimas
              <input
                value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })}
                placeholder="Pvz., Parengti Java laboratorinį darbą"
              />
            </label>
            <label>
              Aprašymas
              <textarea
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
                placeholder="Užduoties aprašymas"
                rows={3}
              />
            </label>
            <div className="form-row three">
              <label>
                Terminas
                <input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} />
              </label>
              <label>
                Prioritetas
                <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value as TaskPriority })}>
                  <option value="low">Žemas</option>
                  <option value="medium">Vidutinis</option>
                  <option value="high">Aukštas</option>
                </select>
              </label>
              <label>
                Darbo trukmė, val. (nebūtina)
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={form.estimatedHours}
                  onChange={e => setForm({ ...form, estimatedHours: e.target.value })}
                />
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="primary-button">
                {editingId ? 'Išsaugoti pakeitimus' : 'Pridėti užduotį'}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setEditingId(null);
                    setForm({ ...emptyForm });
                  }}
                >
                  Atšaukti
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="card">
          <div className="list-heading">
            <h2>{user.role === 'admin' ? 'Organizacijos užduotys' : 'Mano užduotys'} ({tasks.length})</h2>
            <label className="filter">
              Būsena
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as 'all' | TaskStatus)}>
                <option value="all">Visos</option>
                {Object.entries(statusNames).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="sort-hint">Rikiavimas: vėluojančios, rizikingos, prioritetas, terminas. Šiandien: {data?.today}</p>

          {visibleTasks.length === 0 ? (
            <p className="empty-state">Užduočių nėra.</p>
          ) : (
            <div className="task-list">
              {visibleTasks.map(task => (
                <article className="task-item" key={task.id}>
                  <div className="task-row">
                    <div className="task-details">
                      <div className="task-title-row">
                        <h3>{task.title}</h3>
                        <span className={`priority priority-${task.priority}`}>{priorityNames[task.priority]}</span>
                      </div>
                      {task.description && <p>{task.description}</p>}
                      <div className="task-meta">
                        <span>Terminas: {task.dueDate}</span>
                        {task.estimatedHours !== null && (
                          <span>
                            Reikia {task.estimatedHours} val. / galima {task.availableHours} val.
                          </span>
                        )}
                        {task.overdue && <span className="overdue">Vėluoja!</span>}
                        {task.atRisk && <span className="at-risk">Rizika nespėti</span>}
                      </div>
                      {task.steps.length > 0 && (
                        <ol className="steps">
                          {task.steps.map(step => (
                            <li key={step.title}>
                              {step.title} <span className="muted">({step.hours} val.)</span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>

                    <div className="task-controls">
                      <select
                        value={task.status}
                        onChange={e =>
                          void run(() => client.changeStatus(task.id, e.target.value as TaskStatus), 'Būsena pakeista')
                        }
                      >
                        {Object.entries(statusNames).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      {data?.settings.aiEnabled && task.status !== 'done' && (
                        <button
                          className="ai-button"
                          onClick={() => handleSuggest(task.id)}
                          disabled={loadingAi !== null}
                          aria-busy={loadingAi === task.id}
                          title={
                            loadingAi !== null && loadingAi !== task.id
                              ? 'Palaukite, kol bus baigtas kitos užduoties DI generavimas'
                              : undefined
                          }
                        >
                          {loadingAi === task.id ? 'DI generuoja žingsnius…' : 'DI žingsniai'}
                        </button>
                      )}
                      <button className="secondary-button" onClick={() => handleEdit(task)}>
                        Redaguoti
                      </button>
                      <button className="delete-button" onClick={() => handleDelete(task.id)}>
                        Šalinti
                      </button>
                    </div>
                  </div>

                  {loadingAi === task.id && <AiWaitNotice />}

                  {aiError?.taskId === task.id && <div className="message error inline">{aiError.message}</div>}

                  {suggestions?.taskId === task.id && (
                    <StepSuggestions
                      initialSteps={suggestions.steps}
                      onAccept={steps => handleAcceptSteps(task.id, steps)}
                      onCancel={() => setSuggestions(null)}
                    />
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Įvyko klaida';
}
