/**
 * Central branding configuration for the Rewati inventory platform.
 *
 * Every client-facing name, address and logo used across the UI, print
 * reports, purchase orders and exports is read from here. Override any
 * value through the matching VITE_BRAND_* variable in frontend/.env.
 */
const env = import.meta.env;

const pick = (value, fallback) => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed || fallback;
};

const name = pick(env.VITE_BRAND_NAME, 'Rewati');

export const BRAND = Object.freeze({
  /** Short product / company name shown in headers, titles and sidebars. */
  name,
  /** Registered company name printed on purchase orders. */
  legalName: pick(env.VITE_BRAND_LEGAL_NAME, `${name} Pvt. Ltd.`),
  /** Name printed on report letterheads (reel & sheet inventory reports). */
  reportName: pick(env.VITE_BRAND_REPORT_NAME, name),
  /** Short location line printed under the company name. */
  location: pick(env.VITE_BRAND_LOCATION, ''),
  /** Two-letter monogram used where no logo image fits. */
  initials: pick(env.VITE_BRAND_INITIALS, name.slice(0, 2).toUpperCase()),
  /** Logo image served from frontend/public. */
  logo: pick(env.VITE_BRAND_LOGO, '/rewati-logo.svg'),
  /** Tagline used on the login and module selector screens. */
  tagline: pick(env.VITE_BRAND_TAGLINE, 'Inventory Portal'),
  /** Example domain used in form placeholders. */
  emailDomain: pick(env.VITE_BRAND_EMAIL_DOMAIN, 'example.com'),
  /** Prefix for exported file names, e.g. Rewati_Reels_Inventory_2026-01-01.xlsx */
  filePrefix: pick(env.VITE_BRAND_FILE_PREFIX, name.replace(/[^A-Za-z0-9]+/g, '_')),
});

/** "Rewati | Page" style document title helper. */
export const pageTitle = (title) => (title ? `${BRAND.name} | ${title}` : BRAND.name);

/** "Name • Location" line used under letterheads (omits location if empty). */
export const brandWithLocation = (separator = ' • ') =>
  BRAND.location ? `${BRAND.reportName}${separator}${BRAND.location}` : BRAND.reportName;
