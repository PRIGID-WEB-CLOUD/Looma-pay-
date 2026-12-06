import { ProjectAppId, WorkspaceId } from '../types';

export type SidebarIconKey =
  | 'Home'
  | 'Wallet'
  | 'Globe'
  | 'ReceiptText'
  | 'Send'
  | 'ArrowDownLeft'
  | 'Landmark'
  | 'Repeat'
  | 'ShieldCheck'
  | 'Settings'
  | 'LayoutGrid'
  | 'ShoppingBag'
  | 'Building2'
  | 'Inbox'
  | 'ArrowUpRight'
  | 'RotateCcw'
  | 'Link2'
  | 'Users'
  | 'BarChart3'
  | 'Plug'
  | 'KeyRound'
  | 'Webhook'
  | 'BookOpen'
  | 'Activity'
  | 'Scale'
  | 'AlertTriangle'
  | 'FileText'
  | 'CreditCard'
  | 'Layers'
  | 'ShieldAlert'
  | 'CheckCircle2'
  | 'UserPlus'
  | 'GitFork'
  | 'ArrowLeftRight'
  | 'FileCheck2';

export interface SidebarNavSpec {
  label: string;
  path: string;
  iconKey: SidebarIconKey;
  section?: string;
  children?: SidebarNavSpec[];
}

export interface WorkspaceSidebarConfig {
  title: string;
  project: ProjectAppId;
  defaultPath: string;
  items: SidebarNavSpec[];
}

export const WORKSPACE_SIDEBAR_CONFIG: Record<WorkspaceId, WorkspaceSidebarConfig> = {
  personal: {
    title: 'Personal',
    project: 'core-pay',
    defaultPath: '/personal',
    items: [
      { label: 'Home', path: '/personal', iconKey: 'Home', section: 'Core' },
      { label: 'Accounts', path: '/personal/accounts', iconKey: 'Globe', section: 'Core' },
      { label: 'Activity', path: '/personal/transactions', iconKey: 'ReceiptText', section: 'Core' },

      { label: 'Add Money', path: '/personal/wallet', iconKey: 'Wallet', section: 'Money Movement' },
      { label: 'Send Money', path: '/personal/send', iconKey: 'Send', section: 'Money Movement' },
      { label: 'Bank Transfer', path: '/personal/bank-transfer', iconKey: 'Building2', section: 'Money Movement' },
      { label: 'Request Money', path: '/personal/receive', iconKey: 'ArrowDownLeft', section: 'Money Movement' },
      { label: 'Recurring Bills', path: '/personal/subscriptions', iconKey: 'Repeat', section: 'Money Movement' },

      {
        label: 'Platform Suite',
        path: '/personal/platform',
        iconKey: 'Layers',
        section: 'Infrastructure',
        children: [
          { label: 'Virtual Accounts', path: '/personal/platform/virtual-accounts', iconKey: 'Landmark' },
          { label: 'Cards', path: '/personal/platform/cards', iconKey: 'CreditCard' },
          { label: 'FX', path: '/personal/platform/fx', iconKey: 'ArrowLeftRight' },
          { label: 'Beneficiaries', path: '/personal/platform/beneficiaries', iconKey: 'UserPlus' },
        ],
      },

      { label: 'Verification (KYC)', path: '/personal/kyc', iconKey: 'FileCheck2', section: 'Account' },
      { label: 'Security', path: '/personal/security', iconKey: 'ShieldCheck', section: 'Account' },
      { label: 'Settings', path: '/personal/settings', iconKey: 'Settings', section: 'Account' },
    ],
  },
  business: {
    title: 'Business',
    project: 'core-pay',
    defaultPath: '/business',
    items: [
      { label: 'Overview', path: '/business', iconKey: 'LayoutGrid', section: 'Core' },
      { label: 'Accounts', path: '/business/accounts', iconKey: 'Building2', section: 'Core' },
      { label: 'Transactions', path: '/business/transactions', iconKey: 'ReceiptText', section: 'Core' },

      { label: 'Collections', path: '/business/collections', iconKey: 'Inbox', section: 'Payments' },
      { label: 'Payment Links', path: '/business/payment-links', iconKey: 'Link2', section: 'Payments' },
      { label: 'Subscriptions', path: '/business/subscriptions', iconKey: 'Repeat', section: 'Payments' },
      { label: 'Payouts', path: '/business/payouts', iconKey: 'ArrowUpRight', section: 'Payments' },
      { label: 'Refunds', path: '/business/refunds', iconKey: 'RotateCcw', section: 'Payments' },
      { label: 'Banks & MoMo', path: '/business/payment-methods', iconKey: 'Landmark', section: 'Payments' },

      {
        label: 'Platform Suite',
        path: '/business/platform',
        iconKey: 'Layers',
        section: 'Infrastructure',
        children: [
          { label: 'Virtual Accounts', path: '/business/platform/virtual-accounts', iconKey: 'Landmark' },
          { label: 'Cards', path: '/business/platform/cards', iconKey: 'CreditCard' },
          { label: 'Invoicing', path: '/business/platform/invoices', iconKey: 'FileText' },
          { label: 'FX', path: '/business/platform/fx', iconKey: 'ArrowLeftRight' },
          { label: 'Beneficiaries', path: '/business/platform/beneficiaries', iconKey: 'UserPlus' },
          { label: 'Split Payments', path: '/business/platform/splits', iconKey: 'GitFork' },
          { label: 'Marketplace', path: '/business/platform/marketplace', iconKey: 'ShoppingBag' },
          { label: 'My Settlements', path: '/business/platform/settlements', iconKey: 'Scale' },
          { label: 'Looma Tax', path: '/business/platform/tax', iconKey: 'ReceiptText' },
          { label: 'Disputes', path: '/business/platform/disputes', iconKey: 'ShieldAlert' },
        ],
      },

      { label: 'Checkout Integration', path: '/business/checkout', iconKey: 'Plug', section: 'Developers & Reports' },
      { label: 'API Keys', path: '/business/api-keys', iconKey: 'KeyRound', section: 'Developers & Reports' },
      { label: 'Reports', path: '/business/reports', iconKey: 'BarChart3', section: 'Developers & Reports' },

      { label: 'Team', path: '/business/team', iconKey: 'Users', section: 'Organization' },
      { label: 'Verification (KYB)', path: '/business/kyb', iconKey: 'FileCheck2', section: 'Organization' },
      { label: 'Settings', path: '/business/settings', iconKey: 'Settings', section: 'Organization' },
    ],
  },
  developers: {
    title: 'Developers',
    project: 'developer-portal',
    defaultPath: '/developers',
    items: [
      { label: 'Overview', path: '/developers', iconKey: 'LayoutGrid', section: 'Workspace' },
      { label: 'Applications', path: '/developers/apps', iconKey: 'Plug', section: 'Workspace' },
      { label: 'API Keys', path: '/developers/api-keys', iconKey: 'KeyRound', section: 'Workspace' },
      { label: 'Webhooks', path: '/developers/webhooks', iconKey: 'Webhook', section: 'Workspace' },
      { label: 'Looma Tax', path: '/developers/tax', iconKey: 'ReceiptText', section: 'Workspace' },
      { label: 'Event Logs', path: '/developers/events', iconKey: 'Activity', section: 'Observability' },
      { label: 'Usage', path: '/developers/usage', iconKey: 'BarChart3', section: 'Observability' },
      { label: 'API Reference', path: '/developers/documentation', iconKey: 'BookOpen', section: 'Documentation' },
    ],
  },
  admin: {
    title: 'Administration',
    project: 'admin-console',
    defaultPath: '/admin',
    items: [
      { label: 'Overview', path: '/admin', iconKey: 'LayoutGrid', section: 'Directory' },
      { label: 'Users', path: '/admin/users', iconKey: 'Users', section: 'Directory' },
      { label: 'Merchants', path: '/admin/merchants', iconKey: 'ShoppingBag', section: 'Directory' },
      { label: 'Accounts', path: '/admin/accounts', iconKey: 'Building2', section: 'Directory' },
      { label: 'Transactions', path: '/admin/transactions', iconKey: 'ReceiptText', section: 'Directory' },

      { label: 'Verification Queue', path: '/admin/kyc', iconKey: 'ShieldCheck', section: 'Risk & Compliance' },
      { label: 'Risk Review', path: '/admin/risk', iconKey: 'AlertTriangle', section: 'Risk & Compliance' },
      { label: 'Compliance', path: '/admin/compliance', iconKey: 'FileText', section: 'Risk & Compliance' },
      { label: 'Audit Trail', path: '/admin/audit', iconKey: 'Activity', section: 'Risk & Compliance' },

      { label: 'Ledger', path: '/admin/ledger', iconKey: 'Scale', section: 'Treasury & Rails' },
      { label: 'Settlements', path: '/admin/settlements', iconKey: 'ArrowUpRight', section: 'Treasury & Rails' },
      { label: 'Reconciliation', path: '/admin/reconciliation', iconKey: 'Repeat', section: 'Treasury & Rails' },
      { label: 'Providers', path: '/admin/providers', iconKey: 'Plug', section: 'Treasury & Rails' },
      { label: 'Markets', path: '/admin/settings', iconKey: 'Globe', section: 'Treasury & Rails' },

      {
        label: 'Platform Suite',
        path: '/admin/platform',
        iconKey: 'Layers',
        section: 'Infrastructure',
        children: [
          { label: 'Global Treasury', path: '/admin/platform/treasury', iconKey: 'Landmark' },
          { label: 'Settlement Accounts', path: '/admin/platform/settlement-accounts', iconKey: 'Landmark' },
          { label: 'Looma Tax', path: '/admin/platform/tax', iconKey: 'ReceiptText' },
          { label: 'Connect Certification', path: '/admin/platform/connect', iconKey: 'CheckCircle2' },
          { label: 'AML Rules & Disputes', path: '/admin/platform/risk-disputes', iconKey: 'ShieldAlert' },
          { label: 'Connected Merchants', path: '/admin/platform/merchants', iconKey: 'Users' },
          { label: 'Split Payments', path: '/admin/platform/splits', iconKey: 'GitFork' },
          { label: 'Platform Invoices', path: '/admin/platform/invoices', iconKey: 'FileText' },
        ],
      },
    ],
  },
};

export interface SidebarSectionGroup {
  title: string;
  items: SidebarNavSpec[];
}

export function groupSidebarItemsBySection(items: SidebarNavSpec[]): SidebarSectionGroup[] {
  const groups: SidebarSectionGroup[] = [];
  for (const item of items) {
    const title = item.section || 'General';
    const last = groups[groups.length - 1];
    if (last && last.title === title) {
      last.items.push(item);
    } else {
      groups.push({ title, items: [item] });
    }
  }
  return groups;
}

export function getAllWorkspaceSidebarPaths(): string[] {
  return Object.values(WORKSPACE_SIDEBAR_CONFIG).flatMap((w) =>
    w.items.flatMap((i) => (i.children ? i.children.map((c) => c.path) : [i.path]))
  );
}
