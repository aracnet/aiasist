import { useQuery } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Download } from "lucide-react";
import type { Quote } from "@shared/schema";

export default function QuotePDF() {
  const [, params] = useRoute("/quotes/:id/pdf");
  const [, navigate] = useLocation();
  const id = params?.id;

  const { data: quote, isLoading } = useQuery<Quote>({
    queryKey: ["/api/quotes", id],
    enabled: !!id,
  });

  if (isLoading || !quote) {
    return (
      <div className="p-4 max-w-4xl mx-auto">
        <Skeleton className="h-[600px] w-full" />
      </div>
    );
  }

  const disc = Number(quote.discount) || 0;
  const discountAmount = quote.discountType === "percent"
    ? Number(quote.subtotal) * (disc / 100)
    : disc;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="p-4 flex items-center gap-2 print:hidden">
        <Button variant="ghost" size="icon" onClick={() => navigate(`/quotes/${id}`)} data-testid="button-back-pdf">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <h1 className="text-xl font-bold flex-1">Proforma Invoice</h1>
        <Button onClick={handlePrint} data-testid="button-print-pdf">
          <Download className="w-4 h-4 mr-1" />
          Print / Save PDF
        </Button>
      </div>

      <div className="p-8 bg-white text-black print:p-4" id="invoice-content">
        <div className="border-b-2 border-gray-800 pb-6 mb-6">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">PROFORMA INVOICE</h1>
              <p className="text-gray-500 mt-1">Quote #{quote.id}</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-gray-500">Date</p>
              <p className="font-medium">{new Date(quote.createdAt).toLocaleDateString()}</p>
              {quote.status === "approved" && quote.approvedAt && (
                <>
                  <p className="text-sm text-gray-500 mt-2">Approved</p>
                  <p className="font-medium">{new Date(quote.approvedAt).toLocaleDateString()}</p>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="mb-8">
          <p className="text-sm text-gray-500 uppercase tracking-wider mb-2">Bill To</p>
          <p className="text-lg font-bold">{quote.clientName}</p>
          {quote.clientEmail && <p className="text-gray-600">{quote.clientEmail}</p>}
          {quote.clientPhone && <p className="text-gray-600">{quote.clientPhone}</p>}
        </div>

        <table className="w-full mb-8">
          <thead>
            <tr className="border-b-2 border-gray-800">
              <th className="text-left py-3 text-sm text-gray-500 uppercase tracking-wider">Description</th>
              <th className="text-center py-3 text-sm text-gray-500 uppercase tracking-wider w-20">Qty</th>
              <th className="text-right py-3 text-sm text-gray-500 uppercase tracking-wider w-32">Unit Price</th>
              <th className="text-right py-3 text-sm text-gray-500 uppercase tracking-wider w-32">Amount</th>
            </tr>
          </thead>
          <tbody>
            {quote.items.map((item, index) => {
              if (item.optional && !item.selected) return null;
              return (
                <tr key={index} className="border-b border-gray-200">
                  <td className="py-3">
                    {item.description}
                    {item.optional && <span className="text-gray-400 ml-1">(Optional)</span>}
                  </td>
                  <td className="py-3 text-center">{item.quantity}</td>
                  <td className="py-3 text-right">{item.unitPrice.toLocaleString()} {quote.currency}</td>
                  <td className="py-3 text-right">{(item.quantity * item.unitPrice).toLocaleString()} {quote.currency}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="flex justify-end">
          <div className="w-64 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Subtotal</span>
              <span>{Number(quote.subtotal).toLocaleString()} {quote.currency}</span>
            </div>
            {disc > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">
                  Discount ({quote.discountType === "percent" ? `${disc}%` : "Fixed"})
                </span>
                <span className="text-red-600">-{discountAmount.toLocaleString()} {quote.currency}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-xl pt-2 border-t-2 border-gray-800">
              <span>Total</span>
              <span>{Number(quote.total).toLocaleString()} {quote.currency}</span>
            </div>
          </div>
        </div>

        {quote.notes && (
          <div className="mt-8 pt-4 border-t border-gray-200">
            <p className="text-sm text-gray-500 uppercase tracking-wider mb-2">Notes</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{quote.notes}</p>
          </div>
        )}

        <div className="mt-12 pt-4 border-t border-gray-200 text-center text-xs text-gray-400">
          <p>This is a proforma invoice and is not a demand for payment.</p>
        </div>
      </div>
    </div>
  );
}
