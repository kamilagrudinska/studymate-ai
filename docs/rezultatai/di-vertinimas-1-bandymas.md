# DI atsakymų kokybės vertinimas

- Data: 2026-12-10T22:55:55.597Z (terminai skaičiuoti nuo 2026-12-11)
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
| Pasiruošti Java egzaminui | ✅ 5 žingsn. | ✅ 5/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 15 val. | 24010 ms | **Taip** |
| Parašyti kursinio darbo architektūros dokumentą | ✅ 5 žingsn. | ✅ 5/5 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 12.5 val. | 27309 ms | **Taip** |
| Parengti matematikos pristatymą | ✅ 5 žingsn. | ✅ 5/5 | ✅ 2/3 (reikia 2) | ✅ konkretūs | ✅ 7.5 val. | 12592 ms | **Taip** |
| Atlikti duomenų bazių laboratorinį darbą | ✅ 6 žingsn. | ✅ 6/6 | ✅ 4/4 (reikia 2) | ✅ konkretūs | ✅ 6.75 val. | 49047 ms | **Taip** |
| Perskaityti knygą „Clean Code“ ir parašyti santrauką | ❌ DI paslauga grąžino klaidą (HTTP 503) | – | – | – | – | 4869 ms | Ne (atmesta) |
| Pasiruošti anglų kalbos žodiniam egzaminui | ❌ DI paslauga grąžino klaidą (HTTP 503) | – | – | – | – | 3518 ms | Ne (atmesta) |

**Rezultatas: 4/6 (67 %) – tikslas nepasiektas.**

Atmestų (ir pakartotų) modelio atsakymų per šį bandymą: 0.


## Gauti žingsniai (rankinei peržiūrai)

Automatiniai kriterijai tikrina formą, temą ir trukmę, bet ne tai, ar patarimai dalykiškai teisingi – tai įvertinama perskaičius žingsnius žemiau.

### Pasiruošti Java egzaminui (terminas 2026-12-21)

1. Pakartoti objektinio programavimo (OOP) principus (enkapsuliacija, paveldimumas, polimorfizmas, abstrakcija) ir peržiūrėti kodo pavyzdžius – 3 val.
2. Išnagrinėti Java kolekcijų karkasą (List, Set, Map hierarchija, jų skirtumai ir panaudojimas praktikoje) – 3.5 val.
3. Pasikartoti išimčių valdymą (checked/unchecked išimtys, try-catch-finally blokai, savų išimčių kūrimas) – 2 val.
4. Atlikti praktines programavimo užduotis, apjungiančias OOP, kolekcijas ir išimčių apdorojimą – 4 val.
5. Peržiūrėti teorinius klausimus ir atlikti bandomąjį egzamino testą savikontrolei – 2.5 val.

### Parašyti kursinio darbo architektūros dokumentą (terminas 2026-12-15)

1. I etapo architektūros peržiūra ir atliktų pokyčių identifikavimas – 1.5 val.
2. Atnaujintos sistemos architektūros diagramos braižymas – 3 val.
3. Sistemos komponentų, modulių ir jų tarpusavio ryšių aprašymas – 4 val.
4. Pokyčių nuo I etapo analizės ir techninių sprendimų pagrindimo parengimas – 2.5 val.
5. Dokumento formatavimas, suvedimas pagal reikalavimus ir galutinė peržiūra – 1.5 val.

### Parengti matematikos pristatymą (terminas 2026-12-19)

1. Teorinės medžiagos apie tiesines lygtis rinkimas ir analizė – 1.5 val.
2. 10 skaidrių turinio plano ir struktūros sudarymas – 1 val.
3. Praktinių pavyzdžių ir uždavinių sprendimų parengimas skaidrėms – 1.5 val.
4. Skaidrių kūrimas ir vizualinis apipavidalinimas – 2.5 val.
5. Pristatymo kalbos paruošimas ir bandomasis pranešimo atlikimas – 1 val.

### Atlikti duomenų bazių laboratorinį darbą (terminas 2026-12-17)

1. Laboratorinio darbo reikalavimų analizė ir duomenų bazės schemos peržiūra – 0.5 val.
2. Duomenų bazės aplinkos paruošimas ir testinių duomenų importavimas – 0.75 val.
3. SQL užklausų su lentelių sujungimais (INNER, LEFT JOIN) kūrimas ir testavimas – 1.5 val.
4. Užklausų su GROUP BY, HAVING ir agregavimo funkcijomis realizavimas – 1.5 val.
5. Sudėtinių užklausų, apimančių JOIN ir GROUP BY veiksmus, sudarymas – 1.5 val.
6. Gautų rezultatų patikrinimas ir laboratorinio darbo ataskaitos parengimas – 1 val.

### Perskaityti knygą „Clean Code“ ir parašyti santrauką (terminas 2026-12-29)

Atsakymas atmestas: DI paslauga grąžino klaidą (HTTP 503)

### Pasiruošti anglų kalbos žodiniam egzaminui (terminas 2026-12-23)

Atsakymas atmestas: DI paslauga grąžino klaidą (HTTP 503)

