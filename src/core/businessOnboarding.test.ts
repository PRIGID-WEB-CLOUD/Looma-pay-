import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  BUSINESS_ANNUAL_REVENUE_OPTIONS,
  BUSINESS_EMPLOYEE_COUNT_OPTIONS,
  BUSINESS_INDUSTRY_OPTIONS,
  BUSINESS_SOCIAL_PLATFORMS,
  validateBusinessOnboardingInput,
} from './businessOnboarding';
import { LoomaPayPlatformService } from './platform';
import { createLoomaPayApp } from '../app';

test('validateBusinessOnboardingInput validates all required and optional business onboarding fields', () => {
  assert.equal(BUSINESS_INDUSTRY_OPTIONS.length, 5);
  assert.equal(BUSINESS_ANNUAL_REVENUE_OPTIONS.length, 8);
  assert.equal(BUSINESS_EMPLOYEE_COUNT_OPTIONS.length, 7);
  assert.deepEqual(BUSINESS_SOCIAL_PLATFORMS, [
    'Facebook',
    'Instagram',
    'LinkedIn',
    'TikTok',
    'X',
  ]);

  const valid = validateBusinessOnboardingInput({
    businessName: '  Kente Cloud Technologies  ',
    industry: 'Software & SaaS',
    annualRevenue: '$100,000-$499,999', // ASCII hyphen should canonicalize to en-dash
    employeeCount: '11-50',
    websiteUrl: 'kentecloud.io',
    socialLinks: [
      { platform: 'LinkedIn', url: 'https://linkedin.com/company/kentecloud' },
      { platform: 'X', url: 'https://x.com/kentecloud' },
      { platform: 'Instagram', url: '   ' }, // Empty optional row is ignored
    ],
  });

  assert.equal(valid.businessName, 'Kente Cloud Technologies');
  assert.equal(valid.industry, 'Software & SaaS');
  assert.equal(valid.annualRevenue, '$100,000–$499,999');
  assert.equal(valid.employeeCount, '11–50');
  assert.equal(valid.websiteUrl, 'https://kentecloud.io/');
  assert.equal(valid.socialLinks.length, 2);
  assert.deepEqual(valid.socialLinks, [
    { platform: 'LinkedIn', url: 'https://linkedin.com/company/kentecloud' },
    { platform: 'X', url: 'https://x.com/kentecloud' },
  ]);

  // Rejects business name < 2 characters
  assert.throws(
    () =>
      validateBusinessOnboardingInput({
        businessName: 'A',
        industry: 'Retail & Commerce',
        annualRevenue: 'Below $10,000',
        employeeCount: 'Just me',
      }),
    /business name/i
  );

  // Rejects invalid industry
  assert.throws(
    () =>
      validateBusinessOnboardingInput({
        businessName: 'Acme Corp',
        industry: 'Crypto Mining',
        annualRevenue: 'Below $10,000',
        employeeCount: 'Just me',
      }),
    /valid business industry/i
  );

  // Rejects missing annual revenue
  assert.throws(
    () =>
      validateBusinessOnboardingInput({
        businessName: 'Acme Corp',
        industry: 'Retail & Commerce',
        annualRevenue: '',
        employeeCount: 'Just me',
      }),
    /earns annually/i
  );

  // Rejects missing employee count
  assert.throws(
    () =>
      validateBusinessOnboardingInput({
        businessName: 'Acme Corp',
        industry: 'Retail & Commerce',
        annualRevenue: 'Not generating revenue yet',
        employeeCount: '',
      }),
    /number of employees/i
  );

  // Rejects unsafe website URL scheme
  assert.throws(
    () =>
      validateBusinessOnboardingInput({
        businessName: 'Acme Corp',
        industry: 'Retail & Commerce',
        annualRevenue: 'Not generating revenue yet',
        employeeCount: 'Just me',
        websiteUrl: 'javascript:alert(1)',
      }),
    /http:\/\/ or https:\/\//i
  );
});

test('Business onboarding persists in BusinessProfile (never Personal profile), survives logout/login & snapshot hydration, and prevents duplicate business profiles', () => {
  const service = new LoomaPayPlatformService();

  // 1. Personal account registration remains unchanged and creates zero business profiles
  const personalReg = service.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Esi Mensah',
    email: 'esi.personal@example.com',
    password: 'PersonalPassword2026!',
    defaultCurrency: 'GHS',
  });
  assert.equal(personalReg.user.accountType, 'PERSONAL');
  assert.equal(personalReg.business, undefined);
  const personalSnap = service.runAsUser(personalReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(personalSnap.businesses.length, 0);
  assert.equal('industry' in (personalSnap.financialProfile as any), false);
  assert.equal('annualRevenue' in (personalSnap.financialProfile as any), false);

  // 2. Business account registration persists onboarding fields in BusinessProfile, separate from financial account balances
  const bizReg = service.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Kwesi Ofori',
    email: 'kwesi@accralogistics.com',
    password: 'BusinessPassword2026!',
    defaultCurrency: 'USD',
    businessName: 'Accra Global Logistics Ltd',
    industry: 'Logistics & Trade',
    annualRevenue: '$1 million–$4.9 million',
    employeeCount: '51–200',
    websiteUrl: 'https://accralogistics.com',
    socialLinks: [
      { platform: 'Facebook', url: 'https://facebook.com/accralogistics' },
      { platform: 'Instagram', url: 'https://instagram.com/accralogistics' },
      { platform: 'LinkedIn', url: 'https://linkedin.com/company/accralogistics' },
      { platform: 'TikTok', url: 'https://tiktok.com/@accralogistics' },
      { platform: 'X', url: 'https://x.com/accralogistics' },
    ],
  });

  assert.ok(bizReg.business);
  assert.equal(bizReg.business.ownerUserId, bizReg.user.id);
  assert.equal(bizReg.business.displayName, 'Accra Global Logistics Ltd');
  assert.equal(bizReg.business.industry, 'Logistics & Trade');
  assert.equal(bizReg.business.annualRevenue, '$1 million–$4.9 million');
  assert.equal(bizReg.business.employeeCount, '51–200');
  assert.equal(bizReg.business.websiteUrl, 'https://accralogistics.com/');
  assert.equal(bizReg.business.socialLinks?.length, 5);

  // Financial account balance starts at 0 and limits are untouched by annualRevenue / employeeCount
  const bizSnap = service.runAsUser(bizReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(bizSnap.accounts.length, 1);
  assert.equal(bizSnap.accounts[0].balance.availableMinor, '0');
  assert.equal(bizSnap.accounts[0].singleTxLimitMinor, '5000000');

  // 3. Subsequent onboarding attempts for the same user update the existing BusinessProfile instead of creating duplicates
  const updatedBiz = service.upsertBusinessOnboardingProfile({
    userId: bizReg.user.id,
    onboarding: {
      businessName: 'Accra Global Logistics Group',
      industry: 'Logistics & Trade',
      annualRevenue: '$5 million or more',
      employeeCount: '201–500',
      websiteUrl: 'https://accralogistics.group',
      socialLinks: [{ platform: 'LinkedIn', url: 'https://linkedin.com/company/accralogisticsgroup' }],
    },
  });
  assert.equal(updatedBiz.id, bizReg.business.id);
  assert.equal(updatedBiz.displayName, 'Accra Global Logistics Group');
  assert.equal(updatedBiz.annualRevenue, '$5 million or more');
  assert.equal(updatedBiz.employeeCount, '201–500');

  const afterUpsertSnap = service.runAsUser(bizReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(afterUpsertSnap.businesses.length, 1);
  assert.equal(afterUpsertSnap.accounts.length, 1);

  // 4. Logout, serialize/hydrate state, and login again preserves all business onboarding data
  service.revokeSessionToken(bizReg.token);
  const exported = service.exportState();
  const restored = new LoomaPayPlatformService();
  restored.hydrateState(exported);

  const relogin = restored.authenticateWithPassword('kwesi@accralogistics.com', 'BusinessPassword2026!');
  const reloginSnap = restored.runAsUser(relogin.user.id, () =>
    restored.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(reloginSnap.businesses.length, 1);
  const persistedBiz = reloginSnap.businesses[0];
  assert.equal(persistedBiz.ownerUserId, bizReg.user.id);
  assert.equal(persistedBiz.displayName, 'Accra Global Logistics Group');
  assert.equal(persistedBiz.industry, 'Logistics & Trade');
  assert.equal(persistedBiz.annualRevenue, '$5 million or more');
  assert.equal(persistedBiz.employeeCount, '201–500');
  assert.equal(persistedBiz.websiteUrl, 'https://accralogistics.group/');
  assert.deepEqual(persistedBiz.socialLinks, [
    { platform: 'LinkedIn', url: 'https://linkedin.com/company/accralogisticsgroup' },
  ]);
});

test('HTTP POST /v1/auth/register & POST /v1/businesses/onboarding enforce business onboarding fields and persist across logout/login', async () => {
  const app = createLoomaPayApp({ autoPersist: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Missing required business fields on BUSINESS signup returns 400 JSON error
    const missingFieldsRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'BUSINESS',
        fullName: 'Nana Yaw',
        email: `nanayaw_${Date.now()}@missing.example`,
        password: 'StrongPassword2026!',
        defaultCurrency: 'GHS',
        businessName: 'Nana Ventures',
        industry: 'Food & Hospitality',
      }),
    });
    assert.equal(missingFieldsRes.status, 400);
    const missingJson = (await missingFieldsRes.json()) as { error?: string };
    assert.match(String(missingJson.error || ''), /earns annually/i);

    // 2. Complete BUSINESS signup succeeds and returns persisted business profile
    const email = `founder_${Date.now()}@savannahfoods.gh`;
    const regRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'BUSINESS',
        fullName: 'Abena Osei',
        email,
        password: 'StrongPassword2026!',
        countryCode: 'GH',
        phone: '+233244112233',
        defaultCurrency: 'GHS',
        businessName: 'Savannah Kitchen & Hospitality',
        industry: 'Food & Hospitality',
        annualRevenue: '$10,000–$49,999',
        employeeCount: '6–10',
        websiteUrl: 'https://savannahkitchen.gh',
        socialLinks: [
          { platform: 'Instagram', url: 'https://instagram.com/savannahkitchen.gh' },
          { platform: 'TikTok', url: 'https://tiktok.com/@savannahkitchen' },
        ],
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as { token: string; user: any; snapshot: any };
    assert.equal(regBody.snapshot.businesses.length, 1);
    const biz = regBody.snapshot.businesses[0];
    assert.equal(biz.ownerUserId, regBody.user.id);
    assert.equal(biz.displayName, 'Savannah Kitchen & Hospitality');
    assert.equal(biz.industry, 'Food & Hospitality');
    assert.equal(biz.annualRevenue, '$10,000–$49,999');
    assert.equal(biz.employeeCount, '6–10');
    assert.equal(biz.websiteUrl, 'https://savannahkitchen.gh/');
    assert.equal(biz.socialLinks.length, 2);

    // 3. Subsequent POST /v1/businesses/onboarding updates existing business profile without creating duplicates
    const onboardAgainRes = await fetch(`${baseUrl}/v1/businesses/onboarding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regBody.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        businessName: 'Savannah Kitchen & Hospitality',
        industry: 'Food & Hospitality',
        annualRevenue: '$50,000–$99,999',
        employeeCount: '11–50',
        websiteUrl: 'https://savannahkitchen.gh',
        socialLinks: [
          { platform: 'Instagram', url: 'https://instagram.com/savannahkitchen.gh' },
          { platform: 'TikTok', url: 'https://tiktok.com/@savannahkitchen' },
          { platform: 'Facebook', url: 'https://facebook.com/savannahkitchen' },
        ],
      }),
    });
    assert.equal(onboardAgainRes.status, 200);
    const onboardAgainBody = (await onboardAgainRes.json()) as { business: any; snapshot: any };
    assert.equal(onboardAgainBody.snapshot.businesses.length, 1);
    assert.equal(onboardAgainBody.business.id, biz.id);
    assert.equal(onboardAgainBody.business.annualRevenue, '$50,000–$99,999');
    assert.equal(onboardAgainBody.business.employeeCount, '11–50');
    assert.equal(onboardAgainBody.business.socialLinks.length, 3);

    // 4. Logout and login again preserves the business profile
    await fetch(`${baseUrl}/v1/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    const loginRes = await fetch(`${baseUrl}/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'StrongPassword2026!' }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as { snapshot: any };
    assert.equal(loginBody.snapshot.businesses.length, 1);
    assert.equal(loginBody.snapshot.businesses[0].id, biz.id);
    assert.equal(loginBody.snapshot.businesses[0].annualRevenue, '$50,000–$99,999');
    assert.equal(loginBody.snapshot.businesses[0].employeeCount, '11–50');
    assert.equal(loginBody.snapshot.businesses[0].socialLinks.length, 3);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
