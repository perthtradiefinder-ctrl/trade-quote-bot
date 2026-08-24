import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/AuthProvider";

export type BusinessMembership = {
  businessId: string;
  displayName: string;
  role: string;
};

type BusinessContextValue = {
  memberships: BusinessMembership[];
  business: BusinessMembership | null;
  loading: boolean;
  error: string | null;
  selectBusiness: (businessId: string) => void;
  refresh: () => Promise<void>;
};

const BusinessContext = createContext<BusinessContextValue | null>(null);
const STORAGE_KEY = "quickquote.activeBusinessId.v1";

export function BusinessProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const [memberships, setMemberships] = useState<BusinessMembership[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    if (!user) {
      setMemberships([]);
      setActiveBusinessId(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data: memberRows, error: memberError } = await supabase
        .from("business_members")
        .select("business_id, member_role, status")
        .eq("user_id", user.id)
        .eq("status", "active");
      if (memberError) throw memberError;

      const ids = (memberRows ?? []).map((row) => row.business_id as string);
      if (ids.length === 0) {
        setMemberships([]);
        setActiveBusinessId(null);
        return;
      }

      const { data: businessRows, error: businessError } = await supabase
        .from("businesses")
        .select("id, display_name, status")
        .in("id", ids)
        .eq("status", "active");
      if (businessError) throw businessError;

      const businessById = new Map(
        (businessRows ?? []).map((row) => [row.id as string, row.display_name as string])
      );
      const nextMemberships = (memberRows ?? [])
        .filter((row) => businessById.has(row.business_id as string))
        .map((row) => ({
          businessId: row.business_id as string,
          displayName: businessById.get(row.business_id as string) ?? "Business",
          role: row.member_role as string,
        }));

      setMemberships(nextMemberships);
      const stored = window.localStorage.getItem(STORAGE_KEY);
      const preferred = nextMemberships.find((item) => item.businessId === stored)?.businessId
        ?? nextMemberships[0]?.businessId
        ?? null;
      setActiveBusinessId(preferred);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load business access");
      setMemberships([]);
      setActiveBusinessId(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [user?.id]);

  const value = useMemo<BusinessContextValue>(() => ({
    memberships,
    business: memberships.find((item) => item.businessId === activeBusinessId) ?? null,
    loading,
    error,
    selectBusiness(businessId) {
      if (!memberships.some((item) => item.businessId === businessId)) return;
      window.localStorage.setItem(STORAGE_KEY, businessId);
      setActiveBusinessId(businessId);
    },
    refresh,
  }), [memberships, activeBusinessId, loading, error]);

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
}

export function useBusiness(): BusinessContextValue {
  const value = useContext(BusinessContext);
  if (!value) throw new Error("useBusiness must be used inside BusinessProvider");
  return value;
}
