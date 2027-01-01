import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileCheck,
  FilePlus2,
  Gavel,
  Lock,
  Plus,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import type { BidStatus, ComplianceDocument, Tender, TenderBid, TenderStatus, TenderVisibility } from '../types';
import { exportToCsv, formatNaira } from '../utils/calculations';
import { ConfirmDialog, EmptyState, KpiCard, Modal, PageHeader } from './ui/Primitives';
import { QrCertificateModal } from './QrCertificateModal';

const ALL_TENDER_STATUSES: TenderStatus[] = [
  'Draft',
  'Open for Bids',
  'Closed',
  'Under Evaluation',
  'Pending Award Approval',
  'Awarded',
  'Cancelled',
];

function computeWeightedScore(
  bid: TenderBid,
  technicalWeight: number,
  financialWeight: number
): number | null {
  const hasTech = typeof bid.technicalScore === 'number' && Number.isFinite(bid.technicalScore);
  const hasFin = typeof bid.financialScore === 'number' && Number.isFinite(bid.financialScore);
  if (!hasTech && !hasFin) return null;
  const totalWeight = (technicalWeight || 0) + (financialWeight || 0) || 100;
  const weighted =
    ((hasTech ? bid.technicalScore! : 0) * technicalWeight +
      (hasFin ? bid.financialScore! : 0) * financialWeight) /
    totalWeight;
  return Number(weighted.toFixed(1));
}

function getTenderStatusTone(status: TenderStatus): string {
  switch (status) {
    case 'Open for Bids':
      return 'text-sky-800 bg-sky-50 border-sky-200';
    case 'Closed':
      return 'text-slate-700 bg-slate-100 border-slate-300';
    case 'Under Evaluation':
      return 'text-amber-800 bg-amber-50 border-amber-200';
    case 'Pending Award Approval':
      return 'text-orange-800 bg-orange-50 border-orange-200';
    case 'Awarded':
      return 'text-emerald-800 bg-emerald-50 border-emerald-200';
    case 'Cancelled':
      return 'text-red-800 bg-red-50 border-red-200';
    default:
      return 'text-slate-700 bg-slate-100 border-slate-200';
  }
}

function getBidStatusTone(status: BidStatus): string {
  switch (status) {
    case 'Awarded':
      return 'text-emerald-800 bg-emerald-50 border-emerald-200';
    case 'Recommended':
      return 'text-sky-800 bg-sky-50 border-sky-200';
    case 'Shortlisted':
      return 'text-indigo-800 bg-indigo-50 border-indigo-200';
    case 'Under Review':
      return 'text-amber-800 bg-amber-50 border-amber-200';
    case 'Disqualified':
    case 'Not Selected':
      return 'text-red-800 bg-red-50 border-red-200';
    default:
      return 'text-slate-700 bg-slate-100 border-slate-200';
  }
}

export function TendersAwardsView() {
  const {
    tenders,
    bids,
    projects,
    complianceDocs,
    activeRole,
    profile,
    firebaseUser,
    authProvider,
    isOnline,
    isDemoSession,
    openSoftGate,
    hasPermission,
    createTender,
    updateTender,
    submitBid,
    updateBid,
    awardTenderAndCreateProject,
    navigate,
    notify,
  } = useApp();
  const { terms, activeTenant } = useTenant();

  const canManage = hasPermission('tenders.manage');
  const canEvalTech = hasPermission('tenders.evaluate.technical');
  const canEvalFin = hasPermission('tenders.evaluate.financial');
  const canAward = hasPermission('tenders.award');
  const canBid = hasPermission('tenders.bid');
  const canExport = hasPermission('reports.export');
  const isSubcontractor = activeRole === 'Subcontractor';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [vendorTab, setVendorTab] = useState<'all' | 'open' | 'my-bids' | 'awarded'>('all');
  const [selectedTenderId, setSelectedTenderId] = useState<string | null>(null);

  // Modals
  const [newTenderOpen, setNewTenderOpen] = useState(false);
  const [awardCertTender, setAwardCertTender] = useState<Tender | null>(null);
  const [bidModalState, setBidModalState] = useState<{
    open: boolean;
    mode: 'self' | 'internal' | 'edit';
    existingBid?: TenderBid;
  }>({ open: false, mode: 'self' });
  const [scoreModalState, setScoreModalState] = useState<{
    open: boolean;
    kind: 'technical' | 'financial';
    bid: TenderBid | null;
  }>({ open: false, kind: 'technical', bid: null });
  const [awardModalOpen, setAwardModalOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [aiAnalysisLoading, setAiAnalysisLoading] = useState(false);
  const [aiAnalysisSummary, setAiAnalysisSummary] = useState<string | null>(null);
  const [aiAnalysisError, setAiAnalysisError] = useState<string | null>(null);

  // New Tender form state
  const [newRef, setNewRef] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newClientMda, setNewClientMda] = useState('');
  const [newProjectType, setNewProjectType] = useState(terms.projectTypes[0] || 'Road & Drainage');
  const [newState, setNewState] = useState(activeTenant.state || 'FCT Abuja');
  const [newLga, setNewLga] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newScopeDeliverables, setNewScopeDeliverables] = useState('');
  const [newEligibility, setNewEligibility] = useState('');
  const [newLinkedProjectId, setNewLinkedProjectId] = useState('');
  const [newEstimate, setNewEstimate] = useState('');
  const [newClosingDate, setNewClosingDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 21);
    return d.toISOString().slice(0, 10);
  });
  const [newTechWeight, setNewTechWeight] = useState(70);
  const [newVisibility, setNewVisibility] = useState<TenderVisibility>('Open');
  const [newInvitedEmails, setNewInvitedEmails] = useState('');

  // Bid form state
  const [bidderName, setBidderName] = useState('');
  const [bidderEmail, setBidderEmail] = useState('');
  const [bidAmount, setBidAmount] = useState('');
  const [deliveryMonths, setDeliveryMonths] = useState('12');
  const [techRef, setTechRef] = useState('');
  const [proposalSummary, setProposalSummary] = useState('');
  const [complianceDeclared, setComplianceDeclared] = useState(true);

  // Score form state
  const [scoreValue, setScoreValue] = useState('80');
  const [scoreRemarks, setScoreRemarks] = useState('');

  // Award form state
  const [awardBidId, setAwardBidId] = useState('');
  const [awardReference, setAwardReference] = useState('');
  const [awardDecisionNote, setAwardDecisionNote] = useState('');
  const [createProjectNow, setCreateProjectNow] = useState(true);

  const visibleStatuses = useMemo(
    () => (isSubcontractor ? ALL_TENDER_STATUSES.filter((s) => s !== 'Draft') : ALL_TENDER_STATUSES),
    [isSubcontractor]
  );

  const myUid = firebaseUser?.uid || profile?.uid || '';

  const myBidTenderIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of bids) {
      if (myUid && b.bidderUid === myUid) set.add(b.tenderId);
    }
    return set;
  }, [bids, myUid]);

  const myComplianceSummary = useMemo(() => {
    const myOrgLower = (profile?.organisation || '').trim().toLowerCase();
    const mine = complianceDocs.filter(
      (doc) =>
        (myUid && doc.contractorUid === myUid) ||
        (myOrgLower && doc.contractorName.trim().toLowerCase() === myOrgLower)
    );
    const valid = mine.filter((d) => d.status === 'Valid').length;
    const expiring = mine.filter((d) => d.status === 'Expiring Soon').length;
    const expired = mine.filter((d) => d.status === 'Expired').length;
    return { total: mine.length, valid, expiring, expired };
  }, [complianceDocs, myUid, profile]);

  const filteredTenders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenders.filter((t) => {
      if (isSubcontractor) {
        if (vendorTab === 'open' && t.status !== 'Open for Bids') return false;
        if (vendorTab === 'my-bids' && !myBidTenderIds.has(t.id)) return false;
        if (vendorTab === 'awarded' && t.status !== 'Awarded') return false;
      }
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.referenceCode.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.clientMda.toLowerCase().includes(q) ||
        t.state.toLowerCase().includes(q) ||
        (t.awardedContractorName || '').toLowerCase().includes(q)
      );
    });
  }, [tenders, search, statusFilter, isSubcontractor, vendorTab, myBidTenderIds]);

  const selectedTender: Tender | null = useMemo(() => {
    if (selectedTenderId) {
      const found = filteredTenders.find((t) => t.id === selectedTenderId);
      if (found) return found;
      const fromAll = tenders.find((t) => t.id === selectedTenderId);
      if (fromAll) return fromAll;
    }
    return filteredTenders[0] || tenders[0] || null;
  }, [selectedTenderId, filteredTenders, tenders]);

  const kpis = useMemo(() => {
    const openCount = tenders.filter((t) => t.status === 'Open for Bids').length;
    const evalCount = tenders.filter((t) => t.status === 'Under Evaluation' || t.status === 'Closed').length;
    const pendingAwardCount = tenders.filter((t) => t.status === 'Pending Award Approval').length;
    const totalAwarded = tenders
      .filter((t) => t.status === 'Awarded')
      .reduce((sum, t) => sum + Number(t.awardedValue || t.estimatedValue || 0), 0);
    return { total: tenders.length, openCount, evalCount, pendingAwardCount, totalAwarded };
  }, [tenders]);

  const bidCountsByTender = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of bids) {
      if (isSubcontractor && b.bidderUid !== myUid) continue;
      map.set(b.tenderId, (map.get(b.tenderId) || 0) + 1);
    }
    return map;
  }, [bids, isSubcontractor, myUid]);

  const selectedTenderBids = useMemo(() => {
    if (!selectedTender) return [];
    const list = bids.filter((b) => {
      if (b.tenderId !== selectedTender.id) return false;
      // Strict bid privacy: vendors/subcontractors can only ever see their own bid
      if (isSubcontractor) {
        return Boolean(myUid && b.bidderUid === myUid);
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (a.status === 'Awarded') return -1;
      if (b.status === 'Awarded') return 1;
      if (a.status === 'Disqualified' && b.status !== 'Disqualified') return 1;
      if (b.status === 'Disqualified' && a.status !== 'Disqualified') return -1;
      const scoreA = computeWeightedScore(a, selectedTender.technicalWeight, selectedTender.financialWeight);
      const scoreB = computeWeightedScore(b, selectedTender.technicalWeight, selectedTender.financialWeight);
      if (scoreA !== null && scoreB !== null && scoreA !== scoreB) return scoreB - scoreA;
      if (scoreA !== null && scoreB === null) return -1;
      if (scoreA === null && scoreB !== null) return 1;
      return a.bidAmount - b.bidAmount;
    });
  }, [bids, selectedTender, isSubcontractor, myUid]);

  const myOwnBidForSelected = useMemo(() => {
    if (!selectedTender) return null;
    const uid = firebaseUser?.uid || profile?.uid;
    return selectedTenderBids.find((b) => b.bidderUid === uid) || null;
  }, [selectedTender, selectedTenderBids, firebaseUser, profile]);

  const bidsAreSealedForInternal = Boolean(
    selectedTender && selectedTender.status === 'Open for Bids' && !isSubcontractor
  );

  const canScoreNow = Boolean(
    selectedTender &&
      (selectedTender.status === 'Closed' ||
        selectedTender.status === 'Under Evaluation' ||
        selectedTender.status === 'Pending Award Approval')
  );

  useEffect(() => {
    setAiAnalysisSummary(null);
    setAiAnalysisError(null);
  }, [selectedTender?.id]);

  const getBidderComplianceReadiness = (
    bid: TenderBid
  ): 'Verified' | 'Expiring Soon' | 'Expired' | 'Declared Only' | 'Missing' => {
    const bidderLower = bid.bidderName.trim().toLowerCase();
    const matched: ComplianceDocument[] = complianceDocs.filter(
      (doc) =>
        (bid.bidderUid && !bid.bidderUid.startsWith('offline-') && doc.contractorUid === bid.bidderUid) ||
        doc.contractorName.trim().toLowerCase() === bidderLower
    );
    if (matched.some((d) => d.status === 'Expired')) return 'Expired';
    if (matched.some((d) => d.status === 'Expiring Soon')) return 'Expiring Soon';
    if (matched.length > 0) return 'Verified';
    return bid.complianceDeclared ? 'Declared Only' : 'Missing';
  };

  const handleRunAiAnalysis = async () => {
    if (!selectedTender || isSubcontractor || bidsAreSealedForInternal) return;
    setAiAnalysisError(null);
    if (!isOnline || authProvider !== 'firebase' || !firebaseUser) {
      setAiAnalysisError(
        'Sign in with a verified Firebase account while online to run Gemini comparative tender analysis.'
      );
      return;
    }
    setAiAnalysisLoading(true);
    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch('/api/ai/tender-analysis', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tender: {
            referenceCode: selectedTender.referenceCode,
            title: selectedTender.title,
            estimatedValue: selectedTender.estimatedValue,
            technicalWeight: selectedTender.technicalWeight,
            financialWeight: selectedTender.financialWeight,
            status: selectedTender.status,
          },
          bids: selectedTenderBids.map((b) => ({
            bidderName: b.bidderName,
            bidAmount: b.bidAmount,
            deliveryMonths: b.deliveryMonths,
            technicalScore: b.technicalScore ?? null,
            financialScore: b.financialScore ?? null,
            compositeScore: computeWeightedScore(
              b,
              selectedTender.technicalWeight,
              selectedTender.financialWeight
            ),
            status: b.status,
            complianceDeclared: b.complianceDeclared,
            complianceReadiness: getBidderComplianceReadiness(b),
            proposalSummary: b.proposalSummary || '',
          })),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { summary?: string; error?: string };
      if (!resp.ok || !data.summary) {
        throw new Error(data.error || `AI analysis failed (${resp.status})`);
      }
      setAiAnalysisSummary(data.summary);
      notify('success', 'Comparative tender analysis generated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Comparative analysis failed';
      setAiAnalysisError(msg);
    } finally {
      setAiAnalysisLoading(false);
    }
  };

  const resetNewTenderForm = () => {
    setNewRef('');
    setNewTitle('');
    setNewClientMda(activeTenant.name || '');
    setNewProjectType(terms.projectTypes[0] || 'Road & Drainage');
    setNewState(activeTenant.state || 'FCT Abuja');
    setNewLga('');
    setNewLocation('');
    setNewDescription('');
    setNewScopeDeliverables('');
    setNewEligibility('');
    setNewLinkedProjectId('');
    setNewEstimate('');
    setNewTechWeight(70);
    setNewVisibility('Open');
    setNewInvitedEmails('');
  };

  const handleLinkExistingProject = (projectId: string) => {
    setNewLinkedProjectId(projectId);
    const proj = projects.find((p) => p.id === projectId);
    if (!proj) return;
    if (!newClientMda.trim()) setNewClientMda(proj.clientMda);
    setNewProjectType(proj.projectType || newProjectType);
    setNewState(proj.state || newState);
    setNewLga(proj.lga || newLga);
    setNewLocation(proj.location || newLocation);
    if (!newEstimate.trim() && proj.contractValue > 0) {
      setNewEstimate(String(proj.contractValue));
    }
  };

  const handleCreateTender = async (publishImmediately: boolean) => {
    if (!newRef.trim() || !newTitle.trim() || !newClientMda.trim() || !newEstimate.trim()) {
      notify('error', 'Please fill in reference code, title, client/MDA, and estimated value.');
      return;
    }
    const cleanRef = newRef.trim().replace(/[^A-Za-z0-9\-_/]/g, '-');
    const estimateNum = Number(newEstimate.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(estimateNum) || estimateNum <= 0) {
      notify('error', 'Estimated value must be a positive number.');
      return;
    }
    const techW = Math.max(0, Math.min(100, Math.round(newTechWeight)));
    const finW = 100 - techW;
    const invitedList =
      newVisibility === 'Invited'
        ? newInvitedEmails
            .split(',')
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean)
            .slice(0, 50)
        : undefined;

    setSubmitting(true);
    try {
      const payload: Omit<Tender, 'id' | 'createdByUid' | 'createdByName' | 'createdAt' | 'updatedAt'> = {
        referenceCode: cleanRef,
        title: newTitle.trim(),
        clientMda: newClientMda.trim(),
        projectType: newProjectType,
        state: newState.trim() || 'FCT Abuja',
        lga: newLga.trim() || 'Central',
        location: newLocation.trim() || newState.trim() || 'Nigeria',
        description: newDescription.trim(),
        ...(newScopeDeliverables.trim() ? { scopeDeliverables: newScopeDeliverables.trim().slice(0, 2000) } : {}),
        ...(newEligibility.trim() ? { eligibilityRequirements: newEligibility.trim().slice(0, 1000) } : {}),
        ...(newLinkedProjectId ? { linkedProjectId: newLinkedProjectId } : {}),
        estimatedValue: estimateNum,
        closingDate: newClosingDate,
        technicalWeight: techW,
        financialWeight: finW,
        status: publishImmediately ? 'Open for Bids' : 'Draft',
        visibility: newVisibility,
        ...(invitedList && invitedList.length > 0 ? { invitedBidderEmails: invitedList } : {}),
      };
      const newId = await createTender(payload);
      setSelectedTenderId(newId);
      setNewTenderOpen(false);
      resetNewTenderForm();
    } finally {
      setSubmitting(false);
    }
  };

  const openBidModal = (mode: 'self' | 'internal' | 'edit', existingBid?: TenderBid) => {
    if (mode === 'edit' && existingBid) {
      setBidderName(existingBid.bidderName);
      setBidderEmail(existingBid.bidderEmail);
      setBidAmount(String(existingBid.bidAmount));
      setDeliveryMonths(String(existingBid.deliveryMonths));
      setTechRef(existingBid.technicalProposalRef || '');
      setProposalSummary(existingBid.proposalSummary || '');
      setComplianceDeclared(existingBid.complianceDeclared);
    } else if (mode === 'self') {
      setBidderName(profile?.organisation || profile?.name || '');
      setBidderEmail(profile?.email || '');
      setBidAmount('');
      setDeliveryMonths('12');
      setTechRef('');
      setProposalSummary('');
      setComplianceDeclared(true);
    } else {
      setBidderName('');
      setBidderEmail('');
      setBidAmount('');
      setDeliveryMonths('12');
      setTechRef('');
      setProposalSummary('');
      setComplianceDeclared(true);
    }
    setBidModalState({ open: true, mode, existingBid });
  };

  const handleSaveBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTender) return;
    const amountNum = Number(bidAmount.replace(/[^0-9.]/g, ''));
    const monthsNum = Math.round(Number(deliveryMonths));
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      notify('error', 'Bid amount must be a positive number.');
      return;
    }
    if (!Number.isFinite(monthsNum) || monthsNum < 1 || monthsNum > 120) {
      notify('error', 'Delivery duration must be between 1 and 120 months.');
      return;
    }
    if (!bidderName.trim() || !bidderEmail.trim()) {
      notify('error', 'Bidder name and email are required.');
      return;
    }

    setSubmitting(true);
    try {
      if (bidModalState.mode === 'edit' && bidModalState.existingBid) {
        await updateBid(bidModalState.existingBid.id, {
          bidAmount: amountNum,
          deliveryMonths: monthsNum,
          proposalSummary: proposalSummary.trim(),
          technicalProposalRef: techRef.trim(),
          complianceDeclared,
        });
      } else {
        const isInternal = bidModalState.mode === 'internal';
        const currentUid = firebaseUser?.uid || profile?.uid || 'unknown';
        await submitBid({
          tenderId: selectedTender.id,
          bidderName: bidderName.trim(),
          bidderEmail: bidderEmail.trim().toLowerCase(),
          bidderUid: isInternal ? `offline-${Date.now()}` : currentUid,
          isLoggedInternally: isInternal,
          bidAmount: amountNum,
          deliveryMonths: monthsNum,
          proposalSummary: proposalSummary.trim(),
          technicalProposalRef: techRef.trim(),
          complianceDeclared,
          status: 'Submitted',
        });
      }
      setBidModalState({ open: false, mode: 'self' });
    } finally {
      setSubmitting(false);
    }
  };

  const openScoreModal = (kind: 'technical' | 'financial', bid: TenderBid) => {
    setScoreValue(
      String(
        kind === 'technical'
          ? bid.technicalScore ?? 78
          : bid.financialScore ?? 80
      )
    );
    setScoreRemarks(
      kind === 'technical' ? bid.technicalRemarks || '' : bid.financialRemarks || ''
    );
    setScoreModalState({ open: true, kind, bid });
  };

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    const bid = scoreModalState.bid;
    if (!bid) return;
    const numeric = Math.max(0, Math.min(100, Number(scoreValue)));
    if (!Number.isFinite(numeric)) {
      notify('error', 'Score must be a number between 0 and 100.');
      return;
    }
    setSubmitting(true);
    try {
      const nextStatus: BidStatus =
        bid.status === 'Submitted' ? 'Under Review' : bid.status;
      if (scoreModalState.kind === 'technical') {
        await updateBid(bid.id, {
          technicalScore: Math.round(numeric * 10) / 10,
          technicalRemarks: scoreRemarks.trim(),
          technicalEvaluatedBy: profile?.name || activeRole,
          status: nextStatus,
        });
      } else {
        await updateBid(bid.id, {
          financialScore: Math.round(numeric * 10) / 10,
          financialRemarks: scoreRemarks.trim(),
          financialEvaluatedBy: profile?.name || activeRole,
          status: nextStatus,
        });
      }
      setScoreModalState({ open: false, kind: 'technical', bid: null });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLifecycleChange = async (nextStatus: TenderStatus, extra?: Partial<Tender>) => {
    if (!selectedTender) return;
    setSubmitting(true);
    try {
      await updateTender(selectedTender.id, { status: nextStatus, ...(extra || {}) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecommendBid = async (bid: TenderBid) => {
    if (!selectedTender) return;
    setSubmitting(true);
    try {
      await updateBid(bid.id, { status: 'Recommended' });
      await updateTender(selectedTender.id, { recommendedBidId: bid.id });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitForApproval = async () => {
    if (!selectedTender) return;
    const recommended =
      selectedTenderBids.find((b) => b.id === selectedTender.recommendedBidId) ||
      selectedTenderBids.find((b) => b.status === 'Recommended') ||
      selectedTenderBids.find((b) => b.status !== 'Disqualified');
    if (!recommended) {
      notify('error', 'Add and evaluate at least one eligible bid before requesting award approval.');
      return;
    }
    setSubmitting(true);
    try {
      if (recommended.status !== 'Recommended') {
        await updateBid(recommended.id, { status: 'Recommended' });
      }
      await updateTender(selectedTender.id, {
        status: 'Pending Award Approval',
        recommendedBidId: recommended.id,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openAwardModal = () => {
    if (!selectedTender) return;
    if (isDemoSession) {
      openSoftGate('award_contract', `${selectedTender.referenceCode} — ${selectedTender.title}`);
      return;
    }
    const defaultBid =
      selectedTenderBids.find((b) => b.id === selectedTender.awardedBidId) ||
      selectedTenderBids.find((b) => b.id === selectedTender.recommendedBidId) ||
      selectedTenderBids.find((b) => b.status === 'Recommended') ||
      selectedTenderBids.find((b) => b.status !== 'Disqualified') ||
      selectedTenderBids[0];
    setAwardBidId(defaultBid?.id || '');
    setAwardReference(
      selectedTender.awardReference ||
        `AWD-${selectedTender.referenceCode.slice(0, 12)}-${new Date().getFullYear()}`
    );
    setAwardDecisionNote(
      selectedTender.decisionNote ||
        'Recommended bidder achieved the highest combined technical and financial score with compliant documentation.'
    );
    setCreateProjectNow(!selectedTender.awardedProjectId);
    setAwardModalOpen(true);
  };

  const handleConfirmAward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTender || !awardBidId) {
      notify('error', 'Select a winning bid to award.');
      return;
    }
    setSubmitting(true);
    try {
      const projectId = await awardTenderAndCreateProject({
        tenderId: selectedTender.id,
        bidId: awardBidId,
        awardReference: awardReference.trim(),
        decisionNote: awardDecisionNote.trim(),
        createProjectNow,
      });
      setAwardModalOpen(false);
      if (projectId) {
        notify('success', 'Contract awarded and linked project created.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    exportToCsv(
      `tenders-awards-${activeTenant.code || 'workspace'}.csv`,
      [
        'Reference',
        'Title',
        'Client / MDA',
        'State',
        'Estimated Value (NGN)',
        'Closing Date',
        'Weights (Tech/Fin)',
        'Status',
        'Bids',
        'Awarded Contractor',
        'Awarded Value (NGN)',
        'Award Ref',
      ],
      filteredTenders.map((t) => [
        t.referenceCode,
        t.title,
        t.clientMda,
        t.state,
        t.estimatedValue,
        t.closingDate,
        `${t.technicalWeight}/${t.financialWeight}`,
        t.status,
        bidCountsByTender.get(t.id) || 0,
        t.awardedContractorName || '',
        t.awardedValue ?? '',
        t.awardReference || '',
      ])
    );
    notify('success', 'Tenders register exported to CSV.');
  };

  const selectedAwardBid = selectedTenderBids.find((b) => b.id === awardBidId) || null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={terms.tenderTitle}
        subtitle={terms.tenderSubtitle}
        actions={
          <>
            {canExport && !isSubcontractor && filteredTenders.length > 0 && (
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  resetNewTenderForm();
                  setNewTenderOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Tender / RFP
              </button>
            )}
          </>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Total Packages" value={kpis.total} subtext={isSubcontractor ? 'Published tenders visible' : 'In active workspace'} />
        <KpiCard label="Open for Bids" value={kpis.openCount} subtext="Accepting sealed bids" tone={kpis.openCount > 0 ? 'neutral' : 'neutral'} />
        <KpiCard label="Under Evaluation" value={kpis.evalCount} subtext="Closed & scoring" tone={kpis.evalCount > 0 ? 'amber' : 'neutral'} />
        <KpiCard
          label="Pending Award"
          value={kpis.pendingAwardCount}
          subtext={`Awaiting ${terms.tenderApproverLabel}`}
          tone={kpis.pendingAwardCount > 0 ? 'amber' : 'neutral'}
        />
        <KpiCard
          label="Awarded Value"
          value={formatNaira(kpis.totalAwarded, true)}
          subtext={`${tenders.filter((t) => t.status === 'Awarded').length} contracts awarded`}
          tone="emerald"
        />
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference code, title, MDA, contractor..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSubcontractor && (
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All Visible' },
                  { id: 'open', label: 'Open for Bids' },
                  { id: 'my-bids', label: `My Bids (${myBidTenderIds.size})` },
                  { id: 'awarded', label: 'Awarded' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVendorTab(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    vendorTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
          <select
            aria-label="Filter tenders by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            {visibleStatuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredTenders.length === 0 ? (
        <EmptyState
          title="No tenders or RFPs found"
          description={
            canManage
              ? 'Create your first tender package to accept sealed bids, score proposals, and award contracts straight into live projects.'
              : 'There are no published bidding packages matching your current filter.'
          }
          actionLabel={canManage ? 'Create Tender / RFP' : undefined}
          onAction={
            canManage
              ? () => {
                  resetNewTenderForm();
                  setNewTenderOpen(true);
                }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left list of tenders */}
          <div className="xl:col-span-5 space-y-2.5">
            {filteredTenders.map((t) => {
              const isSelected = selectedTender?.id === t.id;
              const bidCount = bidCountsByTender.get(t.id) || 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTenderId(t.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer space-y-2.5 ${
                    isSelected
                      ? 'bg-white border-slate-900 ring-1 ring-slate-900/10'
                      : 'bg-white border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                          {t.referenceCode}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          {t.visibility}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 mt-1.5 leading-snug">
                        {t.title}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 ${getTenderStatusTone(
                        t.status
                      )}`}
                    >
                      {t.status}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="truncate">{t.clientMda}</span>
                    <span className="text-slate-300">•</span>
                    <span>{t.state}</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div>
                      <div className="text-slate-500">Estimate</div>
                      <div className="font-mono font-semibold text-slate-900">
                        {formatNaira(t.estimatedValue, true)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Weights</div>
                      <div className="font-mono font-semibold text-slate-800">
                        {t.technicalWeight}/{t.financialWeight}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">{isSubcontractor ? 'My Bids' : 'Bids'}</div>
                      <div className="font-mono font-semibold text-slate-900">
                        {bidCount} · Closes {t.closingDate}
                      </div>
                    </div>
                  </div>

                  {t.status === 'Awarded' && t.awardedContractorName && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Awarded: {t.awardedContractorName} ({formatNaira(t.awardedValue || 0, true)})
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right selected tender detail */}
          {selectedTender && (
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                        {selectedTender.referenceCode}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border ${getTenderStatusTone(
                          selectedTender.status
                        )}`}
                      >
                        {selectedTender.status}
                      </span>
                      <span className="text-xs text-slate-500 border border-slate-200 px-2 py-0.5 rounded bg-slate-50">
                        {selectedTender.visibility === 'Invited' ? 'Invited Bidders' : 'Open Competitive'}
                      </span>
                    </div>
                    <h2 className="text-lg font-display font-bold text-slate-900 mt-2 leading-snug">
                      {selectedTender.title}
                    </h2>
                    {selectedTender.description && (
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                        {selectedTender.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500">{terms.clientLabel}</div>
                    <div className="font-semibold text-slate-900 mt-0.5 truncate" title={selectedTender.clientMda}>
                      {selectedTender.clientMda}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Estimated Value</div>
                    <div className="font-mono font-bold text-slate-900 mt-0.5">
                      {formatNaira(selectedTender.estimatedValue, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Closing Date</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {selectedTender.closingDate}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Tech / Fin Split</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {selectedTender.technicalWeight}% / {selectedTender.financialWeight}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Project Type</div>
                    <div className="font-medium text-slate-800 mt-0.5">{selectedTender.projectType}</div>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <div className="text-[11px] text-slate-500">{terms.regionLabel}</div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {selectedTender.location} · {selectedTender.lga}, {selectedTender.state}
                    </div>
                  </div>
                </div>

                {/* Project & Contract Scope Details */}
                {(selectedTender.scopeDeliverables ||
                  selectedTender.eligibilityRequirements ||
                  selectedTender.linkedProjectId) && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Project &amp; Contract Scope Details
                      </span>
                      {selectedTender.linkedProjectId &&
                        projects.some((p) => p.id === selectedTender.linkedProjectId) && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate('project-details', {
                                projectId: selectedTender.linkedProjectId,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:text-amber-950 hover:underline cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Open Project Dossier
                          </button>
                        )}
                    </div>
                    {selectedTender.scopeDeliverables && (
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500 mb-0.5">
                          Key Deliverables &amp; Works
                        </div>
                        <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {selectedTender.scopeDeliverables}
                        </p>
                      </div>
                    )}
                    {selectedTender.eligibilityRequirements && (
                      <div className="pt-2 border-t border-slate-100">
                        <div className="text-[11px] font-semibold text-slate-500 mb-0.5">
                          Mandatory Eligibility Criteria
                        </div>
                        <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {selectedTender.eligibilityRequirements}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Invited bidder emails (internal only) */}
                {!isSubcontractor &&
                  selectedTender.visibility === 'Invited' &&
                  selectedTender.invitedBidderEmails &&
                  selectedTender.invitedBidderEmails.length > 0 && (
                    <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-700 mr-1">Invited list:</span>
                      {selectedTender.invitedBidderEmails.map((em) => (
                        <span
                          key={em}
                          className="font-mono text-[11px] bg-white border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded"
                        >
                          {em}
                        </span>
                      ))}
                    </div>
                  )}

                {/* Awarded Banner */}
                {selectedTender.status === 'Awarded' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                        <Award className="w-4 h-4 text-emerald-700" />
                        Contract Awarded — {selectedTender.awardedContractorName}
                      </div>
                      <span className="font-mono text-xs font-bold text-emerald-900">
                        {formatNaira(selectedTender.awardedValue || 0)}
                      </span>
                    </div>
                    <div className="text-xs text-emerald-800 flex flex-wrap gap-x-4 gap-y-1">
                      {selectedTender.awardReference && (
                        <span>
                          Ref: <span className="font-mono font-semibold">{selectedTender.awardReference}</span>
                        </span>
                      )}
                      {selectedTender.awardedByName && (
                        <span>Approved by: {selectedTender.awardedByName}</span>
                      )}
                      {selectedTender.awardedAt && (
                        <span>Date: {selectedTender.awardedAt.slice(0, 10)}</span>
                      )}
                    </div>
                    {selectedTender.decisionNote && (
                      <p className="text-xs text-emerald-900/90 leading-snug">
                        {selectedTender.decisionNote}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {selectedTender.awardedProjectId ? (
                        <button
                          type="button"
                          onClick={() =>
                            navigate('project-details', { projectId: selectedTender.awardedProjectId })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open Linked Project
                        </button>
                      ) : canAward ? (
                        <button
                          type="button"
                          onClick={openAwardModal}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          Create Linked Project
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setAwardCertTender(selectedTender)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-lg cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Award Certificate (QR)
                      </button>
                    </div>
                  </div>
                )}

                {/* Lifecycle Action Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {canManage && selectedTender.status === 'Draft' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleLifecycleChange('Open for Bids')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Publish Open for Bids
                    </button>
                  )}

                  {canManage && selectedTender.status === 'Open for Bids' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleLifecycleChange('Closed')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Close Bidding
                    </button>
                  )}

                  {canManage && selectedTender.status === 'Closed' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleLifecycleChange('Under Evaluation')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Open Sealed Bids & Evaluate
                    </button>
                  )}

                  {canManage && selectedTender.status === 'Under Evaluation' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSubmitForApproval()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      Submit for Award Approval
                    </button>
                  )}

                  {canAward && selectedTender.status === 'Pending Award Approval' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={openAwardModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                    >
                      <Gavel className="w-3.5 h-3.5" />
                      Approve Award & Create Project
                    </button>
                  )}

                  {(canAward || canManage) && selectedTender.status === 'Pending Award Approval' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleLifecycleChange('Under Evaluation')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      Return to Evaluation
                    </button>
                  )}

                  {/* Dual bid submission buttons */}
                  {canBid && selectedTender.status === 'Open for Bids' && !myOwnBidForSelected && (
                    <button
                      type="button"
                      onClick={() => openBidModal('self')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Submit Sealed Bid
                    </button>
                  )}

                  {canManage &&
                    (selectedTender.status === 'Open for Bids' || selectedTender.status === 'Closed') && (
                      <button
                        type="button"
                        onClick={() => openBidModal('internal')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Log Offline Bid
                      </button>
                    )}

                  {canManage &&
                    selectedTender.status !== 'Awarded' &&
                    selectedTender.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => setCancelConfirmOpen(true)}
                        className="ml-auto inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Cancel Tender
                      </button>
                    )}
                </div>
              </div>

              {/* Confidentiality Banner */}
              {bidsAreSealedForInternal && (
                <div className="px-5 py-3 bg-sky-50 border-b border-sky-200 flex items-start gap-2.5 text-xs text-sky-900">
                  <Lock className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Sealed-bid mode active ({selectedTenderBids.length} sealed bid{selectedTenderBids.length === 1 ? '' : 's'} received):</strong>{' '}
                    Submitted bid amounts and commercial proposals remain locked from evaluation views until you close bidding.
                  </span>
                </div>
              )}

              {isSubcontractor && (
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-start gap-2.5 text-xs text-slate-700">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Confidential bidder view:</strong> You can submit and view only your own bid. Competitor submissions and internal evaluation scores are hidden.
                  </span>
                </div>
              )}

              {/* Bids & Evaluation Matrix */}
              <div className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {isSubcontractor ? 'My Bid Submission' : `Bids & Evaluation Matrix (${selectedTenderBids.length})`}
                    </h3>
                    {!isSubcontractor && canScoreNow && (
                      <div className="text-[11px] text-slate-500">
                        Ranked by weighted score ({selectedTender.technicalWeight}% Tech / {selectedTender.financialWeight}% Fin)
                      </div>
                    )}
                  </div>
                  {!isSubcontractor &&
                    !bidsAreSealedForInternal &&
                    selectedTender.status !== 'Draft' &&
                    selectedTenderBids.length > 0 && (
                      <button
                        type="button"
                        disabled={aiAnalysisLoading}
                        onClick={() => void handleRunAiAnalysis()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-amber-100 border border-amber-300 hover:bg-amber-200 disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-800" />
                        {aiAnalysisLoading ? 'Analyzing Bids...' : 'Run Gemini Comparative Analysis'}
                      </button>
                    )}
                </div>

                {aiAnalysisError && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                    {aiAnalysisError}
                  </div>
                )}

                {aiAnalysisSummary && (
                  <div className="rounded-xl bg-slate-900 text-slate-100 border border-slate-800 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                        <Sparkles className="w-3.5 h-3.5" />
                        Evaluation Committee Comparative Analysis
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiAnalysisSummary(null)}
                        className="p-1 text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Close comparative analysis"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {aiAnalysisSummary}
                    </div>
                  </div>
                )}

                {selectedTenderBids.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500 space-y-1">
                    <Clock className="w-5 h-5 mx-auto text-slate-400" />
                    <div className="font-medium text-slate-700">
                      {isSubcontractor
                        ? 'You have not submitted a bid for this package yet.'
                        : 'No bids recorded yet for this tender package.'}
                    </div>
                    {canBid && selectedTender.status === 'Open for Bids' && (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => openBidModal('self')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
                        >
                          Submit Sealed Bid
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedTenderBids.map((bid, idx) => {
                      const weighted = computeWeightedScore(
                        bid,
                        selectedTender.technicalWeight,
                        selectedTender.financialWeight
                      );
                      const variancePct =
                        selectedTender.estimatedValue > 0
                          ? ((bid.bidAmount - selectedTender.estimatedValue) /
                              selectedTender.estimatedValue) *
                            100
                          : 0;
                      const isOwnEditable =
                        canBid &&
                        bid.bidderUid === (firebaseUser?.uid || profile?.uid) &&
                        selectedTender.status === 'Open for Bids' &&
                        bid.status === 'Submitted' &&
                        typeof bid.technicalScore !== 'number' &&
                        typeof bid.financialScore !== 'number';

                      const readiness = getBidderComplianceReadiness(bid);
                      const readinessTone =
                        readiness === 'Verified'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : readiness === 'Expiring Soon'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : readiness === 'Expired' || readiness === 'Missing'
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : 'bg-slate-100 border-slate-200 text-slate-700';

                      return (
                        <div
                          key={bid.id}
                          className={`rounded-xl border p-4 space-y-3 ${
                            bid.status === 'Awarded'
                              ? 'border-emerald-300 bg-emerald-50/40'
                              : bid.status === 'Recommended' || selectedTender.recommendedBidId === bid.id
                              ? 'border-sky-300 bg-sky-50/30'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                {!isSubcontractor && !bidsAreSealedForInternal && (
                                  <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white">
                                    #{idx + 1}
                                  </span>
                                )}
                                <span className="text-sm font-semibold text-slate-900">
                                  {bid.bidderName}
                                </span>
                                {bid.isLoggedInternally && !isSubcontractor && (
                                  <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                                    Offline Log
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border ${getBidStatusTone(
                                    bid.status
                                  )}`}
                                >
                                  {bid.status}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border ${readinessTone}`}
                                  title="Statutory compliance vault check (TCC, PENCOM, Insurance, NSITF)"
                                >
                                  <FileCheck className="w-3 h-3" />
                                  {readiness}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                                <span className="font-mono">{bid.bidderEmail}</span>
                                <span>Delivery: {bid.deliveryMonths} mo</span>
                                {bid.technicalProposalRef && (
                                  <span className="font-mono">Ref: {bid.technicalProposalRef}</span>
                                )}
                                <span>Submitted: {bid.submittedAt.slice(0, 10)}</span>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              {bidsAreSealedForInternal ? (
                                <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded">
                                  <Lock className="w-3 h-3" />
                                  Sealed
                                </div>
                              ) : (
                                <>
                                  <div className="font-mono text-sm font-bold text-slate-900">
                                    {formatNaira(bid.bidAmount)}
                                  </div>
                                  <div
                                    className={`font-mono text-[11px] font-medium ${
                                      variancePct <= 0 ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {variancePct > 0 ? '+' : ''}
                                    {variancePct.toFixed(1)}% vs est.
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {bid.proposalSummary && !bidsAreSealedForInternal && (
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {bid.proposalSummary}
                            </p>
                          )}

                          {/* Evaluation Scores (hidden from subcontractors) */}
                          {!isSubcontractor && !bidsAreSealedForInternal && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                              <div>
                                <div className="flex items-center justify-between text-[11px] text-slate-500">
                                  <span>Technical ({selectedTender.technicalWeight}%)</span>
                                  <span className="font-mono font-semibold text-slate-900">
                                    {typeof bid.technicalScore === 'number'
                                      ? `${bid.technicalScore}/100`
                                      : 'Pending'}
                                  </span>
                                </div>
                                {bid.technicalEvaluatedBy && (
                                  <div className="text-[10px] text-slate-500 truncate mt-0.5">
                                    By {bid.technicalEvaluatedBy}
                                  </div>
                                )}
                                {bid.technicalRemarks && (
                                  <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">
                                    {bid.technicalRemarks}
                                  </div>
                                )}
                              </div>

                              <div>
                                <div className="flex items-center justify-between text-[11px] text-slate-500">
                                  <span>Financial ({selectedTender.financialWeight}%)</span>
                                  <span className="font-mono font-semibold text-slate-900">
                                    {typeof bid.financialScore === 'number'
                                      ? `${bid.financialScore}/100`
                                      : 'Pending'}
                                  </span>
                                </div>
                                {bid.financialEvaluatedBy && (
                                  <div className="text-[10px] text-slate-500 truncate mt-0.5">
                                    By {bid.financialEvaluatedBy}
                                  </div>
                                )}
                                {bid.financialRemarks && (
                                  <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">
                                    {bid.financialRemarks}
                                  </div>
                                )}
                              </div>

                              <div className="sm:border-l sm:border-slate-200 sm:pl-3 flex flex-col justify-center">
                                <div className="text-[11px] text-slate-500">Weighted Total</div>
                                <div className="font-mono text-base font-bold text-slate-900">
                                  {weighted !== null ? `${weighted} / 100` : '—'}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Action buttons per role */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {isOwnEditable && (
                              <button
                                type="button"
                                onClick={() => openBidModal('edit', bid)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                              >
                                Edit My Bid
                              </button>
                            )}

                            {canScoreNow && canEvalTech && (
                              <button
                                type="button"
                                onClick={() => openScoreModal('technical', bid)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                              >
                                Score Technical
                              </button>
                            )}

                            {canScoreNow && canEvalFin && (
                              <button
                                type="button"
                                onClick={() => openScoreModal('financial', bid)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                              >
                                Score Financial
                              </button>
                            )}

                            {canManage &&
                              selectedTender.status === 'Under Evaluation' &&
                              bid.status !== 'Disqualified' && (
                                <>
                                  {bid.status !== 'Shortlisted' && bid.status !== 'Recommended' && (
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => void updateBid(bid.id, { status: 'Shortlisted' })}
                                      className="px-2.5 py-1.5 text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-md cursor-pointer"
                                    >
                                      Shortlist
                                    </button>
                                  )}
                                  {bid.status !== 'Recommended' && (
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => void handleRecommendBid(bid)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-md cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Recommend
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => void updateBid(bid.id, { status: 'Disqualified' })}
                                    className="ml-auto px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                  >
                                    Disqualify
                                  </button>
                                </>
                              )}

                            {!bid.complianceDeclared && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-amber-800">
                                <AlertCircle className="w-3.5 h-3.5" />
                                Compliance declaration pending
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* New Tender Modal */}
      <Modal
        open={newTenderOpen}
        title={`Create New ${terms.tenderNavLabel.replace(/s$/, '')} Package`}
        subtitle="Define scope, estimated value, closing date, and weighted evaluation split."
        size="lg"
        onClose={() => setNewTenderOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {terms.tenderCodeLabel} *
              </label>
              <input
                type="text"
                value={newRef}
                onChange={(e) => setNewRef(e.target.value)}
                placeholder={activeTenant.sectorType === 'PRIVATE' ? 'CLD-RFP-2026-04' : 'FMW-EN-2026-LOT5'}
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
              <p className="text-[10px] text-slate-500 mt-0.5">Letters, numbers, dashes, underscores, or slashes only.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {terms.clientLabel} *
              </label>
              <input
                type="text"
                value={newClientMda}
                onChange={(e) => setNewClientMda(e.target.value)}
                placeholder={terms.clientPlaceholder}
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Package Title *</label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g., Dualisation of North-South Arterial Corridor (Lot 5)"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Project Type</label>
              <select
                value={newProjectType}
                onChange={(e) => setNewProjectType(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {terms.projectTypes.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {terms.regionUnitLabel}
              </label>
              <input
                type="text"
                value={newState}
                onChange={(e) => setNewState(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {terms.subRegionUnitLabel}
              </label>
              <input
                type="text"
                value={newLga}
                onChange={(e) => setNewLga(e.target.value)}
                placeholder="e.g., Bwari / Victoria Island"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Estimated Value (NGN) *
              </label>
              <input
                type="number"
                min="0"
                step="100000"
                value={newEstimate}
                onChange={(e) => setNewEstimate(e.target.value)}
                placeholder="2500000000"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Closing Date *</label>
              <input
                type="date"
                value={newClosingDate}
                onChange={(e) => setNewClosingDate(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Visibility</label>
              <select
                value={newVisibility}
                onChange={(e) => setNewVisibility(e.target.value as TenderVisibility)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="Open">Open Competitive</option>
                <option value="Invited">Invited Bidders Only</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Site / Corridor Location
            </label>
            <input
              type="text"
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="e.g., Km 0+000 to Km 18+500 Outer Ring Corridor"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
              <span>Evaluation Weighting Matrix</span>
              <span className="font-mono">
                {newTechWeight}% Technical / {100 - newTechWeight}% Financial
              </span>
            </div>
            <input
              type="range"
              min="20"
              max="90"
              step="5"
              value={newTechWeight}
              onChange={(e) => setNewTechWeight(Number(e.target.value))}
              className="w-full accent-slate-900 cursor-pointer"
            />
          </div>

          {newVisibility === 'Invited' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Invited Bidder Emails (comma-separated, max 50)
              </label>
              <input
                type="text"
                value={newInvitedEmails}
                onChange={(e) => setNewInvitedEmails(e.target.value)}
                placeholder="bids@contractor-a.com, tenders@contractor-b.com"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Link Existing Project (Optional)
            </label>
            <select
              value={newLinkedProjectId}
              onChange={(e) => handleLinkExistingProject(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">None — Create new project upon award</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Selecting a project automatically pre-fills client, location, and estimate details.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Scope Description</label>
            <textarea
              rows={2}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="High-level summary of the tender package and site access notes..."
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Key Deliverables &amp; Works
              </label>
              <textarea
                rows={3}
                value={newScopeDeliverables}
                onChange={(e) => setNewScopeDeliverables(e.target.value)}
                placeholder="Bill of quantities highlights, concrete/asphalt grades, milestones, defects liability..."
                className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Eligibility &amp; Qualification Criteria
              </label>
              <textarea
                rows={3}
                value={newEligibility}
                onChange={(e) => setNewEligibility(e.target.value)}
                placeholder="Valid TCC, PENCOM, NSITF, prior 5-year project experience, COREN engineers..."
                className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setNewTenderOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCreateTender(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCreateTender(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Publish Open for Bids
            </button>
          </div>
        </div>
      </Modal>

      {/* Submit / Edit / Log Offline Bid Modal */}
      <Modal
        open={bidModalState.open}
        title={
          bidModalState.mode === 'edit'
            ? 'Edit My Sealed Bid'
            : bidModalState.mode === 'internal'
            ? 'Log Offline / Sealed Bid'
            : 'Submit Sealed Bid'
        }
        subtitle={
          selectedTender
            ? `${selectedTender.referenceCode} — ${selectedTender.title}`
            : undefined
        }
        onClose={() => setBidModalState({ open: false, mode: 'self' })}
      >
        <form onSubmit={handleSaveBid} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bidder / Company Name *
              </label>
              <input
                type="text"
                required
                disabled={bidModalState.mode === 'edit'}
                value={bidderName}
                onChange={(e) => setBidderName(e.target.value)}
                placeholder="e.g., Meridian Civil Engineering Ltd"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bidder Email *
              </label>
              <input
                type="email"
                required
                disabled={bidModalState.mode === 'edit'}
                value={bidderEmail}
                onChange={(e) => setBidderEmail(e.target.value)}
                placeholder="tenders@contractor.com"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bid Amount (NGN) *
              </label>
              <input
                type="number"
                required
                min="1"
                step="10000"
                value={bidAmount}
                onChange={(e) => setBidAmount(e.target.value)}
                placeholder="e.g., 2350000000"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Delivery (Months) *
              </label>
              <input
                type="number"
                required
                min="1"
                max="120"
                value={deliveryMonths}
                onChange={(e) => setDeliveryMonths(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Technical Proposal / BOQ Ref.
            </label>
            <input
              type="text"
              value={techRef}
              onChange={(e) => setTechRef(e.target.value)}
              placeholder="e.g., MCE-TECH-2026-014"
              className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Proposal Summary</label>
            <textarea
              rows={3}
              value={proposalSummary}
              onChange={(e) => setProposalSummary(e.target.value)}
              placeholder="Key methodology, mobilisation schedule, equipment fleet, and warranty notes..."
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          {bidModalState.mode !== 'internal' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <FileCheck
                  className={`w-4 h-4 shrink-0 ${
                    myComplianceSummary.expired > 0
                      ? 'text-red-600'
                      : myComplianceSummary.valid > 0
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                />
                <span className="text-slate-700">
                  <strong>Compliance Vault:</strong>{' '}
                  {myComplianceSummary.total === 0
                    ? 'No statutory documents uploaded yet (TCC, PENCOM, NSITF, Insurance).'
                    : `${myComplianceSummary.valid} valid · ${myComplianceSummary.expiring} expiring · ${myComplianceSummary.expired} expired`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBidModalState({ open: false, mode: 'self' });
                  navigate('compliance');
                }}
                className="text-[11px] font-semibold text-amber-800 hover:text-amber-950 hover:underline cursor-pointer shrink-0"
              >
                Open Compliance Vault
              </button>
            </div>
          )}

          <label className="flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={complianceDeclared}
              onChange={(e) => setComplianceDeclared(e.target.checked)}
              className="mt-0.5 accent-slate-900"
            />
            <span>
              I confirm this bid complies with tax clearance, pension, insurance, and anti-collusion requirements.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setBidModalState({ open: false, mode: 'self' })}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
            >
              {submitting
                ? 'Saving...'
                : bidModalState.mode === 'edit'
                ? 'Update Bid'
                : bidModalState.mode === 'internal'
                ? 'Log Sealed Bid'
                : 'Submit Sealed Bid'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Evaluation Scoring Modal */}
      <Modal
        open={scoreModalState.open}
        title={
          scoreModalState.kind === 'technical'
            ? 'Technical Evaluation Score'
            : 'Financial Evaluation Score'
        }
        subtitle={
          scoreModalState.bid
            ? `${scoreModalState.bid.bidderName} · ${
                scoreModalState.kind === 'technical'
                  ? selectedTender?.technicalWeight
                  : selectedTender?.financialWeight
              }% weight`
            : undefined
        }
        size="sm"
        onClose={() => setScoreModalState({ open: false, kind: 'technical', bid: null })}
      >
        <form onSubmit={handleSaveScore} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
              <span>Score (0–100)</span>
              <span className="font-mono text-base">{scoreValue}</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={scoreValue}
              onChange={(e) => setScoreValue(e.target.value)}
              className="w-full accent-slate-900 cursor-pointer"
            />
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              required
              value={scoreValue}
              onChange={(e) => setScoreValue(e.target.value)}
              className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Evaluation Remarks
            </label>
            <textarea
              rows={3}
              value={scoreRemarks}
              onChange={(e) => setScoreRemarks(e.target.value)}
              placeholder={
                scoreModalState.kind === 'technical'
                  ? 'Methodology, plant capacity, HSE plan, QA/QC credentials...'
                  : 'BOQ pricing accuracy, unit rates competitiveness, cash flow terms...'
              }
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setScoreModalState({ open: false, kind: 'technical', bid: null })}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Score'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Approve Award & Handover Modal */}
      <Modal
        open={awardModalOpen}
        title={
          selectedTender?.status === 'Awarded'
            ? 'Create Linked Project from Award'
            : 'Approve Contract Award'
        }
        subtitle={
          selectedTender
            ? `${selectedTender.referenceCode} — ${selectedTender.title}`
            : undefined
        }
        onClose={() => setAwardModalOpen(false)}
      >
        <form onSubmit={handleConfirmAward} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Winning Bidder *
            </label>
            <select
              required
              value={awardBidId}
              onChange={(e) => setAwardBidId(e.target.value)}
              className="w-full h-10 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg"
            >
              {selectedTenderBids
                .filter((b) => b.status !== 'Disqualified')
                .map((b) => {
                  const score = selectedTender
                    ? computeWeightedScore(
                        b,
                        selectedTender.technicalWeight,
                        selectedTender.financialWeight
                      )
                    : null;
                  return (
                    <option key={b.id} value={b.id}>
                      {b.bidderName} — {formatNaira(b.bidAmount, true)}
                      {score !== null ? ` · Score ${score}` : ''}
                      {b.status === 'Recommended' ? ' (Recommended)' : ''}
                    </option>
                  );
                })}
            </select>
          </div>

          {selectedAwardBid && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center justify-between text-xs">
              <div>
                <div className="font-semibold text-emerald-900">{selectedAwardBid.bidderName}</div>
                <div className="text-emerald-800">
                  Delivery: {selectedAwardBid.deliveryMonths} months
                </div>
              </div>
              <div className="font-mono font-bold text-emerald-900 text-sm">
                {formatNaira(selectedAwardBid.bidAmount)}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Award Reference / BPP No-Objection #
            </label>
            <input
              type="text"
              value={awardReference}
              onChange={(e) => setAwardReference(e.target.value)}
              placeholder="e.g., BPP-NOO-2026-0842"
              className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Approval / Decision Note
            </label>
            <textarea
              rows={3}
              value={awardDecisionNote}
              onChange={(e) => setAwardDecisionNote(e.target.value)}
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          {!selectedTender?.awardedProjectId && (
            <label className="flex items-start gap-2.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={createProjectNow}
                onChange={(e) => setCreateProjectNow(e.target.checked)}
                className="mt-0.5 accent-emerald-700"
              />
              <span>
                <strong>Automatically create a live Project</strong> pre-filled with this contract value, reference code, location, and delivery timeline.
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setAwardModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              <Gavel className="w-3.5 h-3.5" />
              {submitting ? 'Processing...' : selectedTender?.status === 'Awarded' ? 'Create Project' : 'Confirm Award'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={cancelConfirmOpen}
        title="Cancel Tender Package"
        message={`Are you sure you want to cancel "${selectedTender?.title}"? Bidding will stop and no award can be processed.`}
        confirmLabel="Cancel Tender"
        destructive
        onCancel={() => setCancelConfirmOpen(false)}
        onConfirm={() => {
          setCancelConfirmOpen(false);
          void handleLifecycleChange('Cancelled');
        }}
      />
      <QrCertificateModal
        open={Boolean(awardCertTender)}
        payload={
          awardCertTender
            ? {
                kind: 'award',
                tender: awardCertTender,
                orgName: activeTenant?.name || 'NG3GRIDX',
              }
            : null
        }
        onClose={() => setAwardCertTender(null)}
      />
    </div>
  );
}
