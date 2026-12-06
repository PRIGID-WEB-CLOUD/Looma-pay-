export interface KybSubmissionInput {
  legalName: string;
  registrationNumber: string;
  taxId: string;
  entityType: string;
  countryCode: string;
  registeredAddress: string;
  beneficialOwnerName: string;
  beneficialOwnerOwnershipPct: number;
  beneficialOwnerIdNumber: string;
  incorporationDocumentRef?: string;
  websiteUrl?: string;
}

export interface KycSubmissionInput {
  requestedTier: 'TIER_1' | 'TIER_2' | 'TIER_3';
  idDocumentType: string;
  idDocumentNumber: string;
  tinNumber?: string;
}

export function maskDocumentIdentifier(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '****';
  if (trimmed.length <= 4) {
    return `${trimmed.slice(0, 1)}***`;
  }
  if (trimmed.length <= 6) {
    return `${trimmed.slice(0, 2)}****${trimmed.slice(-1)}`;
  }
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-2)}`;
}

export function validateKycSubmission(input: KycSubmissionInput): string | null {
  if (!input.idDocumentType?.trim()) {
    return 'Select an identification document type.';
  }
  const num = input.idDocumentNumber?.trim() || '';
  if (num.length < 4) {
    return 'Enter a valid government-issued ID number (at least 4 characters).';
  }
  if (!['TIER_1', 'TIER_2', 'TIER_3'].includes(input.requestedTier)) {
    return 'Select a valid verification tier.';
  }
  return null;
}

export function validateKybSubmission(input: KybSubmissionInput): string | null {
  if (!input.legalName?.trim() || input.legalName.trim().length < 2) {
    return 'Registered legal business name is required.';
  }
  if (!input.registrationNumber?.trim() || input.registrationNumber.trim().length < 3) {
    return 'Company registration number is required.';
  }
  if (!input.taxId?.trim() || input.taxId.trim().length < 3) {
    return 'Business Tax ID / TIN is required.';
  }
  if (!input.entityType?.trim()) {
    return 'Select a business entity type.';
  }
  if (!input.countryCode?.trim() || input.countryCode.trim().length < 2) {
    return 'Country of incorporation is required.';
  }
  if (!input.registeredAddress?.trim() || input.registeredAddress.trim().length < 5) {
    return 'Registered business address is required.';
  }
  if (!input.beneficialOwnerName?.trim() || input.beneficialOwnerName.trim().length < 2) {
    return 'Primary beneficial owner (UBO) full name is required.';
  }
  const pct = Number(input.beneficialOwnerOwnershipPct);
  if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
    return 'Beneficial owner ownership percentage must be between 1% and 100%.';
  }
  if (!input.beneficialOwnerIdNumber?.trim() || input.beneficialOwnerIdNumber.trim().length < 4) {
    return 'Beneficial owner government ID number is required (at least 4 characters).';
  }
  return null;
}
