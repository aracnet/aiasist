import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { FileText, Clock, CheckCircle, XCircle, TrendingUp, Plus, Sparkles } from "lucide-react";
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

export default function Dashboard() {
  const { data, isLoading } = useQuery<{
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    approvalRate: number;
    recentQuotes: Quote[];
  }>({
    queryKey: ["/api/dashboard/stats"],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4">
        <h1 className="text-2xl font-bold" data-testid="text-dashboard-title">Dashboard</h1>
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map(i => (
            <Card key={i}><CardContent className="p-4"><Skeleton className="h-16 w-full" /></CardContent></Card>
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const stats = data || { total: 0, pending: 0, approved: 0, rejected: 0, approvalRate: 0, recentQuotes: [] };

  return (
    <div className="p-4 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold" data-testid="text-dashboard-title">Dashboard</h1>
        <div className="flex gap-2 flex-wrap">
          <Link href="/quotes/new">
            <Button size="sm" data-testid="button-new-quote">
              <Plus className="w-4 h-4 mr-1" />
              New Quote
            </Button>
          </Link>
          <Link href="/ai">
            <Button size="sm" variant="outline" data-testid="button-ai-assistant">
              <Sparkles className="w-4 h-4 mr-1" />
              AI Assistant
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Total Quotes</span>
            </div>
            <p className="text-3xl font-bold" data-testid="text-total-quotes">{stats.total}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Pending</span>
            </div>
            <p className="text-3xl font-bold" data-testid="text-pending-quotes">{stats.pending}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Approved</span>
            </div>
            <p className="text-3xl font-bold" data-testid="text-approved-quotes">{stats.approved}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Approval Rate</span>
            </div>
            <p className="text-3xl font-bold" data-testid="text-approval-rate">{stats.approvalRate}%</p>
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="text-lg font-semibold mb-3">Recent Activity</h2>
        {stats.recentQuotes.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <FileText className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
              <p className="text-muted-foreground">No quotes yet. Create your first quote!</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {stats.recentQuotes.map((quote) => (
              <Link key={quote.id} href={`/quotes/${quote.id}`}>
                <Card className="hover-elevate active-elevate-2 cursor-pointer">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium truncate" data-testid={`text-quote-client-${quote.id}`}>
                          {quote.clientName}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {new Date(quote.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="font-semibold" data-testid={`text-quote-total-${quote.id}`}>
                          {Number(quote.total).toLocaleString()} {quote.currency}
                        </span>
                        <Badge variant={statusColor(quote.status)} data-testid={`badge-status-${quote.id}`}>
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
    </div>
  );
}
