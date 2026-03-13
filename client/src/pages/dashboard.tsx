import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { FileText, Clock, CheckCircle, TrendingUp, Plus, Sparkles, AlertTriangle, Package, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Quote, Product } from "@shared/schema";

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    sent: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
    viewed: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    rejected: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  };
  const label: Record<string, string> = {
    draft: "Draft", sent: "Sent", viewed: "Viewed", approved: "Approved", rejected: "Rejected",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-all duration-200 ${styles[status] || styles.draft}`}>
      {label[status] || status}
    </span>
  );
}

const statCards = [
  { key: "total",        label: "Total Documents", icon: FileText,     bg: "bg-primary/10",       iconColor: "text-primary" },
  { key: "pending",      label: "Pending",          icon: Clock,        bg: "bg-amber-100 dark:bg-amber-900/30",  iconColor: "text-amber-600 dark:text-amber-400" },
  { key: "approved",     label: "Approved",          icon: CheckCircle,  bg: "bg-emerald-100 dark:bg-emerald-900/30", iconColor: "text-emerald-600 dark:text-emerald-400" },
  { key: "approvalRate", label: "Approval Rate",     icon: TrendingUp,   bg: "bg-violet-100 dark:bg-violet-900/30",  iconColor: "text-violet-600 dark:text-violet-400", suffix: "%" },
];

export default function Dashboard() {
  const { data, isLoading } = useQuery<{
    total: number; pending: number; approved: number; rejected: number;
    approvalRate: number; recentQuotes: Quote[]; lowStockProducts: Product[];
  }>({ queryKey: ["/api/dashboard/stats"] });

  if (isLoading) {
    return (
      <div className="p-6 md:p-8 space-y-6 max-w-4xl mx-auto">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-36" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {[1, 2, 3, 4].map(i => (
            <Card key={i} className="transition-all duration-200">
              <CardContent className="p-5">
                <div className="flex items-center gap-3 mb-3">
                  <Skeleton className="h-10 w-10 rounded-lg" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <Skeleton className="h-9 w-20" />
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="flex items-center justify-center py-12">
          <LoaderCircle className="animate-spin text-primary w-8 h-8" />
        </div>
      </div>
    );
  }

  const stats = data || { total: 0, pending: 0, approved: 0, rejected: 0, approvalRate: 0, recentQuotes: [], lowStockProducts: [] };
  const statValues: Record<string, number> = {
    total: stats.total, pending: stats.pending, approved: stats.approved, approvalRate: stats.approvalRate,
  };

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-dashboard-title">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Welcome back — here's what's happening</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Link href="/quotes/new">
            <Button size="sm" className="gap-1.5 transition-all duration-200" data-testid="button-new-quote">
              <Plus className="w-4 h-4" />
              New Document
            </Button>
          </Link>
          <Link href="/ai">
            <Button size="sm" variant="outline" className="gap-1.5 transition-all duration-200" data-testid="button-ai-assistant">
              <Sparkles className="w-4 h-4" />
              AI Assistant
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {statCards.map(({ key, label, icon: Icon, bg, iconColor, suffix }) => (
          <Card key={key} className="transition-all duration-200 hover:shadow-md border">
            <CardContent className="p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${bg}`}>
                  <Icon className={`w-5 h-5 ${iconColor}`} />
                </div>
                <span className="text-sm font-medium text-muted-foreground">{label}</span>
              </div>
              <p className="text-3xl font-bold tracking-tight" data-testid={`text-${key === "approvalRate" ? "approval-rate" : key === "total" ? "total-quotes" : key + "-quotes"}`}>
                {statValues[key]}{suffix || ""}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {stats.lowStockProducts && stats.lowStockProducts.length > 0 && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardHeader className="pb-3 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-4 h-4" />
              Low Stock Alert
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            <div className="space-y-2">
              {stats.lowStockProducts.map(product => (
                <Link key={product.id} href="/products">
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-background border border-destructive/20 cursor-pointer transition-all duration-200 hover:border-destructive/40 hover:shadow-sm" data-testid={`low-stock-item-${product.id}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Package className="w-4 h-4 text-destructive flex-shrink-0" />
                      <span className="text-sm font-medium truncate">{product.name}</span>
                    </div>
                    <span className="text-sm text-destructive font-semibold flex-shrink-0">{product.stockQuantity} / {product.minStockQuantity}</span>
                  </div>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold tracking-tight">Recent Activity</h2>
          <Link href="/quotes">
            <span className="text-sm text-primary font-medium hover:underline cursor-pointer transition-all duration-200">View all</span>
          </Link>
        </div>

        {stats.recentQuotes.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center">
              <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
                <FileText className="w-7 h-7 text-muted-foreground" />
              </div>
              <p className="font-medium mb-1">No documents yet</p>
              <p className="text-sm text-muted-foreground">Create your first quote or proforma invoice</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {stats.recentQuotes.map((quote) => (
              <Link key={quote.id} href={`/quotes/${quote.id}`}>
                <Card className="hover-elevate active-elevate-2 cursor-pointer transition-all duration-200 hover:shadow-md border">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate" data-testid={`text-quote-client-${quote.id}`}>
                          {quote.clientName}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {quote.docNumber || (quote.type === "invoice" ? "Invoice" : "Proforma")} &middot; {new Date(quote.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="font-bold text-sm tabular-nums" data-testid={`text-quote-total-${quote.id}`}>
                          {Number(quote.total).toLocaleString()} {quote.currency}
                        </span>
                        <StatusBadge status={quote.status} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
