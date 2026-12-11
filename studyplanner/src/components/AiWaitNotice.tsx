import { useEffect, useState } from 'react';
import { AI_MAX_WAIT_SECONDS } from '../api/aiLimits';

function formatSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

// Rodomas, kol laukiama DI atsakymo. Komponentas sukuriamas paspaudus mygtuką,
// todėl laikmatis visada skaičiuoja nuo užklausos pradžios.
export function AiWaitNotice() {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(seconds => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const maxMinutes = Math.round(AI_MAX_WAIT_SECONDS / 60);
  const slow = elapsed >= 90;

  return (
    <div className="message info inline" role="status" aria-live="polite">
      DI generuoja žingsnius. Tai gali užtrukti iki {maxMinutes} min. – nepalikite puslapio.{' '}
      <span className="muted">
        Laukiama {formatSeconds(Math.min(elapsed, AI_MAX_WAIT_SECONDS))} iš {formatSeconds(AI_MAX_WAIT_SECONDS)}
        {slow ? ' – DI paslauga atsako lėtai; laikinos klaidos atveju sistema automatiškai bando dar kartą' : ''}
      </span>
    </div>
  );
}
