import { useState } from 'react';
import type { TaskStep } from '../api/types';

interface Props {
  initialSteps: TaskStep[];
  onAccept: (steps: TaskStep[]) => Promise<void>;
  onCancel: () => void;
}

// DI pasiūlyti žingsniai rodomi peržiūrai: naudotojas gali juos redaguoti,
// pašalinti arba atmesti. Į užduotį jie įrašomi tik paspaudus „Priimti“.
export function StepSuggestions({ initialSteps, onAccept, onCancel }: Props) {
  const [steps, setSteps] = useState<TaskStep[]>(initialSteps);
  const [saving, setSaving] = useState(false);

  function change(index: number, patch: Partial<TaskStep>) {
    setSteps(current => current.map((step, i) => (i === index ? { ...step, ...patch } : step)));
  }

  async function accept() {
    setSaving(true);
    try {
      await onAccept(steps);
    } finally {
      setSaving(false);
    }
  }

  const total = steps.reduce((sum, step) => sum + (Number.isFinite(step.hours) ? step.hours : 0), 0);

  return (
    <div className="suggestions">
      <p className="muted">DI pasiūlymas – peržiūrėkite ir pataisykite prieš priimdami:</p>
      {steps.map((step, index) => (
        <div className="suggestion-row" key={index}>
          <input value={step.title} onChange={e => change(index, { title: e.target.value })} />
          <input
            type="number"
            min={0.25}
            max={40}
            step={0.25}
            value={step.hours}
            onChange={e => change(index, { hours: Number(e.target.value) })}
          />
          <span className="muted">val.</span>
          <button type="button" className="delete-button" onClick={() => setSteps(steps.filter((_, i) => i !== index))}>
            ✕
          </button>
        </div>
      ))}
      <div className="form-actions">
        <span className="muted">Iš viso: {total} val.</span>
        <button type="button" className="primary-button" onClick={accept} disabled={saving}>
          Priimti žingsnius
        </button>
        <button type="button" className="secondary-button" onClick={onCancel}>
          Atmesti
        </button>
      </div>
    </div>
  );
}
