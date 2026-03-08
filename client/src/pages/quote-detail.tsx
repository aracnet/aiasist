import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  ArrowLeft, Send, Share2, Download, Trash2, Eye, CheckCircle, Clock, Copy,
} from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import type { Quote, QuoteView } from "@shared/schema";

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

export default function QuoteDetail() {
  const [, params] = useRoute("/quotes/:id");
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const id = params?.id;

  const { data, isLoading } = useQuery<Quote & { views: QuoteView[] }>({
    queryKey: ["/api/quotes", id],
    enabled: !!id,
  });

  const updateMutation = useMutation({
    mutationFn: async (updates: any) => {
      const res = await apiRequest("PATCH", `/api/quotes/${id}`, updates);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/quotes/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      toast({ title: "Quote deleted" });
      navigate("/quotes");
    },
  });

  if (isLoading || !data) {
    return (
      <div className="p-4 space-y-4 max-w-4xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const quote = data;
  const publicUrl = `${window.location.origin}/quote/${quote.publicId}`;

  const shareWhatsApp = () => {
    const message = encodeURIComponent(
      `Hello ${quote.clientName},\n\nPlease find your quote here:\n${publicUrl}\n\nTotal: ${Number(quote.total).toLocaleString()} ${quote.currency}\n\nThank you for your business!`
    );
    window.open(`https://wa.me/?text=${message}`, "_blank");
  };

  const copyLink = () => {
    navigator.clipboard.writeText(publicUrl);
    toast({ title: "Link copied to clipboard" });
  };

  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto pb-8">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => navigate("/quotes")} data-testid="button-back-detail">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold truncate" data-testid="text-detail-client">{quote.clientName}</h1>
          <p className="text-sm text-muted-foreground">Quote #{quote.id}</p>
        </div>
        <Badge variant={statusColor(quote.status)} data-testid="badge-detail-status">
          {statusLabel(quote.status)}
        </Badge>
      </div>

      <div className="flex gap-2 flex-wrap">
        {quote.status === "draft" && (
          <Button
            size="sm"
            onClick={() => {
              updateMutation.mutate({ status: "sent" });
              toast({ title: "Quote marked as sent" });
            }}
            disabled={updateMutation.isPending}
            data-testid="button-mark-sent"
          >
            <Send className="w-4 h-4 mr-1" />
            Mark Sent
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={copyLink} data-testid="button-copy-link">
          <Copy className="w-4 h-4 mr-1" />
          Copy Link
        </Button>
        <Button size="sm" variant="outline" onClick={shareWhatsApp} data-testid="button-whatsapp">
          <SiWhatsapp className="w-4 h-4 mr-1" />
          WhatsApp
        </Button>
        <Button size="sm" variant="outline" onClick={() => navigate(`/quotes/${id}/pdf`)} data-testid="button-download-pdf">
          <Download className="w-4 h-4 mr-1" />
          PDF
        </Button>
        <Button
          size="sm"
          variant="destructive"
          onClick={() => {
            if (confirm("Delete this quote?")) deleteMutation.mutate();
          }}
          disabled={deleteMutation.isPending}
          data-testid="button-delete-quote"
        >
          <Trash2 className="w-4 h-4 mr-1" />
          Delete
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Client Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p><span className="text-muted-foreground">Name:</span> {quote.clientName}</p>
          {quote.clientEmail && <p><span className="text-muted-foreground">Email:</span> {quote.clientEmail}</p>}
          {quote.clientPhone && <p><span className="text-muted-foreground">Phone:</span> {quote.clientPhone}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Items</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {quote.items.map((item, index) => (
              <div key={index} className="flex items-center justify-between gap-2 py-2 border-b last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium" data-testid={`text-detail-item-desc-${index}`}>
                    {item.description}
                    {item.optional && (
                      <Badge variant="secondary" className="ml-2 text-xs">Optional</Badge>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {item.quantity} x {item.unitPrice.toLocaleString()} {quote.currency}
                  </p>
                </div>
                <span className="font-medium flex-shrink-0" data-testid={`text-detail-item-total-${index}`}>
                  {(item.quantity * item.unitPrice).toLocaleString()} {quote.currency}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{Number(quote.subtotal).toLocaleString()} {quote.currency}</span>
            </div>
            {Number(quote.discount) > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  Discount ({quote.discountType === "percent" ? `${quote.discount}%` : "Fixed"})
                </span>
                <span className="text-destructive">
                  -{(quote.discountType === "percent"
                    ? Number(quote.subtotal) * (Number(quote.discount) / 100)
                    : Number(quote.discount)
                  ).toLocaleString()} {quote.currency}
                </span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-1">
              <span>Total</span>
              <span data-testid="text-detail-total">{Number(quote.total).toLocaleString()} {quote.currency}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {quote.notes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap" data-testid="text-detail-notes">{quote.notes}</p>
          </CardContent>
        </Card>
      )}

      {quote.views && quote.views.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Eye className="w-4 h-4" />
              View History ({quote.views.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {quote.views.map((view, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="w-3 h-3" />
                  <span>{new Date(view.viewedAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4">
          <p className="text-xs text-muted-foreground mb-2">Public Link</p>
          <div className="flex gap-2">
            <code className="flex-1 text-xs bg-muted p-2 rounded-md overflow-x-auto" data-testid="text-public-link">
              {publicUrl}
            </code>
            <Button size="sm" variant="outline" onClick={copyLink} data-testid="button-copy-link-2">
              <Copy className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
