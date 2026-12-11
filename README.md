# StudyPlanner – mokymosi planavimo SaaS sistema

Kelioms organizacijoms (klientams) skirta mokymosi užduočių planavimo sistema. Studentai kuria užduotis su terminais ir prioritetais, o sistema:

- nustato vėluojančias užduotis;
- pagal organizacijos nustatymą (kiek valandų per dieną studentas gali skirti mokymuisi) pažymi užduotis, kurių **rizika nespėti** yra didelė;
- surikiuoja užduotis ir apskaičiuoja pažangą;
- su DI pagalba pasiūlo, kaip didelę užduotį suskaidyti į žingsnius su trukmėmis.

| Dokumentas | Vieta |
|---|---|
| **III etapo architektūros dokumentas** | [`docs/Architekturos-dokumentas.docx`](docs/Architekturos-dokumentas.docx) (tas pats turinys: [`docs/ARCHITEKTURA.md`](docs/ARCHITEKTURA.md)) |
| I etapo projektavimo dokumentas | [`StudyPlanner.pdf`](StudyPlanner.pdf) |
| Kokybės atributų bandymų rezultatai | [`docs/rezultatai/`](docs/rezultatai/) |

## Architektūra trumpai

```
Naršyklė ──> web (nginx + React) ──/api──> api (Node.js 22, REST, be būsenos) ──> SQLite (Docker tomas /data)
                                                    └──> DI paslauga (Gemini / OpenAI), nebūtina
```

- `studyplanner/` – React + TypeScript sąsaja. Joje nėra verslo logikos, ji tik kviečia API.
- `server/` – API ir **pagrindinis modulis** (`server/src/domain/`). Išorinių npm priklausomybių nėra: naudojami Node.js 22 įtaisyti `node:http`, `node:sqlite`, `node:crypto`, `node:test` ir `fetch`.

## Reikalingi įrankiai

| Įrankis | Versija | Kam |
|---|---|---|
| Docker Desktop (su Docker Compose v2) | 4.x / Compose 2.20+ | Sistemos paleidimui konteineriuose |
| Node.js | **22.18 ar naujesnė** (išbandyta su 22.22.3) | Testams ir paleidimui be Docker |

## Paleidimas (viena komanda)

Pradinis paruošimas (vieną kartą):

```bash
cp .env.example .env        # Windows PowerShell: copy .env.example .env
```

`.env` faile **privaloma** įrašyti `JWT_SECRET`: numatytosios reikšmės nėra, o pavyzdinės ar per paprastos reikšmės atmetamos. Atsitiktinį raktą sugeneruoja komanda:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

DI funkcijai `.env` faile įrašykite `AI_API_KEY` (žr. žemiau).

**Paleidimas:**

```bash
docker compose up --build
```

Patikra: `docker compose ps` – `api` turi būti `healthy`. Atidarykite **http://localhost:8080**. Sustabdymas: `Ctrl+C` arba `docker compose down`. Duomenys išlieka Docker tome `studyplanner-data` (visiškai išvalyti: `docker compose down -v`).

### Konfigūracija per aplinkos kintamuosius

`docker-compose.yml` perduoda API konteineriui reikšmes iš `.env`, o kode jos skaitomos vienoje vietoje: `server/src/config.ts`.

| Kintamasis | Numatyta | Paskirtis |
|---|---|---|
| `JWT_SECRET` | – (privaloma, ≥16 simb., atsitiktinė; pavyzdinės reikšmės atmetamos) | Prisijungimo žetonų parašo raktas |
| `DB_PATH` | `/data/studyplanner.db` | SQLite failas Docker tome |
| `APP_TIMEZONE` | `Europe/Vilnius` | Pagal ją nustatoma „šiandienos“ data |
| `SEED_DEMO_DATA` | `true` | Ar sukurti demonstracines organizacijas |
| `AI_PROVIDER` | `gemini` | `gemini`, `openai` arba `none` |
| `AI_API_KEY` | tuščia | DI raktas. Jei tuščias, DI funkcija išjungta, kitos funkcijos veikia |
| `AI_MODEL` | `gemini-2.5-flash` / `gpt-4o-mini` | Modelio pavadinimas. DI bandymuose ir Docker patikroje naudotas `gemini-flash-latest` |
| `AI_TIMEOUT_MS` | `120000` | Vienos DI modelio užklausos laiko limitas (ms). Nemokamo plano modeliai gali atsakyti per ~1 min. ir ilgiau |
| `WEB_PORT` | `8080` | Naršyklės prievadas |

**DI raktas:** nemokamą Gemini raktą galima gauti https://aistudio.google.com/apikey. Įrašykite jį į `.env` (`AI_API_KEY=...`) ir paleiskite `docker compose up --build` iš naujo. Raktas niekada nekeliamas į Git (`.env` yra `.gitignore`).

**DI laiko limitai ir pakartojimai.**

- Viena modelio užklausa nutraukiama po `AI_TIMEOUT_MS` (numatyta 120 s; negali viršyti 240 s).
- Laikinos tiekėjo klaidos (HTTP 429, 500, 502, 503, 504 ir tinklo klaida) kartojamos iki 2 kartų. Laukiama tiek, kiek nurodo `Retry-After` / Gemini `retryDelay`, kitaip 2 s, tada 4 s (su atsitiktinumu 50–100 %). Jei tiekėjas liepia laukti ilgiau nei 30 s (pvz., baigta dienos kvota), nekartojama.
- Nuolatinės klaidos (400, 401, 403, 404 – blogas raktas, modelis ar užklausa) ir viršytas laiko limitas nekartojami.
- Netinkamas modelio atsakymas (502) kartojamas 1 kartą.
- Visi bandymai ir laukimai telpa į bendrą **240 s** biudžetą (`AI_TOTAL_BUDGET_MS`, `server/src/config.ts`): kiekvienas kvietimas gauna `min(AI_TIMEOUT_MS, likęs laikas)`, o pakartojimas, kuris nebetelpa, neatliekamas.
- Nginx `suggest-steps` maršrutui laukia 300 s (kitiems `/api/` – 60 s), todėl užklausos nenutraukia anksčiau už API.
- Kol laukiama, sąsaja rodo „DI generuoja žingsnius…“, pranešimą „gali užtrukti iki 4 min.“ ir laikmatį; visi DI mygtukai išjungti, todėl pakartotinės užklausos pradėti negalima.
- Kiekviena nepavykusi DI užklausa registruojama API žurnale (`docker compose logs api`): tiekėjo HTTP būsena, klaidos kodas ir pranešimas (pvz., `HTTP 503 (UNAVAILABLE: The model is overloaded…)`), trukmė ir sprendimas kartoti ar ne. Antraštės neregistruojamos, o tekstas išvalomas nuo bet ko, kas panašu į API raktą.

## Demonstracinės paskyros

| Organizacija | Nustatymas | Naudotojas | Slaptažodis | Rolė |
|---|---|---|---|---|
| A – VU studentų grupė | 2 val./d. | `admin@vu.lt` | `Admin123!` | administratorė |
| A | | `jonas@vu.lt` | `Studentas123!` | narys |
| A | | `rasa@vu.lt` | `Studentas123!` | narė |
| B – KTU studentų grupė | 4 val./d. | `admin@ktu.lt` | `Admin123!` | administratorius |
| B | | `ema@ktu.lt` | `Studentas123!` | narė |

Prisijungimo lange paskyras galima pasirinkti mygtukais. Užduočių terminai skaičiuojami nuo paleidimo dienos.

## Demonstravimo scenarijus (III etapas)

1. **Pagrindinis veiksmas.** Prisijunkite `jonas@vu.lt`. Užduotis „Kursinio darbo III dalis“ (reikia 10 val., terminas po 3 d.) pažymėta **„Rizika nespėti“**, nes liko 4 d. × 2 val. = 8 val.
2. **Kliento nustatymas.** Prisijunkite `ema@ktu.lt` (B). Ta pati užduotis čia **be rizikos**, nes B organizacijoje 4 × 4 = 16 val.
3. **Rolės.** `admin@vu.lt` pakeičia valandų skaičių į 3: Jono užduotis tampa nerizikinga (12 val.), o B organizacijoje niekas nepasikeičia. Narys `jonas@vu.lt` nustatymų formos nemato, o tiesioginė užklausa jam grąžina **403** (žr. `curl` pavyzdį žemiau).
4. **Klientų izoliacija.** Jono žetonu bandoma skaityti B užduotį `task-b-1`. Serveris grąžina **404**.
5. **DI žingsniai.** Paspaudus „DI žingsniai“, DI pasiūlo žingsnius (laukiant rodomas laikmatis, atsakymas gali užtrukti iki 4 min.). Juos galima redaguoti, o „Priimti“ įrašo planą, ir žingsnių valandų suma tampa užduoties darbo trukme. Jei DI rakto nėra arba atsakymas netinkamas, rodomas pranešimas, o visa kita veikia.
6. **Testai:** `cd server && npm test`.

### API patikra iš komandinės eilutės (bash / Git Bash)

```bash
TOKEN=$(curl -s -X POST localhost:8080/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"jonas@vu.lt","password":"Studentas123!"}' | sed -E 's/.*"token":"([^"]+)".*/\1/')

curl -i localhost:8080/api/tasks/task-b-1 -H "authorization: Bearer $TOKEN"              # 404 – kita organizacija
curl -i -X PUT localhost:8080/api/organization/settings -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"studyHoursPerDay":12,"aiEnabled":true}'     # 403 – narys ne administratorius
```

## Testai ir kokybės atributų bandymai

Visos komandos vykdomos aplanke `server/` (reikia tik Node.js 22.18+, `npm install` nereikia):

| Komanda | Ką tikrina | Rezultatas išsaugomas |
|---|---|---|
| `npm test` | Visi 140 testų: II etapo pagrindinio modulio testai, izoliacija, rolės, DI, saugumas, patikimumas, JWT rakto konfigūracija, DI vertinimo taisyklės | – |
| `npm run test:reliability` | **Patikimumas** (pagrindinis atributas): taisyklės, DI gedimai, duomenų išlikimas, API be būsenos | `docs/rezultatai/patikimumas.txt` |
| `npm run test:security` | **Saugumas** (antras atributas): 17 atakos scenarijų | `docs/rezultatai/saugumas.txt` |
| `AI_API_KEY=... npm run ai:eval` | DI atsakymų kokybė su tikru modeliu, 6 projekto pavyzdžiai, kriterijai K1–K5: formatas, aktualumas, temų aprėptis, konkretumas, trukmė (`scripts/aiQuality.ts`). Ataskaitoje – ir DI paslaugos klaidos bei pakartojimai | `docs/rezultatai/di-vertinimas.md` (perrašomas; kitas failas – `AI_EVAL_OUTPUT=...`) |

Windows PowerShell: `$env:AI_API_KEY="..."; $env:AI_MODEL="gemini-flash-latest"; $env:AI_EVAL_OUTPUT="../docs/rezultatai/di-vertinimas-N-bandymas.md"; npm run ai:eval` (N – naujo bandymo numeris).
Be `AI_EVAL_OUTPUT` ataskaita įrašoma į `docs/rezultatai/di-vertinimas.md` ir perrašo galutinį rezultatą.

### Faktiniai rezultatai (pateikimo versija)

| Patikra | Rezultatas | Įrodymas |
|---|---|---|
| Serverio automatiniai testai (`npm test`) | 140/140 | – |
| Patikimumo bandymas | 100/100 | `docs/rezultatai/patikimumas.txt` |
| Saugumo bandymas | 17/17 atakų užblokuota | `docs/rezultatai/saugumas.txt` |
| Frontend `npm run lint`, `npm run build` | sėkmingi | – |
| Docker Compose | surinkimas ir paleidimas sėkmingi, `api` – healthy, sąsaja per 8080 | `docs/rezultatai/docker-patikra.txt` (`docker compose ps` išvestis) |
| Rankinė funkcionalumo patikra | užduotys, validacija, izoliacija, rolės, organizacijos nustatymai, duomenų išlikimas po `docker compose down` / `up -d`; DI žingsnių generavimas, redagavimas, šalinimas, priėmimas, laukimo laikmatis ir mygtukų išjungimas | rankinė patikra naršyklėje |
| DI kokybė (`gemini-flash-latest`, K1–K5, tikslas ≥ 80 %) | I – 4/6 (66,7 %), II – 4/6 (66,7 %), **III – 5/6 (83,3 %), tikslas pasiektas** | `docs/rezultatai/di-vertinimas-1/2/3-bandymas.md`; galutinis – `di-vertinimas.md` |

I ir II bandymuose nesėkmės lėmė Gemini HTTP 503 ir vienas K5 neatitikimas. Po jų pridėti laikinų klaidų pakartojimai ir patobulintas prompt'as. III bandyme vienas pavyzdys nepavyko dėl Gemini API kvotos (HTTP 429, `Retry-After` ≈ 8,7 val.) ir įskaitytas kaip nesėkmingas. Išsamiau ir ribojimai – `docs/ARCHITEKTURA.md`, skyrius „Papildomų balų įrodymai“.

## Paleidimas be Docker (kūrimui)

```bash
# 1 terminalas – API (http://localhost:3000)
cd server
export JWT_SECRET=$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")
npm run dev
# PowerShell: $env:JWT_SECRET = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"; npm run dev

# 2 terminalas – sąsaja (http://localhost:5173), /api persiunčiamas į :3000
cd studyplanner
npm install
npm run dev
```

## API

| Metodas ir kelias | Rolė | Aprašymas |
|---|---|---|
| `POST /api/auth/login` | – | Grąžina žetoną (`token`) ir naudotoją |
| `GET /api/tasks` | narys / admin | Užduotys su `overdue`, `atRisk`, surikiuotos, ir pažanga |
| `POST /api/tasks` | narys / admin | Sukurti užduotį |
| `GET` / `PUT` / `DELETE /api/tasks/:id` | savininkas / admin | Peržiūrėti, redaguoti, šalinti |
| `PATCH /api/tasks/:id/status` | savininkas / admin | Pakeisti būseną |
| `POST /api/tasks/:id/suggest-steps` | savininkas / admin | DI pasiūlymas (neišsaugomas) |
| `PUT /api/tasks/:id/steps` | savininkas / admin | Išsaugoti patvirtintus žingsnius |
| `GET /api/organization` | narys / admin | Organizacija ir jos nustatymai |
| `PUT /api/organization/settings` | **tik admin** | Keisti `studyHoursPerDay`, `aiEnabled` |

Visi maršrutai, išskyrus prisijungimą ir `/api/health`, reikalauja antraštės `Authorization: Bearer <token>`.

## Projekto struktūra

```
server/src/
  domain/      taskRules.ts, stepRules.ts (taisyklės), TaskService.ts (pagrindinis modulis),
               OrganizationService.ts, repositories.ts (sąsajos), types.ts
  ai/          StepSuggester.ts (sąsaja), ModelStepSuggester.ts (prompt, tikrinimas, pakartojimai, laiko biudžetas),
               modelClients.ts (Gemini, OpenAI, klaidų klasifikavimas), safeLog.ts (registravimas be rakto)
  auth/        AuthService.ts, token.ts (JWT), password.ts (scrypt)
  db/          database.ts (schema), sqliteRepositories.ts, seed.ts
  http/        http.ts (JSON, maršrutizatorius)
  app.ts       API maršrutai          bootstrap.ts  priklausomybių surinkimas          config.ts  aplinkos kintamieji
server/test/   140 automatinių testų
studyplanner/  React sąsaja (src/api/client.ts – vienintelė vieta, kur kviečiamas API)
```
