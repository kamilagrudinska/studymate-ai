import { useMemo, useState } from 'react';
import type { Session } from './api/types';
import { ApiClient } from './api/client';
import { LoginPage } from './pages/LoginPage';
import { TasksPage } from './pages/TasksPage';
import './App.css';

const SESSION_KEY = 'studyplanner-session';

// Naršyklėje saugomas tik žetonas ir rodomas vardas – duomenys yra serveryje.
function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [notice, setNotice] = useState('');

  function handleLogin(next: Session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setNotice('');
    setSession(next);
  }

  function handleLogout(message = '') {
    localStorage.removeItem(SESSION_KEY);
    setNotice(message);
    setSession(null);
  }

  const client = useMemo(
    () => (session ? new ApiClient(session.token, () => handleLogout('Sesija baigėsi, prisijunkite iš naujo.')) : null),
    [session],
  );

  if (!session || !client) {
    return <LoginPage onLogin={handleLogin} notice={notice} />;
  }

  return <TasksPage client={client} user={session.user} onLogout={() => handleLogout()} />;
}

export default App;
