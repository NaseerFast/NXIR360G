export type UserRole =
  | 'Administrator'
  | 'Executive'
  | 'Project Manager'
  | 'Site Engineer'
  | 'Consultant'
  | 'Finance'
  | 'Quantity Surveyor'
  | 'HSE Officer'
  | 'Subcontractor'
  | 'External Auditor'
  | 'QA/QC Inspector'
  | 'Document Controller'
  | 'Procurement Officer';

export type AccountStatus = 'Active' | 'Suspended' | 'Pending';

export type PlatformRole =
  | 'None'
  | 'Master Admin'
  | 'Platform Operations'
  | 'Platform Support'
  | 'Platform Billing'
  | 'Platform Auditor'
  | 'Sales / Demo Manager';

export type OrganizationType =
  | 'Construction Company'
  | 'Federal / State Government'
  | 'Real Estate Developer'
  | 'Engineering Consultancy'
  | 'Infrastructure Agency';

export type TenantPlan = 'Trial' | 'Starter' | 'Growth' | 'Enterprise' | 'Government';
export type TenantStatus = 'Active' | 'Trial' | 'Suspended';

export type TenantSector = 'GOVERNMENT' | 'PRIVATE';

export interface Tenant {
  id: string;
  name: string;
  shortName: string;
  code: string;
  sectorType: TenantSector;
  organizationType?: OrganizationType;
  plan?: TenantPlan;
  status?: TenantStatus;
  state?: string;
  primaryContactName?: string;
  primaryContactEmail?: string;
  maxUsers?: number;
  maxProjects?: number;
  accentColor?: string;
  description: string;
  defaultMapCenter: { longitude: number; latitude: number; zoom: number };
  billingCycle?: BillingCycle;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  billingEmail?: string;
  autoRenew?: boolean;
  isDemo?: boolean;
  createdAt?: string;
}

export type BillingCycle = 'Monthly' | 'Annual';
export type BillingInvoiceStatus = 'Paid' | 'Pending' | 'Overdue' | 'Failed' | 'Void';
export type BillingPaymentChannel = 'Demo Card' | 'Simulated Bank Transfer' | 'Manual Invoice';

export interface BillingInvoice {
  id: string;
  tenantId: string;
  tenantName?: string;
  invoiceNumber: string;
  plan: TenantPlan;
  cycle: BillingCycle;
  amount: number;
  currency: 'NGN' | 'USD';
  status: BillingInvoiceStatus;
  mode: 'Demo Sandbox';
  paymentChannel: BillingPaymentChannel;
  reference: string;
  billingEmail?: string;
  notes?: string;
  issuedAt: string;
  dueAt: string;
  paidAt?: string;
  createdByUid?: string;
  createdByName?: string;
  isDemo?: boolean;
}

export type ProjectStatus =
  | 'Planning'
  | 'Active'
  | 'At Risk'
  | 'Delayed'
  | 'Completed'
  | 'Suspended';

export type SiteStatus = 'Active' | 'Mobilising' | 'Suspended' | 'Completed';

export type ActivityVerificationStatus =
  | 'Unverified'
  | 'Pending Verification'
  | 'Verified'
  | 'Rejected';

export type ReportSubmissionStatus =
  | 'Draft'
  | 'Pending sync'
  | 'Syncing'
  | 'Submitted'
  | 'Under review'
  | 'Verified'
  | 'Rejected'
  | 'Requires clarification';

export type SyncStatus = 'Pending sync' | 'Syncing' | 'Synced' | 'Sync failed';

export type EvidenceVerificationStatus =
  | 'Pending'
  | 'Verified'
  | 'Rejected'
  | 'Requires clarification';

export type WorkItemStatus =
  | 'Open'
  | 'In progress'
  | 'Awaiting review'
  | 'Resolved'
  | 'Closed'
  | 'Overdue';

export type InspectionStatus =
  | 'Open'
  | 'In progress'
  | 'Awaiting review'
  | 'Passed'
  | 'Closed'
  | 'Overdue';

export type InstructionStatus =
  | 'Open'
  | 'In progress'
  | 'Awaiting review'
  | 'Complied'
  | 'Closed'
  | 'Overdue';

export type IssuePriority = 'Critical' | 'High' | 'Medium' | 'Low';

export type PaymentApprovalStatus =
  | 'Draft'
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Rejected';

export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid' | 'Hold';

export type VariationApprovalStatus =
  | 'Proposed'
  | 'Under Review'
  | 'Approved'
  | 'Rejected';

export type TenderStatus =
  | 'Draft'
  | 'Open for Bids'
  | 'Closed'
  | 'Under Evaluation'
  | 'Pending Award Approval'
  | 'Awarded'
  | 'Cancelled';

export type TenderVisibility = 'Open' | 'Invited';

export type BidStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Shortlisted'
  | 'Recommended'
  | 'Awarded'
  | 'Not Selected'
  | 'Disqualified';

export interface Tender {
  id: string;
  tenantId?: string;
  referenceCode: string;
  title: string;
  clientMda: string;
  projectType: string;
  state: string;
  lga: string;
  location: string;
  description: string;
  scopeDeliverables?: string;
  eligibilityRequirements?: string;
  linkedProjectId?: string;
  estimatedValue: number;
  closingDate: string;
  technicalWeight: number;
  financialWeight: number;
  status: TenderStatus;
  visibility: TenderVisibility;
  invitedBidderEmails?: string[];
  recommendedBidId?: string;
  awardedBidId?: string;
  awardedContractorName?: string;
  awardedValue?: number;
  awardReference?: string;
  awardedAt?: string;
  awardedByUid?: string;
  awardedByName?: string;
  awardedProjectId?: string;
  decisionNote?: string;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
  isDemo?: boolean;
}

export interface TenderBid {
  id: string;
  tenantId?: string;
  tenderId: string;
  bidderName: string;
  bidderEmail: string;
  bidderUid: string;
  submittedByUid: string;
  isLoggedInternally: boolean;
  bidAmount: number;
  deliveryMonths: number;
  proposalSummary: string;
  technicalProposalRef?: string;
  complianceDeclared: boolean;
  status: BidStatus;
  technicalScore?: number;
  technicalRemarks?: string;
  technicalEvaluatedBy?: string;
  financialScore?: number;
  financialRemarks?: string;
  financialEvaluatedBy?: string;
  submittedAt: string;
  updatedAt?: string;
  isDemo?: boolean;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  platformRole?: PlatformRole;
  organisation: string;
  tenantId?: string;
  accountStatus: AccountStatus;
  assignedProjectIds: string[];
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TeamDirectoryEntry {
  uid: string;
  name: string;
  role: UserRole;
  platformRole?: PlatformRole;
  organisation: string;
  tenantId?: string;
  accountStatus: AccountStatus;
  assignedProjectIds: string[];
  updatedAt?: string;
}

export interface HealthWeights {
  schedule: number;
  physicalProgress: number;
  financialProgress: number;
  reportingDiscipline: number;
  openIssues: number;
  quality: number;
  safety: number;
  overdueInspections: number;
  riskAge: number;
}

export interface SystemSettings {
  healthyMin: number;
  attentionMin: number;
  weights: HealthWeights;
  demoSeeded: boolean;
  sessionTimeoutMinutes?: number;
  sessionWarningSeconds?: number;
  enforceProjectAssignment?: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  tenantId?: string;
  name: string;
  code: string;
  clientMda: string;
  projectType: string;
  contractValue: number;
  state: string;
  lga: string;
  location: string;
  latitude: number;
  longitude: number;
  startDate: string;
  plannedCompletionDate: string;
  status: ProjectStatus;
  projectManagerId: string;
  projectManagerName: string;
  ownerId: string;
  isDemo?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Site {
  id: string;
  tenantId?: string;
  projectId: string;
  name: string;
  address: string;
  state: string;
  lga: string;
  latitude: number;
  longitude: number;
  siteStatus: SiteStatus;
  lastReportDate: string;
  ownerId: string;
  isDemo?: boolean;
}

export interface Activity {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  milestoneName: string;
  name: string;
  description: string;
  weight: number;
  plannedStart: string;
  plannedFinish: string;
  actualCompletionDate: string;
  plannedProgress: number;
  actualProgress: number;
  verificationStatus: ActivityVerificationStatus;
  ownerId: string;
  isDemo?: boolean;
}

export interface ActivityProgressUpdate {
  activityId: string;
  activityName: string;
  previousProgress: number;
  reportedProgress: number;
}

export interface FieldReport {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  projectName: string;
  siteName: string;
  reporterUid: string;
  reporterName: string;
  reportDate: string;
  weather: string;
  activitiesCompleted: string;
  activityProgressList?: ActivityProgressUpdate[];
  labourCount: number;
  labourBreakdown?: string;
  equipmentUsed: string;
  materialsUsed: string;
  siteConditions: string;
  delays: string;
  issuesText: string;
  safetyObservations: string;
  comments: string;
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  gpsStatus: string;
  syncStatus: SyncStatus;
  submissionStatus: ReportSubmissionStatus;
  reviewComments: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  linkedActivityId?: string;
  clientRequestId?: string;
  createdAt: string;
  submittedAt?: string;
  reviewedAt?: string;
  updatedAt?: string;
  isDemo?: boolean;
}

export interface OfflineQueueItem {
  localId: string;
  clientRequestId: string;
  report: Omit<FieldReport, 'id'>;
  photos: {
    id: string;
    title: string;
    activityId: string;
    activityName: string;
    dataUrl: string;
    captureDate: string;
    captureTime: string;
    gpsLat?: number;
    gpsLng?: number;
    gpsAccuracy?: number;
  }[];
  syncState: 'Draft' | 'Pending sync' | 'Syncing' | 'Sync failed' | 'Synced';
  attempts: number;
  lastError?: string;
  savedAt: string;
  syncedAt?: string;
  serverReportId?: string;
  uploadedPhotoIds?: string[];
}

export interface Evidence {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  reportId: string;
  activityId: string;
  activityName: string;
  title: string;
  imageUrl: string;
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  captureDate: string;
  captureTime: string;
  uploaderUid: string;
  uploaderName: string;
  verificationStatus: EvidenceVerificationStatus;
  reviewComments: string;
  isDemo?: boolean;
  createdAt?: string;
}

export interface Risk {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  category: string;
  description: string;
  probability: number;
  impact: number;
  score: number;
  ownerName: string;
  ownerUid?: string;
  mitigation: string;
  dueDate: string;
  status: WorkItemStatus;
  sourceReportId?: string;
  isDemo?: boolean;
  createdAt?: string;
}

export interface Issue {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  description: string;
  priority: IssuePriority;
  ownerName: string;
  ownerUid?: string;
  dueDate: string;
  correctiveAction: string;
  status: WorkItemStatus;
  closureEvidence: string;
  sourceReportId?: string;
  isDemo?: boolean;
  createdAt?: string;
}

export interface Inspection {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  inspectorName: string;
  inspectorUid?: string;
  inspectionDate: string;
  findings: string;
  actionsRequired: string;
  responsiblePerson: string;
  dueDate: string;
  status: InspectionStatus;
  supportingNote?: string;
  isDemo?: boolean;
}

export interface ConsultantInstruction {
  id: string;
  tenantId?: string;
  projectId: string;
  instructionNumber: string;
  instructionDate: string;
  description: string;
  responsiblePerson: string;
  dueDate: string;
  status: InstructionStatus;
  actionTaken: string;
  issuerUid?: string;
  isDemo?: boolean;
}

export interface PaymentCertificate {
  id: string;
  tenantId?: string;
  projectId: string;
  certificateNumber: string;
  amount: number;
  submissionDate: string;
  approvalStatus: PaymentApprovalStatus;
  paymentStatus: PaymentStatus;
  notes?: string;
  creatorUid?: string;
  isDemo?: boolean;
}

export interface Variation {
  id: string;
  tenantId?: string;
  projectId: string;
  referenceNumber: string;
  description: string;
  amount: number;
  approvalStatus: VariationApprovalStatus;
  variationDate: string;
  creatorUid?: string;
  isDemo?: boolean;
}

export interface ProjectDocument {
  id: string;
  tenantId?: string;
  projectId: string;
  title: string;
  category: string;
  reference: string;
  fileName: string;
  fileUrl?: string;
  uploadedByName: string;
  uploaderUid?: string;
  uploadDate: string;
  notes?: string;
  isDemo?: boolean;
}

export interface AuditLog {
  id: string;
  tenantId?: string;
  userId: string;
  userName: string;
  action: string;
  recordType: string;
  recordId: string;
  previousValue: string;
  newValue: string;
  timestamp: string;
}

export type HealthLevel = 'Healthy' | 'Attention Required' | 'Intervention Required';

export interface ProjectMetrics {
  physicalProgress: number;
  plannedProgress: number;
  variance: number;
  financialProgress: number;
  totalWeight: number;
  approvedVariations: number;
  adjustedContractValue: number;
  certifiedPaid: number;
  scheduleStatus: 'Ahead' | 'On Track' | 'Behind' | 'Critical Delay';
  healthScore: number;
  healthLevel: HealthLevel;
  riskLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  healthReasons: string[];
  factorBreakdown: { label: string; score: number; weight: number; detail: string }[];
  openIssuesCount: number;
  criticalIssuesCount: number;
  overdueIssuesCount: number;
  overdueInspectionsCount: number;
  activeRisksCount: number;
  awaitingReviewCount: number;
  lastUpdateDate: string;
  daysSinceLastUpdate: number;
}

export type PageRoute =
  | 'dashboard'
  | 'projects'
  | 'project-details'
  | 'site-details'
  | 'field-report'
  | 'drafts'
  | 'pending-sync'
  | 'review-queue'
  | 'evidence'
  | 'risks-issues'
  | 'inspections'
  | 'instructions'
  | 'map'
  | 'payments'
  | 'variations'
  | 'boq'
  | 'quality-logs'
  | 'tenders'
  | 'gmail'
  | 'drive'
  | 'compliance'
  | 'visitors'
  | 'incidents'
  | 'claims'
  | 'gantt'
  | 'risk-forecast'
  | 'reports'
  | 'users'
  | 'settings'
  | 'billing'
  | 'master-admin';

export type DemoSessionStatus = 'active' | 'expired' | 'revoked';
export type DemoRequestStatus = 'Pending' | 'Approved' | 'Rejected';
export type DemoNoticeTone = 'approved' | 'rejected' | 'revoked' | 'extended' | '';

export interface DemoSession {
  uid: string;
  sessionId: string;
  email: string;
  name: string;
  organisation?: string;
  role: UserRole;
  durationMinutes: number;
  totalGrantedMinutes: number;
  extensionCount: number;
  status: DemoSessionStatus;
  tenantId?: string;
  createdAtMs: number;
  expiresAtMs: number;
  lastSeenAtMs?: number;
  expiredAtMs?: number | null;
  revokedAtMs?: number | null;
  revokedBy?: string;
  lastExtendedBy?: string;
  lastExtendedAtMs?: number | null;
  lastNoticeMessage?: string;
  lastNoticeTone?: DemoNoticeTone;
}

export interface DemoAccessRequest {
  id: string;
  uid: string;
  email: string;
  name: string;
  sessionId: string;
  previousRole: UserRole;
  reason: string;
  status: DemoRequestStatus;
  requestedDurationMinutes: number;
  grantedDurationMinutes?: number;
  adminNote?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  createdAtMs: number;
  reviewedAtMs?: number | null;
  visitorNotified?: boolean;
  tenantId?: string;
}

export interface DemoAuditLog {
  id: string;
  action:
    | 'SESSION_CREATED'
    | 'SESSION_EXPIRED'
    | 'SESSION_REVOKED'
    | 'SESSION_EXTENDED'
    | 'REQUEST_SUBMITTED'
    | 'REQUEST_APPROVED'
    | 'REQUEST_REJECTED'
    | 'ROLE_SWITCHED'
    | 'ACCESS_REACTIVATED';
  sessionId: string;
  targetUid: string;
  targetEmail: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  details: string;
  previousValue?: string;
  newValue?: string;
  createdAtMs: number;
}

export interface ComplianceDocument {
  id: string;
  tenantId?: string;
  contractorName: string;
  contractorUid: string;
  docType: 'TCC' | 'Pension' | 'Insurance' | 'NSITF' | 'Other';
  referenceNo: string;
  expiryDate: string;
  fileUrl?: string;
  status: 'Valid' | 'Expiring Soon' | 'Expired';
  updatedAt: string;
  isDemo?: boolean;
}

export interface SiteVisitor {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  visitorName: string;
  organization: string;
  purpose: string;
  checkInDate: string;
  checkOutDate?: string;
  badgeNo: string;
  approvedBy: string;
  isDemo?: boolean;
}

export interface SafetyIncident {
  id: string;
  tenantId?: string;
  projectId: string;
  siteId: string;
  incidentDate: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  description: string;
  reportedBy: string;
  correctiveAction: string;
  status: 'Open' | 'Investigating' | 'Resolved';
  isDemo?: boolean;
}

export interface MilestoneClaim {
  id: string;
  tenantId?: string;
  projectId: string;
  tenderId?: string;
  claimantName: string;
  claimantUid: string;
  claimAmount: number;
  description: string;
  status: 'Draft' | 'Submitted' | 'Under Valuation' | 'Approved' | 'Paid' | 'Rejected';
  linkedPaymentCertificateId?: string;
  submittedAt: string;
  updatedAt?: string;
  isDemo?: boolean;
}

