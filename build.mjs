import { readFile, writeFile, mkdir, cp, readdir, rm } from 'node:fs/promises';

const project = new URL('./', import.meta.url);
const host = 'https://gulluk.net';
const languages = { tr: 'Türkçe', en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español' };
const langCodes = Object.keys(languages);
const sections = ['eat', 'stay', 'around'];
const sectionPaths = {
  tr: { eat: 'yemek', stay: 'konaklama', around: 'gezi' },
  en: { eat: 'eat', stay: 'stay', around: 'around' },
  de: { eat: 'essen', stay: 'unterkunft', around: 'umgebung' },
  fr: { eat: 'manger', stay: 'hebergement', around: 'visiter' },
  es: { eat: 'comer', stay: 'alojamiento', around: 'visitar' }
};
const categories = ['essentials', 'coast', 'nature', 'heritage', 'food-economy', 'planning'];
const guideOrder = [
  'overview', 'getting-there', 'airport-transfer-bjv', 'public-transport-ferry', 'when-to-visit', 'visitor-essentials-practical',
  'beaches-swimming', 'mandalya-gulf', 'kiyikislacik-village', 'gulluk-vs-nearby-bays', 'gulluk-boat-trips-islands', 'kazikli-bozbuk-northern-shore',
  'bargylia-tuzla-wetland', 'gulluk-dalyan-lagoon', 'gokceler-canyon-incirliin', 'lake-bafa-herakleia-becin', 'walking-and-carian-trail', 'sunset-and-photography',
  'iasos', 'history', 'hermias-legend', 'euromos-and-labraunda', 'milas-old-town', 'comakdag-milas-villages',
  'seafood', 'milas-aegean-cuisine', 'thursday-market-olive-oil', 'gulluk-port-economy', 'marina-sailing-gulets', 'winter-and-living',
  'one-day-itinerary', 'three-day-itinerary', 'where-to-stay', 'gulluk-or-bodrum', 'milas-day-trips', 'family-and-senior-travel'
];

const load = async path => JSON.parse(await readFile(new URL(path, project), 'utf8'));
const [baseCopy, extraCopy, places, extraPlaces, placeNotes, ui] = await Promise.all([
  load('data/copy.json'),
  load('data/copy-fr-es.json'),
  load('data/places.json'),
  load('data/places-fr-es.json'),
  load('data/place-notes.json'),
  load('data/ui.json')
]);
const copy = { ...baseCopy, ...extraCopy };

const defaultTypes = { eat: 'Restaurant', stay: 'LodgingBusiness', around: 'TouristAttraction' };
const directoryPlaces = Object.fromEntries(sections.map(section => [section, places[section].map(
  ([name, tr, en, de, search, details]) => {
    const extra = extraPlaces[details.slug];
    if (!extra?.fr || !extra?.es) throw new Error(`place ${details.slug}: missing fr/es translation in data/places-fr-es.json`);
    const note = placeNotes[details.slug];
    for (const lang of langCodes) {
      if (!note?.[lang]) throw new Error(`place ${details.slug}: missing localized note for ${lang} in data/place-notes.json`);
    }
    const lines = { tr, en, de };
    for (const lang of ['fr', 'es']) lines[lang] = extra[lang].line ?? en ?? tr;
    const names = Array.isArray(name) ? name : [name, name, name];
    const localNames = { tr: names[0], en: names[1], de: names[2] };
    for (const lang of ['fr', 'es']) localNames[lang] = extra[lang].name ?? names[1];
    for (const lang of langCodes) {
      const factText = copy[lang].placeFacts?.[details.fact] ?? copy[lang][details.fact];
      if (!factText) throw new Error(`place ${details.slug}: missing fact ${details.fact} for ${lang}`);
    }
    return { section, name: localNames, lines, search, note, ...details };
  }
)]));
const allPlaces = sections.flatMap(section => directoryPlaces[section]);
const placeBySlug = Object.fromEntries(allPlaces.map(place => [place.slug, place]));

const guideFiles = (await readdir(new URL('data/guides/', project))).filter(file => file.endsWith('.json'));
const guides = (await Promise.all(guideFiles.map(file => load(`data/guides/${file}`))))
  .sort((a, b) => (guideOrder.indexOf(a.id) + 1 || 999) - (guideOrder.indexOf(b.id) + 1 || 999));
const guideById = Object.fromEntries(guides.map(guide => [guide.id, guide]));

const slugSeen = new Set();
for (const guide of guides) {
  if (!categories.includes(guide.category)) throw new Error(`guide ${guide.id}: invalid category ${guide.category}`);
  if (!guide.published || !guide.modified) throw new Error(`guide ${guide.id}: missing published/modified date`);
  if (!Array.isArray(guide.sources) || guide.sources.length < 2) throw new Error(`guide ${guide.id}: expected at least 2 sources`);
  for (const lang of langCodes) {
    const body = guide[lang];
    for (const key of ['slug', 'title', 'description', 'answer', 'facts', 'sections', 'faq']) {
      if (!body?.[key]?.length) throw new Error(`guide ${guide.id}/${lang}: missing ${key}`);
    }
    if (!/^[a-z0-9-]+$/.test(body.slug)) throw new Error(`guide ${guide.id}/${lang}: bad slug ${body.slug}`);
    if (slugSeen.has(`${lang}/${body.slug}`)) throw new Error(`duplicate slug ${lang}/${body.slug}`);
    slugSeen.add(`${lang}/${body.slug}`);
    for (const section of body.sections) {
      if (section.table) {
        const tbl = section.table;
        if (!tbl.caption || !Array.isArray(tbl.headers) || !tbl.headers.length || !Array.isArray(tbl.rows) || !tbl.rows.length) {
          throw new Error(`guide ${guide.id}/${lang}: malformed table in section "${section.h}"`);
        }
        for (const row of tbl.rows) {
          if (!Array.isArray(row) || row.length !== tbl.headers.length) {
            throw new Error(`guide ${guide.id}/${lang}: table row length mismatch in "${section.h}"`);
          }
        }
      }
    }
  }
  for (const id of guide.related ?? []) if (!guideById[id]) throw new Error(`guide ${guide.id}: unknown related ${id}`);
  for (const slug of guide.places ?? []) if (!placeBySlug[slug]) throw new Error(`guide ${guide.id}: unknown place ${slug}`);
}
const siteModified = guides.map(guide => guide.modified).sort().at(-1) ?? '2026-12-13';

const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const route = (lang, page = false) => {
  if (page === true) return `/${lang}/business/`;
  if (page?.hub) return `/${lang}/${ui[lang].guidePath}/`;
  if (page?.faq) return `/${lang}/${ui[lang].faqPath}/`;
  if (page?.article) return `/${lang}/${ui[lang].guidePath}/${page.article[lang].slug}/`;
  if (page) return `/${lang}/${sectionPaths[lang][page.section]}/${page.slug}/`;
  return `/${lang}/`;
};
const alternates = page => [
  ...langCodes.map(lang => [lang, route(lang, page)]),
  ['x-default', route('tr', page)]
];
const alternateLinks = page => alternates(page).map(([lang, url]) =>
  `<link rel="alternate" hreflang="${lang}" href="${host}${url}">`).join('\n');
const arrow = '<span aria-hidden="true">↗</span>';
const mark = '<span class="mark" aria-hidden="true">≈</span>';

const jsonLd = entities => entities.map(entity =>
  `<script type="application/ld+json">${JSON.stringify(entity).replace(/</g, '\\u003c')}</script>`).join('\n');
const organization = {
  '@type': 'Organization',
  '@id': `${host}/#organization`,
  name: 'Güllük.net',
  url: `${host}/`,
  email: 'hi@gulluk.net'
};
const gulluk = lang => ({
  '@type': 'TouristDestination',
  '@id': `${host}/#gulluk`,
  name: 'Güllük',
  alternateName: ['Küllük', 'Mandalya'],
  description: copy[lang].intro,
  url: host + route(lang),
  geo: { '@type': 'GeoCoordinates', latitude: 37.24, longitude: 27.6017 },
  address: { '@type': 'PostalAddress', addressLocality: 'Güllük', addressRegion: 'Muğla', postalCode: '48670', addressCountry: 'TR' },
  containedInPlace: { '@type': 'AdministrativeArea', name: 'Milas, Muğla' },
  sameAs: ['https://en.wikipedia.org/wiki/G%C3%BCll%C3%BCk', 'https://tr.wikipedia.org/wiki/G%C3%BCll%C3%BCk,_Milas']
});
const breadcrumb = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item }))
});
const crumbs = items => `<nav class="crumbs" aria-label="Breadcrumb"><ol>${items.map(([name, href], index) =>
  `<li>${index === items.length - 1 ? `<span aria-current="page">${esc(name)}</span>` : `<a href="${href}">${esc(name)}</a>`}</li>`
).join('')}</ol></nav>`;
const faqEntity = faq => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faq.map(([question, answer]) => ({
    '@type': 'Question',
    name: question,
    acceptedAnswer: { '@type': 'Answer', text: answer }
  }))
});
const dateLabel = (lang, date) => new Intl.DateTimeFormat(lang, {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
}).format(new Date(`${date}T00:00:00Z`));
const guideCard = (lang, guide) => {
  const body = guide[lang];
  return `<li><a href="${route(lang, { article: guide })}"><strong>${esc(body.title)}</strong><span>${esc(body.description)}</span></a></li>`;
};
const countWords = body => {
  const parts = [body.answer];
  for (const section of body.sections) {
    parts.push(...section.p);
    if (section.table) {
      parts.push(section.table.caption, ...section.table.headers, ...section.table.rows.flat());
    }
  }
  for (const [k, v] of body.facts) parts.push(k, v);
  for (const [q, a] of body.faq) parts.push(q, a);
  return parts.join(' ').trim().split(/\s+/).filter(Boolean).length;
};
const renderTable = tbl => `<div class="table-wrap" role="region" tabindex="0" aria-label="${esc(tbl.caption)}"><table class="data-table"><caption>${esc(tbl.caption)}</caption><thead><tr>${tbl.headers.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${tbl.rows.map(row => `<tr>${row.map((cell, idx) => idx === 0 ? `<th scope="row">${esc(cell)}</th>` : `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function layout(lang, page, content, metadata = {}) {
  const business = page === true;
  const t = copy[lang];
  const u = ui[lang];
  const home = route(lang);
  const title = business ? `${t.businessTitle} · Güllük.net` : `${t.subtitle} · Güllük.net`;
  const description = metadata.description ?? (business ? t.businessIntro : t.intro);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#102653">
<meta name="description" content="${esc(description)}">
<title>${esc(metadata.title ?? title)}</title>
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="canonical" href="${host}${route(lang, page)}">
${alternateLinks(page)}
<link rel="alternate" type="application/atom+xml" href="${host}/${lang}/feed.xml" title="Güllük.net (${languages[lang]})">
<meta property="og:site_name" content="Güllük.net">
<meta property="og:type" content="${metadata.ogType ?? 'website'}">
<meta property="og:title" content="${esc(metadata.title ?? title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${host}${route(lang, page)}">
<meta property="og:locale" content="${u.ogLocale}">
${langCodes.filter(code => code !== lang).map(code => `<meta property="og:locale:alternate" content="${ui[code].ogLocale}">`).join('\n')}
<meta property="og:image" content="${host}/assets/harbor.jpg">
<meta property="og:image:width" content="1300">
<meta property="og:image:height" content="866">
<meta property="og:image:alt" content="${esc(t.art)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt">
<link rel="stylesheet" href="/assets/site.css">${metadata.schema ? `\n${metadata.schema}` : ''}
</head>
<body>
<a class="skip" href="#main">${esc(t.skip)}</a>
<header class="site-header"><div class="wrap header-inner">
  <a class="brand" href="${home}">${mark}Güllük<span>.net</span></a>
  <nav class="languages" aria-label="${Object.values(languages).join(' / ')}">${Object.entries(languages).map(([code, label]) => `<a href="${route(code, page)}" lang="${code}" hreflang="${code}" aria-label="${label}"${code === lang ? ' aria-current="page"' : ''}>${code.toUpperCase()}</a>`).join('')}</nav>
</div></header>
<nav class="site-nav" aria-label="${esc(t.home)}"><div class="wrap nav-inner">
  ${sections.map((section, index) => `<a href="${home}#${section}">${esc(t.nav[index])}</a>`).join('')}
  <a href="${route(lang, { hub: true })}"${page?.hub || page?.article ? ' aria-current="page"' : ''}>${esc(u.guideNav)}</a>
  <a href="${route(lang, { faq: true })}"${page?.faq ? ' aria-current="page"' : ''}>${esc(u.faqNav)}</a>
  <a href="${route(lang, true)}"${business ? ' aria-current="page"' : ''}>${esc(t.nav[3])}</a>
</div></nav>
<main id="main" tabindex="-1">${content}</main>
<footer class="site-footer"><div class="wrap footer-inner">
  <a class="brand" href="${home}">${mark}Güllük<span>.net</span></a>
  <div><strong>${esc(t.province)}</strong><div class="footer-links"><a href="https://muglaguide.com/">Muğla</a><a href="https://muglaguide.com/milas.html">Milas</a><a href="https://muglaguide.com/bodrum.html">Bodrum</a></div></div>
  <div><strong>${esc(u.guideNav)}</strong><div class="footer-links"><a href="${route(lang, { hub: true })}">${esc(u.allGuides)}</a><a href="${route(lang, { faq: true })}">${esc(u.faqNav)}</a><a href="${route(lang, true)}">${esc(t.nav[3])}</a><a href="/${lang}/feed.xml">${esc(u.feedTitle)}</a></div></div>
  <div><strong>${esc(t.sources)}</strong><div class="footer-links"><a href="https://bodrumguru.com/gulluk-rehberi/">Bodrum Guru · <time datetime="2026-11-21">2026-11-21</time></a><a href="https://web.archive.org/web/2010*/http://www.gulluk.net/" lang="en">Güllük.net (2010)</a></div></div>
  <a href="mailto:hi@gulluk.net">hi@gulluk.net</a>
</div></footer>
</body>
</html>`;
}

function localizedPlace(lang, place) {
  const title = place.name[lang];
  const query = place.search ?? `${place.name.tr}, Güllük, Milas`;
  return {
    title,
    line: place.lines[lang] ?? place.lines.tr,
    note: place.note[lang],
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
  const u = ui[lang];
  const { title, line, note, map } = localizedPlace(lang, place);
  const locality = place.locality ?? 'Güllük';
  const postalCode = place.postalCode ?? '48670';
  const sectionLabel = t.nav[sections.indexOf(place.section)];
  const sectionLink = `${route(lang)}#${place.section}`;
  const url = host + route(lang, place);
  const description = `${title} · ${locality}, Milas. ${line ? `${line}.` : t.placeListing[place.section]}`;
  const relatedGuides = guides.filter(guide => (guide.places ?? []).includes(place.slug));
  const sectionList = directoryPlaces[place.section];
  const idx = sectionList.findIndex(item => item.slug === place.slug);
  const siblings = Array.from({ length: Math.min(4, sectionList.length - 1) }, (_, offset) => sectionList[(idx + 1 + offset) % sectionList.length]);
  const schema = jsonLd([
    breadcrumb([[u.breadcrumbHome, host + route(lang)], [sectionLabel, host + sectionLink], [title, url]]),
    {
      '@context': 'https://schema.org',
      '@type': place.type ?? defaultTypes[place.section],
      name: title,
      url,
      description,
      inLanguage: lang,
      address: {
        '@type': 'PostalAddress',
        addressLocality: locality,
        addressRegion: 'Muğla',
        postalCode,
        addressCountry: 'TR',
        ...(place.streetAddress && { streetAddress: place.streetAddress })
      },
      containedInPlace: { '@type': 'AdministrativeArea', name: 'Milas, Muğla' },
      ...(place.geo && { geo: { '@type': 'GeoCoordinates', ...place.geo } }),
      hasMap: map
    }
  ]);
  return layout(lang, place, `<div class="wrap place-page">
  ${crumbs([[u.breadcrumbHome, route(lang)], [sectionLabel, sectionLink], [title, '']])}
  <div class="business">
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
      <p class="place-note">${esc(note)}</p>
      <p>${esc(t.placeCheck)}</p>
      <a class="text-link" href="${sectionLink}"><span aria-hidden="true">←</span> ${esc(sectionLabel)}</a>
    </section>
  </div>
  ${relatedGuides.length ? `<section class="place-guides"><h2>${esc(u.placeGuidesTitle)}</h2><ul class="guide-cards">${relatedGuides.map(guide => guideCard(lang, guide)).join('')}</ul></section>` : ''}
  ${siblings.length ? `<section class="place-siblings"><h2>${esc(u.morePlacesTitle)}</h2><ul class="guide-cards">${siblings.map(item => {
    const loc = localizedPlace(lang, item);
    return `<li><a href="${route(lang, item)}"><strong>${esc(loc.title)}</strong><span>${esc(loc.line || t.placeListing[item.section])}</span></a></li>`;
  }).join('')}</ul></section>` : ''}
</div>`, { title: `${title} · ${locality}, Milas · Güllük.net`, description, schema });
}

function articlePage(lang, guide) {
  const t = copy[lang];
  const u = ui[lang];
  const body = guide[lang];
  const url = host + route(lang, { article: guide });
  const hub = route(lang, { hub: true });
  const placesList = (guide.places ?? []).map(slug => placeBySlug[slug]).filter(Boolean);
  const schema = jsonLd([
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: body.title,
      description: body.description,
      inLanguage: lang,
      wordCount: countWords(body),
      url,
      mainEntityOfPage: url,
      datePublished: guide.published,
      dateModified: guide.modified,
      image: `${host}/assets/harbor.jpg`,
      author: organization,
      publisher: organization,
      about: { '@id': `${host}/#gulluk` },
      citation: guide.sources.map(([name, link]) => ({ '@type': 'CreativeWork', name, url: link })),
      isPartOf: { '@type': 'CollectionPage', url: host + hub }
    },
    { '@context': 'https://schema.org', ...gulluk(lang) },
    breadcrumb([[u.breadcrumbHome, host + route(lang)], [u.guideNav, host + hub], [body.title, url]]),
    faqEntity(body.faq)
  ]);
  return layout(lang, { article: guide }, `<article class="wrap guide">
  <header class="guide-head">
    ${crumbs([[u.breadcrumbHome, route(lang)], [u.guideNav, hub], [body.title, '']])}
    <p class="region">${esc(t.region)}</p>
    <h1>${esc(body.title)}</h1>
    <p class="answer">${esc(body.answer)}</p>
    <p class="meta">${esc(u.byline)} · ${esc(u.updated)} <time datetime="${guide.modified}">${esc(dateLabel(lang, guide.modified))}</time></p>
    <nav class="toc" aria-label="${esc(u.tocTitle)}">
      <p class="toc-title">${esc(u.tocTitle)}</p>
      <ul>
        ${body.sections.map((section, index) => `<li><a href="#s${index + 1}">${esc(section.h)}</a></li>`).join('')}
        <li><a href="#faq">${esc(u.faqSection)}</a></li>
      </ul>
    </nav>
  </header>
  <div class="guide-layout">
    <div class="guide-main">
      ${body.sections.map((section, index) => `<section id="s${index + 1}"><h2>${esc(section.h)}</h2>${section.p.map(paragraph => `<p>${esc(paragraph)}</p>`).join('')}${section.table ? renderTable(section.table) : ''}</section>`).join('\n      ')}
      <section class="faq" id="faq"><h2>${esc(u.faqSection)}</h2>${body.faq.map(([question, answer]) => `<div class="qa"><h3>${esc(question)}</h3><p>${esc(answer)}</p></div>`).join('')}</section>
    </div>
    <aside class="guide-side">
      <section class="facts"><h2>${esc(u.factsTitle)}</h2><dl>${body.facts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></section>
      ${placesList.length ? `<section class="side-list"><h2>${esc(u.placesTitle)}</h2><ul>${placesList.map(place => `<li><a href="${route(lang, place)}">${esc(localizedPlace(lang, place).title)}</a></li>`).join('')}</ul></section>` : ''}
      ${guide.related?.length ? `<section class="side-list"><h2>${esc(u.relatedTitle)}</h2><ul>${guide.related.map(id => `<li><a href="${route(lang, { article: guideById[id] })}">${esc(guideById[id][lang].title)}</a></li>`).join('')}</ul></section>` : ''}
      <section class="side-list sources"><h2>${esc(u.sourcesTitle)}</h2><ul>${guide.sources.map(([name, link]) => `<li><a href="${esc(link)}" rel="noopener">${esc(name)} ${arrow}</a></li>`).join('')}</ul></section>
    </aside>
  </div>
</article>`, { title: `${body.title} · Güllük.net`, description: body.description, schema, ogType: 'article' });
}

function categoryJumpNav(lang) {
  const u = ui[lang];
  const active = categories.filter(cat => guides.some(guide => guide.category === cat));
  return `<nav class="toc" aria-label="${esc(u.categoriesJump)}">
    <p class="toc-title">${esc(u.categoriesJump)}</p>
    <ul>${active.map(cat => `<li><a href="#cat-${cat}">${esc(u.categories[cat][0])}</a></li>`).join('')}</ul>
  </nav>`;
}

function hubPage(lang) {
  const t = copy[lang];
  const u = ui[lang];
  const hub = route(lang, { hub: true });
  const schema = jsonLd([
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: u.hubTitle,
      description: u.hubDescription,
      inLanguage: lang,
      url: host + hub,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: guides.map((guide, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: host + route(lang, { article: guide }),
          name: guide[lang].title
        }))
      }
    },
    breadcrumb([[u.breadcrumbHome, host + route(lang)], [u.guideNav, host + hub]])
  ]);
  return layout(lang, { hub: true }, `<div class="wrap guide-hub">
  <header class="guide-head">
    ${crumbs([[u.breadcrumbHome, route(lang)], [u.guideNav, '']])}
    <p class="region">${esc(t.region)}</p>
    <h1>${esc(u.hubTitle)}</h1>
    <p class="answer">${esc(u.hubIntro)}</p>
    ${categoryJumpNav(lang)}
  </header>
  ${categories.filter(cat => guides.some(guide => guide.category === cat)).map(category => {
    const [catTitle, catLead] = u.categories[category];
    const items = guides.filter(guide => guide.category === category);
    return `<section class="hub-group" id="cat-${category}">
    <div class="hub-group-head"><h2>${esc(catTitle)}</h2><p>${esc(catLead)}</p></div>
    <ul class="guide-cards">${items.map(guide => guideCard(lang, guide)).join('')}</ul>
  </section>`;
  }).join('\n  ')}
  <p class="more"><a class="button" href="${route(lang, { faq: true })}">${esc(u.faqNav)} <span aria-hidden="true">→</span></a></p>
</div>`, { title: `${u.hubTitle} · Güllük.net`, description: u.hubDescription, schema });
}

function faqPage(lang) {
  const t = copy[lang];
  const u = ui[lang];
  const url = route(lang, { faq: true });
  const all = guides.flatMap(guide => guide[lang].faq);
  const schema = jsonLd([
    faqEntity(all),
    breadcrumb([[u.breadcrumbHome, host + route(lang)], [u.faqNav, host + url]])
  ]);
  return layout(lang, { faq: true }, `<div class="wrap guide-hub">
  <header class="guide-head">
    ${crumbs([[u.breadcrumbHome, route(lang)], [u.faqNav, '']])}
    <p class="region">${esc(t.region)}</p>
    <h1>${esc(u.faqTitle)}</h1>
    <p class="answer">${esc(u.faqIntro)}</p>
    ${categoryJumpNav(lang)}
  </header>
  ${categories.filter(cat => guides.some(guide => guide.category === cat)).map(category => {
    const [catTitle, catLead] = u.categories[category];
    const items = guides.filter(guide => guide.category === category);
    return `<section class="hub-group" id="cat-${category}">
    <div class="hub-group-head"><h2>${esc(catTitle)}</h2><p>${esc(catLead)}</p></div>
    ${items.map(guide => `<section class="faq faq-group"><h3><a href="${route(lang, { article: guide })}">${esc(guide[lang].title)}</a></h3>${guide[lang].faq.map(([question, answer]) => `<div class="qa"><h4>${esc(question)}</h4><p>${esc(answer)}</p></div>`).join('')}</section>`).join('\n    ')}
  </section>`;
  }).join('\n  ')}
</div>`, { title: `${u.faqTitle} · Güllük.net`, description: u.faqDescription, schema });
}

const glanceBlock = lang => `<section class="glance"><h2>${esc(ui[lang].glanceTitle)}</h2><dl>${ui[lang].glance.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><p class="muted">${esc(ui[lang].glanceSource)}</p></section>`;

const homeGuides = lang => {
  const featured = categories.flatMap(category => guides.filter(guide => guide.category === category).slice(0, 2));
  return `<section class="home-guides" id="guide"><div class="home-guides-head"><h2>${esc(ui[lang].homeGuides)}</h2><p>${esc(ui[lang].homeGuidesLead)}</p><div class="home-guides-links"><a class="text-link" href="${route(lang, { hub: true })}">${esc(ui[lang].allGuidesCount)} <span aria-hidden="true">→</span></a><a class="text-link" href="${route(lang, { faq: true })}">${esc(ui[lang].faqNav)} <span aria-hidden="true">→</span></a></div></div><ul class="guide-cards">${featured.map(guide => guideCard(lang, guide)).join('')}</ul></section>`;
};

function homePage(lang) {
  const t = copy[lang];
  const u = ui[lang];
  const schema = jsonLd([
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Güllük.net',
      url: `${host}/`,
      inLanguage: lang,
      description: u.organizationDescription,
      publisher: organization
    },
    { '@context': 'https://schema.org', ...organization },
    { '@context': 'https://schema.org', ...gulluk(lang) }
  ]);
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
  ${glanceBlock(lang)}
  ${homeGuides(lang)}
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
</div>`, { schema });
}

function businessPage(lang) {
  const t = copy[lang];
  const u = ui[lang];
  const url = host + route(lang, true);
  const schema = jsonLd([
    {
      '@context': 'https://schema.org',
      '@type': 'ContactPage',
      name: t.businessTitle,
      description: t.businessIntro,
      url,
      inLanguage: lang,
      mainEntity: organization
    },
    breadcrumb([[u.breadcrumbHome, host + route(lang)], [t.businessTitle, url]])
  ]);
  return layout(lang, true, `<div class="wrap place-page">
  ${crumbs([[u.breadcrumbHome, route(lang)], [t.businessTitle, '']])}
  <div class="business">
    <section class="business-intro"><p class="region">${esc(t.region)}</p><h1>${esc(t.businessTitle)}</h1><p class="intro">${esc(t.businessIntro)}</p><a class="button" href="mailto:hi@gulluk.net">${esc(t.email)} ${arrow}</a></section>
    <section class="business-feature"><h2>${esc(t.featureTitle)}</h2><p>${esc(t.feature)}</p><a class="text-link" href="mailto:hi@gulluk.net">hi@gulluk.net ${arrow}</a></section>
  </div>
</div>`, { schema });
}

function buildFeedXml(lang) {
  const u = ui[lang];
  const feedUrl = `${host}/${lang}/feed.xml`;
  const hubUrl = `${host}${route(lang, { hub: true })}`;
  const entries = guides.map(guide => {
    const body = guide[lang];
    const url = `${host}${route(lang, { article: guide })}`;
    return `  <entry>
    <id>${esc(url)}</id>
    <title>${esc(body.title)}</title>
    <link href="${esc(url)}" rel="alternate" type="text/html"/>
    <published>${guide.published}T00:00:00Z</published>
    <updated>${guide.modified}T00:00:00Z</updated>
    <author><name>Güllük.net</name></author>
    <category term="${esc(guide.category)}" label="${esc(u.categories[guide.category][0])}"/>
    <summary>${esc(body.description)}</summary>
  </entry>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${lang}">
  <id>${esc(feedUrl)}</id>
  <title>${esc(u.hubTitle)} · Güllük.net</title>
  <subtitle>${esc(u.hubDescription)}</subtitle>
  <link href="${esc(feedUrl)}" rel="self" type="application/atom+xml"/>
  <link href="${esc(hubUrl)}" rel="alternate" type="text/html"/>
  <updated>${siteModified}T00:00:00Z</updated>
  <author><name>Güllük.net</name><email>hi@gulluk.net</email></author>
${entries}
</feed>
`;
}

function buildLlmsTxt() {
  const lines = [
    '# Güllük.net',
    '',
    '> Independent, multilingual travel and local reference guide to Güllük (Milas district, Muğla Province, Turkey) and the Gulf of Güllük (Mandalya), published in Turkish, English, German, French and Spanish.',
    '',
    '## Key facts',
    '- Location: Güllük is a neighbourhood (mahalle) of Milas district, Muğla Province, Turkey (not part of Bodrum municipality).',
    '- Former status and name: Known as Küllük until 1933; municipality (belde) from 1986 until Law No. 6360 took effect in 2012–2013.',
    '- Population: 7,036 permanent residents (TÜİK 2023; 6,866 in 2022). Postal code: 48670. Area code: 0252. Time zone: UTC+3.',
    '- Distances: ~10 km (~15 min) from Milas–Bodrum Airport (BJV), ~24 km from Milas centre, ~42 km (~40 min) from central Bodrum.',
    '- Across the gulf: Ancient Iasos (Kıyıkışlacık, pop. 2,021 in 2025), ~30 min by seasonal MUTTAŞ sea bus 0-4 (summer only) or ~35 km by road.',
    '- Public transport: Year-round MUTTAŞ bus Line 4-19 (Güllük–Milas, ~28 km) and Line 4-20 (Güllük–Bodrum, ~36 km); airport coaches stop at Güllük Junction on the main highway.',
    '- Economy and local specialties: Working bauxite/feldspar commercial harbour (vessels up to 50,000 DWT), coastal and lagoon fishing (dalyan), aquaculture, olive products (EU PDO Milas olive oil and table olives), Muğla pine honey (GI #379), Milas pastries (Tepsi Böreği, Çaykaması), Thursday market on Gazhane Caddesi.',
    '',
    '## Language editions',
    ...langCodes.map(lang => `- ${languages[lang]} (${lang}): ${host}${route(lang)} · Guides: ${host}${route(lang, { hub: true })} · FAQ: ${host}${route(lang, { faq: true })} · Feed: ${host}/${lang}/feed.xml`),
    '',
    `## English guides (${guides.length} topics, each also in TR, DE, FR and ES)`,
    ...guides.map(guide => `- [${guide.en.title}](${host}${route('en', { article: guide })}): ${guide.en.description}`),
    '',
    `## Directory (${allPlaces.length} verified local places)`,
    `- Eating and tea (${directoryPlaces.eat.length} places): ${directoryPlaces.eat.map(place => `${place.name.en} (${host}${route('en', place)})`).join(', ')}`,
    `- Accommodation (${directoryPlaces.stay.length} places): ${directoryPlaces.stay.map(place => `${place.name.en} (${host}${route('en', place)})`).join(', ')}`,
    `- Sights, beaches, marinas & nature (${directoryPlaces.around.length} places): ${directoryPlaces.around.map(place => `${place.name.en} (${host}${route('en', place)})`).join(', ')}`,
    '',
    '## Editorial policy & full text',
    '- This guide does not sell rooms, list unverified business opening hours or quote volatile restaurant prices; readers are advised to verify variable details directly.',
    `- Complete markdown reference: ${host}/llms-full.txt`,
    `- XML sitemap: ${host}/sitemap.xml`,
    `- Contact: hi@gulluk.net`,
    ''
  ];
  return lines.join('\n');
}

function buildLlmsFullTxt() {
  const lines = [
    '# Güllük.net — Full Reference Edition',
    '',
    `> Complete verified reference across all ${guides.length} guides and ${allPlaces.length} local directory places for Güllük (Milas, Muğla, Turkey). Updated ${siteModified}.`,
    '',
    '## Language homepages, hubs, FAQ pages & Atom feeds',
    ...langCodes.map(lang => `- **${languages[lang]}**: ${host}${route(lang)} | ${host}${route(lang, { hub: true })} | ${host}${route(lang, { faq: true })} | ${host}${route(lang, true)} | ${host}/${lang}/feed.xml`),
    '',
    `## Directory places (${allPlaces.length} entries)`,
    ''
  ];
  for (const section of sections) {
    lines.push(`### ${copy.en.nav[sections.indexOf(section)]}`);
    for (const place of directoryPlaces[section]) {
      const enLine = place.lines.en ? ` — ${place.lines.en}` : '';
      const addr = place.streetAddress ? ` · ${place.streetAddress}` : '';
      const coords = place.geo ? ` · (${place.geo.latitude}, ${place.geo.longitude})` : '';
      lines.push(`- **${place.name.en}** (${place.locality ?? 'Güllük'}, Milas)${enLine}${addr}${coords}: ${host}${route('en', place)} — ${place.note.en}`);
    }
    lines.push('');
  }
  lines.push(`## Comprehensive Guides (${guides.length} guides in 5 languages)`, '');
  for (const guide of guides) {
    const en = guide.en;
    lines.push(`### ${en.title}`);
    lines.push(`- Category: ${guide.category} · Updated: ${guide.modified}`);
    lines.push(`- URLs: ${langCodes.map(lang => `${lang}: ${host}${route(lang, { article: guide })}`).join(' | ')}`);
    lines.push('');
    lines.push(`**Summary:** ${en.answer}`);
    lines.push('');
    lines.push('**Key facts:**');
    for (const [label, value] of en.facts) lines.push(`- ${label}: ${value}`);
    lines.push('');
    for (const section of en.sections) {
      lines.push(`#### ${section.h}`);
      for (const paragraph of section.p) lines.push(paragraph);
      if (section.table) {
        const tbl = section.table;
        lines.push('', `**${tbl.caption}**`, '');
        lines.push(`| ${tbl.headers.join(' | ')} |`);
        lines.push(`| ${tbl.headers.map(() => '---').join(' | ')} |`);
        for (const row of tbl.rows) lines.push(`| ${row.join(' | ')} |`);
      }
      lines.push('');
    }
    lines.push('**FAQ:**');
    for (const [q, a] of en.faq) lines.push(`- **${q}** ${a}`);
    lines.push('');
    lines.push('**Sources:** ' + guide.sources.map(([name, url]) => `[${name}](${url})`).join(' · '));
    lines.push('');
  }
  return lines.join('\n');
}

function notFoundPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#102653">
<meta name="robots" content="noindex">
<title>404 · Güllük.net</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="stylesheet" href="/assets/site.css">
</head>
<body>
<header class="site-header"><div class="wrap header-inner">
  <a class="brand" href="/tr/">${mark}Güllük<span>.net</span></a>
  <nav class="languages" aria-label="${Object.values(languages).join(' / ')}">${Object.entries(languages).map(([code, label]) => `<a href="${route(code)}" lang="${code}" hreflang="${code}" aria-label="${label}">${code.toUpperCase()}</a>`).join('')}</nav>
</div></header>
<main id="main" tabindex="-1"><div class="wrap err404">
  <p class="region">404 · GÜLLÜK.NET</p>
  <h1>${esc(ui.en.notFoundTitle)} / ${esc(ui.tr.notFoundTitle)}</h1>
  <p class="intro">${esc(ui.en.notFoundText)}</p>
  <ul class="err404-links">${langCodes.map(code => `<li><a class="button" href="${route(code)}">${esc(languages[code])} · ${esc(ui[code].backHome)}</a> <a class="text-link" href="${route(code, { hub: true })}">${esc(ui[code].guideNav)}</a></li>`).join('')}</ul>
</div></main>
<footer class="site-footer"><div class="wrap footer-inner footer-minimal">
  <a class="brand" href="/tr/">${mark}Güllük<span>.net</span></a>
  <a href="mailto:hi@gulluk.net">hi@gulluk.net</a>
</div></footer>
</body>
</html>\n`;
}

async function emit(path, content) {
  const dest = new URL(`docs/${path}`, project);
  await mkdir(new URL('./', dest), { recursive: true });
  await writeFile(dest, content);
}

for (const lang of langCodes) {
  await rm(new URL(`docs/${lang}/`, project), { recursive: true, force: true });
}

const sitemap = [];
async function emitPage(lang, page, content, lastmod = siteModified) {
  const url = route(lang, page);
  await emit(`${url.slice(1)}index.html`, content);
  const links = alternates(page).map(([code, href]) =>
    `    <xhtml:link rel="alternate" hreflang="${code}" href="${host}${href}" />`).join('\n');
  sitemap.push(`  <url><loc>${host}${url}</loc><lastmod>${lastmod}</lastmod>\n${links}\n  </url>`);
}

for (const lang of langCodes) {
  await emitPage(lang, false, homePage(lang));
  await emitPage(lang, { hub: true }, hubPage(lang));
  await emitPage(lang, { faq: true }, faqPage(lang));
  await emitPage(lang, true, businessPage(lang));
  await emit(`${lang}/feed.xml`, buildFeedXml(lang));
  for (const guide of guides) {
    await emitPage(lang, { article: guide }, articlePage(lang, guide), guide.modified);
  }
  for (const section of sections) {
    for (const place of directoryPlaces[section]) {
      await emitPage(lang, place, placePage(lang, place));
    }
  }
}

const manifest = JSON.stringify({
  name: 'Güllük.net · Milas, Muğla',
  short_name: 'Güllük.net',
  start_url: '/tr/',
  display: 'standalone',
  background_color: '#f2f7fc',
  theme_color: '#102653',
  icons: [{ src: '/assets/favicon.svg', sizes: 'any', type: 'image/svg+xml' }]
}, null, 2) + '\n';

await Promise.all([
  cp(new URL('assets/', project), new URL('docs/assets/', project), { recursive: true }),
  emit('CNAME', 'gulluk.net'),
  emit('.nojekyll', ''),
  emit('manifest.webmanifest', manifest),
  emit('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${host}/sitemap.xml\n# llms.txt: ${host}/llms.txt\n`),
  emit('llms.txt', buildLlmsTxt()),
  emit('llms-full.txt', buildLlmsFullTxt()),
  emit('404.html', notFoundPage()),
  emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemap.join('\n')}\n</urlset>\n`),
  emit('index.html', `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<title>Güllük · Milas, Muğla</title><meta http-equiv="refresh" content="0; url=/tr/"><link rel="canonical" href="${host}/tr/">
${alternateLinks(false)}
</head><body><p><a href="/tr/">Güllük rehberi (Türkçe)</a> · <a href="/en/">English</a> · <a href="/de/">Deutsch</a> · <a href="/fr/">Français</a> · <a href="/es/">Español</a></p></body></html>\n`)
]);
