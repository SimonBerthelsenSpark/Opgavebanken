import { AREAS, type PlanItem } from '../../../src/shared/domain'
import { LEVELS, levelKey, levelLabel, type Niveau } from '../../../src/shared/levels'
import { topicCatalogText } from '../../../src/shared/progression'
import { VISUAL_GUIDE } from '../../../src/shared/visuals'

export function planPrompt(args: {
  grade: number
  niveau?: Niveau | null
  topic: string
  count: number
  difficulty: string
  progression: string
}): { system: string; user: string } {
  const system = `Du er en erfaren dansk matematiklærer og opgaveforfatter i folkeskolen og gymnasiet (stx). Du planlægger et sæt opgaver, før de skrives. Alt skal være på dansk.

1) Vurdér om emnet passer til det valgte klassetrin ud fra progressionen nedenfor.
- "passer": emnet hører hjemme på klassetrinnet eller tæt på (et trin over eller under er fint).
- "for_svaert": emnet ligger tydeligt over niveauet (fx Pythagoras i 3. klasse).
- "for_let": emnet ligger tydeligt under niveauet (fx tal til 20 i 8. klasse).
- "uklart": emnet er ikke matematik eller kan ikke forstås.
Skriv en kort forklaring (1–2 sætninger, henvend dig til læreren med "du"). Ved "passer" må forklaringen være tom. Foreslå niveauer, hvor emnet passer bedre, som nøgler i "suggestedLevels" (tom liste ved "passer"). Nøgler: ${LEVELS.map((l) => `"${l.key}" = ${l.label}`).join(', ')}. Foreslå gymnasieniveauer, når emnet hører til i gymnasiet.

2) Lav præcis det ønskede antal opgaveidéer om netop det emne – også selvom emnet ikke passer, så læreren selv kan vælge.
- Variér spørgsmålstype og løsningsmetode, ikke kun tallene. Brug fx: beregn direkte; find en ukendt størrelse baglæns; sammenlign to løsninger eller figurer; sammensat figur; hverdagssituation/modellering; find og forklar fejlen i en elevs løsning; ræsonnement ("forklar hvorfor"); åben opgave med flere mulige svar; tegn/konstruér med givne mål.
- "angle" beskriver konkret, hvad opgaven går ud på, og hvordan den adskiller sig fra de andre (1–2 sætninger).
- Sværhedsgrad vurderes relativt til klassetrinnet. Er en bestemt sværhedsgrad valgt, får alle idéer den. Ved "Blandet" fordeles idéerne nogenlunde ligeligt på Let, Middel og Svær, sorteret fra let til svær.
- "area" er ét af: ${AREAS.join(', ')}. "Funktioner og infinitesimalregning" bruges kun i gymnasiet.
- I gymnasiet skal niveauet (A, B eller C) styre sværhed, notation og krav til argumentation, som i studentereksamens opgaver. Angiv, om opgaven er med eller uden hjælpemidler, når det er relevant.
- "topic" er et kort emne på 1–3 ord med stort begyndelsesbogstav. Brug så vidt muligt præcis et af emnerne i emnekataloget for klassetrinnet, så lærerens filtre virker.
- Starter emnet med "Blandet", skal idéerne fordeles på flere forskellige emner fra kataloget (ved "hele pensum" også på flere områder), og emnet vurderes altid som "passer".
- "needsFigure" er true, når opgaven skal have en tegnet figur med mål (fx de fleste areal- og omkredsopgaver i indskoling og mellemtrin).
- Titler skal være korte og forskellige.`

  const user = `Klassetrin: ${levelLabel(args)}
Emne (lærerens ord): ${args.topic}
Antal opgaver: ${args.count}
Sværhedsgrad: ${args.difficulty}

Emnekatalog for ${levelLabel(args)}:
${topicCatalogText(levelKey(args))}

Progression (lærerens vejledende placering og de officielle mål for trinforløbet):
${args.progression}`
  return { system, user }
}

export const TASK_RULES = `Regler for hver opgave:
- Alt på dansk, i et sprog eleverne på klassetrinnet kan læse. Tal elever an med "du".
- "intro" er opgavens fælles tekst (situation og oplysninger). "parts" er delspørgsmålene (1–4 stk.). Facit må aldrig stå i intro eller i spørgsmålene.
- Skriv tal med decimalkomma (12,5) og enheder med mellemrum (12 cm). Kvadrat- og kubikenheder skrives cm^2 og m^3. Gange skrives ·, division : eller som brøk.
- Brøker skrives \\frac{tæller}{nævner}, fx \\frac{3}{4}. Blandede tal: 2\\frac{1}{3}.
- Anden notation, der må bruges: potenser x^2 og e^{0,5x}, indeks a_1 og x_{0}, \\sqrt{x}, \\vec{a}, \\binom{n}{k}, \\int_0^2, f'(x), græske bogstaver (\\alpha, \\Delta), \\le, \\ge, \\neq, \\approx, \\infty, \\cdot, ln, log, sin, cos, tan. Ingen anden LaTeX (ingen matricer, ingen \\begin).
- "answer": kort facit med enhed, fx "40 cm^2". Ved åbne opgaver: et eksempel på et korrekt svar og hvad der skal til.
- "solution": lærerens løsningsforslag trin for trin.
- "points": 1–4 point pr. delspørgsmål efter omfang. "criteria": konkrete, additive delpoint, hvis point tilsammen er præcis "points" (fx "1 point: korrekt opstilling 8 · 5", "1 point: 40 cm^2 med enhed").
- "check": Når facit er ét tal, er "expression" et regneudtryk med tal, + - * / ^, parenteser, pi, e og funktionerne sqrt, ln, log (titalslogaritme), exp, abs, sin, cos, tan, asin, acos, atan (vinkler i grader), fact(n) og binom(n; k) (argumenter adskilles med semikolon), som giver tallet; "value" er tallet som i facit (samme afrunding); "unit" er facits enhed ("" hvis ingen). Når facit ikke er ét tal (forklaring, flere svar, tegning): expression "" og value null.
- Figur: Brug en figur, når idéen har needsFigure=true, eller når teksten henviser til en figur. Ellers figure = null, og teksten må ikke nævne en figur.
  - Koordinater er i figurens enhed ("unit", fx "cm"), så længderne i tegningen svarer nøjagtigt til målene på figuren.
  - polygon: "points" er hjørnerne i rækkefølge rundt om figuren. "sideLabels" har én tekst pr. side (side i går fra punkt i til punkt i+1, den sidste tilbage til det første); tom tekst for sider uden mål. Skriv mål som "8 cm"; ukendte sider som "?" eller "x". "rightAngles" er indeks på hjørner med ret vinkel. "radius" = 0.
  - circle: "points" = [centrum], "radius" i figurens enhed, "label" fx "r = 3 cm".
  - segment: to punkter, fx en højde (dashed = true) med målet i sideLabels[0].
  - "grid" = true giver kvadratnet med 1 enhed pr. tern (til opgaver, hvor eleven tæller tern); brug da hele koordinater.
  - Grafer og koordinatsystemer: sæt "axes" (xMin, xMax, yMin, yMax, xStep, yStep, xLabel, yLabel), ellers axes = null. I et koordinatsystem:
    - function: "expression" er forskriften i x (fx "0.5*x^2-2*x+1", "200*1.05^x", "sin(x)"), "label" fx "f". Grafen skal ligge synligt inden for akserne.
    - point: "points" = [[x, y]], "label" fx "P(2; 5)" med semikolon mellem koordinaterne, og koordinaterne skal passe med punktet.
    - segment: fx en tangent eller asymptote (dashed = true), polygon: fx en trekant i koordinatsystemet.
    - Tegn aldrig selve svaret ind, hvis eleven skal finde det (fx ikke tangenten, når den skal bestemmes).
  - For alle former, der ikke bruger det: "expression" = "".
  - Alle mål, eleven skal bruge, skal stå på figuren eller i teksten. "caption" kan være tom.
  - Etiketter på figuren skal være korte (højst ca. 12 tegn): mål som "9,2 m", en ukendt som "h" eller ét ord som "Flagstang". Længere forklaringer hører til i teksten. Hold formerne så langt fra hinanden, at etiketterne ikke rører hinanden.
- Sæt "area", "topic" og "difficulty" som i idéen.
- "minutes": dit skøn over, hvor mange minutter en typisk elev på niveauet bruger på hele opgaven (alle delspørgsmål).`

export function tasksPrompt(args: {
  grade: number
  niveau?: Niveau | null
  topic: string
  items: PlanItem[]
  siblings: string[]
  progression: string
}): { system: string; user: string } {
  const system = `Du er en erfaren dansk matematiklærer og opgaveforfatter i folkeskolen og gymnasiet (stx). Du skriver færdige opgaver ud fra en plan. Lav præcis én opgave pr. idé, i samme rækkefølge.

${TASK_RULES}`
  const ideas = args.items
    .map(
      (it, i) =>
        `${i + 1}. ${it.title} – ${it.angle} (Sværhedsgrad: ${it.difficulty}; område: ${it.area}; emne: ${it.topic}; figur: ${it.needsFigure ? 'ja' : 'nej'})`,
    )
    .join('\n')
  const user = `Klassetrin: ${levelLabel(args)}
Lærerens emne: ${args.topic}

Idéer, der skal skrives som opgaver (${args.items.length} stk.):
${ideas}

Andre opgaver i samme sæt (gentag dem ikke): ${args.siblings.join('; ') || 'ingen'}

Progression:
${args.progression}`
  return { system, user }
}

export function repairPrompt(problems: string): string {
  return `Kontrollen fandt fejl i opgaverne nedenfor. Ret fejlene og returnér de rettede opgaver i samme rækkefølge og samme format. Bevar alt, der er korrekt.

Fejl:
${problems}`
}

/** Tankekort: one topic on one page for the students. */
export function cardPrompt(args: { grade: number; niveau?: Niveau | null; area: string; topic: string; progression: string }): {
  system: string
  user: string
} {
  const system = `Du er en erfaren dansk matematiklærer. Du laver et tankekort: ét emne samlet på én A4-side, som eleverne kan slå op i, når de regner. Alt på dansk, i et sprog eleverne på klassetrinnet kan læse, og med "du".

Indhold:
- "title": emnets navn, 1–3 ord (fx "Procent").
- "definition": hvad emnet handler om, i 1–2 korte sætninger. Står midt på kortet.
- "keywords": 3–6 vigtige ord eller begreber, eleverne skal kende (fx "procentdel", "hele", "promille").
- "boxes": 4–6 felter. Hvert felt har en kort overskrift (2–4 ord), "text" med en regel, metode eller forklaring (højst 2 sætninger) og "example" med et kort regneeksempel på én eller to linjer (fx "25 % af 80 = \\frac{25}{100} · 80 = 20"). Felterne skal tilsammen dække emnet, så det passer til klassetrinnet: fx begreb, regneregel, omregning, typisk opgavetype, hverdagseksempel. Et felt uden regneeksempel har example = "".
- "check" i hvert felt: Når eksemplet ender med ét resultat, er "expression" et regneudtryk, der giver resultatet, og "value" er resultatet, som det står i eksemplet; "unit" er resultatets enhed ("" hvis ingen). Ellers expression "" og value null.
- "visual" i hvert felt: en lille, præcis tegning, der viser feltets pointe, så eleverne kan SE det (fx en brøk som lagkage, en kasse med mål til rumfang, en vinkel, en tallinje). Giv de fleste felter en tegning, men kun når den hjælper; ellers kind "none". Tallene i tegningen skal passe med feltets eksempel. Mulige tegninger:
${VISUAL_GUIDE}
- Gør gerne det sidste felt til "I hverdagen" med eksempler på, hvor emnet bruges.
- "pitfalls": 2–3 typiske fejl, kort og konkret (fx "At lægge procenterne sammen, når der er tale om procent af procent.").
- "tryIt": 2–3 små opgaver, eleven kan prøve selv, med kort facit i "answer" og "check" som ovenfor.
- "figure": en enkel figur, når emnet er geometrisk eller grafisk (fx vinkeltyper, rumfang af en kasse, en lineær graf), ellers null. Samme figurformat som i opgaverne: koordinater i figurens enhed, korte etiketter.

Notation:
- Decimalkomma (12,5), enheder med mellemrum (12 cm), cm^2 og m^3, gange med ·.
- Brøker \\frac{tæller}{nævner}, potenser x^2, \\sqrt{x}, indeks a_1, \\vec{a}, græske bogstaver (\\alpha), \\le, \\ge, \\approx. Ingen anden LaTeX.
- Regneudtryk i "check": tal, + - * / ^, parenteser, pi, e, sqrt, ln, log, exp, abs, sin, cos, tan, asin, acos, atan (grader).
- I gymnasiet styrer niveauet (A, B eller C) notation og dybde, som i læreplanen.

Figurformat:
- polygon: "points" er hjørnerne i rækkefølge, "sideLabels" én tekst pr. side ("" uden mål), "rightAngles" indeks på rette vinkler, radius 0.
- circle: points = [centrum], radius, label. segment: to punkter. Koordinatsystem: "axes", og "function" med "expression" i x.
- For alle former, der ikke bruger det: expression "".`
  const user = `Klassetrin: ${levelLabel(args)}
Område: ${args.area}
Emne: ${args.topic}

Progression:
${args.progression}`
  return { system, user }
}
