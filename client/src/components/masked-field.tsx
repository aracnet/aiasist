import { Lock } from "lucide-react";
import { useCan } from "@/hooks/use-can";
import { cn } from "@/lib/utils";

interface MaskedFieldProps {
  module: string;
  field: string;
  value: string | number | null | undefined;
  className?: string;
  /** Tag the masked placeholder. Default: "—" with a lock icon. */
  placeholder?: string;
  /** Optional formatter to render the value when visible. */
  format?: (value: string | number) => string;
  /** Test id forwarded to the rendered span. */
  "data-testid"?: string;
}

/**
 * Render `value` if the user has FLS view access on (module, field), else show
 * a masked placeholder with a lock affordance. Use this instead of leaking
 * server-masked nulls into the UI as raw blanks.
 */
export function MaskedField({
  module,
  field,
  value,
  className,
  placeholder = "—",
  format,
  ...rest
}: MaskedFieldProps) {
  const { canViewField, isLoading } = useCan();
  const testId = rest["data-testid"];

  if (isLoading) {
    return <span className={cn("text-muted-foreground", className)}>…</span>;
  }

  if (!canViewField(module, field) || value === null || value === undefined) {
    return (
      <span
        className={cn("inline-flex items-center gap-1 text-muted-foreground", className)}
        title="Restricted by your role"
        data-testid={testId}
      >
        <Lock className="w-3 h-3" />
        {placeholder}
      </span>
    );
  }

  return (
    <span className={className} data-testid={testId}>
      {format ? format(value) : value}
    </span>
  );
}
