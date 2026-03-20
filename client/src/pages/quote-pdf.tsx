import { useQuery } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Download } from "lucide-react";
import type { Quote, BankAccount, CompanyProfile, QuoteAddress } from "@shared/schema";

function AddressBlock({ label, addr }: { label: string; addr?: QuoteAddress | null }) {
  if (!addr || !Object.values(addr).some(v => v)) return null;
  return (
    <div>
      <p className="text-sm text-gray-500 uppercase tracking-wider mb-1">{label}</p>
      {addr.name && <p className="font-bold">{addr.name}</p>}
      {addr.contactPerson && <p className="text-gray-600 text-sm">Attn: {addr.contactPerson}</p>}
      {addr.address && <p className="text-gray-600 text-sm">{addr.address}</p>}
      {(addr.city || addr.country || addr.postalCode) && (
        <p className="text-gray-600 text-sm">{[addr.city, addr.postalCode, addr.country].filter(Boolean).join(", ")}</p>
      )}
      {addr.phone && <p className="text-gray-600 text-sm">{addr.phone}</p>}
      {addr.email && <p className="text-gray-600 text-sm">{addr.email}</p>}
    </div>
  );
}

export default function QuotePDF() {
  const [, params] = useRoute("/quotes/:id/pdf");
  const [, navigate] = useLocation();
  const id = params?.id;

  const { data, isLoading } = useQuery<Quote & { bankAccount?: BankAccount | null; customer?: any | null }>({
    queryKey: ["/api/quotes", id],
    enabled: !!id,
  });

  const { data: profile } = useQuery<CompanyProfile | null>({
    queryKey: ["/api/profile"],
  });

  if (isLoading || !data) {
    return <div className="p-4 max-w-4xl mx-auto"><Skeleton className="h-[600px] w-full" /></div>;
  }

  const quote = data;
  const bankAccount = data.bankAccount;
  const customer = data.customer;

  // Enrich billTo/shipTo with customer DB data when address fields are missing
  function enrichAddr(addr: QuoteAddress | null | undefined): QuoteAddress | null | undefined {
    if (!customer) return addr;
    if (!addr || !Object.values(addr).some(v => v)) {
      // No address at all — build from customer
      return {
        name: customer.name || "",
        contactPerson: customer.contactPerson || "",
        address: customer.address || "",
        city: customer.city || "",
        country: customer.country || "",
        postalCode: customer.postalCode || "",
        phone: customer.phone || "",
        email: customer.email || "",
      };
    }
    // Partial address — fill missing fields from customer
    return {
      name: addr.name || customer.name || "",
      contactPerson: addr.contactPerson || customer.contactPerson || "",
      address: addr.address || customer.address || "",
      city: addr.city || customer.city || "",
      country: addr.country || customer.country || "",
      postalCode: addr.postalCode || customer.postalCode || "",
      phone: addr.phone || customer.phone || "",
      email: addr.email || customer.email || "",
    };
  }

  const enrichedBillTo = enrichAddr(quote.billTo);
  const enrichedShipTo = quote.shipTo && Object.values(quote.shipTo).some(v => v) ? quote.shipTo : null;

  const hasLogistics = quote.items.some(item => item.hsCode || item.grossWeight || item.width || item.originCountry);
  const hasPerItemTax = quote.items.some(item => item.taxRate && item.taxRate > 0);
  const hasPerItemDiscount = quote.items.some(item => item.discount && item.discount > 0);

  const getItemNet = (item: any) => {
    const gross = item.quantity * item.unitPrice;
    const disc = item.discount ? (item.discountType === "fixed" ? item.discount : gross * (item.discount / 100)) : 0;
    return gross - disc;
  };

  const getItemTax = (item: any) => {
    const net = getItemNet(item);
    return item.taxRate ? net * (item.taxRate / 100) : 0;
  };

  const subtotal = Number(quote.subtotal);
  const taxTotal = Number(quote.taxTotal);
  const globalDiscount = Number(quote.discount || 0);
  const total = Number(quote.total);

  return (
    <div className="max-w-4xl mx-auto">
      <div className="p-4 flex items-center gap-2 print:hidden">
        <Button variant="ghost" size="icon" onClick={() => navigate(`/quotes/${id}`)} data-testid="button-back-pdf">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <h1 className="text-xl font-bold flex-1">{quote.type === "invoice" ? "Invoice" : "Proforma Invoice"}</h1>
        <Button onClick={() => window.print()} data-testid="button-print-pdf">
          <Download className="w-4 h-4 mr-1" />
          Print / Save PDF
        </Button>
      </div>

      <div className="p-8 bg-white text-black print:p-4" id="invoice-content">
        <div className="border-b-2 border-gray-800 pb-6 mb-6">
          <div className="flex justify-between items-start">
            <div className="flex items-start gap-4">
              {profile?.logoUrl && (
                <img src={profile.logoUrl} alt="" className="h-14 w-auto max-w-[120px] object-contain" />
              )}
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{quote.type === "invoice" ? "INVOICE" : "PROFORMA INVOICE"}</h1>
                {profile?.companyName && <p className="font-medium mt-1">{profile.companyName}</p>}
                {profile?.address && <p className="text-sm text-gray-500">{profile.address}</p>}
                {(profile?.city || profile?.country) && (
                  <p className="text-sm text-gray-500">{[profile.city, profile.postalCode, profile.country].filter(Boolean).join(", ")}</p>
                )}
                {profile?.phone && <p className="text-sm text-gray-500">{profile.phone}</p>}
                {profile?.email && <p className="text-sm text-gray-500">{profile.email}</p>}
                {profile?.taxId && <p className="text-sm text-gray-500">Tax ID: {profile.taxId}</p>}
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-mono font-semibold text-gray-800" data-testid="text-pdf-docnumber">{quote.docNumber || `#${quote.id}`}</p>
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

        <div className="mb-6 grid grid-cols-2 gap-6">
          {enrichedBillTo && Object.values(enrichedBillTo).some(v => v) ? (
            <AddressBlock label="Bill To" addr={enrichedBillTo} />
          ) : (
            <div>
              <p className="text-sm text-gray-500 uppercase tracking-wider mb-1">Bill To</p>
              <p className="font-bold">{quote.clientName}</p>
              {quote.clientEmail && <p className="text-gray-600 text-sm">{quote.clientEmail}</p>}
              {quote.clientPhone && <p className="text-gray-600 text-sm">{quote.clientPhone}</p>}
            </div>
          )}
          <AddressBlock label="Ship To" addr={enrichedShipTo} />
        </div>

        {(quote.deliveryTerms || quote.paymentTerms || quote.deliveryDate) && (
          <div className="mb-6 flex flex-wrap gap-x-8 gap-y-1 text-sm">
            {quote.deliveryTerms && quote.deliveryTerms !== "none" && (
              <div><span className="text-gray-500">Delivery: </span><span className="font-medium">{quote.deliveryTerms}</span></div>
            )}
            {quote.paymentTerms && (
              <div><span className="text-gray-500">Payment: </span><span className="font-medium">{quote.paymentTerms}</span></div>
            )}
            {quote.deliveryDate && (
              <div><span className="text-gray-500">Delivery Date: </span><span className="font-medium">{quote.deliveryDate}</span></div>
            )}
          </div>
        )}

        <table className="w-full mb-6 text-sm">
          <thead>
            <tr className="border-b-2 border-gray-800">
              <th className="text-left py-2 text-gray-500 uppercase tracking-wider">Description</th>
              {hasLogistics && <th className="text-left py-2 text-gray-500 uppercase tracking-wider w-20">HS Code</th>}
              <th className="text-center py-2 text-gray-500 uppercase tracking-wider w-16">Qty</th>
              <th className="text-right py-2 text-gray-500 uppercase tracking-wider w-24">Unit Price</th>
              {hasPerItemDiscount && <th className="text-right py-2 text-gray-500 uppercase tracking-wider w-20">Disc.</th>}
              <th className="text-right py-2 text-gray-500 uppercase tracking-wider w-24">Net</th>
              {hasPerItemTax && <th className="text-right py-2 text-gray-500 uppercase tracking-wider w-20">Tax</th>}
            </tr>
          </thead>
          <tbody>
            {quote.items.map((item, index) => {
              if (item.optional && !item.selected) return null;
              const itemNet = getItemNet(item);
              const itemTax = getItemTax(item);
              const discAmt = item.discount ? (item.discountType === "fixed" ? item.discount : (item.quantity * item.unitPrice) * ((item.discount || 0) / 100)) : 0;
              return (
                <tr key={index} className="border-b border-gray-200">
                  <td className="py-2">
                    <div>
                      {item.description}
                      {item.optional && <span className="text-gray-400 ml-1">(Optional)</span>}
                    </div>
                    {(item.originCountry || item.grossWeight || item.width) && (
                      <div className="text-xs text-gray-400 mt-0.5 flex flex-wrap gap-x-2">
                        {item.originCountry && <span>Origin: {item.originCountry}</span>}
                        {item.grossWeight && <span>Wt: {item.netWeight ? `${item.netWeight}/` : ""}{item.grossWeight} {item.weightUnit || "kg"}</span>}
                        {(item.width || item.height || item.depth) && (
                          <span>Dims: {[item.width, item.height, item.depth].filter(Boolean).join("x")} {item.dimensionUnit || "cm"}</span>
                        )}
                      </div>
                    )}
                  </td>
                  {hasLogistics && <td className="py-2">{item.hsCode || "-"}</td>}
                  <td className="py-2 text-center">{item.quantity} {item.unit && item.unit !== "Adet" ? item.unit : ""}</td>
                  <td className="py-2 text-right">{item.unitPrice.toLocaleString(undefined, { maximumFractionDigits: 3 })} {quote.currency}</td>
                  {hasPerItemDiscount && (
                    <td className="py-2 text-right text-red-600">
                      {discAmt > 0 ? `-${discAmt.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "-"}
                    </td>
                  )}
                  <td className="py-2 text-right">{itemNet.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</td>
                  {hasPerItemTax && (
                    <td className="py-2 text-right">{itemTax > 0 ? `${itemTax.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "-"}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="flex justify-end">
          <div className="w-72 space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Subtotal</span>
              <span>{subtotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
            </div>
            {globalDiscount > 0 && (
              <div className="flex justify-between text-red-600">
                <span>Discount ({quote.discountType === "percent" ? `${globalDiscount}%` : "fixed"})</span>
                <span>-{quote.discountType === "percent" ? (subtotal * globalDiscount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }) : globalDiscount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
              </div>
            )}
            {taxTotal > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">Tax</span>
                <span>{taxTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-2 border-t-2 border-gray-800">
              <span>Total</span>
              <span>{total.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
            </div>
          </div>
        </div>

        {bankAccount && (
          <div className="mt-8 pt-4 border-t border-gray-200">
            <p className="text-sm text-gray-500 uppercase tracking-wider mb-2">Payment Information</p>
            <div className="bg-gray-50 rounded-md p-3 inline-block min-w-[260px] max-w-sm">
              <div className="space-y-1 text-sm">
                <div className="flex gap-2">
                  <span className="text-gray-500 w-20 flex-shrink-0">Bank</span>
                  <span className="font-medium">{bankAccount.bankName}{bankAccount.branchName ? ` / ${bankAccount.branchName}` : ""}</span>
                </div>
                <div className="flex gap-2">
                  <span className="text-gray-500 w-20 flex-shrink-0">IBAN</span>
                  <span className="font-medium font-mono break-all">{bankAccount.iban}</span>
                </div>
                {bankAccount.swiftCode && (
                  <div className="flex gap-2">
                    <span className="text-gray-500 w-20 flex-shrink-0">SWIFT</span>
                    <span className="font-medium font-mono">{bankAccount.swiftCode}</span>
                  </div>
                )}
                {bankAccount.accountNumber && (
                  <div className="flex gap-2">
                    <span className="text-gray-500 w-20 flex-shrink-0">Account</span>
                    <span className="font-medium">{bankAccount.accountNumber}</span>
                  </div>
                )}
                <div className="flex gap-2">
                  <span className="text-gray-500 w-20 flex-shrink-0">Currency</span>
                  <span className="font-medium">{bankAccount.currency}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {quote.notes && (
          <div className="mt-8 pt-4 border-t border-gray-200">
            <p className="text-sm text-gray-500 uppercase tracking-wider mb-2">Notes</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{quote.notes}</p>
          </div>
        )}

      </div>
    </div>
  );
}
