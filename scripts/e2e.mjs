/**
 * Browser test of the full teacher flow, run against the local stack:
 *   Auth emulator + scripts/local-api.ts (MOCK_AI=1) + `vite --mode e2e`.
 * Usage: BASE_URL=http://localhost:5173 CHROME=/usr/bin/google-chrome node scripts/e2e.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import puppeteer from 'puppeteer-core'

const BASE = process.env.BASE_URL ?? 'http://localhost:5173'
const OUT = resolve('test-output/e2e')
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--window-size=1300,1000'],
  defaultViewport: { width: 1300, height: 1000 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Terminsprøve 5. kl.' : undefined))
const api = []
page.on('request', (r) => {
  if (r.url().includes('/api/')) {
    api.push(r.url().replace(/.*\/api\//, ''))
    if (process.env.DEBUG) console.log('API', Date.now() % 100000, r.url(), r.postData()?.slice(-60))
  }
})
const downloads = { names: {}, done: [] }
const bcdp = await browser.target().createCDPSession()
await bcdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: OUT, eventsEnabled: true })
bcdp.on('Browser.downloadWillBegin', (e) => {
  downloads.names[e.guid] = e.suggestedFilename
})
bcdp.on('Browser.downloadProgress', (e) => {
  if (e.state === 'completed') downloads.done.push(e.guid)
})

const clickText = async (text, sel = 'button') => {
  const handle = await page.waitForFunction(
    (t, s) => [...document.querySelectorAll(s)].find((b) => b.textContent.trim().startsWith(t) && !b.disabled),
    { timeout: 20000 },
    text,
    sel,
  )
  // centre it first, so sticky bars at the top or bottom cannot cover it; then a real mouse click
  await handle.asElement().evaluate((b) => b.scrollIntoView({ block: 'center' }))
  await handle.asElement().click()
}
const bodyText = () => page.evaluate(() => document.body.innerText)
const waitText = (t, timeout = 30000) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout }, t)
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false })
const setSelect = (label, value) =>
  page.evaluate(
    (l, v) => {
      const root = document.querySelector('section.filters') ?? document.querySelector('form.gen-form') ?? document
      const f = [...root.querySelectorAll('label.field')].find((x) => x.querySelector('.field-label')?.textContent === l)
      const s = f.querySelector('select')
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
      setter.call(s, v)
      s.dispatchEvent(new Event('change', { bubbles: true }))
    },
    label,
    value,
  )
const setInput = async (selector, value) => {
  await page.focus(selector)
  await page.keyboard.down('Control')
  await page.keyboard.press('a')
  await page.keyboard.up('Control')
  await page.keyboard.press('Backspace')
  await page.type(selector, value)
}
const handled = new Set()
async function downloadOne(buttonText, start, ext) {
  await clickText(buttonText)
  let guid
  for (let i = 0; i < 160 && !guid; i++) {
    guid = downloads.done.find((g) => !handled.has(g) && (downloads.names[g] ?? '').startsWith(start) && downloads.names[g].endsWith(ext))
    if (!guid && i > 8) guid = downloads.done.find((g) => !handled.has(g) && downloads.names[g] === 'download')
    if (!guid) await sleep(250)
  }
  if (!guid) throw new Error(`${start}${ext} blev ikke hentet`)
  handled.add(guid)
  return `${OUT}/${guid}`
}
async function downloadAll(prefix) {
  const named = {}
  for (const [label, kind, start] of [
    ['Elevens opgavesæt', 'elev', 'Elevark'],
    ['Rettevejledning', 'laerer', 'Rettevejledning'],
    ['Pointtabel', 'point', 'Pointtabel'],
  ]) {
    await clickText(label)
    // wait for a finished download with the expected name that we have not used yet
    let guid
    for (let i = 0; i < 120 && !guid; i++) {
      guid = downloads.done.find((g) => !handled.has(g) && (downloads.names[g] ?? '').startsWith(start))
      // headless Chrome now and then saves a blob download as "download"; downloads run one at a time
      if (!guid && i > 8) guid = downloads.done.find((g) => !handled.has(g) && downloads.names[g] === 'download')
      if (!guid) await sleep(250)
    }
    if (!guid) {
      console.log('DL', await page.$eval('h1', (h) => h.textContent), JSON.stringify(downloads.names).slice(-150), downloads.done.length, await page.$$eval('.notice, .dl-grid', (x) => x.map((e) => e.textContent.slice(0, 200))))
      throw new Error(`PDF'en "${label}" blev ikke hentet`)
    }
    handled.add(guid)
    const to = `${OUT}/${prefix}-${kind}.pdf`
    renameSync(`${OUT}/${guid}`, to)
    named[kind] = execFileSync('pdftotext', ['-layout', to, '-']).toString()
  }
  return named
}
// in-app navigation (the e2e data layer lives in memory, so no full reloads)
const go = async (path) => {
  await page.evaluate((p) => {
    history.pushState(null, '', p)
    dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await sleep(300)
}
const labelsIn = (txt) => [...txt.matchAll(/^\s*(\d+[a-f]?)\s{2,}/gm)].map((m) => m[1])

try {
  // ---- login
  await page.goto(BASE, { waitUntil: 'networkidle0' })
  await waitText('Sådan virker det')
  if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/00-forside.png`, fullPage: true })
  check('Forsiden fortæller, hvad Opgavebanken kan, og har Opret bruger', (await bodyText()).includes('Prøver i rigtigt format'))
  await clickText('Opret bruger')
  await waitText('Opret konto')
  await page.type('input[type=email]', `laerer${Date.now()}@skole.dk`)
  await page.type('input[type=password]', 'hemmelig123')
  await clickText('Opret konto')
  await waitText('Velkommen til Opgavebanken')
  await page.select('select[aria-label="Mit niveau"]', '5')
  await clickText('Kom i gang')
  await waitText('Din opgavebank er tom')
  check('Ny lærer får velkomst, vælger niveau og lander på opgavebanken', true)
  await page.click('a.wordmark')
  await waitText('Gå til opgavebanken →')
  check('Logoet viser forsiden, også når man er logget ind', (await bodyText()).includes('Det kan du') && !(await bodyText()).includes('Opret bruger'))
  await clickText('Gå til opgavebanken →')
  await waitText('Din opgavebank er tom')

  // ---- generate 12 tasks about area for 5th grade (double click)
  await clickText('Generér dine første opgaver')
  await page.waitForSelector('form.gen-form')
  await setSelect('Klassetrin', '5')
  await setSelect('Emne', 'custom')
  await page.waitForSelector('input[placeholder="fx omkreds og areal"]')
  await setInput('input[placeholder="fx omkreds og areal"]', 'omkreds og areal')
  await setInput('form.gen-form input[type=number]', '12')
  // a fast double click: two clicks in the same moment
  await page.$eval('form.gen-form button[type=submit]', (b) => {
    b.click()
    b.click()
  })
  await waitText('Forhåndsvisning · 12 af 12 opgaver', 60000)
  const plans = api.filter((a) => a.startsWith('plan')).length
  const gens = api.filter((a) => a.startsWith('generate')).length
  check('Dobbeltklik giver kun ét plan-kald', plans === 1, `plan=${plans}, generate=${gens} (bidder á 2)`)
  const genInfo = await page.evaluate(() => ({
    items: document.querySelectorAll('.gen-item').length,
    titles: [...document.querySelectorAll('.gen-item h3')].map((h) => h.textContent),
    verified: document.querySelectorAll('.badge.ok').length,
    flagged: document.querySelectorAll('.gen-item .notice.attention').length,
  }))
  check('12 forskellige opgaver i forhåndsvisningen', genInfo.items === 12 && new Set(genInfo.titles).size === 12)
  check('Facit efterregnet med kode', genInfo.verified > 0 && genInfo.flagged === 0, `${genInfo.verified} delspørgsmål efterregnet, ${genInfo.flagged} markeret`)
  await shot('01-forhaandsvisning')

  // ---- correct one answer (task 1, part a)
  await page.evaluate(() => [...document.querySelectorAll('.gen-item')][0].querySelector('button.btn.outline').click())
  await page.waitForSelector('form.editor')
  const oldAnswer = await page.$eval('input[aria-label="Facit 1"]', (i) => i.value)
  const corrected = `${oldAnswer} – RETTET AF LÆRER`
  await setInput('input[aria-label="Facit 1"]', corrected)
  await clickText('Gem ændringer')
  await waitText('Rettet af dig')
  check('Læreren retter ét facit i forhåndsvisningen', (await bodyText()).includes('RETTET AF LÆRER'))
  const firstTitle = genInfo.titles[0].replace(/^1\. /, '').trim()

  // ---- save to bank
  await clickText('Gem 12 i banken')
  await waitText('12 opgaver er gemt i banken')
  const rows = await page.$$eval('table.bank tbody tr', (r) => r.length)
  check('12 opgaver gemt i banken', rows === 12)
  for (const width of [1600, 1324, 900, 420]) {
    await page.setViewport({ width, height: 700 })
    await sleep(200)
    const scroll = await page.$eval('.tabs', (t) => t.scrollWidth > t.clientWidth + 1 && getComputedStyle(t).scrollbarWidth !== 'none')
    if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/menu-${width}.png`, clip: { x: 0, y: 0, width, height: 130 } })
    check(`Menuen har ingen synlig scrollbar ved ${width}px`, !scroll)
  }
  await page.setViewport({ width: 1300, height: 1000 })
  await page.waitForFunction(() => document.querySelectorAll('table.bank .thumb img').length >= 12, { timeout: 30000 })
  check('Nye opgaver får automatisk en illustration', true)
  await page.click('.pic-toggle input')
  await sleep(300)
  const thumbsOff = await page.$$eval('table.bank .thumb', (x) => x.length)
  await page.click('.pic-toggle input')
  await sleep(300)
  check('Illustrationer kan slås fra og til', thumbsOff === 0 && (await page.$$eval('table.bank .thumb img', (x) => x.length)) >= 12)
  // ---- shared bank: a colleague's task is visible and usable, but not editable
  await page.evaluate(() =>
    window.__addForeignTask({
      id: 'kollega1', ownerUid: 'en-anden-laerer', title: 'Kollegas brøkopgave', intro: 'Pizzaen deles.', figure: null,
      parts: [{ question: 'Hvor meget er \\frac{1}{2} + \\frac{1}{4}?', answer: '\\frac{3}{4}', solution: 'Fælles nævner', points: 1,
        criteria: [{ points: 1, description: 'Korrekt' }], check: { expression: '1/2+1/4', value: 0.75, unit: '' } }],
      grade: 5, area: 'Tal og regnestrategier', topic: 'Brøker', difficulty: 'Let', issues: [], verified: [true],
      source: 'ai', editedByTeacher: false, createdAt: 1, updatedAt: 1,
    }),
  )
  await waitText('Kollegas brøkopgave')
  await page.evaluate(() => [...document.querySelectorAll('table.bank button.link.title')].find((b) => b.textContent === 'Kollegas brøkopgave').click())
  await sleep(200)
  const foreign = await bodyText()
  check('Kollegers opgaver ses i den fælles bank, men kan ikke rettes', foreign.includes('lavet af en kollega') && foreign.includes('Kollega'))
  await page.evaluate(() => [...document.querySelectorAll('label.inline.mine input')][0].click())
  await sleep(200)
  const mineRows = await page.$$eval('table.bank tbody tr', (r) => r.length)
  check('“Kun mine opgaver” skjuler kollegers opgaver', mineRows === 12, `${mineRows} rækker`)
  await page.evaluate(() => [...document.querySelectorAll('label.inline.mine input')][0].click())
  await sleep(200)

  // ---- report an error in the colleague's task
  await page.evaluate(() => [...document.querySelectorAll('tr.detail button')].find((b) => b.textContent === 'Meld fejl i opgaven').click())
  await page.type('textarea[aria-label="Beskriv fejlen"]', 'Facit skal være 3/4, men forklaringen mangler')
  await clickText('Send fejlmelding')
  await waitText('Fejlen er meldt')
  await sleep(300)
  check('Fejlmelding vises som “Fejl meldt” i banken', (await bodyText()).includes('Fejl meldt'))
  await page.evaluate(() => [...document.querySelectorAll('table.bank button.link.title')].find((b) => b.textContent === 'Kollegas brøkopgave').click())

  // ---- favourites, collections and copying a colleague's task
  await page.evaluate(() => [...document.querySelectorAll('table.bank tbody tr')].find((r) => r.textContent.includes('Kollegas brøkopgave')).querySelector('button.star').click())
  await sleep(300)
  await page.select('select[aria-label="Samling"]', 'favoritter')
  await sleep(300)
  const favRows = await page.$$eval('table.bank tbody tr', (r) => r.map((x) => x.textContent))
  check('Favorit med stjerne og filter “Mine favoritter”', favRows.length === 1 && favRows[0].includes('Kollegas brøkopgave'))
  await page.select('select[aria-label="Samling"]', '')
  await page.evaluate(() => [...document.querySelectorAll('table.bank button.link.title')].find((b) => b.textContent === 'Kollegas brøkopgave').click())
  await sleep(200)
  await page.select('select[aria-label="Gem i samling"]', '__new')
  await waitText('Ligger i: Terminsprøve 5. kl.')
  check('Opgave kan lægges i en ny samling', true)
  await clickText('Kopiér til mine opgaver')
  await waitText('er kopieret til dine opgaver')
  await sleep(300)
  const copyRow = await page.evaluate(() => [...document.querySelectorAll('table.bank tbody tr')].map((r) => r.innerText).find((t) => t.includes('(min kopi)')) ?? '')
  check('Kollegas opgave kan kopieres til en egen, redigerbar version', copyRow.includes('Kollegas brøkopgave (min kopi)') && !copyRow.includes('Kollega\t'), copyRow.split('\t')[1])

  // ---- a gymnasium task with a graph and notation
  await page.evaluate(() =>
    window.__addForeignTask({
      id: 'kollega2', ownerUid: 'en-anden-laerer', title: 'Kollegas tangentopgave',
      intro: "Figuren viser grafen for f(x) = \\frac{1}{2}x^2 - 2x + 1. Vækst: e^{0,5x}, \\vec{a} og \\binom{10}{3}.",
      figure: { unit: '', grid: true, caption: '', axes: { xMin: -2, xMax: 6, yMin: -3, yMax: 8, xStep: 1, yStep: 1, xLabel: 'x', yLabel: 'y' },
        shapes: [
          { kind: 'function', expression: '0.5x^2-2x+1', points: [], radius: 0, sideLabels: [], rightAngles: [], dashed: false, label: 'f' },
          { kind: 'point', expression: '', points: [[4, 1]], radius: 0, sideLabels: [], rightAngles: [], dashed: false, label: 'P(4; 1)' },
        ] },
      parts: [{ question: "Bestem f'(4).", answer: '2', solution: "f'(x) = x - 2", points: 1,
        criteria: [{ points: 1, description: 'Korrekt' }], check: { expression: '4-2', value: 2, unit: '' } }],
      grade: 11, niveau: 'B', area: 'Funktioner og infinitesimalregning', topic: 'Differentialregning', difficulty: 'Middel',
      issues: [], verified: [true], source: 'ai', editedByTeacher: false, createdAt: 2, updatedAt: 2,
    }),
  )
  await setSelect('Klassetrin', '')
  await waitText('Kollegas tangentopgave')
  await page.evaluate(() => [...document.querySelectorAll('table.bank button.link.title')].find((b) => b.textContent === 'Kollegas tangentopgave').click())
  await sleep(300)
  const graphOk = await page.evaluate(() => {
    const svg = [...document.querySelectorAll('tr.detail svg')].pop()
    const longest = Math.max(0, ...[...(svg?.querySelectorAll('polyline') ?? [])].map((p) => p.getAttribute('points').split(' ').length))
    const html = document.querySelector('tr.detail')?.innerHTML ?? ''
    return { longest, sup: html.includes('<sup>'), vec: html.includes('class="vec"'), binom: html.includes('binom') }
  })
  await page.evaluate(() => document.querySelector('tr.detail')?.scrollIntoView())
  await shot('08-graf')
  check('Graf og gymnasienotation vises', graphOk.longest > 50 && graphOk.sup && graphOk.vec && graphOk.binom, JSON.stringify(graphOk))
  const bankRow = await page.evaluate(() => [...document.querySelectorAll('table.bank tbody tr')].map((r) => r.innerText).find((t) => t.includes('Kollegas tangentopgave')) ?? '')
  check('Bankrækken viser gymnasieniveau', bankRow.includes('2.g B'), bankRow.split('\t').slice(1, 3).join(' | '))
  await page.evaluate(() => [...document.querySelectorAll('table.bank button.link.title')].find((b) => b.textContent === 'Kollegas tangentopgave').click())

  await go('/generer')
  check('Gemte opgaver forsvinder fra “Generér opgaver”', !(await bodyText()).includes('Forhåndsvisning'))
  await go('/')

  // ---- filter and select 5 across filters
  await setSelect('Emne', 'Areal')
  await sleep(200)
  const arealRows = await page.$$eval('table.bank tbody tr', (r) => r.length)
  const pickRows = async (n, mustInclude) =>
    page.evaluate(
      (n, must) => {
        const rows = [...document.querySelectorAll('table.bank tbody tr')]
        const ordered = must ? [...rows.filter((r) => r.textContent.includes(must)), ...rows.filter((r) => !r.textContent.includes(must))] : rows
        ordered.slice(0, n).forEach((r) => r.querySelector('input[type=checkbox]').click())
      },
      n,
      mustInclude,
    )
  await pickRows(3, firstTitle)
  await setSelect('Emne', 'Omkreds')
  await sleep(200)
  await pickRows(2)
  await setSelect('Emne', '')
  const bar = await page.$eval('.selection-bar', (e) => e.innerText)
  check('Valg bevares på tværs af filtre', /^5 valgt/.test(bar), `${bar.split('\n')[0]} (Areal-filter viste ${arealRows})`)
  await shot('02-bank-valgt')

  // ---- set preview: title, reorder
  await clickText('Dan opgavesæt')
  await waitText('Nyt opgavesæt')
  const before = await page.$$eval('.set-item h3', (h) => h.map((x) => x.textContent))
  await page.evaluate(() => document.querySelectorAll('.set-item')[1].querySelector('button[aria-label^="Flyt"]').click())
  await sleep(200)
  const after = await page.$$eval('.set-item h3', (h) => h.map((x) => x.textContent))
  const strip = (s) => s.replace(/^Opgave \d+: /, '').replace(/\s*\(\d+ point\)$/, '')
  check('Rækkefølgen kan ændres', strip(after[0]) === strip(before[1]) && strip(after[1]) === strip(before[0]))
  await setInput('.set-head input', 'Areal og omkreds - test')
  const order = after.map(strip)
  await shot('03-saet-forhaandsvisning')
  await clickText('Godkend og gem sæt')
  await waitText('Download alle tre')
  const setUrl = page.url()
  const pdf = await downloadAll('manuel')
  check('Tre PDF’er hentet', Boolean(pdf.elev && pdf.laerer && pdf.point))
  await shot('04-gemt-saet')

  // ---- cross-checks on the PDFs
  check('Elevarket er uden facit', !pdf.elev.includes('RETTET AF LÆRER') && !/Facit|Løsningsforslag|delpoint/i.test(pdf.elev))
  check('Rettet facit står i rettevejledningen', pdf.laerer.includes('RETTET AF LÆRER'))
  const orderIn = (txt) => order.map((t) => txt.indexOf(t.slice(0, 25)))
  const asc = (a) => a.every((v, i) => v >= 0 && (i === 0 || v > a[i - 1]))
  check('Rækkefølgen følger forhåndsvisningen i alle tre PDF’er', asc(orderIn(pdf.elev)) && asc(orderIn(pdf.laerer)) && asc(orderIn(pdf.point)))
  const lp = labelsIn(pdf.point).filter((l) => l !== '')
  const le = labelsIn(pdf.elev)
  const ll = labelsIn(pdf.laerer)
  check('Nummerering stemmer på tværs', JSON.stringify(lp) === JSON.stringify(le) && JSON.stringify(le) === JSON.stringify(ll), lp.join(' '))
  const elevPts = [...pdf.elev.matchAll(/\((\d+) p\)/g)].reduce((s, m) => s + Number(m[1]), 0)
  const guidePts = [...pdf.laerer.matchAll(/^\s*\d+[a-f]?\s.*?\s(\d+) ?p\s*$/gm)].reduce((s, m) => s + Number(m[1]), 0)
  const total = Number(/I alt\s+(\d+)/.exec(pdf.point)?.[1])
  const headerTotal = Number(/i alt (\d+) point/.exec(pdf.elev)?.[1])
  check('Point stemmer på tværs', elevPts === total && guidePts === total && headerTotal === total, `elev=${elevPts}, vejledning=${guidePts}, tabel=${total}`)

  // ---- share digitally with a QR code
  await go(new URL(setUrl).pathname)
  await clickText('Lav elevlink og QR-kode')
  await page.waitForSelector('input[aria-label="Elevlink"]')
  const link = await page.$eval('input[aria-label="Elevlink"]', (i) => i.value)
  const hasQr = await page.$$eval('img[alt^="QR-kode"]', (i) => i.length)
  await shot('11-del-digitalt')
  const token = link.split('/elev/')[1]
  await go(`/elev/${token}`)
  await waitText('Skriv dine svar')
  const studentText = await bodyText()
  await shot('12-elevside')
  check('Elevsiden viser illustrationerne', (await page.$$eval('img.task-illu', (x) => x.length)) >= 1)
  check('Digitalt elevsæt via link og QR-kode, uden facit', hasQr > 0 && studentText.includes(order[0].slice(0, 20)) && !studentText.includes('RETTET AF LÆRER') && !/Facit|Løsningsforslag/.test(studentText), link)
  await go(new URL(setUrl).pathname)
  await waitText('Download alle tre')

  // ---- Word export
  const docx = await downloadOne('Word (.docx)', 'Elevark', '.docx')
  const xml = execFileSync('unzip', ['-p', docx, 'word/document.xml']).toString()
  check('Elevark som Word-fil med opgaverne', xml.includes(order[0].slice(0, 15)) && xml.includes('Navn') && !xml.includes('RETTET AF LÆRER'))

  // ---- the class's points
  await clickText('Indtast point')
  await page.waitForSelector('input[aria-label="Elev 1 1a"]')
  await page.type('input[aria-label="Elev 1 1a"]', '0')
  await page.type('input[aria-label="Elev 2 1a"]', '1')
  await page.type('input[aria-label="Elev 1 1b"]', '1')
  await page.type('input[aria-label="Elev 2 1b"]', '1')
  await waitText('Klassen havde svært ved')
  const weak = await page.$eval('.results .notice', (e) => e.innerText)
  await shot('13-klassens-point')
  check('Klassens point viser de svære opgaver', weak.includes('1a (25 %)'), weak.split('\n')[0])
  await clickText('Lav øvesæt med nye varianter')
  await waitText('Øvesæt med nye varianter', 30000)
  check('Øvesæt af de svære opgaver laves med ét klik', (await page.$$('.set-item')).length >= 1)

  // ---- snapshot: edit the task in the bank afterwards
  await go('/')
  await page.evaluate((t) => [...document.querySelectorAll('table.bank button.link.title')].find((b) => b.textContent === t).click(), firstTitle)
  await clickText('Rediger')
  await page.waitForSelector('input[aria-label="Facit 1"]')
  await setInput('input[aria-label="Facit 1"]', 'NY VERSION EFTER GEM')
  await clickText('Gem ændringer')
  await waitText('Opgaven er opdateret')
  await go(new URL(setUrl).pathname)
  await waitText('Download alle tre')
  const again = await downloadAll('genaabnet')
  check('Gemt sæt er et øjebliksbillede', again.laerer.includes('RETTET AF LÆRER') && !again.laerer.includes('NY VERSION'))
  check('QR-kode til den digitale udgave står på elevarket', again.elev.includes('Digital udgave'))
  const imgs = execFileSync('pdfimages', ['-list', `${OUT}/genaabnet-elev.pdf`]).toString().split('\n').filter((l) => /\bjpeg\b|\bimage\b/.test(l)).length
  check('Ophavsret og abonnementsvilkår står på alle tre PDF\'er', ['elev', 'laerer', 'point'].every((k) => again[k].includes('Alle rettigheder forbeholdes') && again[k].includes('gyldigt abonnement')))
  await clickText('Se elevarket')
  await page.waitForSelector('.pdf-preview', { timeout: 20000 })
  const previewOk = await page.$eval('.pdf-preview', async (d) => (await (await fetch(d.dataset.src)).arrayBuffer()).byteLength > 1000)
  check('Elevarket kan forhåndsvises på siden', previewOk)
  await clickText('Luk forhåndsvisning')
  // ---- the board: a set on the projector
  await clickText('▶ Vis på tavlen')
  await page.waitForSelector('.board-body h1')
  const b1 = await page.$eval('.board-title', (x) => x.textContent)
  await page.keyboard.press('ArrowRight')
  await sleep(200)
  const b2 = await page.$eval('.board-title', (x) => x.textContent)
  const noAnswer = (await page.$$('.board-answer')).length === 0
  await page.keyboard.press('Space')
  await sleep(200)
  const answerShown = (await page.$$('.board-answer')).length === 1 && (await page.$$('.board-solution')).length === 0
  await page.keyboard.press('Space')
  await sleep(200)
  const solutionShown = (await page.$$('.board-solution')).length === 1
  const t0 = await page.$eval('.board-timer .num', (x) => x.textContent)
  await clickText('Start')
  await sleep(2200)
  const t1 = await page.$eval('.board-timer .num', (x) => x.textContent)
  await shot('15-tavle')
  check(
    'Tavlen: én opgave ad gangen, svar og løsning trin for trin, timer',
    b1.includes('Opgave 1 af 5') && b2.includes('Opgave 2 af 5') && noAnswer && answerShown && solutionShown && t0 !== t1,
    `${t0} → ${t1}`,
  )
  await clickText('← Tilbage')
  await waitText('Download alle tre')
  await clickText('Læs vilkårene')
  await sleep(300)
  check('Vilkår for brug kan åbnes', await page.$eval('dialog.terms', (d) => d.open))
  await page.click('dialog.terms .btn.primary')
  check('Illustrationerne kommer med på elevarket', imgs >= 2, `${imgs} billeder i PDF'en`)
  await clickText('Uden billeder')
  await sleep(300)
  const headerOff = await page.$eval('.pic-toggle input', (i) => !i.checked)
  const plain = await downloadOne('Elevens opgavesæt', 'Elevark', '.pdf')
  const plainImgs = execFileSync('pdfimages', ['-list', plain]).toString().split('\n').filter((l) => /\bjpeg\b/.test(l)).length
  check('"Uden billeder" giver elevark uden billeder og følger Vis billeder i toppen', headerOff && plainImgs === 0, `${plainImgs} billeder`)
  await clickText('Med billeder')
  await sleep(300)
  if (process.env.SHOTS) await (await page.$('section.downloads')).screenshot({ path: `${OUT}/downloads.png` })

  // ---- which of my sets a task is in
  await go('/')
  await setSelect('Klassetrin', '')
  await page.select('select[aria-label="Med i mine sæt"]', 'yes')
  await sleep(400)
  const inSetRows = await page.$$eval('table.bank tbody tr', (r) => r.filter((x) => x.querySelector('.badge.sets')).length)
  const allRowsInSets = await page.$$eval('table.bank tbody tr', (r) => r.filter((x) => x.querySelector('input[type=checkbox]')).every((x) => x.querySelector('.badge.sets')))
  check('Filter: kun opgaver, der er med i mine sæt', inSetRows > 0 && allRowsInSets, `${inSetRows} opgaver`)
  await page.click('.badge.sets')
  await page.waitForSelector('.insets-menu a')
  const setName = await page.$eval('.insets-menu a', (a) => a.textContent)
  await page.click('.insets-menu a')
  await waitText('Download alle tre')
  check('Fra opgaven kan man åbne de sæt, den er med i', setName.includes('Areal og omkreds'), setName)
  await go('/')
  await page.select('select[aria-label="Med i mine sæt"]', '')
  await sleep(300)

  // ---- random set of 4 (no AI call)
  await go('/')
  await setSelect('Emne', '')
  const apiBefore = api.length
  await setInput('input[aria-label="Antal opgaver i tilfældigt sæt"]', '4')
  await clickText('Dan tilfældigt sæt')
  await waitText('Nyt opgavesæt')
  const rnd = await page.$$eval('.set-item h3', (h) => h.map((x) => x.textContent.replace(/^Opgave \d+: /, '')))
  check('Tilfældigt sæt med 4 forskellige opgaver uden AI-kald', rnd.length === 4 && new Set(rnd).size === 4 && api.length === apiBefore)
  await clickText('Godkend og gem sæt')
  await waitText('Download alle tre')
  const r = await downloadAll('tilfaeldigt')
  check('Tilfældigt sæt bruger samme PDF-eksport', labelsIn(r.point).length >= 4 && !/Facit/.test(r.elev))

  // ---- too few matches
  await go('/')
  await setSelect('Emne', 'Omkreds')
  await sleep(200)
  const omkreds = await page.$$eval('table.bank tbody tr', (x) => x.length)
  await setInput('input[aria-label="Antal opgaver i tilfældigt sæt"]', '10')
  await clickText('Dan tilfældigt sæt')
  await waitText('Du bad om')
  const msg = await page.$eval('.notice.highlight[role=alert]', (e) => e.innerText)
  await shot('05-for-faa')
  check('For få matcher: appen siger det', msg.includes(`kun ${omkreds}`), msg.split('\n')[0])
  await clickText('Justér filtrene')
  check('“Justér filtrene” lukker beskeden', !(await bodyText()).includes('Du bad om'))
  await clickText('Dan tilfældigt sæt')
  await clickText(`Brug de ${omkreds}`)
  await waitText('Nyt opgavesæt')
  const n = await page.$$eval('.set-item', (x) => x.length)
  check(`“Brug de ${omkreds}” danner sæt med ${omkreds} opgaver`, n === omkreds)

  // ---- topic outside the grade level
  await go('/generer')
  await setSelect('Klassetrin', '3')
  const options = await page.$$eval('select[aria-label="Emne"] option', (o) => o.map((x) => x.textContent))
  check('Emnelisten følger klassetrinnet og har "Blandet"', options.includes('Areal') && !options.includes('Pythagoras') && options[0].startsWith('Blandet'), options.slice(0, 4).join(', ') + ' …')
  await setSelect('Klassetrin', '11B')
  await sleep(200)
  const gymOptions = await page.$$eval('select[aria-label="Emne"] option', (o) => o.map((x) => x.textContent))
  check('Gymnasiet: 2.g Matematik B har sit eget pensum', gymOptions.includes('Differentialregning') && gymOptions.includes('Binomialfordeling') && gymOptions[0].includes('2.g – Matematik B'), gymOptions.slice(0, 3).join(', ') + ' …')
  await setSelect('Klassetrin', '3')
  await setSelect('Emne', 'custom')
  await page.waitForSelector('input[placeholder="fx omkreds og areal"]')
  await setInput('input[placeholder="fx omkreds og areal"]', 'Pythagoras')
  await setInput('form.gen-form input[type=number]', '3')
  await page.click('form.gen-form button[type=submit]')
  await waitText('over niveauet')
  await shot('06-niveau')
  check('Emne uden for niveau forklares og kan justeres', (await bodyText()).includes('Skift til 8. klasse'))

  // ---- fill the gaps from 8. klasse and up
  await go('/generer')
  await page.waitForSelector('.gap-filler')
  await clickText('Lav 20 opgaver, der mangler')
  await waitText('nye opgaver er klar i forhåndsvisningen', 60000)
  const gapText = await bodyText()
  const gapItems = await page.$$eval('.gen-item', (x) => x.length)
  await shot('14-det-der-mangler')
  check('“Lav det der mangler” laver 20 opgaver fordelt fra 8. klasse og op', gapItems === 20 && gapText.includes('8. klasse') && gapText.includes('3.g – Matematik A'), `${gapItems} opgaver`)
  check('10. klasse er med i generering og “Lav det der mangler”', gapText.includes('10. klasse') && (await page.$$eval('select[aria-label="Klassetrin"] option', (o) => o.some((x) => x.textContent === '10. klasse'))))
  await clickText('Gem 20 i banken')
  await waitText('20 opgaver er gemt i banken')

  // ---- an exam in the FP9 format
  await go('/proever')
  await clickText('Sammensæt prøven')
  await page.waitForSelector('.exam-section')
  const parts = await page.$$eval('.exam-section', (x) => x.map((e) => [e.querySelector('h2').textContent, e.querySelectorAll('.exam-list li').length]))
  await shot('16-proeve')
  check('Prøve i FP9-format: del uden og del med hjælpemidler', parts.length === 2 && parts[0][0].includes('Uden') && parts[1][0].includes('Med') && parts[1][1] > 0, JSON.stringify(parts))
  await clickText('Gem prøven')
  await waitText('Download alle tre')
  const exam = await downloadAll('proeve')
  check(
    'Prøvens opgavesæt har forside og dele, og pointtabellen point pr. del',
    exam.elev.includes('Terminsprøve i matematik') && exam.elev.includes('Del 2 · Med hjælpemidler') && exam.elev.includes('3 timer') && exam.point.includes('Del 1 · Uden hjælpemidler'),
  )

  // ---- course plan for the year
  await go('/forloeb')
  await page.select('select[aria-label="Klassetrin"]', '5')
  await sleep(300)
  await clickText('Lav årsplan')
  await page.waitForSelector('.course-block')
  const blocks = await page.$$eval('.course-block', (x) => x.length)
  const firstWeek = await page.$eval('.course-weeks strong', (x) => x.textContent)
  const sum = await page.$eval('.course-sum', (x) => x.textContent)
  await clickText('Gem årsplanen')
  await waitText('Årsplanen er gemt.')
  await go('/')
  await go('/forloeb')
  await page.select('select[aria-label="Klassetrin"]', '5')
  await page.waitForSelector('.course-block')
  const kept = await page.$$eval('.course-block', (x) => x.length)
  await shot('17-aarsplan')
  check('Årsplan uge for uge, der gemmes', blocks > 5 && firstWeek.startsWith('33') && sum.includes('38 uger') && kept === blocks, `${blocks} forløb`)
  await clickText('Lav opgavesæt')
  await waitText('Fra årsplanen')
  check('Fra årsplanen laves et opgavesæt til forløbet med ét klik', (await page.$$eval('.set-item', (x) => x.length)) > 0)

  // ---- vikarpakke
  await go('/timen?vikar')
  await waitText('Syg i morgen?')
  await page.select('select[aria-label="Klassetrin"]', '5')
  await page.type('input[placeholder="fx 8.b"]', '5.a')
  await page.type('textarea', 'Lommeregnerne ligger i skabet bag katederet.')
  await clickText('Lav vikarpakken')
  await waitText('Plan for vikaren')
  const subLessons = await page.$$eval('.sub-lesson', (x) => x.length)
  await shot('18-vikar')
  await clickText('Gem vikarpakken')
  await waitText('Download alle fire')
  const vikar = await downloadOne('Vikarark', 'Vikarark', '.pdf')
  const vikarText = execFileSync('pdftotext', ['-layout', vikar, '-']).toString()
  check(
    'Vikarpakke: vikarark med plan for hver lektion, lærerens besked og facit',
    subLessons === 2 && vikarText.includes('Lektion 2') && vikarText.includes('Lommeregnerne ligger i skabet') && vikarText.includes('Facit') && vikarText.includes('5.a'),
  )

  // ---- exit ticket: teacher starts it, a student answers on the phone, the board shows the result
  await go('/timen?exit')
  await waitText('Tre korte spørgsmål')
  await page.select('select[aria-label="Klassetrin"]', '5')
  await clickText('Find spørgsmål')
  await page.waitForSelector('.exit-setup-list li')
  const keyTexts = await page.$$eval('.exit-setup-list li .muted', (x) => x.map((e) => e.textContent))
  const firstValue = /-?\d+(?:[.,]\d+)?/.exec(keyTexts[0])[0]
  await clickText('▶ Start exit ticket på tavlen')
  await page.waitForSelector('.exit-qr img')
  const exitPath = '/exit/' + (await page.$eval('.exit-url', (x) => x.textContent)).split('/exit/')[1]
  await shot('19-exit-tavle')
  await go(exitPath)
  await waitText('Send svar')
  await page.type('input[placeholder="fx AH eller 12"]', 'Ali')
  const inputs = await page.$$('.exit-answer input')
  await inputs[0].type(firstValue)
  for (const el of inputs.slice(1)) await el.type('0')
  await clickText('Send svar')
  await waitText('Dit svar er sendt')
  await go('/tavle/exit/' + exitPath.slice(6))
  await page.waitForSelector('.exit-count strong')
  const count = await page.$eval('.exit-count strong', (x) => x.textContent)
  await clickText('Vis resultatet')
  await page.waitForSelector('.exit-bar-row')
  const first = await page.$eval('.exit-bar-row .exit-bar-num', (x) => x.textContent)
  const row = await page.$$eval('.exit-table tbody td', (x) => x.map((e) => e.textContent))
  await shot('20-exit-resultat')
  check('Exit ticket: elev svarer via QR uden login, svaret rettes automatisk', keyTexts.length === 3 && count === '1' && first.includes('1 af 1') && row[0] === 'Ali' && row[1] === '✓', `${row.join(' ')}`)
  await clickText('Luk for svar')
  await sleep(300)
  await page.evaluate((p) => localStorage.removeItem('exit-' + p.slice(6)), exitPath)
  await go(exitPath)
  await waitText('Læreren har lukket for svar')
  check('Når læreren lukker, kan der ikke svares mere', true)

  // ---- tankekort: made by AI, numbers checked, saved for everyone, PDF and board
  await go('/timen')
  await waitText('Ét emne på én side')
  await page.select('select[aria-label="Klassetrin"]', '6')
  await sleep(200)
  const firstTopic = await page.$eval('select[aria-label="Emne"] option:nth-child(2)', (o) => o.value)
  await page.select('select[aria-label="Emne"]', firstTopic)
  await clickText('Lav tankekort')
  await waitText('Gem tankekortet i banken')
  const cardNote = await page.$eval('section[aria-label="Nyt tankekort"] .notice', (x) => x.textContent)
  const boxes = await page.$$eval('.mm-box', (x) => x.length)
  const visuals = await page.$$eval('.mm-box .mm-visual svg', (x) => x.length)
  const linesDrawn = await page.$$eval('.mm-lines path', (x) => x.length)
  if (process.env.SHOTS) await (await page.$('.mm')).screenshot({ path: `${OUT}/21-tankekort.png` })
  await clickText('Gem tankekortet i banken')
  await waitText('Download PDF')
  const cardFile = await downloadOne('Download PDF', 'Tankekort', '.pdf')
  const cardText = execFileSync('pdftotext', ['-layout', cardFile, '-']).toString()
  check(
    'Tankekort: AI laver det, tallene regnes efter, og det kan hentes som PDF',
    cardNote.includes('regnet efter og stemmer') && boxes >= 4 && visuals >= 2 && linesDrawn === boxes && cardText.includes('Pas på') && cardText.includes('Prøv selv') && cardText.includes('6. klasse'),
    cardNote,
  )
  await clickText('▶ Vis på tavlen')
  await page.waitForSelector('.mm.big')
  await clickText('← Tilbage')
  await waitText('Download PDF')
  await go(`/timen?kort&niveau=6&emne=${encodeURIComponent(firstTopic)}`)
  await waitText('Åbn det eksisterende tankekort')
  check('Et gemt tankekort findes igen, i stedet for at blive lavet forfra', true)

  // ---- visual task sheets: a few tasks in the tankekort layout
  await go('/timen?visuel')
  await waitText('Vælg op til 4 opgaver')
  await page.select('select[aria-label="Klassetrin"]', '5')
  await page.waitForSelector('.mm .mm-bubble')
  await sleep(500)
  const sheets = await page.$$eval('.mm', (x) => x.length)
  const sheetLines = await page.$$eval('.mm .mm-lines path', (x) => x.length)
  if (process.env.SHOTS) await (await page.$('.mm')).screenshot({ path: `${OUT}/22-visuelle-opgaver.png` })
  const vt = await downloadOne('Download PDF', 'Opgaveark', '.pdf')
  const vtText = execFileSync('pdftotext', ['-layout', vt, '-']).toString()
  check('Visuelle opgaver: opgaver vist som tankekort, som PDF', sheets === 2 && sheetLines > 0 && vtText.includes('Opgaveark') && /Delopgave|Opgaven/.test(vtText), `${sheets} ark`)
  await clickText('▶ Vis på tavlen')
  await page.waitForSelector('.board .mm.big')
  check('Visuelle opgaver kan vises på tavlen', true)
  await page.goBack()

  // ---- leave the page while tasks are being written, come back later
  await go('/generer')
  await setSelect('Klassetrin', '5')
  await setSelect('Emne', 'custom')
  await page.waitForSelector('input[placeholder="fx omkreds og areal"]')
  await setInput('input[placeholder="fx omkreds og areal"]', 'areal')
  await setInput('form.gen-form input[type=number]', '4')
  await page.click('form.gen-form button[type=submit]')
  await sleep(300)
  await go('/')
  await sleep(6000)
  await go('/generer')
  await waitText('Forhåndsvisning · 4 af 4 opgaver', 15000)
  const stuck = (await bodyText()).includes('skrives …')
  check('Generering fortsætter, når man skifter side, og intet hænger i “skrives …”', !stuck)

  // ---- quick set, side by side, differentiation, used count, variant
  await go('/')
  await setSelect('Klassetrin', '5')
  await setSelect('Emne', 'Areal')
  await page.select('select[aria-label="Varighed"]', '20')
  await clickText('Lav sæt med ét klik')
  await waitText('Sammensat automatisk', 30000)
  const quick = await page.$eval('.summary', (e) => e.innerText)
  const quickMin = Number(/ca\. (\d+) minutter/.exec(quick)?.[1])
  check('“Lav et sæt med ét klik” rammer varigheden', quickMin >= 12 && quickMin <= 23, quick)
  await clickText('Side om side')
  check('Elevvisning og rettevejledning side om side', (await page.$$('.side-by-side')).length > 0)
  await shot('10-side-om-side')
  await clickText('Lav lettere udgave')
  await waitText('Ny lettere udgave', 30000)
  await sleep(500)
  const easyTitles = await page.$$eval('.set-item h3', (h) => h.map((x) => x.textContent))
  check('Lettere udgave af sættet', easyTitles.length > 0 && easyTitles.every((t) => t.includes('(let)')), easyTitles[0])
  await clickText('Godkend og gem sæt')
  await waitText('Download alle tre')
  await go('/')
  await setSelect('Klassetrin', '')
  await sleep(300)
  check('“Brugt i N sæt” vises i banken', (await bodyText()).includes('Brugt i 1 sæt'))
  await page.evaluate(() => document.querySelector('table.bank button.link.title').click())
  await clickText('Sværere', 'button[aria-pressed]')
  await clickText('Lav variant med AI')
  await waitText('Gem varianten i banken', 30000)
  const variantTitle = await page.$eval('.variant-preview h3', (h) => h.textContent)
  await clickText('Gem varianten i banken')
  await waitText('Varianten er gemt i banken')
  check('“Lav variant” laver en sværere variant, der kan gemmes', variantTitle.includes('(svær)'), variantTitle)

  // ---- admin menu
  await page.click('details.account summary')
  await clickText('Log ud')
  await clickText('Opret bruger')
  await page.type('input[type=email]', `admin${Date.now()}@admin.test`)
  await page.type('input[type=password]', 'hemmelig123')
  await clickText('Opret konto')
  await waitText('Velkommen til Opgavebanken')
  await clickText('Kom i gang')
  await page.waitForSelector('details.account summary')
  await page.click('details.account summary')
  await clickText('Admin: brugere og statistik')
  await waitText('Lærere')
  await sleep(800)
  const adminText = await bodyText()
  const userRows = await page.$$eval('table.bank tbody tr', (r) => r.length)
  await shot('07-admin')
  check('Admin ser brugere med opgaver, sæt og logins', userRows >= 2 && /laerer\d+@skole\.dk/.test(adminText) && adminText.includes('AI-kald i dag'), `${userRows} brugere`)
  const teacherRow = await page.$$eval('table.bank tbody tr', (r) => r.map((x) => x.innerText).find((t) => /laerer\d+@skole\.dk/.test(t)) ?? '')
  check('Brugerrækken tæller opgaver og sæt', /\t[1-9]\d*\t/.test(teacherRow) && /\t[1-9]\t/.test(teacherRow), teacherRow.replace(/\t/g, ' | '))
  await clickText('Logins', 'button[role=tab]')
  await sleep(300)
  check('Login-log viser logins', (await page.$$eval('table.bank tbody tr', (r) => r.length)) >= 2)
  await clickText('Fejlmeldinger', 'button[role=tab]')
  await sleep(300)
  const repText = await bodyText()
  check('Admin ser fejlmeldingen', repText.includes('Fejlmeldinger (1)') && repText.includes('forklaringen mangler'))
  await shot('09-fejlmeldinger')
  await clickText('Markér som løst')
  await sleep(300)
  check('Fejlmelding kan markeres som løst', (await bodyText()).includes('Ingen åbne fejlmeldinger'))
  await clickText('Illustrationer', 'button[role=tab]')
  await waitText('Uden billede')
  const without = await page.evaluate(() => [...document.querySelectorAll('.stat')].find((x) => x.textContent.includes('Uden billede')).querySelector('strong').textContent)
  await clickText('Lav billeder til alle')
  await page.waitForFunction(() => [...document.querySelectorAll('.stat')].find((x) => x.textContent.includes('Uden billede'))?.querySelector('strong').textContent === '0', { timeout: 30000 })
  check('Admin kan give alle eksisterende opgaver et billede', Number(without) > 0, `${without} opgaver fik billede`)
  const oldCount = await page.evaluate(() => [...document.querySelectorAll('.stat')].find((x) => x.textContent.includes('Gamle farvebilleder'))?.querySelector('strong').textContent)
  const remake = await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('stregtegninger'))?.disabled)
  check('Stregtegninger laves ikke om igen', oldCount === '0' && remake === true, `${oldCount} gamle billeder`)
  await clickText('Startopgaver', 'button[role=tab]')
  await page.select('select[aria-label="Antal startopgaver"]', '5')
  await page.evaluate(() => [...document.querySelectorAll('tr')].find((r) => r.textContent.startsWith('5. klasse')).querySelector('button').click())
  await waitText('5 opgaver gemt.', 30000)
  const starterRow = await page.evaluate(() => [...document.querySelectorAll('tr')].find((r) => r.textContent.startsWith('5. klasse')).innerText)
  check('Admin kan lave AImforA-startopgaver', /\t5\t/.test(starterRow), starterRow.replace(/\t/g, ' | '))
} catch (e) {
  check('Uventet fejl', false, e.message)
  await shot('fejl')
} finally {
  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} tjek bestået`)
  process.exit(failed.length ? 1 : 0)
}
