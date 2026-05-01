import { useState, useRef, useCallback, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useCan } from "@/hooks/use-can";
import { CanShow } from "@/components/can-show";
import { MaskedField } from "@/components/masked-field";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  ArrowLeft, Download, Trash2, Copy, Eye, Clock,
  MapPin, CreditCard, CalendarDays, Truck, Mail, MailOpen, MessageSquare, X, Receipt, Pencil, Search, Mic, MicOff, Files, Send, Paperclip, Bold, Italic, List, Loader2, Link2, Link2Off, TrendingUp,
} from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import type { Quote, QuoteView, BankAccount, QuoteAddress, QuoteComment, CompanyProfile, AppSettings, Product, Transaction } from "@shared/schema";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";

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

const PAYMENT_STATUS_OPTIONS = [
  { value: "paid",     label: "Paid",         className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  { value: "partial",  label: "Partial Paid",  className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  { value: "credited", label: "Credited",      className: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300" },
  { value: "free",     label: "Free",          className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  { value: "lc",       label: "LC",            className: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300" },
];

function PaymentStatusBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  const opt = PAYMENT_STATUS_OPTIONS.find(o => o.value === status);
  if (!opt) return null;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${opt.className}`}>
      {opt.label}
    </span>
  );
}

function AddressInfo({ label, addr }: { label: string; addr?: QuoteAddress | null }) {
  if (!addr || !Object.values(addr).some(v => v)) return null;
  return (
    <div>
      <p className="text-sm text-muted-foreground flex items-center gap-1 mb-1"><MapPin className="w-3 h-3" />{label}</p>
      {addr.name && <p className="font-medium text-sm">{addr.name}</p>}
      {addr.contactPerson && <p className="text-sm text-muted-foreground">{addr.contactPerson}</p>}
      {addr.address && <p className="text-sm">{addr.address}</p>}
      {(addr.city || addr.country) && <p className="text-sm">{[addr.city, addr.postalCode, addr.country].filter(Boolean).join(", ")}</p>}
    </div>
  );
}

export default function QuoteDetail() {
  const [, params] = useRoute("/quotes/:id");
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { canViewField, can } = useCan();
  // Permission gating below is recomputed once `data?.type` resolves so an
  // invoice row is policed against the "invoices" module (e.g. Finance has
  // invoices.edit but no deals.edit). Default to "deals" pre-load.
  const id = params?.id;
  const [newComment, setNewComment] = useState("");
  const [commentSearch, setCommentSearch] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
  const [rpDate, setRpDate] = useState(new Date().toISOString().slice(0, 10));
  const [rpAmount, setRpAmount] = useState("");
  const [rpBankAccountId, setRpBankAccountId] = useState("");
  const [rpNotes, setRpNotes] = useState("");
  const [emailRecipients, setEmailRecipients] = useState<string[]>([]);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailDraftLoading, setEmailDraftLoading] = useState(false);
  const [emailBcc, setEmailBcc] = useState("");
  const [emailContactPersons, setEmailContactPersons] = useState<{ id: number; name: string; email: string }[]>([]);
  const recognitionRef = useRef<any>(null);

  const emailEditor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false }),
    ],
    content: "",
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none min-h-[180px] p-3 focus:outline-none text-sm",
      },
    },
  });

  const handleSetLink = useCallback(() => {
    if (!emailEditor) return;
    const previousUrl = emailEditor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Enter URL", previousUrl ?? "https://");
    if (url === null) return;
    if (url === "") {
      emailEditor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      emailEditor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    }
  }, [emailEditor]);

  const { data, isLoading } = useQuery<Quote & { views: QuoteView[]; bankAccount?: BankAccount | null; createdByName: string | null }>({
    queryKey: ["/api/quotes", id],
    enabled: !!id,
  });

  const { data: comments = [] } = useQuery<QuoteComment[]>({
    queryKey: ["/api/quotes", id, "comments", commentSearch],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (commentSearch) params.set("search", commentSearch);
      const res = await fetch(`/api/quotes/${id}/comments?${params}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch comments");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: profile } = useQuery<CompanyProfile | null>({
    queryKey: ["/api/profile"],
  });

  const { data: currentUser } = useQuery<{ id: number; email: string; name: string }>({
    queryKey: ["/api/auth/me"],
  });

  const { data: smtpSettings } = useQuery<{ smtpUser: string; smtpPassSet: boolean; emailSignature?: string }>({
    queryKey: ["/api/profile/smtp"],
  });

  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ["/api/settings"],
  });

  const { data: allProducts = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: documentTransactions = [] } = useQuery<Transaction[]>({
    queryKey: ["/api/quotes", id, "transactions"],
    queryFn: async () => {
      const res = await fetch(`/api/quotes/${id}/transactions`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch transactions");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({ queryKey: ["/api/bank-accounts"] });

  const recordPaymentMutation = useMutation({
    mutationFn: async () => {
      const parsedAmount = parseFloat(rpAmount);
      if (!parsedAmount || parsedAmount <= 0 || isNaN(parsedAmount)) {
        throw new Error("Please enter a valid positive amount");
      }
      const parsedDate = new Date(rpDate);
      if (isNaN(parsedDate.getTime())) {
        throw new Error("Please enter a valid date");
      }
      const selectedAccount = bankAccounts.find(acc => String(acc.id) === rpBankAccountId);
      const payload: Record<string, unknown> = {
        customerId: data!.customerId,
        date: parsedDate.toISOString(),
        amount: parsedAmount,
        currency: selectedAccount?.currency ?? data!.currency ?? "USD",
        bankAccountId: parseInt(rpBankAccountId),
        documentId: parseInt(id!),
      };
      if (rpNotes.trim()) payload.notes = rpNotes.trim();
      await apiRequest("POST", "/api/transactions/payment", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id, "transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: "Payment recorded successfully" });
      setRecordPaymentOpen(false);
      setRpAmount("");
      setRpBankAccountId("");
      setRpNotes("");
      setRpDate(new Date().toISOString().slice(0, 10));
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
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
      toast({ title: "Document deleted" });
      navigate("/quotes");
    },
  });

  const convertMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/quotes/${id}/convert-to-invoice`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      toast({ title: "Converted to invoice successfully" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const addCommentMutation = useMutation({
    mutationFn: async (content: string) => {
      await apiRequest("POST", `/api/quotes/${id}/comments`, { content });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id, "comments"] });
      setNewComment("");
      toast({ title: "Comment added" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: async (commentId: number) => {
      await apiRequest("DELETE", `/api/quotes/${id}/comments/${commentId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id, "comments"] });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/quotes/${id}/duplicate`);
      return res.json();
    },
    onSuccess: (dup: Quote) => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      toast({ title: "Document duplicated", description: `Created as draft: ${dup.docNumber}` });
      navigate(`/quotes/${dup.id}`);
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const sendEmailMutation = useMutation({
    mutationFn: async ({ recipientEmail, subject, htmlBody, bcc }: { recipientEmail: string; subject: string; htmlBody: string; bcc?: string }) => {
      const res = await apiRequest("POST", `/api/quotes/${id}/send-email`, { recipientEmail, subject, htmlBody, ...(bcc ? { bcc } : {}) });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to send email");
      }
      return res.json();
    },
    onSuccess: () => {
      setEmailDialogOpen(false);
      toast({ title: "Email sent successfully", description: `PDF attached and sent to ${emailRecipients.join(", ")}` });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to send email", description: err.message, variant: "destructive" });
    },
  });

  const openEmailDialog = useCallback(async (q: Quote) => {
    const quoteTypeLabel = q.type === "invoice" ? "Invoice" : "Proforma Invoice";
    const docNum = q.docNumber || `#${q.id}`;
    setEmailSubject(`${quoteTypeLabel} ${docNum} — ${q.clientName}`);
    setEmailBcc(smtpSettings?.smtpUser || currentUser?.email || "");
    setEmailContactPersons([]);
    setEmailRecipients([]);

    const resolveCustomerId = async (): Promise<number | null> => {
      if (q.customerId) return q.customerId;
      if (!q.clientName) return null;
      try {
        const allRes = await fetch(`/api/customers`, { credentials: "include" });
        if (!allRes.ok) return null;
        const all: { id: number; name: string }[] = await allRes.json();
        const match = all.find(c => c.name.trim().toLowerCase() === q.clientName!.trim().toLowerCase());
        return match ? match.id : null;
      } catch {
        return null;
      }
    };

    const customerId = await resolveCustomerId();

    if (customerId) {
      try {
        const custRes = await fetch(`/api/customers/${customerId}`, { credentials: "include" });
        if (custRes.ok) {
          const cust = await custRes.json();
          if (cust.type === "corporate") {
            const cpRes = await fetch(`/api/customers/${customerId}/contacts`, { credentials: "include" });
            if (cpRes.ok) {
              const contacts: { id: number; name: string; email: string }[] = await cpRes.json();
              setEmailContactPersons(contacts.filter(c => c.email).map(c => ({ id: c.id, name: c.name, email: c.email })));
            }
          } else {
            const chips: { id: number; name: string; email: string }[] = [];
            if (cust.email) chips.push({ id: cust.id, name: cust.name, email: cust.email });
            setEmailContactPersons(chips);
            if (cust.email) setEmailRecipients([cust.email]);
          }
        } else if (q.clientEmail) {
          setEmailContactPersons([{ id: 0, name: q.clientName || "", email: q.clientEmail }]);
          setEmailRecipients([q.clientEmail]);
        }
      } catch {
        if (q.clientEmail) {
          setEmailContactPersons([{ id: 0, name: q.clientName || "", email: q.clientEmail }]);
          setEmailRecipients([q.clientEmail]);
        }
      }
    } else if (q.clientEmail) {
      setEmailContactPersons([{ id: 0, name: q.clientName || "", email: q.clientEmail }]);
      setEmailRecipients([q.clientEmail]);
    }

    setEmailDialogOpen(true);
    if (!emailEditor) return;
    emailEditor.commands.setContent("<p>Loading template...</p>");
    setEmailDraftLoading(true);
    try {
      const res = await apiRequest("POST", "/api/ai/draft-followup", { quoteId: Number(id), type: "email" });
      const data = await res.json();
      // Template response: { subject, body }; fallback for legacy { message }
      const bodyText: string = data.body || data.message || "";
      if (data.subject) setEmailSubject(data.subject);
      const html = bodyText
        .split(/\n{2,}/)
        .map(p => `<p>${p.replace(/\n/g, "<br>")}</p>`)
        .join("");
      const sig = smtpSettings?.emailSignature
        ? `<p></p><hr><p style="color:#6b7280;font-size:13px;">${smtpSettings.emailSignature.split("\n").map(l => l || "<br>").join("<br>")}</p>`
        : "";
      emailEditor.commands.setContent((html || "<p></p>") + sig);
    } catch {
      const sig = smtpSettings?.emailSignature
        ? `<p></p><hr><p style="color:#6b7280;font-size:13px;">${smtpSettings.emailSignature.split("\n").map(l => l || "<br>").join("<br>")}</p>`
        : "";
      emailEditor.commands.setContent("<p>Please write your email message here.</p>" + sig);
    } finally {
      setEmailDraftLoading(false);
    }
  }, [id, emailEditor, currentUser, smtpSettings]);

  const toggleVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({ title: "Not supported", description: "Voice input is not supported in this browser.", variant: "destructive" });
      return;
    }
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    let finalTranscript = newComment;
    recognition.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interim = event.results[i][0].transcript;
        }
      }
      setNewComment(finalTranscript + interim);
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.start();
    recognitionRef.current = recognition;
    setIsListening(true);
  };

  if (isLoading || !data) {
    return (
      <div className="p-4 space-y-4 max-w-4xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const quote = data;
  // Resolve the correct RBAC module from the document type. Quotes share a
  // table for proforma + invoice but the backend enforces different module
  // grants — UI gating must follow the same branch or roles like Finance
  // (invoices.* but no deals.edit) get incorrect buttons hidden.
  const quoteModule: "deals" | "invoices" = quote.type === "invoice" ? "invoices" : "deals";
  const canEditDeal = can(quoteModule, "edit");
  const canDeleteDeal = can(quoteModule, "delete");
  const canExportDeal = can(quoteModule, "export");
  const canSeeProfit = canViewField(quoteModule, "profit");
  const publicUrl = `${window.location.origin}/quote/${quote.publicId}`;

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

  const profitData = (() => {
    if (!appSettings || allProducts.length === 0) return null;
    const exchangeRates: Record<string, number> = (appSettings as any).exchangeRates || {};
    const defaultCurrency = appSettings.defaultCurrency || "TRY";
    const quoteCurrency = quote.currency || defaultCurrency;

    const convertToDefault = (amount: number, fromCurrency: string): number => {
      if (fromCurrency === defaultCurrency) return amount;
      const rate = exchangeRates[fromCurrency];
      if (!rate) return 0;
      return amount * rate;
    };

    const convertFromDefault = (amount: number, toCurrency: string): number => {
      if (toCurrency === defaultCurrency) return amount;
      const rate = exchangeRates[toCurrency];
      if (!rate) return 0;
      return amount / rate;
    };

    const items: any[] = quote.items || [];
    const productMap = new Map(allProducts.map(p => [p.id, p]));
    let hasCostData = false;
    let totalCostInQuoteCurrency = 0;

    for (const item of items) {
      if (!item.productId) continue;
      const product = productMap.get(Number(item.productId));
      if (!product || !product.costPrice || Number(product.costPrice) <= 0) continue;
      hasCostData = true;

      const costCurrency = (product as any).costCurrency || defaultCurrency;
      const unitCostInDefault = convertToDefault(Number(product.costPrice), costCurrency);
      const unitCostInQuote = convertFromDefault(unitCostInDefault, quoteCurrency);

      const gross = item.quantity * unitCostInQuote;
      const disc = item.discount ? (item.discountType === "fixed" ? item.discount : gross * (item.discount / 100)) : 0;
      const lineCost = gross - disc;
      totalCostInQuoteCurrency += lineCost;
    }

    if (!hasCostData) return null;

    const revenue = subtotal - (quote.discountType === "percent" ? subtotal * globalDiscount / 100 : globalDiscount);
    const profit = revenue - totalCostInQuoteCurrency;
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0;

    return { totalCost: totalCostInQuoteCurrency, revenue, profit, margin, currency: quoteCurrency };
  })();

  const quoteTypeLabel = quote.type === "invoice" ? "Invoice" : "Proforma Invoice";
  const companyName = profile?.companyName || "QuoteAI";
  const docNum = quote.docNumber || `#${quote.id}`;
  const totalStr = total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const shareWhatsApp = () => {
    const lines = [
      `📄 *${quoteTypeLabel} — ${docNum}*`,
      ``,
      `Dear *${quote.clientName}*,`,
      ``,
      `Your ${quoteTypeLabel.toLowerCase()} document has been prepared and is ready for your review.`,
      ``,
      `*Document No:* ${docNum}`,
      `*Total Amount:* ${totalStr} ${quote.currency}`,
      ...(quote.deliveryTerms && quote.deliveryTerms !== "none" ? [`*Delivery Terms:* ${quote.deliveryTerms}`] : []),
      ...(quote.deliveryDate ? [`*Delivery Date:* ${quote.deliveryDate}`] : []),
      ``,
      `Please use the link below to view, approve, or download your document as PDF:`,
      ``,
      publicUrl,
      ``,
      `Kind regards,`,
      `*${companyName}*`,
      ...(smtpSettings?.emailSignature
        ? [``, `--`, ...smtpSettings.emailSignature.split("\n")]
        : []),
    ];
    window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank");
  };

  const sendEmail = () => openEmailDialog(quote);

  const openEmailInApp = () => {
    const subject = encodeURIComponent(`${quoteTypeLabel} ${docNum} — ${quote.clientName}`);
    const bodyLines = [
      `Dear ${quote.clientName},`,
      ``,
      `Please find your ${quoteTypeLabel.toLowerCase()} details below:`,
      ``,
      `Document No: ${docNum}`,
      `Amount: ${totalStr} ${quote.currency}`,
      ...(quote.paymentTerms ? [`Payment Terms: ${quote.paymentTerms}`] : []),
      ...(quote.deliveryTerms && quote.deliveryTerms !== "none" ? [`Delivery Terms: ${quote.deliveryTerms}`] : []),
      ...(quote.deliveryDate ? [`Delivery Date: ${quote.deliveryDate}`] : []),
      ``,
      `View & approve online:`,
      publicUrl,
      ``,
      `Kind regards,`,
      companyName,
      ...(smtpSettings?.emailSignature
        ? [``, `--`, ...smtpSettings.emailSignature.split("\n")]
        : []),
    ];
    const to = encodeURIComponent(quote.clientEmail || "");
    window.location.href = `mailto:${to}?subject=${subject}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
  };

  const copyLink = () => {
    navigator.clipboard.writeText(publicUrl);
    toast({ title: "Link copied to clipboard" });
  };

  return (
    <div className="p-6 md:p-8 space-y-5 max-w-4xl mx-auto pb-8">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => navigate("/quotes")} data-testid="button-back-detail">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold truncate" data-testid="text-detail-client">{quote.clientName}</h1>
          <p className="text-sm text-muted-foreground font-mono" data-testid="text-detail-docnumber">
            {quote.docNumber || `${quoteTypeLabel} #${quote.id}`}
          </p>
        </div>
        <Badge variant="outline" data-testid="badge-quote-type">{quoteTypeLabel}</Badge>
        <Badge variant={statusColor(quote.status)} data-testid="badge-detail-status">
          {statusLabel(quote.status)}
        </Badge>
        <PaymentStatusBadge status={quote.paymentStatus} />
      </div>

      <div className="flex gap-2 flex-wrap items-center">
        <Select
          value={quote.type || "proforma"}
          onValueChange={(val) => {
            updateMutation.mutate({ type: val });
            toast({ title: `Type changed to ${val}` });
          }}
        >
          <SelectTrigger className="w-32 h-8 text-xs" data-testid="select-quote-type-detail">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="proforma">Proforma</SelectItem>
            <SelectItem value="invoice">Invoice</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={quote.status}
          onValueChange={(val) => {
            const updates: any = { status: val };
            if (val === "approved") updates.approvedAt = new Date().toISOString();
            updateMutation.mutate(updates);
            toast({ title: `Status changed to ${val}` });
          }}
        >
          <SelectTrigger className="w-36 h-8 text-xs" data-testid="select-quote-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="sent">Sent</SelectItem>
            <SelectItem value="viewed">Viewed</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={quote.paymentStatus ?? "none"}
          onValueChange={(val) => {
            updateMutation.mutate({ paymentStatus: val === "none" ? null : val });
            toast({ title: val === "none" ? "Payment status cleared" : `Payment: ${PAYMENT_STATUS_OPTIONS.find(o => o.value === val)?.label ?? val}` });
          }}
        >
          <SelectTrigger className="w-36 h-8 text-xs" data-testid="select-payment-status">
            <CreditCard className="w-3 h-3 mr-1 shrink-0 text-muted-foreground" />
            <SelectValue placeholder="Payment..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">— No payment status</SelectItem>
            {PAYMENT_STATUS_OPTIONS.map(o => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {quote.status === "draft" && canEditDeal && (
          <Button size="sm" variant="outline" onClick={() => navigate(`/quotes/${id}/edit`)} data-testid="button-edit-draft">
            <Pencil className="w-4 h-4 mr-1" />
            Edit
          </Button>
        )}
        <CanShow module="deals" action="create">
          <Button
            size="sm"
            variant="outline"
            onClick={() => duplicateMutation.mutate()}
            disabled={duplicateMutation.isPending}
            data-testid="button-duplicate-quote"
          >
            <Files className="w-4 h-4 mr-1" />
            {duplicateMutation.isPending ? "Copying..." : "Duplicate"}
          </Button>
        </CanShow>
        <Button size="sm" variant="outline" onClick={copyLink} data-testid="button-copy-link">
          <Copy className="w-4 h-4 mr-1" />
          Copy Link
        </Button>
        {canEditDeal && (
          <Button size="sm" variant="outline" onClick={sendEmail} data-testid="button-email">
            <Mail className="w-4 h-4 mr-1" />
            Email
          </Button>
        )}
        {canEditDeal && (
          <Button size="sm" variant="outline" onClick={openEmailInApp} data-testid="button-email-in-app">
            <MailOpen className="w-4 h-4 mr-1" />
            Email in App
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={shareWhatsApp} data-testid="button-whatsapp">
          <SiWhatsapp className="w-4 h-4 mr-1" />
          WhatsApp
        </Button>
        {canExportDeal && (
          <Button size="sm" variant="outline" onClick={() => navigate(`/quotes/${id}/pdf`)} data-testid="button-download-pdf">
            <Download className="w-4 h-4 mr-1" />
            PDF
          </Button>
        )}
        {quote.type === "proforma" && canEditDeal && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => convertMutation.mutate()}
            disabled={convertMutation.isPending}
            data-testid="button-convert-to-invoice"
          >
            <Receipt className="w-4 h-4 mr-1" />
            {convertMutation.isPending ? "Converting..." : "Convert to Invoice"}
          </Button>
        )}
        {canDeleteDeal && (
          <Button
            size="sm"
            variant="destructive"
            onClick={() => {
              if (confirm("Delete this document?")) deleteMutation.mutate();
            }}
            disabled={deleteMutation.isPending}
            data-testid="button-delete-quote"
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Delete
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Client Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p><span className="text-muted-foreground">Name:</span> {quote.clientName}</p>
          {quote.clientEmail && <p><span className="text-muted-foreground">Email:</span> {quote.clientEmail}</p>}
          {quote.clientPhone && <p><span className="text-muted-foreground">Phone:</span> {quote.clientPhone}</p>}
          <p><span className="text-muted-foreground">Created:</span> {new Date(quote.createdAt).toLocaleDateString()}{quote.createdByName ? ` by ${quote.createdByName}` : ""}</p>
        </CardContent>
      </Card>

      {(quote.billTo || quote.shipTo) && (
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <AddressInfo label="Bill To" addr={quote.billTo} />
              <AddressInfo label="Ship To" addr={quote.shipTo} />
            </div>
          </CardContent>
        </Card>
      )}

      {(quote.deliveryTerms || quote.paymentTerms || quote.deliveryDate) && (
        <Card>
          <CardContent className="p-4 flex flex-wrap gap-4 text-sm">
            {quote.deliveryTerms && quote.deliveryTerms !== "none" && (
              <div className="flex items-center gap-1">
                <Truck className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Delivery:</span>
                <span className="font-medium">{quote.deliveryTerms}</span>
              </div>
            )}
            {quote.paymentTerms && (
              <div className="flex items-center gap-1">
                <CreditCard className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Payment:</span>
                <span className="font-medium">{quote.paymentTerms}</span>
              </div>
            )}
            {quote.deliveryDate && (
              <div className="flex items-center gap-1">
                <CalendarDays className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Delivery Date:</span>
                <span className="font-medium">{quote.deliveryDate}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Items</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {quote.items.map((item, index) => {
              const lineNet = getItemNet(item);
              const lineTax = getItemTax(item);
              return (
                <div key={index} className="py-2 border-b last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium" data-testid={`text-detail-item-desc-${index}`}>
                        {item.description}
                        {item.optional && <Badge variant="secondary" className="ml-2 text-xs">Optional</Badge>}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {item.quantity} {item.unit || ""} x {item.unitPrice.toLocaleString(undefined, { maximumFractionDigits: 3 })} {quote.currency}
                        {item.discount && item.discount > 0 ? ` (-${item.discount}${item.discountType === "percent" ? "%" : ` ${quote.currency}`})` : ""}
                        {item.taxRate && item.taxRate > 0 ? ` + ${item.taxLabel || `${item.taxRate}%`}` : ""}
                      </p>
                      {item.hsCode && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          HS: {item.hsCode}{item.originCountry ? ` | Origin: ${item.originCountry}` : ""}
                        </p>
                      )}
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="font-medium" data-testid={`text-detail-item-total-${index}`}>
                        {lineNet.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}
                      </span>
                      {lineTax > 0 && (
                        <p className="text-xs text-muted-foreground">+{lineTax.toLocaleString(undefined, { maximumFractionDigits: 2 })} tax</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{subtotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
            </div>
            {globalDiscount > 0 && (
              <div className="flex justify-between text-sm text-red-600">
                <span>Discount ({quote.discountType === "percent" ? `${globalDiscount}%` : "fixed"})</span>
                <span>-{quote.discountType === "percent" ? (subtotal * globalDiscount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }) : globalDiscount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
              </div>
            )}
            {taxTotal > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Tax</span>
                <span>{taxTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-1">
              <span>Total</span>
              <span data-testid="text-detail-total">{total.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {profitData && canSeeProfit && (
        <Card data-testid="card-profit">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <TrendingUp className="w-4 h-4" />
              Profit & Margin
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Revenue</p>
                <p className="font-semibold text-sm" data-testid="text-profit-revenue">{profitData.revenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {profitData.currency}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Total Cost</p>
                <p className="font-semibold text-sm text-amber-600 dark:text-amber-400" data-testid="text-profit-cost">
                  <MaskedField module="deals" field="unit_cost" value={profitData.totalCost} format={(v) => `${(v as number).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${profitData.currency}`} />
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Gross Profit</p>
                <p className={`font-semibold text-sm ${profitData.profit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`} data-testid="text-profit-gross">
                  <MaskedField module="deals" field="profit" value={profitData.profit} format={(v) => `${(v as number).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${profitData.currency}`} />
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Margin</p>
                <p className={`font-bold text-base ${profitData.margin >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`} data-testid="text-profit-margin">
                  <MaskedField module="deals" field="gross_margin" value={profitData.margin} format={(v) => `${(v as number).toFixed(1)}%`} />
                </p>
              </div>
            </div>
            {profitData.profit < 0 && (
              <p className="text-xs text-red-500 mt-3">Cost exceeds revenue for items with cost data. Check product cost prices and exchange rates.</p>
            )}
          </CardContent>
        </Card>
      )}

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

      {data.bankAccount && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Bank Account</CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            <p><span className="text-muted-foreground">Bank:</span> {data.bankAccount.bankName}</p>
            <p className="font-mono"><span className="text-muted-foreground">IBAN:</span> {data.bankAccount.iban}</p>
            {data.bankAccount.swiftCode && <p><span className="text-muted-foreground">SWIFT:</span> {data.bankAccount.swiftCode}</p>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            Comments ({comments.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <div className="relative">
              <Textarea
                value={newComment}
                onChange={e => setNewComment(e.target.value)}
                placeholder="Add a comment..."
                className={`min-h-[70px] pr-10 ${isListening ? "border-red-400 ring-1 ring-red-400" : ""}`}
                data-testid="input-new-comment"
              />
              <button
                type="button"
                onClick={toggleVoice}
                className={`absolute right-2 top-2 p-1.5 rounded-md transition-colors ${isListening ? "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
                title={isListening ? "Stop recording" : "Record voice comment"}
                data-testid="button-voice-comment"
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>
            <Button
              size="sm"
              onClick={() => addCommentMutation.mutate(newComment)}
              disabled={!newComment.trim() || addCommentMutation.isPending}
              data-testid="button-add-comment"
            >
              {addCommentMutation.isPending ? "Adding..." : "Add Comment"}
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search comments..."
              value={commentSearch}
              onChange={e => setCommentSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
              data-testid="input-search-comments"
            />
          </div>
          {comments.length > 0 ? (
            <div className="space-y-2 pt-1 border-t">
              {comments.map(c => (
                <div key={c.id} className="flex items-start gap-2 p-2 rounded-md bg-muted/50" data-testid={`comment-${c.id}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm whitespace-pre-wrap" data-testid={`text-comment-${c.id}`}>{c.content}</p>
                    <p className="text-xs text-muted-foreground mt-1">{new Date(c.createdAt).toLocaleString()}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 flex-shrink-0"
                    onClick={() => deleteCommentMutation.mutate(c.id)}
                    data-testid={`button-delete-comment-${c.id}`}
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>
              ))}
            </div>
          ) : commentSearch ? (
            <p className="text-sm text-muted-foreground text-center py-4">No comments match your search.</p>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">No comments yet. Add the first one above.</p>
          )}
        </CardContent>
      </Card>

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

      <Card data-testid="card-payment-history">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-lg flex items-center gap-2">
              <CreditCard className="w-4 h-4" />
              Payment History
            </CardTitle>
            {quote.customerId && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRecordPaymentOpen(true)}
                data-testid="button-record-payment"
              >
                <CreditCard className="w-4 h-4 mr-1" />
                Record Payment
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {documentTransactions.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4" data-testid="text-no-payment-history">No payments recorded yet.</p>
            ) : (
            <div className="space-y-2">
              {documentTransactions.map((tx) => {
                const typeLabel = tx.type === "PAYMENT_RECEIVED" ? "Payment" : tx.type === "REFUND_ISSUED" ? "Refund" : "Invoice Issued";
                const isPayment = tx.type === "PAYMENT_RECEIVED";
                const isRefund = tx.type === "REFUND_ISSUED";
                return (
                  <div key={tx.id} className="flex items-center justify-between gap-3 py-2 border-b last:border-0" data-testid={`transaction-${tx.id}`}>
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isPayment ? "bg-emerald-500" : isRefund ? "bg-red-500" : "bg-blue-500"}`} />
                      <div>
                        <p className="text-sm font-medium">{typeLabel}</p>
                        <p className="text-xs text-muted-foreground">{new Date(tx.date).toLocaleDateString()}{tx.notes ? ` · ${tx.notes}` : ""}</p>
                      </div>
                    </div>
                    <span className={`font-semibold text-sm tabular-nums ${isPayment ? "text-emerald-600 dark:text-emerald-400" : isRefund ? "text-red-600 dark:text-red-400" : "text-blue-600 dark:text-blue-400"}`} data-testid={`transaction-amount-${tx.id}`}>
                      {isRefund ? "-" : "+"}{Number(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {tx.currency}
                    </span>
                  </div>
                );
              })}
              {(() => {
                const totalPaid = documentTransactions
                  .filter(tx => tx.type === "PAYMENT_RECEIVED")
                  .reduce((sum, tx) => sum + Number(tx.amount), 0);
                const totalRefunded = documentTransactions
                  .filter(tx => tx.type === "REFUND_ISSUED")
                  .reduce((sum, tx) => sum + Number(tx.amount), 0);
                const netPaid = totalPaid - totalRefunded;
                const outstanding = total - netPaid;
                return (
                  <div className="pt-2 mt-1 space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Total Received</span>
                      <span className="font-medium text-emerald-600 dark:text-emerald-400" data-testid="text-total-received">{netPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {quote.currency}</span>
                    </div>
                    {outstanding > 0.005 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Outstanding Balance</span>
                        <span className="font-bold text-amber-600 dark:text-amber-400" data-testid="text-outstanding-balance">{outstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {quote.currency}</span>
                      </div>
                    )}
                    {outstanding <= 0.005 && (
                      <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400 font-medium" data-testid="text-fully-paid">
                        <div className="w-2 h-2 rounded-full bg-emerald-500" />
                        Fully paid
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
            )}
          </CardContent>
        </Card>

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

      <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
        <DialogContent className="max-w-2xl w-full">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="w-4 h-4" />
              Send by Email
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <Label>To</Label>
              {emailContactPersons.length > 0 ? (
                <div className="space-y-2 mt-1">
                  <div className="text-xs text-muted-foreground">Click to select recipients:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {emailContactPersons.map(cp => {
                      const selected = emailRecipients.includes(cp.email);
                      return (
                        <button
                          key={`${cp.id}-${cp.email}`}
                          type="button"
                          onClick={() => {
                            setEmailRecipients(prev =>
                              selected ? prev.filter(e => e !== cp.email) : [...prev, cp.email]
                            );
                          }}
                          className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full border transition-colors ${
                            selected
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-muted/40 text-foreground border-border hover:bg-muted"
                          }`}
                          data-testid={`chip-contact-${cp.id}`}
                        >
                          <Mail className="w-3 h-3" />
                          {cp.name} &lt;{cp.email}&gt;
                        </button>
                      );
                    })}
                  </div>
                  {emailRecipients.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 p-2 border rounded-md bg-muted/20">
                      {emailRecipients.map(email => (
                        <span key={email} className="flex items-center gap-1 text-xs bg-primary/10 text-primary rounded-full px-2 py-0.5">
                          {email}
                          <button type="button" onClick={() => setEmailRecipients(prev => prev.filter(e => e !== email))}>
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground mt-1 py-2 px-1">No email addresses registered for this customer.</p>
              )}
            </div>
            <div>
              <Label>BCC (yourself)</Label>
              <Input
                type="email"
                value={emailBcc}
                readOnly
                className="bg-muted/40 cursor-default select-none"
                data-testid="input-email-bcc"
              />
            </div>
            <div>
              <Label>Subject</Label>
              <Input
                value={emailSubject}
                onChange={e => setEmailSubject(e.target.value)}
                placeholder="Subject"
                data-testid="input-email-subject"
              />
            </div>
            <div>
              <Label>Message</Label>
              {emailDraftLoading && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Loading template...
                </div>
              )}
              <div className="border rounded-md">
                <div className="flex gap-1 p-1.5 border-b bg-muted/30">
                  <button
                    type="button"
                    onClick={() => emailEditor?.chain().focus().toggleBold().run()}
                    className={`p-1.5 rounded text-sm hover:bg-muted transition-colors ${emailEditor?.isActive("bold") ? "bg-muted font-bold" : ""}`}
                    title="Bold"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => emailEditor?.chain().focus().toggleItalic().run()}
                    className={`p-1.5 rounded text-sm hover:bg-muted transition-colors ${emailEditor?.isActive("italic") ? "bg-muted" : ""}`}
                    title="Italic"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => emailEditor?.chain().focus().toggleBulletList().run()}
                    className={`p-1.5 rounded text-sm hover:bg-muted transition-colors ${emailEditor?.isActive("bulletList") ? "bg-muted" : ""}`}
                    title="Bullet List"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSetLink}
                    className={`p-1.5 rounded text-sm hover:bg-muted transition-colors ${emailEditor?.isActive("link") ? "bg-muted text-blue-600" : ""}`}
                    title="Insert / Edit Link"
                    data-testid="button-editor-link"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                  {emailEditor?.isActive("link") && (
                    <button
                      type="button"
                      onClick={() => emailEditor.chain().focus().unsetLink().run()}
                      className="p-1.5 rounded text-sm hover:bg-muted transition-colors text-red-500"
                      title="Remove Link"
                      data-testid="button-editor-unlink"
                    >
                      <Link2Off className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <EditorContent
                  editor={emailEditor}
                  data-testid="editor-email-body"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/40 rounded-md px-3 py-2">
              <Paperclip className="w-3 h-3 flex-shrink-0" />
              A PDF of the document will be automatically attached.
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEmailDialogOpen(false)} data-testid="button-email-cancel">
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!emailEditor) return;
                const recipientEmail = emailRecipients.join(", ");
                sendEmailMutation.mutate({
                  recipientEmail,
                  subject: emailSubject,
                  htmlBody: emailEditor.getHTML(),
                  ...(emailBcc ? { bcc: emailBcc } : {}),
                });
              }}
              disabled={emailRecipients.length === 0 || !emailSubject || sendEmailMutation.isPending}
              data-testid="button-email-send"
            >
              {sendEmailMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-1" />
                  Send Email
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={recordPaymentOpen} onOpenChange={v => { if (!v) setRecordPaymentOpen(false); }}>
        <DialogContent className="max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="w-4 h-4" />
              Record Payment
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Date *</Label>
              <Input
                type="date"
                value={rpDate}
                onChange={e => setRpDate(e.target.value)}
                data-testid="input-rp-date"
              />
            </div>
            <div>
              <Label>Amount *</Label>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={rpAmount}
                onChange={e => setRpAmount(e.target.value)}
                placeholder="0.00"
                data-testid="input-rp-amount"
              />
            </div>
            <div>
              <Label>Bank Account *</Label>
              <Select value={rpBankAccountId} onValueChange={setRpBankAccountId}>
                <SelectTrigger data-testid="select-rp-bank">
                  <SelectValue placeholder="Select bank account" />
                </SelectTrigger>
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
              <Label>Notes (optional)</Label>
              <Input
                type="text"
                value={rpNotes}
                onChange={e => setRpNotes(e.target.value)}
                placeholder="Payment reference, cheque no., etc."
                data-testid="input-rp-notes"
              />
            </div>
            <Button
              className="w-full"
              onClick={() => recordPaymentMutation.mutate()}
              disabled={!rpAmount || !rpBankAccountId || recordPaymentMutation.isPending}
              data-testid="button-confirm-record-payment"
            >
              {recordPaymentMutation.isPending ? "Saving..." : "Record Payment"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
