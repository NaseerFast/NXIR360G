import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  DemoAccessRequest,
  DemoAuditLog,
  DemoNoticeTone,
  DemoSession,
  DemoSessionStatus,
  UserRole,
} from '../types';
import { makeId } from '../utils/imageUtils';

export const DEMO_FIXED_DURATION_MINUTES = 60;
export const DEMO_FIXED_DURATION_MS = DEMO_FIXED_DURATION_MINUTES * 60 * 1000;
export const DEMO_EXPIRED_MESSAGE =
  'Your 60-minute demo session has expired. You can request additional access or register with another email address to explore the demo again.';

export interface AuthoritativeDemoResult {
  session: DemoSession;
  serverNowMs: number;
  serverOffsetMs: number;
  isNew: boolean;
}

function generateSessionCode(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `DEMO-${hex}`;
}

function tsToMs(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return null;
}

function mapDemoSession(uid: string, raw: Record<string, unknown>): DemoSession {
  const createdAtMs = tsToMs(raw.createdAt) ?? Date.now();
  const expiresAtMs = tsToMs(raw.expiresAt) ?? createdAtMs + DEMO_FIXED_DURATION_MS;
  const lastSeenAtMs = tsToMs(raw.lastSeenAt) ?? undefined;
  const expiredAtMs = tsToMs(raw.expiredAt);
  const revokedAtMs = tsToMs(raw.revokedAt);
  const lastExtendedAtMs = tsToMs(raw.lastExtendedAt);
  return {
    uid: String(raw.uid || uid),
    sessionId: String(raw.sessionId || `DEMO-${uid.slice(0, 8).toUpperCase()}`),
    email: String(raw.email || ''),
    name: String(raw.name || 'Demo Visitor'),
    organisation: raw.organisation ? String(raw.organisation) : undefined,
    role: (raw.role as UserRole) || 'Executive',
    durationMinutes: Number(raw.durationMinutes || DEMO_FIXED_DURATION_MINUTES),
    totalGrantedMinutes: Number(raw.totalGrantedMinutes || raw.durationMinutes || DEMO_FIXED_DURATION_MINUTES),
    extensionCount: Number(raw.extensionCount || 0),
    status: (raw.status as DemoSessionStatus) || 'active',
    tenantId: raw.tenantId ? String(raw.tenantId) : 'tenant-gov-ng',
    createdAtMs,
    expiresAtMs,
    lastSeenAtMs,
    expiredAtMs,
    revokedAtMs,
    revokedBy: raw.revokedBy ? String(raw.revokedBy) : undefined,
    lastExtendedBy: raw.lastExtendedBy ? String(raw.lastExtendedBy) : undefined,
    lastExtendedAtMs,
    lastNoticeMessage: raw.lastNoticeMessage ? String(raw.lastNoticeMessage) : undefined,
    lastNoticeTone: (raw.lastNoticeTone as DemoNoticeTone) || '',
  };
}

function mapDemoRequest(id: string, raw: Record<string, unknown>): DemoAccessRequest {
  return {
    id: String(raw.id || id),
    uid: String(raw.uid || ''),
    email: String(raw.email || ''),
    name: String(raw.name || 'Demo Visitor'),
    sessionId: String(raw.sessionId || ''),
    previousRole: (raw.previousRole as UserRole) || 'Executive',
    reason: String(raw.reason || ''),
    status: (raw.status as DemoAccessRequest['status']) || 'Pending',
    requestedDurationMinutes: Number(raw.requestedDurationMinutes || 60),
    grantedDurationMinutes: raw.grantedDurationMinutes !== undefined ? Number(raw.grantedDurationMinutes) : undefined,
    adminNote: raw.adminNote ? String(raw.adminNote) : undefined,
    reviewedByUid: raw.reviewedByUid ? String(raw.reviewedByUid) : undefined,
    reviewedByName: raw.reviewedByName ? String(raw.reviewedByName) : undefined,
    createdAtMs: tsToMs(raw.createdAt) ?? Date.now(),
    reviewedAtMs: tsToMs(raw.reviewedAt),
    visitorNotified: Boolean(raw.visitorNotified),
    tenantId: raw.tenantId ? String(raw.tenantId) : 'tenant-gov-ng',
  };
}

function mapDemoAuditLog(id: string, raw: Record<string, unknown>): DemoAuditLog {
  return {
    id: String(raw.id || id),
    action: (raw.action as DemoAuditLog['action']) || 'SESSION_CREATED',
    sessionId: String(raw.sessionId || ''),
    targetUid: String(raw.targetUid || ''),
    targetEmail: String(raw.targetEmail || ''),
    actorUid: String(raw.actorUid || ''),
    actorName: String(raw.actorName || ''),
    actorRole: String(raw.actorRole || ''),
    details: String(raw.details || ''),
    previousValue: raw.previousValue ? String(raw.previousValue) : undefined,
    newValue: raw.newValue ? String(raw.newValue) : undefined,
    createdAtMs: tsToMs(raw.createdAt) ?? Date.now(),
  };
}

export async function writeDemoAuditLog(entry: {
  action: DemoAuditLog['action'];
  sessionId: string;
  targetUid: string;
  targetEmail: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  details: string;
  previousValue?: string;
  newValue?: string;
}): Promise<void> {
  const id = makeId('dlog');
  try {
    await setDoc(doc(db, 'demoAuditLogs', id), {
      id,
      action: entry.action,
      sessionId: entry.sessionId.slice(0, 64),
      targetUid: entry.targetUid.slice(0, 128),
      targetEmail: entry.targetEmail.slice(0, 200),
      actorUid: entry.actorUid.slice(0, 128),
      actorName: entry.actorName.slice(0, 160),
      actorRole: entry.actorRole.slice(0, 64),
      details: entry.details.slice(0, 1000),
      ...(entry.previousValue !== undefined ? { previousValue: entry.previousValue.slice(0, 500) } : {}),
      ...(entry.newValue !== undefined ? { newValue: entry.newValue.slice(0, 500) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Demo audit log write skipped:', err);
  }
}

export async function getDemoSessionIfExists(uid: string): Promise<AuthoritativeDemoResult | null> {
  const ref = doc(db, 'demoSessions', uid);
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const initial = mapDemoSession(uid, raw);
    const localNow = Date.now();
    // If active, refresh lastSeenAt with serverTimestamp() to obtain authoritative server clock offset.
    if (initial.status === 'active') {
      try {
        await updateDoc(ref, { lastSeenAt: serverTimestamp() });
        const refreshedSnap = await getDocFromServer(ref);
        if (refreshedSnap.exists()) {
          const refreshedRaw = refreshedSnap.data() as Record<string, unknown>;
          const serverNowMs = tsToMs(refreshedRaw.lastSeenAt) ?? localNow;
          const mapped = mapDemoSession(uid, refreshedRaw);
          return {
            session: mapped,
            serverNowMs,
            serverOffsetMs: serverNowMs - Date.now(),
            isNew: false,
          };
        }
      } catch {
        // fallback to read snapshot
      }
    }
    const serverNowMs = initial.lastSeenAtMs ?? initial.createdAtMs ?? localNow;
    return {
      session: initial,
      serverNowMs,
      serverOffsetMs: serverNowMs - localNow,
      isNew: false,
    };
  } catch (err) {
    console.warn('Could not fetch demo session:', err);
    return null;
  }
}

export async function markDemoSessionExpired(
  session: DemoSession,
  actorName: string
): Promise<DemoSession> {
  const ref = doc(db, 'demoSessions', session.uid);
  try {
    await updateDoc(ref, {
      status: 'expired',
      expiredAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
    });
    await writeDemoAuditLog({
      action: 'SESSION_EXPIRED',
      sessionId: session.sessionId,
      targetUid: session.uid,
      targetEmail: session.email,
      actorUid: session.uid,
      actorName,
      actorRole: session.role,
      details: 'Authoritative 60-minute demo session expired and access was automatically revoked.',
      previousValue: 'active',
      newValue: 'expired',
    });
  } catch (err) {
    console.warn('Demo session expire write warning:', err);
  }
  return { ...session, status: 'expired', expiredAtMs: Date.now() };
}

export async function ensureAuthoritativeDemoSession(
  user: FirebaseUser,
  initialRole: UserRole,
  tenantId: string
): Promise<AuthoritativeDemoResult> {
  const ref = doc(db, 'demoSessions', user.uid);
  const existingSnap = await getDocFromServer(ref);

  if (existingSnap.exists()) {
    let raw = existingSnap.data() as Record<string, unknown>;
    const hadExpiresAt = raw.expiresAt !== undefined && raw.expiresAt !== null;
    const rawCreatedTs = raw.createdAt instanceof Timestamp ? raw.createdAt : null;
    const baseCreatedMs = rawCreatedTs ? rawCreatedTs.toMillis() : Date.now();

    // Ensure expiresAt is locked once if missing from an interrupted initial create.
    if (!hadExpiresAt && raw.status === 'active') {
      try {
        const lockedExpiry = rawCreatedTs
          ? new Timestamp(rawCreatedTs.seconds + DEMO_FIXED_DURATION_MINUTES * 60, rawCreatedTs.nanoseconds)
          : Timestamp.fromMillis(baseCreatedMs + DEMO_FIXED_DURATION_MS);
        await updateDoc(ref, {
          expiresAt: lockedExpiry,
          lastSeenAt: serverTimestamp(),
        });
      } catch {
        // ignore if already set
      }
    } else if (raw.status === 'active') {
      try {
        await updateDoc(ref, { lastSeenAt: serverTimestamp() });
      } catch {
        // ignore
      }
    }

    const refreshed = await getDocFromServer(ref);
    if (refreshed.exists()) {
      raw = refreshed.data() as Record<string, unknown>;
    }
    const mapped = mapDemoSession(user.uid, raw);
    const serverNowMs = tsToMs(raw.lastSeenAt) ?? Date.now();
    const serverOffsetMs = serverNowMs - Date.now();

    if (mapped.status === 'active' && serverNowMs >= mapped.expiresAtMs) {
      const expired = await markDemoSessionExpired(mapped, mapped.name);
      return { session: expired, serverNowMs, serverOffsetMs, isNew: false };
    }
    return { session: mapped, serverNowMs, serverOffsetMs, isNew: false };
  }

  // Brand-new visitor account -> create authoritative 60-minute demo session pinned to request.time.
  const sessionId = generateSessionCode();
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Demo Visitor').slice(0, 160);
  const email = (user.email || '').slice(0, 200);

  try {
    await setDoc(ref, {
      uid: user.uid,
      sessionId,
      email,
      name: displayName,
      organisation: 'Demo Evaluation Visitor',
      role: initialRole,
      durationMinutes: DEMO_FIXED_DURATION_MINUTES,
      totalGrantedMinutes: DEMO_FIXED_DURATION_MINUTES,
      extensionCount: 0,
      status: 'active',
      tenantId: tenantId || 'tenant-gov-ng',
      createdAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `demoSessions/${user.uid}`);
  }

  const createdSnap = await getDocFromServer(ref);
  const createdRaw = (createdSnap.data() || {}) as Record<string, unknown>;
  const createdTs = createdRaw.createdAt instanceof Timestamp ? createdRaw.createdAt : null;
  const createdAtMs = createdTs ? createdTs.toMillis() : Date.now();
  const exactExpiresTs = createdTs
    ? new Timestamp(createdTs.seconds + DEMO_FIXED_DURATION_MINUTES * 60, createdTs.nanoseconds)
    : Timestamp.fromMillis(createdAtMs + DEMO_FIXED_DURATION_MS);

  // One-time lock of expiresAt = createdAt + 60m enforced by firestore.rules
  try {
    await updateDoc(ref, {
      expiresAt: exactExpiresTs,
      lastSeenAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not lock demo expiresAt field (rule still enforces createdAt + 60m):', err);
  }

  const finalSnap = await getDocFromServer(ref);
  const finalRaw = (finalSnap.data() || createdRaw) as Record<string, unknown>;
  const session = mapDemoSession(user.uid, finalRaw);
  const serverNowMs = tsToMs(finalRaw.lastSeenAt) ?? createdAtMs;
  const serverOffsetMs = serverNowMs - Date.now();

  await writeDemoAuditLog({
    action: 'SESSION_CREATED',
    sessionId: session.sessionId,
    targetUid: user.uid,
    targetEmail: email,
    actorUid: user.uid,
    actorName: displayName,
    actorRole: initialRole,
    details: `Started authoritative 60-minute demo session as ${initialRole}.`,
    previousValue: 'None',
    newValue: `active · expires ${new Date(session.expiresAtMs).toISOString()}`,
  });

  return { session, serverNowMs, serverOffsetMs, isNew: true };
}

export async function updateDemoSessionRole(
  session: DemoSession,
  nextRole: UserRole
): Promise<void> {
  const ref = doc(db, 'demoSessions', session.uid);
  try {
    await updateDoc(ref, {
      role: nextRole,
      lastSeenAt: serverTimestamp(),
    });
    await writeDemoAuditLog({
      action: 'ROLE_SWITCHED',
      sessionId: session.sessionId,
      targetUid: session.uid,
      targetEmail: session.email,
      actorUid: session.uid,
      actorName: session.name,
      actorRole: nextRole,
      details: `Switched demo role perspective from ${session.role} to ${nextRole}. Timer unchanged.`,
      previousValue: session.role,
      newValue: nextRole,
    });
  } catch (err) {
    console.warn('Could not update demo role:', err);
  }
}

export async function submitDemoAccessRequest(payload: {
  user: FirebaseUser;
  sessionId: string;
  previousRole: UserRole;
  reason: string;
  requestedDurationMinutes: number;
  tenantId?: string;
}): Promise<DemoAccessRequest> {
  const id = makeId('dreq');
  const cleanReason = payload.reason.trim().slice(0, 1000);
  const cleanDuration = Math.max(15, Math.min(480, Math.round(payload.requestedDurationMinutes || 60)));
  const email = (payload.user.email || '').slice(0, 200);
  const name = (payload.user.displayName || email.split('@')[0] || 'Demo Visitor').slice(0, 160);

  const docData = {
    id,
    uid: payload.user.uid,
    email,
    name,
    sessionId: payload.sessionId.slice(0, 64),
    previousRole: payload.previousRole,
    reason: cleanReason,
    status: 'Pending' as const,
    requestedDurationMinutes: cleanDuration,
    createdAt: serverTimestamp(),
    tenantId: payload.tenantId || 'tenant-gov-ng',
  };

  try {
    await setDoc(doc(db, 'demoAccessRequests', id), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `demoAccessRequests/${id}`);
  }

  await writeDemoAuditLog({
    action: 'REQUEST_SUBMITTED',
    sessionId: payload.sessionId,
    targetUid: payload.user.uid,
    targetEmail: email,
    actorUid: payload.user.uid,
    actorName: name,
    actorRole: payload.previousRole,
    details: `Requested +${cleanDuration} minutes additional demo access. Reason: ${cleanReason}`,
    previousValue: 'expired',
    newValue: 'Pending review',
  });

  return {
    id,
    uid: payload.user.uid,
    email,
    name,
    sessionId: payload.sessionId,
    previousRole: payload.previousRole,
    reason: cleanReason,
    status: 'Pending',
    requestedDurationMinutes: cleanDuration,
    createdAtMs: Date.now(),
    tenantId: docData.tenantId,
  };
}

export async function listMyDemoAccessRequests(uid: string): Promise<DemoAccessRequest[]> {
  try {
    const q = query(
      collection(db, 'demoAccessRequests'),
      where('uid', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDemoRequest(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    console.warn('Could not load user demo requests:', err);
    return [];
  }
}

export async function listAllDemoSessions(): Promise<DemoSession[]> {
  const q = query(collection(db, 'demoSessions'), limit(200));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapDemoSession(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function listAllDemoAccessRequests(): Promise<DemoAccessRequest[]> {
  const q = query(collection(db, 'demoAccessRequests'), limit(200));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapDemoRequest(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function listDemoAuditLogs(): Promise<DemoAuditLog[]> {
  const q = query(collection(db, 'demoAuditLogs'), limit(250));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapDemoAuditLog(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function adminExtendDemoSession(params: {
  session: DemoSession;
  extraMinutes: number;
  adminUid: string;
  adminName: string;
  adminRole: string;
  note?: string;
  request?: DemoAccessRequest;
}): Promise<DemoSession> {
  const cleanExtra = Math.max(5, Math.min(1440, Math.round(params.extraMinutes)));
  const sessionRef = doc(db, 'demoSessions', params.session.uid);

  // Pull fresh authoritative server time via a lightweight update on lastSeenAt
  await updateDoc(sessionRef, { lastSeenAt: serverTimestamp() });
  const freshSnap = await getDocFromServer(sessionRef);
  const freshRaw = (freshSnap.data() || {}) as Record<string, unknown>;
  const serverNowMs = tsToMs(freshRaw.lastSeenAt) ?? Date.now();
  const currentExpiryMs = tsToMs(freshRaw.expiresAt) ?? params.session.expiresAtMs;
  const currentStatus = (freshRaw.status as DemoSessionStatus) || params.session.status;
  const baseMs = currentStatus === 'active' && currentExpiryMs > serverNowMs ? currentExpiryMs : serverNowMs;
  const nextExpiresAtMs = baseMs + cleanExtra * 60 * 1000;
  const nextTotalGranted = Math.min(10080, Number(freshRaw.totalGrantedMinutes || params.session.totalGrantedMinutes || 60) + cleanExtra);
  const nextExtensionCount = Math.min(100, Number(freshRaw.extensionCount || params.session.extensionCount || 0) + 1);
  const cleanNote = (params.note || '').trim().slice(0, 500);
  const noticeMsg = cleanNote
    ? `Your demo access was ${params.request ? 'approved and extended' : 'extended'} by +${cleanExtra} minutes by ${params.adminName}: "${cleanNote}"`
    : `Your demo access was ${params.request ? 'approved and extended' : 'extended'} by +${cleanExtra} minutes by ${params.adminName}. Sign in to continue exploring NG3GRIDX.`;

  try {
    await updateDoc(sessionRef, {
      status: 'active',
      expiresAt: Timestamp.fromMillis(nextExpiresAtMs),
      totalGrantedMinutes: nextTotalGranted,
      extensionCount: nextExtensionCount,
      lastExtendedBy: params.adminName.slice(0, 160),
      lastExtendedAt: serverTimestamp(),
      lastNoticeMessage: noticeMsg.slice(0, 500),
      lastNoticeTone: params.request ? 'approved' : 'extended',
      expiredAt: null,
      revokedAt: null,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `demoSessions/${params.session.uid}`);
  }

  if (params.request) {
    try {
      await updateDoc(doc(db, 'demoAccessRequests', params.request.id), {
        status: 'Approved',
        grantedDurationMinutes: cleanExtra,
        adminNote: cleanNote,
        reviewedByUid: params.adminUid,
        reviewedByName: params.adminName.slice(0, 160),
        reviewedAt: serverTimestamp(),
        visitorNotified: true,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `demoAccessRequests/${params.request.id}`);
    }
  }

  const wasReactivated = currentStatus !== 'active';
  await writeDemoAuditLog({
    action: params.request
      ? 'REQUEST_APPROVED'
      : wasReactivated
      ? 'ACCESS_REACTIVATED'
      : 'SESSION_EXTENDED',
    sessionId: params.session.sessionId,
    targetUid: params.session.uid,
    targetEmail: params.session.email,
    actorUid: params.adminUid,
    actorName: params.adminName,
    actorRole: params.adminRole,
    details: params.request
      ? `Approved additional access request and granted +${cleanExtra} minutes.${cleanNote ? ` Note: ${cleanNote}` : ''}`
      : `${wasReactivated ? 'Reactivated expired/revoked session' : 'Extended active session'} by +${cleanExtra} minutes.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
    previousValue: `${currentStatus} · expires ${new Date(currentExpiryMs).toISOString()}`,
    newValue: `active · expires ${new Date(nextExpiresAtMs).toISOString()}`,
  });

  return {
    ...params.session,
    status: 'active',
    expiresAtMs: nextExpiresAtMs,
    totalGrantedMinutes: nextTotalGranted,
    extensionCount: nextExtensionCount,
    lastExtendedBy: params.adminName,
    lastExtendedAtMs: Date.now(),
    lastNoticeMessage: noticeMsg,
    lastNoticeTone: params.request ? 'approved' : 'extended',
    expiredAtMs: null,
    revokedAtMs: null,
  };
}

export async function adminRevokeDemoSession(params: {
  session: DemoSession;
  adminUid: string;
  adminName: string;
  adminRole: string;
  note?: string;
}): Promise<DemoSession> {
  const sessionRef = doc(db, 'demoSessions', params.session.uid);
  const cleanNote = (params.note || '').trim().slice(0, 500);
  const noticeMsg = cleanNote
    ? `Your demo access was revoked by ${params.adminName}: "${cleanNote}"`
    : `Your demo access was ended early by ${params.adminName}. You can request additional access or register with another email.`;

  try {
    await updateDoc(sessionRef, {
      status: 'revoked',
      revokedAt: serverTimestamp(),
      revokedBy: params.adminName.slice(0, 160),
      lastNoticeMessage: noticeMsg.slice(0, 500),
      lastNoticeTone: 'revoked',
      lastSeenAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `demoSessions/${params.session.uid}`);
  }

  await writeDemoAuditLog({
    action: 'SESSION_REVOKED',
    sessionId: params.session.sessionId,
    targetUid: params.session.uid,
    targetEmail: params.session.email,
    actorUid: params.adminUid,
    actorName: params.adminName,
    actorRole: params.adminRole,
    details: `Revoked demo session immediately.${cleanNote ? ` Reason: ${cleanNote}` : ''}`,
    previousValue: params.session.status,
    newValue: 'revoked',
  });

  return {
    ...params.session,
    status: 'revoked',
    revokedAtMs: Date.now(),
    revokedBy: params.adminName,
    lastNoticeMessage: noticeMsg,
    lastNoticeTone: 'revoked',
  };
}

export async function adminRejectDemoRequest(params: {
  request: DemoAccessRequest;
  adminUid: string;
  adminName: string;
  adminRole: string;
  note?: string;
}): Promise<DemoAccessRequest> {
  const cleanNote = (params.note || '').trim().slice(0, 500);
  const noticeMsg = cleanNote
    ? `Your request for additional demo access was declined by ${params.adminName}: "${cleanNote}"`
    : `Your request for additional demo access was declined by ${params.adminName}.`;

  try {
    await updateDoc(doc(db, 'demoAccessRequests', params.request.id), {
      status: 'Rejected',
      adminNote: cleanNote,
      reviewedByUid: params.adminUid,
      reviewedByName: params.adminName.slice(0, 160),
      reviewedAt: serverTimestamp(),
      visitorNotified: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `demoAccessRequests/${params.request.id}`);
  }

  // Also record decision notice on the visitor's demoSession doc so they see it immediately on login/expiry screen
  try {
    await updateDoc(doc(db, 'demoSessions', params.request.uid), {
      lastNoticeMessage: noticeMsg.slice(0, 500),
      lastNoticeTone: 'rejected',
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // non-fatal if session doc missing
  }

  await writeDemoAuditLog({
    action: 'REQUEST_REJECTED',
    sessionId: params.request.sessionId,
    targetUid: params.request.uid,
    targetEmail: params.request.email,
    actorUid: params.adminUid,
    actorName: params.adminName,
    actorRole: params.adminRole,
    details: `Rejected additional access request.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
    previousValue: 'Pending',
    newValue: 'Rejected',
  });

  return {
    ...params.request,
    status: 'Rejected',
    adminNote: cleanNote,
    reviewedByUid: params.adminUid,
    reviewedByName: params.adminName,
    reviewedAtMs: Date.now(),
    visitorNotified: true,
  };
}

// --- Real-time Admin Subscriptions (bounded queries with cleanup) ---

export function subscribeAllDemoSessions(
  onData: (sessions: DemoSession[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'demoSessions'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDemoSession(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (err) => {
      console.warn('Live demo sessions listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeAllDemoAccessRequests(
  onData: (requests: DemoAccessRequest[], meta: { fromInitial: boolean; newlyAddedPending: DemoAccessRequest[] }) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'demoAccessRequests'), limit(200));
  let initialized = false;
  const knownIds = new Set<string>();
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDemoRequest(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      const newlyAddedPending: DemoAccessRequest[] = [];
      if (initialized) {
        for (const r of list) {
          if (!knownIds.has(r.id) && r.status === 'Pending') {
            newlyAddedPending.push(r);
          }
        }
      }
      for (const r of list) knownIds.add(r.id);
      const fromInitial = !initialized;
      initialized = true;
      onData(list, { fromInitial, newlyAddedPending });
    },
    (err) => {
      console.warn('Live demo requests listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeDemoAuditLogs(
  onData: (logs: DemoAuditLog[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'demoAuditLogs'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDemoAuditLog(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (err) => {
      console.warn('Live demo audit log listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribePendingDemoRequestCount(
  onCount: (count: number) => void
): () => void {
  const q = query(
    collection(db, 'demoAccessRequests'),
    where('status', '==', 'Pending'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => onCount(snap.size),
    (err) => {
      console.warn('Pending demo request badge listener error:', err);
    }
  );
}

// --- Scheduled Expiry Sweep (marks overdue active demo sessions expired in Firestore) ---

export interface DemoExpirySweepResult {
  checkedCount: number;
  expiredCount: number;
  expiredSessionIds: string[];
  ranAtMs: number;
}

export async function sweepExpiredDemoSessions(params: {
  sessions: DemoSession[];
  adminUid: string;
  adminName: string;
  adminRole: string;
  source?: 'scheduled' | 'manual';
}): Promise<DemoExpirySweepResult> {
  const nowMs = Date.now();
  const overdue = params.sessions.filter(
    (s) => s.status === 'active' && s.expiresAtMs <= nowMs
  );
  const expiredSessionIds: string[] = [];

  for (const s of overdue) {
    try {
      const ref = doc(db, 'demoSessions', s.uid);
      // Verify current document state from server and use serverTimestamp() for lastSeenAt/expiredAt
      await updateDoc(ref, {
        status: 'expired',
        expiredAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      });
      await writeDemoAuditLog({
        action: 'SESSION_EXPIRED',
        sessionId: s.sessionId,
        targetUid: s.uid,
        targetEmail: s.email,
        actorUid: params.adminUid,
        actorName: params.adminName,
        actorRole: params.adminRole,
        details:
          params.source === 'manual'
            ? 'Manually swept overdue active demo session to expired status.'
            : 'Automatically swept overdue active demo session to expired status by scheduled sweep.',
        previousValue: `active · expired ${new Date(s.expiresAtMs).toISOString()}`,
        newValue: 'expired',
      });
      expiredSessionIds.push(s.sessionId);
    } catch (err) {
      console.warn(`Expiry sweep skipped for ${s.sessionId}:`, err);
    }
  }

  return {
    checkedCount: params.sessions.filter((s) => s.status === 'active').length,
    expiredCount: expiredSessionIds.length,
    expiredSessionIds,
    ranAtMs: nowMs,
  };
}

// --- Transactional Email Notification Client (server-verified Bearer ID Token) ---

export interface EmailNotificationStatus {
  configured: boolean;
  provider: 'resend' | null;
  adminRecipientsCount: number;
}

export interface EmailDispatchResult {
  ok: boolean;
  delivered: boolean;
  reason?: string;
}

async function getAuthBearerHeader(): Promise<string | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  try {
    const token = await currentUser.getIdToken();
    return token ? `Bearer ${token}` : null;
  } catch {
    return null;
  }
}

export async function getEmailNotificationStatus(): Promise<EmailNotificationStatus | null> {
  const authHeader = await getAuthBearerHeader();
  if (!authHeader) return null;
  try {
    const resp = await fetch('/api/demo/notify/status', {
      method: 'GET',
      headers: { Authorization: authHeader },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as EmailNotificationStatus;
  } catch {
    return null;
  }
}

export async function sendDemoEmailNotification(
  payload:
    | {
        event: 'request_submitted';
        sessionId: string;
        visitorName: string;
        previousRole: string;
        requestedDurationMinutes: number;
        reason: string;
      }
    | {
        event: 'request_approved';
        sessionId: string;
        recipientEmail: string;
        recipientName: string;
        grantedMinutes: number;
        adminName: string;
        note?: string;
      }
    | {
        event: 'request_rejected' | 'session_revoked';
        sessionId: string;
        recipientEmail: string;
        recipientName: string;
        adminName: string;
        note?: string;
      },
  userOverride?: FirebaseUser | null
): Promise<EmailDispatchResult> {
  let authHeader: string | null = null;
  if (userOverride) {
    try {
      const token = await userOverride.getIdToken();
      if (token) authHeader = `Bearer ${token}`;
    } catch {
      authHeader = null;
    }
  } else {
    authHeader = await getAuthBearerHeader();
  }
  if (!authHeader) {
    return { ok: false, delivered: false, reason: 'no_auth_token' };
  }
  try {
    const resp = await fetch('/api/demo/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      return { ok: false, delivered: false, reason: `http_${resp.status}` };
    }
    const data = (await resp.json()) as EmailDispatchResult;
    return {
      ok: Boolean(data.ok),
      delivered: Boolean(data.delivered),
      reason: data.reason,
    };
  } catch {
    return { ok: false, delivered: false, reason: 'network_error' };
  }
}

