import { NOTICE_VERSION, privacyNotice } from '@anvaddya/content';
import { color, cssShadow, radius } from '@anvaddya/tokens';
import { TERMS_CONTENT } from './terms';

export type LegalLang = 'en' | 'hi';
export type LegalView = 'all' | 'privacy' | 'terms';

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const LABELS: Record<
  LegalLang,
  {
    brand: string;
    navPrivacy: string;
    navTerms: string;
    navAll: string;
    switchLangLabel: string;
    switchLangHref: string;
    effectiveLabel: string;
    grievanceHeading: string;
    slaText: string;
    reviewBanner: string;
  }
> = {
  en: {
    brand: 'Anvaddya Farms',
    navAll: 'Overview',
    navPrivacy: 'Privacy Notice',
    navTerms: 'Terms of Use',
    switchLangLabel: 'हिन्दी में पढ़ें',
    switchLangHref: '/hi/',
    effectiveLabel: 'Effective',
    grievanceHeading: 'Grievance Officer & DPDP Contact',
    slaText: 'Target response: 7 days · Statutory DPDP limit: 90 days',
    reviewBanner: 'Draft for Phase 1 testing — legal counsel review required before public launch.',
  },
  hi: {
    brand: 'अन्वद्य फ़ार्म्स',
    navAll: 'मुख्य पृष्ठ',
    navPrivacy: 'निजता सूचना',
    navTerms: 'उपयोग की शर्तें',
    switchLangLabel: 'Read in English',
    switchLangHref: '/',
    effectiveLabel: 'प्रभावी तिथि',
    grievanceHeading: 'शिकायत अधिकारी एवं DPDP संपर्क',
    slaText: 'लक्ष्य समाधान: 7 दिन · वैधानिक सीमा: 90 दिन',
    reviewBanner: 'चरण 1 परीक्षण प्रारूप — सार्वजनिक लॉन्च से पहले कानूनी समीक्षा आवश्यक है।',
  },
};

export function renderLegalPage(lang: LegalLang, view: LegalView = 'all'): string {
  const l = LABELS[lang];
  const notice = privacyNotice[lang];
  const terms = TERMS_CONTENT[lang];
  const showPrivacy = view === 'all' || view === 'privacy';
  const showTerms = view === 'all' || view === 'terms';
  const titleText =
    view === 'privacy'
      ? notice.title
      : view === 'terms'
        ? terms.title
        : `${l.brand} — ${l.navPrivacy} & ${l.navTerms}`;

  const privacyHtml = showPrivacy
    ? `<section id="privacy" class="card">
        <div class="pill">${escapeHtml(NOTICE_VERSION)} · ${escapeHtml(l.effectiveLabel)}: ${escapeHtml(privacyNotice.effectiveDate)}</div>
        <h1>${escapeHtml(notice.title)}</h1>
        <p class="lead">${escapeHtml(notice.summary)}</p>
        ${notice.sections
          .map(
            (s) => `
          <article class="section-block">
            <h2>${escapeHtml(s.heading)}</h2>
            <p>${escapeHtml(s.body)}</p>
          </article>`,
          )
          .join('')}
        <div class="contact-box">
          <h3>${escapeHtml(l.grievanceHeading)}</h3>
          <p><strong>${escapeHtml(privacyNotice.grievanceContact.name)}</strong> · <a href="mailto:${escapeHtml(privacyNotice.grievanceContact.email)}">${escapeHtml(privacyNotice.grievanceContact.email)}</a></p>
          <p class="muted">${escapeHtml(l.slaText)}</p>
        </div>
      </section>`
    : '';

  const termsHtml = showTerms
    ? `<section id="terms" class="card">
        <h1>${escapeHtml(terms.title)}</h1>
        <p class="lead">${escapeHtml(terms.subtitle)}</p>
        ${terms.sections
          .map(
            (s) => `
          <article class="section-block">
            <h2>${escapeHtml(s.heading)}</h2>
            <p>${escapeHtml(s.body)}</p>
          </article>`,
          )
          .join('')}
      </section>`
    : '';

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(titleText)}</title>
  <style>
    :root {
      --bg: ${color.background};
      --surface: ${color.surface};
      --surface-muted: ${color.surfaceMuted};
      --border: ${color.border};
      --ink: ${color.ink};
      --ink-muted: ${color.inkMuted};
      --primary: ${color.primary};
      --primary-soft: ${color.primarySoft};
      --todo-soft: ${color.todoSoft};
      --on-todo: ${color.onTodo};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Noto Sans', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif;
      line-height: 1.6;
      font-size: 16px;
    }
    header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .bar {
      max-width: 860px;
      margin: 0 auto;
      padding: 14px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand {
      font-weight: 700;
      font-size: 18px;
      color: var(--primary);
      text-decoration: none;
    }
    nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
      font-size: 14px;
    }
    nav a {
      color: var(--ink);
      text-decoration: none;
      font-weight: 500;
    }
    nav a:hover { color: var(--primary); text-decoration: underline; }
    .lang-btn {
      padding: 6px 12px;
      border-radius: ${radius.pill}px;
      background: var(--primary-soft);
      color: var(--primary);
      font-weight: 600;
    }
    main {
      max-width: 860px;
      margin: 24px auto 48px;
      padding: 0 20px;
      display: grid;
      gap: 20px;
    }
    .banner {
      background: var(--todo-soft);
      color: var(--on-todo);
      border: 1px solid var(--border);
      border-radius: ${radius.md}px;
      padding: 12px 16px;
      font-size: 14px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: ${radius.card}px;
      padding: 24px;
      box-shadow: ${cssShadow.card};
    }
    .pill {
      display: inline-block;
      background: var(--primary-soft);
      color: var(--primary);
      border-radius: ${radius.pill}px;
      padding: 4px 12px;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 10px;
    }
    h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.3; }
    h2 { margin: 18px 0 6px; font-size: 17px; color: var(--primary); }
    h3 { margin: 0 0 6px; font-size: 15px; }
    .lead { color: var(--ink-muted); margin: 0 0 16px; }
    .section-block p { margin: 0; }
    .contact-box {
      margin-top: 20px;
      padding: 14px 16px;
      border-radius: ${radius.md}px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
      font-size: 14px;
    }
    .muted { color: var(--ink-muted); margin: 6px 0 0; }
    footer {
      max-width: 860px;
      margin: 0 auto 32px;
      padding: 0 20px;
      color: var(--ink-muted);
      font-size: 13px;
    }
  </style>
</head>
<body>
  <header>
    <div class="bar">
      <a class="brand" href="/">${escapeHtml(l.brand)}</a>
      <nav>
        <a href="${lang === 'hi' ? '/hi/' : '/'}">${escapeHtml(l.navAll)}</a>
        <a href="/privacy/">${escapeHtml(l.navPrivacy)}</a>
        <a href="/terms/">${escapeHtml(l.navTerms)}</a>
        <a class="lang-btn" href="${l.switchLangHref}">${escapeHtml(l.switchLangLabel)}</a>
      </nav>
    </div>
  </header>
  <main>
    <div class="banner">${escapeHtml(l.reviewBanner)}</div>
    ${privacyHtml}
    ${termsHtml}
  </main>
  <footer>
    ${escapeHtml(l.brand)} · DPDP Act 2023 &amp; Rules 2025 · ${escapeHtml(NOTICE_VERSION)}
  </footer>
</body>
</html>
`;
}
