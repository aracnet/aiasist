import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Link } from "wouter";
import {
  FileText, Clock, CheckCircle, TrendingUp, Plus, Sparkles,
  AlertTriangle, Package, LoaderCircle, CalendarClock, Mic, MicOff,
  Send, Copy, Check, MessageSquare, Mail, Brain, Zap, Calendar, GitBranch, Calculator,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Quote, Product } from "@shared/schema";

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    sent: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
    viewed: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    rejected: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  };
  const label: Record<string, string> = {
    draft: "Draft", sent: "Sent", viewed: "Viewed", approved: "Approved", rejected: "Rejected",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-all duration-200 ${styles[status] || styles.draft}`}>
      {label[status] || status}
    </span>
  );
}

const statCards = [
  { key: "total",        label: "Total Documents", icon: FileText,     bg: "bg-primary/10",                              iconColor: "text-primary",                               href: "/quotes" },
  { key: "pending",      label: "Pending",          icon: Clock,        bg: "bg-amber-100 dark:bg-amber-900/30",          iconColor: "text-amber-600 dark:text-amber-400",         href: "/quotes?status=sent" },
  { key: "approved",     label: "Approved",          icon: CheckCircle,  bg: "bg-emerald-100 dark:bg-emerald-900/30",      iconColor: "text-emerald-600 dark:text-emerald-400",     href: "/quotes?status=approved" },
  { key: "approvalRate", label: "Approval Rate",     icon: TrendingUp,   bg: "bg-violet-100 dark:bg-violet-900/30",        iconColor: "text-violet-600 dark:text-violet-400",       href: "/quotes", suffix: "%" },
];

function QuickNoteInput() {
  const [note, setNote] = useState("");
  const [isListening, setIsListening] = useState(false);
  const { toast } = useToast();
  let recognition: any = null;

  const createNote = useMutation({
    mutationFn: (rawInput: string) => apiRequest("POST", "/api/notes", { rawInput }),
    onSuccess: async (res) => {
      const data = await res.json();
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events/upcoming"] });
      const hasAction = !!data.calendarEvent;
      const actionDate = hasAction
        ? new Date(data.calendarEvent.startTime).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
        : null;
      toast({
        title: "Note saved",
        description: hasAction
          ? `"${data.note.title}" — Follow-up added to Calendar for ${actionDate}`
          : `"${data.note.title}" saved successfully`,
      });
    },
    onError: (err: any) => {
      toast({ title: "Failed to save note", description: err.message, variant: "destructive" });
    },
  });

  const startVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({ title: "Voice not supported", description: "Use a modern browser like Chrome.", variant: "destructive" });
      return;
    }
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    setIsListening(true);
    recognition.onresult = (e: any) => {
      const transcript = Array.from(e.results).map((r: any) => r[0].transcript).join("");
      setNote(transcript);
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.start();
  };

  return (
    <Card className="border-primary/20 bg-primary/[0.02]">
      <CardHeader className="pb-3 pt-4 px-5">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Brain className="w-4 h-4 text-primary" />
          Quick Sales Note
        </CardTitle>
        <p className="text-xs text-muted-foreground mt-0.5">
          Type or speak a note — AI will summarize it and extract follow-up actions automatically.
        </p>
      </CardHeader>
      <CardContent className="px-5 pb-4 space-y-3">
        <div className="relative">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder='e.g. "Just met with NID Global about the i-Control project. They want a discount. Remind me to call them next Wednesday at 14:00 with a new Proforma."'
            className="min-h-[90px] pr-10 text-sm resize-none"
            data-testid="textarea-quick-note"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && note.trim()) {
                createNote.mutate(note.trim());
              }
            }}
          />
          <button
            type="button"
            onClick={isListening ? () => setIsListening(false) : startVoice}
            className={`absolute top-2.5 right-2.5 p-1.5 rounded-md transition-all duration-200 ${isListening ? "bg-red-500 text-white animate-pulse" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
            data-testid="button-voice-note"
            title={isListening ? "Stop recording" : "Start voice input"}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">Ctrl+Enter to save</span>
          <Button
            size="sm"
            onClick={() => createNote.mutate(note.trim())}
            disabled={!note.trim() || createNote.isPending}
            className="gap-1.5"
            data-testid="button-save-note"
          >
            {createNote.isPending ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {createNote.isPending ? "Saving..." : "Save Note"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function MeetingBriefings() {
  const { data: events = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/calendar-events/upcoming"],
    refetchInterval: 5 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-5 space-y-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (events.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <CalendarClock className="w-4 h-4 text-primary" />
        <h2 className="text-base font-semibold tracking-tight">Upcoming Meeting Brief</h2>
      </div>
      {events.map((event: any) => {
        const minutesUntil = Math.round((new Date(event.startTime).getTime() - Date.now()) / 60000);
        const timeLabel = minutesUntil <= 5
          ? "Starting now"
          : minutesUntil < 60
          ? `in ${minutesUntil} minutes`
          : `in ${Math.round(minutesUntil / 60)}h`;

        return (
          <Card key={event.id} className="border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/20">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-3 mb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center flex-shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate" data-testid={`text-event-title-${event.id}`}>{event.title}</p>
                    {event.customer && (
                      <p className="text-xs text-muted-foreground">{event.customer.name}</p>
                    )}
                  </div>
                </div>
                <span className={`flex-shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${minutesUntil <= 15 ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"}`} data-testid={`text-event-time-${event.id}`}>
                  {timeLabel}
                </span>
              </div>
              {event.openQuotes?.length > 0 && (
                <div className="flex gap-1.5 flex-wrap mb-2.5">
                  {event.openQuotes.map((q: any) => (
                    <Link key={q.id} href={`/quotes/${q.id}`}>
                      <span className="inline-flex items-center gap-1 text-[11px] rounded-md bg-white dark:bg-card border px-2 py-0.5 font-medium text-primary cursor-pointer hover:underline" data-testid={`link-event-quote-${q.id}`}>
                        <FileText className="w-3 h-3" />
                        {q.docNumber || "Draft"} — {Number(q.total).toLocaleString()} {q.currency}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
              {event.briefing && (
                <p className="text-xs text-foreground/80 leading-relaxed bg-white/70 dark:bg-card/60 rounded-md p-2.5 border border-blue-100 dark:border-blue-900/40" data-testid={`text-event-briefing-${event.id}`}>
                  {event.briefing}
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function FollowUpEngine() {
  const [draftModal, setDraftModal] = useState<{ quoteId: number; docNumber: string | null; clientName: string } | null>(null);
  const [draftType, setDraftType] = useState<"whatsapp" | "email">("whatsapp");
  const [draftText, setDraftText] = useState("");
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const { data: overdue = [], isLoading } = useQuery<Quote[]>({
    queryKey: ["/api/dashboard/follow-ups"],
    refetchInterval: 60 * 1000,
  });

  const draftMutation = useMutation({
    mutationFn: ({ quoteId, type }: { quoteId: number; type: string }) =>
      apiRequest("POST", "/api/ai/draft-followup", { quoteId, type }),
    onSuccess: async (res) => {
      const data = await res.json();
      setDraftText(data.message || "");
    },
    onError: () => {
      toast({ title: "Failed to generate draft", variant: "destructive" });
    },
  });

  const handleDraftFollowUp = (quote: Quote, type: "whatsapp" | "email") => {
    setDraftModal({ quoteId: quote.id, docNumber: quote.docNumber, clientName: quote.clientName });
    setDraftType(type);
    setDraftText("");
    setCopied(false);
    draftMutation.mutate({ quoteId: quote.id, type });
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(draftText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isLoading || overdue.length === 0) return null;

  return (
    <>
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Zap className="w-4 h-4 text-amber-500" />
          <h2 className="text-base font-semibold tracking-tight">Suggested Follow-ups</h2>
          <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
            {overdue.length}
          </span>
        </div>
        <div className="space-y-2">
          {overdue.map((quote) => {
            const daysAgo = Math.floor((Date.now() - new Date(quote.createdAt).getTime()) / 86400000);
            return (
              <Card key={quote.id} className="border-amber-200/60 dark:border-amber-900/40">
                <CardContent className="p-4">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <Link href={`/quotes/${quote.id}`}>
                          <span className="font-semibold text-sm hover:underline cursor-pointer text-primary" data-testid={`link-followup-quote-${quote.id}`}>
                            {quote.docNumber || "Draft Proforma"}
                          </span>
                        </Link>
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${daysAgo >= 7 ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"}`} data-testid={`badge-followup-days-${quote.id}`}>
                          {daysAgo} {daysAgo === 1 ? "day" : "days"} pending
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {quote.clientName} &middot; {Number(quote.total).toLocaleString()} {quote.currency}
                      </p>
                    </div>
                    <div className="flex gap-1.5 flex-shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 h-8 text-xs"
                        onClick={() => handleDraftFollowUp(quote, "whatsapp")}
                        data-testid={`button-followup-whatsapp-${quote.id}`}
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                        WhatsApp
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 h-8 text-xs"
                        onClick={() => handleDraftFollowUp(quote, "email")}
                        data-testid={`button-followup-email-${quote.id}`}
                      >
                        <Mail className="w-3.5 h-3.5 text-blue-600" />
                        Email
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <Dialog open={!!draftModal} onOpenChange={(open) => { if (!open) { setDraftModal(null); setDraftText(""); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {draftType === "whatsapp" ? <MessageSquare className="w-4 h-4 text-emerald-600" /> : <Mail className="w-4 h-4 text-blue-600" />}
              Draft {draftType === "whatsapp" ? "WhatsApp" : "Email"} — {draftModal?.docNumber || "Proforma"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-1.5">
              <Button size="sm" variant={draftType === "whatsapp" ? "default" : "outline"} className="gap-1.5 h-8 text-xs" onClick={() => { setDraftType("whatsapp"); draftMutation.mutate({ quoteId: draftModal!.quoteId, type: "whatsapp" }); setDraftText(""); setCopied(false); }} data-testid="button-draft-whatsapp">
                <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
              </Button>
              <Button size="sm" variant={draftType === "email" ? "default" : "outline"} className="gap-1.5 h-8 text-xs" onClick={() => { setDraftType("email"); draftMutation.mutate({ quoteId: draftModal!.quoteId, type: "email" }); setDraftText(""); setCopied(false); }} data-testid="button-draft-email">
                <Mail className="w-3.5 h-3.5" /> Email
              </Button>
            </div>
            {draftMutation.isPending ? (
              <div className="flex items-center justify-center py-10 gap-2 text-muted-foreground">
                <LoaderCircle className="w-5 h-5 animate-spin text-primary" />
                <span className="text-sm">Generating message...</span>
              </div>
            ) : draftText ? (
              <>
                <Textarea
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  className="min-h-[180px] text-sm font-mono resize-none"
                  data-testid="textarea-draft-message"
                />
                <Button className="w-full gap-2" onClick={handleCopy} data-testid="button-copy-draft">
                  {copied ? <><Check className="w-4 h-4" /> Copied!</> : <><Copy className="w-4 h-4" /> Copy to Clipboard</>}
                </Button>
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function Dashboard() {
  const { data, isLoading } = useQuery<{
    total: number; pending: number; approved: number; rejected: number;
    approvalRate: number; recentQuotes: Quote[]; lowStockProducts: Product[];
  }>({ queryKey: ["/api/dashboard/stats"] });

  if (isLoading) {
    return (
      <div className="p-6 md:p-8 space-y-6 max-w-4xl mx-auto">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-36" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {[1, 2, 3, 4].map(i => (
            <Card key={i}>
              <CardContent className="p-5">
                <div className="flex items-center gap-3 mb-3">
                  <Skeleton className="h-10 w-10 rounded-lg" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <Skeleton className="h-9 w-20" />
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="flex items-center justify-center py-12">
          <LoaderCircle className="animate-spin text-primary w-8 h-8" />
        </div>
      </div>
    );
  }

  const stats = data || { total: 0, pending: 0, approved: 0, rejected: 0, approvalRate: 0, recentQuotes: [], lowStockProducts: [] };
  const statValues: Record<string, number> = {
    total: stats.total, pending: stats.pending, approved: stats.approved, approvalRate: stats.approvalRate,
  };

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-dashboard-title">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Welcome back — here's what's happening</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Link href="/quotes/new">
            <Button size="sm" className="gap-1.5 transition-all duration-200" data-testid="button-new-quote">
              <Plus className="w-4 h-4" />
              New Document
            </Button>
          </Link>
          <Link href="/estimates/new">
            <Button size="sm" variant="outline" className="gap-1.5 transition-all duration-200" data-testid="button-new-estimate">
              <Calculator className="w-4 h-4" />
              Estimate
            </Button>
          </Link>
          <Link href="/pipeline">
            <Button size="sm" variant="outline" className="gap-1.5 transition-all duration-200" data-testid="button-pipeline">
              <GitBranch className="w-4 h-4" />
              Pipeline
            </Button>
          </Link>
          <Link href="/ai">
            <Button size="sm" variant="outline" className="gap-1.5 transition-all duration-200" data-testid="button-ai-assistant">
              <Sparkles className="w-4 h-4" />
              AI
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {statCards.map(({ key, label, icon: Icon, bg, iconColor, suffix, href }) => (
          <Link key={key} href={href}>
            <Card className="transition-all duration-200 hover:shadow-md border cursor-pointer hover-elevate">
              <CardContent className="p-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${bg}`}>
                    <Icon className={`w-5 h-5 ${iconColor}`} />
                  </div>
                  <span className="text-sm font-medium text-muted-foreground">{label}</span>
                </div>
                <p className="text-3xl font-bold tracking-tight" data-testid={`text-${key === "approvalRate" ? "approval-rate" : key === "total" ? "total-quotes" : key + "-quotes"}`}>
                  {statValues[key]}{suffix || ""}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <QuickNoteInput />

      <MeetingBriefings />

      <FollowUpEngine />

      {stats.lowStockProducts && stats.lowStockProducts.length > 0 && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardHeader className="pb-3 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-4 h-4" />
              Low Stock Alert
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            <div className="space-y-2">
              {stats.lowStockProducts.map(product => (
                <Link key={product.id} href="/products">
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-background border border-destructive/20 cursor-pointer transition-all duration-200 hover:border-destructive/40 hover:shadow-sm" data-testid={`low-stock-item-${product.id}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Package className="w-4 h-4 text-destructive flex-shrink-0" />
                      <span className="text-sm font-medium truncate">{product.name}</span>
                    </div>
                    <span className="text-sm text-destructive font-semibold flex-shrink-0">{product.stockQuantity} / {product.minStockQuantity}</span>
                  </div>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold tracking-tight">Recent Activity</h2>
          <Link href="/quotes">
            <span className="text-sm text-primary font-medium hover:underline cursor-pointer transition-all duration-200">View all</span>
          </Link>
        </div>

        {stats.recentQuotes.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center">
              <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
                <FileText className="w-7 h-7 text-muted-foreground" />
              </div>
              <p className="font-medium mb-1">No documents yet</p>
              <p className="text-sm text-muted-foreground">Create your first quote or proforma invoice</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {stats.recentQuotes.map((quote) => (
              <Link key={quote.id} href={`/quotes/${quote.id}`}>
                <Card className="hover-elevate active-elevate-2 cursor-pointer transition-all duration-200 hover:shadow-md border">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate" data-testid={`text-quote-client-${quote.id}`}>
                          {quote.clientName}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {quote.docNumber || (quote.type === "invoice" ? "Invoice" : "Proforma")} &middot; {new Date(quote.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="font-bold text-sm tabular-nums" data-testid={`text-quote-total-${quote.id}`}>
                          {Number(quote.total).toLocaleString()} {quote.currency}
                        </span>
                        <StatusBadge status={quote.status} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
