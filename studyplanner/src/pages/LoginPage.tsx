import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Session } from '../api/types';
import { ApiClient } from '../api/client';

interface Props {
  onLogin: (session: Session) => void;
  notice: string;
}

const DEMO_ACCOUNTS = [
  { label: 'A – administratorė', email: 'admin@vu.lt', password: 'Admin123!' },
  { label: 'A – studentas Jonas', email: 'jonas@vu.lt', password: 'Studentas123!' },
  { label: 'B – administratorius', email: 'admin@ktu.lt', password: 'Admin123!' },
  { label: 'B – studentė Ema', email: 'ema@ktu.lt', password: 'Studentas123!' },
];

export function LoginPage({ onLogin, notice }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      onLogin(await ApiClient.login(email, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nepavyko prisijungti');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <section className="card login-card">
        <h1>StudyPlanner</h1>
        <p className="muted">Mokymosi planavimo sistema organizacijoms</p>

        {notice && <div className="message error">{notice}</div>}
        {error && <div className="message error">{error}</div>}

        <form onSubmit={handleSubmit} className="task-form">
          <label>
            El. paštas
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" />
          </label>
          <label>
            Slaptažodis
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          <button type="submit" className="primary-button" disabled={loading}>
            {loading ? 'Jungiamasi...' : 'Prisijungti'}
          </button>
        </form>

        <div className="demo-accounts">
          <p className="muted">Demonstracinės paskyros:</p>
          {DEMO_ACCOUNTS.map(account => (
            <button
              key={account.email}
              type="button"
              className="secondary-button"
              onClick={() => {
                setEmail(account.email);
                setPassword(account.password);
              }}
            >
              {account.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
