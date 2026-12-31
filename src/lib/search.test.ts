import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCompaniesCsv } from './companies';
import { searchCompanies } from './search';

const csv = readFileSync(new URL('../../public/companies.csv', import.meta.url), 'utf8');
const companies = parseCompaniesCsv(csv);

describe('company search using the supplied company list', () => {
  it('finds partial current names', () => {
    const matches = searchCompanies(companies, 'Chandika Textile');

    expect(matches.some(({ company }) => company.name.startsWith('Chandika Textiles'))).toBe(true);
  });

  it('finds a small spelling mistake without unrelated matches', () => {
    const matches = searchCompanies(companies, 'Chandika Textlies');

    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].company.name).toContain('Chandika Textiles');
    expect(matches[0].matchType).toBe('similar');
  });

  it('finds former names and marks why the current company appeared', () => {
    const matches = searchCompanies(companies, 'Everline Foods');

    expect(matches[0].company.name).toBe('Quillon Agro India Private Limited');
    expect(matches[0].company.old_name).toBe('Everline Foods Pvt Ltd');
    expect(matches[0].matchedOnOldName).toBe(true);
  });

  it('puts an exact company number first and does not fuzzily correct numbers', () => {
    const matches = searchCompanies(companies, 'U91543WB1991PTC100411');
    const prefixMatches = searchCompanies(companies, 'U91543WB');

    expect(matches).toHaveLength(1);
    expect(matches[0].company.company_number).toBe('U91543WB1991PTC100411');
    expect(matches[0].matchType).toBe('company-number-exact');
    expect(prefixMatches[0].company.company_number).toBe('U91543WB1991PTC100411');
    expect(searchCompanies(companies, 'U91543WX').some(({ company }) =>
      company.company_number === 'U91543WB1991PTC100411',
    )).toBe(false);
  });

  it('ranks current Aarohan Foods names before companies matched through an old name', () => {
    const matches = searchCompanies(companies, 'Aarohan Foods');
    const firstOldNameMatch = matches.findIndex(({ matchedOnOldName }) => matchedOnOldName);

    expect(matches.length).toBeGreaterThan(1);
    expect(firstOldNameMatch).toBeGreaterThan(0);
    expect(matches.slice(0, firstOldNameMatch).every(({ matchedOnOldName }) => !matchedOnOldName)).toBe(true);
  });

  it('returns no unrelated rows for a non-matching query', () => {
    expect(searchCompanies(companies, 'zzzzqqq')).toHaveLength(0);
  });

  it('handles 300-character input without throwing or returning unrelated rows', () => {
    expect(() => searchCompanies(companies, 'z'.repeat(300))).not.toThrow();
    expect(searchCompanies(companies, 'z'.repeat(300))).toHaveLength(0);
  });

  it('normalizes punctuation, spacing, and Pvt Ltd for exact matches', () => {
    const matches = searchCompanies(companies, '  Chandika.Textiles   Pvt. Ltd. ');

    expect(matches[0].company.name).toBe('Chandika Textiles Private Limited');
    expect(matches[0].matchType).toBe('name-exact');
  });

  it('combines state and status filters with a name search', () => {
    const matches = searchCompanies(companies, 'Chandika Textile', {
      state: 'Uttar Pradesh',
      status: 'Strike Off',
    });

    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every(({ company }) =>
      company.state === 'Uttar Pradesh' && company.status === 'Strike Off',
    )).toBe(true);
  });
});
