import { useQuery } from "@tanstack/react-query";

export type Scope = "global" | "team" | "owner";

export interface FlattenedPolicy {
  role: { key: string; label: string };
  actions: Record<string, Record<string, Scope>>;
  fields: Record<string, string[]>;
}

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  sales_manager: "Sales Manager",
  sales_representative: "Sales Rep",
  finance: "Finance",
};

export function usePermissions() {
  const q = useQuery<FlattenedPolicy>({
    queryKey: ["/api/auth/permissions"],
    staleTime: 5 * 60 * 1000,
  });
  return q;
}

export function useCan() {
  const { data, isLoading, isError } = usePermissions();

  const can = (module: string, action: string): boolean => {
    if (!data) return false;
    return Boolean(data.actions[module]?.[action]);
  };

  const scope = (module: string, action: string): Scope | null => {
    return (data?.actions[module]?.[action] as Scope) ?? null;
  };

  const canViewField = (module: string, field: string): boolean => {
    if (!data) return false;
    return data.fields[module]?.includes(field) ?? false;
  };

  return {
    policy: data,
    role: data?.role,
    isLoading,
    isError,
    can,
    scope,
    canViewField,
  };
}
