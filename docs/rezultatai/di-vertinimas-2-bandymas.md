# DI atsakymų kokybės vertinimas

- Data: 2026-12-10T23:01:59.941Z (terminai skaičiuoti nuo 2026-12-11)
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
| Pasiruošti Java egzaminui | ✅ 5 žingsn. | ✅ 4/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 15 val. | 38884 ms | **Taip** |
| Parašyti kursinio darbo architektūros dokumentą | ✅ 5 žingsn. | ✅ 5/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 11.5 val. | 24247 ms | **Taip** |
| Parengti matematikos pristatymą | ✅ 6 žingsn. | ✅ 6/6 | ✅ 3/3 (reikia 2) | ✅ konkretūs | ✅ 7.5 val. | 45072 ms | **Taip** |
| Atlikti duomenų bazių laboratorinį darbą | ❌ DI paslauga grąžino klaidą (HTTP 503) | – | – | – | – | 884 ms | Ne (atmesta) |
| Perskaityti knygą „Clean Code“ ir parašyti santrauką | ✅ 5 žingsn. | ✅ 5/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ❌ 26 val. – vienas žingsnis > 60 % laiko | 62471 ms | Ne |
| Pasiruošti anglų kalbos žodiniam egzaminui | ✅ 5 žingsn. | ✅ 5/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 11 val. | 25393 ms | **Taip** |

**Rezultatas: 4/6 (67 %) – tikslas nepasiektas.**

Atmestų (ir pakartotų) modelio atsakymų per šį bandymą: 0.


## Gauti žingsniai (rankinei peržiūrai)

Automatiniai kriterijai tikrina formą, temą ir trukmę, bet ne tai, ar patarimai dalykiškai teisingi – tai įvertinama perskaičius žingsnius žemiau.

### Pasiruošti Java egzaminui (terminas 2026-12-21)

1. Pakartoti objektinio programavimo (OOP) principus ir atlikti demonstracinius pavyzdžius – 3 val.
2. Išanalizuoti Java kolekcijų karkasą (List, Set, Map) ir jų taikymą praktikoje – 3.5 val.
3. Išnagrinėti klaidų ir išimčių valdymą (try-catch, checked/unchecked exceptions) – 2 val.
4. Atlikti kompleksines praktines programavimo užduotis, apjungiančias visas temas – 4 val.
5. Spręsti bandomuosius egzamino testus ir pasikartoti silpnąsias vietas – 2.5 val.

### Parašyti kursinio darbo architektūros dokumentą (terminas 2026-12-15)

1. I etapo architektūros peržiūra ir atsiradusių pokyčių bei reikalavimų suregistravimas – 1.5 val.
2. Atnaujintos sistemos architektūros diagramos (komponentų schemos) braižymas – 3 val.
3. Sistemos komponentų, modulių, jų atsakomybių ir sąsajų aprašymas – 3.5 val.
4. Pokyčių, lyginant su I etapu, ir priimtų architektūrinių sprendimų pagrindimo aprašymas – 2 val.
5. Dokumento peržiūra, formatavimas ir galutinis sutikrinimas – 1.5 val.

### Parengti matematikos pristatymą (terminas 2026-12-19)

1. Teorinės medžiagos apie tiesines lygtis ir jų sprendimo būdus rinkimas bei atranka – 1.5 val.
2. Pristatymo plano ir 10 skaidrių struktūros parengimas – 0.5 val.
3. Skaidrių teorinio turinio rašymas (apibrėžimai, taisyklės, grafinis vaizdavimas) – 2 val.
4. Praktinių pavyzdžių, uždavinių ir jų sprendimų parengimas skaidrėms – 1.5 val.
5. Skaidrių vizualinis apipavidalinimas ir grafinis formatavimas – 1 val.
6. Pristatymo peržiūra, korektūros klaidų taisymas ir kalbėjimo repeticija – 1 val.

### Atlikti duomenų bazių laboratorinį darbą (terminas 2026-12-17)

Atsakymas atmestas: DI paslauga grąžino klaidą (HTTP 503)

### Perskaityti knygą „Clean Code“ ir parašyti santrauką (terminas 2026-12-29)

1. Knygos turinio peržvalga ir skaitymo plano sudarymas – 1 val.
2. Knygos „Clean Code“ skaitymas ir svarbiausių idėjų bei taisyklių pasižymėjimas – 18 val.
3. Užrašų susisteminimas ir santraukos plano parengimas – 1.5 val.
4. Pirmojo 3–4 puslapių santraukos juodraščio parašymas – 4 val.
5. Santraukos teksto peržiūra, redagavimas ir galutinis formatavimas – 1.5 val.

### Pasiruošti anglų kalbos žodiniam egzaminui (terminas 2026-12-23)

1. Išsirašyti ir išmokti B2 lygio žodyną bei frazes temomis „Technologijos“ ir „Darbas“ – 3 val.
2. Pasikartoti B2 lygio gramatines struktūras ir jungiamuosius žodžius nuomonės reiškimui – 2 val.
3. Parengti argumentų ir pavyzdžių planus dažniausiems egzamino klausimams abiem temomis – 2.5 val.
4. Atlikti kalbėjimo praktikas įrašant savo monologus ir išanalizuoti klaidas – 2 val.
5. Sudalyvauti bandomojoje žodinio egzamino simuliacijoje su partneriu ar mokytoju – 1.5 val.

