import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Role, TenantSettings } from '../api/types';

interface Props {
  role: Role;
  tenantName: string;
  settings: TenantSettings;
  onSave: (settings: TenantSettings) => Promise<void>;
}

// Organizacijos nustatymai. Narys juos mato, bet keisti gali tik administratorius –
// tai tikrina SERVERIS (403), o sąsaja tik paslepia mygtuką.
export function SettingsPanel({ role, tenantName, settings, onSave }: Props) {
  const [hours, setHours] = useState(String(settings.studyHoursPerDay));
  const [aiEnabled, setAiEnabled] = useState(settings.aiEnabled);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      await onSave({ studyHoursPerDay: Number(hours), aiEnabled });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <h2>Organizacijos nustatymai – {tenantName}</h2>
      {role === 'admin' ? (
        <form onSubmit={handleSubmit} className="settings-form">
          <label>
            Mokymosi valandų per dieną
            <input type="number" min={1} max={12} step={1} value={hours} onChange={e => setHours(e.target.value)} />
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={aiEnabled} onChange={e => setAiEnabled(e.target.checked)} />
            Leisti DI žingsnių pasiūlymus
          </label>
          <button type="submit" className="primary-button" disabled={saving}>
            Išsaugoti nustatymus
          </button>
        </form>
      ) : (
        <p className="muted">
          Mokymosi valandų per dieną: <strong>{settings.studyHoursPerDay}</strong> · DI pasiūlymai:{' '}
          <strong>{settings.aiEnabled ? 'įjungti' : 'išjungti'}</strong>. Nustatymus keičia administratorius.
        </p>
      )}
    </section>
  );
}
