import type { LedgerReconciliationSummary, PlatformSnapshot } from '../types';

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function buildTransactionsCsv(transactions: PlatformSnapshot['transactions']): string {
  return buildCsvDocument(
    [
      'Transaction ID',
      'Reference',
      'Type',
      'Status',
      'Currency',
      'Gross Amount',
      'Fee',
      'Net Amount',
      'Channel',
      'Description',
      'Source Account',
      'Destination Account',
      'Journal Entry',
      'Created At',
    ],
    transactions.map((tx) => [
      tx.id,
      tx.reference,
      tx.transactionType,
      tx.status,
      tx.currency,
      tx.formattedAmount,
      tx.formattedFee,
      tx.formattedNet,
      tx.channel,
      tx.description,
      tx.sourceAccountLabel || tx.sourceAccountId || '',
      tx.destinationAccountLabel || tx.destinationAccountId || '',
      tx.journalEntryNumber || '',
      tx.createdAt,
    ])
  );
}

export function buildAuditLogsCsv(logs: PlatformSnapshot['auditLogs']): string {
  return buildCsvDocument(
    [
      'Audit ID',
      'Timestamp',
      'Action',
      'Actor Name',
      'Actor Role',
      'Resource Type',
      'Resource ID',
      'MFA Verified',
      'IP Address',
      'Immutable Hash',
      'Details',
    ],
    logs.map((log) => [
      log.id,
      log.createdAt,
      log.action,
      log.actorName,
      log.actorRole,
      log.resourceType,
      log.resourceId,
      log.mfaVerified ? 'YES' : 'NO',
      log.ipAddress,
      log.immutableHash,
      JSON.stringify(log.details || {}),
    ])
  );
}

export function buildLedgerAccountsCsv(
  accounts: PlatformSnapshot['ledgerAccounts']
): string {
  return buildCsvDocument(
    [
      'Ledger Account ID',
      'Code',
      'Name',
      'Class',
      'Normal Balance',
      'Currency',
      'Total Debits',
      'Total Credits',
      'Posted Balance',
      'System Account',
      'Status',
    ],
    accounts.map((la) => [
      la.id,
      la.code,
      la.name,
      la.accountClass,
      la.normalBalance,
      la.currency,
      la.formattedDebits,
      la.formattedCredits,
      la.formattedPosted,
      la.isSystemAccount ? 'YES' : 'NO',
      la.status,
    ])
  );
}

export function buildPayoutsCsv(payouts: PlatformSnapshot['payouts']): string {
  return buildCsvDocument(
    [
      'Payout ID',
      'Destination Name',
      'Type',
      'Provider',
      'Account',
      'Currency',
      'Amount',
      'Approval Status',
      'Status',
      'Approved By',
      'Created At',
    ],
    payouts.map((p) => [
      p.id,
      p.destinationName,
      p.destinationType,
      p.destinationProvider,
      p.destinationAccountMasked,
      p.currency,
      p.formattedAmount,
      p.approvalStatus,
      p.status,
      p.approvedBy || '',
      p.createdAt,
    ])
  );
}

export function buildReconciliationCsv(
  reconciliation: LedgerReconciliationSummary | undefined,
  integrity: PlatformSnapshot['ledgerIntegrity']
): string {
  const rows: unknown[][] = [];
  if (reconciliation) {
    rows.push([
      'SUMMARY',
      reconciliation.source,
      reconciliation.matched ? 'MATCHED' : 'DISCREPANCY',
      reconciliation.relationalAccountCount,
      reconciliation.snapshotAccountCount,
      reconciliation.relationalEntryCount,
      reconciliation.snapshotEntryCount,
      reconciliation.checkedAt,
    ]);
    for (const [ccy, totals] of Object.entries(reconciliation.currencyTotals || {})) {
      rows.push([
        'CURRENCY_PARITY',
        ccy,
        totals.balanced ? 'BALANCED' : 'UNBALANCED',
        totals.totalDebitsMinor,
        totals.totalCreditsMinor,
        totals.entryCount,
        totals.lineCount,
        reconciliation.checkedAt,
      ]);
    }
    for (const d of reconciliation.discrepancies || []) {
      rows.push(['DISCREPANCY', d.scope, d.id, d.reason, '', '', '', reconciliation.checkedAt]);
    }
  } else {
    for (const [ccy, totals] of Object.entries(integrity.currenciesVerified || {})) {
      rows.push([
        'TRIAL_BALANCE',
        ccy,
        totals.balanced ? 'BALANCED' : 'UNBALANCED',
        totals.totalDebits,
        totals.totalCredits,
        integrity.totalEntriesChecked,
        '',
        new Date().toISOString(),
      ]);
    }
  }
  return buildCsvDocument(
    ['Record Type', 'Scope / Currency', 'Status / ID', 'Value A', 'Value B', 'Count A', 'Count B', 'Timestamp'],
    rows
  );
}

export function buildComplianceCsv(snapshot: PlatformSnapshot): string {
  const rows: unknown[][] = [];
  for (const kc of snapshot.kycCases) {
    rows.push(['PERSONAL_KYC', kc.id, kc.userFullName, kc.userEmail, kc.requestedTier, kc.status, kc.reviewerNotes || '', kc.submittedAt]);
  }
  for (const kb of snapshot.kybCases || []) {
    rows.push(['BUSINESS_KYB', kb.id, kb.legalName, kb.submittedByEmail, kb.countryCode, kb.status, kb.reviewerNotes || '', kb.submittedAt]);
  }
  for (const ra of snapshot.riskAlerts) {
    rows.push(['RISK_ALERT', ra.id, ra.ruleCode, ra.subjectLabel, ra.severity, ra.status, ra.summary, ra.createdAt]);
  }
  return buildCsvDocument(
    ['Record Type', 'Case ID', 'Entity / Rule', 'Contact / Subject', 'Scope / Severity', 'Status', 'Notes / Summary', 'Timestamp'],
    rows
  );
}

export function parseNonNegativeMajorToMinor(raw: string): string | null {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const minor = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (minor < 0n) return null;
  return minor.toString();
}

export function formatMinorToMajorInput(minorRaw: string): string {
  try {
    const val = BigInt(minorRaw || '0');
    const whole = val / 100n;
    const frac = (val % 100n).toString().padStart(2, '0');
    return `${whole}.${frac}`;
  } catch {
    return '0.00';
  }
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
