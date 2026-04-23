import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, useSearch } from "wouter";
import { Plus, Search, FileText, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { useState } from "react";
import type { Quote } from "@shared/schema";

type QuoteWithPayment = Quote & { amountPaid: number; createdByName: string | null };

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

const PAYMENT_STATUS_MAP: Record<string, { label: string; className: string }> = {
  paid:     { label: "Paid",         className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  partial:  { label: "Partial Paid", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  credited: { label: "Credited",     className: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300" },
  free:     { label: "Free",         className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  lc:       { label: "LC",           className: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300" },
};

function PaymentStatusBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  const opt = PAYMENT_STATUS_MAP[status];
  if (!opt) return null;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${opt.className}`}>
      {opt.label}
    </span>
  );
}

function TransactionPaymentBadge({ amountPaid, total }: { amountPaid: number; total: number }) {
  if (total <= 0) return null;
  if (amountPaid >= total) {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
        Paid
      </span>
    );
  }
  if (amountPaid > 0) {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">
      Unpaid
    </span>
  );
}

const STATUS_FILTERS = ["all", "draft", "sent", "viewed", "approved", "rejected"];
const STATUS_LABELS: Record<string, string> = { all: "All", draft: "Draft", sent: "Sent", viewed: "Viewed", approved: "Approved", rejected: "Rejected" };

const SORT_OPTIONS = [
  { value: "createdAt", label: "Date Created" },
  { value: "customer", label: "Customer" },
  { value: "amount", label: "Amount" },
  { value: "status", label: "Status" },
  { value: "type", label: "Type" },
  { value: "docNumber", label: "Doc No." },
];

export default function Quotes() {
  const searchStr = useSearch();
  const urlParams = new URLSearchParams(searchStr);
  const initialStatus = urlParams.get("status") || "all";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>(STATUS_FILTERS.includes(initialStatus) ? initialStatus : "all");
  const [sortBy, setSortBy] = useState("createdAt");
  const [order, setOrder] = useState<"asc" | "desc">("desc");

  const queryParams = new URLSearchParams({ sortBy, order }).toString();

  const { data: quotes, isLoading } = useQuery<QuoteWithPayment[]>({
    queryKey: ["/api/quotes", sortBy, order],
    queryFn: async () => {
      const res = await fetch(`/api/quotes?${queryParams}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const filtered = (quotes || []).filter(q => {
    const matchesSearch = q.clientName.toLowerCase().includes(search.toLowerCase()) ||
      (q.docNumber && q.docNumber.toLowerCase().includes(search.toLowerCase()));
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
            placeholder="Search clients or doc numbers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 transition-all duration-200"
            data-testid="input-search-quotes"
          />
        </div>
        <div className="flex gap-1.5 items-center">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 text-xs flex-1 min-w-0" data-testid="select-filter-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map(s => (
                <SelectItem key={s} value={s} data-testid={`option-filter-${s}`}>{STATUS_LABELS[s]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="h-8 text-xs flex-1 min-w-0" data-testid="select-sort-by">
              <ArrowUpDown className="w-3 h-3 mr-1 text-muted-foreground flex-shrink-0" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map(o => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            className="h-8 w-8 p-0 flex-shrink-0"
            onClick={() => setOrder(o => o === "asc" ? "desc" : "asc")}
            data-testid="button-sort-order"
          >
            {order === "asc" ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
          </Button>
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
                <CardContent className="p-3 sm:p-4">
                  <div className="flex items-start justify-between gap-2 sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate text-sm sm:text-base" data-testid={`text-list-client-${quote.id}`}>
                        {quote.clientName}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">
                        {quote.docNumber || `#${quote.id}`} · {quote.items.length} item{quote.items.length !== 1 ? "s" : ""} · {new Date(quote.createdAt).toLocaleDateString()}
                      </p>
                      {quote.createdByName && (
                        <p className="text-xs text-muted-foreground mt-0.5 truncate" data-testid={`text-list-creator-${quote.id}`}>
                          by {quote.createdByName}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                      <span className="font-bold text-sm tabular-nums whitespace-nowrap" data-testid={`text-list-total-${quote.id}`}>
                        {Number(quote.total).toLocaleString()} {quote.currency}
                      </span>
                      {quote.amountPaid > 0 && quote.amountPaid < Number(quote.total) && (
                        <p className="text-[10px] text-muted-foreground whitespace-nowrap" data-testid={`text-list-balance-${quote.id}`}>
                          {(Number(quote.total) - quote.amountPaid).toLocaleString()} outstanding
                        </p>
                      )}
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        <TypeBadge type={quote.type} />
                        <StatusBadge status={quote.status} />
                        <TransactionPaymentBadge amountPaid={quote.amountPaid} total={Number(quote.total)} />
                        <PaymentStatusBadge status={quote.paymentStatus} />
                      </div>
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
