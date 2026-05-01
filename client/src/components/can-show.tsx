import { type ReactNode } from "react";
import { useCan } from "@/hooks/use-can";

interface CanShowProps {
  module: string;
  action: string;
  field?: string;
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Conditionally render children iff the current user is granted the given
 * (module, action) — and, if `field` is set, also has FLS view access on it.
 * Renders `fallback` (or null) otherwise.
 */
export function CanShow({ module, action, field, fallback = null, children }: CanShowProps) {
  const { can, canViewField, isLoading } = useCan();
  if (isLoading) return null;
  if (!can(module, action)) return <>{fallback}</>;
  if (field && !canViewField(module, field)) return <>{fallback}</>;
  return <>{children}</>;
}
