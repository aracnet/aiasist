import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Plus, Trash2, ArrowLeft, Save, Package, ChevronDown, ChevronUp, X } from "lucide-react";
import type { QuoteItem, Product, BankAccount, Customer, QuoteAddress, AppSettings } from "@shared/schema";

const INCOTERMS = ["EXW", "FCA", "CPT", "CIP", "DAP", "DPU", "DDP", "FAS", "FOB", "CFR", "CIF"];

function parseTaxRate(label: string): number {
  const match = label.match(/%(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

const DEFAULT_TAX_TYPES = ["KDV %1", "KDV %10", "KDV %18", "KDV %20", "Tax Free"];

function ProductAutocomplete({ value, onChange, onSelect }: {
  value: string;
  onChange: (v: string) => void;
  onSelect: (p: Product) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const { data: results } = useQuery<Product[]>({
    queryKey: ["/api/products/search", q],
    queryFn: async () => {
      const res = await fetch(`/api/products/search?q=${encodeURIComponent(q)}`);
      return res.json();
    },
    enabled: open && q.length > 0,
  });

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={ref} className="relative flex-1 min-w-0">
      <Input
        placeholder="Type to search products..."
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setQ(e.target.value);
          if (e.target.value.length > 0) setOpen(true);
          else setOpen(false);
        }}
        onFocus={() => { if (value.length > 0) { setQ(value); setOpen(true); } }}
        data-testid="input-item-autocomplete"
      />
      {open && results && results.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-popover border rounded-md shadow-lg z-50 max-h-40 overflow-y-auto">
          {results.map(p => (
            <button
              key={p.id}
              className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors flex justify-between items-center"
              onClick={() => { onSelect(p); setOpen(false); }}
              data-testid={`autocomplete-option-${p.id}`}
            >
              <span className="truncate">{p.sku ? `[${p.sku}] ` : ""}{p.name}</span>
              <span className="text-muted-foreground ml-2 whitespace-nowrap">{Number(p.listPrice).toLocaleString(undefined, { maximumFractionDigits: 3 })} {p.priceCurrency}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CustomerAutocomplete({ onSelect, placeholder }: { onSelect: (c: Customer) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: results } = useQuery<Customer[]>({
    queryKey: ["/api/customers/search", q],
    queryFn: async () => {
      const res = await fetch(`/api/customers/search?q=${encodeURIComponent(q)}`);
      return res.json();
    },
    enabled: open,
  });

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={ref} className="relative">
      <Input
        placeholder={placeholder || "Search customers..."}
        value={q}
        onChange={e => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        data-testid="input-customer-search"
      />
      {open && results && results.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-popover border rounded-md shadow-lg z-50 max-h-40 overflow-y-auto">
          {results.map(c => (
            <button
              key={c.id}
              className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors"
              onClick={() => { onSelect(c); setOpen(false); setQ(c.name); }}
              data-testid={`customer-option-${c.id}`}
            >
              <span className="font-medium">{c.name}</span>
              {c.contactPerson && <span className="text-muted-foreground ml-2">{c.contactPerson}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AddressDisplay({ addr }: { addr: QuoteAddress }) {
  if (!Object.values(addr).some(v => v)) return null;
  return (
    <div className="text-sm space-y-0.5 mt-2 p-3 bg-muted/50 rounded-md" data-testid="display-address">
      {addr.name && <p className="font-medium">{addr.name}</p>}
      {addr.contactPerson && <p className="text-muted-foreground">{addr.contactPerson}</p>}
      {addr.address && <p>{addr.address}</p>}
      {(addr.city || addr.country || addr.postalCode) && (
        <p>{[addr.city, addr.postalCode, addr.country].filter(Boolean).join(", ")}</p>
      )}
      {(addr.phone || addr.email) && (
        <p className="text-muted-foreground">{[addr.phone, addr.email].filter(Boolean).join(" | ")}</p>
      )}
    </div>
  );
}

export default function CreateQuote() {
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [isEditRoute, editParams] = useRoute<{ id: string }>("/quotes/:id/edit");
  const editId = isEditRoute ? editParams?.id : null;

  // Tracks the estimate ID this document was converted from, so we can clean it up after creation
  const fromEstimateRef = useRef<string | null>(null);

  const { data: settings } = useQuery<AppSettings>({ queryKey: ["/api/settings"] });
  const taxTypes = settings?.taxTypes || DEFAULT_TAX_TYPES;
  const TAX_OPTIONS = taxTypes.map(label => ({ label, rate: parseTaxRate(label) }));

  const { data: existingQuote } = useQuery<any>({
    queryKey: ["/api/quotes", editId],
    queryFn: async () => {
      const res = await fetch(`/api/quotes/${editId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch quote");
      return res.json();
    },
    enabled: !!editId,
  });

  const [quoteType, setQuoteType] = useState("proforma");
  const [docNumber, setDocNumber] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [billTo, setBillTo] = useState<QuoteAddress>({});
  const [shipTo, setShipTo] = useState<QuoteAddress>({});
  const [shipSameAsBill, setShipSameAsBill] = useState(true);
  const [currency, setCurrency] = useState("TRY");
  const [currencyInitialized, setCurrencyInitialized] = useState(false);
  const [notes, setNotes] = useState("");
  const [bankAccountId, setBankAccountId] = useState<number | null>(null);
  const [deliveryTerms, setDeliveryTerms] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [items, setItems] = useState<QuoteItem[]>([
    { description: "", quantity: 1, unitPrice: 0, unit: "Adet", discount: 0, discountType: "percent", taxRate: 18, taxLabel: "KDV %18" },
  ]);
  const [expandedItem, setExpandedItem] = useState<number | null>(0);

  const { data: bankAccounts } = useQuery<BankAccount[]>({ queryKey: ["/api/bank-accounts"] });

  useEffect(() => {
    if (settings?.defaultCurrency && !currencyInitialized) {
      setCurrency(settings.defaultCurrency);
      setCurrencyInitialized(true);
    }
  }, [settings, currencyInitialized]);

  useEffect(() => {
    if (bankAccounts && bankAccounts.length > 0 && bankAccountId === null && !existingQuote) {
      const defaultBank = bankAccounts.find(b => b.isDefault);
      if (defaultBank) setBankAccountId(defaultBank.id);
    }
  }, [bankAccounts, bankAccountId, existingQuote]);

  const [contactPersons, setContactPersons] = useState<Array<{ id: number; name: string; title?: string | null; email?: string | null; phone?: string | null }>>([]);

  useEffect(() => {
    if (customerId) {
      fetch(`/api/customers/${customerId}/contacts`, { credentials: "include" })
        .then(r => r.json())
        .then(data => setContactPersons(Array.isArray(data) ? data : []))
        .catch(() => setContactPersons([]));
    } else {
      setContactPersons([]);
    }
  }, [customerId]);

  useEffect(() => {
    if (editId) return;
    const params = new URLSearchParams(window.location.search);
    const urlCustomerId = params.get("customerId");
    const urlFromEstimate = params.get("fromEstimate");

    if (urlFromEstimate) {
      fromEstimateRef.current = urlFromEstimate;
      fetch(`/api/estimates/${urlFromEstimate}`, { credentials: "include" })
        .then(r => r.json())
        .then(estimate => {
          if (!estimate || estimate.error) return;
          setClientName(estimate.clientName || "");
          setBillTo(estimate.billTo || { name: estimate.clientName });
          if (estimate.items && Array.isArray(estimate.items) && estimate.items.length > 0) {
            setItems(estimate.items.map((item: any) => ({
              description: item.description || "",
              quantity: Number(item.qty || item.quantity || 1),
              unitPrice: Number(item.price || item.unitPrice || 0),
              unit: item.unit || "Adet",
              discount: 0,
              discountType: "percent" as const,
              taxRate: Number(item.taxRate || 0),
              taxLabel: item.taxLabel || "Tax Free",
            })));
          }
        })
        .catch(() => {});
    } else if (urlCustomerId) {
      fetch(`/api/customers/${urlCustomerId}`, { credentials: "include" })
        .then(r => r.json())
        .then(c => {
          if (!c || c.error) return;
          setCustomerId(c.id);
          setClientName(c.name);
          setClientEmail(c.email || "");
          setClientPhone(c.phone || "");
          setBillTo({
            name: c.name,
            contactPerson: c.contactPerson || undefined,
            address: c.address || undefined,
            city: c.city || undefined,
            country: c.country || undefined,
            postalCode: c.postalCode || undefined,
            phone: c.phone || undefined,
            email: c.email || undefined,
          });
        })
        .catch(() => {});
    }
  }, [editId]);

  useEffect(() => {
    if (!existingQuote) return;
    const q = existingQuote;
    setQuoteType(q.type || "proforma");
    setDocNumber(q.docNumber || "");
    setClientName(q.clientName || "");
    setClientEmail(q.clientEmail || "");
    setClientPhone(q.clientPhone || "");
    setCustomerId(q.customerId || null);
    setBillTo(q.billTo || {});
    setShipTo(q.shipTo || {});
    setShipSameAsBill(!q.shipTo || !Object.values(q.shipTo || {}).some(v => v));
    setCurrency(q.currency || "TRY");
    setCurrencyInitialized(true);
    setNotes(q.notes || "");
    setBankAccountId(q.bankAccountId || null);
    setDeliveryTerms(q.deliveryTerms || "");
    setPaymentTerms(q.paymentTerms || "");
    setDeliveryDate(q.deliveryDate || "");
    if (q.items && q.items.length > 0) setItems(q.items);
  }, [existingQuote]);

  const selectBillToCustomer = useCallback((c: Customer) => {
    setCustomerId(c.id);
    setClientName(c.name);
    setClientEmail(c.email || "");
    setClientPhone(c.phone || "");
    setBillTo({
      name: c.name,
      contactPerson: c.contactPerson || undefined,
      address: c.address || undefined,
      city: c.city || undefined,
      country: c.country || undefined,
      postalCode: c.postalCode || undefined,
      phone: c.phone || undefined,
      email: c.email || undefined,
    });
  }, []);

  const selectShipToCustomer = useCallback((c: Customer) => {
    setShipTo({
      name: c.name,
      contactPerson: c.contactPerson || undefined,
      address: c.address || undefined,
      city: c.city || undefined,
      country: c.country || undefined,
      postalCode: c.postalCode || undefined,
      phone: c.phone || undefined,
      email: c.email || undefined,
    });
  }, []);

  const clearBillTo = () => {
    setCustomerId(null);
    setClientName("");
    setClientEmail("");
    setClientPhone("");
    setBillTo({});
  };

  const clearShipTo = () => {
    setShipTo({});
  };

  const addItem = () => {
    const newItem: QuoteItem = { description: "", quantity: 1, unitPrice: 0, unit: "Adet", discount: 0, discountType: "percent", taxRate: 18, taxLabel: "KDV %18" };
    setItems([...items, newItem]);
    setExpandedItem(items.length);
  };

  const removeItem = (index: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index));
      if (expandedItem === index) setExpandedItem(null);
    }
  };

  const updateItem = (index: number, field: keyof QuoteItem, value: any) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };
    setItems(updated);
  };

  const selectProduct = (index: number, product: Product) => {
    const taxMatch = TAX_OPTIONS.find(t => t.label === product.taxType);
    const updated = [...items];
    updated[index] = {
      ...updated[index],
      description: product.name,
      unitPrice: Number(product.listPrice),
      unit: product.stockUnit || "Adet",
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
      taxRate: taxMatch ? taxMatch.rate : (updated[index].taxRate || 0),
      taxLabel: product.taxType || updated[index].taxLabel,
    };
    setItems(updated);
    if (product.priceCurrency) setCurrency(product.priceCurrency);
  };

  const getItemNet = (item: QuoteItem) => {
    const gross = item.quantity * item.unitPrice;
    const disc = item.discount ? (item.discountType === "fixed" ? item.discount : gross * ((item.discount || 0) / 100)) : 0;
    return gross - disc;
  };

  const getItemTax = (item: QuoteItem) => {
    const net = getItemNet(item);
    return item.taxRate ? net * (item.taxRate / 100) : 0;
  };

  const subtotal = items.reduce((sum, item) => {
    if (item.optional) return sum;
    return sum + getItemNet(item);
  }, 0);

  const taxTotal = items.reduce((sum, item) => {
    if (item.optional) return sum;
    return sum + getItemTax(item);
  }, 0);

  const total = subtotal + taxTotal;

  const buildPayload = (status: string) => {
    const validItems = items
      .filter(item => item.description.trim() !== "")
      .map(item => ({ ...item, description: item.description.trim() }));
    if (validItems.length === 0) throw new Error("Please add at least one item with a description");
    return {
      clientName: billTo.name || clientName,
      clientEmail: billTo.email || clientEmail || null,
      clientPhone: billTo.phone || clientPhone || null,
      customerId,
      type: quoteType,
      docNumber: docNumber.trim() || undefined,
      billTo: Object.values(billTo).some(v => v) ? billTo : null,
      shipTo: shipSameAsBill ? (Object.values(billTo).some(v => v) ? billTo : null) : (Object.values(shipTo).some(v => v) ? shipTo : null),
      items: validItems, discount: 0, discountType: "percent", currency, notes, status,
      bankAccountId,
      deliveryTerms: deliveryTerms || null,
      paymentTerms: paymentTerms || null,
      deliveryDate: deliveryDate || null,
    };
  };

  const warnIfNoCustomer = () => {
    if (quoteType === "invoice" && !customerId) {
      toast({
        title: "No customer linked",
        description: "This invoice won't be recorded as a financial transaction until a customer is selected.",
        variant: "default",
      });
    }
  };

  const createMutation = useMutation({
    mutationFn: async (status: string) => {
      const payload = buildPayload(status);
      type QuotePostBody = ReturnType<typeof buildPayload> & { force?: boolean };
      const post = (body: QuotePostBody) =>
        fetch("/api/quotes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          credentials: "include",
        });
      let res = await post(payload);
      if (res.status === 409) {
        const dupBody = await res.json();
        const candidates: Array<{ name: string; city?: string | null }> = dupBody.duplicateCandidates || [];
        const summary = candidates
          .slice(0, 5)
          .map(c => `• ${c.name}${c.city ? ` — ${c.city}` : ""}`)
          .join("\n");
        const proceed = window.confirm(
          `Olası mükerrer müşteri tespit edildi:\n\n${summary}\n\nYine de bu isimle belge oluşturmak istiyor musunuz?\n(İptal ederek üstteki müşteri listesinden mevcut müşteriyi seçebilirsiniz.)`
        );
        if (!proceed) {
          throw new Error("Cancelled — duplicate suspected");
        }
        res = await post({ ...payload, force: true });
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `${res.status}: ${res.statusText}`);
      }
      return res.json();
    },
    onSuccess: async (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      // If converted from an estimate, delete the estimate and its pipeline deals
      if (fromEstimateRef.current) {
        try {
          await apiRequest("POST", `/api/estimates/${fromEstimateRef.current}/convert`, {});
          queryClient.invalidateQueries({ queryKey: ["/api/estimates"] });
          queryClient.invalidateQueries({ queryKey: ["/api/pipeline/deals"] });
        } catch {
          // Non-critical: don't block navigation if cleanup fails
        }
        fromEstimateRef.current = null;
      }
      toast({ title: "Document created successfully" });
      navigate(`/quotes/${data.id}`);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/quotes/${editId}`, buildPayload("draft"));
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", editId] });
      toast({ title: "Document updated" });
      navigate(`/quotes/${data.id}`);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-6 md:p-8 space-y-5 max-w-4xl mx-auto">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => navigate("/quotes")} data-testid="button-back">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <h1 className="text-2xl font-bold" data-testid="text-create-title">{editId ? "Edit Draft" : "New Document"}</h1>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex flex-col items-end">
            <Input
              value={docNumber}
              onChange={e => setDocNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16))}
              placeholder={quoteType === "invoice" ? "IYYYYMMDDXXX" : "PIYYYYMMDDXXX"}
              className="w-44 h-9 text-sm font-mono"
              maxLength={16}
              data-testid="input-doc-number"
            />
            <span className="text-xs text-muted-foreground mt-0.5">Leave blank to auto-generate</span>
          </div>
          <Select value={quoteType} onValueChange={setQuoteType}>
            <SelectTrigger className="w-36" data-testid="select-quote-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="proforma">Proforma</SelectItem>
              <SelectItem value="invoice">Invoice</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Bill To</CardTitle>
            {billTo.name && (
              <Button variant="ghost" size="icon" onClick={clearBillTo} data-testid="button-clear-billto">
                <X className="w-4 h-4" />
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!billTo.name ? (
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Search and select a customer</Label>
              <CustomerAutocomplete onSelect={selectBillToCustomer} placeholder="Type to search customers..." />
            </div>
          ) : (
            <>
              <AddressDisplay addr={billTo} />
              {contactPersons.length > 0 && (
                <div className="mt-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">Contact Person</Label>
                  <Select
                    value={billTo.contactPerson || "none"}
                    onValueChange={v => setBillTo(prev => ({ ...prev, contactPerson: v === "none" ? undefined : v }))}
                  >
                    <SelectTrigger className="h-8 text-sm" data-testid="select-contact-person">
                      <SelectValue placeholder="Select contact person" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">-- Default --</SelectItem>
                      {contactPersons.map(cp => (
                        <SelectItem key={cp.id} value={cp.name}>
                          {cp.name}{cp.title ? ` (${cp.title})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Ship To</CardTitle>
            {!shipSameAsBill && shipTo.name && (
              <Button variant="ghost" size="icon" onClick={clearShipTo} data-testid="button-clear-shipto">
                <X className="w-4 h-4" />
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <Switch checked={shipSameAsBill} onCheckedChange={setShipSameAsBill} id="ship-same" data-testid="switch-ship-same" />
            <Label htmlFor="ship-same" className="text-sm">Same as Bill To</Label>
          </div>

          {!shipSameAsBill && (
            !shipTo.name ? (
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Search and select a customer</Label>
                <CustomerAutocomplete onSelect={selectShipToCustomer} placeholder="Type to search customers..." />
              </div>
            ) : (
              <AddressDisplay addr={shipTo} />
            )
          )}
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
          {items.map((item, index) => {
            const isExpanded = expandedItem === index;
            const lineNet = getItemNet(item);
            const lineTax = getItemTax(item);
            return (
              <div key={index} className="border rounded-md overflow-visible">
                <div className="p-3 flex flex-col gap-2">
                  <div className="flex gap-2 items-start">
                    <ProductAutocomplete
                      value={item.description}
                      onChange={(v) => updateItem(index, "description", v)}
                      onSelect={(p) => selectProduct(index, p)}
                    />
                    <Button size="icon" variant="ghost" onClick={() => setExpandedItem(isExpanded ? null : index)} data-testid={`button-expand-item-${index}`}>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => removeItem(index)} disabled={items.length <= 1} data-testid={`button-remove-item-${index}`}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-2 items-center">
                    <div className="w-20">
                      <Input type="number" step="0.001" placeholder="Qty" value={item.quantity} onChange={(e) => updateItem(index, "quantity", Number(e.target.value))} min={0.001} data-testid={`input-item-qty-${index}`} />
                    </div>
                    <div className="w-20">
                      <Select value={item.unit || "Adet"} onValueChange={v => updateItem(index, "unit", v)}>
                        <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {["Adet", "Metre", "Set", "Kg", "Litre", "Paket", "Kutu", "M2", "M3"].map(u =>
                            <SelectItem key={u} value={u}>{u}</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="w-28">
                      <Input type="number" step="0.001" placeholder="Price" value={item.unitPrice} onChange={(e) => updateItem(index, "unitPrice", Number(e.target.value))} min={0} data-testid={`input-item-price-${index}`} />
                    </div>
                    <span className="text-sm font-medium whitespace-nowrap">{lineNet.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currency}</span>
                  </div>

                  {isExpanded && (
                    <div className="pt-2 border-t space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <Label className="text-xs">Discount</Label>
                          <Input type="number" step="0.01" value={item.discount || 0} onChange={e => updateItem(index, "discount", Number(e.target.value))} min={0} data-testid={`input-item-discount-${index}`} />
                        </div>
                        <div>
                          <Label className="text-xs">Disc. Type</Label>
                          <Select value={item.discountType || "percent"} onValueChange={v => updateItem(index, "discountType", v)}>
                            <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="percent">%</SelectItem>
                              <SelectItem value="fixed">Fixed</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Tax</Label>
                          <Select value={item.taxLabel || "KDV %18"} onValueChange={v => {
                            const opt = TAX_OPTIONS.find(t => t.label === v);
                            const updated2 = [...items];
                            updated2[index] = { ...updated2[index], taxRate: opt?.rate ?? 0, taxLabel: v };
                            setItems(updated2);
                          }}>
                            <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {TAX_OPTIONS.map(t => <SelectItem key={t.label} value={t.label}>{t.label}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex items-end">
                          <div className="text-xs text-muted-foreground">
                            <span>Tax: {lineTax.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currency}</span>
                          </div>
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={item.optional || false} onChange={(e) => updateItem(index, "optional", e.target.checked)} data-testid={`checkbox-item-optional-${index}`} />
                        Optional item
                      </label>
                      {item.hsCode && (
                        <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
                          <span>HS: {item.hsCode}</span>
                          {item.originCountry && <span>Origin: {item.originCountry}</span>}
                          {item.grossWeight && <span>Weight: {item.grossWeight} {item.weightUnit || "kg"}</span>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Terms & Pricing</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <Label>Currency</Label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger data-testid="select-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="TRY">TRY</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="EUR">EUR</SelectItem>
                  <SelectItem value="GBP">GBP</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Delivery Terms</Label>
              <Select value={deliveryTerms} onValueChange={setDeliveryTerms}>
                <SelectTrigger data-testid="select-delivery-terms"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">-- None --</SelectItem>
                  {INCOTERMS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Delivery Date</Label>
              <Input value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} placeholder="e.g. 2026-04-15 or 4 weeks" data-testid="input-delivery-date" />
            </div>
          </div>
          <div>
            <Label>Payment Terms</Label>
            <Input value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} placeholder="e.g. 30 days net, 50% advance" data-testid="input-payment-terms" />
          </div>

          {bankAccounts && bankAccounts.length > 0 && (
            <div>
              <Label>Bank Account</Label>
              <Select value={bankAccountId ? String(bankAccountId) : "none"} onValueChange={v => setBankAccountId(v === "none" ? null : Number(v))}>
                <SelectTrigger data-testid="select-bank-account"><SelectValue placeholder="Select bank account" /></SelectTrigger>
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
              <span data-testid="text-subtotal">{subtotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currency}</span>
            </div>
            {taxTotal > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Tax</span>
                <span data-testid="text-tax-total">{taxTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currency}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-1">
              <span>Total</span>
              <span data-testid="text-total">{total.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currency}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div>
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Additional notes for this quote..." data-testid="input-notes" />
      </div>

      <div className="flex gap-2 pb-8">
        {editId ? (
          <Button className="flex-1" onClick={() => { warnIfNoCustomer(); updateMutation.mutate(); }} disabled={!billTo.name || items.every(i => !i.description) || updateMutation.isPending} data-testid="button-update-draft">
            <Save className="w-4 h-4 mr-1" />
            {updateMutation.isPending ? "Saving..." : "Update Draft"}
          </Button>
        ) : (
          <>
            <Button className="flex-1" variant="outline" onClick={() => { warnIfNoCustomer(); createMutation.mutate("draft"); }} disabled={!billTo.name || items.every(i => !i.description) || createMutation.isPending} data-testid="button-save-draft">
              <Save className="w-4 h-4 mr-1" />
              Save Draft
            </Button>
            <Button className="flex-1" onClick={() => { warnIfNoCustomer(); createMutation.mutate("sent"); }} disabled={!billTo.name || items.every(i => !i.description) || createMutation.isPending} data-testid="button-send-quote">
              Send Quote
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
