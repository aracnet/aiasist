import { useState } from "react";
import { useRoute, useLocation, Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { ArrowLeft, Edit, Trash2, Copy, Check, ExternalLink, Calculator, FileText } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Estimate, EstimateItem } from "@shared/schema";

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600",
  sent: "bg-blue-100 text-blue-700",
  accepted: "bg-emerald-100 text-emerald-700",
  expired: "bg-red-100 text-red-700",
};
const STATUS_LABELS: Record<string, string> = { draft: "Draft", sent: "Sent", accepted: "Accepted", expired: "Expired" };
const STATUSES = ["draft", "sent", "accepted", "expired"];

export default function EstimateDetailPage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [, params] = useRoute<{ id: string }>("/estimates/:id");
  const id = parseInt(params!.id);
  const [linkCopied, setLinkCopied] = useState(false);

  const { data: estimate, isLoading } = useQuery<Estimate>({
    queryKey: ["/api/estimates", id],
    queryFn: async () => {
      const res = await fetch(`/api/estimates/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
  });

  const statusMutation = useMutation({
    mutationFn: (status: string) => apiRequest("PATCH", `/api/estimates/${id}`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/estimates", id] }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/estimates/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/estimates"] });
      navigate("/estimates");
    },
  });

  const copyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/estimate/${estimate?.publicId}`);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
    toast({ title: "Public link copied" });
  };

  if (isLoading) return <div className="p-8 flex items-center justify-center"><Skeleton className="h-12 w-48" /></div>;
  if (!estimate) return <div className="p-8 text-center text-muted-foreground">Estimate not found.</div>;

  const items = estimate.items as EstimateItem[];
  const total = items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/estimates">
          <Button variant="ghost" size="icon" data-testid="button-back-estimates">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold truncate" data-testid="text-estimate-detail-title">{estimate.title}</h1>
          <p className="text-sm text-muted-foreground">{estimate.clientName}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Select value={estimate.status} onValueChange={v => statusMutation.mutate(v)}>
            <SelectTrigger className="h-8 w-28 text-xs" data-testid="select-estimate-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map(s => <SelectItem key={s} value={s} className="text-xs">{STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={copyLink} title="Copy public link" data-testid="button-copy-public-link">
            {linkCopied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
          </Button>
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => navigate(`/quotes/new?fromEstimate=${id}`)} data-testid="button-convert-to-proforma">
            <FileText className="w-3.5 h-3.5" />
            Convert to Proforma
          </Button>
          <Link href={`/estimates/${id}/edit`}>
            <Button variant="outline" size="icon" className="h-8 w-8" data-testid="button-edit-estimate">
              <Edit className="w-4 h-4" />
            </Button>
          </Link>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="icon" className="h-8 w-8 text-destructive" data-testid="button-delete-estimate">
                <Trash2 className="w-4 h-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete estimate?</AlertDialogTitle>
                <AlertDialogDescription>This will permanently delete "{estimate.title}".</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => deleteMutation.mutate()}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm">Client Info</CardTitle></CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-3 text-sm">
          <div>
            <p className="text-muted-foreground text-xs">Client</p>
            <p className="font-medium">{estimate.clientName}</p>
          </div>
          {estimate.clientEmail && <div>
            <p className="text-muted-foreground text-xs">Email</p>
            <p className="font-medium">{estimate.clientEmail}</p>
          </div>}
          {estimate.clientPhone && <div>
            <p className="text-muted-foreground text-xs">Phone</p>
            <p className="font-medium">{estimate.clientPhone}</p>
          </div>}
          {estimate.validUntil && <div>
            <p className="text-muted-foreground text-xs">Valid Until</p>
            <p className="font-medium">{new Date(estimate.validUntil).toLocaleDateString()}</p>
          </div>}
          <div>
            <p className="text-muted-foreground text-xs">Created</p>
            <p className="font-medium">{new Date(estimate.createdAt).toLocaleDateString()}{(estimate as any).createdByName ? ` · ${(estimate as any).createdByName}` : ""}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm">Line Items</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2" data-testid="list-estimate-items">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-start justify-between gap-3 py-2.5 border-b last:border-0" data-testid={`estimate-line-${idx}`}>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{item.name || "—"}</p>
                  {item.note && <p className="text-xs text-muted-foreground mt-0.5">{item.note}</p>}
                </div>
                <div className="text-right text-sm flex-shrink-0">
                  <p className="text-muted-foreground">{item.qty} {item.unit || "×"} {Number(item.price).toLocaleString(undefined, { minimumFractionDigits: 2 })} {estimate.currency}</p>
                  <p className="font-semibold tabular-nums">{((Number(item.price) || 0) * (Number(item.qty) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })} {estimate.currency}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end pt-3">
            <div className="text-right">
              <p className="text-sm text-muted-foreground">Total</p>
              <p className="text-2xl font-bold tabular-nums" data-testid="text-detail-total">
                {total.toLocaleString(undefined, { minimumFractionDigits: 2 })} {estimate.currency}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {estimate.notes && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Notes</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{estimate.notes}</p>
          </CardContent>
        </Card>
      )}

      <div className="flex items-center gap-2 p-3 rounded-lg border bg-muted/30 text-sm">
        <ExternalLink className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        <span className="text-muted-foreground flex-1 truncate font-mono text-xs">
          {window.location.origin}/estimate/{estimate.publicId}
        </span>
        <Button size="sm" variant="outline" className="h-7 gap-1.5" onClick={copyLink} data-testid="button-copy-link-footer">
          {linkCopied ? <><Check className="w-3 h-3" /> Copied</> : <><Copy className="w-3 h-3" /> Copy Link</>}
        </Button>
      </div>
    </div>
  );
}
