import { safeImagePath, safeLink } from './adverts.service';

describe('advert links and poster paths', () => {
  it('accepts site sections, site pages and https addresses', () => {
    expect(safeLink('#training')).toBe('#training');
    expect(safeLink('/login.html?mode=signup')).toBe('/login.html?mode=signup');
    expect(safeLink('https://yojosolutions.com/careers')).toBe('https://yojosolutions.com/careers');
    expect(safeLink('  ')).toBe('');
  });
  it('refuses scripts, other schemes, protocol-relative and credentialed links', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'http://example.com', '//evil.example', 'https://u:p@example.com', '#a"onmouseover'])
      expect(() => safeLink(bad)).toThrow();
  });
  it('only serves shipped posters from assets/adverts', () => {
    expect(safeImagePath('assets/adverts/cyber-security-program.webp')).toBe(true);
    expect(safeImagePath('assets/adverts/../../.env')).toBe(false);
    expect(safeImagePath('https://evil.example/x.png')).toBe(false);
  });
});
