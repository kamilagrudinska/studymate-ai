# Architektūros dokumentas – StudyPlanner

> Tas pats turinys kaip `Architekturos-dokumentas.docx` (pateikimui).

**Projektas StudyPlanner** – SaaS mokymosi planavimo sistema kelioms
organizacijoms (studentų grupėms). Studentai planuoja mokymosi užduotis
su terminais ir prioritetais. Sistema nustato vėluojančias užduotis,
pagal organizacijos nustatymą įvertina **riziką nespėti**, rikiuoja
užduotis, skaičiuoja pažangą ir su DI pagalba pasiūlo, kaip didelę
užduotį suskaidyti į žingsnius su trukmėmis.

*Kodas: server/ (API ir pagrindinis modulis), studyplanner/ (React
sąsaja). Paleidimas ir bandymų komandos aprašyti README.md.*

# Projektavimas galutinėje sistemoje

**Naudotojo veiksmas** Organizacijos A narys Jonas užduočiai „Pasiruošti
Java egzaminui“ (terminas rytoj) paprašo DI pasiūlyti žingsnius,
peržiūri juos ir paspaudžia **„Priimti žingsnius“**. Įvestis: PUT
/api/tasks/{id}/steps su prisijungimo žetonu ir 3 žingsniais (2 + 3 +
1,5 val.). Sistema patikrina žingsnius, juos išsaugo, apskaičiuoja darbo
trukmę **6,5 val.**, o pagal A organizacijos nustatymą (2 val. per
dieną) suskaičiuoja, kad iki termino liko **4 val.** (šiandien ir rytoj
po 2 val.). Grąžinama užduotis su estimatedHours: 6.5, availableHours:
4, atRisk: true ir sąraše pakyla iškart po vėluojančių užduočių. B
organizacijoje (4 val./d.) toks pats planas rizikos nesukeltų (8 val. ≥
6,5).

## Sistemos schema

Raudoni skaičiai žymi scenarijaus duomenų kelią. Sprendimą lemianti
taisyklė (isAtRisk) taikoma 6 žingsnyje. DI modulio bloke nurodyti
pakartojimai (netinkamas atsakymas – 1 kartą, laikinos tiekėjo klaidos –
iki 2 kartų) ir bendras 240 s laiko biudžetas; išsamiau – skyriuje
„Pagrindinis kokybės atributas“.

![Sistemos schema](sistemos-schema.png)

| **Komponentas schemoje**              | **Atsakomybė šiame scenarijuje**                                                                                                                                     | **Vieta galutiniame kode**                                                                                             |
|---------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------|
| 1\. Naudotojo sąsaja                  | Parodo DI pasiūlymą redaguoti. Paspaudus „Priimti“, siunčia žingsnius ir žetoną Authorization: Bearer antraštėje. Organizacijos ID nesiunčia.                        | studyplanner/src/components/StepSuggestions.tsx, src/api/client.ts – saveSteps()                                       |
| 2\. nginx (web)                       | Perduoda /api/\* užklausą API konteineriui.                                                                                                                          | studyplanner/nginx.conf                                                                                                |
| 3\. API ir AuthService                | Suranda maršrutą. Patikrina žetono parašą ir galiojimą ir iš jo gauna {userId, tenantId, role}.                                                                      | server/src/app.ts – user(ctx); auth/token.ts – verifyToken()                                                           |
| 4\. TaskService (pagrindinis modulis) | Suranda užduotį tik prisijungusio naudotojo organizacijoje ir patikrina savininką arba rolę. Patikrina žingsnius (3–8, unikalūs, 0,25–40 val.), apskaičiuoja trukmę. | server/src/domain/TaskService.ts – saveSteps(), findAccessibleTask(); domain/stepRules.ts – parseSteps(), totalHours() |
| 5\. Saugykla                          | Atnaujina įrašą WHERE tenant_id = ? AND id = ?; nuskaito organizacijos nustatymus.                                                                                   | server/src/db/sqliteRepositories.ts – SqliteTaskRepository.update(), SqliteTenantRepository.findById()                 |
| 6\. Taisyklės                         | Iš organizacijos nustatymo apskaičiuoja galimas valandas ir nusprendžia atRisk; nuo to priklauso ir rikiavimas.                                                      | server/src/domain/taskRules.ts – availableStudyHours(), isAtRisk(), sortTasks(), toTaskView()                          |
| DI modulis (ankstesnis žingsnis)      | POST /api/tasks/{id}/suggest-steps: paruošia užklausą, kreipiasi į modelį (laikinas klaidas kartoja, telpa į 240 s), patikrina atsakymą ir grąžina pasiūlymą neišsaugodamas. | server/src/ai/ModelStepSuggester.ts, ai/modelClients.ts, ai/safeLog.ts                                                 |

**Pasirinkimas ir jo pagrindimas** Pagrindinis modulis TaskService
priklauso tik nuo **sąsajų** TaskRepository, TenantRepository ir
StepSuggester (domain/repositories.ts, ai/StepSuggester.ts), o
konkrečios realizacijos sujungiamos vienoje vietoje – bootstrap.ts
(**DIP – priklausomybių inversijos principas**, **Strategy** ir
**Repository** šablonai).

- **Kokią problemą sprendžia:** DI paslaugą galima pakeisti (Gemini,
  OpenAI, išjungta arba testų netikras modelis) nekeičiant TaskService.
  Saugyklą (SQLite, ateityje PostgreSQL) taip pat galima pakeisti
  neliečiant verslo logikos. Testai naudoja tą pačią createSystem()
  funkciją su atmintine DB ir FakeModelClient.

- **Taisyklės – grynosios funkcijos** (taskRules.ts, stepRules.ts):
  negauna nieko iš DB ar HTTP, todėl testuojamos be jokių imitacijų.

- **Prieiga tikrinama vienoje vietoje** –
  TaskService.findAccessibleTask() (SRP). Kiekvienas užduoties veiksmas
  (skaityti, keisti, trinti, DI, žingsniai) eina per ją, todėl naujas
  veiksmas negali „pamiršti“ patikros.

- **Paprastesnis sprendimas pagrįstas sąmoningai (KISS / YAGNI):**
  vietoje Express naudojamas Node.js node:http su ~40 eilučių
  maršrutizatoriumi (http/http.ts), vietoje PostgreSQL – įtaisytas
  node:sqlite. Serveris neturi nė vienos npm priklausomybės, todėl npm
  test veikia be npm install.

**Nedidelis pakeitimas ir testas** Dabar galimos valandos skaičiuojamos
**įskaitant šiandieną**. Jei organizacija norėtų šiandienos neįskaityti,
taskRules.ts funkcijoje availableStudyHours() pakeisčiau
daysUntil(dueDate, today) + 1 į daysUntil(dueDate, today). Testas
test/taskRules.test.ts: šiandien 2026-10-14, terminas 2026-10-17, 2
val./d., darbo trukmė 7 val. Dabar galima 8 val., todėl isAtRisk =
**false**. Po pakeitimo galima 6 val., todėl isAtRisk = **true**. Testo
„ribinis atvejis: valandų lygiai tiek, kiek reikia“ laukiamą reikšmę
taip pat reikėtų pakeisti.

*II etapo testai: pagrindinio modulio logika perkelta iš React projekto
į serverį, todėl tie patys II etapo scenarijai perkelti į
server/test/taskRules.test.ts („Rikiavimas (II etapas)“, „Terminai ir
pažanga (II etapas)“) ir server/test/taskService.test.ts („TaskService –
II etapo scenarijai“, „Klientų izoliacija“). Paleidžiama cd server &&
npm test (140/140). Testas „DI modelio atsakymas lemia rezultatą“
(test/aiSuggestion.test.ts) patikrina būtent šiame skyriuje aprašytą
scenarijų: 6,5 val. \> 4 val., todėl atRisk = true.*

# Pagrindinis kokybės atributas

**Atributas ir įgyvendintas sprendimas Patikimumas** (pasirinktas I
etape, nepakeistas). Neteisingai nustatytas terminas, pažanga ar
prarasti duomenys klaidintų studentą planuojant. Sprendimai:

- Visos taisyklės įgyvendintos grynosiomis funkcijomis ir padengtos
  testais. Validacija vyksta serveryje prieš išsaugant, todėl netinkami
  duomenys į DB nepatenka.

- DI izoliuota už StepSuggester sąsajos. Užklausai nustatytas laiko
  limitas (AI_TIMEOUT_MS, numatyta 120 s, nes nemokamo plano modelis
  atsakė per ~65 s), klaidos skirstomos: **503** – paslauga nepasiekiama, **502**
  – atsakymas netinkamas. Netinkamas atsakymas bandomas dar kartą 1
  kartą. Laikinos tiekėjo klaidos (429, 500, 502, 503, 504, tinklo
  klaida) kartojamos iki 2 kartų su laukimu (Retry-After arba 2 s, 4 s);
  nuolatinės (400, 401, 403, 404) ir laiko limitas – nekartojamos. Visi
  bandymai telpa į 240 s biudžetą, o nginx suggest-steps maršrutui laukia
  300 s. Klaidos registruojamos su tiekėjo kodu ir pranešimu, bet be API
  rakto (ai/safeLog.ts). Pasiūlymas niekada neišsaugomas automatiškai, o DI klaida
  neliečia kitų funkcijų.

- Duomenys laikomi SQLite faile Docker tome, o API neturi būsenos, todėl
  paleidus serverį iš naujo duomenys ir prisijungimas išlieka.

**Pakartojamas bandymas** Aplanke server/ paleiskite npm run
test:reliability (Node.js 22.18+, npm install nereikia). Aplinka:
atmintinė SQLite ir laikini DB failai, fiksuota data 2026-10-14,
netikras DI modelis, kuris imituoja nepasiekiamą paslaugą, 8 netinkamų
atsakymų tipus ir laikinas tiekėjo klaidas (429, 5xx; laukimai – su
netikru laikrodžiu). Integraciniai bandymai paleidžia tikrą HTTP serverį.
Rezultatas įrašomas į docs/rezultatai/patikimumas.txt.

| **Sėkmės kriterijus (I etapas)**                                                 | **Faktinis rezultatas**                                               | **Išvada ir įrodymas**                                            |
|----------------------------------------------------------------------------------|-----------------------------------------------------------------------|-------------------------------------------------------------------|
| 1\. Visi automatiniai testai praeina; ne mažiau kaip 12 testų                    | 100 iš 100 patikimumo testų praėjo (iš viso projekte – 140/140)           | Pasiekta. docs/rezultatai/patikimumas.txt                         |
| 2\. Tuščias sąrašas – 0 %, 1 iš 3 – 33,3 %                                       | 0 % ir 33,3 %                                                         | Pasiekta. taskRules.test.ts – „1 atlikta iš 3“, „tuščias sąrašas“ |
| 3\. Užduotis be pavadinimo ar galiojančio termino neišsaugoma                    | API grąžina 400, užduočių skaičius nepakito                           | Pasiekta. api.reliability.test.ts – P2.2                          |
| 4\. Pasibaigusio termino neatlikta užduotis vėluoja, atlikta – ne; šiandien – ne | Visi trys atvejai teisingi                                            | Pasiekta. taskRules.test.ts, taskService.test.ts                  |
| 5\. DI klaidos atveju galima kurti, redaguoti, filtruoti, žymėti                 | DI – 503; kūrimas 201, redagavimas, būsena, sąrašas 200, trynimas 204 | Pasiekta. api.reliability.test.ts – P1.1–P1.3                     |
| Papildomai: netinkamas DI atsakymas aptinkamas ir neišsaugomas                   | 8 iš 8 netinkamų atsakymų tipų atmesti (502), užduotis nepakito       | Pasiekta. aiSuggestion.test.ts, P2.1                              |
| Papildomai: duomenys išlieka paleidus serverį iš naujo                           | Įrašas ir žetonas veikia naujame procese                              | Pasiekta. P3.1                                                    |
| Papildomai: laikina DI tiekėjo klaida kartojama ribotai, nuolatinė – ne           | 429/500/502/503/504 kartojami iki 2 kartų, 400/401/403/404 – ne; visa užklausa ≤ 240 s; raktas nepatenka į žurnalą | Pasiekta. aiRetry.test.ts (35 testai)                             |
| Papildomai: veikimas Docker aplinkoje (rankinė patikra)                          | api konteineris healthy, sąsaja per 8080; duomenys ir priimti DI žingsniai išlieka po docker compose down / up -d | Pasiekta. Rankinė patikra; docs/rezultatai/docker-patikra.txt    |

# SaaS veikimas ir paleidimas

**Prisijungimas ir klientų izoliacija** Naudotojas prisijungia POST
/api/auth/login: slaptažodis tikrinamas pagal scrypt maišą, o atsakyme
grąžinamas pasirašytas žetonas. Kiekvienoje užklausoje app.ts funkcija
user(ctx) kviečia AuthService.authenticate(). Organizacija (tenantId)
imama **tik iš žetono**, niekada iš URL ar užklausos kūno. Teisę
skaityti ir keisti įrašą tikrina TaskService.findAccessibleTask(), o SQL
užklausos papildomai filtruoja WHERE tenant_id = ?. Kai A organizacijos
naudotojas (net administratorė) nurodo B užduoties ID task-b-1, GET,
PUT, PATCH /status, PUT /steps ir DELETE grąžina **404**, o B duomenys
lieka nepakitę. Jei užklausos kūne nurodomas tenantId: "org-b", jis
ignoruojamas (api.security.test.ts – S2.1–S2.4).

**Rolės** Veiksmas – organizacijos nustatymų keitimas PUT
/api/organization/settings. Rolė tikrinama
OrganizationService.updateSettings(): administratorei admin@vu.lt
grąžinama **200**, nariui jonas@vu.lt – **403** „Tik organizacijos
administratorius gali keisti nustatymus“, ir nustatymai nepakinta (S3.1,
S3.2). Be to, narys mato tik savo užduotis, o administratorius – visas
savo organizacijos užduotis (S3.3).

**Kliento konfigūracija** A organizacijos administratorė pakeitė
studyHoursPerDay iš 2 į 3. Prieš pakeitimą užduotis „Kursinio darbo III
dalis“ (10 val., terminas po 3 d.) A organizacijoje buvo pažymėta
atRisk: true (galima 8 val.), o B organizacijoje (4 val./d.) – atRisk:
false (16 val.). Po pakeitimo A organizacijoje atRisk: false (12 val.),
o B nustatymas liko 4, jos rezultatas nepasikeitė. Įrodymas:
taskService.test.ts – „Kliento nustatymas keičia tik to kliento
rezultatą“ ir S3.2. Antras nustatymas aiEnabled išjungia DI tik vienoje
organizacijoje.

**API užklausa** Pavyzdžiui, GET /api/tasks: naudotojas ir organizacija
nustatomi iš žetono, kurį patvirtina HMAC parašas su JWT_SECRET.
Užduotys ir organizacijos nustatymai skaitomi iš SQLite, o vėlavimas,
rizika ir pažanga apskaičiuojami iš naujo. Serverio atmintyje nėra
sesijų ar kešo, todėl užklausą gali aptarnauti bet kuris procesas su tuo
pačiu raktu ir DB. Tai patikrinta testais: P3.2 prisijungia prie vieno
API egzemplioriaus ir tęsia darbą su kitu, P3.1 paleidžia serverį iš
naujo.

**Vietinis paleidimas** Paruošimas (README, skyrius „Paleidimas“): cp
.env.example .env ir į .env įrašomas atsitiktinis JWT_SECRET (README
pateikia generavimo komandą). Paleidimas viena komanda: docker compose up --build,
sąsaja pasiekiama http://localhost:8080. docker-compose.yml perduoda
kintamuosius iš .env (JWT_SECRET, AI_API_KEY, APP_TIMEZONE ir kt.) į API
konteinerio aplinką, o kode jie skaitomi tik server/src/config.ts
funkcijoje loadConfig(). JWT_SECRET neturi numatytosios reikšmės
(.env.example jis tuščias): be jo, su trumpesniu nei 16 simbolių, viešai
žinomu pavyzdiniu ar per paprastu raktu sistema nepasileidžia ir parodo
aiškią klaidą su rakto generavimo komanda. Duomenys saugomi tome studyplanner-data.
DI laiko limitai: viena modelio užklausa – AI_TIMEOUT_MS (numatyta 120 s),
visa DI užklausa – 240 s, nginx suggest-steps maršrutui laukia 300 s.
Rankiniu būdu patikrinta: docker compose up --build sėkmingas, api
konteineris healthy, sąsaja veikia per 8080 prievadą, duomenys išlieka po
docker compose down ir docker compose up -d.

# Architektūros dokumentas ir AI

Galutinė schema, komponentų atsakomybės ir duomenų kelias pateikti
pirmame skyriuje.

## Kas pasikeitė nuo I etapo ir kodėl

**Pradinis projektas** StudyPlanner.pdf (repozitorijos šaknis), 5
skyrius „Pradinė sistemos struktūra“.

| **I etapo planas**                                                                      | **Galutinis sprendimas**                                                                               | **Pakeitimo priežastis ir pasekmė**                                                                                                                                                                        |
|-----------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Duomenys naršyklės localStorage; serveris tik pasirenkamai DI funkcijai                 | REST API serveris su SQLite DB Docker tome; sąsaja tik kviečia API                                     | II etape įvertinta, kad sistema turi tik frontend, o SaaS reikalauja, kad izoliaciją ir teises užtikrintų serveris. Pasekmė: duomenys bendri visiems įrenginiams, izoliacijos sąsajoje apeiti nebeįmanoma. |
| Pagrindinė logika React projekte (utils/taskLogic.ts, TaskService)                      | Logika perkelta į server/src/domain/; II etapo testai perkelti į node:test                             | Verslo taisyklės turi būti vykdomos ten, kur saugomi duomenys. Pasekmė: frontend tapo plonas, o testai tikrina tą patį kodą, kurį vykdo API.                                                               |
| Registracija ir prisijungimas – už apimties ribų; klientas parenkamas sąraše (clientId) | Prisijungimas su JWT, rolės admin / member, tenantId iš žetono                                         | To reikalauja III etapas. Ankstesnį clientId galėjo pakeisti bet kas, dabar jo suklastoti negalima, nes jį saugo parašas.                                                                                  |
| Rikiavimas: vėluojančios, prioritetas, terminas                                         | Pridėta taisyklė „rizika nespėti“ ir organizacijos nustatymas studyHoursPerDay                         | Reikėjo prasmingos kliento konfigūracijos, kuri keistų pagrindinio modulio rezultatą. DI žingsnių valandos tapo įvestimi šiai taisyklei.                                                                   |
| Node.js + Express + Zod                                                                 | Node.js 22 įtaisyti moduliai (node:http, node:sqlite, node:crypto, fetch), validacija stepRules.ts     | KISS: be priklausomybių mažiau atakos paviršiaus, testai veikia be npm install. Kaina – savas ~40 eilučių maršrutizatorius ir rankinė validacija, padengta testais.                                        |
| DI: OpenAI, atsakymas – 3–8 tekstiniai žingsniai                                        | Gemini (numatytas; bandymuose – gemini-flash-latest) arba OpenAI per adapterius; žingsniai su trukme valandomis; netinkamas atsakymas kartojamas 1 kartą, laikinos klaidos – iki 2 kartų; limitai 120 s / 240 s | Gemini turi nemokamą planą. Trukmė reikalinga, kad DI atsakymas lemtų pagrindinio modulio rezultatą (riziką). Nemokamas modelis atsakydavo per ~65 s ir kartais grąžindavo 503 / 429, todėl prireikė ilgesnių limitų ir pakartojimų. |
| 1 kokybės atributas – patikimumas                                                       | Patikimumas nepakeistas; pridėtas antras – saugumas                                                    | Kelių klientų sistemoje svarbiausia rizika – prieiga prie svetimų duomenų, todėl ją reikėjo įrodyti atskirai.                                                                                              |

## AI panaudojimas

| **Įrankis ir užduotis**                     | **Kas sugeneruota ir panaudota**                                                                                           | **Ką atmetėte ar perrašėte ir kodėl**                                                                                                                                   | **Kaip patikrinote**                                                        |
|---------------------------------------------|----------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------|
| ChatGPT – I ir II etapai                    | Problemos ir taisyklių formulavimas, testų scenarijai (žr. I etapo dokumentą)                                              | Bendrus scenarijus pakeičiau konkrečiais su datomis                                                                                                                     | Palyginta su reikalavimais, II etapo testai                                 |
| Claude (Anthropic) – III etapo architektūra | Serverio sluoksniai (domain / db / auth / ai / http), JWT ir rolės, organizacijos nustatymas „mokymosi valandos per dieną“ | Atmesta: Express + PostgreSQL (YAGNI šiam projektui), sesijų saugojimas serverio atmintyje (pažeistų stateless), automatinis DI žingsnių įrašymas (DI tik rekomenduoja) | Sprendimai palyginti su III etapo reikalavimų lentele                       |
| Claude – kodas, testai, Docker              | Serverio kodas, 140 testų, React API klientas ir puslapiai, Dockerfile, docker-compose, README                              | Klaidų tekstai ir komentarai pateikti lietuviškai; II etapo logika perkelta, o ne perrašyta iš naujo, kad išliktų tie patys scenarijai                                  | npm test (140/140), rankinis scenarijus naršyklėje, docker compose up --build |
| Claude – DI integracijos patobulinimai po bandymų | DI laiko limitai (120 s / 240 s / nginx 300 s), laikinų klaidų pakartojimai su Retry-After, saugus klaidų registravimas, prompt pagal K1–K5, laukimo laikmatis sąsajoje, 37 nauji testai | Nekeisti K1–K5 kriterijai ir 80 % tikslas; nepasirinktas serverio lygio per didelių žingsnių skaidymas (keistų modelio atsakymą ir vertinimą); po ilgo Retry-After (kvota) nekartojama | npm test (140/140), tikri DI bandymai I–III, rankinė patikra Docker aplinkoje ir naršyklėje |
| Claude – dokumentacija                      | Šio dokumento ir README juodraštis, schema                                                                                 | Kiekvieną teiginį susiejau su konkrečiu failu ir testu                                                                                                                  | Komandos ir testų pavadinimai sutikrinti su kodu                            |

**AI kaip sistemos funkcija** DI siūlo užduoties žingsnius su trukmėmis
(POST /api/tasks/{id}/suggest-steps). Naudotojui patvirtinus, žingsnių
valandų suma tampa estimatedHours ir nulemia pagrindinio modulio
sprendimą: ar užduotis turi **riziką nespėti** ir kur ji atsiduria
surikiuotame sąraše. Atsakymo tikrinimas (ai/ModelStepSuggester.ts):
JSON formatas, 3–8 žingsniai, unikalūs pavadinimai (3–160 simbolių),
trukmė 0,25–40 val. Naudotojo tekstas užklausoje atskirtas žymėmis nuo
instrukcijų. Užklausoje modeliui paaiškinti K1–K5 reikalavimai (pvz.,
joks žingsnis negali viršyti 60 % bendros trukmės, didelę dalį reikia
skaidyti pagal turinį) ir nurodyta, kiek valandų liko iki termino.
Netinkamas atsakymas bandomas dar 1 kartą; jei vėl
netinkamas, grąžinama **502**. Laikina tiekėjo klaida (429, 5xx)
kartojama iki 2 kartų; jei nepavyksta, ar baigėsi laiko
limitas – **503**. Abiem atvejais užduotis nepakinta, o kitos funkcijos
veikia. Pasiūlymas niekada neįrašomas automatiškai: naudotojas jį
redaguoja ir patvirtina, o serveris išsaugomus žingsnius tikrina dar
kartą (stepRules.ts).

# Papildomų balų įrodymai

**AI pagrįsta pagrindinė funkcija –** tikra integracija su Gemini /
OpenAI (ai/modelClients.ts), modelio atsakymas lemia rizikos sprendimą
(žr. aukščiau). **Kokybės vertinimas su projekto pavyzdžiais:**
AI_API_KEY=... npm run ai:eval siunčia 6 tipines studentų užduotis į
tikrą modelį ir kiekvieną atsakymą vertina pagal kriterijus
(server/scripts/aiQuality.ts): K1 formatas – praėjo sistemos validaciją;
K2 aktualumas – ≥ 60 % žingsnių susiję su užduotimi (bendra šaknis arba
užduočiai būdinga tema); K3 aprėptis – žingsniai apima ≥ pusę iš anksto
numatytų užduoties aspektų (pvz. Java egzaminui: OOP, kolekcijos,
išimtys, praktika); K4 konkretumas – kiekviename žingsnyje ≥ 2 prasminiai
(ne bendriniai) žodžiai, nėra beveik vienodų žingsnių; K5 trukmė – bendra
trukmė 1–60 val., telpa iki termino (≤ 8 val./d.), joks žingsnis neužima
daugiau kaip 60 % laiko. Tikslas: ≥ 80 % pavyzdžių tenkina visus
kriterijus. Pačios vertinimo taisyklės tikrinamos automatiniais testais
be tikro modelio (test/aiQuality.test.ts, vykdomi su npm test): kiekvienas
kriterijus turi atvejį, kurį jis turi atmesti. Faktiniai rezultatai ir
gauti žingsniai rankinei peržiūrai – docs/rezultatai/ (kiekvieno bandymo
atskiras failas; di-vertinimas.md – galutinis III bandymas).

**DI kokybės bandymai.** Atlikti trys tikri bandymai su gemini-flash-latest
(nemokamas planas). Kriterijai K1–K5 ir 80 % tikslas tarp bandymų
nekeisti, nesėkmingi pavyzdžiai iš rezultato nešalinti.

| **Bandymas**                        | **Rezultatas**                  | **Nustatytos problemos**                                                                                                                             | **Veiksmai po bandymo**                                                                                                                                       |
|-------------------------------------|---------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------|
| I (di-vertinimas-1-bandymas.md)     | 4/6 (66,7 %) – nepasiektas      | 2 užklausos („Clean Code“, anglų k.) – Gemini HTTP 503 per 3,5–4,9 s. Sistema laikinų klaidų nekartojo, tiekėjo klaidos tekstas nebuvo registruojamas. | II bandymas atliktas su tuo pačiu kodu.                                                                                                                       |
| II (di-vertinimas-2-bandymas.md)    | 4/6 (66,7 %) – nepasiektas      | DB laboratorinis – HTTP 503 po 884 ms. „Clean Code“ – K5: skaitymui 18 iš 26 val. (69 % > 60 %).                                                     | Laikinų klaidų (429, 5xx) pakartojimai su Retry-After, saugus registravimas, 240 s biudžetas; prompt'e – 60 % riba, didelių dalių skaidymas, likęs laikas. |
| III (di-vertinimas-3-bandymas.md)   | **5/6 (83,3 %) – pasiektas**    | Visi 5 gauti atsakymai tenkina K1–K5 („Clean Code“: 19,5 val., didžiausias žingsnis 4,5 val. ≈ 23 %). Anglų k. – HTTP 429 RESOURCE_EXHAUSTED (API kvota), Retry-After ≈ 8,7 val. | Sistema tyčia nekartojo (laukimas > 30 s) ir grąžino 503. Pavyzdys įskaitytas kaip nesėkmingas.                                                              |

**Ribojimai.** Tikslas pasiektas tik III bandyme ir minimaliai: vienas
papildomas nesėkmingas pavyzdys rezultatą sumažintų iki 66,7 %. Imtis
maža (6 užduotys, po vieną paleidimą), o modelio atsakymai
nedeterministiniai. gemini-flash-latest yra slapyvardis, kurio versiją
keičia Google (tiesioginė užklausa grąžino gemini-3.8-flash). Prompt'as
patobulintas pagal II bandymo klaidą, o jo pavyzdžiai iš dalies sutampa
su vertinimo užduočių tematika (JOIN užklausos, knygos skyriai), todėl
III rezultatas su naujomis užduotimis gali būti žemesnis. Nemokamo plano
perkrovos (503) ir kvota (429) – išoriniai apribojimai: sistema juos
atpažįsta, ribotai kartoja arba aiškiai praneša, bet pašalinti negali.

**Pakartojama netinkamo atsakymo patikra:** test/aiSuggestion.test.ts
imituoja 8 netinkamų atsakymų tipus (ne JSON, tuščias, 1 ir 9 žingsniai,
dublikatai, neigiama ir tekstinė trukmė, tuščias pavadinimas) ir
paslaugos gedimą; test/aiRetry.test.ts – laikinų / nuolatinių klaidų
pakartojimą, Retry-After, 240 s biudžetą ir tai, kad API raktas
nepatenka į žurnalą. Rezultatas: visi aptikti (502 / 503), užduotys
nepakito (docs/rezultatai/patikimumas.txt). **Kada galima pasitikėti:**
formatas ir ribos garantuojami validacijos, tačiau turinio prasmingumą
patvirtina naudotojas, todėl DI rezultatas yra rekomendacija, o ne
sprendimas be žmogaus.

**Antras kokybės atributas – saugumas.** Tikslas: **100 %** iš 17 atakos
scenarijų užblokuota, o duomenys nepakito. Bandymas: cd server && npm
run test:security paleidžia tikrą HTTP serverį ir vykdo scenarijus: be
žetono, suklastota rolė, svetimas raktas, pasibaigęs žetonas,
slaptažodžio spėjimas, SQL injekcija, svetimos organizacijos įrašo
skaitymas, keitimas ir trynimas, tenantId klastojimas, nario bandymas
keisti nustatymus, kito nario užduotis, sugadintas JSON, per didelė
užklausa ir vidinės informacijos nutekėjimas. **Faktinis rezultatas:
17/17 užblokuota** (docs/rezultatai/saugumas.txt). Kriterijų padėjo
pasiekti šie sprendimai: tenantId imamas tik iš pasirašyto žetono;
prieiga tikrinama vienoje vietoje (findAccessibleTask) ir dar kartą SQL
lygiu (WHERE tenant_id); slaptažodžiai saugomi kaip scrypt maiša;
palyginimai atliekami timingSafeEqual; SQL sakiniai parametrizuoti;
užklausos dydis ribojamas; klaidos atsakyme tik code ir message; žetonų
parašo raktas JWT_SECRET neturi numatytosios reikšmės, o žinomi,
trumpi ar lengvai atspėjami raktai atmetami paleidžiant (loadConfig(),
testai test/config.test.ts). Šis
bandymas atskirtas nuo patikimumo bandymo: jis įrodo apsaugą nuo tyčinio
piktnaudžiavimo, o ne teisingą veikimą esant gedimams.
