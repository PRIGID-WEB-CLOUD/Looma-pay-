import React, { useState } from 'react';
import {
  User,
  Building2,
  ArrowRight,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import { AccountCategory, PlatformSnapshot } from '../types';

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
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('Retail & Commerce');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [defaultCurrency, setDefaultCurrency] = useState<'USD' | 'GHS' | 'EUR' | 'GBP'>('USD');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitLogin(email: string, password: string) {
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/v1/auth/login', {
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

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (accountType === 'BUSINESS' && businessName.trim().length < 2) {
      setError('Please enter your business name to continue.');
      return;
    }
    if (!signupEmail.trim().includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (signupPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType,
          fullName: fullName.trim(),
          email: signupEmail.trim(),
          password: signupPassword,
          defaultCurrency,
          businessName: accountType === 'BUSINESS' ? businessName.trim() : undefined,
          industry: accountType === 'BUSINESS' ? industry : undefined,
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

  function switchMode(next: 'signin' | 'signup') {
    setMode(next);
    setError(null);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Clean Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Looma Pay
          </span>
        </div>
      </header>

      {/* Main Split Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-6 lg:py-14">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left Column: Clear Product Overview */}
          <div className="lg:col-span-6 space-y-8 lg:pt-6">
            <div className="space-y-4">
              <p className="text-sm font-semibold text-blue-600">
                One sign-in for Personal &amp; Business banking
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                Modern accounts built for how you move money.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-lg">
                Sign in to go straight to your dedicated Personal or Business workspace—or create a
                new account tailored to your goals in seconds.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-slate-900">Personal Account</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Multi-currency wallets, instant transfers, linked cards, and bill management.
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-slate-900">Business Account</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Customer checkouts, invoice payment links, team roles, and bank payouts.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 text-xs text-slate-500 pt-2">
              <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Personal and Business dashboards are strictly separated by account type, with
                encrypted credentials and multi-factor protection.
              </p>
            </div>
          </div>

          {/* Right Column: Shared Authentication Card */}
          <div className="lg:col-span-6 w-full">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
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
                  className={`py-2.5 px-4 min-h-[42px] text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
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
                  className={`py-2.5 px-4 min-h-[42px] text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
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
                    <h2 className="text-xl font-bold text-slate-900">Welcome back</h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Sign in with your email and password to open your dashboard.
                    </p>
                  </div>

                  <form onSubmit={handleSignInSubmit} className="space-y-4">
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
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                          className="w-full pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowLoginPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700"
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
                      className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  {/* Quick Demo Account Sign-In */}
                  <div className="pt-5 border-t border-slate-200 space-y-3">
                    <p className="text-xs font-medium text-slate-500">
                      Quick demo sign-in
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitLogin('esi.mansa@looma.com', 'LoomaDemo2026!')}
                        className="p-3 text-left rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors flex items-center gap-3 min-h-[56px]"
                      >
                        <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            Personal Demo
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Esi Mansa
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitLogin('kwame.mensah@looma.com', 'LoomaDemo2026!')}
                        className="p-3 text-left rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors flex items-center gap-3 min-h-[56px]"
                      >
                        <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            Business Demo
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Accra Artisan Roasters
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">Create your account</h2>
                    <p className="text-sm text-slate-500 mt-1">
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
                          className={`p-4 text-left rounded-xl border transition-all flex flex-col gap-2 ${
                            accountType === 'PERSONAL'
                              ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                                accountType === 'PERSONAL'
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <User className="w-4 h-4" />
                            </div>
                            {accountType === 'PERSONAL' && (
                              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-slate-900">Personal</div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Everyday wallet &amp; transfers
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          aria-checked={accountType === 'BUSINESS'}
                          onClick={() => setAccountType('BUSINESS')}
                          className={`p-4 text-left rounded-xl border transition-all flex flex-col gap-2 ${
                            accountType === 'BUSINESS'
                              ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                                accountType === 'BUSINESS'
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <Building2 className="w-4 h-4" />
                            </div>
                            {accountType === 'BUSINESS' && (
                              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-slate-900">Business</div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Checkouts, payouts &amp; team
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>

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
                        placeholder="Jordan Taylor"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    {accountType === 'BUSINESS' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="signup-business-name"
                            className="block text-sm font-medium text-slate-700 mb-1.5"
                          >
                            Business name
                          </label>
                          <input
                            id="signup-business-name"
                            type="text"
                            required
                            value={businessName}
                            onChange={(e) => setBusinessName(e.target.value)}
                            placeholder="Northstar Studio LLC"
                            className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="signup-industry"
                            className="block text-sm font-medium text-slate-700 mb-1.5"
                          >
                            Industry
                          </label>
                          <select
                            id="signup-industry"
                            value={industry}
                            onChange={(e) => setIndustry(e.target.value)}
                            className="w-full pl-3.5 pr-8 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            <option value="Retail & Commerce">Retail &amp; Commerce</option>
                            <option value="Software & SaaS">Software &amp; SaaS</option>
                            <option value="Food & Hospitality">Food &amp; Hospitality</option>
                            <option value="Professional Services">Professional Services</option>
                            <option value="Logistics & Trade">Logistics &amp; Trade</option>
                          </select>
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
                          placeholder="jordan@company.com"
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="signup-currency"
                          className="block text-sm font-medium text-slate-700 mb-1.5"
                        >
                          Currency
                        </label>
                        <select
                          id="signup-currency"
                          value={defaultCurrency}
                          onChange={(e) =>
                            setDefaultCurrency(e.target.value as 'USD' | 'GHS' | 'EUR' | 'GBP')
                          }
                          className="w-full pl-3.5 pr-8 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          <option value="USD">USD ($)</option>
                          <option value="GHS">GHS (GH₵)</option>
                          <option value="EUR">EUR (€)</option>
                          <option value="GBP">GBP (£)</option>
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
                          className="w-full pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowSignupPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700"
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
                      className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-2"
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
          </div>
        </div>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="px-6 py-4 bg-white border-t border-slate-200 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div>© 2026 Looma Pay · Personal &amp; Business Payments</div>
        <div>Protected with bank-grade encryption and multi-factor authentication</div>
      </footer>
    </div>
  );
};
