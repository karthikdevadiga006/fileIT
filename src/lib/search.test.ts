import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCompaniesCsv } from './companies';
import { getHighlightedRanges, searchCompanies } from './search';

const csv = readFileSync(new URL('../../public/companies.csv', import.meta.url), 'utf8');
const companies = parseCompaniesCsv(csv);

describe('company search using the supplied company list', () => {
  it('highlights only the matching prefix characters', () => {
    expect(getHighlightedRanges('Girnar Foods Private Limited', 'gi')).toEqual([[0, 2]]);
  });

  it('highlights the closest full word for a typo match', () => {
    expect(getHighlightedRanges('Chandika Textiles Private Limited', 'Chandika Textlies')).toEqual([
      [0, 8],
      [9, 17],
    ]);
  });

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

  it('matches incomplete prefixes in every word while typing', () => {
    const matches = searchCompanies(companies, 'chand text');

    expect(matches.some(({ company }) => company.name.includes('Chandika Textiles'))).toBe(true);
    expect(searchCompanies(companies, 'chand zzzz')).toHaveLength(0);
  });

  it.each([
    ['chandika textlies', 'Chandika Textiles'],
    ['chandka textiles', 'Chandika Textiles'],
    ['girnr chemicals', 'Girnar Chemicals'],
  ])('finds the expected current name for typo query "%s"', (query, expectedName) => {
    const matches = searchCompanies(companies, query);

    expect(matches.some(({ company }) => company.name.includes(expectedName))).toBe(true);
  });

  it('finds an old name when multiple query words contain typos', () => {
    const matches = searchCompanies(companies, 'everlin foods');

    expect(matches.some(({ company, matchedOnOldName }) =>
      company.name === 'Quillon Agro India Private Limited' && matchedOnOldName,
    )).toBe(true);
  });

  it('uses Damerau-Levenshtein distance for adjacent letter swaps', () => {
    const matches = searchCompanies(companies, 'everlin foosd');

    expect(matches.some(({ company, matchedOnOldName }) =>
      company.name === 'Quillon Agro India Private Limited' && matchedOnOldName,
    )).toBe(true);
  });

  it('does not return unrelated companies for a distant misspelling', () => {
    expect(searchCompanies(companies, 'zzzzqqq')).toHaveLength(0);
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
