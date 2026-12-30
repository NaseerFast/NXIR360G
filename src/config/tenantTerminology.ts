import type { TenantSector } from '../types';

export interface SectorTerms {
  sectorLabel: string;
  workspaceBadge: string;
  clientLabel: string;
  clientPlaceholder: string;
  regionLabel: string;
  regionUnitLabel: string;
  subRegionUnitLabel: string;
  codeLabel: string;
  codePlaceholder: string;
  paymentTitle: string;
  paymentShort: string;
  paymentNumberLabel: string;
  paymentPlaceholder: string;
  paymentSubtitle: string;
  variationTitle: string;
  variationSubtitle: string;
  instructionTitle: string;
  instructionShort: string;
  instructionSubtitle: string;
  complianceLabel: string;
  inspectionTitle: string;
  inspectionSubtitle: string;
  executiveTitle: string;
  executiveReportTitle: string;
  portfolioTitle: string;
  portfolioSubtitle: string;
  projectTypes: string[];
  stateLabelAll: string;
  lgaLabelAll: string;
  tenderNavLabel: string;
  tenderTitle: string;
  tenderSubtitle: string;
  tenderCodeLabel: string;
  tenderApproverLabel: string;
}

export const GOVERNMENT_TERMS: SectorTerms = {
  sectorLabel: 'Government Infrastructure',
  workspaceBadge: 'Public Sector',
  clientLabel: 'MDA / Ministry',
  clientPlaceholder: 'Federal Ministry of Works',
  regionLabel: 'State & LGA',
  regionUnitLabel: 'State',
  subRegionUnitLabel: 'LGA',
  codeLabel: 'Contract / Lot No.',
  codePlaceholder: 'FMW-EN-2026-02',
  paymentTitle: 'Payment Certificates (IPC)',
  paymentShort: 'IPC',
  paymentNumberLabel: 'Certificate #',
  paymentPlaceholder: 'IPC-FCT-006',
  paymentSubtitle:
    'Manage interim payment certificates, approvals, and BPP-compliant disbursement status across public contracts.',
  variationTitle: 'Contract Variations',
  variationSubtitle:
    'Track scope changes, engineering approvals, and variation orders adjusting official public contract sums.',
  instructionTitle: 'Consultant Instructions',
  instructionShort: 'CI',
  instructionSubtitle:
    'Formal site instructions issued by supervising consultants with BPP / audit compliance tracking to closure.',
  complianceLabel: 'BPP / Audit Compliance',
  inspectionTitle: 'Quality & Safety Inspections',
  inspectionSubtitle:
    'Record consultant and engineering inspections, BPP audit findings, corrective actions, and due dates.',
  executiveTitle: 'Executive Command Centre',
  executiveReportTitle: 'Executive Portfolio Summary — Government Infrastructure',
  portfolioTitle: 'Projects Portfolio',
  portfolioSubtitle: 'government construction projects tracked with weighted activity progress.',
  projectTypes: [
    'Highway & Interchange',
    'Bridge Infrastructure',
    'Road & Drainage',
    'Healthcare Facility',
    'Education Facility',
    'Water Supply',
    'Public Building',
  ],
  stateLabelAll: 'All States',
  lgaLabelAll: 'All LGAs',
  tenderNavLabel: 'Tenders & Awards',
  tenderTitle: 'Public Tenders & Contract Awards',
  tenderSubtitle:
    'BPP-aligned bidding packages, sealed-bid openings, weighted technical/financial evaluations, and Tenders Board awards.',
  tenderCodeLabel: 'Tender / Lot Ref.',
  tenderApproverLabel: 'Tenders Board / Executive',
};

export const PRIVATE_TERMS: SectorTerms = {
  sectorLabel: 'Private Development',
  workspaceBadge: 'Private Developer',
  clientLabel: 'Client / Developer',
  clientPlaceholder: 'Crestline Developments Ltd',
  regionLabel: 'City / Estate / Zone',
  regionUnitLabel: 'City / Zone',
  subRegionUnitLabel: 'Estate / Precinct',
  codeLabel: 'Development Phase',
  codePlaceholder: 'CLD-PH1-2026',
  paymentTitle: 'Milestone Drawdowns / Valuations',
  paymentShort: 'Drawdown',
  paymentNumberLabel: 'Valuation / Drawdown #',
  paymentPlaceholder: 'DD-CLD-004',
  paymentSubtitle:
    'Track milestone drawdown applications, lender valuations, approvals, and developer disbursements.',
  variationTitle: 'Change Orders & Variations',
  variationSubtitle:
    'Track design changes, tenant fit-out amendments, and approved development budget adjustments.',
  instructionTitle: 'Architect / Engineer Instructions',
  instructionShort: 'AI/EI',
  instructionSubtitle:
    'Formal instructions issued by project architects and structural engineers tracked to close-out.',
  complianceLabel: 'QA/QC Snag Sign-off',
  inspectionTitle: 'QA/QC Snag Inspections',
  inspectionSubtitle:
    'Log QA/QC walkthroughs, snag lists, rectification owners, and formal handover sign-offs.',
  executiveTitle: 'Development Command Centre',
  executiveReportTitle: 'Executive Development Summary — Private Portfolio',
  portfolioTitle: 'Developments Portfolio',
  portfolioSubtitle: 'private real estate and commercial developments tracked with weighted progress.',
  projectTypes: [
    'Commercial High-Rise',
    'Residential Estate',
    'Mixed-Use Development',
    'Industrial / Logistics Park',
    'Hospitality & Retail',
    'Estate Infrastructure',
  ],
  stateLabelAll: 'All Cities / Zones',
  lgaLabelAll: 'All Estates / Precincts',
  tenderNavLabel: 'RFPs & Bid Awards',
  tenderTitle: 'RFPs, Bidding & Contract Awards',
  tenderSubtitle:
    'Manage competitive bid packages, sealed proposals, commercial leveling, executive awards, and instant project handover.',
  tenderCodeLabel: 'RFP / Package Ref.',
  tenderApproverLabel: 'Executive / Approver',
};

export function getSectorTerms(sectorType: TenantSector): SectorTerms {
  return sectorType === 'PRIVATE' ? PRIVATE_TERMS : GOVERNMENT_TERMS;
}
