import React, { useState } from 'react';
import {
  User,
  Building2,
  ArrowRight,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
} from 'lucide-react';
import { AccountCategory, PlatformSnapshot } from '../types';
import { apiFetch, setAuthToken } from '../utils/api';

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
      setAuthToken(null);
      const res = await apiFetch('/v1/auth/register', {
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
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white text-slate-900">
      {/* Left Full-Height Brand & Platform Canvas */}
      <aside className="hidden lg:flex lg:col-span-5 bg-slate-950 text-white flex-col justify-between p-12 xl:p-16 border-r border-slate-900">
        <div>
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            Looma Pay
          </span>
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
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Looma Pay
          </span>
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
                      className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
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
                          className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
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
                          className="w-full pl-4 pr-8 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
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
                        className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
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
                        className="w-full pl-4 pr-8 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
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
