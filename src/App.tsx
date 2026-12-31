import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { loadCompanies } from './lib/companies';
import { getHighlightedRanges, searchCompanies } from './lib/search';
import { COMPANY_STATUSES, type Company, type CompanyMatch, type CompanyStatus } from './types';

const PAGE_SIZE = 25;

function App() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<CompanyStatus | ''>('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    setLoadError('');

    loadCompanies()
      .then((loadedCompanies) => {
        if (!cancelled) {
          setCompanies(loadedCompanies);
          setLoadState('ready');
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : 'The company list could not be loaded.');
          setLoadState('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  const results = useMemo(
    () => searchCompanies(companies, query, { state: stateFilter, status: statusFilter }),
    [companies, query, stateFilter, statusFilter],
  );
  const hasFilters = Boolean(stateFilter || statusFilter);
  const hasSearch = Boolean(query.trim() || hasFilters);
  const visibleResults = results.slice(0, visibleCount);
  const states = useMemo(
    () => Array.from(new Set(companies.map(({ state }) => state))).sort((left, right) => left.localeCompare(right)),
    [companies],
  );

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVisibleCount(PAGE_SIZE);
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    setVisibleCount(PAGE_SIZE);
  }

  function clearFilters() {
    setStateFilter('');
    setStatusFilter('');
    setVisibleCount(PAGE_SIZE);
  }

  return (
    <div className="page-shell min-h-screen">
      <main className="mx-auto flex w-full max-w-[850px] flex-col px-4 pb-12 pt-5 sm:px-6">
        <header className="page-header">
          <h1 aria-label="fileIT">
            <span className="wordmark-file">file</span><span className="wordmark-it">IT</span>
          </h1>
          <p className="hero-tagline">Find the right company.</p>
          <p className="subtitle">Search by name, old name or company number.</p>
        </header>

        <div className="search-content">
        <section className="search-card" aria-label="Company search">
          <form className="search-form" role="search" onSubmit={handleSearch}>
            <div className="search-input-wrap">
              <label className="sr-only" htmlFor="company-search">
                Company name, old name or number
              </label>
              <SearchIcon />
              <input
                id="company-search"
                type="search"
                value={query}
                onChange={(event) => handleQueryChange(event.target.value)}
                placeholder="Company name, old name or number"
                autoComplete="off"
                spellCheck="false"
                aria-describedby="search-hint"
              />
              {query && (
                <button
                  className="clear-search"
                  type="button"
                  onClick={() => handleQueryChange('')}
                  aria-label="Clear search"
                >
                  <CloseIcon />
                </button>
              )}
            </div>
            <button className="search-button" type="submit">Search</button>
          </form>
          <div className="filter-strip">
            <div className="filter-fields">
              <FilterDropdown
                id="state-filter"
                label="State"
                value={stateFilter}
                options={[
                  { value: '', label: 'All states' },
                  ...states.map((state) => ({ value: state, label: state })),
                ]}
                onChange={(value) => {
                  setStateFilter(value);
                  setVisibleCount(PAGE_SIZE);
                }}
                disabled={loadState !== 'ready'}
              />
              <FilterDropdown
                id="status-filter"
                label="Status"
                value={statusFilter}
                options={[
                  { value: '', label: 'All statuses' },
                  ...COMPANY_STATUSES.map((status) => ({ value: status, label: status })),
                ]}
                onChange={(value) => {
                  setStatusFilter(value as CompanyStatus | '');
                  setVisibleCount(PAGE_SIZE);
                }}
                disabled={loadState !== 'ready'}
              />
            </div>
            {hasFilters && (
              <button className="clear-filters" type="button" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </section>
        <p className="sr-only" id="search-hint">
          Search by current company name, former name, or the beginning or full company number.
        </p>

        <section className="results-panel" aria-label="Company search results" aria-live="polite">
          {loadState === 'loading' && <LoadingState />}
          {loadState === 'error' && (
            <div className="state-message error-message" role="alert">
              <div className="state-icon error-icon"><WarningIcon /></div>
              <h2>We couldn’t load the company list</h2>
              <p>{loadError || 'Check your connection and try again.'}</p>
              <button className="secondary-button" type="button" onClick={() => setRetryCount((count) => count + 1)}>
                Retry
              </button>
            </div>
          )}
          {loadState === 'ready' && !hasSearch && <InitialState />}
          {loadState === 'ready' && hasSearch && (
            results.length > 0 ? (
              <>
                <div className="results-heading">
                  <h2>{results.length.toLocaleString('en-IN')} {results.length === 1 ? 'company' : 'companies'} found</h2>
                  {results.length > PAGE_SIZE && (
                    <p>Showing {visibleResults.length.toLocaleString('en-IN')} of {results.length.toLocaleString('en-IN')}</p>
                  )}
                </div>
                <div className="result-list" role="list">
                  {visibleResults.map((result) => (
                    <CompanyResult key={result.company.company_number} result={result} query={query} />
                  ))}
                </div>
                {results.length > visibleResults.length && (
                  <button
                    className="load-more-button"
                    type="button"
                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                  >
                    Show more companies
                  </button>
                )}
              </>
            ) : (
              <NoResults />
            )
          )}
        </section>

        <a className="download-link" href="/companies.csv" download="companies.csv">
          <DownloadIcon />
          Download company list (CSV)
        </a>
        </div>
      </main>
    </div>
  );
}

interface FilterDropdownProps {
  id: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  disabled: boolean;
}

function FilterDropdown({ id, label, value, options, onChange, disabled }: FilterDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedOption = options.find((option) => option.value === value) ?? options[0];
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      optionRefs.current[activeIndex]?.focus();
    }
  }, [isOpen, activeIndex]);

  function openMenu() {
    if (!disabled) {
      setActiveIndex(selectedIndex);
      setIsOpen(true);
    }
  }

  function closeMenu(restoreFocus = false) {
    setIsOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function focusOption(index: number) {
    const nextIndex = Math.max(0, Math.min(index, options.length - 1));
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu();
    }
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOption(index + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOption(options.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu(true);
    }
  }

  return (
    <div
      className="filter-field"
      ref={rootRef}
      onBlur={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          closeMenu();
        }
      }}
    >
      <span className="filter-label" id={`${id}-label`}>{label}</span>
      <button
        aria-label={`${label}: ${selectedOption.label}`}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={`${id}-listbox`}
        className="filter-trigger"
        disabled={disabled}
        id={id}
        onClick={() => (isOpen ? closeMenu() : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        ref={triggerRef}
        type="button"
      >
        <span className="filter-value">{selectedOption.label}</span>
        <ChevronDownIcon />
      </button>
      {isOpen && (
        <div
          aria-labelledby={`${id}-label`}
          className="filter-menu"
          id={`${id}-listbox`}
          role="listbox"
        >
          {options.map((option, index) => (
            <button
              aria-selected={option.value === value}
              className={`filter-option${option.value === value ? ' is-selected' : ''}`}
              data-option-index={index}
              key={option.value || 'all'}
              onClick={() => {
                onChange(option.value);
                closeMenu(true);
              }}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
              ref={(element) => {
                optionRefs.current[index] = element;
              }}
              role="option"
              tabIndex={-1}
              type="button"
            >
              <span>{option.label}</span>
              {option.value === value && <CheckIcon />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CompanyResult({ result, query }: { result: CompanyMatch; query: string }) {
  const { company, matchedOnOldName } = result;
  const companyType = company.company_number.includes('PTC')
    ? 'Private company'
    : company.company_number.includes('PLC')
      ? 'Public company'
      : 'Company';

  return (
    <article className="result-item" role="listitem">
      <div className="company-icon"><BuildingIcon /></div>
      <div className="company-copy">
        <h3>
          {matchedOnOldName
            ? company.name
            : <HighlightedText text={company.name} query={query} />}
        </h3>
        {matchedOnOldName && (
          <p className="former-name">
            Formerly: <HighlightedText text={company.old_name} query={query} />
          </p>
        )}
        <p className="company-meta">
          <span>{company.company_number}</span>
          <span>{companyType}</span>
          <span>{company.state}</span>
          <span>Incorporated {formatDate(company.incorporated)}</span>
          <span>{companyAge(company.incorporated)}</span>
          <span>Paid-up capital {formatCapital(company.paid_up_capital_inr)}</span>
        </p>
      </div>
      <span className={`status-badge status-${statusClass(company.status)}`}>{company.status}</span>
    </article>
  );
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const ranges = getHighlightedRanges(text, query);
  if (ranges.length === 0) {
    return text;
  }

  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start < cursor) {
      continue;
    }
    if (start > cursor) {
      pieces.push(text.slice(cursor, start));
    }
    pieces.push(<mark key={`${start}-${end}`}>{text.slice(start, end)}</mark>);
    cursor = end;
  }
  pieces.push(text.slice(cursor));
  return pieces;
}

function InitialState() {
  return (
    <div className="state-message initial-message">
      <div className="state-icon initial-icon"><SearchIcon /></div>
      <h2>Search the company register</h2>
      <p>Try a current name, former name, or company number (e.g., Chandika Textile).</p>
    </div>
  );
}

function NoResults() {
  return (
    <div className="state-message no-results">
      <div className="state-icon no-results-icon"><SearchIcon /></div>
      <h2>No matching companies</h2>
      <p>Check the spelling, try a former name or company number, or clear your filters and search again.</p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="loading-state" role="status" aria-label="Loading company list">
      <p className="loading-label">Loading company list…</p>
      {Array.from({ length: 4 }, (_, index) => (
        <div className="skeleton-row" key={index}>
          <span className="skeleton-icon" />
          <span className="skeleton-copy">
            <span className="skeleton-line skeleton-name" />
            <span className="skeleton-line skeleton-meta" />
          </span>
        </div>
      ))}
    </div>
  );
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function companyAge(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  const today = new Date();
  let years = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) {
    years -= 1;
  }
  return years < 1 ? 'Less than 1 year' : `${years} ${years === 1 ? 'year' : 'years'}`;
}

function formatCapital(value: number): string {
  const amountInCrore = value / 10_000_000;
  if (amountInCrore >= 1) {
    return `₹${amountInCrore.toLocaleString('en-IN', { maximumFractionDigits: 2 })} crore`;
  }
  const amountInLakh = value / 100_000;
  return `₹${amountInLakh.toLocaleString('en-IN', { maximumFractionDigits: 2 })} lakh`;
}

function statusClass(status: CompanyStatus): string {
  switch (status) {
    case 'Active':
      return 'active';
    case 'Strike Off':
      return 'strike-off';
    case 'Under Liquidation':
      return 'liquidation';
    case 'Amalgamated':
      return 'amalgamated';
  }
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4.2 4.2" />
    </svg>
  );
}

function BuildingIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M4.5 20V5.5L14 3v17M14 8h5.5v12M2.5 20h19" />
      <path d="M7.5 8h3M7.5 11.5h3M7.5 15h3M16.5 11h1M16.5 14.5h1" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  );
}

function WarningIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M12 3.5 22 21H2L12 3.5Z" />
      <path d="M12 9v5M12 17.5h.01" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17.5V21h16v-3.5" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="m5.5 7.5 4.5 4.5 4.5-4.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

export default App;
