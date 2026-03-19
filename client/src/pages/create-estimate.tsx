import { useState, useEffect } from "react";
import { useRoute, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Trash2, ArrowLeft, Save, Calculator } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Estimate, Customer, EstimateItem } from "@shared/schema";

const CURRENCIES = ["TRY", "USD", "EUR", "GBP", "AED", "SAR"];

function newItem(): EstimateItem { return { name: "", qty: 1, price: 0, unit: "", note: "" }; }

export default function CreateEstimatePage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [matchEdit, paramsEdit] = useRoute<{ id: string }>("/estimates/:id/edit");
  const editId = matchEdit ? parseInt(paramsEdit!.id) : null;

  const { data: existing, isLoading: loadingExisting } = useQuery<Estimate>({
    queryKey: ["/api/estimates", editId],
    queryFn: async () => {
      const res = await fetch(`/api/estimates/${editId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    enabled: !!editId,
  });

  const { data: customers } = useQuery<Customer[]>({ queryKey: ["/api/customers"] });

  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [customerId, setCustomerId] = useState<string>("");
  const [currency, setCurrency] = useState("TRY");
  const [validUntil, setValidUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<EstimateItem[]>([newItem()]);

  useEffect(() => {
    if (existing) {
      setTitle(existing.title);
      setClientName(existing.clientName);
      setClientEmail(existing.clientEmail || "");
      setClientPhone(existing.clientPhone || "");
      setCustomerId(existing.customerId ? String(existing.customerId) : "");
      setCurrency(existing.currency);
      setValidUntil(existing.validUntil ? new Date(existing.validUntil).toISOString().split("T")[0] : "");
      setNotes(existing.notes || "");
      setItems((existing.items as EstimateItem[]).length > 0 ? existing.items as EstimateItem[] : [newItem()]);
    }
  }, [existing]);

  const subtotal = items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);

  const createMutation = useMutation({
    mutationFn: (data: any) => apiRequest("POST", "/api/estimates", data),
    onSuccess: async (res) => {
      const est = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/estimates"] });
      toast({ title: "Estimate created" });
      navigate(`/estimates/${est.id}`);
    },
    onError: (err: any) => toast({ title: "Failed to create", description: err.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => apiRequest("PATCH", `/api/estimates/${editId}`, data),
    onSuccess: async (res) => {
      queryClient.invalidateQueries({ queryKey: ["/api/estimates"] });
      queryClient.invalidateQueries({ queryKey: ["/api/estimates", editId] });
      toast({ title: "Estimate updated" });
      navigate(`/estimates/${editId}`);
    },
    onError: (err: any) => toast({ title: "Failed to update", description: err.message, variant: "destructive" }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !clientName.trim()) {
      toast({ title: "Title and client name are required", variant: "destructive" });
      return;
    }
    const validItems = items.filter(i => i.name.trim());
    const payload = {
      title, clientName, clientEmail: clientEmail || null, clientPhone: clientPhone || null,
      customerId: customerId ? parseInt(customerId) : null,
      items: validItems, currency, validUntil: validUntil || null, notes: notes || null,
    };
    if (editId) updateMutation.mutate(payload);
    else createMutation.mutate(payload);
  };

  const updateItem = (idx: number, field: keyof EstimateItem, value: any) => {
    setItems(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item));
  };

  const addItem = () => setItems(prev => [...prev, newItem()]);
  const removeItem = (idx: number) => setItems(prev => prev.filter((_, i) => i !== idx));

  const onCustomerSelect = (val: string) => {
    setCustomerId(val);
    if (val && customers) {
      const c = customers.find(c => c.id === parseInt(val));
      if (c) {
        setClientName(c.name);
        setClientEmail(c.email || "");
        setClientPhone(c.phone || "");
      }
    }
  };

  if (loadingExisting) return <div className="p-8 flex items-center justify-center"><Skeleton className="h-12 w-48" /></div>;

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(editId ? `/estimates/${editId}` : "/estimates")} data-testid="button-back-estimate">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">{editId ? "Edit Estimate" : "New Estimate"}</h1>
          <p className="text-sm text-muted-foreground">Quick price offer for your client</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Basic Info</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="est-title">Estimate Title *</Label>
              <Input id="est-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Website Redesign Estimate" required data-testid="input-estimate-title" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="est-customer">Customer (optional)</Label>
                <Select value={customerId} onValueChange={onCustomerSelect}>
                  <SelectTrigger id="est-customer" data-testid="select-estimate-customer">
                    <SelectValue placeholder="Select customer..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {(customers || []).map(c => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="est-currency">Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger id="est-currency" data-testid="select-estimate-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="est-client">Client Name *</Label>
                <Input id="est-client" value={clientName} onChange={e => setClientName(e.target.value)} placeholder="Client name" required data-testid="input-estimate-client" />
              </div>
              <div>
                <Label htmlFor="est-email">Email</Label>
                <Input id="est-email" type="email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} placeholder="email@example.com" data-testid="input-estimate-email" />
              </div>
              <div>
                <Label htmlFor="est-phone">Phone</Label>
                <Input id="est-phone" value={clientPhone} onChange={e => setClientPhone(e.target.value)} placeholder="+90..." data-testid="input-estimate-phone" />
              </div>
            </div>
            <div>
              <Label htmlFor="est-valid">Valid Until</Label>
              <Input id="est-valid" type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} data-testid="input-estimate-valid-until" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Line Items</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {items.map((item, idx) => (
              <div key={idx} className="grid gap-2 p-3 rounded-lg border bg-muted/20" data-testid={`estimate-item-${idx}`}>
                <div className="grid gap-2 sm:grid-cols-5">
                  <div className="sm:col-span-2">
                    <Input value={item.name} onChange={e => updateItem(idx, "name", e.target.value)} placeholder="Item name" data-testid={`input-item-name-${idx}`} />
                  </div>
                  <div>
                    <Input type="number" min="0" step="0.01" value={item.qty} onChange={e => updateItem(idx, "qty", parseFloat(e.target.value) || 0)} placeholder="Qty" data-testid={`input-item-qty-${idx}`} />
                  </div>
                  <div>
                    <Input type="number" min="0" step="0.01" value={item.price} onChange={e => updateItem(idx, "price", parseFloat(e.target.value) || 0)} placeholder="Unit price" data-testid={`input-item-price-${idx}`} />
                  </div>
                  <div className="flex gap-1">
                    <Input value={item.unit || ""} onChange={e => updateItem(idx, "unit", e.target.value)} placeholder="Unit" data-testid={`input-item-unit-${idx}`} />
                    {items.length > 1 && (
                      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-destructive flex-shrink-0" onClick={() => removeItem(idx)} data-testid={`button-remove-item-${idx}`}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <Input value={item.note || ""} onChange={e => updateItem(idx, "note", e.target.value)} placeholder="Optional note..." className="text-xs h-8" data-testid={`input-item-note-${idx}`} />
                  <span className="text-sm font-semibold ml-3 tabular-nums flex-shrink-0">
                    {((Number(item.price) || 0) * (Number(item.qty) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                  </span>
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={addItem} className="gap-1.5 w-full" data-testid="button-add-item">
              <Plus className="w-4 h-4" /> Add Item
            </Button>
            <div className="flex justify-end pt-2 border-t">
              <div className="text-right">
                <p className="text-sm text-muted-foreground">Total</p>
                <p className="text-2xl font-bold" data-testid="text-estimate-subtotal">
                  {subtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Notes</CardTitle></CardHeader>
          <CardContent>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Additional notes or terms..." className="resize-none min-h-[80px]" data-testid="textarea-estimate-notes" />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate(editId ? `/estimates/${editId}` : "/estimates")}>Cancel</Button>
          <Button type="submit" disabled={isPending} className="gap-1.5" data-testid="button-save-estimate">
            <Save className="w-4 h-4" />
            {isPending ? "Saving..." : editId ? "Update Estimate" : "Save Estimate"}
          </Button>
        </div>
      </form>
    </div>
  );
}
