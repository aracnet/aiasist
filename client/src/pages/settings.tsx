import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Save, Plus, X, Tag, Coins, Receipt, Package, Building2, Upload, Hash, StickyNote, Pencil, Check, Mail, Layers, Trash2, ArrowLeftRight, Settings2, ArrowUp, ArrowDown, RefreshCw, AlertTriangle, Landmark, Star, RotateCcw } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { AppSettings, CompanyProfile, NoteTag, EmailTemplate, PipelineStage, BankAccount } from "@shared/schema";

const PRESET_COLORS = [
  "#6366f1", "#8b5cf6", "#ec4899", "#ef4444",
  "#f97316", "#eab308", "#22c55e", "#14b8a6",
  "#3b82f6", "#64748b",
];

function NoteTagsSection() {
  const { toast } = useToast();
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#6366f1");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("");

  const { data: tags = [], isLoading } = useQuery<NoteTag[]>({ queryKey: ["/api/note-tags"] });

  const loadDefaultsMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/settings/seed-defaults"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/note-tags"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline/stages"] });
      toast({ title: "Varsayılan etiketler yüklendi" });
    },
    onError: (err: any) => toast({ title: "Hata", description: err.message, variant: "destructive" }),
  });

  const createTag = useMutation({
    mutationFn: () => apiRequest("POST", "/api/note-tags", { name: newName.trim(), colorCode: newColor }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/note-tags"] });
      setNewName(""); setNewColor("#6366f1");
      toast({ title: "Etiket oluşturuldu" });
    },
    onError: (err: any) => toast({ title: "Hata", description: err.message, variant: "destructive" }),
  });

  const updateTag = useMutation({
    mutationFn: ({ id, name, colorCode }: { id: number; name: string; colorCode: string }) =>
      apiRequest("PUT", `/api/note-tags/${id}`, { name, colorCode }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/note-tags"] });
      setEditingId(null);
      toast({ title: "Etiket güncellendi" });
    },
    onError: (err: any) => toast({ title: "Hata", description: err.message, variant: "destructive" }),
  });

  const deleteTag = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/note-tags/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/note-tags"] });
      toast({ title: "Etiket silindi" });
    },
    onError: (err: any) => toast({ title: "Hata", description: err.message, variant: "destructive" }),
  });

  const startEdit = (tag: NoteTag) => {
    setEditingId(tag.id);
    setEditName(tag.name);
    setEditColor(tag.colorCode);
  };

  const saveEdit = () => {
    if (!editName.trim() || !editingId) return;
    updateTag.mutate({ id: editingId, name: editName.trim(), colorCode: editColor });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <StickyNote className="w-5 h-5" />
          Note Tags Management
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Not etiketleri oluşturun, renk atayın ve notlarınızı kategorilere ayırın.</p>

        {isLoading ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <div className="space-y-2">
            {tags.length === 0 && (
              <div className="flex items-center gap-3">
                <p className="text-sm text-muted-foreground">Henüz etiket yok.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => loadDefaultsMutation.mutate()}
                  disabled={loadDefaultsMutation.isPending}
                  data-testid="button-load-default-tags"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1" />
                  Load defaults
                </Button>
              </div>
            )}
            {tags.map(tag => (
              <div key={tag.id} className="p-2 border rounded-md">
                {editingId === tag.id ? (
                  <div className="space-y-2">
                    <div className="flex gap-1.5 flex-wrap">
                      {PRESET_COLORS.map(c => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditColor(c)}
                          className="w-7 h-7 rounded-md border-2 transition-all"
                          style={{ backgroundColor: c, borderColor: editColor === c ? "#000" : "transparent" }}
                          data-testid={`button-edit-color-${c}`}
                        />
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Input
                        value={editName}
                        onChange={e => setEditName(e.target.value)}
                        className="h-9 text-base flex-1"
                        onKeyDown={e => e.key === "Enter" && saveEdit()}
                        data-testid={`input-edit-tag-name-${tag.id}`}
                      />
                      <button
                        onClick={saveEdit}
                        className="p-2 rounded text-green-600 border border-green-200 bg-green-50 dark:bg-green-950 dark:border-green-800"
                        data-testid={`button-save-tag-${tag.id}`}
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="p-2 rounded text-muted-foreground border border-border bg-muted"
                        data-testid={`button-cancel-edit-tag-${tag.id}`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded-sm flex-shrink-0"
                      style={{ backgroundColor: tag.colorCode }}
                    />
                    <span
                      className="flex-1 text-sm font-medium px-2 py-0.5 rounded text-white text-xs"
                      style={{ backgroundColor: tag.colorCode }}
                    >
                      {tag.name}
                    </span>
                    <button
                      onClick={() => startEdit(tag)}
                      className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted"
                      data-testid={`button-edit-tag-${tag.id}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteTag.mutate(tag.id)}
                      className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      data-testid={`button-delete-tag-${tag.id}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="border-t pt-3 space-y-3">
          <p className="text-xs font-medium text-muted-foreground">Yeni etiket ekle</p>
          <div className="flex gap-2 flex-wrap">
            {PRESET_COLORS.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setNewColor(c)}
                className="w-8 h-8 rounded-md border-2 transition-all"
                style={{ backgroundColor: c, borderColor: newColor === c ? "#000" : "transparent" }}
                data-testid={`button-color-${c}`}
              />
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              value={newName}
              onChange={e => setNewName(e.target.value)}
              placeholder="TOPLANTI, TEKLIF, HATIRLATMA..."
              onKeyDown={e => e.key === "Enter" && newName.trim() && createTag.mutate()}
              data-testid="input-new-tag-name"
              className="text-base h-10"
            />
            <Button
              onClick={() => createTag.mutate()}
              disabled={!newName.trim() || createTag.isPending}
              data-testid="button-add-note-tag"
              className="h-10 px-4 shrink-0"
            >
              <Plus className="w-4 h-4 mr-1" />
              Ekle
            </Button>
          </div>
          {newName && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Önizleme:</span>
              <span
                className="px-2 py-0.5 rounded text-[11px] font-medium text-white"
                style={{ backgroundColor: newColor }}
              >
                {newName}
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

const EMAIL_TEMPLATE_VARS = [
  "[ClientName]", "[DocumentType]", "[DocumentNumber]",
  "[TotalAmount]", "[SenderName]", "[CompanyName]",
];

const TEMPLATE_OPTIONS = [
  { value: "document_send",     label: "Document Delivery" },
  { value: "payment_reminder",  label: "Payment Reminder" },
];

const STAGE_COLOR_OPTIONS = [
  { value: "blue",   bg: "bg-blue-500" },
  { value: "green",  bg: "bg-emerald-500" },
  { value: "yellow", bg: "bg-amber-400" },
  { value: "orange", bg: "bg-orange-500" },
  { value: "red",    bg: "bg-red-500" },
  { value: "violet", bg: "bg-violet-500" },
  { value: "slate",  bg: "bg-slate-400" },
];

function PipelineStagesSection() {
  const { toast } = useToast();
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("blue");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("blue");

  const { data: stages = [], isLoading } = useQuery<PipelineStage[]>({
    queryKey: ["/api/pipeline/stages"],
  });

  const loadDefaultsMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/settings/seed-defaults"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline/stages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/note-tags"] });
      toast({ title: "Default stages loaded" });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const createMutation = useMutation({
    mutationFn: (data: { name: string; color: string; sortOrder: number }) =>
      apiRequest("POST", "/api/pipeline/stages", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline/stages"] });
      setNewName("");
      setNewColor("blue");
      toast({ title: "Stage added" });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }: { id: number; name?: string; color?: string; sortOrder?: number }) =>
      apiRequest("PATCH", `/api/pipeline/stages/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline/stages"] });
      setEditingId(null);
      toast({ title: "Stage updated" });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/pipeline/stages/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline/stages"] });
      toast({ title: "Stage deleted" });
    },
    onError: (err: any) => toast({ title: "Cannot delete stage", description: err.message, variant: "destructive" }),
  });

  function startEdit(stage: PipelineStage) {
    setEditingId(stage.id);
    setEditName(stage.name);
    setEditColor(stage.color);
  }

  function saveEdit() {
    if (!editName.trim() || editingId === null) return;
    updateMutation.mutate({ id: editingId, name: editName.trim(), color: editColor });
  }

  function addStage() {
    if (!newName.trim()) return;
    const sortOrder = stages.length > 0 ? Math.max(...stages.map((s) => s.sortOrder)) + 1 : 0;
    createMutation.mutate({ name: newName.trim(), color: newColor, sortOrder });
  }

  function moveStage(stage: PipelineStage, direction: "up" | "down") {
    const sorted = [...stages].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = sorted.findIndex((s) => s.id === stage.id);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const swapStage = sorted[swapIdx];
    Promise.all([
      apiRequest("PATCH", `/api/pipeline/stages/${stage.id}`, { sortOrder: swapStage.sortOrder }),
      apiRequest("PATCH", `/api/pipeline/stages/${swapStage.id}`, { sortOrder: stage.sortOrder }),
    ]).then(() => queryClient.invalidateQueries({ queryKey: ["/api/pipeline/stages"] }));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Layers className="w-4 h-4" />
          Pipeline Stages
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : (
          <>
            {stages.length === 0 && (
              <div className="flex items-center gap-3">
                <p className="text-sm text-muted-foreground">Henüz aşama yok.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => loadDefaultsMutation.mutate()}
                  disabled={loadDefaultsMutation.isPending}
                  data-testid="button-load-default-stages"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1" />
                  Load defaults
                </Button>
              </div>
            )}
            {[...stages].sort((a, b) => a.sortOrder - b.sortOrder).map((stage, idx, sorted) =>
              editingId === stage.id ? (
                <div key={stage.id} className="space-y-2 p-2 border rounded-md bg-muted/30">
                  <div className="flex gap-2 flex-wrap">
                    {STAGE_COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setEditColor(c.value)}
                        className={`w-7 h-7 rounded-full ${c.bg} ${editColor === c.value ? "ring-2 ring-offset-2 ring-foreground/60" : ""}`}
                        data-testid={`color-edit-${c.value}-${stage.id}`}
                      />
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="flex-1 h-9 text-base"
                      data-testid={`input-stage-name-${stage.id}`}
                      onKeyDown={(e) => { if (e.key === "Enter") saveEdit(); if (e.key === "Escape") setEditingId(null); }}
                      autoFocus
                    />
                    <Button size="sm" variant="ghost" onClick={saveEdit} disabled={updateMutation.isPending} data-testid={`button-save-stage-${stage.id}`} className="h-9 w-9 p-0">
                      <Check className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingId(null)} data-testid={`button-cancel-stage-${stage.id}`} className="h-9 w-9 p-0">
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ) : (
                <div key={stage.id} className="flex items-center gap-1">
                  <div className="flex flex-col">
                    <button
                      type="button"
                      onClick={() => moveStage(stage, "up")}
                      disabled={idx === 0}
                      className="p-0.5 text-muted-foreground disabled:opacity-20 hover:text-foreground"
                      data-testid={`button-move-up-${stage.id}`}
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStage(stage, "down")}
                      disabled={idx === sorted.length - 1}
                      className="p-0.5 text-muted-foreground disabled:opacity-20 hover:text-foreground"
                      data-testid={`button-move-down-${stage.id}`}
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                  <div className={`w-3 h-3 rounded-full shrink-0 ${STAGE_COLOR_OPTIONS.find((c) => c.value === stage.color)?.bg ?? "bg-slate-400"}`} />
                  <span className="flex-1 text-sm" data-testid={`text-stage-name-${stage.id}`}>{stage.name}</span>
                  <Button size="sm" variant="ghost" onClick={() => startEdit(stage)} data-testid={`button-edit-stage-${stage.id}`}>
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(stage.id)} disabled={deleteMutation.isPending} data-testid={`button-delete-stage-${stage.id}`}>
                    <Trash2 className="w-3.5 h-3.5 text-destructive" />
                  </Button>
                </div>
              )
            )}
          </>
        )}

        <div className="border-t pt-3 space-y-3">
          <p className="text-xs text-muted-foreground font-medium">Yeni aşama ekle</p>
          <div className="flex gap-2 flex-wrap">
            {STAGE_COLOR_OPTIONS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setNewColor(c.value)}
                className={`w-7 h-7 rounded-full ${c.bg} ${newColor === c.value ? "ring-2 ring-offset-2 ring-foreground/60" : ""}`}
                data-testid={`color-new-${c.value}`}
              />
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              placeholder="Aşama adı..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="flex-1 h-10 text-base"
              data-testid="input-new-stage-name"
              onKeyDown={(e) => { if (e.key === "Enter") addStage(); }}
            />
            <Button onClick={addStage} disabled={!newName.trim() || createMutation.isPending} data-testid="button-add-stage" className="h-10 px-4 shrink-0">
              <Plus className="w-4 h-4 mr-1" />
              Ekle
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Settings() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Email template state ──
  const [selectedTemplateType, setSelectedTemplateType] = useState("document_send");
  const [tplSubject, setTplSubject] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [isResettingTemplate, setIsResettingTemplate] = useState(false);

  const [taxTypes, setTaxTypes] = useState<string[]>([]);
  const [defaultCurrency, setDefaultCurrency] = useState("TRY");
  const [customerTags, setCustomerTags] = useState<string[]>([]);
  const [productTags, setProductTags] = useState<string[]>([]);
  const [priceDecimals, setPriceDecimals] = useState(2);
  const [exchangeRates, setExchangeRates] = useState<Record<string, string>>({});
  const [newTaxType, setNewTaxType] = useState("");
  const [newTag, setNewTag] = useState("");
  const [newProductTag, setNewProductTag] = useState("");

  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [isFetchingRates, setIsFetchingRates] = useState(false);
  const [autoRefreshRates, setAutoRefreshRates] = useState(false);
  const [autoRefreshRatesInterval, setAutoRefreshRatesInterval] = useState(24);

  const [companyName, setCompanyName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [taxId, setTaxId] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  const { data: settings, isLoading: settingsLoading } = useQuery<AppSettings>({
    queryKey: ["/api/settings"],
  });

  const { data: profile, isLoading: profileLoading } = useQuery<CompanyProfile | null>({
    queryKey: ["/api/profile"],
  });

  const { data: emailTemplates = [] } = useQuery<EmailTemplate[]>({
    queryKey: ["/api/email-templates"],
  });

  // Sync form when template selection or data changes
  useEffect(() => {
    const tpl = emailTemplates.find(t => t.templateType === selectedTemplateType);
    if (tpl) {
      setTplSubject(tpl.subject);
      setTplBody(tpl.body);
    } else {
      setTplSubject("");
      setTplBody("");
    }
  }, [selectedTemplateType, emailTemplates]);

  const saveTemplateMutation = useMutation({
    mutationFn: () =>
      apiRequest("PUT", `/api/email-templates/${selectedTemplateType}`, {
        subject: tplSubject,
        body: tplBody,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-templates"] });
      toast({ title: "Template saved" });
    },
    onError: (err: any) => toast({ title: "Failed to save template", description: err.message, variant: "destructive" }),
  });

  const loadDefaultTemplatesMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/settings/seed-email-templates"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-templates"] });
      toast({ title: "Default templates loaded" });
    },
    onError: (err: any) => toast({ title: "Failed to load templates", description: err.message, variant: "destructive" }),
  });

  const handleResetToDefault = async () => {
    setIsResettingTemplate(true);
    try {
      const res = await apiRequest("GET", "/api/email-templates/defaults");
      const defaults: Record<string, { subject: string; body: string }> = await res.json();
      const def = defaults[selectedTemplateType];
      if (def) {
        setTplSubject(def.subject);
        setTplBody(def.body);
        toast({ title: "Template reset to default", description: "Review the content and save when ready." });
      }
    } catch (err: any) {
      toast({ title: "Failed to load defaults", description: err.message, variant: "destructive" });
    } finally {
      setIsResettingTemplate(false);
    }
  };

  useEffect(() => {
    if (settings) {
      setTaxTypes(settings.taxTypes || []);
      setDefaultCurrency(settings.defaultCurrency || "TRY");
      setCustomerTags(settings.customerTags || []);
      setProductTags(settings.productTags || []);
      setPriceDecimals((settings as any).priceDecimals ?? 2);
      const raw = (settings as any).exchangeRates || {};
      const strMap: Record<string, string> = {};
      for (const k of Object.keys(raw)) strMap[k] = String(raw[k]);
      setExchangeRates(strMap);
      if ((settings as any).exchangeRatesUpdatedAt) {
        setFetchedAt(new Date((settings as any).exchangeRatesUpdatedAt).toISOString());
      }
      setAutoRefreshRates((settings as any).autoRefreshRates ?? false);
      setAutoRefreshRatesInterval((settings as any).autoRefreshRatesInterval ?? 24);
    }
  }, [settings]);

  // Track which stale snapshot we've already attempted a one-shot refetch for,
  // so we don't keep scheduling retries if the background refresh fails.
  const refreshedForSnapshot = useRef<string | null>(null);

  // When auto-refresh is enabled and rates are stale, the server triggers a
  // background re-fetch after responding. Re-query settings after a short delay
  // so the freshly-fetched rates and updated timestamp show up automatically.
  // Only one attempt is made per stale snapshot to avoid accidental polling.
  useEffect(() => {
    if (!settings) return;
    const autoRefresh = (settings as any).autoRefreshRates;
    if (!autoRefresh) return;
    const intervalHours = Math.min(720, Math.max(1, (settings as any).autoRefreshRatesInterval ?? 24));
    const intervalMs = intervalHours * 60 * 60 * 1000;
    const lastUpdatedRaw: string | null = (settings as any).exchangeRatesUpdatedAt ?? null;
    const lastUpdated = lastUpdatedRaw ? new Date(lastUpdatedRaw).getTime() : 0;
    const isStale = Date.now() - lastUpdated > intervalMs;
    if (!isStale) return;
    // Use the raw timestamp (or "never") as a key for this stale snapshot.
    const snapshotKey = lastUpdatedRaw ?? "never";
    if (refreshedForSnapshot.current === snapshotKey) return;
    refreshedForSnapshot.current = snapshotKey;
    const timer = setTimeout(() => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
    }, 8000);
    return () => clearTimeout(timer);
  }, [settings]);

  useEffect(() => {
    if (profile) {
      setCompanyName(profile.companyName || "");
      setAddress(profile.address || "");
      setCity(profile.city || "");
      setCountry(profile.country || "");
      setPostalCode(profile.postalCode || "");
      setPhone(profile.phone || "");
      setEmail(profile.email || "");
      setWebsite(profile.website || "");
      setTaxId(profile.taxId || "");
      setLogoUrl(profile.logoUrl || "");
    }
  }, [profile]);

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      const numericRates: Record<string, number> = {};
      for (const k of Object.keys(exchangeRates)) {
        const v = parseFloat(exchangeRates[k]);
        if (!isNaN(v) && v > 0) numericRates[k] = v;
      }
      await apiRequest("POST", "/api/settings", {
        taxTypes,
        defaultCurrency,
        customerTags,
        productTags,
        priceDecimals,
        exchangeRates: numericRates,
        exchangeRatesUpdatedAt: fetchedAt || undefined,
        autoRefreshRates,
        autoRefreshRatesInterval,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({ title: "Settings saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const saveProfileMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/profile", {
        companyName,
        address: address || null,
        city: city || null,
        country: country || null,
        postalCode: postalCode || null,
        phone: phone || null,
        email: email || null,
        website: website || null,
        taxId: taxId || null,
        logoUrl: logoUrl || null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      toast({ title: "Company profile saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const addTaxType = () => {
    const trimmed = newTaxType.trim();
    if (trimmed && !taxTypes.includes(trimmed)) {
      setTaxTypes([...taxTypes, trimmed]);
      setNewTaxType("");
    }
  };

  const removeTaxType = (t: string) => {
    setTaxTypes(taxTypes.filter(x => x !== t));
  };

  const addTag = () => {
    const trimmed = newTag.trim();
    if (trimmed && !customerTags.includes(trimmed)) {
      setCustomerTags([...customerTags, trimmed]);
      setNewTag("");
    }
  };

  const removeTag = (t: string) => {
    setCustomerTags(customerTags.filter(x => x !== t));
  };

  const addProductTag = () => {
    const trimmed = newProductTag.trim();
    if (trimmed && !productTags.includes(trimmed)) {
      setProductTags([...productTags, trimmed]);
      setNewProductTag("");
    }
  };

  const removeProductTag = (t: string) => {
    setProductTags(productTags.filter(x => x !== t));
  };

  const handleFetchRates = async () => {
    setIsFetchingRates(true);
    try {
      const res = await fetch("/api/settings/exchange-rates/fetch");
      if (!res.ok) throw new Error("Failed to fetch rates");
      const data: { rates: Record<string, number>; fetchedAt: string } = await res.json();
      const strMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(data.rates)) strMap[k] = String(v);
      setExchangeRates(prev => ({ ...prev, ...strMap }));
      setFetchedAt(data.fetchedAt);
      toast({ title: "Live rates loaded", description: "Review and click Save Settings to apply." });
    } catch {
      toast({ title: "Could not fetch rates", description: "Check your connection and try again.", variant: "destructive" });
    } finally {
      setIsFetchingRates(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 2MB", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLogoUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  if (settingsLoading || profileLoading) {
    return <div className="p-4 max-w-2xl mx-auto space-y-4"><Skeleton className="h-64 w-full" /></div>;
  }

  return (
    <div className="p-6 md:p-8 max-w-2xl mx-auto pb-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-settings-title">Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Manage your company profile and app preferences</p>
      </div>

      <Tabs defaultValue="company">
        <TabsList className="mb-6 w-full grid grid-cols-5">
          <TabsTrigger value="company" data-testid="tab-company" title="Company">
            <Building2 className="w-4 h-4 sm:mr-1.5 shrink-0" />
            <span className="hidden sm:inline">Company</span>
          </TabsTrigger>
          <TabsTrigger value="app-settings" data-testid="tab-app-settings" title="App Settings">
            <Settings2 className="w-4 h-4 sm:mr-1.5 shrink-0" />
            <span className="hidden sm:inline">App Settings</span>
          </TabsTrigger>
          <TabsTrigger value="email-templates" data-testid="tab-email-templates" title="Email Templates">
            <Mail className="w-4 h-4 sm:mr-1.5 shrink-0" />
            <span className="hidden sm:inline">Email Templates</span>
          </TabsTrigger>
          <TabsTrigger value="pipeline" data-testid="tab-pipeline" title="Pipeline">
            <Layers className="w-4 h-4 sm:mr-1.5 shrink-0" />
            <span className="hidden sm:inline">Pipeline</span>
          </TabsTrigger>
          <TabsTrigger value="payment-accounts" data-testid="tab-payment-accounts" title="Payment Accounts">
            <Landmark className="w-4 h-4 sm:mr-1.5 shrink-0" />
            <span className="hidden sm:inline">Payment Accounts</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="company" className="space-y-4">
      <section className="space-y-4">
        {!companyName.trim() && !profileLoading && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 px-4 py-3" data-testid="banner-profile-incomplete">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Company profile is incomplete</p>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">Fill in your company name below so it appears on invoices and documents.</p>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            Company Profile
          </h2>
          <Button size="sm" onClick={() => saveProfileMutation.mutate()} disabled={!companyName || saveProfileMutation.isPending} data-testid="button-save-profile">
            <Save className="w-4 h-4 mr-1" />
            {saveProfileMutation.isPending ? "Saving..." : "Save Profile"}
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Logo</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              {logoUrl ? (
                <div className="relative">
                  <img src={logoUrl} alt="Company logo" className="h-16 w-auto max-w-[160px] object-contain border rounded-md p-1" data-testid="img-logo" />
                  <Button
                    size="icon"
                    variant="ghost"
                    className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-destructive text-destructive-foreground"
                    onClick={() => setLogoUrl("")}
                    data-testid="button-remove-logo"
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>
              ) : (
                <div className="h-16 w-28 border-2 border-dashed rounded-md flex items-center justify-center text-muted-foreground">
                  <Building2 className="w-6 h-6" />
                </div>
              )}
              <div>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid="button-upload-logo">
                  <Upload className="w-4 h-4 mr-1" />
                  Upload Logo
                </Button>
                <p className="text-xs text-muted-foreground mt-1">PNG, JPG - Max 2MB</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Company Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Company Name *</Label>
              <Input value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="Your company name" data-testid="input-company-name" />
            </div>
            <div>
              <Label>Tax ID / VKN</Label>
              <Input value={taxId} onChange={e => setTaxId(e.target.value)} placeholder="Tax ID" data-testid="input-tax-id" />
            </div>
            <div>
              <Label>Address</Label>
              <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Full address" data-testid="input-address" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>City</Label>
                <Input value={city} onChange={e => setCity(e.target.value)} placeholder="City" data-testid="input-city" />
              </div>
              <div>
                <Label>Country</Label>
                <Input value={country} onChange={e => setCountry(e.target.value)} placeholder="Country" data-testid="input-country" />
              </div>
              <div>
                <Label>Postal Code</Label>
                <Input value={postalCode} onChange={e => setPostalCode(e.target.value)} placeholder="Zip" data-testid="input-postal" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Phone</Label>
                <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+90 212 123 4567" data-testid="input-profile-phone" />
              </div>
              <div>
                <Label>Email</Label>
                <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="info@company.com" data-testid="input-profile-email" />
              </div>
            </div>
            <div>
              <Label>Website</Label>
              <Input value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://www.company.com" data-testid="input-website" />
            </div>
          </CardContent>
        </Card>
      </section>
        </TabsContent>

        <TabsContent value="app-settings" className="space-y-4">
        <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">App Settings</h2>
          <Button size="sm" onClick={() => saveSettingsMutation.mutate()} disabled={saveSettingsMutation.isPending} data-testid="button-save-settings">
            <Save className="w-4 h-4 mr-1" />
            {saveSettingsMutation.isPending ? "Saving..." : "Save Settings"}
          </Button>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Receipt className="w-5 h-5" />
                Tax Types
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Define the tax types available when creating products and quotes.</p>
              <div className="flex flex-wrap gap-2">
                {taxTypes.map(t => (
                  <Badge key={t} variant="secondary" className="text-sm py-1 px-2 gap-1">
                    {t}
                    <button onClick={() => removeTaxType(t)} className="ml-1 hover:text-destructive" data-testid={`button-remove-tax-${t.replace(/\s/g, "-")}`}>
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={newTaxType}
                  onChange={e => setNewTaxType(e.target.value)}
                  placeholder="e.g. KDV %8"
                  onKeyDown={e => e.key === "Enter" && addTaxType()}
                  data-testid="input-new-tax-type"
                />
                <Button variant="outline" size="sm" onClick={addTaxType} disabled={!newTaxType.trim()} data-testid="button-add-tax-type">
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Coins className="w-5 h-5" />
                Default Currency
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">The default currency used for new products and quotes.</p>
              <Select value={defaultCurrency} onValueChange={setDefaultCurrency}>
                <SelectTrigger className="w-40" data-testid="select-default-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TRY">TRY - Turkish Lira</SelectItem>
                  <SelectItem value="USD">USD - US Dollar</SelectItem>
                  <SelectItem value="EUR">EUR - Euro</SelectItem>
                  <SelectItem value="GBP">GBP - British Pound</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Hash className="w-5 h-5" />
                Price Decimal Places
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">Number of decimal places shown for prices in documents and line items.</p>
              <Select value={String(priceDecimals)} onValueChange={v => setPriceDecimals(parseInt(v))}>
                <SelectTrigger className="w-48" data-testid="select-price-decimals">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0 — No decimals (e.g. 1,250)</SelectItem>
                  <SelectItem value="2">2 — Standard (e.g. 1,250.00)</SelectItem>
                  <SelectItem value="3">3 — Extended (e.g. 1,250.000)</SelectItem>
                  <SelectItem value="4">4 — Precise (e.g. 1,250.0000)</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Tag className="w-5 h-5" />
                Customer Tags
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Define tags you can assign to customers for categorization.</p>
              <div className="flex flex-wrap gap-2">
                {customerTags.map(t => (
                  <Badge key={t} variant="outline" className="text-sm py-1 px-2 gap-1">
                    {t}
                    <button onClick={() => removeTag(t)} className="ml-1 hover:text-destructive" data-testid={`button-remove-tag-${t.replace(/\s/g, "-")}`}>
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
                {customerTags.length === 0 && (
                  <p className="text-sm text-muted-foreground">No tags defined yet.</p>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  value={newTag}
                  onChange={e => setNewTag(e.target.value)}
                  placeholder="e.g. VIP, Wholesale, Retail"
                  onKeyDown={e => e.key === "Enter" && addTag()}
                  data-testid="input-new-tag"
                />
                <Button variant="outline" size="sm" onClick={addTag} disabled={!newTag.trim()} data-testid="button-add-tag">
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Package className="w-5 h-5" />
                Product Tags
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Define tags you can assign to products for categorization.</p>
              <div className="flex flex-wrap gap-2">
                {productTags.map(t => (
                  <Badge key={t} variant="outline" className="text-sm py-1 px-2 gap-1">
                    {t}
                    <button onClick={() => removeProductTag(t)} className="ml-1 hover:text-destructive" data-testid={`button-remove-product-tag-${t.replace(/\s/g, "-")}`}>
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
                {productTags.length === 0 && (
                  <p className="text-sm text-muted-foreground">No product tags defined yet.</p>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  value={newProductTag}
                  onChange={e => setNewProductTag(e.target.value)}
                  placeholder="e.g. Featured, New Arrival, Clearance"
                  onKeyDown={e => e.key === "Enter" && addProductTag()}
                  data-testid="input-new-product-tag"
                />
                <Button variant="outline" size="sm" onClick={addProductTag} disabled={!newProductTag.trim()} data-testid="button-add-product-tag">
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <ArrowLeftRight className="w-5 h-5" />
                  Exchange Rates
                </CardTitle>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleFetchRates}
                  disabled={isFetchingRates}
                  data-testid="button-fetch-rates"
                  className="h-8 gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isFetchingRates ? "animate-spin" : ""}`} />
                  {isFetchingRates ? "Fetching..." : "Fetch Live Rates"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  Set how many <strong>{defaultCurrency}</strong> each foreign currency is worth. Used to calculate cost and profit in a common currency.
                </p>
              </div>
              {fetchedAt && (
                <p className="text-xs text-muted-foreground" data-testid="text-fetched-at">
                  Last fetched: {new Date(fetchedAt).toLocaleString()}
                </p>
              )}
              <div className="flex items-center justify-between rounded-md border px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">Auto-refresh rates</p>
                  <p className="text-xs text-muted-foreground">Automatically re-fetch rates in the background when they are stale</p>
                </div>
                <Switch
                  checked={autoRefreshRates}
                  onCheckedChange={setAutoRefreshRates}
                  data-testid="switch-auto-refresh-rates"
                />
              </div>
              {autoRefreshRates && (
                <div className="flex items-center gap-3 rounded-md border px-3 py-2.5">
                  <p className="text-sm font-medium shrink-0">Refresh if older than</p>
                  <Input
                    type="number"
                    min="1"
                    max="720"
                    step="1"
                    value={autoRefreshRatesInterval}
                    onChange={e => setAutoRefreshRatesInterval(Math.min(720, Math.max(1, parseInt(e.target.value) || 1)))}
                    className="h-8 w-20 text-sm"
                    data-testid="input-auto-refresh-interval"
                  />
                  <p className="text-sm text-muted-foreground shrink-0">hours</p>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {["USD", "EUR", "GBP", "AED", "SAR", "CHF", "JPY"].filter(c => c !== defaultCurrency).map(cur => (
                  <div key={cur} className="flex items-center gap-2">
                    <span className="text-sm font-medium w-12 shrink-0">1 {cur}</span>
                    <span className="text-muted-foreground text-sm">=</span>
                    <Input
                      type="number"
                      step="0.0001"
                      min="0"
                      placeholder="0.00"
                      value={exchangeRates[cur] ?? ""}
                      onChange={e => setExchangeRates(prev => ({ ...prev, [cur]: e.target.value }))}
                      className="h-8 text-sm"
                      data-testid={`input-rate-${cur}`}
                    />
                    <span className="text-sm text-muted-foreground shrink-0">{defaultCurrency}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <NoteTagsSection />
        </div>
      </div>
        </TabsContent>

        <TabsContent value="email-templates" className="space-y-6">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-1">
              <Mail className="w-5 h-5" />
              Email Templates
            </h2>
            <p className="text-sm text-muted-foreground">
              Customise the emails that are pre-filled when sending documents.
            </p>
          </div>

          {emailTemplates.length === 0 && (
            <div className="flex items-center gap-3 rounded-md border border-dashed px-4 py-3 text-sm text-muted-foreground">
              <span className="flex-1">No email templates found.</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadDefaultTemplatesMutation.mutate()}
                disabled={loadDefaultTemplatesMutation.isPending}
                data-testid="button-load-default-templates"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                {loadDefaultTemplatesMutation.isPending ? "Loading..." : "Load defaults"}
              </Button>
            </div>
          )}

          <div className="space-y-3">
            <Label>Template</Label>
            <Select value={selectedTemplateType} onValueChange={setSelectedTemplateType}>
              <SelectTrigger data-testid="select-template-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TEMPLATE_OPTIONS.map(opt => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Card>
            <CardContent className="pt-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="tpl-subject">Subject</Label>
                <Input
                  id="tpl-subject"
                  value={tplSubject}
                  onChange={e => setTplSubject(e.target.value)}
                  placeholder="Email subject line"
                  data-testid="input-tpl-subject"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tpl-body">Body</Label>
                <Textarea
                  id="tpl-body"
                  value={tplBody}
                  onChange={e => setTplBody(e.target.value)}
                  placeholder="Email body..."
                  className="min-h-[220px] font-mono text-sm resize-y"
                  data-testid="input-tpl-body"
                />
              </div>

              <div className="rounded-md bg-muted/50 border px-4 py-3 space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Available variables</p>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {EMAIL_TEMPLATE_VARS.map(v => (
                    <code key={v} className="text-xs bg-background border rounded px-1.5 py-0.5 text-foreground">{v}</code>
                  ))}
                </div>
              </div>

              <div className="flex justify-between items-center">
                <Button
                  variant="outline"
                  onClick={handleResetToDefault}
                  disabled={isResettingTemplate}
                  data-testid="button-reset-template"
                >
                  <RotateCcw className="w-4 h-4 mr-1" />
                  {isResettingTemplate ? "Resetting..." : "Reset to default"}
                </Button>
                <Button
                  onClick={() => saveTemplateMutation.mutate()}
                  disabled={!tplSubject.trim() || !tplBody.trim() || saveTemplateMutation.isPending}
                  data-testid="button-save-template"
                >
                  <Save className="w-4 h-4 mr-1" />
                  {saveTemplateMutation.isPending ? "Saving..." : "Save Template"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pipeline" className="space-y-4">
          <PipelineStagesSection />
        </TabsContent>

        <TabsContent value="payment-accounts" className="space-y-4">
          <PaymentAccountsSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PaymentAccountsSection() {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<BankAccount | undefined>();
  const [nickname, setNickname] = useState("");
  const [bankName, setBankName] = useState("");
  const [branchName, setBranchName] = useState("");
  const [iban, setIban] = useState("");
  const [swiftCode, setSwiftCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [currency, setCurrency] = useState("TRY");
  const [isDefault, setIsDefault] = useState(false);

  const { data: accounts = [], isLoading } = useQuery<BankAccount[]>({
    queryKey: ["/api/bank-accounts"],
  });

  const openAdd = () => {
    setEditAccount(undefined);
    setNickname(""); setBankName(""); setBranchName(""); setIban("");
    setSwiftCode(""); setAccountNumber(""); setCurrency("TRY"); setIsDefault(false);
    setDialogOpen(true);
  };

  const openEdit = (acc: BankAccount) => {
    setEditAccount(acc);
    setNickname(acc.nickname || ""); setBankName(acc.bankName); setBranchName(acc.branchName || "");
    setIban(acc.iban); setSwiftCode(acc.swiftCode || ""); setAccountNumber(acc.accountNumber || "");
    setCurrency(acc.currency); setIsDefault(acc.isDefault);
    setDialogOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const data = {
        nickname: nickname || null,
        bankName, branchName: branchName || null,
        iban, swiftCode: swiftCode || null,
        accountNumber: accountNumber || null,
        currency, isDefault,
      };
      if (editAccount) {
        await apiRequest("PATCH", `/api/bank-accounts/${editAccount.id}`, data);
      } else {
        await apiRequest("POST", "/api/bank-accounts", data);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: editAccount ? "Account updated" : "Account created" });
      setDialogOpen(false);
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/bank-accounts/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: "Account deleted" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <>
      <div className="flex items-center justify-between mb-2">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Landmark className="w-5 h-5" />
            Payment Accounts
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">Bank accounts used for payment on invoices.</p>
        </div>
        <Button size="sm" onClick={openAdd} data-testid="button-settings-add-bank">
          <Plus className="w-4 h-4 mr-1" />
          Add Account
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2">{[1, 2].map(i => <Skeleton key={i} className="h-20 w-full" />)}</div>
      ) : accounts.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <Landmark className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="font-medium">No bank accounts yet</p>
            <p className="text-sm text-muted-foreground mt-1">Add a bank account to include payment info in your documents.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {accounts.map(acc => (
            <Card key={acc.id} data-testid={`settings-bank-${acc.id}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {acc.isDefault && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 flex-shrink-0" />}
                      {acc.nickname && <p className="font-medium text-primary text-sm">{acc.nickname}</p>}
                      <p className={`text-sm ${acc.nickname ? "text-muted-foreground" : "font-medium"}`}>{acc.bankName}</p>
                      <Badge variant="secondary" className="text-xs">{acc.currency}</Badge>
                    </div>
                    <p className="text-xs font-mono text-muted-foreground mt-1">{acc.iban}</p>
                    <div className="text-xs text-muted-foreground flex gap-3 mt-0.5">
                      {acc.swiftCode && <span>SWIFT: {acc.swiftCode}</span>}
                      <span className="font-medium">Balance: {parseFloat(acc.currentBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {acc.currency}</span>
                    </div>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Button size="icon" variant="ghost" onClick={() => openEdit(acc)} data-testid={`button-settings-edit-bank-${acc.id}`}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => { if (confirm("Delete this account?")) deleteMutation.mutate(acc.id); }} data-testid={`button-settings-delete-bank-${acc.id}`}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); }}>
        <DialogContent className="max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{editAccount ? "Edit Account" : "New Bank Account"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Nickname</Label>
              <Input value={nickname} onChange={e => setNickname(e.target.value)} placeholder="e.g. Main TRY Account" data-testid="input-settings-bank-nickname" />
            </div>
            <div>
              <Label>Bank Name *</Label>
              <Input value={bankName} onChange={e => setBankName(e.target.value)} placeholder="e.g. Ziraat Bankasi" data-testid="input-settings-bank-name" />
            </div>
            <div>
              <Label>Branch Name</Label>
              <Input value={branchName} onChange={e => setBranchName(e.target.value)} placeholder="Branch name" data-testid="input-settings-bank-branch" />
            </div>
            <div>
              <Label>IBAN *</Label>
              <Input value={iban} onChange={e => setIban(e.target.value.toUpperCase())} placeholder="TR00 0000 0000 0000 0000 0000 00" data-testid="input-settings-bank-iban" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>SWIFT Code</Label>
                <Input value={swiftCode} onChange={e => setSwiftCode(e.target.value.toUpperCase())} placeholder="TCZBTR2A" data-testid="input-settings-bank-swift" />
              </div>
              <div>
                <Label>Account Number</Label>
                <Input value={accountNumber} onChange={e => setAccountNumber(e.target.value)} placeholder="Account #" data-testid="input-settings-bank-accno" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger data-testid="select-settings-bank-currency"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TRY">TRY</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                    <SelectItem value="GBP">GBP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end gap-2 pb-2">
                <Switch checked={isDefault} onCheckedChange={setIsDefault} id="settings-default-switch" data-testid="switch-settings-bank-default" />
                <Label htmlFor="settings-default-switch">Default</Label>
              </div>
            </div>
            <Button className="w-full" onClick={() => saveMutation.mutate()} disabled={!bankName || !iban || saveMutation.isPending} data-testid="button-settings-save-bank">
              {saveMutation.isPending ? "Saving..." : (editAccount ? "Update Account" : "Add Account")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
