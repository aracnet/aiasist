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
  Send, Copy, Check, MessageSquare, Mail, Brain, Zap, Calendar, GitBranch,
  Calculator, ArrowUpRight, CircleDot, ClipboardList,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Quote, Product, PipelineStage, PipelineDeal } from "@shared/schema";

type DashboardStats = {
  total: number; pending: number; approved: number; rejected: number; approvalRate: number;
  draftCount: number; sentCount: number; viewedCount: number; approvedCount: number; rejectedCount: number;
  approvedValue: number; pendingValue: number;
  recentQuotes: Quote[]; recentApproved: Quote[];
  lowStockProducts: Product[];
  pipelineStages: PipelineStage[]; pipelineDeals: PipelineDeal[];
  expiringEstimates: number;
};

function fmt(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

const STAGE_COLOR_MAP: Record<string, string> = {
  blue: "#3b82f6", green: "#22c55e", yellow: "#eab308", orange: "#f97316",
  red: "#ef4444", violet: "#8b5cf6", slate: "#64748b",
};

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
      toast({ title: "Voice not supported", description: "Use Chrome.", variant: "destructive" });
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
          Type or speak a note — AI will summarize it and schedule follow-up actions automatically.
        </p>
      </CardHeader>
      <CardContent className="px-5 pb-4 space-y-3">
        <div className="relative">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder='e.g. "Met with NID Global about i-Control project. They want a discount. Remind me to call them next Wednesday at 14:00."'
            className="min-h-[80px] pr-10 text-sm resize-none"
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
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">Ctrl+Enter to save</span>
          <Button size="sm" onClick={() => createNote.mutate(note.trim())} disabled={!note.trim() || createNote.isPending} className="gap-1.5" data-testid="button-save-note">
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
  const upcoming = events.filter((e: any) => !e.estimateId && !e.noteId).slice(0, 3);

  if (isLoading || upcoming.length === 0) return null;

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold flex items-center gap-2"><CalendarClock className="w-4 h-4 text-primary" />Upcoming Events</h3>
      {upcoming.map((event: any) => {
        const minutesUntil = Math.round((new Date(event.startTime).getTime() - Date.now()) / 60000);
        const timeLabel = minutesUntil <= 5 ? "Now" : minutesUntil < 60 ? `${minutesUntil}m` : `${Math.round(minutesUntil / 60)}h`;
        return (
          <div key={event.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 bg-card">
            <div className="flex items-center gap-2 min-w-0">
              <Calendar className="w-3.5 h-3.5 text-primary flex-shrink-0" />
              <p className="text-sm font-medium truncate" data-testid={`text-event-title-${event.id}`}>{event.title}</p>
            </div>
            <span className={`flex-shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${minutesUntil <= 15 ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" : "bg-primary/10 text-primary"}`}>{timeLabel}</span>
          </div>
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
    onError: () => toast({ title: "Failed to generate draft", variant: "destructive" }),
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
      <div className="space-y-2">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-500" />
          Follow-ups Needed
          <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">{overdue.length}</span>
        </h3>
        {overdue.map((quote) => {
          const daysAgo = Math.floor((Date.now() - new Date(quote.createdAt).getTime()) / 86400000);
          return (
            <div key={quote.id} className="flex items-center justify-between gap-2 rounded-lg border border-amber-200/60 dark:border-amber-900/40 px-3 py-2 bg-card">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Link href={`/quotes/${quote.id}`}>
                    <span className="text-sm font-semibold hover:underline cursor-pointer text-primary" data-testid={`link-followup-quote-${quote.id}`}>{quote.docNumber || "Draft"}</span>
                  </Link>
                  <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-full ${daysAgo >= 7 ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"}`} data-testid={`badge-followup-days-${quote.id}`}>{daysAgo}d</span>
                </div>
                <p className="text-xs text-muted-foreground truncate">{quote.clientName} · {Number(quote.total).toLocaleString()} {quote.currency}</p>
              </div>
              <div className="flex gap-1 flex-shrink-0">
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleDraftFollowUp(quote, "whatsapp")} data-testid={`button-followup-whatsapp-${quote.id}`} title="WhatsApp"><MessageSquare className="w-3.5 h-3.5 text-emerald-600" /></Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleDraftFollowUp(quote, "email")} data-testid={`button-followup-email-${quote.id}`} title="Email"><Mail className="w-3.5 h-3.5 text-blue-600" /></Button>
              </div>
            </div>
          );
        })}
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
              <Button size="sm" variant={draftType === "whatsapp" ? "default" : "outline"} className="gap-1.5 h-8 text-xs" onClick={() => { setDraftType("whatsapp"); draftMutation.mutate({ quoteId: draftModal!.quoteId, type: "whatsapp" }); setDraftText(""); setCopied(false); }} data-testid="button-draft-whatsapp"><MessageSquare className="w-3.5 h-3.5" /> WhatsApp</Button>
              <Button size="sm" variant={draftType === "email" ? "default" : "outline"} className="gap-1.5 h-8 text-xs" onClick={() => { setDraftType("email"); draftMutation.mutate({ quoteId: draftModal!.quoteId, type: "email" }); setDraftText(""); setCopied(false); }} data-testid="button-draft-email"><Mail className="w-3.5 h-3.5" /> Email</Button>
            </div>
            {draftMutation.isPending ? (
              <div className="flex items-center justify-center py-10 gap-2 text-muted-foreground">
                <LoaderCircle className="w-5 h-5 animate-spin text-primary" />
                <span className="text-sm">Generating message...</span>
              </div>
            ) : draftText ? (
              <>
                <Textarea value={draftText} onChange={(e) => setDraftText(e.target.value)} className="min-h-[180px] text-sm font-mono resize-none" data-testid="textarea-draft-message" />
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
  const { data, isLoading } = useQuery<DashboardStats>({ queryKey: ["/api/dashboard/stats"] });

  if (isLoading) {
    return (
      <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-36" />
          <div className="flex gap-2">
            {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-9 w-24" />)}
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr_280px] gap-5">
          <Skeleton className="h-[420px] rounded-xl" />
          <Skeleton className="h-[420px] rounded-xl" />
          <Skeleton className="h-[420px] rounded-xl" />
        </div>
      </div>
    );
  }

  const s = data || {
    total: 0, pending: 0, approved: 0, rejected: 0, approvalRate: 0,
    draftCount: 0, sentCount: 0, viewedCount: 0, approvedCount: 0, rejectedCount: 0,
    approvedValue: 0, pendingValue: 0,
    recentQuotes: [], recentApproved: [], lowStockProducts: [],
    pipelineStages: [], pipelineDeals: [], expiringEstimates: 0,
  };

  // Funnel data
  const funnel = [
    { key: "draft",    label: "Draft",    count: s.draftCount,    color: "bg-slate-400",   barColor: "#94a3b8" },
    { key: "sent",     label: "Sent",     count: s.sentCount,     color: "bg-blue-500",    barColor: "#3b82f6" },
    { key: "viewed",   label: "Viewed",   count: s.viewedCount,   color: "bg-violet-500",  barColor: "#8b5cf6" },
    { key: "approved", label: "Approved", count: s.approvedCount, color: "bg-emerald-500", barColor: "#22c55e" },
    { key: "rejected", label: "Rejected", count: s.rejectedCount, color: "bg-red-400",     barColor: "#f87171" },
  ];
  const maxFunnelCount = Math.max(...funnel.map(f => f.count), 1);

  // Pipeline summary
  const openDeals = s.pipelineDeals.filter(d => d.status === "open");
  const stagesWithCounts = s.pipelineStages
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(stage => ({
      ...stage,
      count: openDeals.filter(d => d.stageId === stage.id).length,
      value: openDeals.filter(d => d.stageId === stage.id).reduce((sum, d) => sum + Number(d.value || 0), 0),
    }))
    .filter(s => s.count > 0);
  const maxStageCount = Math.max(...stagesWithCounts.map(s => s.count), 1);

  const showPipeline = stagesWithCounts.length > 0;

  return (
    <div className="p-5 md:p-7 space-y-6 max-w-7xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-dashboard-title">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Welcome back — here's your sales overview</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Link href="/quotes/new">
            <Button size="sm" className="gap-1.5" data-testid="button-new-quote"><Plus className="w-4 h-4" />New Document</Button>
          </Link>
          <Link href="/estimates/new">
            <Button size="sm" variant="outline" className="gap-1.5" data-testid="button-new-estimate"><Calculator className="w-4 h-4" />Estimate</Button>
          </Link>
          <Link href="/pipeline">
            <Button size="sm" variant="outline" className="gap-1.5" data-testid="button-pipeline"><GitBranch className="w-4 h-4" />Pipeline</Button>
          </Link>
          <Link href="/ai">
            <Button size="sm" variant="outline" className="gap-1.5" data-testid="button-ai-assistant"><Sparkles className="w-4 h-4" />AI</Button>
          </Link>
        </div>
      </div>

      {/* Main 3-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr_270px] gap-5 items-start">

        {/* ── Column 1: Revenue Overview (dark card) ── */}
        <div
          className="rounded-xl p-5 space-y-5 text-sm"
          style={{ background: "hsl(var(--sidebar))", color: "hsl(var(--sidebar-foreground))" }}
          data-testid="card-revenue-overview"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}>Approved Revenue</p>
            <p className="text-4xl font-extrabold tracking-tight mt-1 leading-none" data-testid="text-approved-value">{fmt(s.approvedValue)}</p>
            <p className="text-xs mt-1" style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}>from {s.approvedCount} approved document{s.approvedCount !== 1 ? "s" : ""}</p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}>Pending Pipeline</p>
            <p className="text-3xl font-bold tracking-tight mt-1 leading-none" style={{ color: "hsl(var(--sidebar-primary))" }} data-testid="text-pending-value">{fmt(s.pendingValue)}</p>
            <p className="text-xs mt-1" style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}>across {s.pending} open document{s.pending !== 1 ? "s" : ""}</p>
          </div>

          {/* Approval rate bar */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}>Approval Rate</p>
              <span className="text-sm font-bold" data-testid="text-approval-rate">{s.approvalRate}%</span>
            </div>
            <div className="h-2 rounded-full" style={{ background: "hsl(var(--sidebar-foreground) / 0.15)" }}>
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{ width: `${s.approvalRate}%`, background: "hsl(var(--sidebar-primary))" }}
              />
            </div>
            <div className="flex justify-between text-[11px] mt-1" style={{ color: "hsl(var(--sidebar-foreground) / 0.5)" }}>
              <span>{s.approvedCount} won</span>
              <span>{s.rejectedCount} lost</span>
            </div>
          </div>

          {/* KPI row */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            {[
              { label: "Total Docs", value: s.total, icon: FileText },
              { label: "Pending", value: s.pending, icon: Clock },
              { label: "Expiring Est.", value: s.expiringEstimates, icon: AlertTriangle },
              { label: "Low Stock", value: s.lowStockProducts.length, icon: Package },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-lg p-3" style={{ background: "hsl(var(--sidebar-foreground) / 0.07)" }}>
                <Icon className="w-4 h-4 mb-1" style={{ color: "hsl(var(--sidebar-primary))" }} />
                <p className="text-xl font-bold leading-none">{value}</p>
                <p className="text-[11px] mt-0.5" style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}>{label}</p>
              </div>
            ))}
          </div>

          <Link href="/quotes">
            <div className="flex items-center justify-between rounded-lg px-3 py-2.5 cursor-pointer transition-colors"
              style={{ background: "hsl(var(--sidebar-foreground) / 0.07)" }}
              data-testid="link-view-all-docs"
            >
              <span className="text-xs font-semibold" style={{ color: "hsl(var(--sidebar-primary))" }}>View all documents</span>
              <ArrowUpRight className="w-3.5 h-3.5" style={{ color: "hsl(var(--sidebar-primary))" }} />
            </div>
          </Link>
        </div>

        {/* ── Column 2: Funnel + Pipeline ── */}
        <div className="space-y-4">
          {/* Document Funnel */}
          <Card>
            <CardHeader className="pb-2 pt-4 px-5">
              <CardTitle className="text-base flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                Document Funnel
                <span className="text-xs font-normal text-muted-foreground ml-auto">{s.total} total</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-5 space-y-3">
              {funnel.map(({ key, label, count, color, barColor }) => {
                const pct = Math.round((count / maxFunnelCount) * 100);
                return (
                  <div key={key} className="space-y-1" data-testid={`funnel-row-${key}`}>
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${color}`} />
                        <span className="font-medium">{label}</span>
                      </div>
                      <span className="font-bold tabular-nums">{count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{ width: `${pct}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
              {s.total > 0 && (
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t">
                  <span>Conversion rate</span>
                  <span className="font-semibold text-foreground">{s.approvalRate}%</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Pipeline Stages or Recent Docs */}
          {showPipeline ? (
            <Card>
              <CardHeader className="pb-2 pt-4 px-5">
                <CardTitle className="text-base flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-primary" />
                  Deal Pipeline
                  <Link href="/pipeline" className="ml-auto">
                    <span className="text-xs font-normal text-primary hover:underline flex items-center gap-0.5">View <ArrowUpRight className="w-3 h-3" /></span>
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5 pb-5 space-y-3">
                {stagesWithCounts.map(stage => {
                  const pct = Math.round((stage.count / maxStageCount) * 100);
                  const stageColor = STAGE_COLOR_MAP[stage.color] || "#6366f1";
                  return (
                    <div key={stage.id} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: stageColor }} />
                          <span className="font-medium">{stage.name}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">{fmt(stage.value)}</span>
                          <span className="font-bold tabular-nums">{stage.count}</span>
                        </div>
                      </div>
                      <div className="h-2 rounded-full bg-muted">
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: stageColor }} />
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t">
                  <span>Total open deals</span>
                  <span className="font-semibold text-foreground">{openDeals.length}</span>
                </div>
              </CardContent>
            </Card>
          ) : (
            /* Recent Documents when no pipeline */
            <Card>
              <CardHeader className="pb-2 pt-4 px-5">
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="w-4 h-4 text-primary" />
                  Recent Documents
                  <Link href="/quotes" className="ml-auto">
                    <span className="text-xs font-normal text-primary hover:underline flex items-center gap-0.5">All <ArrowUpRight className="w-3 h-3" /></span>
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5 pb-4 divide-y">
                {s.recentQuotes.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No documents yet.</p>
                ) : s.recentQuotes.map(q => (
                  <Link key={q.id} href={`/quotes/${q.id}`}>
                    <div className="flex items-center justify-between py-2.5 cursor-pointer hover:bg-muted/40 -mx-5 px-5 transition-colors" data-testid={`link-recent-doc-${q.id}`}>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{q.docNumber || "Draft"}</p>
                        <p className="text-xs text-muted-foreground truncate">{q.clientName}</p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-semibold">{Number(q.total).toLocaleString()} {q.currency}</p>
                        <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-full ${q.status === "approved" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" : q.status === "rejected" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" : q.status === "sent" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{q.status}</span>
                      </div>
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* ── Column 3: Follow-ups + Recent Approved ── */}
        <div className="space-y-5">
          <FollowUpEngine />

          {/* Recently Approved */}
          {s.recentApproved.length > 0 && (
            <Card>
              <CardHeader className="pb-2 pt-4 px-5">
                <CardTitle className="text-sm flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-500" />
                  Recently Approved
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5 pb-4 divide-y">
                {s.recentApproved.map(q => {
                  const daysAgo = Math.floor((Date.now() - new Date(q.createdAt).getTime()) / 86400000);
                  return (
                    <Link key={q.id} href={`/quotes/${q.id}`}>
                      <div className="flex items-start justify-between py-2.5 gap-2 cursor-pointer hover:bg-muted/40 -mx-5 px-5 transition-colors" data-testid={`link-approved-doc-${q.id}`}>
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-snug">{q.clientName}</p>
                          <p className="text-[11px] text-muted-foreground">{q.docNumber || "Draft"} · {daysAgo}d ago</p>
                        </div>
                        <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 flex-shrink-0">{Number(q.total).toLocaleString()} {q.currency}</p>
                      </div>
                    </Link>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Expiring estimates alert */}
          {s.expiringEstimates > 0 && (
            <Link href="/estimates">
              <Card className="border-orange-300/60 dark:border-orange-800/40 cursor-pointer hover:shadow-md transition-shadow" data-testid="card-expiring-estimates">
                <CardContent className="p-4 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center flex-shrink-0">
                    <ClipboardList className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{s.expiringEstimates} estimate{s.expiringEstimates !== 1 ? "s" : ""} expiring</p>
                    <p className="text-xs text-muted-foreground">Within the next 7 days</p>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-muted-foreground ml-auto" />
                </CardContent>
              </Card>
            </Link>
          )}

          {/* Low stock alert */}
          {s.lowStockProducts.length > 0 && (
            <Card className="border-destructive/40 bg-destructive/5">
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="text-sm flex items-center gap-2 text-destructive">
                  <AlertTriangle className="w-4 h-4" />
                  Low Stock
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-1.5">
                {s.lowStockProducts.slice(0, 4).map(product => (
                  <Link key={product.id} href="/products">
                    <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 bg-background border border-destructive/20 cursor-pointer hover:border-destructive/40 transition-colors" data-testid={`low-stock-item-${product.id}`}>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Package className="w-3.5 h-3.5 text-destructive flex-shrink-0" />
                        <span className="text-xs font-medium truncate">{product.name}</span>
                      </div>
                      <span className="text-xs text-destructive font-bold flex-shrink-0">{product.stockQuantity}/{product.minStockQuantity}</span>
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Meeting briefings */}
          <MeetingBriefings />
        </div>
      </div>

      {/* Quick Note — full width below */}
      <QuickNoteInput />

      {/* Recent docs list when pipeline IS shown above */}
      {showPipeline && (
        <Card>
          <CardHeader className="pb-2 pt-4 px-5">
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" />
              Recent Documents
              <Link href="/quotes" className="ml-auto">
                <span className="text-xs font-normal text-primary hover:underline flex items-center gap-0.5">View all <ArrowUpRight className="w-3 h-3" /></span>
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {s.recentQuotes.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <CircleDot className="w-8 h-8 mx-auto mb-2 text-muted-foreground/40" />
                <p className="text-sm">No documents yet. Create your first Proforma Invoice to get started.</p>
                <Link href="/quotes/new">
                  <Button size="sm" className="mt-4 gap-1.5" data-testid="button-create-first-quote"><Plus className="w-4 h-4" />New Document</Button>
                </Link>
              </div>
            ) : (
              <div className="divide-y">
                {s.recentQuotes.map(q => (
                  <Link key={q.id} href={`/quotes/${q.id}`}>
                    <div className="flex items-center gap-4 py-2.5 cursor-pointer hover:bg-muted/40 -mx-5 px-5 transition-colors" data-testid={`link-recent-doc-${q.id}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{q.docNumber || "Draft"}</p>
                        <p className="text-xs text-muted-foreground">{q.clientName}</p>
                      </div>
                      <div className="text-xs text-muted-foreground flex-shrink-0">{new Date(q.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</div>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${q.status === "approved" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" : q.status === "rejected" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" : q.status === "sent" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" : q.status === "viewed" ? "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{q.status}</span>
                      <p className="text-sm font-bold flex-shrink-0">{Number(q.total).toLocaleString()} {q.currency}</p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
