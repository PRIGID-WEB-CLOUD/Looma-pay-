import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  ChevronRight,
  Code2,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Lock,
  Monitor,
  Palette,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Wallet,
  Webhook,
  X,
} from 'lucide-react';
import {
  CheckoutCustomerField,
  CheckoutPaymentRail,
  MobileCheckoutLayout,
  PlatformSnapshot,
} from '../types';
import { apiFetch, readApiJson } from '../utils/api';
import { detectPreviewDevice } from '../utils/devicePreview';
import { buildAppDomainUrl, formatDisplayDomainUrl } from '../utils/url';
import { CheckoutBrandBadge, CHECKOUT_ACCENT_OPTIONS } from './CheckoutBrandBadge';

interface BusinessCheckoutIntegrationViewProps {
  snapshot: PlatformSnapshot;
  onSnapshotUpdated: (snapshot: PlatformSnapshot) => void;
  onNavigate: (path: string) => void;
}

type IntegrationSection =
  | 'branding'
  | 'payment-methods'
  | 'settings'
  | 'webhooks'
  | 'api-docs'
  | 'settlement-transactions';

const CUSTOMER_FIELD_CATALOG: {
  id: CheckoutCustomerField;
  label: string;
  placeholder: string;
  description: string;
}[] = [
  {
    id: 'FULL_NAME',
    label: 'Customer Full Name',
    placeholder: 'e.g. Ama Serwaa',
    description: 'Payer name for order and payment receipt verification.',
  },
  {
    id: 'EMAIL',
    label: 'Email Address',
    placeholder: 'you@example.com',
    description: 'Customer email for digital payment receipts.',
  },
  {
    id: 'PHONE',
    label: 'Contact Phone Number',
    placeholder: '+233 24 000 0000',
    description: 'Customer contact phone for order or delivery updates.',
  },
  {
    id: 'DELIVERY_ADDRESS',
    label: 'Delivery / Shipping Address',
    placeholder: '14 Oxford Street, Osu, Accra',
    description: 'Physical street and city address for order delivery.',
  },
  {
    id: 'BILLING_ADDRESS',
    label: 'Billing Address',
    placeholder: 'Billing street, city & postal code',
    description: 'Customer billing address for tax and invoice records.',
  },
  {
    id: 'COMPANY_TAX_ID',
    label: 'Company Name & Tax ID',
    placeholder: 'Company Ltd · TIN / VAT',
    description: 'Business entity name and TIN/VAT for B2B transactions.',
  },
  {
    id: 'ORDER_NOTE',
    label: 'Order Note / Instructions',
    placeholder: 'Add delivery note or custom reference',
    description: 'Optional customer instructions attached to the checkout.',
  },
];

const PAYMENT_METHOD_CATALOG: {
  id: CheckoutPaymentRail;
  label: string;
  provider: string;
  description: string;
  category: 'MOBILE_MONEY' | 'CARD' | 'LOOMA_WALLET';
}[] = [
  {
    id: 'MTN_MOMO_GH',
    label: 'MTN Mobile Money',
    provider: 'MTN Ghana MoMo Push Prompt',
    description: 'Instant mobile money collection with USSD PIN confirmation.',
    category: 'MOBILE_MONEY',
  },
  {
    id: 'TELECEL_CASH_GH',
    label: 'Telecel Cash',
    provider: 'Telecel Ghana Mobile Money',
    description: 'Real-time mobile wallet debit across Telecel subscribers.',
    category: 'MOBILE_MONEY',
  },
  {
    id: 'CARD_3DS',
    label: 'Visa & Mastercard (3-D Secure)',
    provider: '3DS Tokenized Card Gateway',
    description: 'Domestic and international debit/credit cards without storing CVV.',
    category: 'CARD',
  },
  {
    id: 'LOOMA_WALLET',
    label: 'Looma Wallet',
    provider: 'Looma Pay Internal Ledger',
    description: 'Direct settlement from verified Looma Pay personal and business accounts.',
    category: 'LOOMA_WALLET',
  },
];

const WEBHOOK_EVENT_OPTIONS = [
  { id: 'payment.created', label: 'payment.created' },
  { id: 'payment.succeeded', label: 'payment.succeeded' },
  { id: 'payment.failed', label: 'payment.failed' },
  { id: 'payment.refunded', label: 'payment.refunded' },
  { id: 'checkout.expired', label: 'checkout.expired' },
  { id: 'refund.completed', label: 'refund.completed' },
];

function formatSessionStatus(status: string): string {
  switch (status) {
    case 'SUCCEEDED':
      return 'Paid';
    case 'REQUIRES_ACTION':
      return 'Awaiting Payment';
    case 'EXPIRED':
      return 'Expired';
    case 'CANCELLED':
      return 'Cancelled';
    case 'FAILED':
      return 'Declined';
    default:
      return status.replace(/_/g, ' ');
  }
}

export const BusinessCheckoutIntegrationView: React.FC<BusinessCheckoutIntegrationViewProps> = ({
  snapshot,
  onSnapshotUpdated,
  onNavigate,
}) => {
  const business = snapshot.businesses[0];
  const businessAccounts = snapshot.accounts.filter((a) => a.ownerType === 'BUSINESS');
  const primaryMerchantAcc = businessAccounts[0];
  const role = snapshot.activeBusinessRole;
  const perms = snapshot.activePermissions;
  const canEditOwnerSettings = role === 'OWNER';
  const canManageWebhooksAndKeys = role === 'OWNER' || role === 'ADMIN';

  const [section, setSection] = useState<IntegrationSection>(() => {
    try {
      const saved = window.sessionStorage?.getItem('looma_checkout_integration_section');
      if (
        saved === 'branding' ||
        saved === 'payment-methods' ||
        saved === 'settings' ||
        saved === 'webhooks' ||
        saved === 'api-docs' ||
        saved === 'settlement-transactions'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'branding';
  });
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage?.setItem('looma_checkout_integration_section', section);
    } catch {
      // Ignore storage errors
    }
  }, [section]);

  // 1. Integration Settings (Redirect URLs, Default Expiration, Connected Storefronts)
  const [defaultSuccessUrl, setDefaultSuccessUrl] = useState(business?.defaultSuccessUrl || '');
  const [defaultCancelUrl, setDefaultCancelUrl] = useState(business?.defaultCancelUrl || '');
  const [defaultExpiresInMinutes, setDefaultExpiresInMinutes] = useState<string>(
    String(business?.defaultExpiresInMinutes || 60)
  );
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreDesc, setNewStoreDesc] = useState('');
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editStoreName, setEditStoreName] = useState('');
  const [editStoreDesc, setEditStoreDesc] = useState('');
  const [confirmDeleteStoreId, setConfirmDeleteStoreId] = useState<string | null>(null);

  // 3. Supported Payment Methods state
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<CheckoutPaymentRail[]>(
    business?.supportedPaymentMethods && business.supportedPaymentMethods.length > 0
      ? business.supportedPaymentMethods
      : ['MTN_MOMO_GH', 'TELECEL_CASH_GH', 'CARD_3DS', 'LOOMA_WALLET']
  );

  // 4. Checkout Branding + Live Hosted Preview state
  const [brandDisplayName, setBrandDisplayName] = useState(
    business?.checkoutBrandName || business?.displayName || ''
  );
  const [brandAccent, setBrandAccent] = useState(business?.checkoutAccentColor || 'slate');
  const [customLogoUrl, setCustomLogoUrl] = useState(business?.customLogoUrl || '');
  const [showPoweredBy, setShowPoweredBy] = useState(business?.showPoweredBy ?? true);
  const [poweredByLabel, setPoweredByLabel] = useState(business?.poweredByLabel || 'Looma Pay');
  const [contactPhone, setContactPhone] = useState(business?.contactPhone || '');
  const [contactEmail, setContactEmail] = useState(business?.contactEmail || '');
  const [enabledCustomerFields, setEnabledCustomerFields] = useState<CheckoutCustomerField[]>(
    business?.checkoutCustomerFields && business.checkoutCustomerFields.length > 0
      ? business.checkoutCustomerFields
      : ['FULL_NAME', 'EMAIL']
  );
  const [mobileCheckoutLayout, setMobileCheckoutLayout] = useState<MobileCheckoutLayout>(
    business?.mobileCheckoutLayout || '3in1'
  );
  const [linkedCheckoutProductId, setLinkedCheckoutProductId] = useState<string>(
    business?.defaultCheckoutProductId || ''
  );
  const [mobilePreviewStep, setMobilePreviewStep] = useState<'details' | 'payment'>('details');

  const [previewModeTab, setPreviewModeTab] = useState<'live' | 'code'>('live');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>(() => detectPreviewDevice());
  const [previewDeviceAuto, setPreviewDeviceAuto] = useState(true);
  const [previewRailTab, setPreviewRailTab] = useState<'MOMO' | 'CARD' | 'LOOMA'>('MOMO');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionStatusFilter, setSessionStatusFilter] = useState<
    'ALL' | 'REQUIRES_ACTION' | 'SUCCEEDED' | 'EXPIRED' | 'FAILED'
  >('ALL');
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  // 5. Webhooks state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSharedSecret, setWebhookSharedSecret] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    'payment.created',
    'payment.succeeded',
    'payment.failed',
    'payment.refunded',
    'checkout.expired',
  ]);
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<{
    endpointUrl: string;
    secret: string;
  } | null>(null);
  const [showWebhookSecret, setShowWebhookSecret] = useState(true);
  const [confirmDeleteWebhookId, setConfirmDeleteWebhookId] = useState<string | null>(null);

  // 6. API Docs tab
  const [apiDocTab, setApiDocTab] = useState<'initialize' | 'verify' | 'webhook' | 'refund'>('initialize');

  useEffect(() => {
    if (!previewDeviceAuto) return;
    const syncDevice = () => {
      setPreviewDevice(detectPreviewDevice());
    };
    syncDevice();
    window.addEventListener('resize', syncDevice);
    return () => window.removeEventListener('resize', syncDevice);
  }, [previewDeviceAuto]);

  useEffect(() => {
    if (!business) return;
    setBrandDisplayName(business.checkoutBrandName || business.displayName || '');
    setBrandAccent(business.checkoutAccentColor || 'slate');
    setCustomLogoUrl(business.customLogoUrl || '');
    setShowPoweredBy(business.showPoweredBy ?? true);
    setPoweredByLabel(business.poweredByLabel || 'Looma Pay');
    setContactPhone(business.contactPhone || '');
    setContactEmail(business.contactEmail || '');
    setDefaultSuccessUrl(business.defaultSuccessUrl || '');
    setDefaultCancelUrl(business.defaultCancelUrl || '');
    setDefaultExpiresInMinutes(String(business.defaultExpiresInMinutes || 60));
    setEnabledPaymentMethods(
      business.supportedPaymentMethods && business.supportedPaymentMethods.length > 0
        ? business.supportedPaymentMethods
        : ['MTN_MOMO_GH', 'TELECEL_CASH_GH', 'CARD_3DS', 'LOOMA_WALLET']
    );
    setEnabledCustomerFields(
      business.checkoutCustomerFields && business.checkoutCustomerFields.length > 0
        ? business.checkoutCustomerFields
        : ['FULL_NAME', 'EMAIL']
    );
    setMobileCheckoutLayout(business.mobileCheckoutLayout || '3in1');
    setLinkedCheckoutProductId(business.defaultCheckoutProductId || '');
  }, [
    business?.id,
    business?.checkoutBrandName,
    business?.displayName,
    business?.checkoutAccentColor,
    business?.customLogoUrl,
    business?.showPoweredBy,
    business?.poweredByLabel,
    business?.contactPhone,
    business?.contactEmail,
    business?.defaultSuccessUrl,
    business?.defaultCancelUrl,
    business?.defaultExpiresInMinutes,
    business?.supportedPaymentMethods,
    business?.checkoutCustomerFields,
    business?.mobileCheckoutLayout,
    business?.defaultCheckoutProductId,
  ]);

  useEffect(() => {
    const hasMomo =
      enabledPaymentMethods.includes('MTN_MOMO_GH') || enabledPaymentMethods.includes('TELECEL_CASH_GH');
    const hasCard = enabledPaymentMethods.includes('CARD_3DS');
    const hasWallet = enabledPaymentMethods.includes('LOOMA_WALLET');
    if (previewRailTab === 'MOMO' && !hasMomo) {
      if (hasCard) setPreviewRailTab('CARD');
      else if (hasWallet) setPreviewRailTab('LOOMA');
    } else if (previewRailTab === 'CARD' && !hasCard) {
      if (hasMomo) setPreviewRailTab('MOMO');
      else if (hasWallet) setPreviewRailTab('LOOMA');
    } else if (previewRailTab === 'LOOMA' && !hasWallet) {
      if (hasMomo) setPreviewRailTab('MOMO');
      else if (hasCard) setPreviewRailTab('CARD');
    }
  }, [enabledPaymentMethods, previewRailTab]);

  if (!business) {
    return (
      <div className="p-6 bg-white rounded-2xl border border-slate-200 text-sm text-slate-600">
        No active business profile is linked to this account.
      </div>
    );
  }

  const endpoints = snapshot.webhookEndpoints || [];
  const deliveries = snapshot.webhookDeliveries || [];
  const storefronts = snapshot.developerApps || [];
  const apiOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://pay.looma.app';

  const inspectedSession =
    snapshot.paymentIntents.find((p) => p.id === selectedSessionId) ||
    snapshot.paymentIntents.find((p) => !p.isAccountDefault && p.status === 'REQUIRES_ACTION') ||
    snapshot.paymentIntents.find((p) => !p.isAccountDefault) ||
    snapshot.paymentIntents[0] ||
    null;

  const checkoutTransactions = snapshot.transactions.filter(
    (tx) => tx.transactionType === 'PAYMENT' || tx.transactionType === 'REFUND'
  );

  function copyValue(token: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(token);
    setTimeout(() => setCopiedId((prev) => (prev === token ? null : prev)), 1800);
  }

  function handleLogoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setFeedback({ type: 'error', text: 'Upload a PNG, JPEG, WebP, or GIF logo image.' });
      return;
    }
    if (file.size > 250 * 1024) {
      setFeedback({ type: 'error', text: 'Logo file must be 250 KB or smaller.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSaveIntegrationSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultSuccessUrl: defaultSuccessUrl.trim() || null,
          defaultCancelUrl: defaultCancelUrl.trim() || null,
          defaultExpiresInMinutes: Number(defaultExpiresInMinutes) || 60,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to save checkout integration settings.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setFeedback({
        type: 'success',
        text: 'Default redirect URLs and session expiration settings updated for new API checkout sessions.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  function togglePaymentMethodSelection(methodId: CheckoutPaymentRail) {
    setEnabledPaymentMethods((prev) => {
      if (prev.includes(methodId)) {
        if (prev.length <= 1) {
          setFeedback({
            type: 'error',
            text: 'At least one payment method must remain enabled for customer checkout.',
          });
          return prev;
        }
        return prev.filter((m) => m !== methodId);
      }
      return [...prev, methodId];
    });
  }

  async function handleSaveSupportedPaymentMethods() {
    setFeedback(null);
    if (enabledPaymentMethods.length === 0) {
      setFeedback({ type: 'error', text: 'Select at least one payment method.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supportedPaymentMethods: enabledPaymentMethods,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to save supported payment methods.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setFeedback({
        type: 'success',
        text: `Supported checkout payment methods saved (${enabledPaymentMethods.length} active).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  function toggleCustomerFieldSelection(fieldId: CheckoutCustomerField) {
    setEnabledCustomerFields((prev) => {
      if (prev.includes(fieldId)) {
        if (prev.length <= 1) {
          setFeedback({
            type: 'error',
            text: 'Keep at least one customer information field enabled for checkout.',
          });
          return prev;
        }
        return prev.filter((f) => f !== fieldId);
      }
      return [...prev, fieldId];
    });
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkoutBrandName: brandDisplayName.trim(),
          checkoutAccentColor: brandAccent,
          customLogoUrl: customLogoUrl.trim() || null,
          showPoweredBy,
          poweredByLabel: poweredByLabel.trim() || 'Looma Pay',
          contactPhone: contactPhone.trim() || null,
          contactEmail: contactEmail.trim() || null,
          checkoutCustomerFields: enabledCustomerFields,
          mobileCheckoutLayout,
          defaultCheckoutProductId: linkedCheckoutProductId || null,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to save checkout branding.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setFeedback({
        type: 'success',
        text: 'Checkout branding, linked subscription/product, customer fields, and mobile layout saved.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!webhookUrl.trim()) {
      setFeedback({ type: 'error', text: 'Enter an HTTPS webhook endpoint URL.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/webhooks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: webhookUrl.trim(),
          subscribedEvents: selectedEvents,
          signingSecret: webhookSharedSecret.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to register webhook endpoint.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setRevealedWebhookSecret({
        endpointUrl: data.endpoint.url,
        secret: data.signingSecretOnce,
      });
      setShowWebhookSecret(true);
      setWebhookUrl('');
      setWebhookSharedSecret('');
      setFeedback({
        type: 'success',
        text: 'Webhook endpoint registered. Copy your signing secret below to verify HMAC-SHA256 signatures.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleWebhook(endpointId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/webhooks/${endpointId}/toggle`, {
        method: 'POST',
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to update webhook status.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setFeedback({ type: 'success', text: 'Webhook endpoint status updated.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRotateWebhookSecret(endpointId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/webhooks/${endpointId}/rotate-secret`, {
        method: 'POST',
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to rotate signing secret.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setRevealedWebhookSecret({
        endpointUrl: data.endpoint.url,
        secret: data.signingSecretOnce,
      });
      setShowWebhookSecret(true);
      setFeedback({ type: 'success', text: 'Webhook signing secret rotated.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendTestWebhook(endpointId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/webhooks/${endpointId}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType: 'payment.succeeded' }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to dispatch test webhook.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setFeedback({
        type: 'success',
        text: `Signed test webhook delivered (${data.delivery?.eventType || 'payment.succeeded'}).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteWebhook(endpointId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/webhooks/${endpointId}`, {
        method: 'DELETE',
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to delete webhook endpoint.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setConfirmDeleteWebhookId(null);
      setFeedback({ type: 'success', text: 'Webhook endpoint removed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateStorefront(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!newStoreName.trim()) {
      setFeedback({ type: 'error', text: 'Enter a storefront or application channel name.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/developers/apps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newStoreName.trim(),
          description: newStoreDesc.trim() || 'Connected Looma Pay checkout channel',
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to connect storefront channel.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setNewStoreName('');
      setNewStoreDesc('');
      setFeedback({ type: 'success', text: 'Storefront channel connected.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateStorefront(appId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/developers/apps/${appId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editStoreName, description: editStoreDesc }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to update storefront channel.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setEditingStoreId(null);
      setFeedback({ type: 'success', text: 'Storefront channel updated.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleStorefront(appId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/developers/apps/${appId}/toggle`, { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to update storefront status.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setFeedback({ type: 'success', text: 'Storefront status updated.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteStorefront(appId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/developers/apps/${appId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Unable to disconnect storefront.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setConfirmDeleteStoreId(null);
      setFeedback({ type: 'success', text: 'Storefront channel removed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExpireSession(intentId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-intents/${intentId}/expire`, { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not expire checkout session.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setFeedback({ type: 'success', text: `Checkout session ${intentId} expired.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteSession(intentId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-intents/${intentId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not remove checkout session.');
      if (data.snapshot) onSnapshotUpdated(data.snapshot);
      setConfirmDeleteSessionId(null);
      if (selectedSessionId === intentId) setSelectedSessionId(null);
      setFeedback({ type: 'success', text: `Checkout session ${intentId} removed.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  const showSection = (target: IntegrationSection) => section === target;

  const isMobileFrame = previewDevice === 'mobile';
  const previewBrandName = brandDisplayName.trim() || business.checkoutBrandName || business.displayName;
  const previewIcon = business.checkoutIcon || 'initials';
  const previewLogoUrl = customLogoUrl.trim() || undefined;
  const currencyPrefix =
    business.defaultCurrency === 'GHS'
      ? 'GH₵'
      : business.defaultCurrency === 'EUR'
      ? '€'
      : business.defaultCurrency === 'GBP'
      ? '£'
      : '$';
  const businessProducts = (snapshot.products || []).filter((p) => p.active);
  const linkedProduct = linkedCheckoutProductId
    ? (snapshot.products || []).find((p) => p.id === linkedCheckoutProductId && p.active) || null
    : null;
  const explicitSession = selectedSessionId
    ? snapshot.paymentIntents.find((p) => p.id === selectedSessionId) || null
    : null;
  const previewSessionPath = explicitSession
    ? `/checkout/${explicitSession.id}`
    : linkedProduct
    ? `/checkout/${linkedProduct.id}`
    : '/checkout/preview';
  const previewSessionFullUrl = buildAppDomainUrl(previewSessionPath);
  const previewAmountFormatted = explicitSession
    ? explicitSession.formattedAmount
    : linkedProduct
    ? linkedProduct.formattedPrice
    : `${currencyPrefix}0.00`;
  const previewFeeFormatted = `${currencyPrefix}0.00`;
  const previewOrderRef = explicitSession
    ? explicitSession.orderReference || explicitSession.transactionReference
    : '';
  const previewDescription = explicitSession
    ? explicitSession.description
    : linkedProduct
    ? linkedProduct.billingType === 'RECURRING' && linkedProduct.billingInterval
      ? `${linkedProduct.name} (${linkedProduct.billingInterval.toLowerCase()} subscription)`
      : linkedProduct.name
    : '';

  const previewAllowMtn = enabledPaymentMethods.includes('MTN_MOMO_GH');
  const previewAllowTelecel = enabledPaymentMethods.includes('TELECEL_CASH_GH');
  const previewAllowMomo = previewAllowMtn || previewAllowTelecel;
  const previewAllowCard = enabledPaymentMethods.includes('CARD_3DS');
  const previewAllowWallet = enabledPaymentMethods.includes('LOOMA_WALLET');

  return (
    <div className="space-y-6">
      {/* Section Filter Tabs — Checkout Branding first, API Keys links to existing /business/api-keys page */}
      <div className="p-2 bg-white rounded-2xl border border-slate-200">
        <div
          role="tablist"
          aria-label="Checkout integration sections"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/70"
        >
          {[
            { id: 'branding', label: 'Checkout Branding' },
            { id: 'payment-methods', label: 'Payment Methods' },
            { id: 'settings', label: 'Integration Settings' },
            { id: 'webhooks', label: 'Webhooks' },
            { id: 'api-docs', label: 'API Documentation' },
            { id: 'settlement-transactions', label: 'Transactions & Settlement' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={section === item.id}
              onClick={() => setSection(item.id as IntegrationSection)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                section === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* CHECKOUT INTEGRATION SETTINGS */}
      {showSection('settings') && (
        <div className="space-y-6">
          <section className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <Link2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Checkout Integration Settings</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Default return URLs, session expiration window, and connected storefront applications.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveIntegrationSettings} className="space-y-4">
                <div>
                  <label htmlFor="int-success-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Default Success Return URL
                  </label>
                  <input
                    id="int-success-url"
                    type="url"
                    value={defaultSuccessUrl}
                    onChange={(e) => setDefaultSuccessUrl(e.target.value)}
                    disabled={!canEditOwnerSettings}
                    placeholder="https://yourstore.com/orders/thank-you"
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8">
                    <label htmlFor="int-cancel-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Default Cancel / Return URL
                    </label>
                    <input
                      id="int-cancel-url"
                      type="url"
                      value={defaultCancelUrl}
                      onChange={(e) => setDefaultCancelUrl(e.target.value)}
                      disabled={!canEditOwnerSettings}
                      placeholder="https://yourstore.com/cart"
                      className="w-full px-3.5 py-2.5 min-h-[42px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label htmlFor="int-default-expiry" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Session Expiry
                    </label>
                    <select
                      id="int-default-expiry"
                      value={defaultExpiresInMinutes}
                      onChange={(e) => setDefaultExpiresInMinutes(e.target.value)}
                      disabled={!canEditOwnerSettings}
                      className="w-full px-3 py-2.5 min-h-[42px] text-xs font-medium border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      <option value="15">15 minutes</option>
                      <option value="30">30 minutes</option>
                      <option value="60">60 minutes</option>
                      <option value="1440">24 hours</option>
                      <option value="10080">7 days</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-slate-500">
                    Settlement currency: <strong className="font-mono text-slate-700">{business.defaultCurrency}</strong> · Applied automatically unless overridden in the API request.
                  </span>
                  <button
                    type="submit"
                    disabled={submitting || !canEditOwnerSettings}
                    className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl whitespace-nowrap shrink-0"
                  >
                    {canEditOwnerSettings ? 'Save Integration Settings' : 'Owner Only'}
                  </button>
                </div>
              </form>

              {/* Connected Storefronts Mini-Manager */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    Connected Storefronts &amp; Platforms ({storefronts.length})
                  </div>
                </div>

                {storefronts.length > 0 && (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                    {storefronts.map((app) => {
                      const isEditing = editingStoreId === app.id;
                      const isConfirming = confirmDeleteStoreId === app.id;
                      return (
                        <div key={app.id} className="p-3 space-y-2">
                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                aria-label="Edit storefront name"
                                value={editStoreName}
                                onChange={(e) => setEditStoreName(e.target.value)}
                                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                              />
                              <input
                                type="text"
                                aria-label="Edit storefront description"
                                value={editStoreDesc}
                                onChange={(e) => setEditStoreDesc(e.target.value)}
                                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleUpdateStorefront(app.id)}
                                  className="px-3 py-1 text-xs font-semibold text-white bg-blue-600 rounded-md"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingStoreId(null)}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 truncate">{app.name}</div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {app.description} ·{' '}
                                  <span
                                    className={
                                      app.status === 'ACTIVE'
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-amber-700 font-medium'
                                    }
                                  >
                                    {app.status === 'ACTIVE' ? 'Active' : 'Paused'}
                                  </span>
                                </div>
                              </div>
                              {perms.canManageTeam && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingStoreId(app.id);
                                      setEditStoreName(app.name);
                                      setEditStoreDesc(app.description);
                                    }}
                                    aria-label={`Edit ${app.name}`}
                                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStorefront(app.id)}
                                    className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                                  >
                                    {app.status === 'ACTIVE' ? 'Pause' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${app.name}`}
                                    onClick={() =>
                                      setConfirmDeleteStoreId(isConfirming ? null : app.id)
                                    }
                                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                          {isConfirming && (
                            <div className="p-2 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                              <span className="text-red-900">Remove {app.name}?</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStorefront(app.id)}
                                  className="px-2 py-1 font-semibold text-white bg-red-600 rounded"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteStoreId(null)}
                                  className="px-2 py-1 text-slate-700 bg-white border border-slate-200 rounded"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <form onSubmit={handleCreateStorefront} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    aria-label="New storefront channel name"
                    value={newStoreName}
                    onChange={(e) => setNewStoreName(e.target.value)}
                    disabled={!perms.canManageTeam}
                    placeholder="Add storefront (e.g. WooCommerce Web Store)"
                    className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-xl"
                  />
                  <input
                    type="text"
                    aria-label="New storefront channel description"
                    value={newStoreDesc}
                    onChange={(e) => setNewStoreDesc(e.target.value)}
                    disabled={!perms.canManageTeam}
                    placeholder="Channel description"
                    className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-xl"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !perms.canManageTeam}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl whitespace-nowrap shrink-0"
                  >
                    Connect Channel
                  </button>
                </form>
              </div>
            </section>
        </div>
      )}

      {/* 3. SUPPORTED PAYMENT METHOD CONFIGURATION */}
      {showSection('payment-methods') && (
        <section className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Supported Payment Method Configuration
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Control which payment rails appear on your hosted checkout page and are accepted by the payment orchestrator.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveSupportedPaymentMethods}
              disabled={submitting || !canEditOwnerSettings}
              className="px-4 py-2.5 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl whitespace-nowrap shrink-0"
            >
              {canEditOwnerSettings ? 'Save Payment Methods' : 'Owner Only'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {PAYMENT_METHOD_CATALOG.map((method) => {
              const isEnabled = enabledPaymentMethods.includes(method.id);
              return (
                <label
                  key={method.id}
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                    isEnabled
                      ? 'bg-blue-50/40 border-blue-600'
                      : 'bg-slate-50/60 border-slate-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{method.label}</span>
                      <input
                        type="checkbox"
                        aria-label={`Enable ${method.label}`}
                        checked={isEnabled}
                        disabled={!canEditOwnerSettings}
                        onChange={() => togglePaymentMethodSelection(method.id)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">{method.provider}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{method.description}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-[11px]">
                    <span className="font-mono text-slate-500">{method.id}</span>
                    <span
                      className={`font-semibold ${
                        isEnabled ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {isEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. CHECKOUT BRANDING & LIVE HOSTED CHECKOUT PREVIEW */}
      {showSection('branding') && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Checkout Branding Controls */}
          <div className="lg:col-span-5 p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Checkout Branding</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure merchant display name, custom logo, brand accent, and support contacts shown on hosted checkout sessions.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <CheckoutBrandBadge
                name={previewBrandName}
                icon={previewIcon}
                accent={brandAccent}
                logoUrl={previewLogoUrl}
                size="md"
              />
              <div className="min-w-0 text-xs">
                <div className="font-semibold text-slate-900 truncate">{previewBrandName}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {showPoweredBy ? `Powered by ${poweredByLabel || 'Looma Pay'}` : 'White-label checkout header'}
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveBranding} className="space-y-4">
              <div>
                <label htmlFor="int-brand-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Checkout Display Name
                </label>
                <input
                  id="int-brand-name"
                  type="text"
                  value={brandDisplayName}
                  onChange={(e) => setBrandDisplayName(e.target.value)}
                  disabled={!canEditOwnerSettings}
                  placeholder={business.displayName}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">Icon Color</span>
                <div className="flex flex-wrap items-center gap-2">
                  {CHECKOUT_ACCENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={!canEditOwnerSettings}
                      aria-label={`Color ${opt.label}`}
                      aria-pressed={brandAccent === opt.key}
                      onClick={() => setBrandAccent(opt.key)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                        brandAccent === opt.key
                          ? 'bg-blue-50 border-blue-600 text-blue-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`w-3 h-3 rounded-full ${opt.swatchClass}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="int-logo-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Custom Logo URL (HTTPS or Upload)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="int-logo-url"
                    type="url"
                    value={customLogoUrl.startsWith('data:') ? '' : customLogoUrl}
                    onChange={(e) => setCustomLogoUrl(e.target.value)}
                    disabled={!canEditOwnerSettings}
                    placeholder="https://yourstore.com/logo.png"
                    className="flex-1 min-w-0 px-3.5 py-2 min-h-[40px] text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                  <label className="px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={!canEditOwnerSettings}
                      onChange={handleLogoFileUpload}
                      className="sr-only"
                    />
                  </label>
                  {customLogoUrl && (
                    <button
                      type="button"
                      disabled={!canEditOwnerSettings}
                      onClick={() => setCustomLogoUrl('')}
                      className="px-2.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="int-contact-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Support Mobile / Phone
                  </label>
                  <input
                    id="int-contact-phone"
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    disabled={!canEditOwnerSettings}
                    placeholder="+233 30 294 8100"
                    className="w-full px-3.5 py-2 min-h-[40px] text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="int-contact-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Support Email
                  </label>
                  <input
                    id="int-contact-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    disabled={!canEditOwnerSettings}
                    placeholder="support@yourstore.com"
                    className="w-full px-3.5 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={showPoweredBy}
                      onChange={(e) => setShowPoweredBy(e.target.checked)}
                      disabled={!canEditOwnerSettings}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>Show Powered By</span>
                  </label>
                  <input
                    type="text"
                    aria-label="Powered by attribution label"
                    value={poweredByLabel}
                    onChange={(e) => setPoweredByLabel(e.target.value)}
                    disabled={!canEditOwnerSettings || !showPoweredBy}
                    placeholder="Looma Pay"
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </div>

              {/* Linked Subscription / Product for Checkout Form */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label
                      htmlFor="brand-linked-product"
                      className="block text-xs font-semibold text-slate-900"
                    >
                      Link Subscription or Product Plan to Checkout Form
                    </label>
                    <span className="block text-[11px] text-slate-500">
                      Attach a subscription plan or product so this checkout form processes live payments at the product&apos;s price instead of a 0.00 template preview.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/business/subscriptions')}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 shrink-0"
                  >
                    Manage Products →
                  </button>
                </div>

                <select
                  id="brand-linked-product"
                  value={linkedCheckoutProductId}
                  disabled={!canEditOwnerSettings}
                  onChange={(e) => {
                    setLinkedCheckoutProductId(e.target.value);
                    setSelectedSessionId(null);
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-xs font-medium border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                >
                  <option value="">
                    Dynamic API Order Checkout (0.00 Preview until linked or created via API)
                  </option>
                  {businessProducts.map((prod) => {
                    const twoWords = prod.name.trim().split(/\s+/).slice(0, 2).join(' ');
                    return (
                      <option key={prod.id} value={prod.id}>
                        {twoWords} ({prod.id}) — {prod.formattedPrice}
                        {prod.billingType === 'RECURRING' && prod.billingInterval
                          ? ` / ${prod.billingInterval.toLowerCase()}`
                          : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Customer Information to Collect on Checkout */}
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs font-semibold text-slate-900">
                      Customer Information to Collect
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Enable the customer data fields required during checkout.
                    </span>
                  </div>
                  <span className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-blue-50 text-blue-700 rounded border border-blue-200 shrink-0">
                    {enabledCustomerFields.length} enabled
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CUSTOMER_FIELD_CATALOG.map((field) => {
                    const isChecked = enabledCustomerFields.includes(field.id);
                    return (
                      <label
                        key={field.id}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                          isChecked
                            ? 'bg-blue-50/50 border-blue-600 text-slate-900'
                            : 'bg-slate-50/60 border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{field.label}</div>
                          <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                            {field.description}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          aria-label={`Collect ${field.label}`}
                          checked={isChecked}
                          disabled={!canEditOwnerSettings}
                          onChange={() => toggleCustomerFieldSelection(field.id)}
                          className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Mobile Checkout Form Layout (3-in-1 vs 2-in-1) */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div>
                  <span className="block text-xs font-semibold text-slate-900">
                    Mobile Checkout Form Layout
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Choose between a 3-in-1 unified mobile form or a 2-in-1 compact 2-step mobile form.
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canEditOwnerSettings}
                    aria-pressed={mobileCheckoutLayout === '3in1'}
                    onClick={() => {
                      setMobileCheckoutLayout('3in1');
                      setPreviewDeviceAuto(false);
                      setPreviewDevice('mobile');
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      mobileCheckoutLayout === '3in1'
                        ? 'bg-blue-50/60 border-blue-600 text-blue-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold">3-in-1 Mobile Form</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                      Summary + Customer Data + Payment Rails all in one view.
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!canEditOwnerSettings}
                    aria-pressed={mobileCheckoutLayout === '2in1'}
                    onClick={() => {
                      setMobileCheckoutLayout('2in1');
                      setMobilePreviewStep('details');
                      setPreviewDeviceAuto(false);
                      setPreviewDevice('mobile');
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      mobileCheckoutLayout === '2in1'
                        ? 'bg-blue-50/60 border-blue-600 text-blue-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold">2-in-1 Mobile Form</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                      Compact 2-step flow: 1. Customer Details → 2. Payment.
                    </div>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !canEditOwnerSettings}
                className="w-full py-2.5 px-4 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {canEditOwnerSettings ? 'Save Checkout Branding' : 'Owner Only'}
              </button>
            </form>
          </div>

          {/* Right: Live Hosted Checkout Preview (Live / Code + 3in1/2in1 Mobile Form + Desktop/Mobile toggles) */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Checkout preview mode"
                  className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewModeTab === 'live'}
                    onClick={() => setPreviewModeTab('live')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      previewModeTab === 'live'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Live
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewModeTab === 'code'}
                    onClick={() => setPreviewModeTab('code')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                      previewModeTab === 'code'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>Code</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {previewModeTab === 'live' && (
                  <>
                    <div
                      role="group"
                      aria-label="Mobile checkout layout mode"
                      className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70"
                    >
                      <button
                        type="button"
                        aria-pressed={mobileCheckoutLayout === '3in1'}
                        onClick={() => {
                          setMobileCheckoutLayout('3in1');
                          setPreviewDeviceAuto(false);
                          setPreviewDevice('mobile');
                        }}
                        className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                          mobileCheckoutLayout === '3in1'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        3-in-1
                      </button>
                      <button
                        type="button"
                        aria-pressed={mobileCheckoutLayout === '2in1'}
                        onClick={() => {
                          setMobileCheckoutLayout('2in1');
                          setMobilePreviewStep('details');
                          setPreviewDeviceAuto(false);
                          setPreviewDevice('mobile');
                        }}
                        className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                          mobileCheckoutLayout === '2in1'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        2-in-1
                      </button>
                    </div>

                    <div
                      role="group"
                      aria-label="Checkout preview viewport"
                      className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70"
                    >
                      <button
                        type="button"
                        aria-label="Desktop preview"
                        title="Desktop preview"
                        aria-pressed={previewDevice === 'desktop'}
                        onClick={() => {
                          setPreviewDeviceAuto(false);
                          setPreviewDevice('desktop');
                        }}
                        className={`p-1.5 rounded-md inline-flex items-center justify-center transition-colors ${
                          previewDevice === 'desktop'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <Monitor className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Mobile preview"
                        title="Mobile preview"
                        aria-pressed={previewDevice === 'mobile'}
                        onClick={() => {
                          setPreviewDeviceAuto(false);
                          setPreviewDevice('mobile');
                        }}
                        className={`p-1.5 rounded-md inline-flex items-center justify-center transition-colors ${
                          previewDevice === 'mobile'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <Smartphone className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate(previewSessionPath)}
                  className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
                >
                  <span>Open Hosted Page</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {previewModeTab === 'live' ? (
              <div
                data-preview-mode={previewDevice}
                data-mobile-layout={mobileCheckoutLayout}
                className="p-4 sm:p-5 bg-slate-100/75 overflow-x-auto"
              >
                <div
                  className={
                    isMobileFrame
                      ? 'w-[350px] max-w-full mx-auto bg-white rounded-[28px] border-[4px] border-slate-900 shadow-sm overflow-hidden'
                      : 'w-full min-w-[520px] bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden'
                  }
                >
                  {isMobileFrame ? (
                    <div className="px-4 pt-2.5 pb-2 bg-slate-900 text-white">
                      <div className="flex items-center justify-between text-[10px] font-medium">
                        <span className="font-mono">9:41</span>
                        <span className="w-16 h-3.5 rounded-full bg-slate-800 border border-slate-700" aria-hidden="true" />
                        <span className="text-slate-300">5G · 100%</span>
                      </div>
                      <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-300">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="font-mono text-[10px] truncate">
                            {formatDisplayDomainUrl('/checkout')}
                          </span>
                        </span>
                        <span className="text-[10px] font-semibold text-blue-400 shrink-0">
                          {mobileCheckoutLayout === '3in1' ? '3-in-1 Checkout' : '2-in-1 Checkout'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                        </div>
                        <div className="inline-flex items-center gap-1 text-[11px] text-slate-500 truncate">
                          <span className="text-slate-400">Merchant Storefront</span>
                          <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                          <span className="font-semibold text-blue-600">Hosted Checkout</span>
                          <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                          <span className="text-slate-400">Webhook &amp; Redirect</span>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-500 truncate max-w-[230px]">
                        <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                        <span className="truncate">{formatDisplayDomainUrl('/checkout')}</span>
                      </div>
                    </div>
                  )}

                  {isMobileFrame && mobileCheckoutLayout === '2in1' ? (
                    /* 2-IN-1 MOBILE CHECKOUT FORM PREVIEW (Compact Header + 2-Step Customer Info & Payment) */
                    <div className="divide-y divide-slate-200">
                      {/* Compact Top Merchant & Amount Bar */}
                      <div className="p-3.5 bg-slate-50/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckoutBrandBadge
                            name={previewBrandName}
                            icon={previewIcon}
                            accent={brandAccent}
                            logoUrl={previewLogoUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {previewBrandName}
                            </div>
                            <div className="text-[10px] text-slate-500">2-in-1 Mobile Checkout</div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] text-slate-500">Total due</div>
                          <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                            {previewAmountFormatted}
                          </div>
                        </div>
                      </div>

                      {/* 2-in-1 Step Switcher */}
                      <div className="p-2 bg-slate-100/80 grid grid-cols-2 gap-1 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setMobilePreviewStep('details')}
                          className={`py-1.5 px-2 rounded-lg transition-colors ${
                            mobilePreviewStep === 'details'
                              ? 'bg-white text-blue-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          1. Customer Info ({enabledCustomerFields.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobilePreviewStep('payment')}
                          className={`py-1.5 px-2 rounded-lg transition-colors ${
                            mobilePreviewStep === 'payment'
                              ? 'bg-white text-blue-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          2. Payment Method
                        </button>
                      </div>

                      {mobilePreviewStep === 'details' ? (
                        <div className="p-4 space-y-3">
                          <div className="space-y-2">
                            <div className="text-xs font-semibold text-slate-900">
                              Customer Information
                            </div>
                            {CUSTOMER_FIELD_CATALOG.filter((f) =>
                              enabledCustomerFields.includes(f.id)
                            ).map((field) => (
                              <div key={field.id}>
                                <span className="block text-[11px] font-medium text-slate-700 mb-1">
                                  {field.label}
                                </span>
                                <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500 truncate">
                                  {field.placeholder}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                            <div className="flex items-center justify-between text-slate-500">
                              <span>Order total</span>
                              <span className="font-mono text-slate-900">{previewAmountFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-slate-500">
                              <span>Customer fee</span>
                              <span className="font-mono text-slate-400">{previewFeeFormatted}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setMobilePreviewStep('payment')}
                            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 text-white text-xs font-semibold text-center"
                          >
                            Continue to Payment →
                          </button>
                        </div>
                      ) : (
                        <div className="p-4 space-y-3.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-900">Payment method</span>
                            <button
                              type="button"
                              onClick={() => setMobilePreviewStep('details')}
                              className="text-[11px] font-medium text-blue-600 hover:underline"
                            >
                              ← Edit customer info
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {previewAllowMomo && (
                              <button
                                type="button"
                                onClick={() => setPreviewRailTab('MOMO')}
                                className={`flex-1 min-w-[85px] px-2 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 ${
                                  previewRailTab === 'MOMO'
                                    ? 'bg-blue-50 border-blue-600 text-blue-700'
                                    : 'bg-white border-slate-200 text-slate-600'
                                }`}
                              >
                                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                <span>MoMo</span>
                              </button>
                            )}
                            {previewAllowCard && (
                              <button
                                type="button"
                                onClick={() => setPreviewRailTab('CARD')}
                                className={`flex-1 min-w-[85px] px-2 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 ${
                                  previewRailTab === 'CARD'
                                    ? 'bg-blue-50 border-blue-600 text-blue-700'
                                    : 'bg-white border-slate-200 text-slate-600'
                                }`}
                              >
                                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                                <span>Card</span>
                              </button>
                            )}
                            {previewAllowWallet && (
                              <button
                                type="button"
                                onClick={() => setPreviewRailTab('LOOMA')}
                                className={`flex-1 min-w-[85px] px-2 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 ${
                                  previewRailTab === 'LOOMA'
                                    ? 'bg-blue-50 border-blue-600 text-blue-700'
                                    : 'bg-white border-slate-200 text-slate-600'
                                }`}
                              >
                                <Wallet className="w-3.5 h-3.5 shrink-0" />
                                <span>Wallet</span>
                              </button>
                            )}
                          </div>

                          {previewRailTab === 'MOMO' && previewAllowMomo && (
                            <div className="space-y-2 text-xs">
                              <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-medium">
                                {[
                                  previewAllowMtn ? 'MTN Mobile Money' : null,
                                  previewAllowTelecel ? 'Telecel Cash' : null,
                                ]
                                  .filter(Boolean)
                                  .join(' / ')}
                              </div>
                              <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                +233 24 000 0000
                              </div>
                            </div>
                          )}

                          {previewRailTab === 'CARD' && previewAllowCard && (
                            <div className="space-y-2 text-xs">
                              <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                4242 •••• •••• 4242
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                  MM / YY
                                </div>
                                <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                  CVC •••
                                </div>
                              </div>
                            </div>
                          )}

                          {previewRailTab === 'LOOMA' && previewAllowWallet && (
                            <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-600">
                              customer@looma.com
                            </div>
                          )}

                          <div className="pt-1 space-y-1.5">
                            <div className="w-full py-2.5 px-4 rounded-xl bg-blue-600 text-white text-xs font-semibold text-center">
                              Pay {previewAmountFormatted}
                            </div>
                            <div className="text-[10px] text-slate-500 text-center">
                              {showPoweredBy
                                ? `Powered by ${poweredByLabel || 'Looma Pay'}`
                                : `Secured checkout for ${previewBrandName}`}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* DESKTOP OR 3-IN-1 UNIFIED MOBILE CHECKOUT PREVIEW (1. Summary + 2. Customer Info + 3. Payment Method) */
                    <div className={isMobileFrame ? 'flex flex-col' : 'grid grid-cols-12'}>
                      {/* 1. Order Summary Column */}
                      <div
                        className={`${
                          isMobileFrame
                            ? 'border-b border-slate-200 p-4'
                            : 'col-span-5 border-r border-slate-200 p-5'
                        } bg-slate-50/70 flex flex-col justify-between gap-4`}
                      >
                        <div className="space-y-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CheckoutBrandBadge
                                name={previewBrandName}
                                icon={previewIcon}
                                accent={brandAccent}
                                logoUrl={previewLogoUrl}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {previewBrandName}
                                </div>
                                {previewOrderRef && (
                                  <div className="text-[11px] font-mono text-slate-500 truncate">
                                    {previewOrderRef}
                                  </div>
                                )}
                              </div>
                            </div>
                            {isMobileFrame && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 rounded border border-blue-200 shrink-0">
                                3-in-1 Form
                              </span>
                            )}
                          </div>

                          <div>
                            <div className="text-[11px] font-medium text-slate-500">
                              Amount due
                            </div>
                            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 mt-0.5">
                              {previewAmountFormatted}
                            </div>
                            {previewDescription && (
                              <div className="text-xs font-semibold text-slate-900 mt-2 leading-snug">
                                {previewDescription}
                              </div>
                            )}
                          </div>

                          <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between text-slate-600">
                              <span>Order total</span>
                              <span className="font-mono tabular-nums text-slate-900">
                                {previewAmountFormatted}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-600">
                              <span>Customer fee</span>
                              <span className="font-mono tabular-nums text-slate-400">{previewFeeFormatted}</span>
                            </div>
                            <div className="pt-2 border-t border-slate-200 flex items-center justify-between font-semibold text-slate-900">
                              <span>Total due</span>
                              <span className="font-mono tabular-nums">{previewAmountFormatted}</span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-200 space-y-1 text-[11px] text-slate-500">
                          <div className="flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">Returns to {previewBrandName}</span>
                          </div>
                          {(contactPhone || contactEmail) && (
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-500 pl-5">
                              {contactPhone && <span>{contactPhone}</span>}
                              {contactEmail && <span className="truncate">{contactEmail}</span>}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 2. Customer Information + 3. Payment Method Column */}
                      <div className={`${isMobileFrame ? 'p-4' : 'col-span-7 p-5'} space-y-4`}>
                        {/* Merchant-Enabled Customer Data Collection Fields */}
                        <div className="space-y-2.5 pb-3.5 border-b border-slate-200/80">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-900">
                              Customer information
                            </div>
                            <span className="text-[10px] font-mono text-slate-500">
                              {enabledCustomerFields.length}{' '}
                              {enabledCustomerFields.length === 1 ? 'field' : 'fields'}
                            </span>
                          </div>
                          <div
                            className={
                              isMobileFrame
                                ? 'space-y-2'
                                : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                            }
                          >
                            {CUSTOMER_FIELD_CATALOG.filter((f) =>
                              enabledCustomerFields.includes(f.id)
                            ).map((field) => (
                              <div
                                key={field.id}
                                className={
                                  !isMobileFrame &&
                                  (field.id === 'DELIVERY_ADDRESS' ||
                                    field.id === 'BILLING_ADDRESS' ||
                                    field.id === 'ORDER_NOTE')
                                    ? 'sm:col-span-2'
                                    : ''
                                }
                              >
                                <span className="block text-[11px] font-medium text-slate-700 mb-1">
                                  {field.label}
                                </span>
                                <div className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500 truncate">
                                  {field.placeholder}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs font-semibold text-slate-900">Payment method</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Showing {enabledPaymentMethods.length} merchant-enabled payment{' '}
                            {enabledPaymentMethods.length === 1 ? 'method' : 'methods'}.
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {previewAllowMomo && (
                            <button
                              type="button"
                              onClick={() => setPreviewRailTab('MOMO')}
                              className={`flex-1 min-w-[90px] px-2.5 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 ${
                                previewRailTab === 'MOMO'
                                  ? 'bg-blue-50 border-blue-600 text-blue-700'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Smartphone className="w-3.5 h-3.5 shrink-0" />
                              <span>Mobile Money</span>
                            </button>
                          )}
                          {previewAllowCard && (
                            <button
                              type="button"
                              onClick={() => setPreviewRailTab('CARD')}
                              className={`flex-1 min-w-[90px] px-2.5 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 ${
                                previewRailTab === 'CARD'
                                  ? 'bg-blue-50 border-blue-600 text-blue-700'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <CreditCard className="w-3.5 h-3.5 shrink-0" />
                              <span>Card</span>
                            </button>
                          )}
                          {previewAllowWallet && (
                            <button
                              type="button"
                              onClick={() => setPreviewRailTab('LOOMA')}
                              className={`flex-1 min-w-[90px] px-2.5 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 ${
                                previewRailTab === 'LOOMA'
                                  ? 'bg-blue-50 border-blue-600 text-blue-700'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Wallet className="w-3.5 h-3.5 shrink-0" />
                              <span>Looma Wallet</span>
                            </button>
                          )}
                        </div>

                        {previewRailTab === 'MOMO' && previewAllowMomo && (
                          <div className="space-y-2.5 text-xs">
                            <div>
                              <span className="block text-[11px] font-medium text-slate-700 mb-1">
                                Enabled Mobile Money Network
                              </span>
                              <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-medium">
                                {[
                                  previewAllowMtn ? 'MTN Mobile Money' : null,
                                  previewAllowTelecel ? 'Telecel Cash' : null,
                                ]
                                  .filter(Boolean)
                                  .join(' / ')}
                              </div>
                            </div>
                            <div>
                              <span className="block text-[11px] font-medium text-slate-700 mb-1">
                                Customer Mobile Number
                              </span>
                              <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                +233 24 000 0000
                              </div>
                            </div>
                          </div>
                        )}

                        {previewRailTab === 'CARD' && previewAllowCard && (
                          <div className="space-y-2.5 text-xs">
                            <div>
                              <span className="block text-[11px] font-medium text-slate-700 mb-1">
                                Card Number
                              </span>
                              <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                4242 •••• •••• 4242
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <span className="block text-[11px] font-medium text-slate-700 mb-1">
                                  Expiration Date
                                </span>
                                <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                  MM / YY
                                </div>
                              </div>
                              <div>
                                <span className="block text-[11px] font-medium text-slate-700 mb-1">
                                  CVC / CVV
                                </span>
                                <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                                  •••
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {previewRailTab === 'LOOMA' && previewAllowWallet && (
                          <div className="space-y-2 text-xs">
                            <span className="block text-[11px] font-medium text-slate-700">
                              Customer Looma Handle
                            </span>
                            <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">
                              customer@looma.com
                            </div>
                          </div>
                        )}

                        <div className="pt-2 space-y-2">
                          <div className="w-full py-2.5 px-4 rounded-xl bg-blue-600 text-white text-xs font-semibold text-center">
                            Pay {previewAmountFormatted}
                          </div>
                          <div className="text-[11px] text-slate-500 text-center">
                            {showPoweredBy
                              ? `Powered by ${poweredByLabel || 'Looma Pay'}`
                              : `Secured checkout for ${previewBrandName}`}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Code tab inside Checkout Preview */
              <div className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    Hosted Redirect &amp; Embed Integration Code
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(
                        'preview-code',
                        `// Backend creates checkout session via Looma Pay API\nconst response = await fetch("${apiOrigin}/v1/developer/checkout-sessions", {\n  method: "POST",\n  headers: {\n    "Authorization": "Bearer lp_sec_test_...",\n    "Content-Type": "application/json"\n  },\n  body: JSON.stringify({\n    amountDisplay: "240.00",\n    currency: "${business.defaultCurrency}",\n    orderReference: "ORD-2026-8841",\n    description: "Order #ORD-2026-8841",\n    customerEmail: "customer@example.com",\n    successUrl: "${defaultSuccessUrl || 'https://yourstore.com/orders/thank-you'}",\n    cancelUrl: "${defaultCancelUrl || 'https://yourstore.com/cart'}"\n  })\n});\nconst { checkoutUrl } = await response.json();\n// Redirect customer to hosted checkout page`
                      )
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                  >
                    {copiedId === 'preview-code' ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === 'preview-code' ? 'Copied' : 'Copy Code'}</span>
                  </button>
                </div>
                <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`// 1. Your backend calculates the order total and creates a session:
const response = await fetch("${apiOrigin}/v1/developer/checkout-sessions", {
  method: "POST",
  headers: {
    "Authorization": "Bearer lp_sec_test_...",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    amountDisplay: "240.00",
    currency: "${business.defaultCurrency}",
    orderReference: "ORD-2026-8841",
    description: "Order #ORD-2026-8841",
    customerEmail: "customer@example.com",
    successUrl: "${defaultSuccessUrl || 'https://yourstore.com/orders/thank-you'}",
    cancelUrl: "${defaultCancelUrl || 'https://yourstore.com/cart'}"
  })
});
const { sessionId, checkoutUrl, embedUrl } = await response.json();

// 2. Redirect customer to the hosted checkout URL:
//    ${previewSessionFullUrl}`}
                </pre>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 5. WEBHOOK CONFIGURATION */}
      {showSection('webhooks') && (
        <section className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Webhook className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Webhook Configuration</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Looma Pay dispatches HMAC-SHA256 signed webhook events (<code className="font-mono">X-Looma-Signature</code>) when customers complete payment on the hosted checkout page.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {endpoints.length} {endpoints.length === 1 ? 'endpoint' : 'endpoints'} · {deliveries.length} deliveries
            </span>
          </div>

          {revealedWebhookSecret && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  <span>Copy Webhook Signing Secret for {revealedWebhookSecret.endpointUrl}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowWebhookSecret((v) => !v)}
                    className="px-2.5 py-1 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg inline-flex items-center gap-1"
                  >
                    {showWebhookSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showWebhookSecret ? 'Hide' : 'Reveal'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyValue('wh-secret', revealedWebhookSecret.secret)}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-white border border-amber-300 rounded-lg inline-flex items-center gap-1"
                  >
                    {copiedId === 'wh-secret' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'wh-secret' ? 'Copied' : 'Copy Secret'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealedWebhookSecret(null)}
                    aria-label="Dismiss signing secret"
                    className="p-1 text-amber-800 hover:text-amber-950"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-white border border-amber-200 font-mono text-xs text-slate-900 break-all">
                {showWebhookSecret ? revealedWebhookSecret.secret : '••••••••••••••••••••••••••••••••••••••••'}
              </div>
            </div>
          )}

          <form onSubmit={handleCreateWebhook} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-9">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="int-wh-url" className="block text-xs font-medium text-slate-700">
                    Webhook Endpoint URL (HTTPS)
                  </label>
                  <button
                    type="button"
                    disabled={!canManageWebhooksAndKeys}
                    onClick={() =>
                      setWebhookUrl(
                        'https://looma-commerce-api.prigidcollection.workers.dev/api/payments/webhook/looma-pay'
                      )
                    }
                    className="text-[11px] font-semibold text-blue-700 hover:text-blue-800 disabled:opacity-50"
                  >
                    Use Looma Commerce webhook URL
                  </button>
                </div>
                <input
                  id="int-wh-url"
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  disabled={!canManageWebhooksAndKeys}
                  placeholder="https://looma-commerce-api.prigidcollection.workers.dev/api/payments/webhook/looma-pay"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={submitting || !canManageWebhooksAndKeys}
                  className="w-full py-2.5 px-4 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Endpoint</span>
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="int-wh-secret" className="block text-xs font-medium text-slate-700 mb-1.5">
                Shared Webhook Secret (optional — leave blank to auto-generate)
              </label>
              <input
                id="int-wh-secret"
                type="password"
                value={webhookSharedSecret}
                onChange={(e) => setWebhookSharedSecret(e.target.value)}
                disabled={!canManageWebhooksAndKeys}
                placeholder="whsec_... (16–128 characters matching your platform webhook secret)"
                className="w-full px-3.5 py-2 min-h-[40px] text-xs font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="text-xs font-medium text-slate-600">Subscribed events:</span>
              {WEBHOOK_EVENT_OPTIONS.map((evt) => {
                const checked = selectedEvents.includes(evt.id);
                return (
                  <label
                    key={evt.id}
                    className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedEvents((prev) => Array.from(new Set([...prev, evt.id])));
                        } else {
                          setSelectedEvents((prev) => prev.filter((item) => item !== evt.id));
                        }
                      }}
                      disabled={!canManageWebhooksAndKeys}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>{evt.label}</span>
                  </label>
                );
              })}
            </div>
          </form>

          {endpoints.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              No webhook endpoints configured yet. Add an HTTPS URL above to receive real-time payment notifications.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
              {endpoints.map((ep) => {
                const isConfirming = confirmDeleteWebhookId === ep.id;
                return (
                  <div key={ep.id} className="p-4 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-mono text-xs font-semibold text-slate-900 break-all">
                            {ep.url}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span
                            className={`text-xs font-semibold ${
                              ep.status === 'ACTIVE' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {ep.status === 'ACTIVE' ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>Secret: {ep.signingSecretMasked}</span>
                          <span aria-hidden="true">·</span>
                          <span>Events: {ep.subscribedEvents.join(', ')}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={submitting || !canManageWebhooksAndKeys}
                          onClick={() => handleSendTestWebhook(ep.id)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Send className="w-3 h-3" />
                          <span>Send Test</span>
                        </button>
                        <button
                          type="button"
                          disabled={submitting || !canManageWebhooksAndKeys}
                          onClick={() => handleRotateWebhookSecret(ep.id)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Rotate Secret</span>
                        </button>
                        <button
                          type="button"
                          disabled={submitting || !canManageWebhooksAndKeys}
                          onClick={() => handleToggleWebhook(ep.id)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                        >
                          {ep.status === 'ACTIVE' ? 'Pause' : 'Enable'}
                        </button>
                        {canManageWebhooksAndKeys && (
                          <button
                            type="button"
                            aria-label={`Delete webhook ${ep.url}`}
                            onClick={() => setConfirmDeleteWebhookId(isConfirming ? null : ep.id)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                        <span className="text-red-900 font-medium">Remove webhook endpoint {ep.url}?</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDeleteWebhook(ep.id)}
                            className="px-3 py-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteWebhookId(null)}
                            className="px-2.5 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {deliveries.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700">Recent Webhook Deliveries</div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-3.5">Event</th>
                      <th className="py-2.5 px-3.5">Status</th>
                      <th className="py-2.5 px-3.5">Endpoint</th>
                      <th className="py-2.5 px-3.5">HMAC Signature</th>
                      <th className="py-2.5 px-3.5 text-right">Delivered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deliveries.slice(0, 6).map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {d.eventType}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap font-mono tabular-nums text-emerald-700">
                          {d.httpStatus} · {d.deliveryStatus}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-600 max-w-[240px] truncate">
                          {d.url}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-400 max-w-[160px] truncate">
                          {d.hmacSignature}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(d.deliveredAt).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 6. API DOCUMENTATION */}
      {showSection('api-docs') && (
        <section className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Standard Payment Gateway API Documentation
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  The 4 standard Stripe/Paystack-compatible gateway endpoints for Looma Commerce and external platforms.
                </p>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="API documentation steps"
              className="flex flex-wrap items-center p-1 bg-slate-100 rounded-lg border border-slate-200/70"
            >
              {[
                { id: 'initialize', label: '1. Initialize & Checkout' },
                { id: 'verify', label: '2. Verify Payment' },
                { id: 'webhook', label: '3. Signed Webhook' },
                { id: 'refund', label: '4. Refund Payment' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={apiDocTab === t.id}
                  onClick={() => setApiDocTab(t.id as 'initialize' | 'verify' | 'webhook' | 'refund')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    apiDocTab === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
            <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">1. Initialize Payment</div>
              <p className="text-slate-600 leading-relaxed break-words">
                Call <code className="font-mono break-all">POST /api/payments/initialize</code> with your merchant secret key to get <code className="font-mono break-words">{'{ checkoutUrl, reference }'}</code>.
              </p>
            </div>
            <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">2. Hosted Checkout</div>
              <p className="text-slate-600 leading-relaxed break-words">
                Redirect the buyer to <code className="font-mono break-all">GET /checkout/:reference</code>. After payment, Looma Pay redirects to <code className="font-mono break-all">callbackUrl?reference=...</code>.
              </p>
            </div>
            <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">3. Verify Payment</div>
              <p className="text-slate-600 leading-relaxed break-words">
                Call <code className="font-mono break-all">GET /api/payments/verify/:reference</code> server-side for authoritative <code className="font-mono">paid | pending | failed</code> status.
              </p>
            </div>
            <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">4. Signed Webhook &amp; Refund</div>
              <p className="text-slate-600 leading-relaxed break-words">
                Looma Pay POSTs HMAC-SHA256 signed events to your webhook and supports <code className="font-mono break-all">POST /api/payments/refund</code>.
              </p>
            </div>
          </div>

          {apiDocTab === 'initialize' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-mono font-semibold text-slate-800">
                  POST {apiOrigin}/api/payments/initialize &rarr; GET {apiOrigin}/checkout/:reference
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copyValue(
                      'doc-create',
                      `curl -X POST "${apiOrigin}/api/payments/initialize" \\\n  -H "Authorization: Bearer lp_sec_test_YOUR_SECRET_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "amount": 32000,\n    "currency": "${business.defaultCurrency}",\n    "email": "ama.boateng@example.com",\n    "reference": "LOOMA-ORD-2026-9042",\n    "callbackUrl": "${defaultSuccessUrl || 'https://looma-commerce.app/checkout/callback'}",\n    "metadata": { "orderId": "ord_9042", "store": "Looma Commerce" }\n  }'`
                    )
                  }
                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1"
                >
                  {copiedId === 'doc-create' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'doc-create' ? 'Copied' : 'Copy cURL'}</span>
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`// 1. Initialize Payment (Server-Side with Merchant Secret Key)
POST ${apiOrigin}/api/payments/initialize
Authorization: Bearer lp_sec_test_YOUR_SECRET_KEY
Content-Type: application/json

{
  "amount": 32000,
  "currency": "${business.defaultCurrency}",
  "email": "ama.boateng@example.com",
  "reference": "LOOMA-ORD-2026-9042",
  "callbackUrl": "${defaultSuccessUrl || 'https://looma-commerce.app/checkout/callback'}",
  "metadata": {
    "orderId": "ord_9042",
    "store": "Looma Commerce"
  }
}

// Response (201 Created)
{
  "status": true,
  "reference": "LOOMA-ORD-2026-9042",
  "checkoutUrl": "${apiOrigin}/checkout/LOOMA-ORD-2026-9042",
  "amount": 32000,
  "amountMinor": "32000",
  "currency": "${business.defaultCurrency}",
  "callbackUrl": "${defaultSuccessUrl || 'https://looma-commerce.app/checkout/callback'}?reference=LOOMA-ORD-2026-9042"
}

// 2. Redirect the buyer to checkoutUrl (GET /checkout/:reference)
// Once paid, Looma Pay redirects the buyer back to:
// ${defaultSuccessUrl || 'https://looma-commerce.app/checkout/callback'}?reference=LOOMA-ORD-2026-9042`}
              </pre>
            </div>
          )}

          {apiDocTab === 'verify' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-mono font-semibold text-slate-800">
                  GET {apiOrigin}/api/payments/verify/:reference
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copyValue(
                      'doc-verify',
                      `curl -X GET "${apiOrigin}/api/payments/verify/LOOMA-ORD-2026-9042" \\\n  -H "Authorization: Bearer lp_sec_test_YOUR_SECRET_KEY"`
                    )
                  }
                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1"
                >
                  {copiedId === 'doc-verify' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'doc-verify' ? 'Copied' : 'Copy cURL'}</span>
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`// Verify Authoritative Payment Status from Your Backend
const res = await fetch("${apiOrigin}/api/payments/verify/LOOMA-ORD-2026-9042", {
  method: "GET",
  headers: {
    "Authorization": "Bearer lp_sec_test_YOUR_SECRET_KEY"
  }
});
const payment = await res.json();

// Response (200 OK)
// {
//   "verified": true,
//   "reference": "LOOMA-ORD-2026-9042",
//   "status": "paid",           // "paid" | "pending" | "failed" | "refunded"
//   "paid": true,
//   "amount": 32000,
//   "amountMinor": "32000",
//   "formattedAmount": "${currencyPrefix}320.00",
//   "currency": "${business.defaultCurrency}",
//   "transactionId": "tx_4e19a8c3102f",
//   "email": "ama.boateng@example.com",
//   "metadata": { "orderId": "ord_9042" },
//   "paidAt": "2026-11-30T13:45:00.000Z"
// }`}
              </pre>
            </div>
          )}

          {apiDocTab === 'webhook' && (
            <div className="space-y-3">
              <div className="text-xs font-mono font-semibold text-slate-800">
                POST {endpoints[0]?.url || 'https://your-backend.com/api/webhooks/looma-pay'}
              </div>
              <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`// Outbound Webhook Headers sent by Looma Pay:
// X-Looma-Event: payment.succeeded
// X-Looma-Timestamp: <unix_seconds>
// X-Looma-Signature: t=<unix_seconds>,v1=<hmac_sha256(timestamp + "." + rawBody, secret)>
// X-Looma-Signature-256: <hmac_sha256(rawBody, secret)>
// X-Webhook-Signature: <hmac_sha256(rawBody, secret)>

import crypto from "crypto";

export function verifyRawWebhookSignature(rawBody: string, signatureHex: string, sharedSecret: string): boolean {
  const expected = crypto.createHmac("sha256", sharedSecret).update(rawBody).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signatureHex, "hex"));
}

// Event payload sent on payment.succeeded:
// {
//   "id": "evt_8a4b21c903f1d2e4",
//   "object": "event",
//   "api_version": "2026-11-01",
//   "created": 1796046300,
//   "event": "payment.succeeded",
//   "type": "payment.succeeded",
//   "livemode": false,
//   "simulated": true,
//   "data": {
//     "reference": "LOOMA-ORD-2026-9042",
//     "status": "paid",
//     "amount": 32000,
//     "amountMinor": "32000",
//     "amount_minor": "32000",
//     "currency": "${business.defaultCurrency}",
//     "transactionId": "tx_4e19a8c3102f",
//     "email": "ama.boateng@example.com",
//     "metadata": { "orderId": "ord_9042" },
//     "paidAt": "2026-11-30T13:45:00.000Z"
//   }
// }`}
              </pre>
            </div>
          )}

          {apiDocTab === 'refund' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-mono font-semibold text-slate-800">
                  POST {apiOrigin}/api/payments/refund
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copyValue(
                      'doc-refund',
                      `curl -X POST "${apiOrigin}/api/payments/refund" \\\n  -H "Authorization: Bearer lp_sec_test_YOUR_SECRET_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "reference": "LOOMA-ORD-2026-9042",\n    "reason": "Seller-issued order cancellation refund"\n  }'`
                    )
                  }
                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1"
                >
                  {copiedId === 'doc-refund' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'doc-refund' ? 'Copied' : 'Copy cURL'}</span>
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`// Seller-Issued Refund (Double-Entry Reversal + Signed payment.refunded Webhook)
POST ${apiOrigin}/api/payments/refund
Authorization: Bearer lp_sec_test_YOUR_SECRET_KEY
Content-Type: application/json

{
  "reference": "LOOMA-ORD-2026-9042",
  "reason": "Seller-issued order cancellation refund"
}

// Response (201 Created)
{
  "refunded": true,
  "status": "refunded",
  "reference": "LOOMA-ORD-2026-9042",
  "transactionId": "tx_4e19a8c3102f",
  "refundTransactionId": "tx_9c12ab4480ef",
  "amount": 32000,
  "amountMinor": "32000",
  "currency": "${business.defaultCurrency}",
  "reason": "Seller-issued order cancellation refund",
  "refundedAt": "2026-11-30T13:52:00.000Z"
}`}
              </pre>
            </div>
          )}
        </section>
      )}

      {/* 7. PAYMENT & SETTLEMENT INFORMATION + 8. TRANSACTION HISTORY & API SESSION MONITOR */}
      {showSection('settlement-transactions') && (
        <div className="space-y-6">
          {/* Payment & Settlement Information */}
          <section className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Payment &amp; Settlement Information
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real-time double-entry merchant operating accounts, processing fee schedule, and verified payout destination.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/business/transactions')}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
                >
                  <ReceiptText className="w-3.5 h-3.5" />
                  <span>Full Ledger Activity</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/payouts')}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  Manage Payouts
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/accounts')}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Treasury Accounts
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {businessAccounts.map((acc) => (
                <div key={acc.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-medium text-slate-700 truncate">{acc.label}</span>
                    <span className="font-mono font-semibold text-slate-900">{acc.currency}</span>
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                    {acc.balance.formattedAvailable}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 flex items-center justify-between">
                    <span>Ledger: {acc.balance.ledgerCode}</span>
                    <span className="text-emerald-700 font-semibold">{acc.status}</span>
                  </div>
                </div>
              ))}

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-medium text-slate-700">Verified Settlement Bank</span>
                  <span className="text-emerald-700 font-semibold">
                    {business.payoutDestinationVerified ? 'KYB Verified' : 'Pending'}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900 truncate">
                  {business.payoutDestinationBank || 'Not configured yet'}
                </div>
                <div className="text-xs font-mono text-slate-600">
                  {business.payoutDestinationAccountMasked
                    ? `${business.payoutDestinationAccountMasked} · 1.50% Checkout Fee`
                    : 'Add settlement bank in Business Settings · 1.50% Checkout Fee'}
                </div>
              </div>
            </div>
          </section>

          {/* API-Generated Checkout Sessions Monitor (Read-Only Activity Log) & Transaction History */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* API-Generated Checkout Sessions Monitor */}
            <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    API-Generated Checkout Sessions
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Live sessions created by your external backend via <code className="font-mono">POST /v1/developer/checkout-sessions</code>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/70">
                  {[
                    { id: 'ALL', label: 'All' },
                    { id: 'REQUIRES_ACTION', label: 'Awaiting' },
                    { id: 'SUCCEEDED', label: 'Paid' },
                    { id: 'EXPIRED', label: 'Expired' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSessionStatusFilter(f.id as any)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        sessionStatusFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const visibleSessions = snapshot.paymentIntents
                  .filter((pi) => !pi.isAccountDefault)
                  .filter((pi) => sessionStatusFilter === 'ALL' || pi.status === sessionStatusFilter)
                  .slice()
                  .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

                if (visibleSessions.length === 0) {
                  return (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No API checkout sessions match this filter. Call{' '}
                      <code className="font-mono">POST /v1/developer/checkout-sessions</code> from your backend to create a session.
                    </div>
                  );
                }

                return (
                  <div className="divide-y divide-slate-200 max-h-[460px] overflow-y-auto">
                    {visibleSessions.map((pi) => {
                      const isSelected = inspectedSession?.id === pi.id;
                      const isConfirmingDel = confirmDeleteSessionId === pi.id;
                      const canExpireRow = role !== 'VIEWER' && pi.status === 'REQUIRES_ACTION';
                      const canDeleteRow =
                        role !== 'VIEWER' &&
                        pi.deletable &&
                        (pi.status === 'REQUIRES_ACTION' || pi.status === 'EXPIRED');
                      const piPath = `/checkout/${pi.id}`;
                      const piFullUrl = buildAppDomainUrl(piPath);
                      return (
                        <div
                          key={pi.id}
                          className={`px-5 py-3.5 space-y-2 transition-colors ${
                            isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => setSelectedSessionId(pi.id)}
                              className="text-left min-w-0 flex-1"
                            >
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {pi.description}
                              </div>
                              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                                <span className="font-mono text-slate-700">{pi.id}</span>
                                <span>·</span>
                                <span className="font-mono">
                                  {pi.orderReference || pi.transactionReference}
                                </span>
                                {(pi.customerName || pi.customerEmail) && (
                                  <>
                                    <span>·</span>
                                    <span>{pi.customerName || pi.customerEmail}</span>
                                  </>
                                )}
                              </div>
                            </button>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-mono font-bold text-slate-900">
                                {pi.formattedAmount}
                              </div>
                              <div
                                className={`text-[11px] font-semibold ${
                                  pi.status === 'SUCCEEDED'
                                    ? 'text-emerald-700'
                                    : pi.status === 'EXPIRED' || pi.status === 'FAILED'
                                    ? 'text-red-700'
                                    : 'text-blue-700'
                                }`}
                              >
                                {formatSessionStatus(pi.status)}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {canExpireRow && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleExpireSession(pi.id)}
                                className="px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md"
                              >
                                Expire
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => copyValue(`sess-${pi.id}`, piFullUrl)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md inline-flex items-center gap-1"
                            >
                              {copiedId === `sess-${pi.id}` ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedId === `sess-${pi.id}` ? 'Copied' : 'Copy URL'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate(piPath)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1"
                            >
                              <span>Open</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                            {canDeleteRow && (
                              <button
                                type="button"
                                aria-label={`Delete checkout session ${pi.id}`}
                                onClick={() =>
                                  setConfirmDeleteSessionId(isConfirmingDel ? null : pi.id)
                                }
                                className="p-1 text-slate-400 hover:text-red-700 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {isConfirmingDel && (
                            <div className="p-2 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                              <span className="text-red-900">Remove session {pi.id}?</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleDeleteSession(pi.id)}
                                  className="px-2 py-1 font-semibold text-white bg-red-600 rounded"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSessionId(null)}
                                  className="px-2 py-1 text-slate-700 bg-white border border-slate-200 rounded"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </section>

            {/* Checkout Transaction History */}
            <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Checkout Transaction History</h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Settled checkout payments, 1.50% processing fees, and net merchant ledger credits.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/transactions')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  View all ({checkoutTransactions.length})
                </button>
              </div>

              {checkoutTransactions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No checkout transactions recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 max-h-[460px] overflow-y-auto">
                  {checkoutTransactions.slice(0, 12).map((tx) => (
                    <div key={tx.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {tx.description}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                          <span className="font-mono text-slate-700">{tx.reference}</span>
                          <span>·</span>
                          <span className="font-mono">{tx.channel}</span>
                          {tx.metadata?.orderReference && (
                            <>
                              <span>·</span>
                              <span className="font-mono">{tx.metadata.orderReference}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>{new Date(tx.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-bold text-slate-900">{tx.formattedAmount}</div>
                        <div className="text-[11px] text-emerald-700">
                          Net {tx.formattedNet} (Fee {tx.formattedFee})
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
