// Paleidimo taškas: konfigūracija iš aplinkos -> sistemos surinkimas -> HTTP serveris.
import { loadConfig } from './config.ts';
import { createSystem } from './bootstrap.ts';
import { createApp } from './app.ts';

const config = loadConfig();
const system = createSystem(config);
const server = createApp(system, { logRequests: true });

server.listen(config.port, () => {
    console.log(`[api] StudyPlanner API klauso prievado ${config.port}`);
    console.log(`[api] DB: ${config.dbPath}; DI: ${config.aiProvider}${config.aiModel ? ` (${config.aiModel})` : ''}; laiko juosta: ${config.timeZone}`);
});

// Tvarkingas sustabdymas (docker stop siunčia SIGTERM).
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
        console.log(`[api] gautas ${signal}, stabdoma...`);
        server.close(() => {
            system.db.close();
            process.exit(0);
        });
    });
}
