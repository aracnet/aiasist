import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Plus, Search, Users, Pencil, Trash2, Building2, User, ArrowUpDown, Globe, X, Phone, Mail, MapPin, FileText, ChevronRight, UserPlus, ScanLine, Loader2, TrendingUp, TrendingDown, XCircle, AlertTriangle } from "lucide-react";
import { SiLinkedin, SiInstagram, SiFacebook } from "react-icons/si";
import type { Customer, AppSettings, BankAccount, Transaction, Quote } from "@shared/schema";

type TransactionWithDetails = Transaction & {
  bankAccountName?: string;
  documentNumber?: string;
};

const COUNTRIES = [
  "Turkey", "United States", "United Kingdom", "Germany", "France", "Italy", "Spain",
  "Netherlands", "Belgium", "Austria", "Switzerland", "Sweden", "Norway", "Denmark",
  "Finland", "Poland", "Czech Republic", "Romania", "Greece", "Portugal",
  "Russia", "Ukraine", "China", "Japan", "South Korea", "India", "Indonesia",
  "Thailand", "Vietnam", "Philippines", "Malaysia", "Singapore", "Taiwan",
  "Australia", "New Zealand", "Canada", "Mexico", "Brazil", "Argentina", "Colombia",
  "Chile", "Saudi Arabia", "UAE", "Qatar", "Kuwait", "Israel", "Egypt",
  "South Africa", "Nigeria", "Kenya", "Morocco", "Tunisia",
];

type SortField = "name" | "type" | "created";
type SortDir = "asc" | "desc";

type ContactPerson = {
  id: number;
  customerId: number;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  createdAt: string;
};

type SimilarCustomerMatch = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  type: string;
  matchScore: number;
  matchReason: "exact" | "exact-normalized" | "substring" | "fuzzy";
};

const MATCH_REASON_LABEL: Record<SimilarCustomerMatch["matchReason"], string> = {
  "exact": "Exact name match",
  "exact-normalized": "Same name after ignoring suffixes/accents",
  "substring": "Name overlaps with an existing customer",
  "fuzzy": "Very similar spelling",
};

function CustomerForm({ customer, onClose, onSelectExisting }: { customer?: Customer; onClose: () => void; onSelectExisting?: (id: number) => void }) {
  const { toast } = useToast();
  const [type, setType] = useState(customer?.type || "corporate");
  const [name, setName] = useState(customer?.name || "");
  const [contactPerson, setContactPerson] = useState(customer?.contactPerson || "");
  const [email, setEmail] = useState(customer?.email || "");
  const [phone, setPhone] = useState(customer?.phone || "");
  const [fax, setFax] = useState((customer as any)?.fax || "");
  const [address, setAddress] = useState(customer?.address || "");
  const [city, setCity] = useState(customer?.city || "");
  const [country, setCountry] = useState(customer?.country || "");
  const [postalCode, setPostalCode] = useState(customer?.postalCode || "");
  const [taxId, setTaxId] = useState(customer?.taxId || "");
  const [website, setWebsite] = useState(customer?.website || "");
  const [linkedin, setLinkedin] = useState(customer?.linkedin || "");
  const [instagram, setInstagram] = useState(customer?.instagram || "");
  const [facebook, setFacebook] = useState(customer?.facebook || "");
  const [tags, setTags] = useState<string[]>(customer?.tags || []);
  const [notes, setNotes] = useState(customer?.notes || "");
  const [scanning, setScanning] = useState(false);

  const handleScanBusinessCard = () => {
    const input = document.getElementById("business-card-file-input") as HTMLInputElement;
    if (input) input.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setScanning(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          resolve(result.split(",")[1]);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const res = await apiRequest("POST", "/api/ai/extract-customer-image", {
        imageBase64: base64,
        mimeType: file.type,
      });
      const data = await res.json();

      if (data.error) throw new Error(data.error);

      if (data.type) setType(data.type);
      if (data.name) setName(data.name);
      if (data.contactPerson) setContactPerson(data.contactPerson);
      if (data.email) setEmail(data.email);
      if (data.phone) setPhone(data.phone);
      if (data.fax) setFax(data.fax);
      if (data.address) setAddress(data.address);
      if (data.city) setCity(data.city);
      if (data.country) setCountry(data.country);
      if (data.postalCode) setPostalCode(data.postalCode);
      if (data.taxId) setTaxId(data.taxId);
      if (data.website) setWebsite(data.website);
      if (data.linkedin) setLinkedin(data.linkedin);
      if (data.notes) setNotes(data.notes);

      toast({
        title: "Kartvizit bilgileri dolduruldu — lütfen kontrol edin",
        description: "Yapay zeka hata yapabilir, bilgileri doğrulamayı unutmayın.",
      });
    } catch (err: any) {
      toast({
        title: "Kartvizit okunamadı",
        description: err.message || "Görüntüden veri çıkarılamadı. Lütfen tekrar deneyin.",
        variant: "destructive",
      });
    } finally {
      setScanning(false);
    }
  };

  const { data: settings } = useQuery<AppSettings>({ queryKey: ["/api/settings"] });
  const availableTags = settings?.customerTags || [];

  const [debouncedName, setDebouncedName] = useState(name);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedName(name), 350);
    return () => clearTimeout(t);
  }, [name]);

  const trimmedDebouncedName = debouncedName.trim();
  const { data: similarMatches = [] } = useQuery<SimilarCustomerMatch[]>({
    queryKey: ["/api/customers/similar", trimmedDebouncedName, customer?.id ?? null],
    queryFn: async () => {
      const params = new URLSearchParams({ name: trimmedDebouncedName });
      if (customer?.id) params.set("excludeId", String(customer.id));
      const res = await fetch(`/api/customers/similar?${params.toString()}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: trimmedDebouncedName.length >= 2,
  });

  const toggleTag = (tag: string) => {
    setTags(tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag]);
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const data = {
        type, name,
        contactPerson: contactPerson || null,
        email: email || null, phone: phone || null,
        fax: fax || null,
        address: address || null, city: city || null,
        country: country || null, postalCode: postalCode || null,
        taxId: taxId || null, notes: notes || null,
        website: website || null,
        linkedin: linkedin || null,
        instagram: instagram || null,
        facebook: facebook || null,
        tags,
      };
      if (customer) {
        await apiRequest("PATCH", `/api/customers/${customer.id}`, data);
        return;
      }
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        credentials: "include",
      });
      if (res.status === 409) {
        const body = await res.json();
        const candidates: Array<{ name: string; city?: string | null; matchReason?: string }> = body.duplicateCandidates || [];
        const summary = candidates
          .slice(0, 5)
          .map(c => `• ${c.name}${c.city ? ` — ${c.city}` : ""}`)
          .join("\n");
        const proceed = window.confirm(
          `Olası mükerrer müşteri tespit edildi:\n\n${summary}\n\nYine de yeni müşteri olarak eklemek istiyor musunuz?`
        );
        if (!proceed) {
          throw new Error("Cancelled — duplicate suspected");
        }
        const retry = await fetch("/api/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...data, force: true }),
          credentials: "include",
        });
        if (!retry.ok) {
          const errBody = await retry.json().catch(() => ({}));
          throw new Error(errBody.error || `${retry.status}: ${retry.statusText}`);
        }
        return;
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `${res.status}: ${res.statusText}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      toast({ title: customer ? "Customer updated" : "Customer created" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
      <input
        id="business-card-file-input"
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
        data-testid="input-business-card-file"
      />
      {!customer && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          onClick={handleScanBusinessCard}
          disabled={scanning}
          data-testid="button-scan-business-card"
        >
          {scanning ? (
            <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Kartvizit okunuyor...</>
          ) : (
            <><ScanLine className="w-4 h-4 mr-2" />Kartvizit Tara</>
          )}
        </Button>
      )}
      <fieldset disabled={scanning} className="contents">
      <div>
        <Label>Type</Label>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger data-testid="select-customer-type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="corporate">Corporate</SelectItem>
            <SelectItem value="individual">Individual</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label>{type === "corporate" ? "Company Name" : "Full Name"} *</Label>
        <Input value={name} onChange={e => setName(e.target.value)} placeholder={type === "corporate" ? "Company name" : "Full name"} data-testid="input-customer-name" />
        {similarMatches.length > 0 && (
          <div
            className="mt-2 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm"
            data-testid="warning-similar-customers"
          >
            <div className="flex items-start gap-2 mb-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium text-amber-900 dark:text-amber-200">
                  Possible duplicate{similarMatches.length > 1 ? "s" : ""} found
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300/90">
                  Click a name below to open the existing customer instead of creating a new one.
                </p>
              </div>
            </div>
            <ul className="space-y-1.5">
              {similarMatches.map(m => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectExisting) onSelectExisting(m.id);
                      else onClose();
                    }}
                    className="w-full text-left rounded px-2 py-1.5 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                    data-testid={`button-similar-customer-${m.id}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-amber-950 dark:text-amber-100 truncate">{m.name}</span>
                      <Badge variant="outline" className="text-[10px] border-amber-400 text-amber-800 dark:text-amber-200 shrink-0">
                        {MATCH_REASON_LABEL[m.matchReason]}
                      </Badge>
                    </div>
                    <div className="text-xs text-amber-800/80 dark:text-amber-300/80 truncate">
                      {[m.email, m.phone, m.city].filter(Boolean).join(" · ") || "No contact info"}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {type === "corporate" && (
        <div>
          <Label>Contact Person</Label>
          <Input value={contactPerson} onChange={e => setContactPerson(e.target.value)} placeholder="Contact person" data-testid="input-customer-contact" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Email</Label>
          <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="email@example.com" data-testid="input-customer-email" />
        </div>
        <div>
          <Label>Phone</Label>
          <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+90 555 123 4567" data-testid="input-customer-phone" />
        </div>
      </div>
      <div>
        <Label>Fax</Label>
        <Input value={fax} onChange={e => setFax(e.target.value)} placeholder="+90 212 123 4567" data-testid="input-customer-fax" />
      </div>
      <div>
        <Label>Tax ID / VKN</Label>
        <Input value={taxId} onChange={e => setTaxId(e.target.value)} placeholder="Tax ID" data-testid="input-customer-taxid" />
      </div>
      <div>
        <Label>Address</Label>
        <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Full address" data-testid="input-customer-address" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <Label>City</Label>
          <Input value={city} onChange={e => setCity(e.target.value)} placeholder="City" data-testid="input-customer-city" />
        </div>
        <div>
          <Label>Country</Label>
          <Select value={country || "none"} onValueChange={v => setCountry(v === "none" ? "" : v)}>
            <SelectTrigger data-testid="select-customer-country"><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">-- Select --</SelectItem>
              {COUNTRIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Postal Code</Label>
          <Input value={postalCode} onChange={e => setPostalCode(e.target.value)} placeholder="Zip" data-testid="input-customer-postal" />
        </div>
      </div>

      <p className="text-sm font-medium text-muted-foreground pt-2 border-t">Web & Social</p>
      <div>
        <Label>Website</Label>
        <Input value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://example.com" data-testid="input-customer-website" />
      </div>
      <div>
        <Label>LinkedIn</Label>
        <Input value={linkedin} onChange={e => setLinkedin(e.target.value)} placeholder="https://linkedin.com/company/..." data-testid="input-customer-linkedin" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Instagram</Label>
          <Input value={instagram} onChange={e => setInstagram(e.target.value)} placeholder="@username" data-testid="input-customer-instagram" />
        </div>
        <div>
          <Label>Facebook</Label>
          <Input value={facebook} onChange={e => setFacebook(e.target.value)} placeholder="facebook.com/..." data-testid="input-customer-facebook" />
        </div>
      </div>

      {availableTags.length > 0 && (
        <>
          <p className="text-sm font-medium text-muted-foreground pt-2 border-t">Tags</p>
          <div className="flex flex-wrap gap-2">
            {availableTags.map(tag => (
              <Badge
                key={tag}
                variant={tags.includes(tag) ? "default" : "outline"}
                className="cursor-pointer text-sm py-1 px-2"
                onClick={() => toggleTag(tag)}
                data-testid={`tag-toggle-${tag.replace(/\s/g, "-")}`}
              >
                {tag}
                {tags.includes(tag) && <X className="w-3 h-3 ml-1" />}
              </Badge>
            ))}
          </div>
        </>
      )}

      <div>
        <Label>Notes</Label>
        <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Additional notes..." data-testid="input-customer-notes" />
      </div>

      <Button className="w-full" onClick={() => mutation.mutate()} disabled={!name || mutation.isPending || scanning} data-testid="button-save-customer">
        {mutation.isPending ? "Saving..." : (customer ? "Update Customer" : "Add Customer")}
      </Button>
      </fieldset>
    </div>
  );
}

function ContactPersonForm({ customerId, contact, onClose }: { customerId: number; contact?: ContactPerson; onClose: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(contact?.name || "");
  const [title, setTitle] = useState(contact?.title || "");
  const [email, setEmail] = useState(contact?.email || "");
  const [phone, setPhone] = useState(contact?.phone || "");

  const mutation = useMutation({
    mutationFn: async () => {
      const data = { name, title: title || null, email: email || null, phone: phone || null };
      if (contact) {
        await apiRequest("PATCH", `/api/customers/${customerId}/contacts/${contact.id}`, data);
      } else {
        await apiRequest("POST", `/api/customers/${customerId}/contacts`, data);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers", customerId, "contacts"] });
      toast({ title: contact ? "Contact updated" : "Contact added" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-3 p-3 border rounded-lg bg-muted/30">
      <div>
        <Label className="text-xs">Name *</Label>
        <Input value={name} onChange={e => setName(e.target.value)} placeholder="Full name" className="h-8 text-sm" data-testid="input-contact-name" />
      </div>
      <div>
        <Label className="text-xs">Title / Role</Label>
        <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. CEO, Procurement Manager" className="h-8 text-sm" data-testid="input-contact-title" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-xs">Email</Label>
          <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="email@..." className="h-8 text-sm" data-testid="input-contact-email" />
        </div>
        <div>
          <Label className="text-xs">Phone</Label>
          <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+1 555..." className="h-8 text-sm" data-testid="input-contact-phone" />
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => mutation.mutate()} disabled={!name || mutation.isPending} data-testid="button-save-contact">
          {mutation.isPending ? "Saving..." : (contact ? "Update" : "Add Contact")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose} data-testid="button-cancel-contact">Cancel</Button>
      </div>
    </div>
  );
}

function PaymentDialog({
  customerId,
  type,
  open,
  onClose,
}: {
  customerId: number;
  type: "payment" | "refund";
  open: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [bankAccountId, setBankAccountId] = useState("");
  const [documentId, setDocumentId] = useState("");

  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({ queryKey: ["/api/bank-accounts"] });
  const { data: openInvoices = [] } = useQuery<Quote[]>({
    queryKey: ["/api/quotes", "customer", customerId, "open-invoices"],
    queryFn: async () => {
      const res = await fetch(`/api/quotes?customerId=${customerId}`, { credentials: "include" });
      if (!res.ok) return [];
      const data = await res.json();
      const all: Quote[] = Array.isArray(data) ? data : data.quotes || [];
      return all.filter(q => q.type === "invoice" && ["sent", "viewed", "approved"].includes(q.status ?? ""));
    },
  });

  const selectedAccount = bankAccounts.find(acc => String(acc.id) === bankAccountId);

  const mutation = useMutation({
    mutationFn: async () => {
      const endpoint = type === "payment" ? "/api/transactions/payment" : "/api/transactions/refund";
      const payload: Record<string, unknown> = {
        customerId,
        date: new Date(date).toISOString(),
        amount: parseFloat(amount),
        currency: selectedAccount?.currency ?? "USD",
        bankAccountId: parseInt(bankAccountId),
      };
      if (documentId && documentId !== "none") {
        payload.documentId = parseInt(documentId);
      }
      await apiRequest("POST", endpoint, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers", customerId, "transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      toast({ title: type === "payment" ? "Payment recorded" : "Refund recorded" });
      onClose();
      setAmount("");
      setBankAccountId("");
      setDocumentId("");
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const title = type === "payment" ? "Receive Payment" : "Issue Refund";

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {type === "refund" && (
            <p className="text-sm text-muted-foreground bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3 py-2">
              This will decrease the bank account balance.
            </p>
          )}
          <div>
            <Label>Date *</Label>
            <Input type="date" value={date} onChange={e => setDate(e.target.value)} data-testid={`input-${type}-date`} />
          </div>
          <div>
            <Label>Amount *</Label>
            <Input type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" data-testid={`input-${type}-amount`} />
          </div>
          <div>
            <Label>Bank Account *</Label>
            <Select value={bankAccountId} onValueChange={setBankAccountId}>
              <SelectTrigger data-testid={`select-${type}-bank`}><SelectValue placeholder="Select bank account" /></SelectTrigger>
              <SelectContent>
                {bankAccounts.map(acc => (
                  <SelectItem key={acc.id} value={String(acc.id)}>
                    {acc.nickname || acc.bankName} ({acc.currency})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Linked Invoice (optional)</Label>
            <Select value={documentId || "none"} onValueChange={v => setDocumentId(v === "none" ? "" : v)}>
              <SelectTrigger data-testid={`select-${type}-invoice`}><SelectValue placeholder="None" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {openInvoices.map((q) => (
                  <SelectItem key={q.id} value={String(q.id)}>
                    {q.docNumber || `#${q.id}`} — {q.clientName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            className="w-full"
            onClick={() => mutation.mutate()}
            disabled={!amount || !bankAccountId || mutation.isPending}
            data-testid={`button-confirm-${type}`}
          >
            {mutation.isPending ? "Saving..." : title}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AccountStatementTab({ customer, open }: { customer: Customer; open: boolean }) {
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<number | null>(null);
  const { toast } = useToast();

  const { data: transactions = [], isLoading } = useQuery<TransactionWithDetails[]>({
    queryKey: ["/api/customers", customer.id, "transactions"],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customer.id}/transactions`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: open,
  });

  const deleteTransactionMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/transactions/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers", customer.id, "transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      toast({ title: "Transaction deleted" });
      setConfirmDeleteTxId(null);
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
      setConfirmDeleteTxId(null);
    },
  });

  const summary = useMemo(() => {
    let totalInvoiced = 0;
    let totalPaid = 0;
    for (const tx of transactions) {
      const amt = parseFloat(tx.amount);
      if (tx.type === "INVOICE_ISSUED") totalInvoiced += amt;
      if (tx.type === "PAYMENT_RECEIVED") totalPaid += amt;
      if (tx.type === "REFUND_ISSUED") totalPaid -= amt;
    }
    return { totalInvoiced, totalPaid, outstanding: totalInvoiced - totalPaid };
  }, [transactions]);

  const txWithBalance = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    let running = 0;
    return sorted.map(tx => {
      const amt = parseFloat(tx.amount);
      if (tx.type === "INVOICE_ISSUED") running += amt;
      else if (tx.type === "PAYMENT_RECEIVED") running -= amt;
      else if (tx.type === "REFUND_ISSUED") running += amt;
      return { ...tx, runningBalance: running };
    }).reverse();
  }, [transactions]);

  const TYPE_LABELS: Record<string, string> = {
    INVOICE_ISSUED: "Invoice",
    PAYMENT_RECEIVED: "Payment",
    REFUND_ISSUED: "Refund",
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3 border rounded-lg bg-card">
          <p className="text-xs text-muted-foreground mb-1">Total Invoiced</p>
          <p className="font-semibold text-sm tabular-nums" data-testid="text-total-invoiced">
            {summary.totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
        <div className="p-3 border rounded-lg bg-card">
          <p className="text-xs text-muted-foreground mb-1">Total Paid</p>
          <p className="font-semibold text-sm text-emerald-600 dark:text-emerald-400 tabular-nums" data-testid="text-total-paid">
            {summary.totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
        <div className="p-3 border rounded-lg bg-card">
          <p className="text-xs text-muted-foreground mb-1">Outstanding</p>
          <p className={`font-semibold text-sm tabular-nums ${summary.outstanding > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground"}`} data-testid="text-outstanding">
            {summary.outstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="flex-1 h-8 text-xs" onClick={() => setPaymentDialogOpen(true)} data-testid="button-receive-payment">
          <TrendingUp className="w-3.5 h-3.5 mr-1 text-emerald-500" />
          Receive Payment
        </Button>
        <Button size="sm" variant="outline" className="flex-1 h-8 text-xs" onClick={() => setRefundDialogOpen(true)} data-testid="button-issue-refund">
          <TrendingDown className="w-3.5 h-3.5 mr-1 text-rose-500" />
          Issue Refund
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>
      ) : txWithBalance.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">No transactions yet.</p>
      ) : (
        <div className="border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-muted/40 border-b">
                  <th className="px-2 py-2 text-left font-medium text-muted-foreground">Date</th>
                  <th className="px-2 py-2 text-left font-medium text-muted-foreground">Type</th>
                  <th className="px-2 py-2 text-left font-medium text-muted-foreground">Invoice</th>
                  <th className="px-2 py-2 text-left font-medium text-muted-foreground">Bank</th>
                  <th className="px-2 py-2 text-right font-medium text-muted-foreground">Amount</th>
                  <th className="px-2 py-2 text-right font-medium text-muted-foreground">Balance</th>
                  <th className="px-2 py-2 w-8"></th>
                </tr>
              </thead>
              <tbody>
                {txWithBalance.map(tx => {
                  const isInvoice = tx.type === "INVOICE_ISSUED";
                  const isPayment = tx.type === "PAYMENT_RECEIVED";
                  const isDeletable = tx.type === "PAYMENT_RECEIVED" || tx.type === "REFUND_ISSUED";
                  return (
                    <tr key={tx.id} className="border-b last:border-0 hover:bg-muted/20" data-testid={`row-stmt-${tx.id}`}>
                      <td className="px-2 py-2 text-muted-foreground whitespace-nowrap">
                        {new Date(tx.date).toLocaleDateString()}
                      </td>
                      <td className="px-2 py-2">
                        <span className={`font-medium ${isPayment ? "text-emerald-600 dark:text-emerald-400" : !isInvoice ? "text-rose-600 dark:text-rose-400" : ""}`}>
                          {TYPE_LABELS[tx.type] || tx.type}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-muted-foreground">
                        {tx.documentNumber || (tx.documentId ? `#${tx.documentId}` : "—")}
                      </td>
                      <td className="px-2 py-2 text-muted-foreground">
                        {tx.bankAccountName || (tx.bankAccountId ? `#${tx.bankAccountId}` : "—")}
                      </td>
                      <td className={`px-2 py-2 text-right tabular-nums font-medium ${isPayment ? "text-emerald-600 dark:text-emerald-400" : !isInvoice ? "text-rose-600 dark:text-rose-400" : ""}`}>
                        {isPayment ? "+" : !isInvoice ? "-" : ""}
                        {parseFloat(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className={`px-2 py-2 text-right tabular-nums ${tx.runningBalance > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {tx.runningBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-1 py-1 text-center">
                        {isDeletable && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            onClick={() => setConfirmDeleteTxId(tx.id)}
                            data-testid={`button-delete-tx-${tx.id}`}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <PaymentDialog customerId={customer.id} type="payment" open={paymentDialogOpen} onClose={() => setPaymentDialogOpen(false)} />
      <PaymentDialog customerId={customer.id} type="refund" open={refundDialogOpen} onClose={() => setRefundDialogOpen(false)} />

      <AlertDialog open={confirmDeleteTxId !== null} onOpenChange={v => { if (!v) setConfirmDeleteTxId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the entry and reverse the bank account balance. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-tx">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (confirmDeleteTxId !== null) deleteTransactionMutation.mutate(confirmDeleteTxId); }}
              disabled={deleteTransactionMutation.isPending}
              data-testid="button-confirm-delete-tx"
            >
              {deleteTransactionMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CustomerSheet({ customer, open, onClose, onEdit, onDelete, defaultTab = "profile" }: {
  customer: Customer;
  open: boolean;
  onClose: () => void;
  onEdit: (c: Customer) => void;
  onDelete: (id: number) => void;
  defaultTab?: string;
}) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [showContactForm, setShowContactForm] = useState(false);
  const [editingContact, setEditingContact] = useState<ContactPerson | undefined>();

  const { data: contacts, isLoading: contactsLoading } = useQuery<ContactPerson[]>({
    queryKey: ["/api/customers", customer.id, "contacts"],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customer.id}/contacts`, { credentials: "include" });
      return res.json();
    },
    enabled: open,
  });

  const { data: recentQuotes } = useQuery<Quote[]>({
    queryKey: ["/api/quotes", "customer", customer.id],
    queryFn: async () => {
      const res = await fetch(`/api/quotes?customerId=${customer.id}`, { credentials: "include" });
      if (!res.ok) return [];
      const data = await res.json();
      return (Array.isArray(data) ? data : data.quotes || []).slice(0, 5);
    },
    enabled: open,
  });

  const deleteContactMutation = useMutation({
    mutationFn: async (contactId: number) => {
      await apiRequest("DELETE", `/api/customers/${customer.id}/contacts/${contactId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers", customer.id, "contacts"] });
      toast({ title: "Contact removed" });
    },
  });

  const statusColor: Record<string, string> = {
    draft: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    sent: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
    viewed: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    rejected: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  };

  return (
    <Sheet open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto" data-testid="sheet-customer-profile">
        <SheetHeader className="pb-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <SheetTitle className="text-xl" data-testid="text-sheet-customer-name">{customer.name}</SheetTitle>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant="secondary" className="text-xs">
                  {customer.type === "corporate" ? "Corporate" : "Individual"}
                </Badge>
                {customer.tags && customer.tags.map(tag => (
                  <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
                ))}
              </div>
            </div>
            <div className="flex gap-1">
              <Button size="icon" variant="ghost" onClick={() => onEdit(customer)} data-testid={`button-sheet-edit-${customer.id}`}>
                <Pencil className="w-4 h-4" />
              </Button>
              <Button size="icon" variant="ghost" onClick={() => { if (confirm("Delete this customer?")) { onDelete(customer.id); onClose(); } }} data-testid={`button-sheet-delete-${customer.id}`}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </SheetHeader>

        <Tabs defaultValue={defaultTab} className="w-full">
          <TabsList className="w-full grid grid-cols-4 mb-4">
            <TabsTrigger value="profile" data-testid="tab-sheet-profile" className="text-xs">Profile</TabsTrigger>
            <TabsTrigger value="contacts" data-testid="tab-sheet-contacts" className="text-xs">Contacts</TabsTrigger>
            <TabsTrigger value="documents" data-testid="tab-sheet-documents" className="text-xs">Documents</TabsTrigger>
            <TabsTrigger value="statement" data-testid="tab-sheet-statement" className="text-xs"><span className="sm:hidden">Statement</span><span className="hidden sm:inline">Account Statement</span></TabsTrigger>
          </TabsList>

          {/* Profile Tab */}
          <TabsContent value="profile" className="space-y-4 mt-0">
            <div className="space-y-2 text-sm">
              {customer.contactPerson && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <User className="w-3.5 h-3.5 flex-shrink-0" />
                  <span data-testid="text-sheet-contact-person">{customer.contactPerson}</span>
                </div>
              )}
              {customer.email && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Mail className="w-3.5 h-3.5 flex-shrink-0" />
                  <a href={`mailto:${customer.email}`} className="text-primary hover:underline" data-testid="link-sheet-email">{customer.email}</a>
                </div>
              )}
              {customer.phone && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="w-3.5 h-3.5 flex-shrink-0" />
                  <span data-testid="text-sheet-phone">{customer.phone}</span>
                </div>
              )}
              {(customer.address || customer.city || customer.country) && (
                <div className="flex items-start gap-2 text-muted-foreground">
                  <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span data-testid="text-sheet-address">{[customer.address, customer.city, customer.postalCode, customer.country].filter(Boolean).join(", ")}</span>
                </div>
              )}
              {customer.taxId && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <FileText className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Tax ID: {customer.taxId}</span>
                </div>
              )}
              <div className="flex items-center gap-3 pt-1">
                {customer.website && (
                  <a href={customer.website.startsWith("http") ? customer.website : `https://${customer.website}`} target="_blank" rel="noopener noreferrer" className="text-primary" data-testid="link-sheet-website">
                    <Globe className="w-4 h-4" />
                  </a>
                )}
                {customer.linkedin && (
                  <a href={customer.linkedin.startsWith("http") ? customer.linkedin : `https://${customer.linkedin}`} target="_blank" rel="noopener noreferrer" className="text-[#0A66C2]">
                    <SiLinkedin className="w-4 h-4" />
                  </a>
                )}
                {customer.instagram && (
                  <a href={customer.instagram.startsWith("http") ? customer.instagram : `https://instagram.com/${customer.instagram.replace("@", "")}`} target="_blank" rel="noopener noreferrer" className="text-[#E4405F]">
                    <SiInstagram className="w-4 h-4" />
                  </a>
                )}
                {customer.facebook && (
                  <a href={customer.facebook.startsWith("http") ? customer.facebook : `https://facebook.com/${customer.facebook}`} target="_blank" rel="noopener noreferrer" className="text-[#1877F2]">
                    <SiFacebook className="w-4 h-4" />
                  </a>
                )}
              </div>
              {customer.notes && (
                <p className="text-muted-foreground text-xs mt-2 p-2 bg-muted/50 rounded-md" data-testid="text-sheet-notes">{customer.notes}</p>
              )}
            </div>
          </TabsContent>

          {/* Contacts Tab */}
          <TabsContent value="contacts" className="mt-0">
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold">Contact Persons</p>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setShowContactForm(true); setEditingContact(undefined); }} data-testid="button-add-contact-person">
                  <UserPlus className="w-3 h-3 mr-1" />
                  Add
                </Button>
              </div>

              {(showContactForm && !editingContact) && (
                <div className="mb-3">
                  <ContactPersonForm
                    customerId={customer.id}
                    onClose={() => setShowContactForm(false)}
                  />
                </div>
              )}

              {contactsLoading ? (
                <div className="space-y-2">{[1, 2].map(i => <Skeleton key={i} className="h-14 w-full rounded-md" />)}</div>
              ) : contacts && contacts.length > 0 ? (
                <div className="space-y-2">
                  {contacts.map(cp => (
                    <div key={cp.id} data-testid={`contact-person-${cp.id}`}>
                      {editingContact?.id === cp.id ? (
                        <ContactPersonForm
                          customerId={customer.id}
                          contact={cp}
                          onClose={() => setEditingContact(undefined)}
                        />
                      ) : (
                        <div className="flex items-start justify-between gap-2 p-2.5 border rounded-md bg-card">
                          <div className="min-w-0">
                            <p className="text-sm font-medium" data-testid={`text-contact-name-${cp.id}`}>{cp.name}</p>
                            {cp.title && <p className="text-xs text-muted-foreground">{cp.title}</p>}
                            <div className="flex gap-3 mt-0.5">
                              {cp.email && <a href={`mailto:${cp.email}`} className="text-xs text-primary hover:underline">{cp.email}</a>}
                              {cp.phone && <span className="text-xs text-muted-foreground">{cp.phone}</span>}
                            </div>
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditingContact(cp); setShowContactForm(false); }} data-testid={`button-edit-contact-${cp.id}`}>
                              <Pencil className="w-3 h-3" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { if (confirm("Remove this contact?")) deleteContactMutation.mutate(cp.id); }} data-testid={`button-delete-contact-${cp.id}`}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-3">No contact persons added yet.</p>
              )}
            </div>
          </TabsContent>

          {/* Documents Tab */}
          <TabsContent value="documents" className="mt-0">
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold">Recent Documents</p>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { navigate(`/quotes/new?customerId=${customer.id}`); onClose(); }} data-testid="button-new-quote-for-customer">
                  <Plus className="w-3 h-3 mr-1" />
                  New Quote
                </Button>
              </div>
              {recentQuotes && recentQuotes.length > 0 ? (
                <div className="space-y-2">
                  {recentQuotes.map((q) => (
                    <button
                      key={q.id}
                      className="w-full flex items-center justify-between p-2.5 border rounded-md bg-card hover:bg-muted/50 transition-colors text-left"
                      onClick={() => { navigate(`/quotes/${q.id}`); onClose(); }}
                      data-testid={`recent-quote-${q.id}`}
                    >
                      <div>
                        <p className="text-sm font-medium">{q.docNumber || `#${q.id}`}</p>
                        <p className="text-xs text-muted-foreground">{new Date(q.createdAt).toLocaleDateString()}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor[q.status ?? "draft"] || ""}`}>{q.status}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-3">No documents yet.</p>
              )}
            </div>
          </TabsContent>

          {/* Account Statement Tab */}
          <TabsContent value="statement" className="mt-0">
            <AccountStatementTab customer={customer} open={open} />
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}

export default function Customers() {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editCustomer, setEditCustomer] = useState<Customer | undefined>();
  const [sortField, setSortField] = useState<SortField>("created");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [filterType, setFilterType] = useState("all");
  const [filterTag, setFilterTag] = useState("all");
  const [sheetCustomer, setSheetCustomer] = useState<Customer | null>(null);
  const [sheetDefaultTab, setSheetDefaultTab] = useState<string>("profile");
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const searchStr = useSearch();

  const { data: allCustomers, isLoading } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  useEffect(() => {
    if (!allCustomers) return;
    const params = new URLSearchParams(searchStr);
    const idStr = params.get("openCustomerId");
    if (!idStr) return;
    const id = Number(idStr);
    const found = allCustomers.find(c => c.id === id);
    if (!found) return;
    const tab = params.get("tab") || "profile";
    setSheetCustomer(found);
    setSheetDefaultTab(tab);
    params.delete("openCustomerId");
    params.delete("tab");
    const remaining = params.toString();
    navigate(remaining ? `/customers?${remaining}` : "/customers", { replace: true });
  }, [allCustomers, searchStr, navigate]);

  const { data: docCounts = [] } = useQuery<{ customerId: number; estimates: number; proformas: number; invoices: number }[]>({
    queryKey: ["/api/customers/document-counts"],
  });

  const docCountMap = useMemo(() => {
    const map: Record<number, { estimates: number; proformas: number; invoices: number }> = {};
    for (const row of docCounts) {
      map[row.customerId] = { estimates: row.estimates, proformas: row.proformas, invoices: row.invoices };
    }
    return map;
  }, [docCounts]);

  const { data: settings } = useQuery<AppSettings>({ queryKey: ["/api/settings"] });
  const availableTags = settings?.customerTags || [];

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/customers/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      toast({ title: "Customer deleted" });
    },
  });

  const filtered = useMemo(() => {
    let list = allCustomers || [];

    if (search) {
      const q = search.toLowerCase();
      list = list.filter(c =>
        c.name.toLowerCase().includes(q) ||
        (c.contactPerson && c.contactPerson.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.phone && c.phone.includes(search))
      );
    }

    if (filterType !== "all") {
      list = list.filter(c => c.type === filterType);
    }

    if (filterTag !== "all") {
      list = list.filter(c => c.tags && c.tags.includes(filterTag));
    }

    list = [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "name": cmp = a.name.localeCompare(b.name); break;
        case "type": cmp = a.type.localeCompare(b.type); break;
        case "created": cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return list;
  }, [allCustomers, search, filterType, filterTag, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-customers-title">Customers</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage your client relationships</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditCustomer(undefined); }}>
          <DialogTrigger asChild>
            <Button size="sm" data-testid="button-add-customer">
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg" aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{editCustomer ? "Edit Customer" : "New Customer"}</DialogTitle>
            </DialogHeader>
            <CustomerForm
              customer={editCustomer}
              onClose={() => { setDialogOpen(false); setEditCustomer(undefined); }}
              onSelectExisting={(id) => {
                const found = (allCustomers || []).find(c => c.id === id);
                setDialogOpen(false);
                setEditCustomer(undefined);
                if (found) {
                  setSheetCustomer(found);
                  setSheetDefaultTab("profile");
                }
              }}
            />
          </DialogContent>
        </Dialog>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search customers..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
          data-testid="input-search-customers"
        />
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-32 h-8 text-xs" data-testid="filter-type">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="corporate">Corporate</SelectItem>
            <SelectItem value="individual">Individual</SelectItem>
          </SelectContent>
        </Select>

        {availableTags.length > 0 && (
          <Select value={filterTag} onValueChange={setFilterTag}>
            <SelectTrigger className="w-32 h-8 text-xs" data-testid="filter-tag">
              <SelectValue placeholder="Tag" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tags</SelectItem>
              {availableTags.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        )}

        <div className="flex gap-1 ml-auto">
          {(["name", "type", "created"] as SortField[]).map(f => (
            <Button
              key={f}
              variant={sortField === f ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs px-2"
              onClick={() => toggleSort(f)}
              data-testid={`sort-${f}`}
            >
              {f === "created" ? "Date" : f.charAt(0).toUpperCase() + f.slice(1)}
              {sortField === f && <ArrowUpDown className="w-3 h-3 ml-1" />}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2.5">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Users className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="font-medium mb-1">No customers found</p>
            <p className="text-sm text-muted-foreground">Add your first customer to get started.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map(customer => (
            <Card
              key={customer.id}
              className="transition-all duration-200 hover:shadow-md cursor-pointer"
              onClick={() => setSheetCustomer(customer)}
              data-testid={`card-customer-${customer.id}`}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {customer.type === "corporate" ? <Building2 className="w-4 h-4 text-muted-foreground flex-shrink-0" /> : <User className="w-4 h-4 text-muted-foreground flex-shrink-0" />}
                      <p className="font-medium" data-testid={`text-customer-name-${customer.id}`}>{customer.name}</p>
                      <Badge variant="secondary" className="text-xs">{customer.type === "corporate" ? "Corporate" : "Individual"}</Badge>
                      {customer.tags && customer.tags.map(tag => (
                        <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
                      ))}
                    </div>
                    <div className="text-sm text-muted-foreground mt-1 flex flex-wrap gap-x-3">
                      {customer.contactPerson && <span>{customer.contactPerson}</span>}
                      {customer.email && <span>{customer.email}</span>}
                      {customer.phone && <span>{customer.phone}</span>}
                    </div>
                    {customer.address && (
                      <p className="text-xs text-muted-foreground mt-1">{[customer.address, customer.city, customer.country].filter(Boolean).join(", ")}</p>
                    )}
                    {(() => {
                      const counts = docCountMap[customer.id];
                      if (!counts) return null;
                      const total = counts.estimates + counts.proformas + counts.invoices;
                      if (total === 0) return null;
                      return (
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap" data-testid={`doc-counts-${customer.id}`}>
                          {counts.estimates > 0 && (
                            <Badge variant="outline" className="text-xs px-1.5 py-0 h-5">
                              Est: {counts.estimates}
                            </Badge>
                          )}
                          {counts.proformas > 0 && (
                            <Badge variant="outline" className="text-xs px-1.5 py-0 h-5">
                              Pro: {counts.proformas}
                            </Badge>
                          )}
                          {counts.invoices > 0 && (
                            <Badge variant="outline" className="text-xs px-1.5 py-0 h-5">
                              Inv: {counts.invoices}
                            </Badge>
                          )}
                        </div>
                      );
                    })()}
                    <div className="flex items-center gap-2 mt-1">
                      {customer.website && (
                        <a href={customer.website.startsWith("http") ? customer.website : `https://${customer.website}`} target="_blank" rel="noopener noreferrer" className="text-primary" onClick={e => e.stopPropagation()}>
                          <Globe className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {customer.linkedin && (
                        <a href={customer.linkedin.startsWith("http") ? customer.linkedin : `https://${customer.linkedin}`} target="_blank" rel="noopener noreferrer" className="text-[#0A66C2]" onClick={e => e.stopPropagation()}>
                          <SiLinkedin className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {customer.instagram && (
                        <a href={customer.instagram.startsWith("http") ? customer.instagram : `https://instagram.com/${customer.instagram.replace("@", "")}`} target="_blank" rel="noopener noreferrer" className="text-[#E4405F]" onClick={e => e.stopPropagation()}>
                          <SiInstagram className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {customer.facebook && (
                        <a href={customer.facebook.startsWith("http") ? customer.facebook : `https://facebook.com/${customer.facebook}`} target="_blank" rel="noopener noreferrer" className="text-[#1877F2]" onClick={e => e.stopPropagation()}>
                          <SiFacebook className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Button size="icon" variant="ghost" onClick={e => { e.stopPropagation(); setEditCustomer(customer); setDialogOpen(true); }} data-testid={`button-edit-customer-${customer.id}`}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={e => { e.stopPropagation(); if (confirm("Delete this customer?")) deleteMutation.mutate(customer.id); }} data-testid={`button-delete-customer-${customer.id}`}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                    <ChevronRight className="w-4 h-4 text-muted-foreground self-center ml-1" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {sheetCustomer && (
        <CustomerSheet
          key={`${sheetCustomer.id}-${sheetDefaultTab}`}
          customer={sheetCustomer}
          open={!!sheetCustomer}
          onClose={() => { setSheetCustomer(null); setSheetDefaultTab("profile"); }}
          onEdit={c => { setEditCustomer(c); setDialogOpen(true); setSheetCustomer(null); setSheetDefaultTab("profile"); }}
          onDelete={id => deleteMutation.mutate(id)}
          defaultTab={sheetDefaultTab}
        />
      )}
    </div>
  );
}
