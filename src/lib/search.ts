import type { Company, CompanyMatch, SearchFilters } from '../types';

const MAX_FUZZY_QUERY_LENGTH = 100;
const MAX_TOTAL_EDIT_DISTANCE = 2;

interface RankedMatch extends CompanyMatch {
  rank: number;
  distance: number;
  sourceIndex: number;
}

interface Token {
  text: string;
  start: number;
  end: number;
}

interface TokenMatch {
  indexes: number[];
  distance: number;
}

export function searchCompanies(
  companies: Company[],
  query: string,
  filters: SearchFilters = {},
): CompanyMatch[] {
  const eligible = companies.filter((company) =>
    (!filters.state || company.state === filters.state)
    && (!filters.status || company.status === filters.status),
  );
  const trimmedQuery = query.trim();
  const hasFilters = Boolean(filters.state || filters.status);

  if (!trimmedQuery) {
    return hasFilters
      ? eligible.map((company, sourceIndex) => ({
        company,
        matchType: 'filter',
        matchedOnOldName: false,
        rank: 0,
        distance: 0,
        sourceIndex,
      }))
      : [];
  }

  if (/\d/.test(trimmedQuery)) {
    const normalizedNumber = normalizeCompanyNumber(trimmedQuery);
    if (!normalizedNumber) {
      return [];
    }

    return eligible
      .flatMap((company, sourceIndex): RankedMatch[] => {
        const companyNumber = normalizeCompanyNumber(company.company_number);
        if (companyNumber === normalizedNumber) {
          return [{
            company,
            matchType: 'company-number-exact',
            matchedOnOldName: false,
            rank: 0,
            distance: 0,
            sourceIndex,
          }];
        }
        if (companyNumber.startsWith(normalizedNumber)) {
          return [{
            company,
            matchType: 'company-number-prefix',
            matchedOnOldName: false,
            rank: 1,
            distance: 0,
            sourceIndex,
          }];
        }
        return [];
      })
      .sort(compareMatches)
      .map(({ company, matchType, matchedOnOldName }) => ({
        company,
        matchType,
        matchedOnOldName,
      }));
  }

  const normalizedQuery = normalizeName(trimmedQuery);
  if (!normalizedQuery) {
    return [];
  }

  const queryTokens = tokenize(trimmedQuery).map(({ text }) => normalizeNameToken(text));
  if (queryTokens.length === 0) {
    return [];
  }

  const allowFuzzy = normalizedQuery.length <= MAX_FUZZY_QUERY_LENGTH;
  return eligible
    .flatMap((company, sourceIndex): RankedMatch[] => {
      const currentName = normalizeName(company.name);
      if (currentName === normalizedQuery) {
        return [ranked(company, 'name-exact', false, 2, 0, sourceIndex)];
      }
      if (isOrderedTokenPrefix(company.name, queryTokens)) {
        return [ranked(company, 'name-prefix', false, 3, 0, sourceIndex)];
      }

      if (company.old_name) {
        const oldName = normalizeName(company.old_name);
        if (oldName === normalizedQuery || isOrderedTokenPrefix(company.old_name, queryTokens)) {
          return [ranked(company, 'old-name', true, 4, 0, sourceIndex)];
        }
      }

      if (!allowFuzzy) {
        return [];
      }

      const currentNameMatch = matchTokens(queryTokens, tokenize(company.name).map(({ text }) =>
        normalizeNameToken(text),
      ));
      if (currentNameMatch && currentNameMatch.distance > 0) {
        return [ranked(company, 'similar', false, 5, currentNameMatch.distance, sourceIndex)];
      }

      if (company.old_name) {
        const oldNameMatch = matchTokens(queryTokens, tokenize(company.old_name).map(({ text }) =>
          normalizeNameToken(text),
        ));
        if (oldNameMatch && oldNameMatch.distance > 0) {
          return [ranked(company, 'similar-old-name', true, 6, oldNameMatch.distance, sourceIndex)];
        }
      }

      return [];
    })
    .sort(compareMatches)
    .map(({ company, matchType, matchedOnOldName }) => ({
      company,
      matchType,
      matchedOnOldName,
    }));
}

export function getHighlightedRanges(name: string, query: string): Array<[number, number]> {
  if (!query.trim() || /\d/.test(query) || normalizeName(query).length > MAX_FUZZY_QUERY_LENGTH) {
    return [];
  }

  const queryTokens = tokenize(query).map(({ text }) => normalizeNameToken(text));
  const nameTokens = tokenize(name);
  const match = matchTokens(queryTokens, nameTokens.map(({ text }) => normalizeNameToken(text)));
  if (!match) {
    return [];
  }

  return match.indexes
    .map((index) => [nameTokens[index].start, nameTokens[index].end] as [number, number])
    .sort(([startA], [startB]) => startA - startB);
}

function ranked(
  company: Company,
  matchType: CompanyMatch['matchType'],
  matchedOnOldName: boolean,
  rank: number,
  distance: number,
  sourceIndex: number,
): RankedMatch {
  return { company, matchType, matchedOnOldName, rank, distance, sourceIndex };
}

function compareMatches(left: RankedMatch, right: RankedMatch): number {
  return left.rank - right.rank
    || left.distance - right.distance
    || left.company.name.localeCompare(right.company.name)
    || left.company.company_number.localeCompare(right.company.company_number)
    || left.sourceIndex - right.sourceIndex;
}

function normalizeCompanyNumber(value: string): string {
  return value.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function normalizeName(value: string): string {
  return tokenize(value)
    .map(({ text }) => normalizeNameToken(text))
    .filter(Boolean)
    .join(' ');
}

function normalizeNameToken(value: string): string {
  const normalized = value.toLowerCase();
  if (normalized === 'pvt') {
    return 'private';
  }
  if (normalized === 'ltd') {
    return 'limited';
  }
  return normalized;
}

function tokenize(value: string): Token[] {
  return Array.from(value.matchAll(/[\p{L}\p{N}]+/gu), (match) => ({
    text: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function isOrderedTokenPrefix(name: string, queryTokens: string[]): boolean {
  const nameTokens = tokenize(name).map(({ text }) => normalizeNameToken(text));
  if (queryTokens.length > nameTokens.length) {
    return false;
  }

  return queryTokens.every((queryToken, index) =>
    nameTokens[index].startsWith(queryToken),
  );
}

function matchTokens(queryTokens: string[], nameTokens: string[]): TokenMatch | null {
  if (queryTokens.length === 0 || queryTokens.length > nameTokens.length) {
    return null;
  }

  const indexes: number[] = [];
  let nextNameIndex = 0;
  let distance = 0;

  for (const queryToken of queryTokens) {
    let bestIndex = -1;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (let index = nextNameIndex; index < nameTokens.length; index += 1) {
      const nameToken = nameTokens[index];
      let tokenDistance: number;
      if (nameToken === queryToken || nameToken.startsWith(queryToken)) {
        tokenDistance = 0;
      } else if (queryToken.length >= 5) {
        tokenDistance = levenshteinDistance(queryToken, nameToken);
        const maxDistance = queryToken.length <= 7 ? 1 : 2;
        if (tokenDistance > maxDistance) {
          continue;
        }
      } else {
        continue;
      }

      if (tokenDistance < bestDistance) {
        bestDistance = tokenDistance;
        bestIndex = index;
      }
    }

    if (bestIndex < 0) {
      return null;
    }
    indexes.push(bestIndex);
    nextNameIndex = bestIndex + 1;
    distance += bestDistance;
    if (distance > MAX_TOTAL_EDIT_DISTANCE) {
      return null;
    }
  }

  return { indexes, distance };
}

function levenshteinDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  let current = new Array<number>(right.length + 1);

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    current[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + substitutionCost,
      );
    }
    [previous, current] = [current, previous];
  }

  return previous[right.length];
}
