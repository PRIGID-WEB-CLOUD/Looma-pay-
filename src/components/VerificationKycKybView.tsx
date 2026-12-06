import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { PlatformSnapshot } from '../types';
import { apiFetch, readApiJson } from '../utils/api';
import {
  CountrySelectSheet,
  type CountrySelectOption,
} from './CountrySelectSheet';
import {
  validateKybSubmission,
  validateKycSubmission,
} from '../utils/verification';

interface VerificationKycKybViewProps {
  mode: 'kyc' | 'kyb';
  snapshot: PlatformSnapshot;
  onRefreshSnapshot: (snapshot: PlatformSnapshot) => void;
}

interface ConnectCountryDirectoryItem {
  code: string;
  name: string;
  currency: string;
}

const ENTITY_TYPE_OPTIONS = [
  { value: 'PRIVATE_LIMITED', label: 'Private Limited Company (Ltd / LLC)' },
  { value: 'SOLE_PROPRIETORSHIP', label: 'Sole Proprietorship / Enterprise' },
  { value: 'PARTNERSHIP', label: 'Partnership / LLP' },
  { value: 'PUBLIC_LIMITED', label: 'Public Limited Company (PLC)' },
  { value: 'NON_PROFIT', label: 'Non-Profit / NGO' },
];

const KYC_DOCUMENT_TYPES = [
  'National ID / Passport',
  'Ghana Card (NIA)',
  "Driver's Licence",
  'International Passport',
  'Residence Permit',
];

function formatVerificationStatus(status: string): { label: string; className: string } {
  switch (status) {
    case 'APPROVED':
      return { label: 'Verified', className: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    case 'PENDING':
    case 'PENDING_REVIEW':
    case 'IN_REVIEW':
    case 'SUBMITTED':
      return { label: 'Pending Review', className: 'text-amber-700 bg-amber-50 border-amber-200' };
    case 'REJECTED':
      return { label: 'Action Required', className: 'text-red-700 bg-red-50 border-red-200' };
    default:
      return { label: 'Unverified', className: 'text-slate-700 bg-slate-100 border-slate-200' };
  }
}

function formatTierLabel(tier: string): string {
  switch (tier) {
    case 'TIER_1':
      return 'Tier 1 — Basic';
    case 'TIER_2':
      return 'Tier 2 — Standard';
    case 'TIER_3':
      return 'Tier 3 — High Volume';
    default:
      return tier.replace(/_/g, ' ');
  }
}

export const VerificationKycKybView: React.FC<VerificationKycKybViewProps> = ({
  mode,
  snapshot,
  onRefreshSnapshot,
}) => {
  const activeBusiness = snapshot.businesses[0] || null;
  const userCountryConfig = useMemo(
    () =>
      snapshot.countries.find(
        (c) => c.countryCode.toUpperCase() === snapshot.user.countryCode.toUpperCase()
      ) || null,
    [snapshot.countries, snapshot.user.countryCode]
  );

  // Personal KYC form state
  const [requestedTier, setRequestedTier] = useState<'TIER_1' | 'TIER_2' | 'TIER_3'>(() =>
    snapshot.financialProfile.kycTier === 'TIER_2' ? 'TIER_3' : 'TIER_2'
  );
  const [kycDocType, setKycDocType] = useState<string>(
    userCountryConfig?.kycRequirements[0] || KYC_DOCUMENT_TYPES[0]
  );
  const [kycDocNumber, setKycDocNumber] = useState('');
  const [kycTin, setKycTin] = useState('');

  // Business KYB form state
  const [legalName, setLegalName] = useState(activeBusiness?.legalEntityName || '');
  const [registrationNumber, setRegistrationNumber] = useState(
    activeBusiness?.registrationNumber || ''
  );
  const [taxId, setTaxId] = useState(activeBusiness?.tin || '');
  const [entityType, setEntityType] = useState('PRIVATE_LIMITED');
  const [countryCode, setCountryCode] = useState(snapshot.user.countryCode || 'GH');
  const [registeredAddress, setRegisteredAddress] = useState('');
  const [beneficialOwnerName, setBeneficialOwnerName] = useState(snapshot.user.fullName || '');
  const [beneficialOwnerOwnershipPct, setBeneficialOwnerOwnershipPct] = useState('100');
  const [beneficialOwnerIdNumber, setBeneficialOwnerIdNumber] = useState('');
  const [incorporationDocumentRef, setIncorporationDocumentRef] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');

  // Live countries for KYB country picker
  const [directoryCountries, setDirectoryCountries] = useState<ConnectCountryDirectoryItem[]>([]);
  const [loadingCountries, setLoadingCountries] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'kyb') return;
    let cancelled = false;
    setLoadingCountries(true);
    fetch('/v1/connect/directory/countries')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const list = Array.isArray(data?.countries) ? data.countries : [];
        setDirectoryCountries(
          list.map((c: any) => ({
            code: String(c.code || '').toUpperCase(),
            name: String(c.name || c.code || ''),
            currency: String(c.currency || ''),
          }))
        );
      })
      .catch(() => {
        // Leave empty if directory unavailable
      })
      .finally(() => {
        if (!cancelled) setLoadingCountries(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const kybCountryOptions: CountrySelectOption[] = useMemo(() => {
    const map = new Map<string, CountrySelectOption>();
    for (const c of directoryCountries) {
      if (!c.code) continue;
      map.set(c.code, {
        value: c.code,
        name: c.name,
        subtitle: c.currency || undefined,
        flagCode: c.code,
        group: 'primary',
      });
    }
    for (const c of snapshot.countries) {
      const code = c.countryCode.toUpperCase();
      if (!map.has(code)) {
        map.set(code, {
          value: code,
          name: c.countryName,
          subtitle: c.defaultCurrency,
          flagCode: code,
          group: 'primary',
        });
      }
    }
    return Array.from(map.values());
  }, [directoryCountries, snapshot.countries]);

  async function handleSubmitKyc(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const validationError = validateKycSubmission({
      requestedTier,
      idDocumentType: kycDocType,
      idDocumentNumber: kycDocNumber,
      tinNumber: kycTin || undefined,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/kyc/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestedTier,
          idDocumentType: kycDocType,
          idDocumentNumber: kycDocNumber.trim(),
          tinNumber: kycTin.trim() || undefined,
        }),
      });
      const data = await readApiJson<{ kycCase?: { id: string }; snapshot?: PlatformSnapshot; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit KYC verification.');
      }
      if (data.snapshot) {
        onRefreshSnapshot(data.snapshot);
      }
      setKycDocNumber('');
      setKycTin('');
      setSuccessMsg('Identity verification submitted for compliance review.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not submit KYC verification.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitKyb(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const payload = {
      businessId: activeBusiness?.id,
      legalName,
      registrationNumber,
      taxId,
      entityType,
      countryCode,
      registeredAddress,
      beneficialOwnerName,
      beneficialOwnerOwnershipPct: Number(beneficialOwnerOwnershipPct),
      beneficialOwnerIdNumber,
      incorporationDocumentRef: incorporationDocumentRef.trim() || undefined,
      websiteUrl: websiteUrl.trim() || undefined,
    };
    const validationError = validateKybSubmission(payload);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/kyb/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readApiJson<{ kybCase?: { id: string }; snapshot?: PlatformSnapshot; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit KYB verification.');
      }
      if (data.snapshot) {
        onRefreshSnapshot(data.snapshot);
      }
      setBeneficialOwnerIdNumber('');
      setSuccessMsg('Business KYB dossier submitted for compliance review.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not submit KYB verification.');
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === 'kyc') {
    const statusBadge = formatVerificationStatus(snapshot.financialProfile.kycStatus);
    const myCases = [...(snapshot.kycCases || [])].reverse();

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Verification (KYC)
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Verify your personal identity to unlock higher wallet, payout, and international transfer limits.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold self-start ${statusBadge.className}`}
          >
            {snapshot.financialProfile.kycStatus === 'APPROVED' ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : snapshot.financialProfile.kycStatus === 'REJECTED' ? (
              <ShieldAlert className="w-3.5 h-3.5" />
            ) : (
              <Clock className="w-3.5 h-3.5" />
            )}
            <span>{statusBadge.label}</span>
          </span>
        </div>

        {/* Status Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-white rounded-2xl border border-slate-200">
            <div className="text-xs font-medium text-slate-500">Current Tier</div>
            <div className="text-base font-semibold text-slate-900 mt-1">
              {formatTierLabel(snapshot.financialProfile.kycTier)}
            </div>
          </div>
          <div className="p-4 bg-white rounded-2xl border border-slate-200">
            <div className="text-xs font-medium text-slate-500">Account Holder</div>
            <div className="text-base font-semibold text-slate-900 mt-1 truncate">
              {snapshot.user.fullName}
            </div>
          </div>
          <div className="p-4 bg-white rounded-2xl border border-slate-200">
            <div className="text-xs font-medium text-slate-500">Jurisdiction</div>
            <div className="text-base font-semibold text-slate-900 mt-1">
              {userCountryConfig?.countryName || snapshot.user.countryCode}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
          >
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div
            role="status"
            className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800"
          >
            {successMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Submission Form */}
          <form
            onSubmit={handleSubmitKyc}
            className="lg:col-span-7 p-6 bg-white rounded-2xl border border-slate-200 space-y-5"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <UserCheck className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Submit Identity Documents
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="kyc-tier-select"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Requested Verification Tier
                </label>
                <select
                  id="kyc-tier-select"
                  value={requestedTier}
                  onChange={(e) =>
                    setRequestedTier(e.target.value as 'TIER_1' | 'TIER_2' | 'TIER_3')
                  }
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="TIER_1">Tier 1 — Basic Personal</option>
                  <option value="TIER_2">Tier 2 — Standard & Cross-Border</option>
                  <option value="TIER_3">Tier 3 — High-Volume Personal</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="kyc-document-type"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Government ID Type
                </label>
                <select
                  id="kyc-document-type"
                  value={kycDocType}
                  onChange={(e) => setKycDocType(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {Array.from(
                    new Set([...(userCountryConfig?.kycRequirements || []), ...KYC_DOCUMENT_TYPES])
                  ).map((doc) => (
                    <option key={doc} value={doc}>
                      {doc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="kyc-document-number"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  ID Number
                </label>
                <input
                  id="kyc-document-number"
                  type="text"
                  required
                  value={kycDocNumber}
                  onChange={(e) => setKycDocNumber(e.target.value)}
                  placeholder="e.g. GHA-728192011-4"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="kyc-tin-number"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Tax Identification Number (Optional)
                </label>
                <input
                  id="kyc-tin-number"
                  type="text"
                  value={kycTin}
                  onChange={(e) => setKycTin(e.target.value)}
                  placeholder="e.g. P0012345678"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {submitting ? 'Submitting...' : 'Submit KYC Verification'}
              </button>
            </div>
          </form>

          {/* Submission History */}
          <div className="lg:col-span-5 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-slate-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  KYC Submission History
                </h2>
              </div>
              <span className="text-xs text-slate-500">{myCases.length}</span>
            </div>

            {myCases.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                No identity verification submissions yet. Submit your government ID to request higher account limits.
              </p>
            ) : (
              <div className="space-y-3">
                {myCases.map((kc) => {
                  const badge = formatVerificationStatus(kc.status);
                  return (
                    <div
                      key={kc.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {kc.idDocumentType}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        ID: {kc.idDocumentNumberMasked} · {formatTierLabel(kc.requestedTier)}
                      </div>
                      {kc.tinNumber && (
                        <div className="text-xs text-slate-500">TIN: {kc.tinNumber}</div>
                      )}
                      {kc.reviewerNotes && (
                        <div className="text-xs text-slate-600 pt-1 border-t border-slate-200/70">
                          Reviewer note: {kc.reviewerNotes}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-400">
                        Submitted {new Date(kc.submittedAt).toLocaleString()}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // BUSINESS VERIFICATION (KYB)
  const kybStatus = activeBusiness?.kybStatus || 'UNVERIFIED';
  const kybBadge = formatVerificationStatus(kybStatus);
  const myKybCases = [...(snapshot.kybCases || [])].reverse();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Verification (KYB)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Submit your company registration, tax credentials, and beneficial ownership details for merchant compliance approval.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold self-start ${kybBadge.className}`}
        >
          {kybStatus === 'APPROVED' ? (
            <CheckCircle2 className="w-3.5 h-3.5" />
          ) : kybStatus === 'REJECTED' ? (
            <ShieldAlert className="w-3.5 h-3.5" />
          ) : (
            <Clock className="w-3.5 h-3.5" />
          )}
          <span>{kybBadge.label}</span>
        </span>
      </div>

      {/* Business KYB Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-white rounded-2xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Legal Business Name</div>
          <div className="text-base font-semibold text-slate-900 mt-1 truncate">
            {activeBusiness?.legalEntityName || activeBusiness?.displayName || 'Not provided'}
          </div>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Registration Number</div>
          <div className="text-base font-semibold text-slate-900 mt-1 truncate">
            {activeBusiness?.registrationNumber || 'Pending submission'}
          </div>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Settlement Currency</div>
          <div className="text-base font-semibold text-slate-900 mt-1">
            {activeBusiness?.defaultCurrency || snapshot.accounts[0]?.currency || 'GHS'}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
        >
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div
          role="status"
          className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800"
        >
          {successMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KYB Submission Form */}
        <form
          onSubmit={handleSubmitKyb}
          className="lg:col-span-7 p-6 bg-white rounded-2xl border border-slate-200 space-y-6"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <Building2 className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Company Registration &amp; Tax Information
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="kyb-legal-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Registered Legal Name
                </label>
                <input
                  id="kyb-legal-name"
                  type="text"
                  required
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="e.g. Kente Commerce Ltd"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="kyb-entity-type"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Business Entity Type
                </label>
                <select
                  id="kyb-entity-type"
                  value={entityType}
                  onChange={(e) => setEntityType(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {ENTITY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="kyb-reg-number"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Registration / Incorporation Number
                </label>
                <input
                  id="kyb-reg-number"
                  type="text"
                  required
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder="e.g. CS-192837465"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="kyb-tax-id"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Tax Identification Number (TIN / EIN / VAT)
                </label>
                <input
                  id="kyb-tax-id"
                  type="text"
                  required
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="e.g. C0098765432"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="kyb-country"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Country of Incorporation
                </label>
                <CountrySelectSheet
                  id="kyb-country"
                  value={countryCode}
                  options={kybCountryOptions}
                  loading={loadingCountries}
                  onChange={setCountryCode}
                  title="Select country"
                />
              </div>

              <div>
                <label
                  htmlFor="kyb-doc-ref"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Certificate / Filing Reference (Optional)
                </label>
                <input
                  id="kyb-doc-ref"
                  type="text"
                  value={incorporationDocumentRef}
                  onChange={(e) => setIncorporationDocumentRef(e.target.value)}
                  placeholder="e.g. RGD-CERT-2026-01"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="kyb-address"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Registered Business Address
              </label>
              <input
                id="kyb-address"
                type="text"
                required
                value={registeredAddress}
                onChange={(e) => setRegisteredAddress(e.target.value)}
                placeholder="Street, city, and postal code"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="kyb-website"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Business Website (Optional)
              </label>
              <input
                id="kyb-website"
                type="url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://yourbusiness.com"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="space-y-4 pt-2">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Beneficial Owner (UBO) Declaration
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="kyb-ubo-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Primary Beneficial Owner Full Name
                </label>
                <input
                  id="kyb-ubo-name"
                  type="text"
                  required
                  value={beneficialOwnerName}
                  onChange={(e) => setBeneficialOwnerName(e.target.value)}
                  placeholder="Full legal name"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="kyb-ubo-pct"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Ownership Share (%)
                </label>
                <input
                  id="kyb-ubo-pct"
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={beneficialOwnerOwnershipPct}
                  onChange={(e) => setBeneficialOwnerOwnershipPct(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="kyb-ubo-id"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Beneficial Owner Government ID Number
              </label>
              <input
                id="kyb-ubo-id"
                type="text"
                required
                value={beneficialOwnerIdNumber}
                onChange={(e) => setBeneficialOwnerIdNumber(e.target.value)}
                placeholder="National ID or Passport number (stored masked)"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting || !activeBusiness}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              {submitting ? 'Submitting...' : 'Submit KYB Verification'}
            </button>
          </div>
        </form>

        {/* KYB Submission History */}
        <div className="lg:col-span-5 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-slate-600" />
              <h2 className="text-base font-semibold text-slate-900">
                KYB Submission History
              </h2>
            </div>
            <span className="text-xs text-slate-500">{myKybCases.length}</span>
          </div>

          {myKybCases.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No business verification dossiers submitted yet. Complete the form to verify your business entity and beneficial owners.
            </p>
          ) : (
            <div className="space-y-3">
              {myKybCases.map((kb) => {
                const badge = formatVerificationStatus(kb.status);
                return (
                  <div
                    key={kb.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {kb.legalName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      Reg: {kb.registrationNumber} · TIN: {kb.taxId} · {kb.countryCode}
                    </div>
                    <div className="text-xs text-slate-600">
                      UBO: {kb.beneficialOwnerName} ({kb.beneficialOwnerOwnershipPct}%) · ID {kb.beneficialOwnerIdMasked}
                    </div>
                    <div className="text-xs text-slate-500">{kb.registeredAddress}</div>
                    {kb.reviewerNotes && (
                      <div className="text-xs text-slate-600 pt-1 border-t border-slate-200/70">
                        Reviewer note: {kb.reviewerNotes}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400">
                      Submitted {new Date(kb.submittedAt).toLocaleString()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
