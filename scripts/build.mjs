// Builds the static site into _site/: one page per language from src/page.html
// and i18n/*.json, the English guides from guides/*.html (wrapped in
// src/guide.html), plus the shared scripts, styles and assets.
//
//   node scripts/build.mjs            # build into _site/
//   node scripts/build.mjs --check    # only validate the translations
//
// Every translation must have exactly the keys of en.json and the same
// {placeholders} in each string, so a missing or broken string fails the build.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '_site');
const SITE = 'https://check.filelens.net/';
const PLAY = 'https://play.google.com/store/apps/details?id=app.com.filelens';
// google*.html: Google Search Console ownership file, must stay at the site root.
const STATIC = ['CNAME', 'app.js', 'styles.css', 'robots.txt', 'google17b4bbb2a8c0854c.html', 'src/core.js', 'vendor', 'assets'];

const load = (file) => JSON.parse(readFileSync(join(ROOT, 'i18n', file), 'utf8'));

// Flattens {"page": {"title": "x"}} to {"page.title": "x"}.
function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

function validate(languages) {
  const en = flatten(languages.find((l) => l.meta.hreflang === 'en'));
  const errors = [];
  for (const lang of languages) {
    const flat = flatten(lang);
    const id = lang.meta.hreflang;
    for (const key of Object.keys(en)) {
      if (key.startsWith('meta.')) continue;
      if (!(key in flat)) errors.push(`${id}: missing ${key}`);
      else if (!String(flat[key]).trim()) errors.push(`${id}: empty ${key}`);
      else if (placeholders(flat[key]) !== placeholders(en[key])) errors.push(`${id}: ${key} must use {${placeholders(en[key])}}`);
    }
    for (const key of Object.keys(flat)) if (!(key in en)) errors.push(`${id}: unknown key ${key}`);
  }
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
}

const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s) => String(s).replace(/&(?!(?:[a-z]+|#\d+);)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pageUrl = (lang) => SITE + (lang.meta.path ? `${lang.meta.path}/` : '');

function render(template, lang, languages) {
  const flat = flatten(lang);
  const base = lang.meta.path ? '../' : '';
  const campaign = lang.meta.path || 'en';
  const vars = {
    lang: lang.meta.hreflang,
    dir: lang.meta.dir,
    ogLocale: lang.meta.hreflang.replace('-', '_'),
    base,
    home: './',
    canonical: pageUrl(lang),
    play: playLink(lang.meta.playHl, campaign),
    // Only languages that have guides link to them.
    guidesLink: guides.some((g) => g.lang === lang)
      ? ` <a href="guides/">${GUIDE_LABELS[lang.meta.hreflang].guides}</a>` : '',
    alternates: [
      ...languages.map((l) => `  <link rel="alternate" hreflang="${l.meta.hreflang}" href="${pageUrl(l)}">`),
      `  <link rel="alternate" hreflang="x-default" href="${SITE}">`,
    ].join('\n'),
    languageLinks: languages
      .map((l) => (l === lang
        ? `<span aria-current="page">${l.meta.name}</span>`
        : `<a href="${base}${l.meta.path ? `${l.meta.path}/` : ''}" hreflang="${l.meta.hreflang}" lang="${l.meta.hreflang}">${l.meta.name}</a>`))
      .join(' '),
    // Data block for app.js; "</" is escaped so the text cannot close the script tag.
    i18nJson: JSON.stringify({ ui: lang.ui, removed: lang.removed, types: lang.types, findings: lang.findings, locale: lang.meta.hreflang, guides: toolGuides(lang) }).replace(/<\//g, '<\\/'),
  };
  return template.replace(/\{\{([\w.]+)(?:\|(attr|json))?\}\}/g, (match, key, filter) => {
    const value = key in vars ? vars[key] : flat[key];
    if (value === undefined) throw new Error(`${lang.meta.hreflang}: no value for ${match}`);
    if (filter === 'attr') return escapeAttr(value);
    if (filter === 'json') return JSON.stringify(value).replace(/<\//g, '<\\/');
    return value;
  });
}

// Play link with campaign tracking; `content` names the page, the caller
// appends where on the page the link is (header, cta, footer, ...).
const playLink = (hl, content) => `${PLAY}&amp;hl=${hl}&amp;referrer=utm_source%3Dfilelens-check%26utm_medium%3Dweb%26utm_content%3D${content}%26utm_campaign%3D`;

// Guide chrome that the tool page has no string for. Every language that has
// a guide needs an entry; the rest of the chrome comes from i18n/<lang>.json.
const GUIDE_LABELS = {
  en: {
    guides: 'Guides',
    indexTitle: 'Guides: privacy of photos, documents and files — FileLens Check',
    indexDescription: 'Short, practical guides about what photos, documents and other files hide, and how to check files before you open or share them.',
    indexLead: 'What your files reveal, and how to check them before you open or share them.',
    otherLanguages: 'Also in:',
  },
  hi: {
    guides: 'गाइड',
    indexTitle: 'गाइड: फ़ोटो, दस्तावेज़ और फ़ाइलों की सुरक्षा — FileLens Check',
    indexDescription: 'फ़ोटो, दस्तावेज़ और दूसरी फ़ाइलों में क्या छिपा होता है और उन्हें खोलने या शेयर करने से पहले कैसे जाँचें, इस पर छोटी और काम की गाइड।',
    indexLead: 'आपकी फ़ाइलें क्या बताती हैं, और उन्हें खोलने या शेयर करने से पहले कैसे जाँचें।',
    otherLanguages: 'दूसरी भाषा में:',
  },
};

// A guide is guides/<slug>.html (English) or guides/<slug>.<lang>.html: a
// <!--guide {json} --> header with title, description, summary, published and
// updated, followed by the article HTML. Translations share the slug.
function loadGuides(languages) {
  const dir = join(ROOT, 'guides');
  let files;
  try { files = readdirSync(dir).filter((f) => f.endsWith('.html')).sort(); } catch { return []; }
  return files.map((file) => {
    const raw = readFileSync(join(dir, file), 'utf8');
    const m = raw.match(/^<!--guide\s*([\s\S]*?)-->\s*/);
    if (!m) throw new Error(`guides/${file}: missing <!--guide {...} --> header`);
    const meta = JSON.parse(m[1]);
    for (const key of ['title', 'description', 'summary', 'published', 'updated']) {
      if (!meta[key]) throw new Error(`guides/${file}: header needs "${key}"`);
    }
    const [slug, langId = 'en'] = file.replace(/\.html$/, '').split('.');
    const lang = languages.find((l) => l.meta.hreflang === langId);
    if (!lang) throw new Error(`guides/${file}: unknown language "${langId}"`);
    if (!GUIDE_LABELS[langId]) throw new Error(`guides/${file}: add "${langId}" to GUIDE_LABELS in scripts/build.mjs`);
    return { slug, lang, ...meta, body: raw.slice(m[0].length) };
  });
}

const langPrefix = (lang) => (lang.meta.path ? `${lang.meta.path}/` : '');
const guideUrl = (g) => `${SITE}${langPrefix(g.lang)}guides/${g.slug}/`;
const guidesIndexUrl = (lang) => `${SITE}${langPrefix(lang)}guides/`;

function renderGuidePage(template, page) {
  const { lang } = page;
  const P = lang.page;
  const id = lang.meta.hreflang;
  const play = playLink(lang.meta.playHl, page.campaign);
  const vars = {
    lang: id,
    dir: lang.meta.dir,
    ogLocale: id.replace('-', '_'),
    title: page.title,
    description: page.description,
    canonical: page.url,
    alternates: page.alternates || '',
    ogType: page.ogType,
    base: page.base,
    home: page.base + langPrefix(lang),
    guidesHref: page.base + langPrefix(lang) + 'guides/',
    guidesLabel: GUIDE_LABELS[id].guides,
    navApp: P.navApp,
    ctaTitle: P.ctaTitle,
    ctaText: P.ctaText,
    tick1: P.tick1,
    tick2: P.tick2,
    tick3: P.tick3,
    ctaButton: P.ctaButton,
    shot1Alt: P.shot1Alt,
    shot2Alt: P.shot2Alt,
    footText: P.footText,
    sourceLink: P.sourceLink,
    play,
    jsonLd: `  <script type="application/ld+json">\n${JSON.stringify(page.jsonLd, null, 2).replace(/<\//g, '<\\/')}\n  </script>`,
    body: page.body.replace(/\{\{(play|base|home|check)\}\}/g, (_, k) => ({
      play,
      base: page.base,
      home: page.base + langPrefix(lang),
      check: page.base + langPrefix(lang),
    })[k]),
  };
  return template.replace(/\{\{(\w+)(?:\|(attr))?\}\}/g, (match, key, filter) => {
    if (!(key in vars)) throw new Error(`guide ${page.url}: no value for ${match}`);
    return filter === 'attr' ? escapeAttr(vars[key]) : vars[key];
  });
}

function buildGuides(guides) {
  if (!guides.length) return [];
  const template = readFileSync(join(ROOT, 'src', 'guide.html'), 'utf8');
  const urls = [];
  for (const g of guides) {
    const url = guideUrl(g);
    const versions = guides.filter((o) => o.slug === g.slug);
    const alternates = versions.length > 1
      ? versions.map((o) => `  <link rel="alternate" hreflang="${o.lang.meta.hreflang}" href="${guideUrl(o)}">`).join('\n')
      : '';
    const others = versions.filter((o) => o !== g);
    const depth = '../'.repeat(2 + (g.lang.meta.path ? 1 : 0));
    const otherLinks = others.length
      ? `\n  <p class="other-langs">${GUIDE_LABELS[g.lang.meta.hreflang].otherLanguages} ${others
        .map((o) => `<a href="${depth}${langPrefix(o.lang)}guides/${o.slug}/" hreflang="${o.lang.meta.hreflang}" lang="${o.lang.meta.hreflang}">${o.lang.meta.name}</a>`)
        .join(' · ')}</p>`
      : '';
    const dir = join(OUT, langPrefix(g.lang), 'guides', g.slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), renderGuidePage(template, {
      ...g,
      body: g.body.replace('<article>', `<article>${otherLinks}`),
      url,
      alternates,
      ogType: 'article',
      base: depth,
      campaign: `guide-${g.slug}${g.lang.meta.path ? `-${g.lang.meta.path}` : ''}`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: g.title,
        description: g.description,
        datePublished: g.published,
        dateModified: g.updated,
        inLanguage: g.lang.meta.hreflang,
        mainEntityOfPage: url,
        image: `${SITE}assets/og.png`,
        author: { '@type': 'Organization', name: 'FileLens', url: SITE },
      },
    }));
    urls.push({ loc: url, lastmod: g.updated });
  }
  for (const lang of new Set(guides.map((g) => g.lang))) {
    const own = guides.filter((g) => g.lang === lang);
    const labels = GUIDE_LABELS[lang.meta.hreflang];
    const list = own
      .map((g) => `      <li><a href="${g.slug}/"><strong>${escapeHtml(g.title)}</strong></a><br><span class="muted">${escapeHtml(g.summary)}</span></li>`)
      .join('\n');
    const indexUrl = guidesIndexUrl(lang);
    const base = '../'.repeat(1 + (lang.meta.path ? 1 : 0));
    mkdirSync(join(OUT, langPrefix(lang), 'guides'), { recursive: true });
    writeFileSync(join(OUT, langPrefix(lang), 'guides', 'index.html'), renderGuidePage(template, {
      lang,
      title: labels.indexTitle,
      description: labels.indexDescription,
      url: indexUrl,
      ogType: 'website',
      base,
      campaign: `guides${lang.meta.path ? `-${lang.meta.path}` : ''}`,
      jsonLd: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `FileLens: ${labels.guides}`, url: indexUrl, inLanguage: lang.meta.hreflang },
      body: `<article>\n    <h1>${escapeHtml(labels.guides)}</h1>\n    <p class="lead">${escapeHtml(labels.indexLead)}</p>\n    <ul class="guide-list">\n${list}\n    </ul>\n  </article>`,
    }));
    urls.push({ loc: indexUrl, lastmod: own.map((g) => g.updated).sort().at(-1) });
  }
  return urls;
}

function sitemap(languages, extra = []) {
  const links = languages.map((l) => `    <xhtml:link rel="alternate" hreflang="${l.meta.hreflang}" href="${pageUrl(l)}"/>`).join('\n');
  const urls = [
    ...languages.map((l) => `  <url>\n    <loc>${pageUrl(l)}</loc>\n${links}\n  </url>`),
    ...extra.map((u) => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n  </url>`),
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
}

const files = readdirSync(join(ROOT, 'i18n')).filter((f) => f.endsWith('.json')).sort();
// English first: it is the root page and the reference for the others.
const languages = files.map(load).sort((a, b) => (a.meta.path === '' ? -1 : b.meta.path === '' ? 1 : 0));
validate(languages);
const guides = loadGuides(languages);

// Guides the tool page links to from a result, by topic, in the page's language
// only (no English fallback on translated pages).
const TOOL_GUIDES = { fakeFile: 'apk-disguised-as-photo', location: 'remove-location-from-photo' };
function toolGuides(lang) {
  const out = {};
  for (const [topic, slug] of Object.entries(TOOL_GUIDES)) {
    const g = guides.find((o) => o.slug === slug && o.lang === lang);
    if (g) out[topic] = { href: `guides/${slug}/`, title: g.title };
  }
  return out;
}
if (process.argv.includes('--check')) {
  console.log(`translations ok: ${languages.map((l) => l.meta.hreflang).join(', ')}; guides ok: ${guides.length}`);
  process.exit(0);
}

const template = readFileSync(join(ROOT, 'src', 'page.html'), 'utf8');
rmSync(OUT, { recursive: true, force: true });
for (const lang of languages) {
  const dir = join(OUT, lang.meta.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), render(template, lang, languages));
}
for (const item of STATIC) cpSync(join(ROOT, item), join(OUT, item), { recursive: true });
const guideUrls = buildGuides(guides);
writeFileSync(join(OUT, 'sitemap.xml'), sitemap(languages, guideUrls));
console.log(`built ${languages.length} languages and ${guides.length} guides into _site/`);
