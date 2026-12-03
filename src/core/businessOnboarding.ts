// LOOMA PAY — Business Account Onboarding Schema & Validation
// Pure validation & normalization for Business Account onboarding and profile metadata.
// Note: Annual revenue and employee count are strictly business-profile metadata,
// never payment amounts, account balances, or transaction limits.

export const BUSINESS_INDUSTRY_OPTIONS = [
  'Retail & Commerce',
  'Software & SaaS',
  'Food & Hospitality',
  'Professional Services',
  'Logistics & Trade',
] as const;

export type BusinessIndustryOption = (typeof BUSINESS_INDUSTRY_OPTIONS)[number];

export const BUSINESS_ANNUAL_REVENUE_OPTIONS = [
  'Not generating revenue yet',
  'Below $10,000',
  '$10,000–$49,999',
  '$50,000–$99,999',
  '$100,000–$499,999',
  '$500,000–$999,999',
  '$1 million–$4.9 million',
  '$5 million or more',
] as const;

export type BusinessAnnualRevenueOption = (typeof BUSINESS_ANNUAL_REVENUE_OPTIONS)[number];

export const BUSINESS_EMPLOYEE_COUNT_OPTIONS = [
  'Just me',
  '2–5',
  '6–10',
  '11–50',
  '51–200',
  '201–500',
  '501+',
] as const;

export type BusinessEmployeeCountOption = (typeof BUSINESS_EMPLOYEE_COUNT_OPTIONS)[number];

export const BUSINESS_SOCIAL_PLATFORMS = [
  'Facebook',
  'Instagram',
  'LinkedIn',
  'TikTok',
  'X',
] as const;

export type BusinessSocialPlatform = (typeof BUSINESS_SOCIAL_PLATFORMS)[number];

export interface BusinessSocialLink {
  platform: BusinessSocialPlatform;
  url: string;
}

export interface BusinessOnboardingInput {
  businessName?: unknown;
  industry?: unknown;
  annualRevenue?: unknown;
  employeeCount?: unknown;
  websiteUrl?: unknown;
  socialLinks?: unknown;
}

export interface ValidatedBusinessOnboardingData {
  businessName: string;
  industry: BusinessIndustryOption;
  annualRevenue: BusinessAnnualRevenueOption;
  employeeCount: BusinessEmployeeCountOption;
  websiteUrl?: string;
  socialLinks: BusinessSocialLink[];
}

const INDUSTRY_SET = new Set<string>(BUSINESS_INDUSTRY_OPTIONS);
const SOCIAL_PLATFORM_MAP = new Map<string, BusinessSocialPlatform>(
  BUSINESS_SOCIAL_PLATFORMS.map((p) => [p.toLowerCase(), p])
);

function normalizeDashCanonical<T extends readonly string[]>(raw: string, options: T): T[number] | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const canonicalize = (val: string) => val.replace(/[\u2012\u2013\u2014\u2015-]/g, '–').toLowerCase();
  const target = canonicalize(trimmed);
  for (const option of options) {
    if (canonicalize(option) === target) {
      return option;
    }
  }
  return null;
}

export function validateAndNormalizeWebsiteUrl(rawUrl: unknown, fieldLabel = 'Website URL'): string | undefined {
  if (rawUrl === undefined || rawUrl === null) return undefined;
  if (typeof rawUrl !== 'string') {
    throw new Error(`${fieldLabel} must be a valid URL string.`);
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  const withProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : trimmed.includes(':')
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error(`Please enter a valid ${fieldLabel} (e.g. https://yourbusiness.com).`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${fieldLabel} must use http:// or https://.`);
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
    throw new Error(`Please enter a valid ${fieldLabel} with a domain name (e.g. https://yourbusiness.com).`);
  }

  return parsed.toString();
}

export function validateAndNormalizeSocialLinks(rawLinks: unknown): BusinessSocialLink[] {
  if (rawLinks === undefined || rawLinks === null) return [];
  if (!Array.isArray(rawLinks)) {
    throw new Error('Social media links must be provided as a list.');
  }

  const normalized: BusinessSocialLink[] = [];
  const seen = new Set<string>();

  for (const item of rawLinks) {
    if (!item || typeof item !== 'object') {
      throw new Error('Each social media link must include a platform and URL.');
    }
    const record = item as { platform?: unknown; url?: unknown };
    const rawUrl = typeof record.url === 'string' ? record.url.trim() : '';
    const rawPlatform = typeof record.platform === 'string' ? record.platform.trim() : '';

    // Ignore completely empty rows where the user has not typed a link
    if (!rawUrl) {
      continue;
    }

    const matchedPlatform = SOCIAL_PLATFORM_MAP.get(rawPlatform.toLowerCase());
    if (!matchedPlatform) {
      throw new Error(
        `Unsupported social media platform "${rawPlatform}". Allowed platforms: ${BUSINESS_SOCIAL_PLATFORMS.join(', ')}.`
      );
    }

    const validatedUrl = validateAndNormalizeWebsiteUrl(rawUrl, `${matchedPlatform} link`);
    if (!validatedUrl) {
      continue;
    }

    const dedupeKey = `${matchedPlatform}:${validatedUrl.toLowerCase()}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      normalized.push({
        platform: matchedPlatform,
        url: validatedUrl,
      });
    }
  }

  return normalized;
}

export function validateBusinessOnboardingInput(
  input: BusinessOnboardingInput
): ValidatedBusinessOnboardingData {
  const businessName = typeof input.businessName === 'string' ? input.businessName.trim() : '';
  if (businessName.length < 2) {
    throw new Error('Please enter your business name (minimum 2 characters).');
  }

  const rawIndustry = typeof input.industry === 'string' ? input.industry.trim() : '';
  if (!rawIndustry || !INDUSTRY_SET.has(rawIndustry)) {
    throw new Error(
      `Please select a valid business industry (${BUSINESS_INDUSTRY_OPTIONS.join(', ')}).`
    );
  }
  const industry = rawIndustry as BusinessIndustryOption;

  const rawRevenue = typeof input.annualRevenue === 'string' ? input.annualRevenue : '';
  const annualRevenue = normalizeDashCanonical(rawRevenue, BUSINESS_ANNUAL_REVENUE_OPTIONS);
  if (!annualRevenue) {
    throw new Error('Please select how much your business earns annually.');
  }

  const rawEmployees = typeof input.employeeCount === 'string' ? input.employeeCount : '';
  const employeeCount = normalizeDashCanonical(rawEmployees, BUSINESS_EMPLOYEE_COUNT_OPTIONS);
  if (!employeeCount) {
    throw new Error('Please select the number of employees in your business.');
  }

  const websiteUrl = validateAndNormalizeWebsiteUrl(input.websiteUrl, 'Website URL');
  const socialLinks = validateAndNormalizeSocialLinks(input.socialLinks);

  return {
    businessName,
    industry,
    annualRevenue,
    employeeCount,
    ...(websiteUrl ? { websiteUrl } : {}),
    socialLinks,
  };
}
