> **Galutinis (III) DI kokybės bandymas.** Žemiau – nepakeistas `di-vertinimas-3-bandymas.md` turinys.
> Visi bandymai su `gemini-flash-latest`: I – `di-vertinimas-1-bandymas.md` (4/6, 66,7 %),
> II – `di-vertinimas-2-bandymas.md` (4/6, 66,7 %), III – `di-vertinimas-3-bandymas.md` (5/6, 83,3 %).
> Bandymų palyginimas, pakeitimai tarp jų ir ribojimai – `docs/ARCHITEKTURA.md`, skyrius „Papildomų balų įrodymai“.

# DI atsakymų kokybės vertinimas

- Data: 2026-12-10T23:17:23.815Z (terminai skaičiuoti nuo 2026-12-11)
- Modelis: gemini / gemini-flash-latest
- Komanda: `AI_PROVIDER=gemini AI_API_KEY=... npm run ai:eval` (aplanke `server/`)
- Kriterijai (taisyklės – `server/scripts/aiQuality.ts`):
  - K1 formatas – praėjo sistemos validaciją (3–8 unikalūs žingsniai, 0,25–40 val.);
  - K2 aktualumas – ≥ 60 % žingsnių susiję su užduotimi (bendra šaknis arba užduočiai būdinga tema);
  - K3 aprėptis – žingsniai apima ≥ pusę iš anksto numatytų užduoties aspektų;
  - K4 konkretumas – kiekviename žingsnyje ≥ 2 prasminiai žodžiai, nėra beveik vienodų žingsnių;
  - K5 trukmė – bendra trukmė 1–60 val., telpa iki termino (≤ 8 val./d.), joks žingsnis neužima > 60 % laiko.
- Tikslas: ≥ 80 % pavyzdžių tenkina K1–K5.

| Užduotis | K1 formatas | K2 aktualumas | K3 aprėptis | K4 konkretumas | K5 trukmė | Laikas | Kokybiškas |
|---|---|---|---|---|---|---|---|
| Pasiruošti Java egzaminui | ✅ 6 žingsn. | ✅ 6/6 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 18 val. | 16498 ms | **Taip** |
| Parašyti kursinio darbo architektūros dokumentą | ✅ 5 žingsn. | ✅ 5/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 12 val. | 39434 ms | **Taip** |
| Parengti matematikos pristatymą | ✅ 6 žingsn. | ✅ 6/6 | ✅ 2/3 (reikia 2) | ✅ konkretūs | ✅ 8 val. | 39214 ms | **Taip** |
| Atlikti duomenų bazių laboratorinį darbą | ✅ 5 žingsn. | ✅ 5/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 9 val. | 21023 ms | **Taip** |
| Perskaityti knygą „Clean Code“ ir parašyti santrauką | ✅ 6 žingsn. | ✅ 6/6 | ✅ 3/4 (reikia 2) | ✅ konkretūs | ✅ 19.5 val. | 46882 ms | **Taip** |
| Pasiruošti anglų kalbos žodiniam egzaminui | ❌ DI paslauga grąžino klaidą (HTTP 429) | – | – | – | – | 112 ms | Ne (atmesta) |

**Rezultatas: 5/6 (83 %) – tikslas pasiektas.**

## DI paslaugos klaidos, pakartojimai ir atmesti atsakymai

Laikinos tiekėjo klaidos (429, 500, 502, 503, 504, tinklo klaida) kartojamos iki 2 kartų su laukimu
(Retry-After arba 2 s, 4 s), netinkamas atsakymas – 1 kartą; visa užklausa telpa į 240 s biudžetą.

- (Pasiruošti anglų kalbos žodiniam egzaminui)
- [ai] gemini/gemini-flash-latest: kvietimas 1 nepavyko po 111 ms – HTTP 429 (RESOURCE_EXHAUSTED: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://ai.dev/rate-limit. * Quota exceeded for metric: generativelangua…), Retry-After 31318000 ms; nekartojama (Retry-After 31318000 ms viršija 30000 ms)

## Gauti žingsniai (rankinei peržiūrai)

Automatiniai kriterijai tikrina formą, temą ir trukmę, bet ne tai, ar patarimai dalykiškai teisingi – tai įvertinama perskaičius žingsnius žemiau.

### Pasiruošti Java egzaminui (terminas 2026-12-21)

1. Pakartoti Java OOP principų teoriją (inkapsuliacija, paveldėjimas, polimorfizmas, abstrakcija) ir išanalizuoti kodo pavyzdžius – 3 val.
2. Atlikti praktines Java užduotis su klasėmis, abstrakčiomis klasėmis ir sąsajomis – 3.5 val.
3. Išstudijuoti Java kolekcijų karkaso hierarchiją bei List, Set ir Map sąsajų skirtumus – 3 val.
4. Parašyti praktinį kodą taikant ArrayList, HashSet bei HashMap duomenų struktūras – 3.5 val.
5. Išnagrinėti Java išimčių hierarchiją, try-catch-finally blokus ir nestandartinių išimčių kūrimą – 2.5 val.
6. Išspręsti bandomąjį Java egzamino testą ir peržiūrėti neteisingus atsakymus – 2.5 val.

### Parašyti kursinio darbo architektūros dokumentą (terminas 2026-12-15)

1. Išanalizuoti ir aprašyti sistemos architektūros pokyčius nuo I etapo – 2 val.
2. Nubraižyti sistemos architektūros ir komponentų schemą – 3 val.
3. Aprašyti architektūros komponentus, jų funkcijas bei tarpusavio sąveikas – 3.5 val.
4. Parengti ir suformatuoti vientisą architektūros dokumento tekstą – 2.5 val.
5. Peržiūrėti architektūros dokumentą ir patikrinti atitiktį reikalavimams – 1 val.

### Parengti matematikos pristatymą (terminas 2026-12-19)

1. Surinkti teorinę medžiagą apie tiesines lygtis ir jų sprendimo būdus – 1.5 val.
2. Sudaryti 10 skaidrių matematikos pristatymo turinio planą – 1 val.
3. Sukurti teorines skaidres apie tiesinių lygčių apibrėžimą ir savybes – 1.5 val.
4. Parengti praktinių tiesinių lygčių sprendimo pavyzdžių ir grafikų skaidres – 2 val.
5. Suformuluoti apibendrinimo bei taikymo užduočių skaidres – 1 val.
6. Peržiūrėti ir patikrinti galutinį matematikos pristatymą – 1 val.

### Atlikti duomenų bazių laboratorinį darbą (terminas 2026-12-17)

1. Išanalizuoti laboratorinio darbo reikalavimus ir duomenų bazės schemą – 1 val.
2. Parašyti SQL užklausas su vidiniais ir išoriniais JOIN sujungimais – 2 val.
3. Sudaryti agregavimo SQL užklausas naudojant GROUP BY ir HAVING sąlygas – 2.5 val.
4. Apjungti JOIN ir GROUP BY konstrukcijas sudėtingesnėms duomenų analizės užklausoms – 2 val.
5. Patikrinti užklausų vykdymo rezultatus bei parengti laboratorinio darbo ataskaitą pateikimui – 1.5 val.

### Perskaityti knygą „Clean Code“ ir parašyti santrauką (terminas 2026-12-29)

1. Perskaityti knygos „Clean Code“ skyrius apie prasmingus pavadinimus, funkcijas ir formatavimą – 4.5 val.
2. Išnagrinėti skyrius apie klaidų valdymą, objektų struktūras ir vienetų testavimą – 4.5 val.
3. Perskaityti skyrius apie klasių architektūrą ir kodo blogybių (smells) atpažinimą – 4 val.
4. Sudaryti 3–4 puslapių santraukos planą ir atrinkti svarbiausias švaraus kodo taisykles – 1.5 val.
5. Parašyti 3–4 puslapių knygos „Clean Code“ santraukos tekstą – 3.5 val.
6. Suredaguoti santraukos tekstą, patikrinti apimtį bei parengti galutinį dokumentą – 1.5 val.

### Pasiruošti anglų kalbos žodiniam egzaminui (terminas 2026-12-23)

Atsakymas atmestas: DI paslauga grąžino klaidą (HTTP 429)

