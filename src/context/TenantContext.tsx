import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { Tenant } from '../types';
import { getSectorTerms, type SectorTerms } from '../config/tenantTerminology';

export const GOV_TENANT_ID = 'tenant-gov-ng';
export const PRIV_TENANT_ID = 'tenant-priv-ng';

export const DEFAULT_TENANTS: Tenant[] = [
  {
    id: GOV_TENANT_ID,
    name: 'Federal Infrastructure Authority',
    shortName: 'FGN-INFRA',
    code: 'GOV-NG',
    sectorType: 'GOVERNMENT',
    description: 'Public-sector highways, bridges, hospitals, schools, and municipal water projects.',
    defaultMapCenter: { longitude: 8.6753, latitude: 9.082, zoom: 5.4 },
    isDemo: true,
  },
  {
    id: PRIV_TENANT_ID,
    name: 'Crestline Developments Ltd',
    shortName: 'CRESTLINE',
    code: 'PRIV-NG',
    sectorType: 'PRIVATE',
    description: 'Private commercial towers, gated residential estates, and mixed-use urban hubs.',
    defaultMapCenter: { longitude: 5.2, latitude: 7.75, zoom: 6.1 },
    isDemo: true,
  },
];

const STORAGE_ACTIVE_TENANT = 'nxir360_active_tenant_id';

interface TenantContextValue {
  tenants: Tenant[];
  activeTenantId: string;
  activeTenant: Tenant;
  terms: SectorTerms;
  isPrivate: boolean;
  isGovernment: boolean;
  setActiveTenantId: (tenantId: string) => void;
  registerTenants: (incoming: Tenant[]) => void;
}

const TenantContext = createContext<TenantContextValue | null>(null);

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used inside TenantProvider');
  return ctx;
}

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const [tenants, setTenants] = useState<Tenant[]>(DEFAULT_TENANTS);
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
        if (t && t.id && t.name) map.set(t.id, t);
      }
      return Array.from(map.values());
    });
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
    }),
    [tenants, activeTenant, terms, setActiveTenantId, registerTenants]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}
