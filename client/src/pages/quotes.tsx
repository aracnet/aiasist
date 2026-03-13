import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Plus, Search, FileText } from "lucide-react";
import { useState } from "react";
import type { Quote } from "@shared/schema";

function statusColor(status: string) {
  switch (status) {
    case "draft": return "secondary";
    case "sent": return "default";
    case "viewed": return "default";
    case "approved": return "default";
    case "rejected": return "destructive";
    default: return "secondary";
  }
}

function statusLabel(status: string) {
  switch (status) {
    case "draft": return "Draft";
    case "sent": return "Sent";
    case "viewed": return "Viewed";
    case "approved": return "Approved";
    case "rejected": return "Rejected";
    default: return status;
  }
}

export default function Quotes() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: quotes, isLoading } = useQuery<Quote[]>({
    queryKey: ["/api/quotes"],
  });

  const filtered = (quotes || []).filter(q => {
    const matchesSearch = q.clientName.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || q.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold" data-testid="text-quotes-title">Documents</h1>
        <Link href="/quotes/new">
          <Button size="sm" data-testid="button-create-quote">
            <Plus className="w-4 h-4 mr-1" />
            New
          </Button>
        </Link>
      </div>

      <div className="flex gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search clients..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            data-testid="input-search-quotes"
          />
        </div>
        <div className="flex gap-1 flex-wrap">
          {["all", "draft", "sent", "viewed", "approved", "rejected"].map(s => (
            <Button
              key={s}
              size="sm"
              variant={statusFilter === s ? "default" : "outline"}
              onClick={() => setStatusFilter(s)}
              data-testid={`button-filter-${s}`}
            >
              {s === "all" ? "All" : statusLabel(s)}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <FileText className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
            <p className="text-muted-foreground">
              {search || statusFilter !== "all" ? "No documents match your filters." : "No documents yet. Create your first one!"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((quote) => (
            <Link key={quote.id} href={`/quotes/${quote.id}`}>
              <Card className="hover-elevate active-elevate-2 cursor-pointer">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate" data-testid={`text-list-client-${quote.id}`}>
                        {quote.clientName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {quote.items.length} item{quote.items.length !== 1 ? "s" : ""} &middot; {new Date(quote.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-semibold text-sm" data-testid={`text-list-total-${quote.id}`}>
                        {Number(quote.total).toLocaleString()} {quote.currency}
                      </span>
                      <Badge variant="outline" className="text-xs" data-testid={`badge-list-type-${quote.id}`}>
                        {quote.type === "invoice" ? "Invoice" : "Proforma"}
                      </Badge>
                      <Badge variant={statusColor(quote.status)} data-testid={`badge-list-status-${quote.id}`}>
                        {statusLabel(quote.status)}
                      </Badge>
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
