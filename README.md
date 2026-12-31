# fileIT Company Register

A client-side company search page for finding Indian company records by current name, former name, or company number. The app loads its data from a CSV file in the browser; it does not require a backend or environment variables.

**Live site:** [fileIT Company Register](https://file-it-psi.vercel.app/)

## Features

- Search current company names, former names, and company numbers from one input.
- Match partial words as they are typed, including while multiple words are incomplete.
- Handle spelling mistakes with word-by-word Damerau-Levenshtein matching.
- Ignore punctuation, repeated whitespace, and common legal suffixes (`Private`, `Pvt`, `Limited`, `Ltd`, and `LLP`) for name searches.
- Match company numbers exactly or by prefix. Company numbers are not fuzzy-matched.
- Filter by state and status together with search.
- Show former names when results matched through a previous name.
- Show up to 25 results at a time, with a control to reveal more.
- Download the complete CSV list.
- Provide loading, retry-on-error, empty-search, and no-results states.
- Responsive layout and keyboard-accessible state and status menus.

## Technology

- React and TypeScript
- Vite
- Tailwind CSS 4 with project-specific CSS
- Papa Parse for CSV parsing
- Vitest for tests

## Requirements

- Node.js `^20.19.0` or `>=22.12.0` (required by the installed Vite version)
- npm

## Run locally

```sh
npm install
npm run dev
```

Vite prints the local development URL when the server starts.

## Project commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm test` | Run the Vitest search tests. |
| `npx tsc --noEmit` | Type-check the TypeScript project. |
| `npm run build` | Create a production build in `dist/`. |
| `npx vite preview` | Inspect a production build locally after running `npm run build`. |

## Company data

The app fetches `/companies.csv`, which Vite and Vercel serve from [`public/companies.csv`](public/companies.csv). Update this deployed copy when changing the company data. A matching source copy is also kept at [`companies.csv`](companies.csv); keep both copies synchronized when updating the list.

The CSV must have these columns:

| Column | Expected value |
| --- | --- |
| `company_number` | Company registration number. |
| `name` | Current registered company name. |
| `old_name` | Former name, or empty when there is none. |
| `state` | State or union territory name used by the state filter. |
| `incorporated` | Date in `YYYY-MM-DD` format. |
| `status` | One of `Active`, `Amalgamated`, `Strike Off`, or `Under Liquidation`. |
| `paid_up_capital_inr` | Non-negative numeric amount in Indian rupees. |

The current list contains 600 company records. The loader validates required columns and row values; malformed data is reported in the page's load-error state.

## Search behavior

1. Company-number queries containing digits use a separate number search. Punctuation is removed and letters are compared case-insensitively. Exact numbers rank before numbers beginning with the query; spelling correction is not applied.
2. Name queries are case-insensitive and normalized across punctuation and whitespace. Common legal suffix words are ignored.
3. Prefix matches are available for each word as the query is typed. Each query word must match a distinct word in a company name.
4. Typo matching compares each query word with current and former name words using Damerau-Levenshtein distance. The allowed distance is zero for words of 1–3 characters, one for 4–7 characters, and two for words of 8 or more characters.
5. Results retain the ranking order: exact company number, exact current name, current-name prefix, former-name match, close current-name spelling, then close former-name spelling. Company status does not affect ranking.

State and status filters are applied together with either kind of search. With filters but no text query, all companies matching those filters are shown.

## Deployment on Vercel

1. Import the repository into Vercel.
2. Select the Vite framework preset, or configure:
   - Build command: `npm run build`
   - Output directory: `dist`
3. Deploy. No server, API, or environment variables are required.

The CSV remains a static asset at `/companies.csv` in the deployment. A new deployment is needed after changing the data file.

## Source layout

```text
src/
  App.tsx             Page layout, results, filters, and interaction states
  lib/
    companies.ts      CSV loading, parsing, and validation
    search.ts         Search ranking, typo matching, and match highlighting
    search.test.ts    Search behavior tests using the supplied CSV
  styles.css          Tailwind import and responsive visual styles
  types.ts            Company and search result types
  main.tsx            React entry point and local font imports
public/
  companies.csv       CSV served to the browser
```
