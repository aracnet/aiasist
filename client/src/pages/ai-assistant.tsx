import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Send, Sparkles, Loader2, ArrowRight,
  Mic, MicOff, Users, Package, FileText,
  Building2, User, MapPin, Mail, Phone, Globe,
  Tag, DollarSign, Box, Pencil, Check, X, ExternalLink
} from "lucide-react";

interface AIQuoteResult {
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  items: Array<{ description: string; quantity: number; unitPrice: number; optional?: boolean }>;
  discount: number;
  discountType: "percent" | "fixed";
  currency: string;
  notes?: string | null;
}

interface AIChatCustomerResult {
  type: "corporate" | "individual";
  name: string;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  notes?: string | null;
  tags?: string[];
}

interface AIChatProductResult {
  name: string;
  description?: string | null;
  sku?: string | null;
  listPrice: number;
  priceCurrency: string;
  stockQuantity: number;
  stockUnit: string;
  taxType?: string;
}

interface AIChatCustomerUpdateResult {
  target: {
    kind: "customer" | "contact";
    name: string;
    disambiguator?: { email?: string | null; phone?: string | null; company?: string | null };
  };
  updates: Record<string, string | null>;
}

interface UpdateCandidate {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  title?: string | null;
  customerName?: string | null;
}

interface DuplicateCandidate {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  type?: string | null;
}

interface AIChatContactCreateResult {
  parentCustomerName: string;
  disambiguator?: { email?: string | null; phone?: string | null; city?: string | null };
  contact: { name: string; title?: string | null; email?: string | null; phone?: string | null };
}

interface AIChatFieldMergeResult {
  scope: "customer" | "contact" | "product" | "quote" | "customer_update";
  fields: Record<string, any>;
}

type ChatIntent = "quote" | "customer" | "customer_update" | "product" | "contact_create" | "field_merge" | "chat";
type DraftStatus = "awaiting_confirm" | "confirmed" | "cancelled" | "needs_disambiguation";

interface AIChatResponse {
  intent: ChatIntent;
  message: string;
  quoteData?: AIQuoteResult;
  customerData?: AIChatCustomerResult;
  customerUpdateData?: AIChatCustomerUpdateResult;
  productData?: AIChatProductResult;
  contactCreateData?: AIChatContactCreateResult;
  fieldMergeData?: AIChatFieldMergeResult;
  duplicateCandidates?: DuplicateCandidate[];
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  intent?: ChatIntent;
  quoteData?: AIQuoteResult;
  customerData?: AIChatCustomerResult;
  customerUpdateData?: AIChatCustomerUpdateResult;
  productData?: AIChatProductResult;
  contactCreateData?: AIChatContactCreateResult;
  status?: DraftStatus;
  saved?: boolean;
  updateError?: string;
  updateCandidates?: UpdateCandidate[];
  updateDiff?: { before: Record<string, any>; after: Record<string, any>; recordName: string; customerName?: string | null };
  duplicateCandidates?: DuplicateCandidate[];
  duplicateMode?: "ask" | "create_new" | "update_existing";
  pickedDuplicateId?: number;
  contactCreateError?: string;
  contactCreateCandidates?: DuplicateCandidate[];
  contactCreatedCustomerId?: number;
  contactCreatedCustomerName?: string;
}

const YES_RE = /^\s*(evet|onayla|onaylıyorum|onayliyorum|olur|tamam|kaydet|yes|y|ok|okay|confirm|sure|save it|save)\s*\.?\s*$/i;
const NO_RE = /^\s*(hayır|hayir|hayır\.|iptal|vazgeç|vazgec|no|n|cancel|nope|don't|skip)\s*\.?\s*$/i;

const VOICE_LANGS = [
  { code: "tr-TR", label: "TR" },
  { code: "en-US", label: "EN" },
];

const WELCOME_EXAMPLES = [
  "Müşteri ekle: Acme Ltd, İstanbul, info@acme.com",
  "Add product: Web Design Service, 5000 TRY, KDV %18",
  "Ahmet'e 3 aylık danışmanlık teklifi hazırla",
  "Yeni müşteri: Mehmet Yılmaz, bireysel, 0532 111 22 33",
  "Add customer: John Smith, London, john@company.com",
];

export default function AIAssistant() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Merhaba! Şirket/müşteri eklemek, ürün kataloğuna kayıt yapmak veya teklif oluşturmak için doğal dilde yazabilir ya da mikrofonu kullanabilirsiniz.\n\nHello! You can type or speak to add customers, products, or create quotes.",
      intent: "chat",
    },
  ]);
  const [isListening, setIsListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState("tr-TR");
  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const pendingDraftIdxRef = useRef<number | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    return () => { recognitionRef.current?.abort(); };
  }, []);

  const toggleVoice = () => {
    const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) {
      toast({ title: "Not supported", description: "Voice input requires Chrome or Edge.", variant: "destructive" });
      return;
    }
    if (isListening) { recognitionRef.current?.stop(); setIsListening(false); return; }
    const recognition = new SpeechRecognitionAPI();
    recognition.lang = voiceLang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = (e: any) => {
      setIsListening(false);
      if (e.error === "not-allowed") toast({ title: "Microphone access denied", variant: "destructive" });
    };
    recognition.onresult = (e: any) => {
      let interim = "", final = "";
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t; else interim += t;
      }
      setInput(final || interim);
    };
    recognitionRef.current = recognition;
    recognition.start();
  };

  const cycleLang = () => {
    const next = VOICE_LANGS[(VOICE_LANGS.findIndex(l => l.code === voiceLang) + 1) % VOICE_LANGS.length];
    setVoiceLang(next.code);
    if (isListening) { recognitionRef.current?.stop(); setIsListening(false); }
  };

  const buildPendingDraftSnapshot = () => {
    const idx = pendingDraftIdxRef.current;
    if (idx === null) return null;
    const m = messagesRef.current[idx];
    if (!m || m.status !== "awaiting_confirm") return null;
    if (m.intent === "customer" && m.customerData) return { intent: "customer" as const, data: m.customerData };
    if (m.intent === "customer_update" && m.customerUpdateData) return { intent: "customer_update" as const, data: m.customerUpdateData };
    if (m.intent === "product" && m.productData) return { intent: "product" as const, data: m.productData };
    if (m.intent === "quote" && m.quoteData) return { intent: "quote" as const, data: m.quoteData };
    if (m.intent === "contact_create" && m.contactCreateData) return { intent: "contact_create" as const, data: m.contactCreateData };
    return null;
  };

  const isWriteIntent = (i?: ChatIntent) =>
    i === "customer" || i === "customer_update" || i === "product" || i === "quote" || i === "contact_create";

  const chatMutation = useMutation({
    mutationFn: async (message: string) => {
      const res = await apiRequest("POST", "/api/ai/chat", {
        message,
        history: historyRef.current.slice(-8),
        pendingDraft: buildPendingDraftSnapshot(),
      });
      return res.json() as Promise<AIChatResponse>;
    },
    onSuccess: (data, variables) => {
      historyRef.current = [
        ...historyRef.current,
        { role: "user", content: variables },
        { role: "assistant", content: data.message },
      ];

      // Field merge — patch the most recent unconfirmed draft instead of adding a new card
      if (data.intent === "field_merge" && data.fieldMergeData) {
        const idx = pendingDraftIdxRef.current;
        if (idx !== null && messagesRef.current[idx]?.status === "awaiting_confirm") {
          const fields = data.fieldMergeData.fields || {};
          setMessages(prev => prev.map((m, i) => {
            if (i !== idx) return m;
            const next: ChatMessage = { ...m };
            if (m.intent === "customer" && m.customerData) {
              next.customerData = { ...m.customerData, ...fields } as AIChatCustomerResult;
            } else if (m.intent === "contact_create" && m.contactCreateData) {
              next.contactCreateData = {
                ...m.contactCreateData,
                contact: { ...m.contactCreateData.contact, ...fields },
              };
            } else if (m.intent === "product" && m.productData) {
              next.productData = { ...m.productData, ...fields } as AIChatProductResult;
            } else if (m.intent === "customer_update" && m.customerUpdateData) {
              next.customerUpdateData = {
                ...m.customerUpdateData,
                updates: { ...m.customerUpdateData.updates, ...fields },
              };
            }
            return next;
          }));
          // Add the assistant ack as a separate chat-only message so user sees the question
          setMessages(prev => [...prev, {
            role: "assistant",
            content: data.message,
            intent: "chat",
          }]);
          return;
        }
        // Fall through if no pending draft
      }

      const newMsg: ChatMessage = {
        role: "assistant",
        content: data.message,
        intent: data.intent,
        quoteData: data.quoteData,
        customerData: data.customerData,
        customerUpdateData: data.customerUpdateData,
        productData: data.productData,
        contactCreateData: data.contactCreateData,
        duplicateCandidates: data.duplicateCandidates,
      };
      if (isWriteIntent(data.intent)) {
        newMsg.status = data.duplicateCandidates && data.duplicateCandidates.length > 0
          ? "needs_disambiguation"
          : "awaiting_confirm";
        if (data.duplicateCandidates && data.duplicateCandidates.length > 0) {
          newMsg.duplicateMode = "ask";
        }
      }
      setMessages(prev => {
        const next = [...prev, newMsg];
        if (isWriteIntent(data.intent)) {
          pendingDraftIdxRef.current = next.length - 1;
        }
        return next;
      });
    },
    onError: (error: Error) => {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: `Üzgünüm, bir hata oluştu: ${error.message}. Lütfen tekrar deneyin.`,
        intent: "chat",
      }]);
    },
  });

  const saveCustomerMutation = useMutation({
    mutationFn: async (vars: { msgIndex: number; data: AIChatCustomerResult }) => {
      const res = await apiRequest("POST", "/api/ai/apply-customer-create", {
        confirmed: true,
        type: vars.data.type,
        name: vars.data.name,
        contactPerson: vars.data.contactPerson,
        email: vars.data.email,
        phone: vars.data.phone,
        address: vars.data.address,
        city: vars.data.city,
        country: vars.data.country,
        website: vars.data.website,
        notes: vars.data.notes,
        tags: vars.data.tags || [],
      });
      const json = await res.json();
      return { ...json, msgIndex: vars.msgIndex };
    },
    onSuccess: (customer: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      setMessageState(customer.msgIndex, { saved: true, status: "confirmed" });
      if (pendingDraftIdxRef.current === customer.msgIndex) pendingDraftIdxRef.current = null;
      toast({ title: "Customer saved!", description: `${customer.name} has been added to your contacts.` });
    },
    onError: (error: Error) => {
      toast({ title: "Error saving customer", description: error.message, variant: "destructive" });
    },
  });

  const saveProductMutation = useMutation({
    mutationFn: async (vars: { msgIndex: number; data: AIChatProductResult }) => {
      const res = await apiRequest("POST", "/api/ai/apply-product-create", {
        confirmed: true,
        name: vars.data.name,
        description: vars.data.description,
        sku: vars.data.sku,
        listPrice: String(vars.data.listPrice),
        priceCurrency: vars.data.priceCurrency,
        stockQuantity: vars.data.stockQuantity,
        stockUnit: vars.data.stockUnit,
        taxType: vars.data.taxType || "KDV %18",
      });
      const json = await res.json();
      return { ...json, msgIndex: vars.msgIndex };
    },
    onSuccess: (product: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      setMessageState(product.msgIndex, { saved: true, status: "confirmed" });
      if (pendingDraftIdxRef.current === product.msgIndex) pendingDraftIdxRef.current = null;
      toast({ title: "Product saved!", description: `${product.name} has been added to your catalog.` });
    },
    onError: (error: Error) => {
      toast({ title: "Error saving product", description: error.message, variant: "destructive" });
    },
  });

  const applyContactCreateMutation = useMutation({
    mutationFn: async (vars: { msgIndex: number; data: AIChatContactCreateResult; pickedParentId?: number }) => {
      const body: any = {
        confirmed: true,
        parentCustomerName: vars.data.parentCustomerName,
        disambiguator: vars.data.disambiguator,
        contact: vars.data.contact,
      };
      if (vars.pickedParentId) body.parentCustomerId = vars.pickedParentId;
      const res = await fetch("/api/ai/apply-contact-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err: any = new Error(data?.error || `Request failed (${res.status})`);
        err.status = res.status;
        err.payload = data;
        err.msgIndex = vars.msgIndex;
        throw err;
      }
      return { ...data, msgIndex: vars.msgIndex };
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      if (data.customerId) {
        queryClient.invalidateQueries({ queryKey: ["/api/customers", data.customerId, "contacts"] });
      }
      setMessageState(data.msgIndex, {
        saved: true,
        status: "confirmed",
        contactCreateError: undefined,
        contactCreateCandidates: undefined,
        contactCreatedCustomerId: data.customerId,
        contactCreatedCustomerName: data.customerName,
      });
      if (pendingDraftIdxRef.current === data.msgIndex) pendingDraftIdxRef.current = null;
      toast({ title: "Contact created", description: `${data.contact?.name} added under ${data.customerName}` });
    },
    onError: (error: any) => {
      const msgIndex = error.msgIndex;
      if (error.status === 409 && Array.isArray(error.payload?.candidates)) {
        setMessageState(msgIndex, { contactCreateCandidates: error.payload.candidates, contactCreateError: undefined });
        return;
      }
      if (error.status === 404) {
        setMessageState(msgIndex, { contactCreateError: error.payload?.error || "No matching parent customer", contactCreateCandidates: undefined });
        return;
      }
      toast({ title: "Could not create contact", description: error.message, variant: "destructive" });
    },
  });

  const saveQuoteMutation = useMutation({
    mutationFn: async (vars: { msgIndex: number; data: AIQuoteResult }) => {
      const res = await apiRequest("POST", "/api/ai/apply-quote-create", {
        confirmed: true,
        clientName: vars.data.clientName,
        clientEmail: vars.data.clientEmail,
        clientPhone: vars.data.clientPhone,
        items: vars.data.items,
        discount: vars.data.discount,
        discountType: vars.data.discountType,
        currency: vars.data.currency,
        notes: vars.data.notes,
        status: "draft",
      });
      const json = await res.json();
      return { ...json, msgIndex: vars.msgIndex };
    },
    onSuccess: (quote: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      setMessageState(quote.msgIndex, { saved: true, status: "confirmed" });
      if (pendingDraftIdxRef.current === quote.msgIndex) pendingDraftIdxRef.current = null;
      toast({ title: "Quote created!" });
      navigate(`/quotes/${quote.id}`);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const markSaved = (msgIndex: number) => {
    setMessages(prev => prev.map((m, i) => i === msgIndex ? { ...m, saved: true } : m));
  };

  const setMessageState = (msgIndex: number, patch: Partial<ChatMessage>) => {
    setMessages(prev => prev.map((m, i) => i === msgIndex ? { ...m, ...patch } : m));
  };

  const applyUpdateMutation = useMutation({
    mutationFn: async (vars: { msgIndex: number; payload: AIChatCustomerUpdateResult; pickedId?: number }) => {
      const url = vars.pickedId
        ? "/api/ai/apply-customer-update/by-id"
        : "/api/ai/apply-customer-update";
      const body: any = vars.pickedId
        ? { confirmed: true, kind: vars.payload.target.kind, id: vars.pickedId, updates: vars.payload.updates }
        : { confirmed: true, target: vars.payload.target, updates: vars.payload.updates };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err: any = new Error(data?.error || `Request failed (${res.status})`);
        err.status = res.status;
        err.payload = data;
        err.msgIndex = vars.msgIndex;
        throw err;
      }
      return { ...data, msgIndex: vars.msgIndex };
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      if (data.kind === "contact" && data.customerId) {
        queryClient.invalidateQueries({ queryKey: ["/api/customers", data.customerId, "contacts"] });
      }
      const after: Record<string, any> = {};
      for (const k of Object.keys(data.before || {})) after[k] = (data.record || {})[k] ?? null;
      setMessageState(data.msgIndex, {
        saved: true,
        status: "confirmed",
        updateError: undefined,
        updateCandidates: undefined,
        updateDiff: {
          before: data.before || {},
          after,
          recordName: data.record?.name || "",
          customerName: data.customerName ?? null,
        },
      });
      if (pendingDraftIdxRef.current === data.msgIndex) pendingDraftIdxRef.current = null;
      toast({
        title: data.kind === "contact" ? "Contact updated" : "Customer updated",
        description: data.kind === "contact"
          ? `${data.record?.name || "Contact"}${data.customerName ? ` @ ${data.customerName}` : ""} has been updated.`
          : `${data.record?.name || "Customer"} has been updated.`,
      });
    },
    onError: (error: any) => {
      const msgIndex = error.msgIndex;
      if (error.status === 409 && Array.isArray(error.payload?.candidates)) {
        setMessageState(msgIndex, {
          updateCandidates: error.payload.candidates,
          updateError: undefined,
        });
        return;
      }
      if (error.status === 404) {
        setMessageState(msgIndex, {
          updateError: error.payload?.error || "No matching record in your company",
          updateCandidates: undefined,
        });
        return;
      }
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    },
  });

  const confirmDraft = (idx: number) => {
    const m = messagesRef.current[idx];
    if (!m || m.status !== "awaiting_confirm") return;
    if (m.intent === "customer" && m.customerData) {
      saveCustomerMutation.mutate({ msgIndex: idx, data: m.customerData });
    } else if (m.intent === "product" && m.productData) {
      saveProductMutation.mutate({ msgIndex: idx, data: m.productData });
    } else if (m.intent === "customer_update" && m.customerUpdateData) {
      applyUpdateMutation.mutate({
        msgIndex: idx,
        payload: m.customerUpdateData,
        pickedId: m.pickedDuplicateId,
      });
    } else if (m.intent === "contact_create" && m.contactCreateData) {
      applyContactCreateMutation.mutate({ msgIndex: idx, data: m.contactCreateData });
    } else if (m.intent === "quote" && m.quoteData) {
      saveQuoteMutation.mutate({ msgIndex: idx, data: m.quoteData });
    }
  };

  const cancelDraft = (idx: number) => {
    setMessageState(idx, { status: "cancelled", saved: true });
    if (pendingDraftIdxRef.current === idx) pendingDraftIdxRef.current = null;
  };

  const handleSend = () => {
    if (!input.trim() || chatMutation.isPending) return;
    if (isListening) { recognitionRef.current?.stop(); setIsListening(false); }
    const prompt = input.trim();
    setInput("");

    // Yes/no chat shortcuts when a draft is awaiting confirmation
    const draftIdx = pendingDraftIdxRef.current;
    const draft = draftIdx !== null ? messagesRef.current[draftIdx] : null;
    if (draft && draft.status === "awaiting_confirm") {
      if (YES_RE.test(prompt)) {
        setMessages(prev => [...prev, { role: "user", content: prompt }]);
        confirmDraft(draftIdx!);
        return;
      }
      if (NO_RE.test(prompt)) {
        setMessages(prev => [
          ...prev,
          { role: "user", content: prompt },
          { role: "assistant", content: "Tamam, kaydetmedim. / OK, discarded.", intent: "chat" },
        ]);
        cancelDraft(draftIdx!);
        return;
      }
    }

    historyRef.current = [...historyRef.current, { role: "user", content: prompt }];
    setMessages(prev => [...prev, { role: "user", content: prompt }]);
    chatMutation.mutate(prompt);
  };

  const currentLangLabel = VOICE_LANGS.find(l => l.code === voiceLang)?.label || "TR";

  return (
    <div className="flex flex-col h-full max-w-4xl mx-auto">
      <div className="px-6 py-4 border-b">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight" data-testid="text-ai-title">AI Assistant</h1>
            <p className="text-xs text-muted-foreground leading-tight">Add customers, products, or create quotes — by text or voice</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-3">
          {WELCOME_EXAMPLES.map((ex) => (
            <button
              key={ex}
              onClick={() => setInput(ex)}
              className="text-[11px] px-2 py-1 rounded-full border border-border bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-150 truncate max-w-[280px]"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className="max-w-[88%]">
              {msg.role === "assistant" && msg.intent && msg.intent !== "chat" && (
                <div className="flex items-center gap-1.5 mb-1.5 ml-1">
                  {msg.intent === "customer" && <><Users className="w-3 h-3 text-blue-500" /><span className="text-[11px] text-blue-500 font-medium">Customer</span></>}
                  {msg.intent === "product" && <><Package className="w-3 h-3 text-emerald-500" /><span className="text-[11px] text-emerald-500 font-medium">Product</span></>}
                  {msg.intent === "quote" && <><FileText className="w-3 h-3 text-violet-500" /><span className="text-[11px] text-violet-500 font-medium">Quote</span></>}
                  {msg.intent === "contact_create" && <><User className="w-3 h-3 text-cyan-500" /><span className="text-[11px] text-cyan-500 font-medium">Contact</span></>}
                  {msg.intent === "customer_update" && <><Pencil className="w-3 h-3 text-amber-500" /><span className="text-[11px] text-amber-500 font-medium">Update</span></>}
                </div>
              )}
              <Card className={msg.role === "user" ? "bg-primary text-primary-foreground border-primary" : ""}>
                <CardContent className="p-3">
                  <p className="text-sm whitespace-pre-wrap" data-testid={`text-chat-message-${i}`}>{msg.content}</p>

                  {msg.customerData && (
                    <div className="mt-3 space-y-2">
                      <div className="p-3 bg-blue-500/10 rounded-lg border border-blue-500/20 space-y-1.5">
                        <div className="flex items-center gap-2">
                          {msg.customerData.type === "corporate"
                            ? <Building2 className="w-4 h-4 text-blue-500" />
                            : <User className="w-4 h-4 text-blue-500" />}
                          <span className="font-semibold text-sm">{msg.customerData.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/20 text-blue-600 font-medium capitalize">{msg.customerData.type}</span>
                        </div>
                        {msg.customerData.contactPerson && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <User className="w-3 h-3" />{msg.customerData.contactPerson}
                          </div>
                        )}
                        {msg.customerData.email && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Mail className="w-3 h-3" />{msg.customerData.email}
                          </div>
                        )}
                        {msg.customerData.phone && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Phone className="w-3 h-3" />{msg.customerData.phone}
                          </div>
                        )}
                        {(msg.customerData.city || msg.customerData.country) && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <MapPin className="w-3 h-3" />
                            {[msg.customerData.city, msg.customerData.country].filter(Boolean).join(", ")}
                          </div>
                        )}
                        {msg.customerData.website && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Globe className="w-3 h-3" />{msg.customerData.website}
                          </div>
                        )}
                        {msg.customerData.notes && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Tag className="w-3 h-3" />{msg.customerData.notes}
                          </div>
                        )}
                      </div>
                      {msg.duplicateCandidates && msg.duplicateCandidates.length > 0 && msg.duplicateMode === "ask" && (
                        <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded space-y-2">
                          <p className="text-xs font-medium text-amber-700" data-testid={`text-dup-warning-${i}`}>
                            Var olan benzer bir kayıt buldum. Onu mu güncelleyeyim, yoksa yeni bir kayıt mı açayım? / I found existing similar records — update one of them, or create a new record?
                          </p>
                          <div className="space-y-1">
                            {msg.duplicateCandidates.map(cand => (
                              <button
                                key={cand.id}
                                onClick={() => {
                                  setMessageState(i, {
                                    duplicateMode: "update_existing",
                                    pickedDuplicateId: cand.id,
                                    intent: "customer_update",
                                    customerUpdateData: {
                                      target: { kind: "customer", name: cand.name },
                                      updates: Object.fromEntries(
                                        Object.entries({
                                          name: msg.customerData!.name,
                                          email: msg.customerData!.email,
                                          phone: msg.customerData!.phone,
                                          address: msg.customerData!.address,
                                          city: msg.customerData!.city,
                                          country: msg.customerData!.country,
                                          website: msg.customerData!.website,
                                          notes: msg.customerData!.notes,
                                          contactPerson: msg.customerData!.contactPerson,
                                        }).filter(([k, v]) => v !== null && v !== undefined && v !== "" && (k !== "name" || v !== cand.name)),
                                      ) as Record<string, string | null>,
                                    },
                                    customerData: undefined,
                                    status: "awaiting_confirm",
                                  });
                                }}
                                className="w-full text-left text-xs p-2 rounded border bg-background hover-elevate active-elevate-2"
                                data-testid={`button-pick-duplicate-${cand.id}`}
                              >
                                <div className="font-medium">{cand.name}</div>
                                <div className="text-muted-foreground">{[cand.email, cand.phone, cand.city].filter(Boolean).join(" · ")}</div>
                              </button>
                            ))}
                          </div>
                          <div className="flex gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="flex-1"
                              onClick={() => setMessageState(i, { duplicateMode: "create_new", duplicateCandidates: undefined, status: "awaiting_confirm" })}
                              data-testid={`button-create-new-anyway-${i}`}
                            >
                              Create new anyway
                            </Button>
                          </div>
                        </div>
                      )}

                      {msg.status === "confirmed" && msg.saved ? (
                        <p className="text-xs text-emerald-600 font-medium text-center py-1">Saved to Customers</p>
                      ) : msg.status === "cancelled" ? (
                        <p className="text-xs text-muted-foreground font-medium text-center py-1 flex items-center justify-center gap-1">
                          <X className="w-3 h-3" /> Discarded
                        </p>
                      ) : msg.status === "awaiting_confirm" ? (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="default"
                            className="flex-1"
                            onClick={() => confirmDraft(i)}
                            disabled={saveCustomerMutation.isPending}
                            data-testid={`button-confirm-customer-${i}`}
                          >
                            {saveCustomerMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Check className="w-4 h-4 mr-1.5" />}
                            Confirm & save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => cancelDraft(i)}
                            data-testid={`button-cancel-customer-${i}`}
                          >
                            <X className="w-4 h-4 mr-1.5" /> Cancel
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {msg.contactCreateData && (
                    <div className="mt-3 space-y-2">
                      <div className="p-3 bg-cyan-500/10 rounded-lg border border-cyan-500/20 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-cyan-500" />
                          <span className="font-semibold text-sm" data-testid={`text-contact-name-${i}`}>{msg.contactCreateData.contact.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-700 font-medium">Contact</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Building2 className="w-3 h-3" />
                          <span data-testid={`text-contact-parent-${i}`}>{msg.contactCreateData.parentCustomerName}</span>
                        </div>
                        {msg.contactCreateData.contact.title && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Tag className="w-3 h-3" />{msg.contactCreateData.contact.title}
                          </div>
                        )}
                        {msg.contactCreateData.contact.email && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Mail className="w-3 h-3" />{msg.contactCreateData.contact.email}
                          </div>
                        )}
                        {msg.contactCreateData.contact.phone && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Phone className="w-3 h-3" />{msg.contactCreateData.contact.phone}
                          </div>
                        )}
                      </div>

                      {msg.contactCreateError && (
                        <div className="p-2 bg-rose-500/10 border border-rose-500/30 rounded text-xs text-rose-600">
                          {msg.contactCreateError}
                        </div>
                      )}

                      {msg.contactCreateCandidates && msg.contactCreateCandidates.length > 0 && (
                        <div className="p-2 bg-muted/40 border rounded space-y-1.5">
                          <p className="text-xs font-medium text-muted-foreground">Birden fazla şirket bulundu — birini seçin:</p>
                          {msg.contactCreateCandidates.map(cand => (
                            <button
                              key={cand.id}
                              onClick={() => applyContactCreateMutation.mutate({ msgIndex: i, data: msg.contactCreateData!, pickedParentId: cand.id })}
                              disabled={applyContactCreateMutation.isPending}
                              className="w-full text-left text-xs p-2 rounded border bg-background hover-elevate active-elevate-2"
                              data-testid={`button-pick-parent-${cand.id}`}
                            >
                              <div className="font-medium">{cand.name}</div>
                              <div className="text-muted-foreground">{[cand.email, cand.phone, cand.city].filter(Boolean).join(" · ")}</div>
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.status === "confirmed" && msg.saved ? (
                        <div className="flex flex-col items-center gap-1.5 py-1">
                          <p className="text-xs text-emerald-600 font-medium flex items-center justify-center gap-1">
                            <Check className="w-3 h-3" /> Contact created
                          </p>
                          {msg.contactCreatedCustomerId && (
                            <Button
                              size="sm"
                              variant="link"
                              className="h-auto p-0 text-xs text-cyan-600 hover:text-cyan-700"
                              onClick={() => navigate(`/customers?openCustomerId=${msg.contactCreatedCustomerId}&tab=contacts`)}
                              data-testid={`link-view-contacts-${i}`}
                            >
                              View contacts of {msg.contactCreatedCustomerName || msg.contactCreateData.parentCustomerName}
                              <ExternalLink className="w-3 h-3 ml-1" />
                            </Button>
                          )}
                        </div>
                      ) : msg.status === "cancelled" ? (
                        <p className="text-xs text-muted-foreground font-medium text-center py-1 flex items-center justify-center gap-1">
                          <X className="w-3 h-3" /> Discarded
                        </p>
                      ) : msg.status === "awaiting_confirm" && (!msg.contactCreateCandidates || msg.contactCreateCandidates.length === 0) && !msg.contactCreateError ? (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="default"
                            className="flex-1"
                            onClick={() => confirmDraft(i)}
                            disabled={applyContactCreateMutation.isPending}
                            data-testid={`button-confirm-contact-${i}`}
                          >
                            {applyContactCreateMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Check className="w-4 h-4 mr-1.5" />}
                            Confirm & save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => cancelDraft(i)}
                            data-testid={`button-cancel-contact-${i}`}
                          >
                            <X className="w-4 h-4 mr-1.5" /> Cancel
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {msg.customerUpdateData && (
                    <div className="mt-3 space-y-2">
                      <div className="p-3 bg-amber-500/10 rounded-lg border border-amber-500/20 space-y-2">
                        <div className="flex items-center gap-2">
                          <Pencil className="w-4 h-4 text-amber-600" />
                          <span className="font-semibold text-sm">{msg.customerUpdateData.target.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 font-medium capitalize">
                            {msg.customerUpdateData.target.kind === "contact" ? "Contact" : "Customer"} update
                          </span>
                        </div>
                        {msg.customerUpdateData.target.disambiguator?.company && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Building2 className="w-3 h-3" />{msg.customerUpdateData.target.disambiguator.company}
                          </div>
                        )}
                        <div className="space-y-1 pt-1 border-t border-amber-500/20">
                          {Object.entries(msg.customerUpdateData.updates).map(([field, value]) => (
                            <div key={field} className="flex items-start gap-2 text-xs">
                              <span className="text-muted-foreground capitalize w-24 flex-shrink-0">{field.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
                              <span className="font-medium break-all" data-testid={`text-update-field-${field}-${i}`}>
                                {value === null || value === "" ? <em className="text-muted-foreground">cleared</em> : String(value)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {msg.updateError && (
                        <div className="p-2 bg-rose-500/10 border border-rose-500/30 rounded text-xs text-rose-600">
                          {msg.updateError} — try rephrasing or create a new record instead.
                        </div>
                      )}

                      {msg.updateCandidates && msg.updateCandidates.length > 0 && (
                        <div className="p-2 bg-muted/40 border rounded space-y-1.5">
                          <p className="text-xs font-medium text-muted-foreground">Multiple matches — pick one:</p>
                          {msg.updateCandidates.map((cand) => (
                            <button
                              key={cand.id}
                              onClick={() => applyUpdateMutation.mutate({ msgIndex: i, payload: msg.customerUpdateData!, pickedId: cand.id })}
                              disabled={applyUpdateMutation.isPending}
                              data-testid={`button-pick-candidate-${cand.id}`}
                              className="w-full text-left text-xs p-2 rounded border bg-background hover:bg-muted transition-colors flex flex-col gap-0.5"
                            >
                              <span className="font-medium">{cand.name}{cand.title ? ` — ${cand.title}` : ""}</span>
                              <span className="text-muted-foreground">
                                {[cand.customerName, cand.email, cand.phone, cand.city].filter(Boolean).join(" · ")}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.saved && msg.updateDiff ? (
                        <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded space-y-1">
                          <p className="text-xs text-emerald-700 font-medium flex items-center gap-1">
                            <Check className="w-3 h-3" /> Update applied to {msg.updateDiff.recordName}
                            {msg.updateDiff.customerName ? ` @ ${msg.updateDiff.customerName}` : ""}
                          </p>
                          {Object.keys(msg.updateDiff.before).map((field) => (
                            <div key={field} className="text-[11px] flex items-start gap-2">
                              <span className="text-muted-foreground capitalize w-20 flex-shrink-0">{field.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
                              <span className="line-through text-muted-foreground break-all flex-1">
                                {msg.updateDiff!.before[field] === null || msg.updateDiff!.before[field] === "" ? "—" : String(msg.updateDiff!.before[field])}
                              </span>
                              <ArrowRight className="w-3 h-3 text-muted-foreground flex-shrink-0 mt-0.5" />
                              <span className="font-medium break-all flex-1" data-testid={`text-diff-after-${field}-${i}`}>
                                {msg.updateDiff!.after[field] === null || msg.updateDiff!.after[field] === "" ? "—" : String(msg.updateDiff!.after[field])}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : msg.saved ? (
                        <p className="text-xs text-emerald-600 font-medium text-center py-1 flex items-center justify-center gap-1">
                          <Check className="w-3 h-3" /> Update cancelled
                        </p>
                      ) : msg.status === "cancelled" ? (
                        <p className="text-xs text-muted-foreground font-medium text-center py-1 flex items-center justify-center gap-1">
                          <X className="w-3 h-3" /> Discarded
                        </p>
                      ) : !msg.updateError && (!msg.updateCandidates || msg.updateCandidates.length === 0) && (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="default"
                            className="flex-1"
                            onClick={() => msg.status === "awaiting_confirm" ? confirmDraft(i) : applyUpdateMutation.mutate({ msgIndex: i, payload: msg.customerUpdateData! })}
                            disabled={applyUpdateMutation.isPending}
                            data-testid={`button-apply-update-${i}`}
                          >
                            {applyUpdateMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Check className="w-4 h-4 mr-1.5" />}
                            Confirm & save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => cancelDraft(i)}
                            data-testid={`button-cancel-update-${i}`}
                          >
                            <X className="w-4 h-4 mr-1.5" /> Cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {msg.productData && (
                    <div className="mt-3 space-y-2">
                      <div className="p-3 bg-emerald-500/10 rounded-lg border border-emerald-500/20 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4 text-emerald-500" />
                          <span className="font-semibold text-sm">{msg.productData.name}</span>
                        </div>
                        {msg.productData.description && (
                          <p className="text-xs text-muted-foreground">{msg.productData.description}</p>
                        )}
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <DollarSign className="w-3 h-3" />
                          <span className="font-medium">{msg.productData.listPrice.toLocaleString()} {msg.productData.priceCurrency}</span>
                          {msg.productData.taxType && <span className="text-muted-foreground">· {msg.productData.taxType}</span>}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Box className="w-3 h-3" />
                          {msg.productData.stockQuantity} {msg.productData.stockUnit} in stock
                          {msg.productData.sku && <span className="ml-1">· SKU: {msg.productData.sku}</span>}
                        </div>
                      </div>
                      {msg.status === "confirmed" && msg.saved ? (
                        <p className="text-xs text-emerald-600 font-medium text-center py-1">Saved to Products</p>
                      ) : msg.status === "cancelled" ? (
                        <p className="text-xs text-muted-foreground font-medium text-center py-1 flex items-center justify-center gap-1">
                          <X className="w-3 h-3" /> Discarded
                        </p>
                      ) : (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="default"
                            className="flex-1"
                            onClick={() => confirmDraft(i)}
                            disabled={saveProductMutation.isPending}
                            data-testid={`button-confirm-product-${i}`}
                          >
                            {saveProductMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Check className="w-4 h-4 mr-1.5" />}
                            Confirm & save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => cancelDraft(i)}
                            data-testid={`button-cancel-product-${i}`}
                          >
                            <X className="w-4 h-4 mr-1.5" /> Cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {msg.quoteData && (
                    <div className="mt-3 space-y-2">
                      <div className="p-3 bg-violet-500/10 rounded-lg border border-violet-500/20 space-y-1">
                        <div className="flex items-center gap-2 mb-1.5">
                          <FileText className="w-4 h-4 text-violet-500" />
                          <span className="font-semibold text-sm">{msg.quoteData.clientName}</span>
                        </div>
                        {msg.quoteData.items.map((item, idx) => (
                          <div key={idx} className="flex justify-between gap-2 text-xs">
                            <span className="text-muted-foreground truncate">{item.description}{item.optional ? " (opt)" : ""}</span>
                            <span className="flex-shrink-0 font-medium">{item.quantity} × {item.unitPrice.toLocaleString()}</span>
                          </div>
                        ))}
                        {msg.quoteData.discount > 0 && (
                          <div className="flex justify-between text-xs text-muted-foreground pt-1 border-t border-violet-500/20">
                            <span>Discount</span>
                            <span>{msg.quoteData.discount}{msg.quoteData.discountType === "percent" ? "%" : ` ${msg.quoteData.currency}`}</span>
                          </div>
                        )}
                      </div>
                      {msg.status === "confirmed" && msg.saved ? (
                        <p className="text-xs text-emerald-600 font-medium text-center py-1">Quote created</p>
                      ) : msg.status === "cancelled" ? (
                        <p className="text-xs text-muted-foreground font-medium text-center py-1 flex items-center justify-center gap-1">
                          <X className="w-3 h-3" /> Discarded
                        </p>
                      ) : (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="default"
                            className="flex-1"
                            onClick={() => confirmDraft(i)}
                            disabled={saveQuoteMutation.isPending}
                            data-testid={`button-create-quote-${i}`}
                          >
                            {saveQuoteMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Check className="w-4 h-4 mr-1.5" />}
                            Confirm & create
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => cancelDraft(i)}
                            data-testid={`button-cancel-quote-${i}`}
                          >
                            <X className="w-4 h-4 mr-1.5" /> Cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ))}

        {chatMutation.isPending && (
          <div className="flex justify-start">
            <Card>
              <CardContent className="p-3 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-sm text-muted-foreground">Processing...</span>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <div className="p-4 border-t bg-background">
        {isListening && (
          <div className="flex items-center gap-2 mb-2 px-1">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
            </span>
            <span className="text-xs text-red-500 font-medium">Listening ({currentLangLabel})...</span>
          </div>
        )}
        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isListening ? "Listening..." : "Müşteri ekle / Add product / Create quote..."}
            className={`resize-none min-h-[44px] max-h-[120px] transition-all duration-200 ${isListening ? "border-red-400 ring-1 ring-red-400" : ""}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
            }}
            data-testid="input-ai-prompt"
          />
          <div className="flex flex-col gap-1.5">
            <Button
              size="icon"
              onClick={handleSend}
              disabled={!input.trim() || chatMutation.isPending}
              data-testid="button-ai-send"
            >
              <Send className="w-4 h-4" />
            </Button>
            <Button
              size="icon"
              variant={isListening ? "destructive" : "outline"}
              onClick={toggleVoice}
              className={isListening ? "ring-2 ring-red-400 ring-offset-1" : ""}
              data-testid="button-voice-input"
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={cycleLang}
              className="h-7 w-9 text-[10px] font-bold text-muted-foreground"
              data-testid="button-voice-lang"
            >
              {currentLangLabel}
            </Button>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground mt-2 px-0.5">
          <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono">Enter</kbd> to send &middot;
          <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono ml-1">Shift+Enter</kbd> for new line
        </p>
      </div>
    </div>
  );
}
