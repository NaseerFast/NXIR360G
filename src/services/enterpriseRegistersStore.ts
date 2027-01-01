/**
 * Tenant-scoped offline-first store for Line-Item BOQ, RFIs, Submittals,
 * Snagging (Punch List), and Plan Sheet Pins/Markups.
 */

export type BoqUnit = 'm³' | 'm²' | 'lm' | 'no.' | 'ton' | 'kg' | 'sum' | 'ls';

export interface BoqItem {
  id: string;
  tenantId: string;
  projectId: string;
  itemCode: string;
  section: string;
  description: string;
  unit: BoqUnit;
  quantity: number;
  unitRate: number;
  previousPct: number;
  currentPct: number;
  notes?: string;
  updatedAt: string;
}

export type RfiStatus = 'Open' | 'In Review' | 'Answered' | 'Closed';
export type RfiPriority = 'Critical' | 'High' | 'Normal';

export interface RfiRecord {
  id: string;
  tenantId: string;
  projectId: string;
  number: string;
  subject: string;
  discipline: 'Structural' | 'Architectural' | 'Civil / Roads' | 'MEP' | 'Geotechnical' | 'Commercial';
  question: string;
  response?: string;
  ballInCourt: string;
  priority: RfiPriority;
  costImpact: boolean;
  scheduleImpact: boolean;
  dueDate: string;
  status: RfiStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type SubmittalStatus =
  | 'Pending'
  | 'Under Review'
  | 'Approved'
  | 'Approved as Noted'
  | 'Revise & Resubmit'
  | 'Rejected';

export interface SubmittalRecord {
  id: string;
  tenantId: string;
  projectId: string;
  number: string;
  title: string;
  specSection: string;
  revision: string;
  submittedBy: string;
  reviewer: string;
  dueDate: string;
  status: SubmittalStatus;
  remarks?: string;
  createdAt: string;
  updatedAt: string;
}

export type SnagSeverity = 'Critical' | 'Major' | 'Minor';
export type SnagStatus = 'Open' | 'In Progress' | 'Ready for Re-Inspection' | 'Closed';

export interface SnagRecord {
  id: string;
  tenantId: string;
  projectId: string;
  number: string;
  location: string;
  description: string;
  severity: SnagSeverity;
  contractor: string;
  dueDate: string;
  status: SnagStatus;
  photoDataUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export type PlanPinType = 'RFI' | 'Snag' | 'Inspection' | 'Safety';

export interface PlanPin {
  id: string;
  type: PlanPinType;
  label: string;
  note: string;
  status: 'Open' | 'In Review' | 'Closed';
  xPct: number; // 0..100
  yPct: number; // 0..100
  linkedRef?: string;
  createdAt: string;
}

export interface PlanSheet {
  id: string;
  tenantId: string;
  projectId: string;
  code: string;
  title: string;
  revision: string;
  imageDataUrl: string;
  pins: PlanPin[];
  updatedAt: string;
}

export interface EnterpriseRegistersBundle {
  boqItems: BoqItem[];
  rfis: RfiRecord[];
  submittals: SubmittalRecord[];
  snags: SnagRecord[];
  planSheets: PlanSheet[];
}

const STORAGE_PREFIX = 'ng3gridx_enterprise_registers_v1_';

function storageKey(tenantId: string): string {
  const safe = (tenantId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${STORAGE_PREFIX}${safe}`;
}

function isoOffsetDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Clean architectural blueprint schematic rendered as SVG data URI so Plan Pin & Markup
 * works instantaneously offline out-of-the-box before the user uploads a custom drawing.
 */
export const DEFAULT_SCHEMATIC_PLAN_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 760" width="1200" height="760">
    <rect width="1200" height="760" fill="#f8fafc"/>
    <defs>
      <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e2e8f0" stroke-width="1"/>
      </pattern>
      <pattern id="major" width="200" height="200" patternUnits="userSpaceOnUse">
        <path d="M 200 0 L 0 0 0 200" fill="none" stroke="#cbd5e1" stroke-width="1.5"/>
      </pattern>
    </defs>
    <rect width="1200" height="760" fill="url(#grid)"/>
    <rect width="1200" height="760" fill="url(#major)"/>
    <!-- Outer frame -->
    <rect x="60" y="60" width="1080" height="600" fill="#ffffff" stroke="#0f172a" stroke-width="5"/>
    <!-- Structural walls -->
    <line x1="60" y1="320" x2="1140" y2="320" stroke="#0f172a" stroke-width="4"/>
    <line x1="60" y1="420" x2="1140" y2="420" stroke="#0f172a" stroke-width="4"/>
    <line x1="390" y1="60" x2="390" y2="320" stroke="#0f172a" stroke-width="4"/>
    <line x1="760" y1="60" x2="760" y2="320" stroke="#0f172a" stroke-width="4"/>
    <line x1="480" y1="420" x2="480" y2="660" stroke="#0f172a" stroke-width="4"/>
    <line x1="840" y1="420" x2="840" y2="660" stroke="#0f172a" stroke-width="4"/>
    <!-- Doors / Corridor openings -->
    <rect x="190" y="314" width="60" height="12" fill="#f8fafc"/>
    <rect x="540" y="314" width="60" height="12" fill="#f8fafc"/>
    <rect x="920" y="314" width="60" height="12" fill="#f8fafc"/>
    <rect x="240" y="414" width="60" height="12" fill="#f8fafc"/>
    <rect x="630" y="414" width="60" height="12" fill="#f8fafc"/>
    <rect x="960" y="414" width="60" height="12" fill="#f8fafc"/>
    <!-- Grid labels -->
    <g font-family="monospace" font-size="13" fill="#475569" font-weight="600">
      <text x="58" y="42">A</text>
      <text x="386" y="42">B</text>
      <text x="756" y="42">C</text>
      <text x="1134" y="42">D</text>
      <text x="26" y="66">01</text>
      <text x="26" y="325">02</text>
      <text x="26" y="425">03</text>
      <text x="26" y="664">04</text>
    </g>
    <!-- Zone Labels -->
    <g font-family="sans-serif" text-anchor="middle">
      <text x="225" y="185" font-size="18" font-weight="700" fill="#0f172a">NORTH WING — BLOCK A</text>
      <text x="225" y="210" font-size="12" fill="#64748b">Structural Frame · 1,140 m²</text>
      <text x="575" y="185" font-size="18" font-weight="700" fill="#0f172a">CENTRAL ATRIUM &amp; MEP</text>
      <text x="575" y="210" font-size="12" fill="#64748b">Riser Core · HV Switchroom</text>
      <text x="950" y="185" font-size="18" font-weight="700" fill="#0f172a">EAST WING — BLOCK B</text>
      <text x="950" y="210" font-size="12" fill="#64748b">Clinical / Admin Suites</text>
      <text x="600" y="376" font-size="15" font-weight="700" letter-spacing="3" fill="#334155">MAIN ACCESS CORRIDOR · 3.6m CLEAR WIDTH</text>
      <text x="270" y="538" font-size="18" font-weight="700" fill="#0f172a">RECEPTION &amp; PUBLIC HALL</text>
      <text x="270" y="563" font-size="12" fill="#64748b">Finishes &amp; Glazing</text>
      <text x="660" y="538" font-size="18" font-weight="700" fill="#0f172a">OPERATIONS BAY</text>
      <text x="660" y="563" font-size="12" fill="#64748b">Heavy Slab Zone</text>
      <text x="990" y="538" font-size="18" font-weight="700" fill="#0f172a">SERVICE YARD &amp; DRAINAGE</text>
      <text x="990" y="563" font-size="12" fill="#64748b">Stormwater Outfall</text>
    </g>
    <!-- Title block -->
    <rect x="60" y="680" width="1080" height="52" fill="#0f172a"/>
    <text x="82" y="711" font-family="monospace" font-size="14" font-weight="700" fill="#f8fafc">SHEET A-101 · GROUND FLOOR GENERAL ARRANGEMENT · REV C</text>
    <text x="1118" y="711" text-anchor="end" font-family="monospace" font-size="12" fill="#fbbf24">SCALE 1:100 · SAMPLE SCHEMATIC</text>
  </svg>`
)}`;

function createSeedBundle(tenantId: string, projectId: string): EnterpriseRegistersBundle {
  const now = new Date().toISOString();
  return {
    boqItems: [
      {
        id: 'boq-1',
        tenantId,
        projectId,
        itemCode: '1.01',
        section: 'Preliminaries',
        description: 'Site mobilization, temporary offices, fencing & HSE signage',
        unit: 'sum',
        quantity: 1,
        unitRate: 48_500_000,
        previousPct: 100,
        currentPct: 100,
        notes: 'Verified by Resident Engineer',
        updatedAt: now,
      },
      {
        id: 'boq-2',
        tenantId,
        projectId,
        itemCode: '2.04',
        section: 'Earthworks & Substructure',
        description: 'Excavation for foundations, blinding & reinforced concrete footings (C25/30)',
        unit: 'm³',
        quantity: 1_850,
        unitRate: 142_000,
        previousPct: 80,
        currentPct: 92,
        updatedAt: now,
      },
      {
        id: 'boq-3',
        tenantId,
        projectId,
        itemCode: '3.02',
        section: 'Superstructure / Pavement',
        description: 'Structural reinforced concrete / asphaltic wearing course',
        unit: 'm²',
        quantity: 14_200,
        unitRate: 38_500,
        previousPct: 45,
        currentPct: 62,
        updatedAt: now,
      },
      {
        id: 'boq-4',
        tenantId,
        projectId,
        itemCode: '4.01',
        section: 'Drainage & Utilities',
        description: 'Reinforced concrete line drains, culverts & catch pits',
        unit: 'lm',
        quantity: 2_400,
        unitRate: 96_000,
        previousPct: 30,
        currentPct: 48,
        updatedAt: now,
      },
      {
        id: 'boq-5',
        tenantId,
        projectId,
        itemCode: '5.03',
        section: 'MEP & Street Lighting',
        description: 'Solar-hybrid LED columns, armoured cabling & earthing pits',
        unit: 'no.',
        quantity: 85,
        unitRate: 1_250_000,
        previousPct: 10,
        currentPct: 24,
        updatedAt: now,
      },
    ],
    rfis: [
      {
        id: 'rfi-1',
        tenantId,
        projectId,
        number: 'RFI-001',
        subject: 'Sub-base CBR variance at Chainage 4+200',
        discipline: 'Geotechnical',
        question: 'Lab tests returned 24% CBR vs. 30% specified. Confirm whether cement stabilization (3%) is approved or borrow-pit material should be replaced.',
        ballInCourt: 'Lead Consultant',
        priority: 'Critical',
        costImpact: true,
        scheduleImpact: true,
        dueDate: isoOffsetDays(-2),
        status: 'Open',
        createdBy: 'Site Engineer',
        createdAt: isoOffsetDays(-7),
        updatedAt: now,
      },
      {
        id: 'rfi-2',
        tenantId,
        projectId,
        number: 'RFI-002',
        subject: 'Conduit sleeve invert level through East Wing beam',
        discipline: 'MEP',
        question: 'Please confirm approved elevation for 150mm HV riser sleeves to avoid clash with main transfer reinforcement.',
        response: 'Lower invert by 75mm per revised sketch SK-MEP-04 attached.',
        ballInCourt: 'MEP Contractor',
        priority: 'High',
        costImpact: false,
        scheduleImpact: false,
        dueDate: isoOffsetDays(3),
        status: 'Answered',
        createdBy: 'Site Engineer',
        createdAt: isoOffsetDays(-5),
        updatedAt: now,
      },
    ],
    submittals: [
      {
        id: 'sub-1',
        tenantId,
        projectId,
        number: 'SUB-001',
        title: 'Concrete Mix Design C30/37 — Ready-Mix Plant A',
        specSection: '03 30 00',
        revision: 'Rev B',
        submittedBy: 'Main Contractor',
        reviewer: 'QA/QC Inspector',
        dueDate: isoOffsetDays(1),
        status: 'Under Review',
        remarks: 'Awaiting 28-day cube test certificate attachment.',
        createdAt: isoOffsetDays(-6),
        updatedAt: now,
      },
      {
        id: 'sub-2',
        tenantId,
        projectId,
        number: 'SUB-002',
        title: 'High-Yield Deformed Rebar Mill Certificates (16mm–25mm)',
        specSection: '03 20 00',
        revision: 'Rev A',
        submittedBy: 'Main Contractor',
        reviewer: 'Structural Consultant',
        dueDate: isoOffsetDays(-1),
        status: 'Approved',
        remarks: 'Complies with BS 4449 tensile and bend thresholds.',
        createdAt: isoOffsetDays(-9),
        updatedAt: now,
      },
    ],
    snags: [
      {
        id: 'sng-1',
        tenantId,
        projectId,
        number: 'SNG-001',
        location: 'North Wing — Block A, Grid B2',
        description: 'Honeycombing observed along base of column C-14 (approx. 180mm × 90mm).',
        severity: 'Critical',
        contractor: 'Main Civil Contractor',
        dueDate: isoOffsetDays(-1),
        status: 'Open',
        createdAt: isoOffsetDays(-4),
        updatedAt: now,
      },
      {
        id: 'sng-2',
        tenantId,
        projectId,
        number: 'SNG-002',
        location: 'Reception & Public Hall, East Entry',
        description: 'Perimeter expansion joint sealant incomplete; minor ponding risk during heavy rain.',
        severity: 'Major',
        contractor: 'Finishes Subcontractor',
        dueDate: isoOffsetDays(5),
        status: 'In Progress',
        createdAt: isoOffsetDays(-3),
        updatedAt: now,
      },
    ],
    planSheets: [
      {
        id: 'pln-1',
        tenantId,
        projectId,
        code: 'A-101',
        title: 'Ground Floor General Arrangement',
        revision: 'Rev C',
        imageDataUrl: DEFAULT_SCHEMATIC_PLAN_DATA_URL,
        updatedAt: now,
        pins: [
          {
            id: 'pin-1',
            type: 'Snag',
            label: 'SNG-001',
            note: 'Column C-14 honeycombing at base — structural epoxy grout repair required.',
            status: 'Open',
            xPct: 24,
            yPct: 29,
            linkedRef: 'SNG-001',
            createdAt: now,
          },
          {
            id: 'pin-2',
            type: 'RFI',
            label: 'RFI-002',
            note: 'HV riser sleeve clash with transfer beam; lowered 75mm per SK-MEP-04.',
            status: 'In Review',
            xPct: 58,
            yPct: 28,
            linkedRef: 'RFI-002',
            createdAt: now,
          },
          {
            id: 'pin-3',
            type: 'Safety',
            label: 'HSE-01',
            note: 'Missing guardrail section along open stormwater culvert trench.',
            status: 'Open',
            xPct: 84,
            yPct: 72,
            createdAt: now,
          },
        ],
      },
    ],
  };
}

export function loadEnterpriseRegisters(
  tenantId: string,
  fallbackProjectId: string
): EnterpriseRegistersBundle {
  if (typeof window === 'undefined') {
    return createSeedBundle(tenantId, fallbackProjectId);
  }
  try {
    const raw = window.localStorage.getItem(storageKey(tenantId));
    if (!raw) {
      const seed = createSeedBundle(tenantId, fallbackProjectId);
      saveEnterpriseRegisters(tenantId, seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<EnterpriseRegistersBundle>;
    if (!parsed || !Array.isArray(parsed.boqItems)) {
      const seed = createSeedBundle(tenantId, fallbackProjectId);
      saveEnterpriseRegisters(tenantId, seed);
      return seed;
    }
    return {
      boqItems: parsed.boqItems || [],
      rfis: Array.isArray(parsed.rfis) ? parsed.rfis : [],
      submittals: Array.isArray(parsed.submittals) ? parsed.submittals : [],
      snags: Array.isArray(parsed.snags) ? parsed.snags : [],
      planSheets: Array.isArray(parsed.planSheets) && parsed.planSheets.length > 0
        ? parsed.planSheets
        : createSeedBundle(tenantId, fallbackProjectId).planSheets,
    };
  } catch {
    return createSeedBundle(tenantId, fallbackProjectId);
  }
}

export function saveEnterpriseRegisters(
  tenantId: string,
  bundle: EnterpriseRegistersBundle
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(tenantId), JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function computeBoqTotals(items: BoqItem[]): {
  contractTotal: number;
  previousCertified: number;
  currentCertified: number;
  balanceRemaining: number;
  certifiedPct: number;
} {
  let contractTotal = 0;
  let previousCertified = 0;
  let currentCertified = 0;
  for (const item of items) {
    const lineAmount = (Number(item.quantity) || 0) * (Number(item.unitRate) || 0);
    contractTotal += lineAmount;
    previousCertified += lineAmount * (Math.max(0, Math.min(100, Number(item.previousPct) || 0)) / 100);
    currentCertified += lineAmount * (Math.max(0, Math.min(100, Number(item.currentPct) || 0)) / 100);
  }
  const balanceRemaining = Math.max(0, contractTotal - currentCertified);
  const certifiedPct = contractTotal > 0 ? Number(((currentCertified / contractTotal) * 100).toFixed(1)) : 0;
  return {
    contractTotal,
    previousCertified,
    currentCertified,
    balanceRemaining,
    certifiedPct,
  };
}
