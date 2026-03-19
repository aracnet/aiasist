import { useRoute } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import type { Estimate, EstimateItem } from "@shared/schema";

export default function PublicEstimatePage() {
  const [, params] = useRoute<{ publicId: string }>("/estimate/:publicId");
  const publicId = params!.publicId;

  const { data: estimate, isLoading, error } = useQuery<Estimate>({
    queryKey: ["/api/estimates/public", publicId],
    queryFn: async () => {
      const res = await fetch(`/api/estimates/public/${publicId}`);
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    retry: false,
  });

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Skeleton className="h-12 w-48" />
    </div>
  );

  if (error || !estimate) return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="text-center space-y-2">
        <p className="text-lg font-semibold">Estimate not found</p>
        <p className="text-sm text-muted-foreground">This estimate may have been removed or the link is invalid.</p>
      </div>
    </div>
  );

  const items = estimate.items as EstimateItem[];
  const total = items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);

  return (
    <div className="min-h-screen bg-muted/30 py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white dark:bg-card rounded-2xl shadow-lg border overflow-hidden">
        <div className="bg-primary/5 border-b px-8 py-6">
          <p className="text-xs text-muted-foreground uppercase tracking-widest mb-1">Price Estimate</p>
          <h1 className="text-2xl font-bold">{estimate.title}</h1>
          <p className="text-muted-foreground mt-1">For: <span className="font-medium text-foreground">{estimate.clientName}</span></p>
          {estimate.validUntil && (
            <p className="text-sm text-muted-foreground mt-1">Valid until {new Date(estimate.validUntil).toLocaleDateString()}</p>
          )}
        </div>

        <div className="px-8 py-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground text-xs uppercase tracking-wide">
                <th className="text-left py-2 pr-3 font-medium">Description</th>
                <th className="text-right py-2 px-3 font-medium">Qty</th>
                <th className="text-right py-2 px-3 font-medium">Unit Price</th>
                <th className="text-right py-2 pl-3 font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={idx} className="border-b last:border-0">
                  <td className="py-3 pr-3">
                    <p className="font-medium">{item.name || "—"}</p>
                    {item.note && <p className="text-xs text-muted-foreground mt-0.5">{item.note}</p>}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">{item.qty} {item.unit || ""}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{Number(item.price).toLocaleString(undefined, { minimumFractionDigits: 2 })} {estimate.currency}</td>
                  <td className="py-3 pl-3 text-right tabular-nums font-medium">{((Number(item.price) || 0) * (Number(item.qty) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })} {estimate.currency}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="pt-4 pr-3 text-right font-semibold">Total</td>
                <td className="pt-4 pl-3 text-right text-xl font-bold tabular-nums text-primary">
                  {total.toLocaleString(undefined, { minimumFractionDigits: 2 })} {estimate.currency}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {estimate.notes && (
          <div className="px-8 pb-6 border-t pt-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Notes</p>
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{estimate.notes}</p>
          </div>
        )}

        <div className="bg-muted/30 border-t px-8 py-4 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">Prepared for {estimate.clientName}</p>
          <p className="text-xs text-muted-foreground">{new Date(estimate.createdAt).toLocaleDateString()}</p>
        </div>
      </div>
    </div>
  );
}
