import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';

const project = new URL('./', import.meta.url);
const host = 'https://gulluk.net';
const languages = { tr: 'Türkçe', en: 'English', de: 'Deutsch' };
const sections = ['eat', 'stay', 'around'];
const sectionPaths = {
  tr: { eat: 'yemek', stay: 'konaklama', around: 'gezi' },
  en: { eat: 'eat', stay: 'stay', around: 'around' },
  de: { eat: 'essen', stay: 'unterkunft', around: 'umgebung' }
};
const load = async path => JSON.parse(await readFile(new URL(path, project), 'utf8'));
const [copy, places] = await Promise.all([load('data/copy.json'), load('data/places.json')]);
const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const route = (lang, page = false) => {
  if (page === true) return `/${lang}/business/`;
  if (page) return `/${lang}/${sectionPaths[lang][page.section]}/${page.slug}/`;
  return `/${lang}/`;
};
const alternates = page => [
  ...Object.keys(languages).map(lang => [lang, route(lang, page)]),
  ['x-default', route('tr', page)]
];
const alternateLinks = page => alternates(page).map(([lang, url]) =>
  `<link rel="alternate" hreflang="${lang}" href="${host}${url}">`).join('\n');
const arrow = '<span aria-hidden="true">↗</span>';
const mark = '<span class="mark" aria-hidden="true">≈</span>';

function layout(lang, page, content, metadata = {}) {
  const business = page === true;
  const t = copy[lang];
  const home = route(lang);
  const title = business ? `${t.businessTitle} · Güllük.net` : `${t.subtitle} · Güllük.net`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#102653">
<meta name="description" content="${esc(metadata.description ?? (business ? t.businessIntro : t.intro))}">
<title>${esc(metadata.title ?? title)}</title>
<link rel="canonical" href="${host}${route(lang, page)}">
${alternateLinks(page)}
<link rel="stylesheet" href="/assets/site.css">${metadata.schema ?? ''}
</head>
<body>
<a class="skip" href="#main">${esc(t.skip)}</a>
<header class="site-header"><div class="wrap header-inner">
  <a class="brand" href="${home}">${mark}Güllük<span>.net</span></a>
  <nav class="languages" aria-label="Türkçe / English / Deutsch">${Object.entries(languages).map(([code, label]) => `<a href="${route(code, page)}" lang="${code}" hreflang="${code}" aria-label="${label}"${code === lang ? ' aria-current="page"' : ''}>${code.toUpperCase()}</a>`).join('')}</nav>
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

const defaultTypes = { eat: 'Restaurant', stay: 'LodgingBusiness', around: 'TouristAttraction' };
const directoryPlaces = Object.fromEntries(sections.map(section => [section, places[section].map(
  ([name, tr, en, de, search, details]) => ({ section, name, lines: { tr, en, de }, search, ...details })
)]));

function localizedPlace(lang, place) {
  const title = Array.isArray(place.name) ? place.name[Object.keys(languages).indexOf(lang)] : place.name;
  const query = place.search ?? `${title}, Güllük, Milas`;
  return {
    title,
    line: place.lines[lang] ?? place.lines.tr,
    map: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
  };
}

function directory(lang, section, sectionIndex) {
  const t = copy[lang];
  return `<section class="directory directory-${section}" id="${section}">
  <div class="directory-head"><h2>${esc(t.nav[sectionIndex])}</h2><p>${esc(t[section])}</p></div>
  <ul>${directoryPlaces[section].map(place => {
    const { title, line, map } = localizedPlace(lang, place);
    return `<li><a href="${route(lang, place)}"><div><strong>${esc(title)}</strong>${line ? `<span>${esc(line)}</span>` : ''}</div></a><a class="directory-map" href="${esc(map)}" aria-label="${esc(`${title} · ${t.map}`)}" title="${esc(t.map)}">${arrow}</a></li>`;
  }).join('')}</ul></section>`;
}

function placePage(lang, place) {
  const t = copy[lang];
  const { title, line, map } = localizedPlace(lang, place);
  const sectionLabel = t.nav[sections.indexOf(place.section)];
  const sectionLink = `${route(lang)}#${place.section}`;
  const url = host + route(lang, place);
  const description = `${title} · Güllük, Milas. ${line ? `${line}.` : t.placeListing[place.section]}`;
  const schemas = [{
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      ['Güllük', host + route(lang)], [sectionLabel, host + sectionLink], [title, url]
    ].map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item }))
  }, {
    '@context': 'https://schema.org',
    '@type': place.type ?? defaultTypes[place.section],
    name: title,
    url,
    description,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Güllük',
      addressRegion: 'Muğla',
      postalCode: '48670',
      addressCountry: 'TR',
      ...(place.streetAddress && { streetAddress: place.streetAddress })
    },
    ...(place.geo && { geo: { '@type': 'GeoCoordinates', ...place.geo } }),
    hasMap: map
  }];
  const schema = schemas.map(entity =>
    `<script type="application/ld+json">${JSON.stringify(entity).replace(/</g, '\\u003c')}</script>`
  ).join('\n');
  return layout(lang, place, `<div class="wrap business">
  <section class="business-intro">
    <p class="region">${esc(t.region)}</p>
    <h1>${esc(title)}</h1>
    ${line ? `<p class="intro">${esc(line)}</p>` : `<p class="intro">${esc(t.placeListing[place.section])}</p>`}
    ${place.streetAddress ? `<p class="intro">${esc(place.streetAddress)}</p>` : ''}
    <a class="button" href="${esc(map)}">${esc(t.map)} ${arrow}</a>
  </section>
  <section class="business-feature">
    <h2>${esc(t.placeVisit)}</h2>
    <p>${esc(t.placeFacts[place.fact] ?? t[place.fact])}</p>
    <p>${esc(t.placeCheck)}</p>
    <a class="text-link" href="${sectionLink}"><span aria-hidden="true">←</span> ${esc(sectionLabel)}</a>
  </section>
</div>`, { title: `${title} · Güllük, Milas · Güllük.net`, description, schema });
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
async function emitPage(lang, page, content) {
  const url = route(lang, page);
  await emit(`${url.slice(1)}index.html`, content);
  const links = alternates(page).map(([code, href]) =>
    `    <xhtml:link rel="alternate" hreflang="${code}" href="${host}${href}" />`).join('\n');
  sitemap.push(`  <url><loc>${host}${url}</loc>\n${links}\n  </url>`);
}

for (const lang of Object.keys(languages)) {
  await emitPage(lang, false, homePage(lang));
  await emitPage(lang, true, businessPage(lang));
  for (const section of sections) {
    for (const place of directoryPlaces[section]) {
      await emitPage(lang, place, placePage(lang, place));
    }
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
