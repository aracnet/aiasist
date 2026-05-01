import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Lock, Check, X, ShieldCheck } from "lucide-react";
import type { FlattenedPolicy, Scope } from "@/hooks/use-can";
import { ROLE_LABELS } from "@/hooks/use-can";

const ROLE_KEYS = ["super_admin", "sales_manager", "sales_representative", "finance"] as const;
type RoleKey = typeof ROLE_KEYS[number];

const MODULES = ["deals", "invoices", "customers", "products", "finance", "pipeline"] as const;
const ACTIONS = ["view", "create", "edit", "delete", "export"] as const;
const COST_FIELDS = ["unit_cost", "landing_cost", "gross_margin", "profit"] as const;

function ScopeBadge({ scope }: { scope: Scope | null }) {
  if (!scope) return <X className="w-4 h-4 text-muted-foreground" data-testid="scope-none" />;
  const variant = scope === "global" ? "default" : scope === "team" ? "secondary" : "outline";
  return (
    <Badge variant={variant} className="text-[10px] uppercase" data-testid={`scope-${scope}`}>
      {scope}
    </Badge>
  );
}

function PolicyMatrix({ policy }: { policy: FlattenedPolicy }) {
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold mb-2">Module × Action × Scope</h4>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted">
              <tr>
                <th className="text-left p-2 font-medium">Module</th>
                {ACTIONS.map((a) => (
                  <th key={a} className="p-2 font-medium capitalize">{a}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MODULES.map((m) => (
                <tr key={m} className="border-t">
                  <td className="p-2 font-medium capitalize">{m}</td>
                  {ACTIONS.map((a) => (
                    <td key={a} className="p-2 text-center">
                      <ScopeBadge scope={(policy.actions[m]?.[a] as Scope | undefined) ?? null} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h4 className="text-sm font-semibold mb-2">Field-Level Security (deals)</h4>
        <div className="flex flex-wrap gap-2">
          {COST_FIELDS.map((f) => {
            const granted = policy.fields["deals"]?.includes(f) ?? false;
            return (
              <div
                key={f}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs ${
                  granted ? "border-emerald-500/40 bg-emerald-500/5" : "border-border bg-muted/40 text-muted-foreground"
                }`}
                data-testid={`fls-${f}`}
              >
                {granted ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Lock className="w-3.5 h-3.5" />}
                <span className="font-mono">{f}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RolePolicyCard({ role }: { role: RoleKey }) {
  const { data, isLoading, isError } = useQuery<FlattenedPolicy>({
    queryKey: ["/api/demo/role-policy", role],
    queryFn: async () => {
      const res = await fetch(`/api/demo/role-policy?role=${role}`);
      if (!res.ok) throw new Error("Failed to load policy");
      return res.json();
    },
  });

  return (
    <Card data-testid={`card-role-${role}`}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">{ROLE_LABELS[role]}</CardTitle>
          <Badge variant="outline" className="font-mono text-[10px]">{role}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading && <Skeleton className="h-40 w-full" />}
        {isError && <p className="text-sm text-destructive">Failed to load.</p>}
        {data && <PolicyMatrix policy={data} />}
      </CardContent>
    </Card>
  );
}

export default function RbacDemoPage() {
  const [activeRole, setActiveRole] = useState<RoleKey>("super_admin");

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <ShieldCheck className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold">RBAC + FLS Demo</h1>
        </div>
        <p className="text-muted-foreground text-sm">
          Inspect the dynamic permission matrix for each role in your company. Field-Level Security masks
          cost-sensitive values on the wire — sales reps and unauthorised roles never receive them.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Side-by-side roles</CardTitle>
          <CardDescription>Compare the policy of all four canonical roles.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ROLE_KEYS.map((r) => (
              <RolePolicyCard key={r} role={r} />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Impersonate a role</CardTitle>
          <CardDescription>
            Preview what a deal payload looks like through each role's lens (server applies FLS).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={activeRole} onValueChange={(v) => setActiveRole(v as RoleKey)}>
            <TabsList>
              {ROLE_KEYS.map((r) => (
                <TabsTrigger key={r} value={r} data-testid={`tab-role-${r}`}>
                  {ROLE_LABELS[r]}
                </TabsTrigger>
              ))}
            </TabsList>
            {ROLE_KEYS.map((r) => (
              <TabsContent key={r} value={r}>
                <ImpersonationPreview role={r} />
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

interface DemoDeal {
  id: number;
  docNumber: string | null;
  clientName: string;
  total: string;
  unitCost: number | null;
  landingCost: number | null;
  grossMargin: number | null;
  profit: number | null;
  items: Array<{ description: string; quantity: number; unitPrice: number; unitCost: number | null }>;
}

function ImpersonationPreview({ role }: { role: RoleKey }) {
  const { data, isLoading } = useQuery<DemoDeal>({
    queryKey: ["/api/demo/sample-deal", role],
    queryFn: async () => {
      const res = await fetch(`/api/demo/sample-deal?role=${role}`);
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
  });

  if (isLoading || !data) return <Skeleton className="h-48 w-full" />;

  const fields: Array<[string, number | null, string]> = [
    ["Unit cost", data.unitCost, "unit_cost"],
    ["Landing cost", data.landingCost, "landing_cost"],
    ["Gross margin", data.grossMargin, "gross_margin"],
    ["Profit", data.profit, "profit"],
  ];

  return (
    <div className="space-y-3 mt-4">
      <div className="rounded-md border p-4 bg-muted/30">
        <div className="flex items-center justify-between mb-2">
          <span className="font-semibold">{data.docNumber ?? `Deal #${data.id}`}</span>
          <span className="text-sm text-muted-foreground">{data.clientName}</span>
        </div>
        <div className="text-2xl font-bold mb-3">${data.total}</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {fields.map(([label, val, key]) => (
            <div key={key} className="rounded border bg-background p-2 text-xs">
              <div className="text-muted-foreground mb-0.5">{label}</div>
              {val == null ? (
                <div className="flex items-center gap-1 text-muted-foreground" data-testid={`mask-${key}`}>
                  <Lock className="w-3 h-3" />
                  <span>masked</span>
                </div>
              ) : (
                <div className="font-mono" data-testid={`val-${key}`}>${val.toFixed(2)}</div>
              )}
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Padlocks indicate fields the server stripped before sending. Inspect the network tab to confirm
        the JSON payload itself contains <code className="font-mono">null</code>.
      </p>
    </div>
  );
}
