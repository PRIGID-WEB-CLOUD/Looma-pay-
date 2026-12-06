import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, RefreshCw, Download, Plus, Trash2, CreditCard } from 'lucide-react';
import { apiFetch, readApiJson } from '../utils/api';
import { buildCardPreviewModel } from '../utils/cardPreview';
import { IssuedCardPreview } from './IssuedCardPreview';
import { LoomaTaxSection } from './LoomaTaxSection';
import { SettlementAccountsSection } from './SettlementAccountsSection';
import type { PlatformSnapshot } from '../types';

export type PlatformSuiteMode = 'personal' | 'business' | 'admin';

export type SuiteSection =
  | 'invoices'
  | 'marketplace'
  | 'splits'
  | 'fx'
  | 'beneficiaries'
  | 'disputes'
  | 'risk_disputes'
  | 'settlements'
  | 'treasury'
  | 'settlement_accounts'
  | 'tax'
  | 'virtual_accounts'
  | 'cards'
  | 'connect_truth';

interface PlatformSuiteViewProps {
  mode: PlatformSuiteMode;
  section: SuiteSection;
  snapshot: PlatformSnapshot;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
}

interface SplitAllocationDraft {
  id: string;
  connectedAccountId: string;
  grossMajor: string;
  feeBpsOverride: string;
}

const WALLET_CURRENCIES = ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES'] as const;

function parseMajorToMinorString(raw: string): string | null {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const minor = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (minor <= 0n) return null;
  return minor.toString();
}

function formatMinorDecimal(minor: bigint): string {
  const whole = minor / 100n;
  const frac = (minor % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${frac}`;
}

function getPageMeta(mode: PlatformSuiteMode, section: SuiteSection): { title: string; subtitle: string } {
  switch (section) {
    case 'invoices':
      return mode === 'admin'
        ? {
            title: 'Platform Invoices',
            subtitle: 'Audit merchant-issued invoices, hosted payment links, and settlement statuses.',
          }
        : {
            title: 'Invoicing',
            subtitle: 'Issue hosted payment invoices, download PDFs, and track customer settlements.',
          };
    case 'marketplace':
      return mode === 'admin'
        ? {
            title: 'Connected Merchants',
            subtitle: 'Review, approve, and oversee connected marketplace accounts.',
          }
        : {
            title: 'Marketplace',
            subtitle: 'Onboard connected sub-merchants, manage account status, and send direct transfers.',
          };
    case 'splits':
      return mode === 'admin'
        ? {
            title: 'Split Payments',
            subtitle: 'Audit multi-merchant split allocations, platform fees, and split refunds.',
          }
        : {
            title: 'Split Payments',
            subtitle: 'Route incoming funds across multiple connected merchants with automated fee deductions.',
          };
    case 'fx':
      return {
        title: 'FX',
        subtitle: 'Create currency quotes, lock exchange rates, and execute cross-currency wallet conversions.',
      };
    case 'beneficiaries':
      return mode === 'personal'
        ? {
            title: 'Beneficiaries',
            subtitle: 'Save, verify, and manage personal payout recipients across banks and mobile money.',
          }
        : {
            title: 'Beneficiaries',
            subtitle: 'Save, verify, and manage supplier and vendor payout destinations.',
          };
    case 'disputes':
      return {
        title: 'Disputes',
        subtitle: 'Review merchant chargebacks, ledger-held funds, and submit supporting evidence.',
      };
    case 'settlements':
      return {
        title: 'My Settlements',
        subtitle: 'Review your merchant settlement batches, net payouts, and rolling reserve rates.',
      };
    case 'virtual_accounts':
      return mode === 'personal'
        ? {
            title: 'Virtual Accounts',
            subtitle: 'Issue and manage personal virtual bank accounts linked to your currency wallets.',
          }
        : {
            title: 'Virtual Accounts',
            subtitle: 'Issue and manage dedicated collection virtual bank accounts for your business.',
          };
    case 'cards':
      return mode === 'personal'
        ? {
            title: 'Cards',
            subtitle: 'Register cardholders, issue virtual or physical cards, and control spending limits.',
          }
        : {
            title: 'Cards',
            subtitle: 'Register team cardholders, issue corporate expense cards, and enforce spend controls.',
          };
    case 'connect_truth':
      return {
        title: 'Connect Certification',
        subtitle: 'Adapter tier and verification status across all 386 Looma Pay Connect providers.',
      };
    case 'treasury':
      return {
        title: 'Global Treasury',
        subtitle: 'Multi-currency customer liabilities, held reserves, fee revenue, and settlement batches.',
      };
    case 'risk_disputes':
      return {
        title: 'AML Rules & Disputes',
        subtitle: 'Monitor active transaction velocity rules and adjudicate open merchant disputes.',
      };
    case 'tax':
      return mode === 'admin'
        ? {
            title: 'Looma Tax',
            subtitle: 'Configure statutory tax rules across 54 African countries, America, and Europe, and audit tax liabilities.',
          }
        : {
            title: 'Looma Tax',
            subtitle: 'Calculate multi-jurisdiction indirect tax, commit tax ledger records, and track tax liabilities.',
          };
    case 'settlement_accounts':
      return {
        title: 'Settlement Accounts',
        subtitle: 'Manage safeguarded currency pools, 56-market clearing routes, and 1-to-1 ledger parity.',
      };
  }
}

export function PlatformSuiteView({ mode, section, snapshot, onRefreshSnapshot }: PlatformSuiteViewProps) {
  const pageMeta = getPageMeta(mode, section);
  const [busy, setBusy] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const noticeRef = useRef<HTMLDivElement | null>(null);
  const evidenceFormRef = useRef<HTMLFormElement | null>(null);

  const ownedWallets = useMemo(() => {
    const bizId = snapshot.businesses[0]?.id;
    return snapshot.accounts.filter((a) =>
      mode === 'business' && bizId ? a.ownerId === bizId || a.ownerId === snapshot.user.id : a.ownerId === snapshot.user.id
    );
  }, [snapshot.accounts, snapshot.businesses, snapshot.user.id, mode]);

  const primaryCurrency = ownedWallets[0]?.currency || 'USD';
  const defaultFxDestCurrency = primaryCurrency === 'GHS' ? 'USD' : 'GHS';
  const defaultCountryCode =
    snapshot.user.countryCode && /^[A-Z]{2}$/i.test(snapshot.user.countryCode)
      ? snapshot.user.countryCode.toUpperCase()
      : 'GH';

  // Domain state
  const [invoices, setInvoices] = useState<any[]>([]);
  const [connectedAccounts, setConnectedAccounts] = useState<any[]>([]);
  const [splits, setSplits] = useState<any[]>([]);
  const [fxQuotes, setFxQuotes] = useState<any[]>([]);
  const [fxConversions, setFxConversions] = useState<any[]>([]);
  const [transferCurrencies, setTransferCurrencies] = useState<string[]>([...WALLET_CURRENCIES]);
  const [beneficiaries, setBeneficiaries] = useState<any[]>([]);
  const [amlRules, setAmlRules] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [liquidity, setLiquidity] = useState<any | null>(null);
  const [batches, setBatches] = useState<any[]>([]);
  const [virtualAccounts, setVirtualAccounts] = useState<any[]>([]);
  const [cardholders, setCardholders] = useState<any[]>([]);
  const [issuedCards, setIssuedCards] = useState<any[]>([]);
  const [certReport, setCertReport] = useState<any | null>(null);

  // Invoicing form
  const [invCustomerName, setInvCustomerName] = useState('');
  const [invCustomerEmail, setInvCustomerEmail] = useState('');
  const [invDescription, setInvDescription] = useState('');
  const [invAmountMajor, setInvAmountMajor] = useState('');
  const [invCurrency, setInvCurrency] = useState<string>(primaryCurrency);

  // Marketplace forms
  const [acctName, setAcctName] = useState('');
  const [acctEmail, setAcctEmail] = useState('');
  const [acctCountry, setAcctCountry] = useState<string>(defaultCountryCode);
  const [acctCurrency, setAcctCurrency] = useState<string>(primaryCurrency);
  const [acctSchedule, setAcctSchedule] = useState('DAILY');
  const [acctFeeBps, setAcctFeeBps] = useState('250');

  const [trConnectedId, setTrConnectedId] = useState('');
  const [trCurrency, setTrCurrency] = useState<string>(primaryCurrency);
  const [trAmountMajor, setTrAmountMajor] = useState('');
  const [trDescription, setTrDescription] = useState('');

  // Split payment form
  const [splitCurrency, setSplitCurrency] = useState<string>(primaryCurrency);
  const [splitRef, setSplitRef] = useState('');
  const [splitRows, setSplitRows] = useState<SplitAllocationDraft[]>([
    { id: 'row-1', connectedAccountId: '', grossMajor: '', feeBpsOverride: '' },
  ]);

  // FX forms
  const [fxSrcCurrency, setFxSrcCurrency] = useState<string>(primaryCurrency);
  const [fxDstCurrency, setFxDstCurrency] = useState<string>(defaultFxDestCurrency);
  const [fxAmountMajor, setFxAmountMajor] = useState('');
  const [fxConvertSourceWallet, setFxConvertSourceWallet] = useState<Record<string, string>>({});
  const [fxConvertDestWallet, setFxConvertDestWallet] = useState<Record<string, string>>({});

  // Beneficiaries form
  const [benName, setBenName] = useState('');
  const [benRail, setBenRail] = useState<'MOBILE_MONEY' | 'BANK_TRANSFER' | 'SWIFT'>('MOBILE_MONEY');
  const [benCurrency, setBenCurrency] = useState<string>(primaryCurrency);
  const [benCountry, setBenCountry] = useState<string>(defaultCountryCode);
  const [benDestination, setBenDestination] = useState('');
  const [benBankCode, setBenBankCode] = useState('');

  // Virtual Accounts form
  const [vaWalletId, setVaWalletId] = useState('');
  const [vaHolderName, setVaHolderName] = useState('');
  const [vaCountry, setVaCountry] = useState<string>(defaultCountryCode);

  // Cards forms
  const [chName, setChName] = useState('');
  const [chEmail, setChEmail] = useState('');
  const [chPhone, setChPhone] = useState('');
  const [chCountry, setChCountry] = useState<string>(defaultCountryCode);

  const [cardHolderId, setCardHolderId] = useState('');
  const [cardFundingWalletId, setCardFundingWalletId] = useState('');
  const [cardType, setCardType] = useState<'VIRTUAL' | 'PHYSICAL'>('VIRTUAL');
  const [cardBrand, setCardBrand] = useState<'VISA' | 'MASTERCARD'>('VISA');
  const [cardLimitMajor, setCardLimitMajor] = useState('');
  const [cardInterval, setCardInterval] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('MONTHLY');
  const [editCardLimit, setEditCardLimit] = useState<Record<string, string>>({});
  const [cardPreviewTarget, setCardPreviewTarget] = useState<'draft' | string>('draft');

  const cardPreviewModel = useMemo(() => {
    const selectedIssuedCard =
      cardPreviewTarget === 'draft'
        ? null
        : issuedCards.find((card) => card.id === cardPreviewTarget) ?? null;

    return buildCardPreviewModel({
      issuedCard: selectedIssuedCard,
      draft: {
        cardholderId: cardHolderId,
        fundingWalletId: cardFundingWalletId,
        cardType,
        brand: cardBrand,
        limitMajor: cardLimitMajor,
        spendingInterval: cardInterval,
        fallbackCardholderName: chName,
      },
      cardholders,
      wallets: ownedWallets,
    });
  }, [
    cardPreviewTarget,
    issuedCards,
    cardHolderId,
    cardFundingWalletId,
    cardType,
    cardBrand,
    cardLimitMajor,
    cardInterval,
    chName,
    cardholders,
    ownedWallets,
  ]);

  // Dispute evidence form (Business)
  const [evidenceDisputeId, setEvidenceDisputeId] = useState<string | null>(null);
  const [evidenceReceipt, setEvidenceReceipt] = useState('');
  const [evidenceDelivery, setEvidenceDelivery] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');

  // Admin: Invoices governance & credit notes
  const [adminInvQuery, setAdminInvQuery] = useState('');
  const [adminInvStatusFilter, setAdminInvStatusFilter] = useState('ALL');
  const [creditNoteAmounts, setCreditNoteAmounts] = useState<Record<string, string>>({});
  const [creditNoteReasons, setCreditNoteReasons] = useState<Record<string, string>>({});

  // Admin: Marketplace & Splits filtering
  const [adminConnectedQuery, setAdminConnectedQuery] = useState('');
  const [adminConnectedStatusFilter, setAdminConnectedStatusFilter] = useState('ALL');
  const [adminSplitQuery, setAdminSplitQuery] = useState('');
  const [adminSplitStatusFilter, setAdminSplitStatusFilter] = useState('ALL');
  const [expandedSplitIds, setExpandedSplitIds] = useState<Record<string, boolean>>({});

  // Admin: AML Rules & Risk Evaluation
  const [amlCode, setAmlCode] = useState('AML_CUSTOM_LIMIT');
  const [amlName, setAmlName] = useState('Custom High-Value Monitor');
  const [amlRuleType, setAmlRuleType] = useState<'SINGLE_TX_THRESHOLD' | 'VELOCITY_COUNT' | 'VELOCITY_VOLUME'>('SINGLE_TX_THRESHOLD');
  const [amlThresholdMajor, setAmlThresholdMajor] = useState('25000.00');
  const [amlWindowSeconds, setAmlWindowSeconds] = useState('300');
  const [amlMaxCount, setAmlMaxCount] = useState('8');
  const [amlAction, setAmlAction] = useState<'FLAG' | 'BLOCK'>('FLAG');
  const [evalSubjectId, setEvalSubjectId] = useState(snapshot.user.id);
  const [evalAmountMajor, setEvalAmountMajor] = useState('15000.00');
  const [evalCurrency, setEvalCurrency] = useState<string>(primaryCurrency);
  const [evalResult, setEvalResult] = useState<any | null>(null);

  // Admin: Global Treasury & Settlement Batches
  const [batchBusinessId, setBatchBusinessId] = useState(snapshot.businesses[0]?.id || '');
  const [batchAccountId, setBatchAccountId] = useState('');
  const [batchCurrency, setBatchCurrency] = useState<string>('GHS');
  const [batchGrossMajor, setBatchGrossMajor] = useState('50.00');
  const [batchReserveBps, setBatchReserveBps] = useState('500');
  const [batchSettleRefs, setBatchSettleRefs] = useState<Record<string, string>>({});
  const [batchFailReasons, setBatchFailReasons] = useState<Record<string, string>>({});

  // Admin: Connect Certification Wave filter & live probes
  const [connectWaveFilter, setConnectWaveFilter] = useState<'wave1' | 'wave2' | 'wave3' | 'all'>('wave1');
  const [connectSearchQuery, setConnectSearchQuery] = useState('');
  const [connectProbeResults, setConnectProbeResults] = useState<Record<string, any>>({});

  function showNotice(next: { type: 'ok' | 'err'; text: string }) {
    setNotice(next);
    window.requestAnimationFrame(() => {
      noticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  async function runAction(actionKey: string, fn: () => Promise<void>) {
    if (submittingAction) return;
    setSubmittingAction(actionKey);
    try {
      await fn();
    } catch (err: any) {
      showNotice({ type: 'err', text: err?.message || 'Unable to complete action. Please try again.' });
    } finally {
      setSubmittingAction(null);
    }
  }

  useEffect(() => {
    if (!vaWalletId && ownedWallets.length > 0) {
      setVaWalletId(ownedWallets[0].id);
    }
    if (!cardFundingWalletId && ownedWallets.length > 0) {
      setCardFundingWalletId(ownedWallets[0].id);
    }
    if (!vaHolderName) {
      setVaHolderName(
        mode === 'business' && snapshot.businesses[0]?.displayName
          ? snapshot.businesses[0].displayName
          : snapshot.user.fullName
      );
    }
    if (!chName) setChName(snapshot.user.fullName);
    if (!chEmail) setChEmail(snapshot.user.email);
    if (!chPhone && snapshot.user.phone) setChPhone(snapshot.user.phone);
  }, [ownedWallets, vaWalletId, cardFundingWalletId, vaHolderName, chName, chEmail, chPhone, mode, snapshot]);

  async function syncSnapshot() {
    try {
      const res = await apiFetch('/v1/platform/snapshot');
      if (res.ok) {
        onRefreshSnapshot(await readApiJson(res));
      }
    } catch {
      // Non-blocking
    }
  }

  async function loadSectionData(showRefreshFeedback = false) {
    try {
      setBusy(true);
      const loadErrors: string[] = [];
      const fetchJson = async (url: string, onSuccess: (data: any) => void) => {
        const res = await apiFetch(url);
        const data = await readApiJson(res);
        if (!res.ok) {
          loadErrors.push(data?.error || `Request to ${url} failed (HTTP ${res.status}).`);
          return;
        }
        onSuccess(data);
      };

      const tasks: Array<Promise<void>> = [];

      if (section === 'invoices' && (mode === 'business' || mode === 'admin')) {
        tasks.push(fetchJson('/v1/invoices', (d) => setInvoices(d.invoices || [])));
      }

      if (section === 'marketplace' && (mode === 'business' || mode === 'admin')) {
        tasks.push(
          fetchJson('/v1/connected-accounts', (d) => {
            const list = d.accounts || [];
            setConnectedAccounts(list);
            const activeList = list.filter((a: any) => a.status === 'ACTIVE');
            const currentStillActive = activeList.some((a: any) => a.id === trConnectedId);
            if (!currentStillActive) {
              if (activeList.length > 0) {
                setTrConnectedId(activeList[0].id);
                setTrCurrency(activeList[0].defaultCurrency);
              } else {
                setTrConnectedId('');
              }
            }
          })
        );
      }

      if (section === 'splits' && (mode === 'business' || mode === 'admin')) {
        tasks.push(
          fetchJson('/v1/connected-accounts', (d) => {
            const list = d.accounts || [];
            setConnectedAccounts(list);
            const firstActive = list.find((a: any) => a.status === 'ACTIVE');
            if (firstActive && !splitRows.some((r) => r.connectedAccountId)) {
              setSplitCurrency(firstActive.defaultCurrency);
            }
          }),
          fetchJson('/v1/marketplace/splits', (d) => setSplits(d.splits || []))
        );
      }

      if (section === 'fx' && (mode === 'personal' || mode === 'business')) {
        tasks.push(
          fetchJson('/v1/fx/quotes', (d) => setFxQuotes(d.quotes || [])),
          fetchJson('/v1/fx/conversions', (d) => setFxConversions(d.conversions || []))
        );
      }

      if (section === 'beneficiaries' && (mode === 'personal' || mode === 'business')) {
        tasks.push(
          fetchJson('/v1/currencies/capabilities', (caps) => {
            if (Array.isArray(caps.TRANSFER_SUPPORTED_CURRENCIES) && caps.TRANSFER_SUPPORTED_CURRENCIES.length > 0) {
              setTransferCurrencies(caps.TRANSFER_SUPPORTED_CURRENCIES);
            }
          }),
          fetchJson('/v1/beneficiaries', (d) => setBeneficiaries(d.beneficiaries || []))
        );
      }

      if (section === 'virtual_accounts' && (mode === 'personal' || mode === 'business')) {
        tasks.push(fetchJson('/v1/virtual-accounts', (d) => setVirtualAccounts(d.accounts || [])));
      }

      if (section === 'cards' && (mode === 'personal' || mode === 'business')) {
        tasks.push(
          fetchJson('/v1/issuing/cardholders', (d) => {
            const list = Array.isArray(d.cardholders) ? d.cardholders : [];
            setCardholders(list);
            setCardHolderId((prev) => {
              if (prev && list.some((c: any) => c.id === prev)) return prev;
              return list.length > 0 ? list[0].id : '';
            });
          }),
          fetchJson('/v1/issuing/cards', (d) => setIssuedCards(d.cards || []))
        );
      }

      if (section === 'disputes' && mode === 'business') {
        tasks.push(fetchJson('/v1/disputes', (d) => setDisputes(d.disputes || [])));
      }

      if (section === 'settlements' && mode === 'business') {
        tasks.push(fetchJson('/v1/settlements/batches', (d) => setBatches(d.batches || [])));
      }

      if (section === 'risk_disputes' && mode === 'admin') {
        tasks.push(
          fetchJson('/v1/risk/aml-rules', (d) => setAmlRules(d.rules || [])),
          fetchJson('/v1/disputes', (d) => setDisputes(d.disputes || []))
        );
      }

      if (section === 'treasury' && mode === 'admin') {
        tasks.push(
          fetchJson('/v1/treasury/liquidity', (d) => setLiquidity(d)),
          fetchJson('/v1/settlements/batches', (d) => setBatches(d.batches || []))
        );
      }

      if (section === 'connect_truth' && mode === 'admin') {
        tasks.push(fetchJson('/v1/connect/certification/report', (d) => setCertReport(d)));
      }

      await Promise.all(tasks);
      if (loadErrors.length > 0) {
        showNotice({ type: 'err', text: loadErrors[0] });
      } else if (showRefreshFeedback) {
        setRefreshTick((t) => t + 1);
        showNotice({ type: 'ok', text: `${pageMeta.title} refreshed.` });
      }
    } catch (err: any) {
      showNotice({ type: 'err', text: err?.message || 'Unable to load page data.' });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setNotice(null);
    setCardHolderId('');
    setCardPreviewTarget('draft');
    void loadSectionData(false);
  }, [snapshot.user.id, mode, section]);

  // --- Handlers ---
  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!invCustomerName.trim() || !invCustomerEmail.includes('@') || !invDescription.trim()) {
      showNotice({ type: 'err', text: 'Enter customer name, valid email, and line item description.' });
      return;
    }
    const minor = parseMajorToMinorString(invAmountMajor);
    if (!minor) {
      showNotice({ type: 'err', text: 'Enter a valid positive numeric amount (e.g. 250.00).' });
      return;
    }
    await runAction('create_invoice', async () => {
      const res = await apiFetch('/v1/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: invCustomerName.trim(),
          customerEmail: invCustomerEmail.trim(),
          currency: invCurrency,
          autoFinalize: true,
          items: [{ description: invDescription.trim(), quantity: 1, unitAmountMinor: minor, taxRateBps: 0 }],
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Failed to create invoice.' });
        return;
      }
      setInvCustomerName('');
      setInvCustomerEmail('');
      setInvDescription('');
      setInvAmountMajor('');
      showNotice({ type: 'ok', text: `Invoice ${data.invoice.invoiceNumber} created and opened.` });
      await loadSectionData(false);
    });
  }

  async function handleCreateConnectedAccount(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!acctName.trim() || !acctEmail.includes('@')) {
      showNotice({ type: 'err', text: 'Enter a valid merchant name and email address.' });
      return;
    }
    if (!/^[A-Z]{2}$/.test(acctCountry.trim().toUpperCase())) {
      showNotice({ type: 'err', text: 'Enter a valid 2-letter country code (e.g. GH, US, NG).' });
      return;
    }
    await runAction('create_connected', async () => {
      const res = await apiFetch('/v1/connected-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: acctName.trim(),
          email: acctEmail.trim(),
          countryCode: acctCountry.trim().toUpperCase(),
          defaultCurrency: acctCurrency,
          payoutSchedule: acctSchedule,
          platformFeeBps: Number(acctFeeBps) || 250,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Failed to create connected account.' });
        return;
      }
      setAcctName('');
      setAcctEmail('');
      showNotice({ type: 'ok', text: `Connected account ${data.account.displayName} onboarded.` });
      await loadSectionData(false);
    });
  }

  async function handleActivateConnectedAccount(id: string) {
    setNotice(null);
    await runAction(`activate_${id}`, async () => {
      const res = await apiFetch(`/v1/connected-accounts/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ACTIVE', kycStatus: 'VERIFIED' }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to activate account.' });
        return;
      }
      if (!trConnectedId) {
        setTrConnectedId(data.account.id);
        setTrCurrency(data.account.defaultCurrency);
      }
      showNotice({ type: 'ok', text: `${data.account.displayName} is now ACTIVE.` });
      await loadSectionData(false);
    });
  }

  async function handleMarketplaceTransfer(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!trConnectedId) {
      showNotice({
        type: 'err',
        text: 'Select an active connected merchant first. Onboard and approve a merchant above if none are active.',
      });
      return;
    }
    const minor = parseMajorToMinorString(trAmountMajor);
    if (!minor) {
      showNotice({ type: 'err', text: 'Enter a valid positive transfer amount (e.g. 150.00).' });
      return;
    }
    await runAction('marketplace_transfer', async () => {
      const res = await apiFetch('/v1/marketplace/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectedAccountId: trConnectedId,
          currency: trCurrency,
          amountMinor: minor,
          description: trDescription.trim() || 'Marketplace merchant transfer',
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Transfer to connected account failed.' });
        return;
      }
      setTrAmountMajor('');
      setTrDescription('');
      showNotice({ type: 'ok', text: `Transfer ${data.transfer.id} completed.` });
      await Promise.all([loadSectionData(false), syncSnapshot()]);
    });
  }

  async function handleExecuteSplit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (activeConnectedAccounts.length === 0) {
      showNotice({
        type: 'err',
        text: 'No active connected merchants yet. Onboard and approve at least one merchant in Marketplace first.',
      });
      return;
    }
    const allocations: Array<{
      connectedAccountId: string;
      grossShareMinor: string;
      platformFeeBpsOverride?: number;
    }> = [];

    for (const row of splitRows) {
      if (!row.connectedAccountId) {
        showNotice({ type: 'err', text: 'Select a connected merchant for every split allocation.' });
        return;
      }
      const minor = parseMajorToMinorString(row.grossMajor);
      if (!minor) {
        showNotice({ type: 'err', text: 'Enter a valid positive gross share amount for every allocation.' });
        return;
      }
      allocations.push({
        connectedAccountId: row.connectedAccountId,
        grossShareMinor: minor,
        ...(row.feeBpsOverride.trim() !== '' ? { platformFeeBpsOverride: Number(row.feeBpsOverride) } : {}),
      });
    }

    await runAction('execute_split', async () => {
      const res = await apiFetch('/v1/marketplace/splits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: splitCurrency,
          reference: splitRef.trim() || undefined,
          allocations,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Split payment execution failed.' });
        return;
      }
      setSplitRef('');
      setSplitRows([{ id: `row-${Date.now()}`, connectedAccountId: '', grossMajor: '', feeBpsOverride: '' }]);
      showNotice({ type: 'ok', text: `Split payment ${data.split.reference} executed.` });
      await Promise.all([loadSectionData(false), syncSnapshot()]);
    });
  }

  async function handleRefundSplit(splitId: string, currency: string) {
    setNotice(null);
    await runAction(`refund_${splitId}`, async () => {
      const res = await apiFetch(`/v1/marketplace/splits/${encodeURIComponent(splitId)}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currency, reason: 'Merchant split refund' }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Split refund failed.' });
        return;
      }
      showNotice({ type: 'ok', text: `Split payment ${data.split.reference} refunded.` });
      await Promise.all([loadSectionData(false), syncSnapshot()]);
    });
  }

  async function handleCreateFxQuote(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (fxSrcCurrency === fxDstCurrency) {
      showNotice({ type: 'err', text: 'Select two different currencies for an FX quote.' });
      return;
    }
    const minor = parseMajorToMinorString(fxAmountMajor);
    if (!minor) {
      showNotice({ type: 'err', text: 'Enter a valid positive source amount (e.g. 100.00).' });
      return;
    }
    await runAction('create_fx_quote', async () => {
      const res = await apiFetch('/v1/fx/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCurrency: fxSrcCurrency,
          destinationCurrency: fxDstCurrency,
          sourceAmountMinor: minor,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to create FX quote.' });
        return;
      }
      setFxAmountMajor('');
      showNotice({
        type: 'ok',
        text: `FX quote ${data.quote.id} created (${data.quote.formattedSourceAmount} → ${data.quote.formattedDestinationAmount}).`,
      });
      await loadSectionData(false);
    });
  }

  async function handleLockFxQuote(quoteId: string) {
    setNotice(null);
    await runAction(`lock_fx_${quoteId}`, async () => {
      const res = await apiFetch(`/v1/fx/quotes/${encodeURIComponent(quoteId)}/lock`, { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to lock FX quote.' });
        return;
      }
      showNotice({ type: 'ok', text: `FX quote ${data.quote.id} locked.` });
      await loadSectionData(false);
    });
  }

  async function handleExecuteFxConversion(quote: any) {
    setNotice(null);
    const srcWalletId =
      fxConvertSourceWallet[quote.id] ||
      ownedWallets.find((w) => w.currency === quote.sourceCurrency)?.id ||
      '';
    const dstWalletId =
      fxConvertDestWallet[quote.id] ||
      ownedWallets.find((w) => w.currency === quote.destinationCurrency)?.id ||
      '';
    if (!srcWalletId || !dstWalletId) {
      showNotice({
        type: 'err',
        text: `You need both a ${quote.sourceCurrency} wallet and a ${quote.destinationCurrency} wallet to convert. Open the missing wallet in Accounts first.`,
      });
      return;
    }
    await runAction(`convert_fx_${quote.id}`, async () => {
      const res = await apiFetch('/v1/fx/conversions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quoteId: quote.id,
          sourceAccountId: srcWalletId,
          destinationAccountId: dstWalletId,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'FX conversion failed.' });
        return;
      }
      showNotice({ type: 'ok', text: `FX conversion ${data.conversion.id} completed.` });
      await Promise.all([loadSectionData(false), syncSnapshot()]);
    });
  }

  async function handleCreateBeneficiary(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!benName.trim() || !benDestination.trim()) {
      showNotice({ type: 'err', text: 'Enter the recipient name and destination account, phone, or IBAN.' });
      return;
    }
    if (!/^[A-Z]{2}$/.test(benCountry.trim().toUpperCase())) {
      showNotice({ type: 'err', text: 'Enter a valid 2-letter country code (e.g. GH, US, NG).' });
      return;
    }
    await runAction('create_beneficiary', async () => {
      const res = await apiFetch('/v1/beneficiaries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: benName.trim(),
          rail: benRail,
          currency: benCurrency,
          countryCode: benCountry.trim().toUpperCase(),
          destinationIdentifier: benDestination.trim(),
          bankCode: benBankCode.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Failed to add beneficiary.' });
        return;
      }
      setBenName('');
      setBenDestination('');
      setBenBankCode('');
      showNotice({ type: 'ok', text: `Beneficiary ${data.beneficiary.name} saved.` });
      await loadSectionData(false);
    });
  }

  async function handleVerifyBeneficiary(id: string) {
    setNotice(null);
    await runAction(`verify_ben_${id}`, async () => {
      const res = await apiFetch(`/v1/beneficiaries/${encodeURIComponent(id)}/verify`, { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to verify beneficiary.' });
        return;
      }
      showNotice({ type: 'ok', text: `Beneficiary ${data.beneficiary.name} verified.` });
      await loadSectionData(false);
    });
  }

  async function handleDeleteBeneficiary(id: string) {
    setNotice(null);
    await runAction(`delete_ben_${id}`, async () => {
      const res = await apiFetch(`/v1/beneficiaries/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to delete beneficiary.' });
        return;
      }
      showNotice({ type: 'ok', text: 'Beneficiary removed.' });
      await loadSectionData(false);
    });
  }

  async function handleIssueVirtualAccount(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const wallet = ownedWallets.find((w) => w.id === vaWalletId);
    if (!wallet) {
      showNotice({ type: 'err', text: 'Select a valid wallet to link this virtual account.' });
      return;
    }
    if (!vaHolderName.trim()) {
      showNotice({ type: 'err', text: 'Enter the account holder name.' });
      return;
    }
    if (!/^[A-Z]{2}$/.test(vaCountry.trim().toUpperCase())) {
      showNotice({ type: 'err', text: 'Enter a valid 2-letter country code (e.g. GH, US, GB).' });
      return;
    }
    await runAction('issue_va', async () => {
      const res = await apiFetch('/v1/virtual-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          financialAccountId: wallet.id,
          accountHolderName: vaHolderName.trim(),
          currency: wallet.currency,
          countryCode: vaCountry.trim().toUpperCase(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to issue virtual account.' });
        return;
      }
      showNotice({ type: 'ok', text: `Virtual account ${data.account.accountNumber} issued.` });
      await loadSectionData(false);
    });
  }

  async function handleCloseVirtualAccount(id: string) {
    setNotice(null);
    await runAction(`close_va_${id}`, async () => {
      const res = await apiFetch(`/v1/virtual-accounts/${encodeURIComponent(id)}/close`, { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to close virtual account.' });
        return;
      }
      showNotice({ type: 'ok', text: `Virtual account ${data.account.accountNumber} closed.` });
      await loadSectionData(false);
    });
  }

  async function handleCreateCardholder(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!chName.trim() || !chEmail.includes('@') || !chPhone.trim()) {
      showNotice({ type: 'err', text: 'Enter full name, valid email, and phone number to register a cardholder.' });
      return;
    }
    if (!/^[A-Z]{2}$/.test(chCountry.trim().toUpperCase())) {
      showNotice({ type: 'err', text: 'Enter a valid 2-letter country code (e.g. GH, US).' });
      return;
    }
    await runAction('create_cardholder', async () => {
      const res = await apiFetch('/v1/issuing/cardholders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: chName.trim(),
          email: chEmail.trim(),
          phone: chPhone.trim(),
          countryCode: chCountry.trim().toUpperCase(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to register cardholder.' });
        return;
      }
      const createdCardholder = data.cardholder;
      setCardholders((prev) => [
        createdCardholder,
        ...prev.filter((c) => c.id !== createdCardholder.id),
      ]);
      setCardHolderId(createdCardholder.id);
      setCardPreviewTarget('draft');
      showNotice({ type: 'ok', text: `Cardholder ${createdCardholder.fullName} registered.` });
      await loadSectionData(false);
    });
  }

  async function handleIssueCard(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!cardHolderId) {
      showNotice({ type: 'err', text: 'Register or select a cardholder above before issuing a card.' });
      return;
    }
    const wallet = ownedWallets.find((w) => w.id === cardFundingWalletId);
    if (!wallet) {
      showNotice({ type: 'err', text: 'Select a funding wallet for the card.' });
      return;
    }
    const limitMinor = parseMajorToMinorString(cardLimitMajor);
    if (!limitMinor) {
      showNotice({ type: 'err', text: 'Enter a valid positive spending limit (e.g. 500.00).' });
      return;
    }
    await runAction('issue_card', async () => {
      const res = await apiFetch('/v1/issuing/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardholderId: cardHolderId,
          fundingAccountId: wallet.id,
          cardType,
          brand: cardBrand,
          currency: wallet.currency,
          spendingLimitMinor: limitMinor,
          spendingInterval: cardInterval,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to issue card.' });
        return;
      }
      const createdCard = data.card;
      setIssuedCards((prev) => [
        createdCard,
        ...prev.filter((c) => c.id !== createdCard.id),
      ]);
      setCardPreviewTarget(createdCard.id);
      setCardLimitMajor('');
      showNotice({ type: 'ok', text: `${createdCard.brand} card ****${createdCard.last4} issued.` });
      await loadSectionData(false);
    });
  }

  async function handleUpdateCardStatus(cardId: string, status: 'ACTIVE' | 'FROZEN' | 'CANCELLED') {
    setNotice(null);
    await runAction(`card_status_${cardId}_${status}`, async () => {
      const res = await apiFetch(`/v1/issuing/cards/${encodeURIComponent(cardId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to update card status.' });
        return;
      }
      if (data.card) {
        setIssuedCards((prev) => prev.map((c) => (c.id === data.card.id ? data.card : c)));
      }
      showNotice({ type: 'ok', text: `Card ****${data.card.last4} is now ${data.card.status}.` });
      await loadSectionData(false);
    });
  }

  async function handleUpdateCardLimit(cardId: string) {
    setNotice(null);
    const limitMinor = parseMajorToMinorString(editCardLimit[cardId] || '');
    if (!limitMinor) {
      showNotice({ type: 'err', text: 'Enter a valid positive spending limit (e.g. 1000.00).' });
      return;
    }
    await runAction(`card_limit_${cardId}`, async () => {
      const res = await apiFetch(`/v1/issuing/cards/${encodeURIComponent(cardId)}/controls`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spendingLimitMinor: limitMinor }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to update card controls.' });
        return;
      }
      if (data.card) {
        setIssuedCards((prev) => prev.map((c) => (c.id === data.card.id ? data.card : c)));
      }
      setEditCardLimit((prev) => ({ ...prev, [cardId]: '' }));
      showNotice({ type: 'ok', text: `Updated spending limit to ${data.card.formattedSpendingLimit}.` });
      await loadSectionData(false);
    });
  }

  async function handleSubmitDisputeEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!evidenceDisputeId) return;
    setNotice(null);
    if (!evidenceReceipt.trim()) {
      showNotice({ type: 'err', text: 'Enter a receipt reference before submitting evidence.' });
      return;
    }
    await runAction('submit_evidence', async () => {
      const res = await apiFetch(`/v1/disputes/${encodeURIComponent(evidenceDisputeId)}/evidence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiptReference: evidenceReceipt.trim(),
          deliveryProof: evidenceDelivery.trim(),
          notes: evidenceNotes.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to submit evidence.' });
        return;
      }
      setEvidenceDisputeId(null);
      setEvidenceReceipt('');
      setEvidenceDelivery('');
      setEvidenceNotes('');
      showNotice({ type: 'ok', text: `Evidence submitted for dispute ${data.dispute.id}.` });
      await loadSectionData(false);
    });
  }

  async function handleResolveDispute(disputeId: string, outcome: 'WON' | 'LOST') {
    setNotice(null);
    await runAction(`resolve_dispute_${disputeId}_${outcome}`, async () => {
      const res = await apiFetch(`/v1/disputes/${encodeURIComponent(disputeId)}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to resolve dispute.' });
        return;
      }
      showNotice({ type: 'ok', text: `Dispute ${disputeId} resolved as ${outcome}.` });
      await loadSectionData(false);
    });
  }

  async function handleSweepOverdueInvoices() {
    setNotice(null);
    await runAction('sweep_overdue_invoices', async () => {
      const res = await apiFetch('/v1/invoices/sweep-overdue', { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to sweep overdue invoices.' });
        return;
      }
      showNotice({
        type: 'ok',
        text: `Overdue sweep complete: ${data.overdueCount ?? 0} invoice(s) marked OVERDUE.`,
      });
      await loadSectionData(false);
    });
  }

  async function handleInvoiceGovernanceAction(
    invoiceId: string,
    action: 'send' | 'void' | 'uncollectible'
  ) {
    setNotice(null);
    await runAction(`inv_${action}_${invoiceId}`, async () => {
      const res = await apiFetch(`/v1/invoices/${encodeURIComponent(invoiceId)}/${action}`, {
        method: 'POST',
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || `Unable to ${action} invoice.` });
        return;
      }
      showNotice({
        type: 'ok',
        text:
          action === 'send'
            ? `Invoice ${data.invoice.invoiceNumber} finalized/sent.`
            : action === 'void'
            ? `Invoice ${data.invoice.invoiceNumber} voided.`
            : `Invoice ${data.invoice.invoiceNumber} marked uncollectible.`,
      });
      await loadSectionData(false);
    });
  }

  async function handleIssueCreditNote(invoiceId: string) {
    setNotice(null);
    const amountMinor = parseMajorToMinorString(creditNoteAmounts[invoiceId] || '');
    if (!amountMinor) {
      showNotice({ type: 'err', text: 'Enter a valid positive credit note amount.' });
      return;
    }
    await runAction(`credit_note_${invoiceId}`, async () => {
      const res = await apiFetch(`/v1/invoices/${encodeURIComponent(invoiceId)}/credit-notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountMinor,
          reason: creditNoteReasons[invoiceId]?.trim() || 'Administrative invoice adjustment',
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to issue credit note.' });
        return;
      }
      setCreditNoteAmounts((prev) => ({ ...prev, [invoiceId]: '' }));
      setCreditNoteReasons((prev) => ({ ...prev, [invoiceId]: '' }));
      showNotice({
        type: 'ok',
        text: `Credit note ${data.creditNote.creditNoteNumber} issued for ${data.creditNote.formattedAmount}.`,
      });
      await loadSectionData(false);
    });
  }

  async function handleConnectedAccountStatus(
    id: string,
    status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED'
  ) {
    setNotice(null);
    await runAction(`ca_status_${id}_${status}`, async () => {
      const res = await apiFetch(`/v1/connected-accounts/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          ...(status === 'ACTIVE' ? { kycStatus: 'VERIFIED' } : {}),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to update connected account status.' });
        return;
      }
      showNotice({ type: 'ok', text: `${data.account.displayName} updated to ${data.account.status}.` });
      await loadSectionData(false);
    });
  }

  async function handleUpsertAmlRule(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!amlCode.trim() || !amlName.trim()) {
      showNotice({ type: 'err', text: 'Enter an AML rule code and name.' });
      return;
    }
    let thresholdMinor: string | undefined;
    if (amlRuleType === 'SINGLE_TX_THRESHOLD' || amlRuleType === 'VELOCITY_VOLUME') {
      const parsed = parseMajorToMinorString(amlThresholdMajor);
      if (!parsed) {
        showNotice({ type: 'err', text: 'Enter a valid positive threshold amount.' });
        return;
      }
      thresholdMinor = parsed;
    }
    await runAction('upsert_aml_rule', async () => {
      const res = await apiFetch('/v1/risk/aml-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: amlCode.trim().toUpperCase(),
          name: amlName.trim(),
          ruleType: amlRuleType,
          thresholdMinor,
          windowSeconds: amlRuleType !== 'SINGLE_TX_THRESHOLD' ? Number(amlWindowSeconds) || 300 : undefined,
          maxCount: amlRuleType === 'VELOCITY_COUNT' ? Number(amlMaxCount) || 10 : undefined,
          action: amlAction,
          enabled: true,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to save AML rule.' });
        return;
      }
      showNotice({ type: 'ok', text: `AML rule ${data.rule.code} saved.` });
      await loadSectionData(false);
    });
  }

  async function handleToggleAmlRule(rule: any) {
    setNotice(null);
    await runAction(`toggle_aml_${rule.id}`, async () => {
      const res = await apiFetch('/v1/risk/aml-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: rule.id,
          code: rule.code,
          name: rule.name,
          ruleType: rule.ruleType,
          thresholdMinor: rule.thresholdMinor,
          windowSeconds: rule.windowSeconds,
          maxCount: rule.maxCount,
          action: rule.action,
          enabled: !rule.enabled,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to toggle AML rule.' });
        return;
      }
      showNotice({
        type: 'ok',
        text: `AML rule ${data.rule.code} ${data.rule.enabled ? 'enabled' : 'disabled'}.`,
      });
      await loadSectionData(false);
    });
  }

  async function handleEvaluateRisk(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const minor = parseMajorToMinorString(evalAmountMajor);
    if (!minor) {
      showNotice({ type: 'err', text: 'Enter a valid positive evaluation amount.' });
      return;
    }
    await runAction('eval_risk', async () => {
      const res = await apiFetch('/v1/risk/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectId: evalSubjectId || snapshot.user.id,
          amountMinor: minor,
          currency: evalCurrency,
          recordEvent: false,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Risk evaluation failed.' });
        return;
      }
      setEvalResult(data.evaluation);
      showNotice({
        type: 'ok',
        text: `Risk evaluation decision: ${data.evaluation.decision} (score ${data.evaluation.riskScore}).`,
      });
    });
  }

  async function handleCreateSettlementBatch(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const grossMinor = parseMajorToMinorString(batchGrossMajor);
    if (!grossMinor) {
      showNotice({ type: 'err', text: 'Enter a valid positive gross settlement amount.' });
      return;
    }
    const targetAcc =
      snapshot.accounts.find((a) => a.id === batchAccountId) ||
      snapshot.accounts.find((a) => a.ownerType === 'BUSINESS' && a.currency === batchCurrency);
    if (!targetAcc) {
      showNotice({
        type: 'err',
        text: `Select an eligible ${batchCurrency} merchant account for settlement batching.`,
      });
      return;
    }
    await runAction('create_settlement_batch', async () => {
      const res = await apiFetch('/v1/settlements/batches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: batchCurrency,
          reserveRateBps: Number(batchReserveBps) || 500,
          entries: [
            {
              businessId: batchBusinessId || targetAcc.ownerId,
              merchantAccountId: targetAcc.id,
              grossMinor,
            },
          ],
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to create settlement batch.' });
        return;
      }
      showNotice({
        type: 'ok',
        text: `Settlement batch ${data.batch.batchReference} created (${data.batch.formattedTotalNetPayout} net).`,
      });
      await Promise.all([loadSectionData(false), syncSnapshot()]);
    });
  }

  async function handleSettleBatch(batchId: string) {
    setNotice(null);
    await runAction(`settle_batch_${batchId}`, async () => {
      const res = await apiFetch(`/v1/settlements/batches/${encodeURIComponent(batchId)}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerSettlementRef: batchSettleRefs[batchId]?.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to mark batch settled.' });
        return;
      }
      showNotice({ type: 'ok', text: `Batch ${data.batch.batchReference} marked SETTLED.` });
      await Promise.all([loadSectionData(false), syncSnapshot()]);
    });
  }

  async function handleFailReverseBatch(batchId: string) {
    setNotice(null);
    await runAction(`fail_batch_${batchId}`, async () => {
      const res = await apiFetch(
        `/v1/settlements/batches/${encodeURIComponent(batchId)}/fail-reverse`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            failureReason:
              batchFailReasons[batchId]?.trim() || 'Administrative settlement reversal',
          }),
        }
      );
      const data = await readApiJson(res);
      if (!res.ok) {
        showNotice({ type: 'err', text: data?.error || 'Unable to reverse batch.' });
        return;
      }
      showNotice({ type: 'ok', text: `Batch ${data.batch.batchReference} reversed to merchant ledger.` });
      await Promise.all([loadSectionData(false), syncSnapshot()]);
    });
  }

  async function handleProbeConnectProvider(providerId: string) {
    setNotice(null);
    await runAction(`probe_connect_${providerId}`, async () => {
      const res = await apiFetch(`/v1/connect/certification/probe/${encodeURIComponent(providerId)}`, {
        method: 'POST',
      });
      const data = await readApiJson(res);
      setConnectProbeResults((prev) => ({
        ...prev,
        [providerId]: { httpStatus: res.status, ...data },
      }));
      if (res.ok && data.status === 'SANDBOX_PROBE_PASSED') {
        showNotice({ type: 'ok', text: `Connector ${providerId} sandbox probe passed.` });
      } else {
        showNotice({
          type: 'err',
          text: data?.error || `Connector ${providerId} returned ${data?.status || `HTTP ${res.status}`}.`,
        });
      }
    });
  }

  // Computed split total in pure BigInt minor units
  const splitGrossTotalMinor = useMemo(() => {
    let total = 0n;
    for (const r of splitRows) {
      const m = parseMajorToMinorString(r.grossMajor);
      if (m) total += BigInt(m);
    }
    return total;
  }, [splitRows]);

  const activeConnectedAccounts = useMemo(
    () => connectedAccounts.filter((a) => a.status === 'ACTIVE'),
    [connectedAccounts]
  );

  return (
    <div className="space-y-6">
      {/* Focused Single-Page Header */}
      <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5 mb-1">
            <span>Platform Suite</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-700">{pageMeta.title}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{pageMeta.title}</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">{pageMeta.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadSectionData(true)}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          {busy ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {notice && (
        <div
          ref={noticeRef}
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 1. INVOICING */}
      {section === 'invoices' && (
        <div className={`grid grid-cols-1 ${mode === 'business' ? 'lg:grid-cols-3' : ''} gap-6`}>
          {mode === 'business' && (
            <form
              noValidate
              onSubmit={handleCreateInvoice}
              className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Create & Finalize Invoice</h2>
              <div>
                <label htmlFor="suite-inv-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Name
                </label>
                <input
                  id="suite-inv-name"
                  required
                  value={invCustomerName}
                  onChange={(e) => setInvCustomerName(e.target.value)}
                  placeholder="Ama Mensah Ltd"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="suite-inv-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Email
                </label>
                <input
                  id="suite-inv-email"
                  type="email"
                  required
                  value={invCustomerEmail}
                  onChange={(e) => setInvCustomerEmail(e.target.value)}
                  placeholder="billing@amamensah.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="suite-inv-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Line Item Description
                </label>
                <input
                  id="suite-inv-desc"
                  required
                  value={invDescription}
                  onChange={(e) => setInvDescription(e.target.value)}
                  placeholder="Monthly Logistics Settlement"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="suite-inv-amt" className="block text-xs font-medium text-slate-700 mb-1">
                    Amount
                  </label>
                  <input
                    id="suite-inv-amt"
                    required
                    value={invAmountMajor}
                    onChange={(e) => setInvAmountMajor(e.target.value)}
                    placeholder="250.00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="suite-inv-ccy" className="block text-xs font-medium text-slate-700 mb-1">
                    Currency
                  </label>
                  <select
                    id="suite-inv-ccy"
                    value={invCurrency}
                    onChange={(e) => setInvCurrency(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {WALLET_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={submittingAction === 'create_invoice'}
                className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
              >
                {submittingAction === 'create_invoice' ? 'Issuing Invoice...' : 'Issue Invoice'}
              </button>
            </form>
          )}

          <div
            className={`${mode === 'business' ? 'lg:col-span-2' : ''} bg-white rounded-xl border border-slate-200 p-6 space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                {mode === 'admin'
                  ? `All Platform Invoices (${invoices.length})`
                  : `Issued Invoices (${invoices.length})`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Search invoices"
                  value={adminInvQuery}
                  onChange={(e) => setAdminInvQuery(e.target.value)}
                  placeholder="Search invoice..."
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  aria-label="Filter invoices by status"
                  value={adminInvStatusFilter}
                  onChange={(e) => setAdminInvStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="OPEN">OPEN</option>
                  <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
                  <option value="OVERDUE">OVERDUE</option>
                  <option value="PAID">PAID</option>
                  <option value="VOID">VOID</option>
                  <option value="UNCOLLECTIBLE">UNCOLLECTIBLE</option>
                </select>
                {mode === 'admin' && (
                  <button
                    type="button"
                    disabled={submittingAction === 'sweep_overdue_invoices'}
                    onClick={() => void handleSweepOverdueInvoices()}
                    className="rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    {submittingAction === 'sweep_overdue_invoices' ? 'Sweeping...' : 'Sweep Overdue'}
                  </button>
                )}
              </div>
            </div>
            {invoices.length === 0 ? (
              <p className="text-sm text-slate-500">No invoices created yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {invoices
                  .filter((inv) => {
                    const matchSt =
                      adminInvStatusFilter === 'ALL' || inv.status === adminInvStatusFilter;
                    const q = adminInvQuery.trim().toLowerCase();
                    const matchQ =
                      q === '' ||
                      String(inv.invoiceNumber || '').toLowerCase().includes(q) ||
                      String(inv.customerName || '').toLowerCase().includes(q) ||
                      String(inv.customerEmail || '').toLowerCase().includes(q);
                    return matchSt && matchQ;
                  })
                  .map((inv) => {
                    const canSend = inv.status === 'DRAFT' || inv.status === 'OPEN' || inv.status === 'OVERDUE';
                    const canVoid =
                      inv.status !== 'VOID' &&
                      inv.status !== 'PAID' &&
                      BigInt(inv.amountPaidMinor || '0') === 0n;
                    const canUncollectible =
                      inv.status === 'OPEN' ||
                      inv.status === 'OVERDUE' ||
                      inv.status === 'PARTIALLY_PAID';
                    const canCreditNote = inv.status !== 'DRAFT' && inv.status !== 'VOID';
                    return (
                      <div key={inv.id} className="py-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {inv.invoiceNumber} — {inv.customerName}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {inv.customerEmail} · Due {new Date(inv.dueDate).toLocaleDateString()} · Status:{' '}
                              <span className="font-semibold text-slate-700">{inv.status}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-sm font-bold text-slate-900 tabular-nums">
                              {inv.formattedAmountDue}
                            </span>
                            <a
                              href={`/invoice/${inv.publicToken}`}
                              className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
                            >
                              Hosted Page
                            </a>
                            <a
                              href={`/v1/public/invoices/${inv.publicToken}/pdf`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              PDF
                            </a>
                          </div>
                        </div>
                        {mode === 'admin' && (canSend || canVoid || canUncollectible || canCreditNote) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {canSend && (
                              <button
                                type="button"
                                disabled={submittingAction !== null}
                                onClick={() => void handleInvoiceGovernanceAction(inv.id, 'send')}
                                className="rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-2.5 py-1 text-xs font-semibold"
                              >
                                {inv.status === 'DRAFT' ? 'Finalize & Send' : 'Resend'}
                              </button>
                            )}
                            {canVoid && (
                              <button
                                type="button"
                                disabled={submittingAction !== null}
                                onClick={() => void handleInvoiceGovernanceAction(inv.id, 'void')}
                                className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-2.5 py-1 text-xs font-semibold"
                              >
                                Void
                              </button>
                            )}
                            {canUncollectible && (
                              <button
                                type="button"
                                disabled={submittingAction !== null}
                                onClick={() =>
                                  void handleInvoiceGovernanceAction(inv.id, 'uncollectible')
                                }
                                className="rounded-lg border border-amber-200 hover:bg-amber-50 disabled:opacity-60 text-amber-800 px-2.5 py-1 text-xs font-semibold"
                              >
                                Mark Uncollectible
                              </button>
                            )}
                            {canCreditNote && (
                              <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                                <input
                                  aria-label={`Credit note amount for ${inv.invoiceNumber}`}
                                  placeholder={`Credit (${inv.currency})`}
                                  value={creditNoteAmounts[inv.id] || ''}
                                  onChange={(e) =>
                                    setCreditNoteAmounts((prev) => ({
                                      ...prev,
                                      [inv.id]: e.target.value,
                                    }))
                                  }
                                  className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-xs font-mono"
                                />
                                <input
                                  aria-label={`Credit note reason for ${inv.invoiceNumber}`}
                                  placeholder="Reason..."
                                  value={creditNoteReasons[inv.id] || ''}
                                  onChange={(e) =>
                                    setCreditNoteReasons((prev) => ({
                                      ...prev,
                                      [inv.id]: e.target.value,
                                    }))
                                  }
                                  className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={submittingAction !== null}
                                  onClick={() => void handleIssueCreditNote(inv.id)}
                                  className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-2.5 py-1 text-xs font-semibold"
                                >
                                  Issue Credit Note
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. MARKETPLACE (Connected Merchants & Direct Transfers — separate from Splits) */}
      {section === 'marketplace' && (
        <div className={`grid grid-cols-1 ${mode === 'business' ? 'lg:grid-cols-3' : ''} gap-6`}>
          {mode === 'business' && (
            <div className="space-y-6">
              <form
                noValidate
                onSubmit={handleCreateConnectedAccount}
                className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
              >
                <h2 className="text-base font-semibold text-slate-900">Onboard Connected Merchant</h2>
                <div>
                  <label htmlFor="suite-ca-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Merchant Name
                  </label>
                  <input
                    id="suite-ca-name"
                    required
                    value={acctName}
                    onChange={(e) => setAcctName(e.target.value)}
                    placeholder="Kumasi Artisan Store"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="suite-ca-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Merchant Email
                  </label>
                  <input
                    id="suite-ca-email"
                    type="email"
                    required
                    value={acctEmail}
                    onChange={(e) => setAcctEmail(e.target.value)}
                    placeholder="ops@artisanstore.gh"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="suite-ca-country" className="block text-xs font-medium text-slate-700 mb-1">
                      Country
                    </label>
                    <input
                      id="suite-ca-country"
                      required
                      maxLength={2}
                      value={acctCountry}
                      onChange={(e) => setAcctCountry(e.target.value.toUpperCase())}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="suite-ca-ccy" className="block text-xs font-medium text-slate-700 mb-1">
                      Currency
                    </label>
                    <select
                      id="suite-ca-ccy"
                      value={acctCurrency}
                      onChange={(e) => setAcctCurrency(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {WALLET_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="suite-ca-schedule" className="block text-xs font-medium text-slate-700 mb-1">
                      Payout Schedule
                    </label>
                    <select
                      id="suite-ca-schedule"
                      value={acctSchedule}
                      onChange={(e) => setAcctSchedule(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="DAILY">Daily</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MANUAL">Manual</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="suite-ca-fee" className="block text-xs font-medium text-slate-700 mb-1">
                      Platform Fee (bps)
                    </label>
                    <input
                      id="suite-ca-fee"
                      type="number"
                      value={acctFeeBps}
                      onChange={(e) => setAcctFeeBps(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submittingAction === 'create_connected'}
                  className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
                >
                  {submittingAction === 'create_connected' ? 'Adding...' : 'Add Connected Account'}
                </button>
              </form>

              <form
                noValidate
                onSubmit={handleMarketplaceTransfer}
                className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
              >
                <h2 className="text-base font-semibold text-slate-900">Direct Merchant Transfer</h2>
                <div>
                  <label htmlFor="suite-tr-merchant" className="block text-xs font-medium text-slate-700 mb-1">
                    Connected Merchant
                  </label>
                  <select
                    id="suite-tr-merchant"
                    value={trConnectedId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setTrConnectedId(nextId);
                      const found = activeConnectedAccounts.find((a) => a.id === nextId);
                      if (found) setTrCurrency(found.defaultCurrency);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">Select active merchant</option>
                    {activeConnectedAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.displayName} ({acc.defaultCurrency})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="suite-tr-amt" className="block text-xs font-medium text-slate-700 mb-1">
                      Amount
                    </label>
                    <input
                      id="suite-tr-amt"
                      required
                      value={trAmountMajor}
                      onChange={(e) => setTrAmountMajor(e.target.value)}
                      placeholder="150.00"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="suite-tr-ccy" className="block text-xs font-medium text-slate-700 mb-1">
                      Currency
                    </label>
                    <select
                      id="suite-tr-ccy"
                      value={trCurrency}
                      onChange={(e) => setTrCurrency(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {WALLET_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="suite-tr-desc" className="block text-xs font-medium text-slate-700 mb-1">
                    Description
                  </label>
                  <input
                    id="suite-tr-desc"
                    value={trDescription}
                    onChange={(e) => setTrDescription(e.target.value)}
                    placeholder="Weekly payout settlement"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingAction === 'marketplace_transfer'}
                  className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
                >
                  {submittingAction === 'marketplace_transfer' ? 'Sending...' : 'Send Transfer'}
                </button>
              </form>
            </div>
          )}

          <div
            className={`${mode === 'business' ? 'lg:col-span-2' : ''} bg-white rounded-xl border border-slate-200 p-6 space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Connected Accounts ({connectedAccounts.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  aria-label="Search connected accounts"
                  value={adminConnectedQuery}
                  onChange={(e) => setAdminConnectedQuery(e.target.value)}
                  placeholder="Search merchant..."
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  aria-label="Filter connected accounts by status"
                  value={adminConnectedStatusFilter}
                  onChange={(e) => setAdminConnectedStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="RESTRICTED">RESTRICTED</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </select>
              </div>
            </div>
            {connectedAccounts.length === 0 ? (
              <p className="text-sm text-slate-500">No connected accounts onboarded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {connectedAccounts
                  .filter((acc) => {
                    const matchSt =
                      adminConnectedStatusFilter === 'ALL' ||
                      acc.status === adminConnectedStatusFilter;
                    const q = adminConnectedQuery.trim().toLowerCase();
                    const matchQ =
                      q === '' ||
                      String(acc.displayName || '').toLowerCase().includes(q) ||
                      String(acc.email || '').toLowerCase().includes(q);
                    return matchSt && matchQ;
                  })
                  .map((acc) => (
                    <div key={acc.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{acc.displayName}</div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {acc.email} · {acc.countryCode} · {acc.defaultCurrency} · {acc.payoutSchedule} · Fee{' '}
                          {acc.platformFeeBps} bps ·{' '}
                          <span className="font-semibold text-slate-700">{acc.status}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {acc.status !== 'ACTIVE' && (
                          <button
                            type="button"
                            disabled={submittingAction !== null}
                            onClick={() => void handleActivateConnectedAccount(acc.id)}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors"
                          >
                            {submittingAction === `activate_${acc.id}`
                              ? 'Activating...'
                              : 'Approve & Activate'}
                          </button>
                        )}
                        {mode === 'admin' && acc.status !== 'RESTRICTED' && (
                          <button
                            type="button"
                            disabled={submittingAction !== null}
                            onClick={() => void handleConnectedAccountStatus(acc.id, 'RESTRICTED')}
                            className="rounded-lg border border-amber-200 hover:bg-amber-50 disabled:opacity-60 text-amber-800 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                          >
                            Restrict
                          </button>
                        )}
                        {mode === 'admin' && acc.status !== 'SUSPENDED' && (
                          <button
                            type="button"
                            disabled={submittingAction !== null}
                            onClick={() => void handleConnectedAccountStatus(acc.id, 'SUSPENDED')}
                            className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                          >
                            Suspend
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. SPLIT PAYMENTS (Dedicated page with live multi-merchant split execution & refund) */}
      {section === 'splits' && (
        <div className={`grid grid-cols-1 ${mode === 'business' ? 'lg:grid-cols-5' : ''} gap-6`}>
          {mode === 'business' && (
            <form
              noValidate
              onSubmit={handleExecuteSplit}
              className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Execute Split Payment</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="suite-sp-ccy" className="block text-xs font-medium text-slate-700 mb-1">
                    Currency
                  </label>
                  <select
                    id="suite-sp-ccy"
                    value={splitCurrency}
                    onChange={(e) => setSplitCurrency(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {WALLET_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="suite-sp-ref" className="block text-xs font-medium text-slate-700 mb-1">
                    Reference
                  </label>
                  <input
                    id="suite-sp-ref"
                    value={splitRef}
                    onChange={(e) => setSplitRef(e.target.value)}
                    placeholder="ORDER-1042"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Merchant Allocations</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSplitRows((prev) => [
                        ...prev,
                        { id: `row-${Date.now()}`, connectedAccountId: '', grossMajor: '', feeBpsOverride: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Merchant
                  </button>
                </div>

                {splitRows.map((row, idx) => (
                  <div key={row.id} className="space-y-2 pb-3 border-b border-slate-100 last:border-b-0">
                    <div className="flex items-center justify-between gap-2">
                      <select
                        aria-label={`Split merchant ${idx + 1}`}
                        value={row.connectedAccountId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSplitRows((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, connectedAccountId: nextId } : r))
                          );
                          if (idx === 0) {
                            const selected = activeConnectedAccounts.find((a) => a.id === nextId);
                            if (selected) setSplitCurrency(selected.defaultCurrency);
                          }
                        }}
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">Select active merchant</option>
                        {activeConnectedAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.displayName} ({acc.defaultCurrency} · {acc.platformFeeBps} bps)
                          </option>
                        ))}
                      </select>
                      {splitRows.length > 1 && (
                        <button
                          type="button"
                          aria-label="Remove allocation"
                          onClick={() => setSplitRows((prev) => prev.filter((r) => r.id !== row.id))}
                          className="p-2 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        aria-label={`Gross share amount ${idx + 1}`}
                        placeholder="Gross share (e.g. 200.00)"
                        value={row.grossMajor}
                        onChange={(e) =>
                          setSplitRows((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, grossMajor: e.target.value } : r))
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                      />
                      <input
                        type="number"
                        aria-label={`Fee override bps ${idx + 1}`}
                        placeholder="Fee override (bps)"
                        value={row.feeBpsOverride}
                        onChange={(e) =>
                          setSplitRows((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, feeBpsOverride: e.target.value } : r))
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-sm pt-2 border-t border-slate-100">
                <span className="text-slate-600">Total Gross Split</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {splitCurrency} {formatMinorDecimal(splitGrossTotalMinor)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submittingAction === 'execute_split'}
                className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
              >
                {submittingAction === 'execute_split' ? 'Executing...' : 'Execute Split Payment'}
              </button>
            </form>
          )}

          <div
            className={`${mode === 'business' ? 'lg:col-span-3' : ''} bg-white rounded-xl border border-slate-200 p-6 space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Executed Split Payments ({splits.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  aria-label="Search split payments"
                  value={adminSplitQuery}
                  onChange={(e) => setAdminSplitQuery(e.target.value)}
                  placeholder="Search split or ref..."
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  aria-label="Filter split payments by status"
                  value={adminSplitStatusFilter}
                  onChange={(e) => setAdminSplitStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="SUCCEEDED">SUCCEEDED</option>
                  <option value="PARTIALLY_REFUNDED">PARTIALLY_REFUNDED</option>
                  <option value="REFUNDED">REFUNDED</option>
                </select>
              </div>
            </div>
            {splits.length === 0 ? (
              <p className="text-sm text-slate-500">No split payments executed yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {splits
                  .filter((sp) => {
                    const matchSt =
                      adminSplitStatusFilter === 'ALL' || sp.status === adminSplitStatusFilter;
                    const q = adminSplitQuery.trim().toLowerCase();
                    const matchQ =
                      q === '' ||
                      String(sp.reference || '').toLowerCase().includes(q) ||
                      String(sp.id || '').toLowerCase().includes(q);
                    return matchSt && matchQ;
                  })
                  .map((sp) => {
                    const expanded = Boolean(expandedSplitIds[sp.id]);
                    return (
                      <div key={sp.id} className="py-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{sp.reference}</div>
                            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {sp.allocations.length} merchants · Platform Fee {sp.formattedTotalPlatformFee} · Status:{' '}
                              <span className="font-semibold text-slate-700">{sp.status}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 tabular-nums mr-1">
                              {sp.formattedTotalGross}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSplitIds((prev) => ({
                                  ...prev,
                                  [sp.id]: !prev[sp.id],
                                }))
                              }
                              className="rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                            >
                              {expanded ? 'Hide Allocations' : 'Allocations'}
                            </button>
                            {(sp.status === 'SUCCEEDED' || sp.status === 'PARTIALLY_REFUNDED') && (
                              <button
                                type="button"
                                disabled={submittingAction === `refund_${sp.id}`}
                                onClick={() => void handleRefundSplit(sp.id, sp.currency)}
                                className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                              >
                                {submittingAction === `refund_${sp.id}` ? 'Refunding...' : 'Refund Split'}
                              </button>
                            )}
                          </div>
                        </div>
                        {expanded && (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 divide-y divide-slate-200/70 text-xs tabular-nums">
                            {sp.allocations.map((alloc: any) => (
                              <div
                                key={alloc.id}
                                className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                              >
                                <span className="font-medium text-slate-900">
                                  {alloc.connectedAccountName}
                                </span>
                                <span className="font-mono text-slate-600">
                                  Gross {sp.currency} {formatMinorDecimal(BigInt(alloc.grossShareMinor))} · Fee{' '}
                                  {formatMinorDecimal(BigInt(alloc.platformFeeMinor))} · Net{' '}
                                  {formatMinorDecimal(BigInt(alloc.netMerchantMinor))} · Refunded{' '}
                                  {formatMinorDecimal(BigInt(alloc.refundedMinor || '0'))}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. FX (Dedicated Quoting, Rate Locking & Wallet Conversion — separate from Beneficiaries) */}
      {section === 'fx' && (mode === 'personal' || mode === 'business') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            noValidate
            onSubmit={handleCreateFxQuote}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Create FX Quote</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="suite-fx-src" className="block text-xs font-medium text-slate-700 mb-1">
                  From Currency
                </label>
                <select
                  id="suite-fx-src"
                  value={fxSrcCurrency}
                  onChange={(e) => setFxSrcCurrency(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {WALLET_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="suite-fx-dst" className="block text-xs font-medium text-slate-700 mb-1">
                  To Currency
                </label>
                <select
                  id="suite-fx-dst"
                  value={fxDstCurrency}
                  onChange={(e) => setFxDstCurrency(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {WALLET_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="suite-fx-amt" className="block text-xs font-medium text-slate-700 mb-1">
                Amount ({fxSrcCurrency})
              </label>
              <input
                id="suite-fx-amt"
                required
                value={fxAmountMajor}
                onChange={(e) => setFxAmountMajor(e.target.value)}
                placeholder="100.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={submittingAction === 'create_fx_quote'}
              className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
            >
              {submittingAction === 'create_fx_quote' ? 'Getting Quote...' : 'Get Live Quote'}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-4">FX Quotes ({fxQuotes.length})</h2>
              {fxQuotes.length === 0 ? (
                <p className="text-sm text-slate-500">No FX quotes created yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {fxQuotes.map((q) => {
                    const srcWallets = ownedWallets.filter((w) => w.currency === q.sourceCurrency);
                    const dstWallets = ownedWallets.filter((w) => w.currency === q.destinationCurrency);
                    return (
                      <div key={q.id} className="py-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900 tabular-nums">
                              {q.formattedSourceAmount} → {q.formattedDestinationAmount}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              Rate {q.customerRateDisplay} · Fee {q.formattedFeeSource} · Status:{' '}
                              <span className="font-semibold text-slate-700">{q.status}</span>
                            </div>
                          </div>
                          {(q.status === 'OPEN' || q.status === 'LOCKED') && (
                            <div className="flex items-center gap-2">
                              {q.status === 'OPEN' && (
                                <button
                                  type="button"
                                  disabled={submittingAction === `lock_fx_${q.id}`}
                                  onClick={() => void handleLockFxQuote(q.id)}
                                  className="rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                                >
                                  {submittingAction === `lock_fx_${q.id}` ? 'Locking...' : 'Lock Rate'}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={submittingAction === `convert_fx_${q.id}`}
                                onClick={() => void handleExecuteFxConversion(q)}
                                className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                              >
                                {submittingAction === `convert_fx_${q.id}` ? 'Converting...' : 'Convert Now'}
                              </button>
                            </div>
                          )}
                        </div>
                        {(q.status === 'OPEN' || q.status === 'LOCKED') && (srcWallets.length > 1 || dstWallets.length > 1) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <select
                              aria-label="Source wallet"
                              value={fxConvertSourceWallet[q.id] || srcWallets[0]?.id || ''}
                              onChange={(e) =>
                                setFxConvertSourceWallet((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                            >
                              {srcWallets.map((w) => (
                                <option key={w.id} value={w.id}>
                                  Source: {w.currency} ({w.balance.formattedAvailable})
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Destination wallet"
                              value={fxConvertDestWallet[q.id] || dstWallets[0]?.id || ''}
                              onChange={(e) =>
                                setFxConvertDestWallet((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                            >
                              {dstWallets.map((w) => (
                                <option key={w.id} value={w.id}>
                                  Dest: {w.currency} ({w.balance.formattedAvailable})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-4">
                Conversion History ({fxConversions.length})
              </h2>
              {fxConversions.length === 0 ? (
                <p className="text-sm text-slate-500">No conversions executed yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-sm">
                  {fxConversions.map((c) => (
                    <div key={c.id} className="py-3 flex flex-wrap justify-between gap-3">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {c.sourceCurrency} → {c.destinationCurrency} @ {c.customerRateDisplay}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {new Date(c.createdAt).toLocaleString()} · Status: {c.status}
                        </div>
                      </div>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatMinorDecimal(BigInt(c.sourceAmountMinor))} {c.sourceCurrency} →{' '}
                        {formatMinorDecimal(BigInt(c.destinationAmountMinor))} {c.destinationCurrency}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. BENEFICIARIES (Dedicated page — separate from FX) */}
      {section === 'beneficiaries' && (mode === 'personal' || mode === 'business') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            noValidate
            onSubmit={handleCreateBeneficiary}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              {mode === 'personal' ? 'Add Recipient' : 'Add Supplier Beneficiary'}
            </h2>
            <div>
              <label htmlFor="suite-ben-name" className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="suite-ben-name"
                required
                placeholder={mode === 'personal' ? 'Ama Mensah' : 'Kofi Logistics Ltd'}
                value={benName}
                onChange={(e) => setBenName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="suite-ben-rail" className="block text-xs font-medium text-slate-700 mb-1">
                Payout Rail
              </label>
              <select
                id="suite-ben-rail"
                value={benRail}
                onChange={(e) => setBenRail(e.target.value as 'MOBILE_MONEY' | 'BANK_TRANSFER' | 'SWIFT')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="MOBILE_MONEY">Mobile Money</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="SWIFT">SWIFT / International Wire</option>
              </select>
            </div>
            <div>
              <label htmlFor="suite-ben-dest" className="block text-xs font-medium text-slate-700 mb-1">
                Destination Account / Phone / IBAN
              </label>
              <input
                id="suite-ben-dest"
                required
                placeholder="+233240009999 or IBAN"
                value={benDestination}
                onChange={(e) => setBenDestination(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="suite-ben-ccy" className="block text-xs font-medium text-slate-700 mb-1">
                  Currency
                </label>
                <select
                  id="suite-ben-ccy"
                  value={benCurrency}
                  onChange={(e) => setBenCurrency(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {transferCurrencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="suite-ben-country" className="block text-xs font-medium text-slate-700 mb-1">
                  Country
                </label>
                <input
                  id="suite-ben-country"
                  required
                  maxLength={2}
                  value={benCountry}
                  onChange={(e) => setBenCountry(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="suite-ben-bank" className="block text-xs font-medium text-slate-700 mb-1">
                Bank / Provider Code (Optional)
              </label>
              <input
                id="suite-ben-bank"
                placeholder="MTN_GH / GCB_GH / SWIFT BIC"
                value={benBankCode}
                onChange={(e) => setBenBankCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submittingAction === 'create_beneficiary'}
              className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
            >
              {submittingAction === 'create_beneficiary' ? 'Saving...' : 'Save Beneficiary'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-4">
              {mode === 'personal'
                ? `Saved Recipients (${beneficiaries.length})`
                : `Saved Beneficiaries (${beneficiaries.length})`}
            </h2>
            {beneficiaries.length === 0 ? (
              <p className="text-sm text-slate-500">No beneficiaries saved yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-sm">
                {beneficiaries.map((b) => (
                  <div key={b.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">{b.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {b.rail} · {b.destinationIdentifier} · {b.currency} · {b.countryCode} ·{' '}
                        <span className="font-semibold text-slate-700">
                          {b.verified ? 'Verified' : 'Unverified'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!b.verified && (
                        <button
                          type="button"
                          disabled={submittingAction === `verify_ben_${b.id}`}
                          onClick={() => void handleVerifyBeneficiary(b.id)}
                          className="rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          {submittingAction === `verify_ben_${b.id}` ? 'Verifying...' : 'Verify'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={submittingAction === `delete_ben_${b.id}`}
                        onClick={() => void handleDeleteBeneficiary(b.id)}
                        className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                      >
                        {submittingAction === `delete_ben_${b.id}` ? 'Removing...' : 'Remove'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. VIRTUAL ACCOUNTS (Dedicated page — separate from Cards, zero status wall) */}
      {section === 'virtual_accounts' && (mode === 'personal' || mode === 'business') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            noValidate
            onSubmit={handleIssueVirtualAccount}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Issue Virtual Bank Account</h2>
            <div>
              <label htmlFor="suite-va-wallet" className="block text-xs font-medium text-slate-700 mb-1">
                Linked Currency Wallet
              </label>
              <select
                id="suite-va-wallet"
                required
                value={vaWalletId}
                onChange={(e) => setVaWalletId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {ownedWallets.length === 0 && <option value="">No wallets available</option>}
                {ownedWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.currency} Wallet ({w.balance.formattedAvailable})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="suite-va-holder" className="block text-xs font-medium text-slate-700 mb-1">
                Account Holder Name
              </label>
              <input
                id="suite-va-holder"
                required
                value={vaHolderName}
                onChange={(e) => setVaHolderName(e.target.value)}
                placeholder="Account holder name"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="suite-va-country" className="block text-xs font-medium text-slate-700 mb-1">
                Country Code
              </label>
              <input
                id="suite-va-country"
                required
                maxLength={2}
                value={vaCountry}
                onChange={(e) => setVaCountry(e.target.value.toUpperCase())}
                placeholder="GH"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submittingAction === 'issue_va'}
              className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
            >
              {submittingAction === 'issue_va' ? 'Issuing...' : 'Issue Virtual Account'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-4">
              Virtual Bank Accounts ({virtualAccounts.length})
            </h2>
            {virtualAccounts.length === 0 ? (
              <p className="text-sm text-slate-500">No virtual bank accounts issued yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-sm">
                {virtualAccounts.map((va) => (
                  <div key={va.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {va.bankName} · <span className="font-mono">{va.accountNumber}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {va.accountHolderName} · {va.currency} · {va.countryCode}
                        {va.iban ? ` · IBAN ${va.iban}` : ''}
                        {va.routingCode ? ` · Routing ${va.routingCode}` : ''} · Deposited{' '}
                        {va.formattedTotalDeposited} · <span className="font-semibold text-slate-700">{va.status}</span>
                      </div>
                    </div>
                    {va.status === 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={submittingAction === `close_va_${va.id}`}
                        onClick={() => void handleCloseVirtualAccount(va.id)}
                        className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                      >
                        {submittingAction === `close_va_${va.id}` ? 'Closing...' : 'Close Account'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. CARDS (Dedicated Cardholder & Card Issuing page — separate from Virtual Accounts, zero status wall) */}
      {section === 'cards' && (mode === 'personal' || mode === 'business') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            <form
              noValidate
              onSubmit={handleCreateCardholder}
              className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Register Cardholder</h2>
              <div>
                <label htmlFor="suite-ch-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="suite-ch-name"
                  required
                  value={chName}
                  onChange={(e) => setChName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="suite-ch-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Email
                </label>
                <input
                  id="suite-ch-email"
                  type="email"
                  required
                  value={chEmail}
                  onChange={(e) => setChEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="suite-ch-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Phone
                  </label>
                  <input
                    id="suite-ch-phone"
                    required
                    value={chPhone}
                    onChange={(e) => setChPhone(e.target.value)}
                    placeholder="+233240001234"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="suite-ch-country" className="block text-xs font-medium text-slate-700 mb-1">
                    Country
                  </label>
                  <input
                    id="suite-ch-country"
                    required
                    maxLength={2}
                    value={chCountry}
                    onChange={(e) => setChCountry(e.target.value.toUpperCase())}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submittingAction === 'create_cardholder'}
                className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
              >
                {submittingAction === 'create_cardholder' ? 'Registering...' : 'Register Cardholder'}
              </button>
            </form>

            <form
              noValidate
              onSubmit={handleIssueCard}
              className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Issue Card</h2>
              <div>
                <label htmlFor="suite-card-ch" className="block text-xs font-medium text-slate-700 mb-1">
                  Cardholder
                </label>
                <select
                  id="suite-card-ch"
                  value={cardHolderId}
                  onChange={(e) => {
                    setCardHolderId(e.target.value);
                    setCardPreviewTarget('draft');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm"
                >
                  <option value="" className="text-slate-900">
                    {cardholders.length === 0 ? 'No cardholders registered yet' : 'Select registered cardholder'}
                  </option>
                  {cardholders.map((ch) => {
                    const labelName = String(ch.fullName || '').trim() || String(ch.email || '').trim() || ch.id;
                    const labelSuffix =
                      ch.email && labelName !== String(ch.email).trim() ? ` (${ch.email})` : '';
                    return (
                      <option key={ch.id} value={ch.id} className="text-slate-900">
                        {labelName}
                        {labelSuffix}
                      </option>
                    );
                  })}
                </select>
                {cardholders.length === 0 && (
                  <p className="mt-1 text-xs text-slate-500">
                    Register a cardholder in the form above first to select them here.
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="suite-card-wallet" className="block text-xs font-medium text-slate-700 mb-1">
                  Funding Wallet
                </label>
                <select
                  id="suite-card-wallet"
                  required
                  value={cardFundingWalletId}
                  onChange={(e) => {
                    setCardFundingWalletId(e.target.value);
                    setCardPreviewTarget('draft');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {ownedWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.currency} Wallet ({w.balance.formattedAvailable})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="suite-card-type" className="block text-xs font-medium text-slate-700 mb-1">
                    Type
                  </label>
                  <select
                    id="suite-card-type"
                    value={cardType}
                    onChange={(e) => {
                      setCardType(e.target.value as 'VIRTUAL' | 'PHYSICAL');
                      setCardPreviewTarget('draft');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="VIRTUAL">Virtual</option>
                    <option value="PHYSICAL">Physical</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="suite-card-brand" className="block text-xs font-medium text-slate-700 mb-1">
                    Network
                  </label>
                  <select
                    id="suite-card-brand"
                    value={cardBrand}
                    onChange={(e) => {
                      setCardBrand(e.target.value as 'VISA' | 'MASTERCARD');
                      setCardPreviewTarget('draft');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="VISA">Visa</option>
                    <option value="MASTERCARD">Mastercard</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="suite-card-limit" className="block text-xs font-medium text-slate-700 mb-1">
                    Spending Limit
                  </label>
                  <input
                    id="suite-card-limit"
                    required
                    value={cardLimitMajor}
                    onChange={(e) => {
                      setCardLimitMajor(e.target.value);
                      setCardPreviewTarget('draft');
                    }}
                    placeholder="500.00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="suite-card-interval" className="block text-xs font-medium text-slate-700 mb-1">
                    Interval
                  </label>
                  <select
                    id="suite-card-interval"
                    value={cardInterval}
                    onChange={(e) => {
                      setCardInterval(e.target.value as 'DAILY' | 'WEEKLY' | 'MONTHLY');
                      setCardPreviewTarget('draft');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={submittingAction === 'issue_card'}
                className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
              >
                {submittingAction === 'issue_card' ? 'Issuing...' : 'Issue Card'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 space-y-6">
            <IssuedCardPreview
              model={cardPreviewModel}
              onShowDraft={() => setCardPreviewTarget('draft')}
              submittingAction={submittingAction}
              onUpdateStatus={(id, status) => void handleUpdateCardStatus(id, status)}
            />

            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-4">
                Issued Cards ({issuedCards.length})
              </h2>
              {issuedCards.length === 0 ? (
                <p className="text-sm text-slate-500">No cards issued yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-sm">
                  {issuedCards.map((c) => {
                    const holder = cardholders.find((ch) => ch.id === c.cardholderId);
                    const holderName = holder?.fullName || holder?.email || 'Cardholder';
                    const isSelectedPreview = cardPreviewModel.mode === 'ISSUED' && cardPreviewModel.cardId === c.id;
                    return (
                      <div
                        key={c.id}
                        className={`py-3.5 px-3 -mx-3 rounded-lg space-y-2.5 transition-colors ${
                          isSelectedPreview ? 'bg-slate-50 ring-1 ring-slate-200' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-2">
                              <CreditCard className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                              <span>
                                {c.brand} {c.cardType} · <span className="font-mono">•••• {c.last4}</span>
                              </span>
                              <span className="text-xs font-medium text-slate-500">· {holderName}</span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 font-mono">
                              Exp {String(c.expMonth).padStart(2, '0')}/{c.expYear} · Limit {c.formattedSpendingLimit}{' '}
                              ({c.spendingInterval}) · <span className="font-semibold text-slate-700">{c.status}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCardPreviewTarget(isSelectedPreview ? 'draft' : c.id)}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                isSelectedPreview
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              {isSelectedPreview ? 'Previewing' : 'Preview'}
                            </button>
                            {c.status !== 'CANCELLED' && (
                              <>
                                {c.status === 'ACTIVE' ? (
                                  <button
                                    type="button"
                                    disabled={submittingAction === `card_status_${c.id}_FROZEN`}
                                    onClick={() => void handleUpdateCardStatus(c.id, 'FROZEN')}
                                    className="rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-3 py-1.5 text-xs font-semibold"
                                  >
                                    {submittingAction === `card_status_${c.id}_FROZEN` ? 'Freezing...' : 'Freeze'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={submittingAction === `card_status_${c.id}_ACTIVE`}
                                    onClick={() => void handleUpdateCardStatus(c.id, 'ACTIVE')}
                                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-semibold"
                                  >
                                    {submittingAction === `card_status_${c.id}_ACTIVE` ? 'Unfreezing...' : 'Unfreeze'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={submittingAction === `card_status_${c.id}_CANCELLED`}
                                  onClick={() => void handleUpdateCardStatus(c.id, 'CANCELLED')}
                                  className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-3 py-1.5 text-xs font-semibold"
                                >
                                  {submittingAction === `card_status_${c.id}_CANCELLED` ? 'Cancelling...' : 'Cancel'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        {c.status !== 'CANCELLED' && (
                          <div className="flex items-center gap-2">
                            <input
                              aria-label={`New limit for card ${c.last4}`}
                              placeholder="New limit (e.g. 1000.00)"
                              value={editCardLimit[c.id] || ''}
                              onChange={(e) => setEditCardLimit((prev) => ({ ...prev, [c.id]: e.target.value }))}
                              className="w-48 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono"
                            />
                            <button
                              type="button"
                              disabled={submittingAction === `card_limit_${c.id}`}
                              onClick={() => void handleUpdateCardLimit(c.id)}
                              className="rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-3 py-1.5 text-xs font-semibold"
                            >
                              {submittingAction === `card_limit_${c.id}` ? 'Updating...' : 'Update Limit'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-3">
                Registered Cardholders ({cardholders.length})
              </h2>
              {cardholders.length === 0 ? (
                <p className="text-sm text-slate-500">No cardholders registered yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-sm">
                  {cardholders.map((ch) => (
                    <div key={ch.id} className="py-2.5 flex justify-between gap-3">
                      <span className="font-medium text-slate-900">{ch.fullName}</span>
                      <span className="text-xs text-slate-500">
                        {ch.email} · {ch.countryCode} · {ch.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. BUSINESS-SCOPED DISPUTES */}
      {section === 'disputes' && mode === 'business' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Merchant Disputes & Chargebacks ({disputes.length})
            </h2>
            {disputes.length === 0 ? (
              <p className="text-sm text-slate-500">No active disputes against your merchant account.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-sm">
                {disputes.map((d) => (
                  <div key={d.id} className="py-3.5 flex flex-wrap justify-between items-center gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {d.id} · {d.reason}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">Status: {d.status}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-slate-900 tabular-nums">{d.formattedAmount}</span>
                      {(d.status === 'NEEDS_RESPONSE' || d.status === 'OPEN' || d.status === 'UNDER_REVIEW') && (
                        <button
                          type="button"
                          onClick={() => {
                            setEvidenceDisputeId(d.id);
                            window.requestAnimationFrame(() =>
                              evidenceFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                            );
                          }}
                          className="rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 px-3 py-1.5 text-xs font-semibold"
                        >
                          Submit Evidence
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {evidenceDisputeId && (
            <form
              ref={evidenceFormRef}
              noValidate
              onSubmit={handleSubmitDisputeEvidence}
              className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 max-w-xl"
            >
              <h3 className="text-base font-semibold text-slate-900">
                Submit Evidence for {evidenceDisputeId}
              </h3>
              <div>
                <label htmlFor="suite-ev-rcpt" className="block text-xs font-medium text-slate-700 mb-1">
                  Receipt Reference
                </label>
                <input
                  id="suite-ev-rcpt"
                  required
                  value={evidenceReceipt}
                  onChange={(e) => setEvidenceReceipt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="suite-ev-deliv" className="block text-xs font-medium text-slate-700 mb-1">
                  Delivery Proof
                </label>
                <input
                  id="suite-ev-deliv"
                  value={evidenceDelivery}
                  onChange={(e) => setEvidenceDelivery(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="suite-ev-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  id="suite-ev-notes"
                  rows={3}
                  value={evidenceNotes}
                  onChange={(e) => setEvidenceNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submittingAction === 'submit_evidence'}
                  className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold"
                >
                  {submittingAction === 'submit_evidence' ? 'Submitting...' : 'Submit Evidence'}
                </button>
                <button
                  type="button"
                  onClick={() => setEvidenceDisputeId(null)}
                  className="rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 9. BUSINESS-SCOPED SETTLEMENTS */}
      {section === 'settlements' && mode === 'business' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            My Merchant Settlement Batches ({batches.length})
          </h2>
          {batches.length === 0 ? (
            <p className="text-sm text-slate-500">No settlement batches recorded for your business yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {batches.map((b) => (
                <div key={b.id} className="py-3 flex flex-wrap justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{b.batchReference}</div>
                    <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {b.currency} · Reserve {b.reserveRateBps} bps · Status: {b.status}
                    </div>
                  </div>
                  <div className="font-semibold text-slate-900 tabular-nums">{b.formattedTotalNetPayout}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 10. ADMIN-ONLY: AML RULES & DISPUTES */}
      {section === 'risk_disputes' && mode === 'admin' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              <h2 className="text-base font-semibold text-slate-900">
                AML &amp; Velocity Rules ({amlRules.length})
              </h2>
              <div className="divide-y divide-slate-100 text-sm">
                {amlRules.map((r) => (
                  <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{r.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {r.code} · {r.ruleType} · {r.action} ·{' '}
                        <span className="font-semibold text-slate-700">
                          {r.enabled ? 'ENABLED' : 'DISABLED'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={submittingAction === `toggle_aml_${r.id}`}
                      onClick={() => void handleToggleAmlRule(r)}
                      className="rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      {r.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                ))}
              </div>

              <form noValidate onSubmit={handleUpsertAmlRule} className="pt-4 border-t border-slate-100 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Create / Update AML Rule</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    aria-label="AML Rule Code"
                    value={amlCode}
                    onChange={(e) => setAmlCode(e.target.value.toUpperCase())}
                    placeholder="AML_CUSTOM_LIMIT"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                  <input
                    aria-label="AML Rule Name"
                    value={amlName}
                    onChange={(e) => setAmlName(e.target.value)}
                    placeholder="Rule display name"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    aria-label="AML Rule Type"
                    value={amlRuleType}
                    onChange={(e) =>
                      setAmlRuleType(
                        e.target.value as 'SINGLE_TX_THRESHOLD' | 'VELOCITY_COUNT' | 'VELOCITY_VOLUME'
                      )
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    <option value="SINGLE_TX_THRESHOLD">Single Tx Limit</option>
                    <option value="VELOCITY_COUNT">Velocity Count</option>
                    <option value="VELOCITY_VOLUME">Velocity Volume</option>
                  </select>
                  <select
                    aria-label="AML Rule Action"
                    value={amlAction}
                    onChange={(e) => setAmlAction(e.target.value as 'FLAG' | 'BLOCK')}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    <option value="FLAG">FLAG</option>
                    <option value="BLOCK">BLOCK</option>
                  </select>
                  {amlRuleType === 'VELOCITY_COUNT' ? (
                    <input
                      type="number"
                      aria-label="Max transaction count"
                      value={amlMaxCount}
                      onChange={(e) => setAmlMaxCount(e.target.value)}
                      placeholder="Max count (10)"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  ) : (
                    <input
                      aria-label="Threshold major amount"
                      value={amlThresholdMajor}
                      onChange={(e) => setAmlThresholdMajor(e.target.value)}
                      placeholder="Threshold (25000.00)"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  )}
                </div>
                {amlRuleType !== 'SINGLE_TX_THRESHOLD' && (
                  <input
                    type="number"
                    aria-label="Window seconds"
                    value={amlWindowSeconds}
                    onChange={(e) => setAmlWindowSeconds(e.target.value)}
                    placeholder="Window seconds (e.g. 300)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                )}
                <button
                  type="submit"
                  disabled={submittingAction === 'upsert_aml_rule'}
                  className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-4 py-2 text-xs font-semibold"
                >
                  {submittingAction === 'upsert_aml_rule' ? 'Saving...' : 'Save AML Rule'}
                </button>
              </form>
            </div>

            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <h2 className="text-base font-semibold text-slate-900 mb-3">
                  Platform Disputes &amp; Adjudication ({disputes.length})
                </h2>
                {disputes.length === 0 ? (
                  <p className="text-sm text-slate-500">No active disputes.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-sm">
                    {disputes.map((d) => (
                      <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {d.id} ({d.reason})
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {d.formattedAmount} · {d.status}
                          </div>
                        </div>
                        {(d.status === 'NEEDS_RESPONSE' ||
                          d.status === 'OPEN' ||
                          d.status === 'UNDER_REVIEW') && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={submittingAction === `resolve_dispute_${d.id}_WON`}
                              onClick={() => void handleResolveDispute(d.id, 'WON')}
                              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors"
                            >
                              {submittingAction === `resolve_dispute_${d.id}_WON`
                                ? 'Resolving...'
                                : 'Resolve WON'}
                            </button>
                            <button
                              type="button"
                              disabled={submittingAction === `resolve_dispute_${d.id}_LOST`}
                              onClick={() => void handleResolveDispute(d.id, 'LOST')}
                              className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors"
                            >
                              {submittingAction === `resolve_dispute_${d.id}_LOST`
                                ? 'Resolving...'
                                : 'Resolve LOST'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form
                noValidate
                onSubmit={handleEvaluateRisk}
                className="bg-white rounded-xl border border-slate-200 p-6 space-y-3"
              >
                <h2 className="text-base font-semibold text-slate-900">
                  Dry-Run AML Risk Evaluation
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    aria-label="Evaluation Subject"
                    value={evalSubjectId}
                    onChange={(e) => setEvalSubjectId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {snapshot.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Evaluation Amount"
                    value={evalAmountMajor}
                    onChange={(e) => setEvalAmountMajor(e.target.value)}
                    placeholder="15000.00"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                  <select
                    aria-label="Evaluation Currency"
                    value={evalCurrency}
                    onChange={(e) => setEvalCurrency(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {WALLET_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={submittingAction === 'eval_risk'}
                  className="rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 px-4 py-2 text-xs font-semibold"
                >
                  {submittingAction === 'eval_risk' ? 'Evaluating...' : 'Evaluate Risk Rules'}
                </button>
                {evalResult && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono space-y-1">
                    <div>
                      Decision: {evalResult.decision} · Score: {evalResult.riskScore}
                    </div>
                    {(evalResult.matchedRules || []).map((mr: any) => (
                      <div key={mr.code} className="text-slate-600">
                        [{mr.action}] {mr.code}: {mr.detail}
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 11. ADMIN-ONLY: GLOBAL TREASURY */}
      {section === 'treasury' && mode === 'admin' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Global Multi-Currency Treasury Liquidity ({liquidity?.currencies?.length || 0})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-3">Currency</th>
                    <th className="py-2.5 px-3 text-right">Customer Liability (minor)</th>
                    <th className="py-2.5 px-3 text-right">Available (minor)</th>
                    <th className="py-2.5 px-3 text-right">Held / Reserved</th>
                    <th className="py-2.5 pl-3 text-right">Fee Revenue (minor)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {(liquidity?.currencies || []).map((c: any) => (
                    <tr key={c.currency}>
                      <td className="py-3 pr-3 font-semibold text-slate-900">{c.currency}</td>
                      <td className="py-3 px-3 text-right font-mono">{c.customerLiabilityMinor}</td>
                      <td className="py-3 px-3 text-right font-mono">{c.availableLiabilityMinor}</td>
                      <td className="py-3 px-3 text-right font-mono">
                        {c.heldMinor} / {c.reservedMinor}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono text-emerald-700">
                        {c.feeRevenueMinor}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              noValidate
              onSubmit={handleCreateSettlementBatch}
              className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <h3 className="text-base font-semibold text-slate-900">Create Settlement Batch</h3>
              <div>
                <label htmlFor="tr-batch-ccy" className="block text-xs font-medium text-slate-700 mb-1">
                  Batch Currency
                </label>
                <select
                  id="tr-batch-ccy"
                  value={batchCurrency}
                  onChange={(e) => {
                    setBatchCurrency(e.target.value);
                    setBatchAccountId('');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  {WALLET_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="tr-batch-acct" className="block text-xs font-medium text-slate-700 mb-1">
                  Merchant Account
                </label>
                <select
                  id="tr-batch-acct"
                  value={batchAccountId}
                  onChange={(e) => {
                    const selected = snapshot.accounts.find((a) => a.id === e.target.value);
                    setBatchAccountId(e.target.value);
                    if (selected) setBatchBusinessId(selected.ownerId);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="">Auto-select active {batchCurrency} business wallet</option>
                  {snapshot.accounts
                    .filter((a) => a.currency === batchCurrency)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label} ({a.balance.formattedAvailable})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tr-batch-gross" className="block text-xs font-medium text-slate-700 mb-1">
                    Gross Amount ({batchCurrency})
                  </label>
                  <input
                    id="tr-batch-gross"
                    value={batchGrossMajor}
                    onChange={(e) => setBatchGrossMajor(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tr-batch-res" className="block text-xs font-medium text-slate-700 mb-1">
                    Reserve (bps)
                  </label>
                  <input
                    id="tr-batch-res"
                    type="number"
                    value={batchReserveBps}
                    onChange={(e) => setBatchReserveBps(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submittingAction === 'create_settlement_batch'}
                className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-xs font-semibold"
              >
                {submittingAction === 'create_settlement_batch'
                  ? 'Creating Batch...'
                  : 'Create Settlement Batch'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-900">
                Settlement Batches ({batches.length})
              </h3>
              {batches.length === 0 ? (
                <p className="text-sm text-slate-500">No settlement batches recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-sm">
                  {batches.map((b) => {
                    const actionable = b.status === 'PENDING' || b.status === 'PROCESSING';
                    return (
                      <div key={b.id} className="py-3 space-y-2.5">
                        <div className="flex flex-wrap justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-900">{b.batchReference}</div>
                            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {b.currency} · Reserve {b.reserveRateBps} bps · Status:{' '}
                              <span className="font-semibold text-slate-700">{b.status}</span>
                              {b.partnerSettlementRef ? ` · Ref ${b.partnerSettlementRef}` : ''}
                            </div>
                          </div>
                          <div className="font-semibold text-slate-900 tabular-nums">
                            {b.formattedTotalNetPayout}
                          </div>
                        </div>
                        {actionable && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              aria-label={`Partner ref for ${b.batchReference}`}
                              placeholder="Partner settlement ref (optional)"
                              value={batchSettleRefs[b.id] || ''}
                              onChange={(e) =>
                                setBatchSettleRefs((prev) => ({ ...prev, [b.id]: e.target.value }))
                              }
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                            />
                            <button
                              type="button"
                              disabled={submittingAction !== null}
                              onClick={() => void handleSettleBatch(b.id)}
                              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-semibold"
                            >
                              Mark Settled
                            </button>
                            <input
                              aria-label={`Failure reason for ${b.batchReference}`}
                              placeholder="Reversal reason"
                              value={batchFailReasons[b.id] || ''}
                              onChange={(e) =>
                                setBatchFailReasons((prev) => ({ ...prev, [b.id]: e.target.value }))
                              }
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              disabled={submittingAction !== null}
                              onClick={() => void handleFailReverseBatch(b.id)}
                              className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-3 py-1.5 text-xs font-semibold"
                            >
                              Fail &amp; Reverse
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 12. ADMIN-ONLY: CONNECT CERTIFICATION */}
      {section === 'connect_truth' && mode === 'admin' && certReport && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-white border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">Total Active Providers</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {certReport.totals.totalProviders}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">Native Adapters</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {certReport.totals.nativeAdapters}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">Switch / Generic Fallback</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {certReport.totals.regionalSwitchAdapters} / {certReport.totals.genericFallbacks}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">Sandbox / Live Verified</div>
              <div className="text-2xl font-bold text-amber-800 mt-1 tabular-nums">
                {certReport.totals.sandboxVerified} / {certReport.totals.liveVerified}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Connector Certification &amp; Sandbox Probes
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Filter certification providers"
                  value={connectSearchQuery}
                  onChange={(e) => setConnectSearchQuery(e.target.value)}
                  placeholder="Search provider..."
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  aria-label="Filter certification waves"
                  value={connectWaveFilter}
                  onChange={(e) =>
                    setConnectWaveFilter(e.target.value as 'wave1' | 'wave2' | 'wave3' | 'all')
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="wave1">Wave 1 ({certReport.waves.wave1.length})</option>
                  <option value="wave2">Wave 2 ({certReport.waves.wave2.length})</option>
                  <option value="wave3">Wave 3 ({certReport.waves.wave3.length})</option>
                  <option value="all">All Waves</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500 font-medium">
                    <th className="py-2.5 pr-3">Provider ID</th>
                    <th className="py-2.5 px-2">Protocol</th>
                    <th className="py-2.5 px-2">Adapter Tier</th>
                    <th className="py-2.5 px-2">Sandbox</th>
                    <th className="py-2.5 px-2">Enabled</th>
                    <th className="py-2.5 pl-2 text-right">Sandbox Probe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(connectWaveFilter === 'all'
                    ? [
                        ...certReport.waves.wave1,
                        ...certReport.waves.wave2,
                        ...certReport.waves.wave3,
                      ]
                    : certReport.waves[connectWaveFilter] || []
                  )
                    .filter((p: any) => {
                      const q = connectSearchQuery.trim().toLowerCase();
                      return (
                        q === '' ||
                        String(p.providerId || '').toLowerCase().includes(q) ||
                        String(p.protocol || '').toLowerCase().includes(q)
                      );
                    })
                    .map((p: any) => {
                      const probe = connectProbeResults[p.providerId];
                      return (
                        <tr key={p.providerId}>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                            {p.providerId}
                          </td>
                          <td className="py-2.5 px-2 text-slate-700">{p.protocol}</td>
                          <td className="py-2.5 px-2 text-slate-700">{p.truth.adapter_status}</td>
                          <td className="py-2.5 px-2 text-amber-800 font-medium">
                            {probe ? probe.status : p.truth.sandbox_status}
                          </td>
                          <td className="py-2.5 px-2">{p.truth.execution_enabled ? 'YES' : 'NO'}</td>
                          <td className="py-2.5 pl-2 text-right">
                            <button
                              type="button"
                              disabled={submittingAction === `probe_connect_${p.providerId}`}
                              onClick={() => void handleProbeConnectProvider(p.providerId)}
                              className="rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
                            >
                              {submittingAction === `probe_connect_${p.providerId}`
                                ? 'Probing...'
                                : 'Run Probe'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 13. LOOMA TAX (BUSINESS & ADMIN) */}
      {section === 'tax' && (mode === 'business' || mode === 'admin') && (
        <LoomaTaxSection
          mode={mode}
          snapshot={snapshot}
          refreshSignal={refreshTick}
          onNotice={(next) => (next ? showNotice(next) : setNotice(null))}
        />
      )}

      {/* 14. ADMIN-ONLY: SAFEGUARDED SETTLEMENT ACCOUNTS */}
      {section === 'settlement_accounts' && mode === 'admin' && (
        <SettlementAccountsSection
          snapshot={snapshot}
          refreshSignal={refreshTick}
          onNotice={(next) => (next ? showNotice(next) : setNotice(null))}
        />
      )}
    </div>
  );
}
