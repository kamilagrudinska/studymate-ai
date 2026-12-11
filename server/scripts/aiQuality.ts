// DI pasiūlytų žingsnių kokybės vertinimo taisyklės (naudoja scripts/ai-eval.ts).
// Grynos funkcijos be tinklo ir DB, todėl jas galima patikrinti be tikro modelio.
//
// Kriterijai (pavyzdys kokybiškas, jei tenkina visus K1–K5):
//  K1 formatas    – atsakymas praėjo sistemos validaciją (3–8 unikalūs žingsniai, trukmės 0,25–40 val.);
//  K2 aktualumas  – ne mažiau kaip 60 % žingsnių susiję su užduotimi: turi bendrą šaknį su
//                   pavadinimu / aprašymu ARBA mini bent vieną tai užduočiai būdingą temą;
//  K3 aprėptis    – žingsniai apima ne mažiau kaip pusę iš anksto numatytų užduoties aspektų
//                   (pvz., Java egzaminui: OOP, kolekcijos, išimtys, praktika);
//  K4 konkretumas – kiekvienas žingsnis turi bent 2 prasminius (ne bendrinius) žodžius,
//                   o žingsniai nėra beveik vienodi (bendrų šaknų dalis < 70 %);
//  K5 trukmė      – bendra trukmė 1–60 val., telpa iki termino (≤ 8 val. per dieną)
//                   ir nė vienas žingsnis neužima daugiau kaip 60 % viso laiko.
import { normalize, totalHours } from '../src/domain/stepRules.ts';
import type { TaskStep } from '../src/domain/types.ts';

export interface EvalSample {
    title: string;
    description: string;
    /** Po kiek dienų nuo vertinimo dienos terminas. */
    daysAhead: number;
    /** Užduoties aspektai; kiekvienas aspektas – žodžių pradžių (šaknų) sąrašas. */
    aspects: string[][];
}

// Terminai skaičiuojami nuo vertinimo dienos, kad K5 („telpa iki termino“) būtų prasmingas
// nepriklausomai nuo to, kada vertinimas paleidžiamas.
// aspects – kiekvienai užduočiai būdingos temos (žodžių pradžios), pagal kurias tikrinama K2 ir K3.
export const EVAL_SAMPLES: EvalSample[] = [
    {
        title: 'Pasiruošti Java egzaminui', description: 'OOP principai, kolekcijos, išimtys', daysAhead: 10,
        aspects: [
            ['oop', 'objekt', 'klas', 'paveld', 'inkapsul', 'polimorf', 'abstrak', 'sąsaj', 'interfeis'],
            ['kolekc', 'list', 'map', 'set', 'arraylist', 'hashmap', 'sąraš'],
            ['išim', 'exception', 'try', 'catch'],
            ['kartot', 'pakartot', 'praktik', 'uždavin', 'bandom', 'pavyzd', 'spręs', 'išspręs', 'test'],
        ],
    },
    {
        title: 'Parašyti kursinio darbo architektūros dokumentą', description: 'Schema, komponentai, kas pasikeitė nuo I etapo', daysAhead: 4,
        aspects: [
            ['schem', 'diagram', 'brėž', 'nubrėž'],
            ['kompon', 'modul', 'sluoks', 'architekt'],
            ['pokyč', 'pasikeit', 'palygin', 'skirtum', 'etap'],
            ['peržiūr', 'redag', 'patikrin', 'pateik', 'galutin', 'korekt'],
        ],
    },
    {
        title: 'Parengti matematikos pristatymą', description: 'Tema – tiesinės lygtys, 10 skaidrių', daysAhead: 8,
        aspects: [
            ['lygt', 'tiesin', 'sprend', 'pavyzd', 'teor', 'formul'],
            ['skaidr', 'maket', 'dizain', 'struktūr', 'plan'],
            ['repet', 'pasirepet', 'pratyb', 'kalbėj', 'išband'],
        ],
    },
    {
        title: 'Atlikti duomenų bazių laboratorinį darbą', description: 'SQL užklausos su JOIN ir GROUP BY', daysAhead: 6,
        aspects: [
            ['sql', 'užklaus', 'select'],
            ['join', 'jungt', 'sujung', 'lentel'],
            ['group', 'grupav', 'sugrup', 'agreg', 'count', 'sum'],
            ['ataskait', 'rezultat', 'patikrin', 'test', 'pateik', 'aprašy'],
        ],
    },
    {
        title: 'Perskaityti knygą „Clean Code“ ir parašyti santrauką', description: '3–4 puslapių santrauka', daysAhead: 18,
        aspects: [
            ['skait', 'perskait', 'knyg', 'skyri'],
            ['užraš', 'konspekt', 'pastab', 'idėj', 'princip', 'pasižym'],
            ['santrauk', 'rašy', 'parašy', 'juodraš'],
            ['peržiūr', 'redag', 'taisy', 'patikrin'],
        ],
    },
    {
        title: 'Pasiruošti anglų kalbos žodiniam egzaminui', description: 'B2 lygis, temos: technologijos ir darbas', daysAhead: 12,
        aspects: [
            ['žodyn', 'žodž', 'fraz', 'leksik', 'termin'],
            ['technolog', 'darb', 'karjer', 'profes'],
            ['kalbėj', 'pokalb', 'dialog', 'monolog', 'atsakin', 'klausim'],
            ['klausym', 'klausy', 'tarim', 'įraš', 'podcast', 'video'],
        ],
    },
];

export interface CriterionResult {
    ok: boolean;
    detail: string;
}

export interface QualityResult {
    k2: CriterionResult;
    k3: CriterionResult;
    k4: CriterionResult;
    k5: CriterionResult;
    ok: boolean;
}

export const MIN_RELATED_SHARE = 0.6;
export const MAX_SIMILARITY = 0.7;
export const MAX_HOURS_PER_DAY = 8;
export const MAX_STEP_SHARE = 0.6;

// Bendriniai žodžiai, kurie nieko nepasako apie konkretų darbą. Tikrinamos žodžių pradžios,
// pvz., „pradėti“, „baigti“, „atlikti“, „darbas“, „užduotis“.
const GENERIC_PREFIXES = [
    'pradė', 'pradž', 'tęst', 'tęsi', 'baig', 'pabaig', 'darb', 'užduot', 'atlik', 'padar', 'dirb',
    'įvair', 'papild', 'žingsn',
];
// Trumpi žodžiai tikrinami tiksliai, kad nebūtų atmesti, pvz., „galutinis“ ar „dalyvauti“.
const GENERIC_WORDS = new Set([
    'kita', 'kitas', 'kitus', 'kitą', 'dalis', 'dalį', 'visa', 'visą', 'viską', 'reikia', 'galima',
    'pagal', 'apie', 'bei', 'arba', 'tam', 'tai', 'prie', 'nuo', 'iki', 'kad',
]);

function isGeneric(word: string): boolean {
    return GENERIC_WORDS.has(word) || GENERIC_PREFIXES.some(prefix => word.startsWith(prefix));
}

function words(text: string): string[] {
    return normalize(text).split(' ').filter(Boolean);
}

function stem(word: string): string {
    return word.slice(0, 5);
}

// Prasminių (ne bendrinių) žodžių šaknys; ≥ 4 raidės, kad būtų įtraukti ir „Java“, „OOP“ tipo žodžiai.
function stems(text: string): Set<string> {
    return new Set(meaningfulWords(text).filter(word => word.length >= 4).map(stem));
}

function matchesAny(text: string, prefixes: string[]): boolean {
    return words(text).some(word => prefixes.some(prefix => word.startsWith(prefix)));
}

function meaningfulWords(text: string): string[] {
    return words(text).filter(word => word.length >= 3 && !isGeneric(word));
}

function similarity(a: string, b: string): number {
    const sa = new Set(meaningfulWords(a).map(stem));
    const sb = new Set(meaningfulWords(b).map(stem));
    if (sa.size === 0 || sb.size === 0) return 0;
    const common = [...sa].filter(s => sb.has(s)).length;
    return common / Math.min(sa.size, sb.size);
}

export function isRelated(stepTitle: string, sample: EvalSample): boolean {
    const taskStems = stems(`${sample.title} ${sample.description}`);
    const shareStem = [...stems(stepTitle)].some(s => taskStems.has(s));
    return shareStem || matchesAny(stepTitle, sample.aspects.flat());
}

export function evaluateSteps(steps: TaskStep[], sample: EvalSample): QualityResult {
    // K2 aktualumas
    const related = steps.filter(step => isRelated(step.title, sample)).length;
    const k2: CriterionResult = {
        ok: related / steps.length >= MIN_RELATED_SHARE,
        detail: `${related}/${steps.length}`,
    };

    // K3 aprėptis
    const covered = sample.aspects.filter(aspect => steps.some(step => matchesAny(step.title, aspect))).length;
    const neededAspects = Math.ceil(sample.aspects.length / 2);
    const k3: CriterionResult = {
        ok: covered >= neededAspects,
        detail: `${covered}/${sample.aspects.length} (reikia ${neededAspects})`,
    };

    // K4 konkretumas
    const vague = steps.filter(step => meaningfulWords(step.title).length < 2);
    let similarPair: [string, string] | null = null;
    for (let i = 0; i < steps.length && !similarPair; i++) {
        for (let j = i + 1; j < steps.length; j++) {
            if (similarity(steps[i].title, steps[j].title) >= MAX_SIMILARITY) {
                similarPair = [steps[i].title, steps[j].title];
                break;
            }
        }
    }
    const k4Problems = [
        ...vague.map(step => `per bendras: „${step.title}“`),
        ...(similarPair ? [`panašūs: „${similarPair[0]}“ ir „${similarPair[1]}“`] : []),
    ];
    const k4: CriterionResult = {
        ok: k4Problems.length === 0,
        detail: k4Problems.length === 0 ? 'konkretūs' : k4Problems.join('; '),
    };

    // K5 trukmė
    const hours = totalHours(steps);
    const available = sample.daysAhead * MAX_HOURS_PER_DAY;
    const largest = Math.max(...steps.map(step => step.hours));
    const k5Problems = [
        ...(hours < 1 || hours > 60 ? ['ne 1–60 val.'] : []),
        ...(hours > available ? [`netelpa iki termino (${available} val.)`] : []),
        ...(largest > hours * MAX_STEP_SHARE ? ['vienas žingsnis > 60 % laiko'] : []),
    ];
    const k5: CriterionResult = {
        ok: k5Problems.length === 0,
        detail: `${hours} val.${k5Problems.length ? ` – ${k5Problems.join(', ')}` : ''}`,
    };

    return { k2, k3, k4, k5, ok: k2.ok && k3.ok && k4.ok && k5.ok };
}
