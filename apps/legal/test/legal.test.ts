import { describe, expect, it } from 'vitest';
import { NOTICE_VERSION, privacyNotice } from '@anvaddya/content';
import { color } from '@anvaddya/tokens';
import { renderLegalPage } from '../src/render';

describe('C8 legal static site', () => {
  it('renders English privacy notice (v1) and terms using @anvaddya/content and @anvaddya/tokens', () => {
    const html = renderLegalPage('en', 'all');
    expect(html).toContain(NOTICE_VERSION);
    expect(html).toContain(privacyNotice.en.title);
    expect(html).toContain('asia-south1');
    expect(html).toContain('Resend');
    expect(html).toContain('Data Protection Board of India');
    expect(html).toContain('Terms of Use');
    expect(html).toContain(color.background);
    expect(html).toContain(color.primary);
  });

  it('renders Hindi privacy notice and terms cleanly', () => {
    const html = renderLegalPage('hi', 'all');
    expect(html).toContain('<html lang="hi">');
    expect(html).toContain(privacyNotice.hi.title);
    expect(html).toContain('उपयोग की शर्तें');
  });

  it('supports dedicated privacy and terms views', () => {
    const privacyOnly = renderLegalPage('en', 'privacy');
    expect(privacyOnly).toContain('id="privacy"');
    expect(privacyOnly).not.toContain('id="terms"');

    const termsOnly = renderLegalPage('en', 'terms');
    expect(termsOnly).toContain('id="terms"');
    expect(termsOnly).not.toContain('id="privacy"');
  });
});
