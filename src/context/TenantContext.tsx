import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { Tenant } from '../types';
import { getSectorTerms, type SectorTerms } from '../config/tenantTerminology';

export const GOV_TENANT_ID = 'tenant-gov-ng';
export const PRIV_TENANT_ID = 'tenant-priv-ng';
export const APEX_TENANT_ID = 'tenant-apex-civil';
export const MERIDIAN_TENANT_ID = 'tenant-meridian-eng';

export const DEFAULT_TENANTS: Tenant[] = [
  {
    id: GOV_TENANT_ID,
    name: 'Federal Infrastructure Authority',
    shortName: 'FGN-INFRA',
    code: 'GOV-NG',
    sectorType: 'GOVERNMENT',
    organizationType: 'Federal / State Government',
    plan: 'Government',
    status: 'Active',
    state: 'FCT Abuja',
    primaryContactName: 'Engr. Babatunde Adewale',
    primaryContactEmail: 'pmo@fgn-infra.gov.ng',
    maxUsers: 250,
    maxProjects: 100,
    accentColor: '#0f766e',
    billingCycle: 'Annual',
    currentPeriodEnd: '2027-06-30',
    billingEmail: 'accounts@fgn-infra.gov.ng',
    autoRenew: true,
    description: 'Public-sector highways, bridges, hospitals, schools, and municipal water projects.',
    defaultMapCenter: { longitude: 8.6753, latitude: 9.082, zoom: 5.4 },
    isDemo: true,
  },
  {
    id: PRIV_TENANT_ID,
    name: 'Crestline Developments Ltd',
    shortName: 'CRESTLINE',
    code: 'CLD-NG',
    sectorType: 'PRIVATE',
    organizationType: 'Real Estate Developer',
    plan: 'Enterprise',
    status: 'Active',
    state: 'Lagos',
    primaryContactName: 'Arc. Tunde Bakare',
    primaryContactEmail: 'delivery@crestline.ng',
    maxUsers: 120,
    maxProjects: 60,
    accentColor: '#b45309',
    billingCycle: 'Annual',
    currentPeriodEnd: '2027-03-15',
    billingEmail: 'finance@crestline.ng',
    autoRenew: true,
    description: 'Private commercial towers, gated residential estates, and mixed-use urban hubs.',
    defaultMapCenter: { longitude: 5.2, latitude: 7.75, zoom: 6.1 },
    isDemo: true,
  },
  {
    id: APEX_TENANT_ID,
    name: 'Apex Civil & Roads Construction',
    shortName: 'APEX CIVIL',
    code: 'APX-NG',
    sectorType: 'PRIVATE',
    organizationType: 'Construction Company',
    plan: 'Growth',
    status: 'Active',
    state: 'Kano',
    primaryContactName: 'Engr. Yusuf Danjuma',
    primaryContactEmail: 'ops@apexcivil.com.ng',
    maxUsers: 50,
    maxProjects: 25,
    accentColor: '#0369a1',
    billingCycle: 'Monthly',
    currentPeriodEnd: '2027-01-14',
    billingEmail: 'billing@apexcivil.com.ng',
    autoRenew: true,
    description: 'Heavy civil contractor delivering regional arterial roads, industrial yards, and concrete culverts.',
    defaultMapCenter: { longitude: 8.52, latitude: 11.4, zoom: 6.8 },
    isDemo: true,
  },
  {
    id: MERIDIAN_TENANT_ID,
    name: 'Meridian Engineering Partners',
    shortName: 'MERIDIAN',
    code: 'MEP-NG',
    sectorType: 'PRIVATE',
    organizationType: 'Engineering Consultancy',
    plan: 'Trial',
    status: 'Trial',
    state: 'Rivers',
    primaryContactName: 'QS Nneka Okafor',
    primaryContactEmail: 'advisory@meridianpartners.ng',
    maxUsers: 15,
    maxProjects: 8,
    accentColor: '#475569',
    billingCycle: 'Monthly',
    trialEndsAt: '2027-01-11',
    billingEmail: 'advisory@meridianpartners.ng',
    autoRenew: false,
    description: 'Independent supervising engineers and quantity surveyors overseeing QA/QC and valuations.',
    defaultMapCenter: { longitude: 7.0498, latitude: 4.8156, zoom: 9.2 },
    isDemo: true,
  },
];

const STORAGE_ACTIVE_TENANT = 'nxir360_active_tenant_id';
const STORAGE_CUSTOM_TENANTS = 'nxir360_custom_tenants_v1';

interface TenantContextValue {
  tenants: Tenant[];
  activeTenantId: string;
  activeTenant: Tenant;
  terms: SectorTerms;
  isPrivate: boolean;
  isGovernment: boolean;
  setActiveTenantId: (tenantId: string) => void;
  registerTenants: (incoming: Tenant[]) => void;
  upsertTenantLocal: (tenant: Tenant) => void;
  removeTenantLocal: (tenantId: string) => void;
}

const TenantContext = createContext<TenantContextValue | null>(null);

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used inside TenantProvider');
  return ctx;
}

function loadInitialTenants(): Tenant[] {
  const map = new Map<string, Tenant>();
  for (const t of DEFAULT_TENANTS) map.set(t.id, t);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_TENANTS);
      if (raw) {
        const parsed = JSON.parse(raw) as Tenant[];
        if (Array.isArray(parsed)) {
          for (const t of parsed) {
            if (t && t.id && t.name) map.set(t.id, t);
          }
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }
  return Array.from(map.values());
}

function persistTenantsCache(list: Tenant[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_CUSTOM_TENANTS, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const [tenants, setTenants] = useState<Tenant[]>(() => loadInitialTenants());
  const [activeTenantId, setActiveTenantIdState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_ACTIVE_TENANT);
      if (saved && saved.trim()) return saved.trim();
    }
    return GOV_TENANT_ID;
  });

  const setActiveTenantId = useCallback((tenantId: string) => {
    setActiveTenantIdState(tenantId);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_ACTIVE_TENANT, tenantId);
    }
  }, []);

  const registerTenants = useCallback((incoming: Tenant[]) => {
    if (!incoming.length) return;
    setTenants((prev) => {
      const map = new Map<string, Tenant>();
      for (const t of DEFAULT_TENANTS) map.set(t.id, t);
      for (const t of prev) map.set(t.id, t);
      for (const t of incoming) {
        if (t && t.id && t.name) {
          const prevEntry = map.get(t.id);
          map.set(t.id, prevEntry ? { ...prevEntry, ...t } : t);
        }
      }
      const next = Array.from(map.values());
      persistTenantsCache(next);
      return next;
    });
  }, []);

  const upsertTenantLocal = useCallback((tenant: Tenant) => {
    setTenants((prev) => {
      const map = new Map<string, Tenant>();
      for (const t of prev) map.set(t.id, t);
      map.set(tenant.id, tenant);
      const next = Array.from(map.values());
      persistTenantsCache(next);
      return next;
    });
  }, []);

  const removeTenantLocal = useCallback((tenantId: string) => {
    setTenants((prev) => {
      const next = prev.filter((t) => t.id !== tenantId);
      persistTenantsCache(next);
      return next;
    });
    setActiveTenantIdState((curr) => (curr === tenantId ? GOV_TENANT_ID : curr));
  }, []);

  const activeTenant = useMemo(() => {
    return tenants.find((t) => t.id === activeTenantId) || tenants[0] || DEFAULT_TENANTS[0];
  }, [tenants, activeTenantId]);

  const terms = useMemo(() => getSectorTerms(activeTenant.sectorType), [activeTenant.sectorType]);

  const value = useMemo<TenantContextValue>(
    () => ({
      tenants,
      activeTenantId: activeTenant.id,
      activeTenant,
      terms,
      isPrivate: activeTenant.sectorType === 'PRIVATE',
      isGovernment: activeTenant.sectorType === 'GOVERNMENT',
      setActiveTenantId,
      registerTenants,
      upsertTenantLocal,
      removeTenantLocal,
    }),
    [
      tenants,
      activeTenant,
      terms,
      setActiveTenantId,
      registerTenants,
      upsertTenantLocal,
      removeTenantLocal,
    ]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}
