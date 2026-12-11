// SQLite duomenų bazė (Node.js įtaisytas modulis node:sqlite).
// Visa būsena laikoma DB faile (Docker tome), ne serverio proceso atmintyje.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDatabase(path: string): DatabaseSync {
    if (path !== ':memory:') {
        mkdirSync(dirname(path), { recursive: true });
    }
    const db = new DatabaseSync(path);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');
    if (path !== ':memory:') {
        // WAL leidžia keliems procesams (pvz., dviem API konteineriams) dirbti su ta pačia DB.
        db.exec('PRAGMA journal_mode = WAL;');
    }
    migrate(db);
    return db;
}

function migrate(db: DatabaseSync): void {
    db.exec(`
        CREATE TABLE IF NOT EXISTS tenants (
            id                   TEXT PRIMARY KEY,
            name                 TEXT NOT NULL,
            study_hours_per_day  INTEGER NOT NULL DEFAULT 3,
            ai_enabled           INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS users (
            id             TEXT PRIMARY KEY,
            tenant_id      TEXT NOT NULL REFERENCES tenants(id),
            email          TEXT NOT NULL UNIQUE,
            name           TEXT NOT NULL,
            role           TEXT NOT NULL CHECK (role IN ('admin', 'member')),
            password_hash  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id               TEXT PRIMARY KEY,
            tenant_id        TEXT NOT NULL REFERENCES tenants(id),
            owner_id         TEXT NOT NULL REFERENCES users(id),
            title            TEXT NOT NULL,
            description      TEXT NOT NULL DEFAULT '',
            due_date         TEXT NOT NULL,
            priority         TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
            status           TEXT NOT NULL CHECK (status IN ('todo', 'in-progress', 'done')),
            estimated_hours  REAL,
            steps_json       TEXT NOT NULL DEFAULT '[]',
            created_at       TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_tasks_tenant_owner ON tasks (tenant_id, owner_id);
    `);
}
