import React, { useEffect, useState } from 'react';
import {
  User,
  Building2,
  ArrowRight,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  Plus,
  Trash2,
  Globe,
} from 'lucide-react';
import { AccountCategory, PlatformSnapshot } from '../types';
import { CURRENCIES, CurrencyCode } from '../core/money';
import {
  BUSINESS_ANNUAL_REVENUE_OPTIONS,
  BUSINESS_EMPLOYEE_COUNT_OPTIONS,
  BUSINESS_INDUSTRY_OPTIONS,
  BUSINESS_SOCIAL_PLATFORMS,
  BusinessAnnualRevenueOption,
  BusinessEmployeeCountOption,
  BusinessIndustryOption,
  BusinessSocialLink,
  BusinessSocialPlatform,
  validateBusinessOnboardingInput,
} from '../core/businessOnboarding';
import { apiFetch, setAuthToken } from '../utils/api';
import {
  ConnectCountrySummary,
  ConnectPhoneResolution,
  GLOBAL_BANK_REGION_OPTIONS,
  resolveOnboardingCallingCode,
  resolveOnboardingCurrencyForCountry,
} from '../utils/connectDirectoryClient';
import { LoomaBrandMark } from './LoomaBrandMark';
import { CountrySelectSheet, formatCountryRailSubtitle } from './CountrySelectSheet';

interface AuthPageProps {
  initialMode?: 'signin' | 'signup';
  onAuthenticated: (params: {
    token: string;
    snapshot: PlatformSnapshot;
  }) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'signin',
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [accountType, setAccountType] = useState<AccountCategory>('PERSONAL');

  // Sign-in fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Sign-up fields
  const [connectCountries, setConnectCountries] = useState<ConnectCountrySummary[]>([]);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [countriesError, setCountriesError] = useState<string | null>(null);
  const [signupCountry, setSignupCountry] = useState<string>('');
  const [fullName, setFullName] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [phoneResolution, setPhoneResolution] = useState<ConnectPhoneResolution | null>(null);
  const [phoneResolveError, setPhoneResolveError] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState<BusinessIndustryOption>('Retail & Commerce');
  const [annualRevenue, setAnnualRevenue] = useState<BusinessAnnualRevenueOption | ''>('');
  const [employeeCount, setEmployeeCount] = useState<BusinessEmployeeCountOption | ''>('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [socialLinks, setSocialLinks] = useState<BusinessSocialLink[]>([
    { platform: 'Instagram', url: '' },
  ]);
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>('GHS');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'signup' || connectCountries.length > 0) return;
    let cancelled = false;
    setCountriesLoading(true);
    setCountriesError(null);
    fetch('/v1/connect/directory/countries')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to load country directory.');
        if (cancelled) return;
        const list: ConnectCountrySummary[] = Array.isArray(data.countries) ? data.countries : [];
        setConnectCountries(list);
        if (!signupCountry && list.length > 0) {
          const initialCode = list[0].code;
          setSignupCountry(initialCode);
          setDefaultCurrency((prev) => resolveOnboardingCurrencyForCountry(initialCode, list, prev));
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setCountriesError(err?.message || 'Unable to load country directory.');
        }
      })
      .finally(() => {
        if (!cancelled) setCountriesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, connectCountries.length, signupCountry]);

  const selectedSignupCountry = connectCountries.find((c) => c.code === signupCountry) || null;
  const signupCallingCode = resolveOnboardingCallingCode(signupCountry, connectCountries);

  useEffect(() => {
    if (
      mode !== 'signup' ||
      !signupCountry ||
      !selectedSignupCountry ||
      !selectedSignupCountry.mobile_money_available
    ) {
      setPhoneResolution(null);
      setPhoneResolveError(null);
      return;
    }

    const digits = signupPhone.replace(/[^0-9]/g, '');
    if (digits.length < 4) {
      setPhoneResolution(null);
      setPhoneResolveError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        phone: signupPhone.trim(),
        country: signupCountry,
      });
      fetch(`/v1/connect/directory/mobile-money/resolve?${qs.toString()}`)
        .then(async (res) => {
          const data = await res.json();
          if (cancelled) return;
          if (!res.ok) {
            setPhoneResolution(null);
            setPhoneResolveError(data.error || 'Phone number does not match selected country.');
            return;
          }
          setPhoneResolveError(null);
          setPhoneResolution(data);
        })
        .catch(() => {
          if (!cancelled) {
            setPhoneResolution(null);
            setPhoneResolveError(null);
          }
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, signupCountry, selectedSignupCountry, signupPhone]);

  async function submitLogin(email: string, password: string) {
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      setAuthToken(null);
      const res = await apiFetch('/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to sign in. Please check your credentials.');
        return;
      }
      onAuthenticated({ token: data.token, snapshot: data.snapshot });
    } catch {
      setError('Unable to reach Looma Pay right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignInSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitLogin(loginEmail, loginPassword);
  }

  async function handleSignUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!signupCountry) {
      setError('Please select your country.');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!signupPhone.trim() || signupPhone.replace(/[^0-9]/g, '').length < 6) {
      setError('Please enter a valid mobile phone number.');
      return;
    }
    if (phoneResolveError) {
      setError(phoneResolveError);
      return;
    }
    let validatedBusinessPayload:
      | {
          businessName: string;
          industry: BusinessIndustryOption;
          annualRevenue: BusinessAnnualRevenueOption;
          employeeCount: BusinessEmployeeCountOption;
          websiteUrl?: string;
          socialLinks: BusinessSocialLink[];
        }
      | undefined;

    if (accountType === 'BUSINESS') {
      try {
        validatedBusinessPayload = validateBusinessOnboardingInput({
          businessName,
          industry,
          annualRevenue,
          employeeCount,
          websiteUrl,
          socialLinks,
        });
      } catch (validationErr: any) {
        setError(validationErr?.message || 'Please complete your business account information.');
        return;
      }
    }

    if (!signupEmail.trim().includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (signupPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    const formattedPhone = phoneResolution?.normalized_phone
      ? phoneResolution.normalized_phone
      : signupPhone.trim().startsWith('+') || !signupCallingCode
      ? signupPhone.trim()
      : `${signupCallingCode}${signupPhone.trim().replace(/^0+/, '')}`;

    setSubmitting(true);
    try {
      setAuthToken(null);
      const res = await apiFetch('/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType,
          countryCode: signupCountry,
          fullName: fullName.trim(),
          phone: formattedPhone,
          email: signupEmail.trim(),
          password: signupPassword,
          defaultCurrency,
          ...(accountType === 'BUSINESS' && validatedBusinessPayload
            ? {
                businessName: validatedBusinessPayload.businessName,
                industry: validatedBusinessPayload.industry,
                annualRevenue: validatedBusinessPayload.annualRevenue,
                employeeCount: validatedBusinessPayload.employeeCount,
                websiteUrl: validatedBusinessPayload.websiteUrl,
                socialLinks: validatedBusinessPayload.socialLinks,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to create your account.');
        return;
      }
      onAuthenticated({ token: data.token, snapshot: data.snapshot });
    } catch {
      setError('Unable to reach Looma Pay right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function addSocialLinkRow() {
    const usedPlatforms = new Set(socialLinks.map((item) => item.platform));
    const nextPlatform =
      BUSINESS_SOCIAL_PLATFORMS.find((p) => !usedPlatforms.has(p)) || 'Facebook';
    setSocialLinks((prev) => [...prev, { platform: nextPlatform, url: '' }]);
  }

  function updateSocialLinkRow(
    index: number,
    patch: Partial<{ platform: BusinessSocialPlatform; url: string }>
  ) {
    setSocialLinks((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  function removeSocialLinkRow(index: number) {
    setSocialLinks((prev) => prev.filter((_, idx) => idx !== index));
  }

  function switchMode(next: 'signin' | 'signup') {
    setMode(next);
    setError(null);
  }

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white text-slate-900">
      {/* Left Full-Height Brand & Platform Canvas */}
      <aside className="hidden lg:flex lg:col-span-5 bg-slate-950 text-white flex-col justify-between p-12 xl:p-16 border-r border-slate-900">
        <div>
          <LoomaBrandMark label="Looma Pay" size="lg" tone="light" />
        </div>

        <div className="space-y-10 max-w-md">
          <div className="space-y-4">
            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-[1.15] text-white text-balance">
              Modern accounts built for how you move money.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed">
              Manage multi-currency personal wallets, merchant checkouts, payouts, and OAuth 2.0 Connect from one unified financial ledger.
            </p>
          </div>

          <div className="border-t border-slate-800 pt-7 space-y-6">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white tracking-wide">
                01. Multi-Currency Accounts
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Hold and transfer USD, GHS, EUR, and GBP with double-entry ledger integrity.
              </p>
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white tracking-wide">
                02. Hosted Checkout &amp; Payouts
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Accept payments via hosted checkout links, verify status server-side, and settle payouts cleanly.
              </p>
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white tracking-wide">
                03. OAuth 2.0 &amp; API Connect
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Connect external storefronts using your default Secret Key and merchant Connect ID.
              </p>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800/90 pt-6 flex items-center justify-between gap-4 text-xs text-slate-400">
          <span>© 2026 Looma Pay</span>
          <span>Bank-grade encryption · MFA protected</span>
        </div>
      </aside>

      {/* Right Full-Screen Authentication Form Workspace */}
      <div className="lg:col-span-7 flex flex-col min-h-screen bg-white">
        {/* Mobile Top Bar */}
        <header className="lg:hidden px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <LoomaBrandMark label="Looma Pay" size="md" tone="dark" />
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            Personal · Business
          </span>
        </header>

        <main className="flex-1 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 xl:px-24">
          <div className="w-full max-w-xl mx-auto space-y-7">
            {/* Mobile Headline */}
            <div className="lg:hidden space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
                Modern accounts built for how you move money.
              </h1>
            </div>

            {/* Mode Toggle */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="p-1 bg-slate-100 rounded-xl grid grid-cols-2 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`py-2.5 px-4 min-h-[44px] text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`py-2.5 px-4 min-h-[44px] text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'signin' ? (
              <div className="space-y-6">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h2>
                  <p className="text-sm text-slate-500 mt-1.5">
                    Sign in with your email and password to open your dashboard.
                  </p>
                </div>

                <form onSubmit={handleSignInSubmit} className="space-y-5">
                  <div>
                    <label
                      htmlFor="signin-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Email address
                    </label>
                    <input
                      id="signin-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="signin-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="signin-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-4 pr-12 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      />
                      <button
                        type="button"
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowLoginPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-5 min-h-[48px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="pt-5 border-t border-slate-200 flex items-center justify-between gap-4 text-sm">
                  <span className="text-slate-500">New to Looma Pay?</span>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap"
                  >
                    Create an account
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">Create your account</h2>
                  <p className="text-sm text-slate-500 mt-1.5">
                    First, choose whether you are opening a Personal or Business account.
                  </p>
                </div>

                <form onSubmit={handleSignUpSubmit} className="space-y-4">
                  {/* Required Account Type Selection */}
                  <div className="space-y-2">
                    <span className="block text-sm font-medium text-slate-700">
                      Account type
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Account type"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={accountType === 'PERSONAL'}
                        onClick={() => setAccountType('PERSONAL')}
                        className={`p-4 text-left rounded-xl border transition-all flex items-center justify-between gap-3 ${
                          accountType === 'PERSONAL'
                            ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              accountType === 'PERSONAL'
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <User className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900">Personal</div>
                            <div className="text-xs text-slate-500 truncate">
                              Wallet &amp; transfers
                            </div>
                          </div>
                        </div>
                        {accountType === 'PERSONAL' && (
                          <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={accountType === 'BUSINESS'}
                        onClick={() => setAccountType('BUSINESS')}
                        className={`p-4 text-left rounded-xl border transition-all flex items-center justify-between gap-3 ${
                          accountType === 'BUSINESS'
                            ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              accountType === 'BUSINESS'
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Building2 className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900">Business</div>
                            <div className="text-xs text-slate-500 truncate">
                              Checkouts &amp; payouts
                            </div>
                          </div>
                        </div>
                        {accountType === 'BUSINESS' && (
                          <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signup-country"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Country / Jurisdiction
                    </label>
                    <CountrySelectSheet
                      id="signup-country"
                      title="Select country"
                      value={signupCountry}
                      disabled={countriesLoading && connectCountries.length === 0}
                      loading={countriesLoading && connectCountries.length === 0}
                      loadingLabel="Loading countries..."
                      globalGroupLabel="Global Jurisdictions"
                      triggerClassName="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50 flex items-center justify-between gap-2 text-left transition-colors"
                      options={[
                        ...connectCountries.map((c) => ({
                          value: c.code,
                          name: c.name,
                          subtitle: formatCountryRailSubtitle({
                            currency: c.currency,
                            callingCode: c.calling_code || undefined,
                          }),
                          flagCode: c.code,
                          group: 'primary' as const,
                          searchKeywords: `${c.code} ${c.currency} ${c.calling_code || ''}`,
                        })),
                        ...GLOBAL_BANK_REGION_OPTIONS.filter((o) => o.id !== 'GLOBAL_CUSTOM').map((o) => {
                          const iso = o.id === 'GLOBAL_US' ? 'US' : o.id === 'GLOBAL_UK' ? 'GB' : 'EU';
                          const railLabel = o.bankRail.replace(/_/g, ' ');
                          return {
                            value: iso,
                            name: o.label,
                            subtitle: railLabel,
                            flagCode: iso,
                            group: 'global' as const,
                            searchKeywords: `${iso} ${railLabel} ${o.label}`,
                          };
                        }),
                      ]}
                      onChange={(nextCountry) => {
                        setSignupCountry(nextCountry);
                        setPhoneResolution(null);
                        setPhoneResolveError(null);
                        setDefaultCurrency((prev) =>
                          resolveOnboardingCurrencyForCountry(nextCountry, connectCountries, prev)
                        );
                      }}
                    />
                    {countriesError && (
                      <p className="text-xs text-red-600 mt-1">{countriesError}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="signup-name"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Full name
                      </label>
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full legal name"
                        className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="signup-phone"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Mobile number
                      </label>
                      <div className="flex">
                        {signupCallingCode && (
                          <span className="inline-flex items-center px-3 text-xs font-mono font-semibold text-slate-700 bg-slate-100 border border-r-0 border-slate-300 rounded-l-xl">
                            {signupCallingCode}
                          </span>
                        )}
                        <input
                          id="signup-phone"
                          type="tel"
                          autoComplete="tel"
                          required
                          value={signupPhone}
                          onChange={(e) => setSignupPhone(e.target.value)}
                          placeholder={
                            signupCallingCode
                              ? `Local or ${signupCallingCode} number`
                              : 'Phone number with country code'
                          }
                          className={`w-full px-4 py-3 min-h-[48px] text-[15px] font-mono bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 ${
                            signupCallingCode ? 'rounded-r-xl' : 'rounded-xl'
                          }`}
                        />
                      </div>
                      {phoneResolveError ? (
                        <p data-testid="signup-phone-error" className="text-xs text-red-600 mt-1">
                          {phoneResolveError}
                        </p>
                      ) : phoneResolution ? (
                        <p
                          data-testid="signup-phone-hint"
                          className={`text-xs mt-1 ${
                            phoneResolution.confidence === 'prefix_match'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {phoneResolution.confidence === 'prefix_match' && phoneResolution.matches.length > 0
                            ? `${phoneResolution.normalized_phone} · ${phoneResolution.matches.map((m) => m.name).join(' / ')}`
                            : `${phoneResolution.country_name} (${phoneResolution.normalized_phone})`}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {accountType === 'BUSINESS' && (
                    <div
                      data-testid="business-onboarding-section"
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200/80 pb-2.5">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            Business Account Information
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Saved to your merchant business profile.
                          </p>
                        </div>
                        <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="signup-business-name"
                            className="block text-sm font-medium text-slate-700 mb-1.5"
                          >
                            Business Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            id="signup-business-name"
                            data-testid="signup-business-name"
                            type="text"
                            required
                            minLength={2}
                            value={businessName}
                            onChange={(e) => setBusinessName(e.target.value)}
                            placeholder="Enter your business or company name"
                            className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="signup-industry"
                            className="block text-sm font-medium text-slate-700 mb-1.5"
                          >
                            Industry <span className="text-red-500">*</span>
                          </label>
                          <select
                            id="signup-industry"
                            data-testid="signup-industry"
                            required
                            value={industry}
                            onChange={(e) => setIndustry(e.target.value as BusinessIndustryOption)}
                            className="w-full pl-4 pr-8 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                          >
                            {BUSINESS_INDUSTRY_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="signup-annual-revenue"
                            className="block text-sm font-medium text-slate-700 mb-1"
                          >
                            Annual Business Revenue <span className="text-red-500">*</span>
                          </label>
                          <p className="text-xs text-slate-500 mb-1.5">
                            How much does your business earn annually?
                          </p>
                          <select
                            id="signup-annual-revenue"
                            data-testid="signup-annual-revenue"
                            required
                            value={annualRevenue}
                            onChange={(e) =>
                              setAnnualRevenue(e.target.value as BusinessAnnualRevenueOption | '')
                            }
                            className="w-full pl-4 pr-8 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                          >
                            <option value="" disabled>
                              Select annual revenue range
                            </option>
                            {BUSINESS_ANNUAL_REVENUE_OPTIONS.map((range) => (
                              <option key={range} value={range}>
                                {range}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="signup-employee-count"
                            className="block text-sm font-medium text-slate-700 mb-1"
                          >
                            Number of Employees <span className="text-red-500">*</span>
                          </label>
                          <p className="text-xs text-slate-500 mb-1.5">
                            Current team size across your business
                          </p>
                          <select
                            id="signup-employee-count"
                            data-testid="signup-employee-count"
                            required
                            value={employeeCount}
                            onChange={(e) =>
                              setEmployeeCount(e.target.value as BusinessEmployeeCountOption | '')
                            }
                            className="w-full pl-4 pr-8 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                          >
                            <option value="" disabled>
                              Select team size
                            </option>
                            {BUSINESS_EMPLOYEE_COUNT_OPTIONS.map((count) => (
                              <option key={count} value={count}>
                                {count}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-3 pt-1 border-t border-slate-200/80">
                        <div>
                          <label
                            htmlFor="signup-website-url"
                            className="block text-sm font-medium text-slate-700 mb-1.5"
                          >
                            Website URL <span className="text-xs font-normal text-slate-400">(optional)</span>
                          </label>
                          <div className="relative">
                            <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="signup-website-url"
                              data-testid="signup-website-url"
                              type="url"
                              value={websiteUrl}
                              onChange={(e) => setWebsiteUrl(e.target.value)}
                              placeholder="https://yourbusiness.com"
                              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="block text-sm font-medium text-slate-700">
                              Social Media Links{' '}
                              <span className="text-xs font-normal text-slate-400">(optional)</span>
                            </label>
                            <button
                              type="button"
                              data-testid="add-social-link-btn"
                              onClick={addSocialLinkRow}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add social link
                            </button>
                          </div>

                          {socialLinks.length > 0 && (
                            <div className="space-y-2">
                              {socialLinks.map((row, idx) => (
                                <div
                                  key={idx}
                                  data-testid={`social-link-row-${idx}`}
                                  className="flex flex-col sm:flex-row gap-2"
                                >
                                  <select
                                    aria-label={`Social media platform ${idx + 1}`}
                                    data-testid={`social-link-platform-${idx}`}
                                    value={row.platform}
                                    onChange={(e) =>
                                      updateSocialLinkRow(idx, {
                                        platform: e.target.value as BusinessSocialPlatform,
                                      })
                                    }
                                    className="sm:w-36 px-3 py-2.5 min-h-[42px] text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                                  >
                                    {BUSINESS_SOCIAL_PLATFORMS.map((plat) => (
                                      <option key={plat} value={plat}>
                                        {plat}
                                      </option>
                                    ))}
                                  </select>
                                  <div className="flex-1 flex gap-2">
                                    <input
                                      type="url"
                                      aria-label={`${row.platform} profile URL`}
                                      data-testid={`social-link-url-${idx}`}
                                      value={row.url}
                                      onChange={(e) =>
                                        updateSocialLinkRow(idx, { url: e.target.value })
                                      }
                                      placeholder={`https://${row.platform.toLowerCase()}.com/yourbusiness`}
                                      className="flex-1 px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                                    />
                                    {socialLinks.length > 1 && (
                                      <button
                                        type="button"
                                        aria-label={`Remove social link ${idx + 1}`}
                                        data-testid={`remove-social-link-${idx}`}
                                        onClick={() => removeSocialLinkRow(idx)}
                                        className="px-2.5 min-h-[42px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:border-red-200"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="signup-email"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Email address
                      </label>
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="signup-currency"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Primary currency
                      </label>
                      <select
                        id="signup-currency"
                        value={defaultCurrency}
                        onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                        className="w-full pl-4 pr-8 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      >
                        {Object.values(CURRENCIES).map((cur) => (
                          <option key={cur.code} value={cur.code}>
                            {cur.code} ({cur.symbol})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signup-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="signup-password"
                        type={showSignupPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full pl-4 pr-12 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      />
                      <button
                        type="button"
                        aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowSignupPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                      >
                        {showSignupPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-5 min-h-[48px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <span>
                      {submitting
                        ? 'Creating account...'
                        : accountType === 'BUSINESS'
                        ? 'Create Business Account'
                        : 'Create Personal Account'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </main>

        {/* Mobile Footer */}
        <footer className="lg:hidden px-6 py-4 bg-white border-t border-slate-200 text-xs text-slate-500 text-center">
          © 2026 Looma Pay · Personal &amp; Business Payments
        </footer>
      </div>
    </div>
  );
};
