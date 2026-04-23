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
  Tag, DollarSign, Box, Pencil, Check, X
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

interface AIChatResponse {
  intent: "quote" | "customer" | "customer_update" | "product" | "chat";
  message: string;
  quoteData?: AIQuoteResult;
  customerData?: AIChatCustomerResult;
  customerUpdateData?: AIChatCustomerUpdateResult;
  productData?: AIChatProductResult;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  intent?: "quote" | "customer" | "customer_update" | "product" | "chat";
  quoteData?: AIQuoteResult;
  customerData?: AIChatCustomerResult;
  customerUpdateData?: AIChatCustomerUpdateResult;
  productData?: AIChatProductResult;
  saved?: boolean;
  updateError?: string;
  updateCandidates?: UpdateCandidate[];
  updateDiff?: { before: Record<string, any>; after: Record<string, any>; recordName: string; customerName?: string | null };
}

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

  const chatMutation = useMutation({
    mutationFn: async (message: string) => {
      const res = await apiRequest("POST", "/api/ai/chat", {
        message,
        history: historyRef.current.slice(-8),
      });
      return res.json() as Promise<AIChatResponse>;
    },
    onSuccess: (data, variables) => {
      historyRef.current = [
        ...historyRef.current,
        { role: "user", content: variables },
        { role: "assistant", content: data.message },
      ];
      setMessages(prev => [...prev, {
        role: "assistant",
        content: data.message,
        intent: data.intent,
        quoteData: data.quoteData,
        customerData: data.customerData,
        customerUpdateData: data.customerUpdateData,
        productData: data.productData,
        saved: false,
      }]);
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
    mutationFn: async (data: AIChatCustomerResult) => {
      const res = await apiRequest("POST", "/api/customers", {
        type: data.type,
        name: data.name,
        contactPerson: data.contactPerson,
        email: data.email,
        phone: data.phone,
        address: data.address,
        city: data.city,
        country: data.country,
        website: data.website,
        notes: data.notes,
        tags: data.tags || [],
      });
      return res.json();
    },
    onSuccess: (customer, _variables, context) => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      markSaved(context as number);
      toast({ title: "Customer saved!", description: `${customer.name} has been added to your contacts.` });
    },
    onError: (error: Error) => {
      toast({ title: "Error saving customer", description: error.message, variant: "destructive" });
    },
  });

  const saveProductMutation = useMutation({
    mutationFn: async (data: AIChatProductResult) => {
      const res = await apiRequest("POST", "/api/products", {
        name: data.name,
        description: data.description,
        sku: data.sku,
        listPrice: String(data.listPrice),
        priceCurrency: data.priceCurrency,
        stockQuantity: data.stockQuantity,
        stockUnit: data.stockUnit,
        taxType: data.taxType || "KDV %18",
      });
      return res.json();
    },
    onSuccess: (product, _variables, context) => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      markSaved(context as number);
      toast({ title: "Product saved!", description: `${product.name} has been added to your catalog.` });
    },
    onError: (error: Error) => {
      toast({ title: "Error saving product", description: error.message, variant: "destructive" });
    },
  });

  const saveQuoteMutation = useMutation({
    mutationFn: async (data: AIQuoteResult) => {
      const res = await apiRequest("POST", "/api/quotes", {
        clientName: data.clientName,
        clientEmail: data.clientEmail,
        clientPhone: data.clientPhone,
        items: data.items,
        discount: data.discount,
        discountType: data.discountType,
        currency: data.currency,
        notes: data.notes,
        status: "draft",
      });
      return res.json();
    },
    onSuccess: (quote) => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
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
        ? { kind: vars.payload.target.kind, id: vars.pickedId, updates: vars.payload.updates }
        : { target: vars.payload.target, updates: vars.payload.updates };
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
        updateError: undefined,
        updateCandidates: undefined,
        updateDiff: {
          before: data.before || {},
          after,
          recordName: data.record?.name || "",
          customerName: data.customerName ?? null,
        },
      });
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

  const handleSend = () => {
    if (!input.trim() || chatMutation.isPending) return;
    if (isListening) { recognitionRef.current?.stop(); setIsListening(false); }
    const prompt = input.trim();
    setInput("");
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
                      {msg.saved ? (
                        <p className="text-xs text-emerald-600 font-medium text-center py-1">Saved to Customers</p>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="w-full"
                          onClick={() => saveCustomerMutation.mutate(msg.customerData!, { context: i })}
                          disabled={saveCustomerMutation.isPending}
                          data-testid={`button-save-customer-${i}`}
                        >
                          {saveCustomerMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Users className="w-4 h-4 mr-1.5" />}
                          Save to Customers
                        </Button>
                      )}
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
                      ) : !msg.updateError && (!msg.updateCandidates || msg.updateCandidates.length === 0) && (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            className="flex-1"
                            onClick={() => applyUpdateMutation.mutate({ msgIndex: i, payload: msg.customerUpdateData! })}
                            disabled={applyUpdateMutation.isPending}
                            data-testid={`button-apply-update-${i}`}
                          >
                            {applyUpdateMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Check className="w-4 h-4 mr-1.5" />}
                            Apply Update
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setMessageState(i, { saved: true })}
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
                      {msg.saved ? (
                        <p className="text-xs text-emerald-600 font-medium text-center py-1">Saved to Products</p>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="w-full"
                          onClick={() => saveProductMutation.mutate(msg.productData!, { context: i })}
                          disabled={saveProductMutation.isPending}
                          data-testid={`button-save-product-${i}`}
                        >
                          {saveProductMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Package className="w-4 h-4 mr-1.5" />}
                          Save to Products
                        </Button>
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
                      <Button
                        size="sm"
                        variant="secondary"
                        className="w-full"
                        onClick={() => saveQuoteMutation.mutate(msg.quoteData!)}
                        disabled={saveQuoteMutation.isPending}
                        data-testid={`button-create-quote-${i}`}
                      >
                        {saveQuoteMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <ArrowRight className="w-4 h-4 mr-1.5" />}
                        Create This Quote
                      </Button>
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
