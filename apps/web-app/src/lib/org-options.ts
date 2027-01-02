// UI option lists for the create-org form's selectors (legal entity, country,
// region). These are a UI convenience that curates what the person can pick; they
// are NOT a domain constraint. The domain validates shape only (country = ISO-3166
// alpha-2; legal entity / region = bounded text), so this list can grow without a
// code change elsewhere (repo ADR-0021). Starter set — extend as needed.

export interface Option {
  readonly value: string;
  readonly label: string;
}

// Legal entity kinds a nonprofit or the orgs it works with commonly are. Stored as
// the label text (bounded ≤ 80 chars in the domain). "Other" lets anyone through.
export const LEGAL_ENTITIES: readonly Option[] = [
  { value: "501(c)(3) public charity", label: "501(c)(3) public charity" },
  { value: "501(c)(3) private foundation", label: "501(c)(3) private foundation" },
  { value: "501(c)(4) social welfare", label: "501(c)(4) social welfare" },
  { value: "501(c)(6) business league", label: "501(c)(6) business league" },
  { value: "Other nonprofit", label: "Other nonprofit" },
  { value: "Fiscally sponsored project", label: "Fiscally sponsored project" },
  { value: "For-profit company", label: "For-profit company" },
  { value: "Benefit corporation (B-Corp)", label: "Benefit corporation (B-Corp)" },
  { value: "Government or public agency", label: "Government or public agency" },
  { value: "Other", label: "Other" },
];

// A curated set of ISO-3166-1 alpha-2 countries (value = the code the domain stores).
// Starter list of the most common; the domain accepts any two-letter code, so this
// grows freely. Sorted by label for the dropdown.
export const COUNTRIES: readonly Option[] = [
  { value: "US", label: "United States" },
  { value: "CA", label: "Canada" },
  { value: "GB", label: "United Kingdom" },
  { value: "AU", label: "Australia" },
  { value: "NZ", label: "New Zealand" },
  { value: "IE", label: "Ireland" },
  { value: "IN", label: "India" },
  { value: "ZA", label: "South Africa" },
  { value: "KE", label: "Kenya" },
  { value: "NG", label: "Nigeria" },
  { value: "GH", label: "Ghana" },
  { value: "MX", label: "Mexico" },
  { value: "BR", label: "Brazil" },
  { value: "AR", label: "Argentina" },
  { value: "DE", label: "Germany" },
  { value: "FR", label: "France" },
  { value: "ES", label: "Spain" },
  { value: "IT", label: "Italy" },
  { value: "NL", label: "Netherlands" },
  { value: "SE", label: "Sweden" },
  { value: "NO", label: "Norway" },
  { value: "DK", label: "Denmark" },
  { value: "FI", label: "Finland" },
  { value: "CH", label: "Switzerland" },
  { value: "AT", label: "Austria" },
  { value: "BE", label: "Belgium" },
  { value: "PT", label: "Portugal" },
  { value: "PL", label: "Poland" },
  { value: "JP", label: "Japan" },
  { value: "KR", label: "South Korea" },
  { value: "SG", label: "Singapore" },
  { value: "PH", label: "Philippines" },
  { value: "ID", label: "Indonesia" },
  { value: "MY", label: "Malaysia" },
  { value: "TH", label: "Thailand" },
  { value: "AE", label: "United Arab Emirates" },
  { value: "IL", label: "Israel" },
  { value: "EG", label: "Egypt" },
  { value: "CO", label: "Colombia" },
  { value: "CL", label: "Chile" },
];

// US states + DC, for when the chosen country is the United States. value = label
// (stored as bounded text). Other countries leave region as free text / unset in
// this starter build.
export const US_STATES: readonly Option[] = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado",
  "Connecticut", "Delaware", "District of Columbia", "Florida", "Georgia",
  "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky",
  "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota",
  "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire",
  "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota",
  "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina",
  "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia",
  "Washington", "West Virginia", "Wisconsin", "Wyoming",
].map((s) => ({ value: s, label: s }));
