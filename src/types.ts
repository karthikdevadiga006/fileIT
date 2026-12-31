export const COMPANY_STATUSES = [
  'Active',
  'Amalgamated',
  'Strike Off',
  'Under Liquidation',
] as const;

export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export interface Company {
  company_number: string;
  name: string;
  old_name: string;
  state: string;
  incorporated: string;
  status: CompanyStatus;
  paid_up_capital_inr: number;
}

export type MatchType =
  | 'company-number-exact'
  | 'company-number-prefix'
  | 'name-exact'
  | 'name-prefix'
  | 'old-name'
  | 'similar'
  | 'similar-old-name'
  | 'filter';

export interface CompanyMatch {
  company: Company;
  matchType: MatchType;
  matchedOnOldName: boolean;
}

export interface SearchFilters {
  state?: string;
  status?: CompanyStatus | '';
}
