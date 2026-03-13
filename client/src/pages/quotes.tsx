import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Plus, Search, FileText, LoaderCircle } from "lucide-react";
import { useState } from "react";
import type { Quote } from "@shared/schema";

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft:    "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    sent:     "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
    viewed:   "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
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

function TypeBadge({ type }: { type: string }) {
  const isInvoice = type === "invoice";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-all duration-200 ${isInvoice ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
      {isInvoice ? "Invoice" : "Proforma"}
    </span>
  );
}

const STATUS_FILTERS = ["all", "draft", "sent", "viewed", "approved", "rejected"];
const STATUS_LABELS: Record<string, string> = { all: "All", draft: "Draft", sent: "Sent", viewed: "Viewed", approved: "Approved", rejected: "Rejected" };

export default function Quotes() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: quotes, isLoading } = useQuery<Quote[]>({ queryKey: ["/api/quotes"] });

  const filtered = (quotes || []).filter(q => {
    const matchesSearch = q.clientName.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || q.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-quotes-title">Documents</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Quotes, proformas & invoices</p>
        </div>
        <Link href="/quotes/new">
          <Button size="sm" className="gap-1.5 transition-all duration-200" data-testid="button-create-quote">
            <Plus className="w-4 h-4" />
            New
          </Button>
        </Link>
      </div>

      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search clients..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 transition-all duration-200"
            data-testid="input-search-quotes"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {STATUS_FILTERS.map(s => (
            <Button
              key={s}
              size="sm"
              variant={statusFilter === s ? "default" : "outline"}
              onClick={() => setStatusFilter(s)}
              className="h-8 text-xs transition-all duration-200"
              data-testid={`button-filter-${s}`}
            >
              {STATUS_LABELS[s]}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map(i => (
            <Card key={i} className="transition-all duration-200">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <div className="flex gap-2">
                    <Skeleton className="h-5 w-16 rounded-full" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <FileText className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="font-medium mb-1">No documents found</p>
            <p className="text-sm text-muted-foreground">
              {search || statusFilter !== "all" ? "Try adjusting your filters." : "Create your first document to get started."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((quote) => (
            <Link key={quote.id} href={`/quotes/${quote.id}`}>
              <Card className="hover-elevate active-elevate-2 cursor-pointer transition-all duration-200 hover:shadow-md border">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate" data-testid={`text-list-client-${quote.id}`}>
                        {quote.clientName}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {quote.docNumber || `#${quote.id}`} &middot; {quote.items.length} item{quote.items.length !== 1 ? "s" : ""} &middot; {new Date(quote.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-bold text-sm tabular-nums" data-testid={`text-list-total-${quote.id}`}>
                        {Number(quote.total).toLocaleString()} {quote.currency}
                      </span>
                      <TypeBadge type={quote.type} />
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
  );
}
