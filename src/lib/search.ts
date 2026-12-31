import type { Company, CompanyMatch, SearchFilters } from '../types';

const MAX_FUZZY_QUERY_LENGTH = 100;
const IGNORED_NAME_WORDS = new Set(['private', 'pvt', 'limited', 'ltd', 'llp']);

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
  tokenDistances: number[];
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

  const queryTokens = getNameTokens(trimmedQuery);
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

      const currentNameMatch = matchTokens(queryTokens, getNameTokens(company.name));
      if (currentNameMatch) {
        return [ranked(company, 'similar', false, 5, currentNameMatch.distance, sourceIndex)];
      }

      if (company.old_name) {
        const oldNameMatch = matchTokens(queryTokens, getNameTokens(company.old_name));
        if (oldNameMatch) {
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

  const queryTokens = getNameTokens(query);
  const nameTokens = tokenize(name).filter(({ text }) => !isIgnoredNameWord(text));
  const match = matchTokens(queryTokens, nameTokens.map(({ text }) => normalizeNameToken(text)));
  if (!match) {
    return [];
  }

  return match.indexes
    .map((index, queryIndex) => {
      const nameToken = nameTokens[index];
      const matchedLength = match.tokenDistances[queryIndex] > 0
        ? nameToken.text.length
        : Math.min(queryTokens[queryIndex].length, nameToken.text.length);
      return [nameToken.start, nameToken.start + matchedLength] as [number, number];
    })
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
  return getNameTokens(value).join(' ');
}

function normalizeNameToken(value: string): string {
  return value.toLowerCase();
}

function isIgnoredNameWord(value: string): boolean {
  return IGNORED_NAME_WORDS.has(normalizeNameToken(value));
}

function getNameTokens(value: string): string[] {
  return tokenize(value)
    .map(({ text }) => normalizeNameToken(text))
    .filter((token) => !IGNORED_NAME_WORDS.has(token));
}

function tokenize(value: string): Token[] {
  return Array.from(value.matchAll(/[\p{L}\p{N}]+/gu), (match) => ({
    text: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function isOrderedTokenPrefix(name: string, queryTokens: string[]): boolean {
  const nameTokens = getNameTokens(name);
  if (queryTokens.length > nameTokens.length) {
    return false;
  }

  return queryTokens.every((queryToken, index) => nameTokens[index].startsWith(queryToken));
}

function matchTokens(queryTokens: string[], nameTokens: string[]): TokenMatch | null {
  if (queryTokens.length === 0 || queryTokens.length > nameTokens.length) {
    return null;
  }

  const candidates = queryTokens.map((queryToken) => {
    const maxDistance = maxDistanceForWordLength(queryToken.length);
    return nameTokens.flatMap((nameToken, nameIndex) => {
      if (nameToken.startsWith(queryToken)) {
        return [{ index: nameIndex, distance: 0 }];
      }

      const distance = damerauLevenshteinDistance(queryToken, nameToken);
      return distance <= maxDistance ? [{ index: nameIndex, distance }] : [];
    }).sort((left, right) => left.distance - right.distance || left.index - right.index);
  });

  if (candidates.some((matches) => matches.length === 0)) {
    return null;
  }

  const queryOrder = queryTokens
    .map((_, index) => index)
    .sort((left, right) => candidates[left].length - candidates[right].length || left - right);
  const indexes = new Array<number>(queryTokens.length).fill(-1);
  const tokenDistances = new Array<number>(queryTokens.length).fill(0);
  const bestIndexes = new Array<number>(queryTokens.length).fill(-1);
  const bestTokenDistances = new Array<number>(queryTokens.length).fill(0);
  let bestDistance = Number.POSITIVE_INFINITY;

  function assignNextWord(orderIndex: number, totalDistance: number, usedIndexes: Set<number>) {
    if (totalDistance >= bestDistance) {
      return;
    }
    if (orderIndex === queryOrder.length) {
      bestDistance = totalDistance;
      bestIndexes.splice(0, bestIndexes.length, ...indexes);
      bestTokenDistances.splice(0, bestTokenDistances.length, ...tokenDistances);
      return;
    }

    const queryIndex = queryOrder[orderIndex];
    for (const candidate of candidates[queryIndex]) {
      if (usedIndexes.has(candidate.index)) {
        continue;
      }

      indexes[queryIndex] = candidate.index;
      tokenDistances[queryIndex] = candidate.distance;
      usedIndexes.add(candidate.index);
      assignNextWord(orderIndex + 1, totalDistance + candidate.distance, usedIndexes);
      usedIndexes.delete(candidate.index);
    }
  }

  assignNextWord(0, 0, new Set());
  if (!Number.isFinite(bestDistance)) {
    return null;
  }

  return { indexes: bestIndexes, tokenDistances: bestTokenDistances, distance: bestDistance };
}

function maxDistanceForWordLength(length: number): number {
  if (length <= 3) {
    return 0;
  }
  return length <= 7 ? 1 : 2;
}

function damerauLevenshteinDistance(left: string, right: string): number {
  const leftCharacters = Array.from(left);
  const rightCharacters = Array.from(right);
  const sentinel = leftCharacters.length + rightCharacters.length;
  const matrix = Array.from(
    { length: leftCharacters.length + 2 },
    () => new Array<number>(rightCharacters.length + 2).fill(0),
  );

  matrix[0][0] = sentinel;
  for (let leftIndex = 0; leftIndex <= leftCharacters.length; leftIndex += 1) {
    matrix[leftIndex + 1][0] = sentinel;
    matrix[leftIndex + 1][1] = leftIndex;
  }
  for (let rightIndex = 0; rightIndex <= rightCharacters.length; rightIndex += 1) {
    matrix[0][rightIndex + 1] = sentinel;
    matrix[1][rightIndex + 1] = rightIndex;
  }

  const lastSeen = new Map<string, number>();
  for (let leftIndex = 1; leftIndex <= leftCharacters.length; leftIndex += 1) {
    let lastMatchingColumn = 0;
    for (let rightIndex = 1; rightIndex <= rightCharacters.length; rightIndex += 1) {
      const previousMatchingRow = lastSeen.get(rightCharacters[rightIndex - 1]) ?? 0;
      const previousMatchingColumn = lastMatchingColumn;
      const sameCharacter = leftCharacters[leftIndex - 1] === rightCharacters[rightIndex - 1];
      const substitutionCost = sameCharacter ? 0 : 1;
      if (sameCharacter) {
        lastMatchingColumn = rightIndex;
      }

      matrix[leftIndex + 1][rightIndex + 1] = Math.min(
        matrix[leftIndex][rightIndex] + substitutionCost,
        matrix[leftIndex + 1][rightIndex] + 1,
        matrix[leftIndex][rightIndex + 1] + 1,
        matrix[previousMatchingRow][previousMatchingColumn]
          + (leftIndex - previousMatchingRow - 1)
          + 1
          + (rightIndex - previousMatchingColumn - 1),
      );
    }
    lastSeen.set(leftCharacters[leftIndex - 1], leftIndex);
  }

  return matrix[leftCharacters.length + 1][rightCharacters.length + 1];
}
