import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Plus, Trash2, ArrowLeft, Save, Search, Package } from "lucide-react";
import type { QuoteItem, Product, BankAccount } from "@shared/schema";

function ProductSearchPopover({ onSelect, onClose }: { onSelect: (p: Product) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const { data: results } = useQuery<Product[]>({
    queryKey: ["/api/products/search", q],
    queryFn: async () => {
      const res = await fetch(`/api/products/search?q=${encodeURIComponent(q)}`);
      return res.json();
    },
  });

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  return (
    <div ref={ref} className="absolute left-0 right-0 top-full mt-1 bg-popover border rounded-md shadow-lg z-50 max-h-48 overflow-y-auto" data-testid="product-search-dropdown">
      <div className="p-2 border-b">
        <Input
          autoFocus
          placeholder="Search products..."
          value={q}
          onChange={e => setQ(e.target.value)}
          data-testid="input-product-search"
        />
      </div>
      {(!results || results.length === 0) ? (
        <p className="p-3 text-sm text-muted-foreground text-center">No products found</p>
      ) : (
        results.map(p => (
          <button
            key={p.id}
            className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors flex justify-between items-center"
            onClick={() => { onSelect(p); onClose(); }}
            data-testid={`product-option-${p.id}`}
          >
            <span className="truncate">{p.name}</span>
            <span className="text-muted-foreground ml-2 whitespace-nowrap">{Number(p.listPrice).toLocaleString()} {p.priceCurrency}</span>
          </button>
        ))
      )}
    </div>
  );
}

export default function CreateQuote() {
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [currency, setCurrency] = useState("TRY");
  const [discount, setDiscount] = useState(0);
  const [discountType, setDiscountType] = useState("percent");
  const [notes, setNotes] = useState("");
  const [bankAccountId, setBankAccountId] = useState<number | null>(null);
  const [items, setItems] = useState<QuoteItem[]>([
    { description: "", quantity: 1, unitPrice: 0, optional: false },
  ]);
  const [productSearchIndex, setProductSearchIndex] = useState<number | null>(null);

  const { data: bankAccounts } = useQuery<BankAccount[]>({ queryKey: ["/api/bank-accounts"] });

  useEffect(() => {
    if (bankAccounts && bankAccounts.length > 0 && bankAccountId === null) {
      const defaultBank = bankAccounts.find(b => b.isDefault);
      if (defaultBank) setBankAccountId(defaultBank.id);
    }
  }, [bankAccounts, bankAccountId]);

  const addItem = () => {
    setItems([...items, { description: "", quantity: 1, unitPrice: 0, optional: false }]);
  };

  const removeItem = (index: number) => {
    if (items.length > 1) setItems(items.filter((_, i) => i !== index));
  };

  const updateItem = (index: number, field: keyof QuoteItem, value: any) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };
    setItems(updated);
  };

  const selectProduct = (index: number, product: Product) => {
    const updated = [...items];
    updated[index] = {
      ...updated[index],
      description: product.name,
      unitPrice: Number(product.listPrice),
      productId: product.id,
      hsCode: product.hsCode || undefined,
      width: product.width || undefined,
      height: product.height || undefined,
      depth: product.depth || undefined,
      dimensionUnit: product.dimensionUnit || undefined,
      netWeight: product.netWeight || undefined,
      grossWeight: product.grossWeight || undefined,
      weightUnit: product.weightUnit || undefined,
      originCountry: (product.originCountry && product.originCountry !== "none") ? product.originCountry : undefined,
    };
    setItems(updated);
    if (product.priceCurrency) setCurrency(product.priceCurrency);
  };

  const subtotal = items.reduce((sum, item) => {
    if (item.optional) return sum;
    return sum + item.quantity * item.unitPrice;
  }, 0);

  const discountAmount = discountType === "percent" ? subtotal * (discount / 100) : discount;
  const total = subtotal - discountAmount;

  const createMutation = useMutation({
    mutationFn: async (status: string) => {
      const res = await apiRequest("POST", "/api/quotes", {
        clientName, clientEmail, clientPhone, items, discount, discountType, currency, notes, status,
        bankAccountId,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      toast({ title: "Quote created successfully" });
      navigate(`/quotes/${data.id}`);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => navigate("/quotes")} data-testid="button-back">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <h1 className="text-2xl font-bold" data-testid="text-create-title">New Quote</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Client Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="clientName">Client Name *</Label>
            <Input id="clientName" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client name" data-testid="input-client-name" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="clientEmail">Email</Label>
              <Input id="clientEmail" type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="email@example.com" data-testid="input-client-email" />
            </div>
            <div>
              <Label htmlFor="clientPhone">Phone</Label>
              <Input id="clientPhone" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="+90 555 123 4567" data-testid="input-client-phone" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-lg">Items</CardTitle>
            <Button size="sm" variant="outline" onClick={addItem} data-testid="button-add-item">
              <Plus className="w-4 h-4 mr-1" />
              Add Item
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.map((item, index) => (
            <div key={index} className="flex flex-col gap-2 p-3 bg-muted/50 rounded-md">
              <div className="flex gap-2">
                <div className="flex-1 min-w-0 relative">
                  <Input
                    placeholder="Description (or search products)"
                    value={item.description}
                    onChange={(e) => updateItem(index, "description", e.target.value)}
                    data-testid={`input-item-desc-${index}`}
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                    onClick={() => setProductSearchIndex(productSearchIndex === index ? null : index)}
                    data-testid={`button-search-product-${index}`}
                  >
                    <Package className="w-4 h-4" />
                  </Button>
                  {productSearchIndex === index && (
                    <ProductSearchPopover
                      onSelect={(p) => selectProduct(index, p)}
                      onClose={() => setProductSearchIndex(null)}
                    />
                  )}
                </div>
              </div>
              <div className="flex gap-2 items-center">
                <div className="w-20">
                  <Input
                    type="number"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => updateItem(index, "quantity", Number(e.target.value))}
                    min={1}
                    data-testid={`input-item-qty-${index}`}
                  />
                </div>
                <div className="w-28">
                  <Input
                    type="number"
                    placeholder="Price"
                    value={item.unitPrice}
                    onChange={(e) => updateItem(index, "unitPrice", Number(e.target.value))}
                    min={0}
                    data-testid={`input-item-price-${index}`}
                  />
                </div>
                <span className="text-sm text-muted-foreground whitespace-nowrap">
                  = {(item.quantity * item.unitPrice).toLocaleString()} {currency}
                </span>
                <label className="flex items-center gap-1 text-sm text-muted-foreground whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={item.optional || false}
                    onChange={(e) => updateItem(index, "optional", e.target.checked)}
                    data-testid={`checkbox-item-optional-${index}`}
                  />
                  Opt.
                </label>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => removeItem(index)}
                  disabled={items.length <= 1}
                  data-testid={`button-remove-item-${index}`}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              {item.hsCode && (
                <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
                  <span>HS: {item.hsCode}</span>
                  {item.originCountry && <span>Origin: {item.originCountry}</span>}
                  {item.grossWeight && <span>Weight: {item.grossWeight} {item.weightUnit || "kg"}</span>}
                  {(item.width || item.height || item.depth) && (
                    <span>Dims: {[item.width, item.height, item.depth].filter(Boolean).join("x")} {item.dimensionUnit || "cm"}</span>
                  )}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Pricing & Payment</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="currency">Currency</Label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger data-testid="select-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TRY">TRY</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="EUR">EUR</SelectItem>
                  <SelectItem value="GBP">GBP</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="discount">Discount</Label>
              <Input
                id="discount"
                type="number"
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
                min={0}
                data-testid="input-discount"
              />
            </div>
            <div>
              <Label htmlFor="discountType">Type</Label>
              <Select value={discountType} onValueChange={setDiscountType}>
                <SelectTrigger data-testid="select-discount-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percent">Percent (%)</SelectItem>
                  <SelectItem value="fixed">Fixed Amount</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {bankAccounts && bankAccounts.length > 0 && (
            <div>
              <Label>Bank Account</Label>
              <Select value={bankAccountId ? String(bankAccountId) : "none"} onValueChange={v => setBankAccountId(v === "none" ? null : Number(v))}>
                <SelectTrigger data-testid="select-bank-account">
                  <SelectValue placeholder="Select bank account" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">-- No bank info --</SelectItem>
                  {bankAccounts.map(b => (
                    <SelectItem key={b.id} value={String(b.id)}>
                      {b.bankName} ({b.currency}){b.isDefault ? " [Default]" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="pt-3 border-t space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span data-testid="text-subtotal">{subtotal.toLocaleString()} {currency}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Discount</span>
                <span className="text-destructive" data-testid="text-discount">-{discountAmount.toLocaleString()} {currency}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-1">
              <span>Total</span>
              <span data-testid="text-total">{total.toLocaleString()} {currency}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div>
        <Label htmlFor="notes">Notes</Label>
        <Textarea
          id="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Additional notes for this quote..."
          data-testid="input-notes"
        />
      </div>

      <div className="flex gap-2 pb-8">
        <Button
          className="flex-1"
          variant="outline"
          onClick={() => createMutation.mutate("draft")}
          disabled={!clientName || items.every(i => !i.description) || createMutation.isPending}
          data-testid="button-save-draft"
        >
          <Save className="w-4 h-4 mr-1" />
          Save Draft
        </Button>
        <Button
          className="flex-1"
          onClick={() => createMutation.mutate("sent")}
          disabled={!clientName || items.every(i => !i.description) || createMutation.isPending}
          data-testid="button-send-quote"
        >
          Send Quote
        </Button>
      </div>
    </div>
  );
}
