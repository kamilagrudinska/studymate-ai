# StudyPlanner – naudotojo sąsaja (React + TypeScript + Vite)

Sąsaja kviečia API (`src/api/client.ts`). Verslo logika (taisyklės, izoliacija, rolės) yra serveryje (`../server`).
Paleidimo instrukcijos – projekto šakniniame [README](../README.md).

- `npm run dev` – kūrimo serveris (http://localhost:5173), `/api` persiunčiamas į `http://localhost:3000`.
- `npm run build` – produkcinis surinkimas (naudojamas `Dockerfile`).
