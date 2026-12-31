import Papa from 'papaparse';
import { COMPANY_STATUSES, type Company, type CompanyStatus } from '../types';

const REQUIRED_COLUMNS = [
  'company_number',
  'name',
  'old_name',
  'state',
  'incorporated',
  'status',
  'paid_up_capital_inr',
] as const;

export function parseCompaniesCsv(csv: string): Company[] {
  const parsed = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.replace(/^\uFEFF/, '').trim(),
    transform: (value) => value.trim(),
  });

  if (parsed.errors.length > 0) {
    const firstError = parsed.errors[0];
    const rowNumber = typeof firstError.row === 'number' ? firstError.row + 2 : 'unknown';
    throw new Error(`Could not read the company list at row ${rowNumber}: ${firstError.message}`);
  }

  const missingColumns = REQUIRED_COLUMNS.filter((column) => !parsed.meta.fields?.includes(column));
  if (missingColumns.length > 0) {
    throw new Error(`The company list is missing required columns: ${missingColumns.join(', ')}.`);
  }

  const companies = parsed.data.map((row, index): Company => {
    const rowNumber = index + 2;
    const companyNumber = row.company_number ?? '';
    const name = row.name ?? '';
    const state = row.state ?? '';
    const incorporated = row.incorporated ?? '';
    const status = row.status as CompanyStatus | undefined;
    const paidUpCapital = Number(row.paid_up_capital_inr);

    if (!companyNumber || !name || !state || !isValidDate(incorporated)) {
      throw new Error(`The company list has missing or invalid required values at row ${rowNumber}.`);
    }
    if (!status || !COMPANY_STATUSES.includes(status)) {
      throw new Error(`The company list has an unsupported status at row ${rowNumber}.`);
    }
    if (!Number.isFinite(paidUpCapital) || paidUpCapital < 0) {
      throw new Error(`The company list has invalid paid-up capital at row ${rowNumber}.`);
    }

    return {
      company_number: companyNumber,
      name,
      old_name: row.old_name ?? '',
      state,
      incorporated,
      status,
      paid_up_capital_inr: paidUpCapital,
    };
  });

  if (companies.length === 0) {
    throw new Error('The company list contains no company records.');
  }

  return companies;
}

export async function loadCompanies(): Promise<Company[]> {
  const response = await fetch('/companies.csv');
  if (!response.ok) {
    throw new Error(`The company list could not be loaded (HTTP ${response.status}).`);
  }

  return parseCompaniesCsv(await response.text());
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}
