import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';

const project = new URL('./', import.meta.url);
const host = 'https://gulluk.net';
const languages = { tr: 'Türkçe', en: 'English', de: 'Deutsch' };
const sections = ['eat', 'stay', 'around'];
const load = async path => JSON.parse(await readFile(new URL(path, project), 'utf8'));
const [copy, places] = await Promise.all([load('data/copy.json'), load('data/places.json')]);
const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const route = (lang, business = false) => `/${lang}/${business ? 'business/' : ''}`;
const alternates = business => [
  ...Object.keys(languages).map(lang => [lang, route(lang, business)]),
  ['x-default', route('tr', business)]
];
const alternateLinks = business => alternates(business).map(([lang, url]) =>
  `<link rel="alternate" hreflang="${lang}" href="${host}${url}">`).join('\n');
const arrow = '<span aria-hidden="true">↗</span>';
const mark = '<span class="mark" aria-hidden="true">≈</span>';

function layout(lang, business, content) {
  const t = copy[lang];
  const home = route(lang);
  const title = business ? `${t.businessTitle} · Güllük.net` : `${t.subtitle} · Güllük.net`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#102653">
<meta name="description" content="${esc(business ? t.businessIntro : t.intro)}">
<title>${esc(title)}</title>
<link rel="canonical" href="${host}${route(lang, business)}">
${alternateLinks(business)}
<link rel="stylesheet" href="/assets/site.css">
</head>
<body>
<a class="skip" href="#main">${esc(t.skip)}</a>
<header class="site-header"><div class="wrap header-inner">
  <a class="brand" href="${home}">${mark}Güllük<span>.net</span></a>
  <nav class="languages" aria-label="Türkçe / English / Deutsch">${Object.entries(languages).map(([code, label]) => `<a href="${route(code, business)}" lang="${code}" hreflang="${code}" aria-label="${label}"${code === lang ? ' aria-current="page"' : ''}>${code.toUpperCase()}</a>`).join('')}</nav>
</div></header>
<nav class="site-nav" aria-label="${esc(t.home)}"><div class="wrap nav-inner">
  ${sections.map((section, index) => `<a href="${home}#${section}">${esc(t.nav[index])}</a>`).join('')}
  <a href="${route(lang, true)}"${business ? ' aria-current="page"' : ''}>${esc(t.nav[3])}</a>
</div></nav>
<main id="main" tabindex="-1">${content}</main>
<footer class="site-footer"><div class="wrap footer-inner">
  <a class="brand" href="${home}">${mark}Güllük<span>.net</span></a>
  <div><strong>${esc(t.province)}</strong><div class="footer-links"><a href="https://muglaguide.com/">Muğla</a><a href="https://muglaguide.com/milas.html">Milas</a><a href="https://muglaguide.com/bodrum.html">Bodrum</a></div></div>
  <div><strong>${esc(t.sources)}</strong><div class="footer-links"><a href="https://bodrumguru.com/gulluk-rehberi/">Bodrum Guru · <time datetime="2026-11-21">2026-11-21</time></a><a href="https://web.archive.org/web/2010*/http://www.gulluk.net/" lang="en">Güllük.net (2010)</a></div></div>
  <a href="mailto:hi@gulluk.net">hi@gulluk.net</a>
</div></footer>
</body>
</html>`;
}

function directory(lang, section, sectionIndex) {
  const t = copy[lang];
  const index = Object.keys(languages).indexOf(lang);
  return `<section class="directory directory-${section}" id="${section}">
  <div class="directory-head"><h2>${esc(t.nav[sectionIndex])}</h2><p>${esc(t[section])}</p></div>
  <ul>${places[section].map(([name, tr, en, de, search]) => {
    const title = Array.isArray(name) ? name[index] : name;
    const description = [tr, en, de][index] ?? tr;
    const query = search ?? `${title}, Güllük, Milas`;
    return `<li><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(query)}" aria-label="${esc(`${title} · ${t.map}`)}"><div><strong>${esc(title)}</strong>${description ? `<span>${esc(description)}</span>` : ''}</div>${arrow}</a></li>`;
  }).join('')}</ul></section>`;
}

function homePage(lang) {
  const t = copy[lang];
  return layout(lang, false, `
<section class="wrap hero">
  <div class="hero-copy">
    <p class="region">${esc(t.region)}</p>
    <h1>${esc(t.headline)}</h1>
    <p class="intro">${esc(t.intro)}</p>
    <div class="hero-actions"><a class="button" href="#around">${esc(t.nav[2])} <span aria-hidden="true">↓</span></a><a class="text-link" href="#boat">${esc(t.trip)} <span aria-hidden="true">↓</span></a></div>
  </div>
  <img class="hero-image" src="/assets/harbor.jpg" alt="${esc(t.art)}" width="1300" height="866" fetchpriority="high">
</section>
<div class="wrap">
  <ul class="quick">${t.quick.map((item, i) => `<li><span aria-hidden="true">${['↝', '▦', '☀'][i]}</span>${esc(item)}</li>`).join('')}</ul>
  <div class="directory-grid">${sections.map((section, index) => directory(lang, section, index)).join('')}</div>
  <div class="practical">
    <section id="boat" class="boat">
      <span class="boat-mark" aria-hidden="true">≈</span>
      <h2>${esc(t.boatTitle)}</h2><p>${esc(t.boat)}</p><p>${esc(t.boatCheck)}</p>
      <div class="boat-links"><a href="https://www.muttas.com.tr/">MUTTAŞ ${arrow}</a><a href="https://muze.gov.tr/">${esc(t.museum)} ${arrow}</a></div>
    </section>
    <section class="travel"><h2>${esc(t.travelTitle)}</h2>
      <dl>${t.travel.map(([distance, origin]) => `<div><dt>${esc(origin)}</dt><dd>${esc(distance)}</dd></div>`).join('')}</dl>
      <p>${esc(t.travelNote)}</p><p>${esc(t.season)}</p>
    </section>
  </div>
  <section class="history"><h2>${esc(t.historyTitle)}</h2><p>${esc(t.history)}</p></section>
</div>`);
}

function businessPage(lang) {
  const t = copy[lang];
  return layout(lang, true, `<div class="wrap business">
  <section class="business-intro"><p class="region">${esc(t.region)}</p><h1>${esc(t.businessTitle)}</h1><p class="intro">${esc(t.businessIntro)}</p><a class="button" href="mailto:hi@gulluk.net">${esc(t.email)} ${arrow}</a></section>
  <section class="business-feature"><h2>${esc(t.featureTitle)}</h2><p>${esc(t.feature)}</p><a class="text-link" href="mailto:hi@gulluk.net">hi@gulluk.net ${arrow}</a></section>
</div>`);
}

async function emit(path, content) {
  const dest = new URL(`docs/${path}`, project);
  await mkdir(new URL('./', dest), { recursive: true });
  await writeFile(dest, content);
}

const sitemap = [];
for (const lang of Object.keys(languages)) {
  for (const business of [false, true]) {
    const url = route(lang, business);
    await emit(`${url.slice(1)}index.html`, business ? businessPage(lang) : homePage(lang));
    sitemap.push(`  <url><loc>${host}${url}</loc>\n${alternates(business).map(([code, href]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${host}${href}" />`).join('\n')}\n  </url>`);
  }
}
await Promise.all([
  cp(new URL('assets/', project), new URL('docs/assets/', project), { recursive: true }),
  emit('CNAME', 'gulluk.net'),
  emit('.nojekyll', ''),
  emit('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${host}/sitemap.xml\n`),
  emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemap.join('\n')}\n</urlset>\n`),
  emit('index.html', `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Güllük</title><meta http-equiv="refresh" content="0; url=/tr/"><link rel="canonical" href="${host}/tr/">
${alternateLinks(false)}
</head><body><a href="/tr/">Güllük rehberi</a></body></html>\n`)
]);
