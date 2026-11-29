/** Copyright and licence text shown on every page, PDF and Word file. */
export const RIGHTS_HOLDER = 'AImforA'
export const copyrightLine = (year = new Date().getFullYear()) => `© ${year} ${RIGHTS_HOLDER} · Opgavebanken. Alle rettigheder forbeholdes.`
export const LICENSE_LINE = 'Må kun bruges af lærere og skoler med gyldigt abonnement.'

export const TERMS: { heading: string; text: string }[] = [
  {
    heading: 'Ophavsret',
    text: `Opgaverne, illustrationerne, rettevejledningerne og de sæt, der dannes i Opgavebanken, er beskyttet af ophavsret og tilhører ${RIGHTS_HOLDER}.`,
  },
  {
    heading: 'Hvem må bruge materialet',
    text: 'Materialet må kun bruges af lærere og skoler med et gyldigt abonnement, og kun i egen undervisning: til at printe, dele med egne elever og bruge til prøver og opgaver i klassen.',
  },
  {
    heading: 'Det må du ikke',
    text: 'Du må ikke sælge, videregive eller offentliggøre opgaverne eller sættene uden for din egen undervisning, fx på hjemmesider, delingsplatforme eller til skoler uden abonnement. Når abonnementet ophører, må materialet ikke længere bruges.',
  },
  {
    heading: 'Elever',
    text: 'Elever må bruge de sæt, deres lærer deler med dem, men må ikke dele dem videre.',
  },
]
