// Build a portable, script-free reader from the same material used by the simulator.
// Run "node web/scripts/workbook.mjs > PinLab-C-Workbook.html" from the repository root.
import { readFileSync } from 'node:fs'
import { cLessons } from '../src/cLessons.js'
import { debugLabs } from '../src/debugLabs.js'
import { reviewFor, site } from '../src/review.js'

// Embed both fonts so the reader also works on an offline device.
function typeface(name, id, range) {
  const folder = new URL(`../node_modules/@fontsource-variable/${id}/`, import.meta.url)
  const data = readFileSync(new URL(`files/${id}-latin-wght-normal.woff2`, folder)).toString('base64')
  const license = readFileSync(new URL('LICENSE', folder), 'utf8')
  return `/* ${license} */
    @font-face { font-family: '${name}'; font-weight: ${range};
      src:url(data:font/woff2;base64,${data}) format('woff2'); font-display:swap }`
}
const logo = readFileSync(new URL('../public/chip.svg', import.meta.url), 'utf8')
const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const no = (n) => String(n + 1).padStart(2, '0')
const block = (content, cls = '') => `<pre class="${cls}"><code>${esc(content.trimEnd())}</code></pre>`
const reveal = (label, text) => `<details><summary>${esc(label)}</summary>${text}</details>`
const steps = (list) => `<ol>${list.map((item) => `<li>${esc(item)}</li>`).join('')}</ol>`
const lessons = cLessons
  .map((l, i) => {
    const lab = debugLabs[l.id],
      card = reviewFor(l.id),
      next = cLessons[i + 1]
    const sensor = {
      pot: 'Use a potentiometer on PA0 at 50%.',
      light: 'Use the photoresistor on PA0 at 32% light.',
    }[l.sensor]
    const original = l.source.trimEnd().split('\n')
    const guide = l.walkthrough
      .map((s) => `<div><b>${s.line}</b><span>${esc(s.text)}</span></div>`)
      .join('')
    return `<article id="${l.id}">
<div class="tag">C${no(i)} &nbsp; / &nbsp; ${esc(l.topic)} &nbsp; · &nbsp; ${l.minutes} min</div>
<h2>${esc(l.title)}</h2>
<p class="lead">${esc(l.description)}</p><p>${esc(l.concept)}</p>
${sensor ? `<p class="sensor">${sensor}</p>` : ''}
<h3>01 &nbsp; Read the code</h3>
<pre class="source"><code>${original.map((line, n) => `<span data-line="${n + 1}">${esc(line)}</span>`).join('\n')}</code></pre>
<div class="guide">${guide}</div>
${steps(l.steps)}
${reveal('Compare the example output', block(l.expected, 'output'))}
<h3>02 &nbsp; Practice</h3><p>${esc(l.challenge)}</p>
<small>Target output</small>${block(l.goal, 'output')}
${reveal('Show a hint', `<p>${esc(l.hint)}</p>`)}
${reveal('Compare with a solution', block(l.solution))}
<h3>03 &nbsp; Check your understanding</h3>
<p>${esc(l.question)}</p>${steps(l.choices)}
${reveal('Check your answer', `<p><b>${l.answer + 1}. ${esc(l.choices[l.answer])}</b></p><p>${esc(l.explanation)}</p>`)}
<h3>04 &nbsp; Debug a different program</h3><p>${esc(lab.prompt)}</p>
${block(lab.source)}<small>Target output</small>${block(lab.goal, 'output')}
${reveal('Show a hint', `<p>${esc(lab.hint)}</p>`)}
${reveal('Explain the fix', `<p>${esc(lab.explanation)}</p>${block(lab.solution)}`)}
<div class="card"><small>Flashcard &nbsp; · &nbsp; Try from memory</small>
<p><strong>${esc(card.question)}</strong></p>
${reveal('Reveal answer', `<p>${esc(card.answer)}</p>`)}
<p><a href="${card.url}">C, byte by byte · Chapter ${card.chapter} ↗</a></p></div>
<footer><a href="#contents">↑ All lessons</a>${next ? `<a href="#${next.id}">${esc(next.title)} →</a>` : '<a href="#board">Continue to HAL →</a>'}</footer>
</article>`
  })
  .join('\n')

process.stdout.write(`<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PinLab · C for the STM32 Blue Pill</title>
<style>
${typeface('Plus Jakarta Sans', 'plus-jakarta-sans', '200 800')}
${typeface('JetBrains Mono', 'jetbrains-mono', '100 800')}
:root{color-scheme:light;--surface:#fff;--line:#c8daed;--muted:#50658a;--ink:#1d285d;--blue:#094a98;--soft:#d9efff;--wash:#ffefdc;--paper:#f0f7fd}
@media screen and (prefers-color-scheme:dark) {
 :root{color-scheme:dark;--surface:#172447;--line:#31496e;--muted:#abc2e2;--ink:#e7f2ff;--blue:#8fd3ff;--soft:#1f3f6b;--wash:#4b3226;--paper:#101b39}
}
*{box-sizing:border-box}html{font:460 16px/1.68 'Plus Jakarta Sans',system-ui,sans-serif;color:var(--ink);background:var(--paper)}
body{margin:0 auto;max-width:1180px;padding:0 28px;display:grid;grid-template-columns:282px minmax(0,1fr);gap:clamp(32px,5vw,75px)}
nav{position:sticky;top:0;padding:24px 12px 24px 0;max-height:100vh;overflow:auto;scrollbar-width:thin}
.brand{font-size:23px;font-weight:780;letter-spacing:-1px;display:flex;align-items:center;gap:10px;padding-bottom:22px}
svg{width:40px;height:40px}a{color:var(--blue);text-decoration-thickness:1px;text-underline-offset:3px}
nav a{display:flex;gap:12px;padding:8px 6px;font-size:14px;line-height:1.35;color:var(--ink);text-decoration:none}
nav a span{color:var(--muted);font-variant-numeric:tabular-nums}nav a:hover,summary:hover{background:var(--soft);border-radius:4px}
main{min-width:0}header,article,section{padding:42px 0 36px}
header{padding-top:60px}h1,h2,h3{letter-spacing:-.04em;line-height:1.18}
h1{font-size:clamp(36px,5vw,58px);margin:18px 0}h2{font-size:clamp(29px,4vw,39px);margin:15px 0}h3{font-size:22px;margin-top:34px}
.tag,small{font-size:12px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:var(--muted)}
.tag{border-left:5px solid #ff851b;padding-left:10px}.lead{font-size:19px;color:var(--ink)}p,li{max-width:73ch}li{margin:5px 0}
.start{display:inline-block;background:#ff851b;font-weight:650;font-size:15px;padding:10px 18px;border-radius:8px;text-decoration:none;color:#141822;margin-top:6px}
article,section{border-top:1px solid var(--line)}pre{background:#1b2558;border-radius:9px;color:#f6f8fc;overflow-x:auto;padding:20px;tab-size:4;line-height:1.55}
code{font:470 14px/1.65 'JetBrains Mono','SFMono-Regular',Consolas,monospace}.source span:before{display:inline-block;content:attr(data-line);text-align:right;width:2ch;margin-right:2ch;color:#9caabe;user-select:none}
.output{color:#93e5c4;margin-top:5px}.guide div{display:grid;grid-template-columns:28px 1fr;border-bottom:1px solid var(--line);padding:12px 0;gap:12px}
.guide b{border-radius:5px;background:var(--soft);text-align:center;color:var(--muted);font-size:14px;align-self:start;line-height:26px}
details{border-bottom:1px solid var(--line)}summary{cursor:pointer;padding:12px 0;font-weight:600;font-size:15px;color:var(--blue)}
.card{margin-top:32px;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:24px}.card p:last-child{margin-bottom:0;font-size:14px}
.sensor{background:var(--wash);padding:12px 18px;border-radius:6px}footer{display:flex;justify-content:space-between;gap:20px;padding-top:24px;font-size:15px;flex-wrap:wrap}
.mobile{display:none}
@media(max-width:850px){body{display:block;padding:0 20px;max-width:750px}nav{position:static;max-height:none;padding:26px 0}nav a{padding-left:0}header{padding-top:15px}.mobile{display:inline-block}article{padding:30px 0}code{font-size:13px}pre{padding:14px;white-space:pre-wrap;overflow-wrap:anywhere}.card{padding:16px}
  nav{padding:16px 0;border-bottom:1px solid var(--line)}
  nav .brand{padding-bottom:0}
  .brand a{margin-left:auto;color:var(--blue);font-size:14px;letter-spacing:0;font-weight:650}
  nav:not(:target) .chapters,nav:target .brand a{display:none}
  nav:target .chapters{margin-top:18px}
  header{padding-top:30px}
}
@media print{body{display:block;max-width:none;padding:0}nav,.start,footer{display:none}article{break-before:page;border:0}pre{white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid #999}html,pre,.output{background:white;color:black}h3{break-after:avoid}.card,.guide div{break-inside:avoid}a{color:black}}
</style></head>
<body><nav id="contents" aria-label="All lessons"><div class="brand">${logo}PinLab<a class="mobile" href="#contents">All lessons ↓</a></div>
<div class="chapters">
<small>C basics &nbsp; / &nbsp; 26 lessons</small>
<a class="start mobile" href="#start">Start here ↓</a>
${cLessons.map((l, i) => `<a href="#${l.id}"><span>${no(i)}</span>${esc(l.title)}</a>`).join('\n')}
</div></nav><main>
<header id="start"><div class="tag">STM32F103C8 &nbsp; / &nbsp; ARM Cortex-M3</div>
<h1>C for the Blue Pill</h1>
<p class="lead">Start with one line of text. Work up to a sensor, a queue of incoming bytes and a function call you can follow through ARM registers.</p>
<p>Read each program and predict what the board will send. In PinLab, select <strong>Lessons → C basics</strong> and open the matching lesson to run it. Pick <strong>Practice</strong> to change the program or <strong>Debug</strong> to fix a separate mistake. The examples use <code>lab.h</code>, PinLab’s simulator helper library.</p>
<p>This workbook opens offline. Expand the hints, solutions and flashcards as you go. The optional reading links lead to <a href="${site}">C, byte by byte</a> by umid0vic. We used the supplied 41-chapter edition and the expanded online edition to develop these STM32 exercises.</p>
<a class="start" href="#c-hello">Open lesson 1 →</a></header>
${lessons}
<section id="board"><div class="tag">Next step &nbsp; / &nbsp; Hardware</div><h2>Move from C to HAL</h2>
<p>Choose <strong>Lessons → STM32 HAL → Blink with STM32 HAL</strong>. Find the line that enables the GPIOB clock. Locate the structure that describes PB0 and follow its address into HAL_GPIO_Init. Which line changes the LED and which controls the interval?</p>
<p>Run the example before changing the delay. Predict and check the new blink rate. Read CUBE.md and the wiring guide in the kit before moving to physical hardware.</p><a href="#contents">↑ All lessons</a></section>
</main></body></html>`)
