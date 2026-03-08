import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { CheckCircle, FileText } from "lucide-react";
import type { Quote } from "@shared/schema";

export default function PublicQuote() {
  const [, params] = useRoute("/quote/:publicId");
  const { toast } = useToast();
  const publicId = params?.publicId;

  const { data: quote, isLoading, refetch } = useQuery<Quote>({
    queryKey: ["/api/quotes/public", publicId],
    enabled: !!publicId,
  });

  const [selectedOptional, setSelectedOptional] = useState<Set<number>>(new Set());

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!quote) return;
      const allSelected = quote.items.map((item, index) => {
        if (!item.optional) return index;
        if (selectedOptional.has(index)) return index;
        return -1;
      }).filter(i => i >= 0);

      const res = await apiRequest("POST", `/api/quotes/public/${publicId}/approve`, {
        selectedItems: allSelected,
      });
      return res.json();
    },
    onSuccess: () => {
      refetch();
      toast({ title: "Quote approved! Thank you." });
    },
    onError: () => {
      toast({ title: "Error approving quote", variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-4">
        <div className="max-w-2xl mx-auto space-y-4">
          <Skeleton className="h-12 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (!quote) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="p-8 text-center">
            <FileText className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <h2 className="text-xl font-bold mb-2">Quote Not Found</h2>
            <p className="text-muted-foreground">This quote link is invalid or has expired.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isApproved = quote.status === "approved";

  const toggleOptional = (index: number) => {
    const next = new Set(selectedOptional);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelectedOptional(next);
  };

  const requiredItems = quote.items.filter(i => !i.optional);
  const optionalItems = quote.items.map((item, index) => ({ ...item, originalIndex: index })).filter(i => i.optional);

  const requiredSubtotal = requiredItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const optionalSubtotal = optionalItems
    .filter(i => selectedOptional.has(i.originalIndex))
    .reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const subtotal = requiredSubtotal + optionalSubtotal;
  const disc = Number(quote.discount) || 0;
  const discountAmount = quote.discountType === "percent" ? subtotal * (disc / 100) : disc;
  const total = subtotal - discountAmount;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto p-4 space-y-4 pb-8">
        <div className="text-center py-6">
          <h1 className="text-2xl font-bold" data-testid="text-public-company">Quote</h1>
          <p className="text-muted-foreground mt-1">Prepared for {quote.clientName}</p>
          {isApproved && (
            <Badge variant="default" className="mt-2" data-testid="badge-public-approved">
              <CheckCircle className="w-3 h-3 mr-1" />
              Approved
            </Badge>
          )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Quote Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm space-y-1 mb-4">
              <p><span className="text-muted-foreground">Date:</span> {new Date(quote.createdAt).toLocaleDateString()}</p>
              <p><span className="text-muted-foreground">Quote ID:</span> #{quote.id}</p>
              <p><span className="text-muted-foreground">Currency:</span> {quote.currency}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Services</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {requiredItems.map((item, index) => (
                <div key={index} className="flex items-center justify-between gap-2 py-2 border-b last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium" data-testid={`text-public-item-${index}`}>{item.description}</p>
                    <p className="text-sm text-muted-foreground">{item.quantity} x {item.unitPrice.toLocaleString()} {quote.currency}</p>
                  </div>
                  <span className="font-medium flex-shrink-0">
                    {(item.quantity * item.unitPrice).toLocaleString()} {quote.currency}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {optionalItems.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Optional Services</CardTitle>
              <p className="text-sm text-muted-foreground">Select any additional services you'd like</p>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {optionalItems.map((item) => (
                  <div key={item.originalIndex} className="flex items-center gap-3 py-2 border-b last:border-0">
                    {!isApproved && (
                      <Checkbox
                        checked={selectedOptional.has(item.originalIndex)}
                        onCheckedChange={() => toggleOptional(item.originalIndex)}
                        data-testid={`checkbox-optional-${item.originalIndex}`}
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium">{item.description}</p>
                      <p className="text-sm text-muted-foreground">{item.quantity} x {item.unitPrice.toLocaleString()} {quote.currency}</p>
                    </div>
                    <span className="font-medium flex-shrink-0">
                      {(item.quantity * item.unitPrice).toLocaleString()} {quote.currency}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{subtotal.toLocaleString()} {quote.currency}</span>
            </div>
            {disc > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  Discount ({quote.discountType === "percent" ? `${disc}%` : "Fixed"})
                </span>
                <span className="text-destructive">-{discountAmount.toLocaleString()} {quote.currency}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-xl pt-2 border-t">
              <span>Total</span>
              <span data-testid="text-public-total">{total.toLocaleString()} {quote.currency}</span>
            </div>
          </CardContent>
        </Card>

        {quote.notes && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">{quote.notes}</p>
            </CardContent>
          </Card>
        )}

        {!isApproved && (
          <Button
            className="w-full h-14 text-lg"
            onClick={() => approveMutation.mutate()}
            disabled={approveMutation.isPending}
            data-testid="button-approve-quote"
          >
            {approveMutation.isPending ? "Approving..." : "Approve Quote"}
          </Button>
        )}

        {isApproved && (
          <Card className="bg-primary/5 border-primary/20">
            <CardContent className="p-6 text-center">
              <CheckCircle className="w-12 h-12 mx-auto mb-3 text-primary" />
              <h3 className="font-bold text-lg">Quote Approved</h3>
              <p className="text-sm text-muted-foreground mt-1">
                {quote.approvedAt && `Approved on ${new Date(quote.approvedAt).toLocaleDateString()}`}
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
