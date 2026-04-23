import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Plus, Search, Calculator, Trash2, ExternalLink, Copy, Check } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Estimate } from "@shared/schema";

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600",
  sent: "bg-blue-100 text-blue-700",
  accepted: "bg-emerald-100 text-emerald-700",
  expired: "bg-red-100 text-red-700",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft", sent: "Sent", accepted: "Accepted", expired: "Expired",
};

function EstimateStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_COLORS[status] || STATUS_COLORS.draft}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export default function EstimatesPage() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const { data: estimates, isLoading } = useQuery<Estimate[]>({ queryKey: ["/api/estimates"] });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/estimates/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/estimates"] });
      toast({ title: "Estimate deleted" });
    },
  });

  const copyPublicLink = (est: Estimate) => {
    const link = `${window.location.origin}/estimate/${est.publicId}`;
    navigator.clipboard.writeText(link);
    setCopiedId(est.id);
    setTimeout(() => setCopiedId(null), 2000);
    toast({ title: "Link copied to clipboard" });
  };

  const filtered = (estimates || []).filter(e =>
    e.clientName.toLowerCase().includes(search.toLowerCase()) ||
    e.title.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-estimates-title">Estimates</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Quick price estimates for your clients</p>
        </div>
        <Link href="/estimates/new">
          <Button size="sm" className="gap-1.5" data-testid="button-new-estimate">
            <Plus className="w-4 h-4" />
            New Estimate
          </Button>
        </Link>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search by client or title..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
          data-testid="input-search-estimates"
        />
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Calculator className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="font-medium mb-1">No estimates yet</p>
            <p className="text-sm text-muted-foreground mb-4">Create a quick estimate to send to your client</p>
            <Link href="/estimates/new">
              <Button size="sm" className="gap-1.5">
                <Plus className="w-4 h-4" /> Create Estimate
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map(est => (
            <Card key={est.id} className="hover-elevate cursor-pointer" data-testid={`card-estimate-${est.id}`}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <Link href={`/estimates/${est.id}`} className="flex-1 min-w-0">
                    <div className="min-w-0">
                      <p className="font-semibold truncate" data-testid={`text-estimate-title-${est.id}`}>{est.title}</p>
                      <p className="text-sm text-muted-foreground mt-0.5">{est.clientName}</p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <EstimateStatusBadge status={est.status} />
                        <span className="text-xs text-muted-foreground">{new Date(est.createdAt).toLocaleDateString()}{(est as any).createdByName ? ` · ${(est as any).createdByName}` : ""}</span>
                        {est.validUntil && (
                          <span className="text-xs text-muted-foreground">Valid until {new Date(est.validUntil).toLocaleDateString()}</span>
                        )}
                      </div>
                    </div>
                  </Link>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="font-bold text-sm tabular-nums" data-testid={`text-estimate-total-${est.id}`}>
                      {Number(est.total).toLocaleString()} {est.currency}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => copyPublicLink(est)}
                      title="Copy public link"
                      data-testid={`button-copy-link-${est.id}`}
                    >
                      {copiedId === est.id ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" data-testid={`button-delete-estimate-${est.id}`}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete estimate?</AlertDialogTitle>
                          <AlertDialogDescription>This will permanently delete the estimate for {est.clientName}.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => deleteMutation.mutate(est.id)}>
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
