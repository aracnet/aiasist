import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Pencil, Trash2, GitBranch, FileText, Receipt, FileStack } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { PipelineStage, PipelineDeal, Customer, Quote, Estimate } from "@shared/schema";

const STAGE_COLORS: Record<string, string> = {
  blue: "bg-blue-500",
  green: "bg-emerald-500",
  yellow: "bg-amber-400",
  orange: "bg-orange-500",
  red: "bg-red-500",
  violet: "bg-violet-500",
  slate: "bg-slate-400",
};

const CURRENCIES = ["TRY", "USD", "EUR", "GBP", "AED", "SAR"];

interface DealFormState {
  title: string;
  value: string;
  currency: string;
  stageId: string;
  customerId: string;
  contactName: string;
  expectedCloseDate: string;
  notes: string;
  linkedDoc: string;
}

const emptyForm = (): DealFormState => ({
  title: "", value: "", currency: "TRY", stageId: "", customerId: "", contactName: "",
  expectedCloseDate: "", notes: "", linkedDoc: "",
});

function docIcon(type: string) {
  if (type === "invoice") return <Receipt className="w-3 h-3" />;
  if (type === "estimate") return <FileStack className="w-3 h-3" />;
  return <FileText className="w-3 h-3" />;
}

function docLabel(type: string) {
  if (type === "invoice") return "Invoice";
  if (type === "estimate") return "Estimate";
  return "Proforma";
}

function DealCard({ deal, onEdit, onDelete, isDragging, quotes, estimates }: {
  deal: PipelineDeal;
  onEdit: (d: PipelineDeal) => void;
  onDelete: (id: number) => void;
  isDragging?: boolean;
  quotes: Quote[];
  estimates: Estimate[];
}) {
  const linkedQuote = deal.quoteId ? quotes.find(q => q.id === deal.quoteId) : null;
  const linkedEstimate = deal.estimateId ? estimates.find(e => e.id === deal.estimateId) : null;

  return (
    <div
      className={`bg-background rounded-lg border shadow-sm p-3 group select-none ${isDragging ? "shadow-lg ring-2 ring-primary/30" : ""}`}
      data-testid={`card-deal-${deal.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-sm leading-snug flex-1" data-testid={`text-deal-title-${deal.id}`}>{deal.title}</p>
        <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onEdit(deal)} data-testid={`button-edit-deal-${deal.id}`}>
            <Pencil className="w-3 h-3" />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" data-testid={`button-delete-deal-${deal.id}`}>
                <Trash2 className="w-3 h-3" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete deal?</AlertDialogTitle>
                <AlertDialogDescription>This will permanently delete "{deal.title}".</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => onDelete(deal.id)}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {deal.contactName && <p className="text-xs text-muted-foreground mt-1">{deal.contactName}</p>}

      {(deal.value && Number(deal.value) > 0) && (
        <p className="text-xs font-semibold text-primary mt-1.5 tabular-nums" data-testid={`text-deal-value-${deal.id}`}>
          {Number(deal.value).toLocaleString()} {deal.currency}
        </p>
      )}

      {deal.expectedCloseDate && (
        <p className="text-xs text-muted-foreground mt-0.5">Close: {new Date(deal.expectedCloseDate).toLocaleDateString()}</p>
      )}

      {linkedQuote && (
        <Link
          href={`/quotes/${linkedQuote.id}`}
          className="mt-2 flex items-center gap-1.5 text-xs text-primary hover:underline"
          data-testid={`link-deal-quote-${deal.id}`}
          onClick={e => e.stopPropagation()}
        >
          {docIcon(linkedQuote.type)}
          <span>{docLabel(linkedQuote.type)}: {linkedQuote.docNumber || `#${linkedQuote.id}`}</span>
        </Link>
      )}

      {linkedEstimate && (
        <Link
          href={`/estimates/${linkedEstimate.id}`}
          className="mt-2 flex items-center gap-1.5 text-xs text-primary hover:underline"
          data-testid={`link-deal-estimate-${deal.id}`}
          onClick={e => e.stopPropagation()}
        >
          {docIcon("estimate")}
          <span>Estimate: {linkedEstimate.title}</span>
        </Link>
      )}
    </div>
  );
}

export default function PipelinePage() {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<PipelineDeal | null>(null);
  const [form, setForm] = useState<DealFormState>(emptyForm());

  const { data: stages = [], isLoading: stagesLoading } = useQuery<PipelineStage[]>({ queryKey: ["/api/pipeline/stages"] });
  const { data: deals = [], isLoading: dealsLoading } = useQuery<PipelineDeal[]>({ queryKey: ["/api/pipeline/deals"] });
  const { data: customers = [] } = useQuery<Customer[]>({ queryKey: ["/api/customers"] });
  const { data: quotes = [] } = useQuery<Quote[]>({ queryKey: ["/api/quotes"] });
  const { data: estimates = [] } = useQuery<Estimate[]>({ queryKey: ["/api/estimates"] });

  const createMutation = useMutation({
    mutationFn: (data: any) => apiRequest("POST", "/api/pipeline/deals", data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/pipeline/deals"] }); toast({ title: "Deal created" }); setDialogOpen(false); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => apiRequest("PATCH", `/api/pipeline/deals/${id}`, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/pipeline/deals"] }); toast({ title: "Deal updated" }); setDialogOpen(false); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/pipeline/deals/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/pipeline/deals"] }),
  });

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const destStageId = parseInt(result.destination.droppableId);
    const dealId = parseInt(result.draggableId);
    const deal = deals.find(d => d.id === dealId);
    if (!deal || deal.stageId === destStageId) return;
    updateMutation.mutate({ id: dealId, data: { stageId: destStageId } });
  };

  const openCreate = (stageId?: number) => {
    setEditingDeal(null);
    setForm({ ...emptyForm(), stageId: stageId ? String(stageId) : (stages[0]?.id ? String(stages[0].id) : "") });
    setDialogOpen(true);
  };

  const openEdit = (deal: PipelineDeal) => {
    setEditingDeal(deal);
    let linkedDoc = "";
    if (deal.quoteId) linkedDoc = `quote-${deal.quoteId}`;
    else if (deal.estimateId) linkedDoc = `estimate-${deal.estimateId}`;
    setForm({
      title: deal.title,
      value: deal.value ? String(deal.value) : "",
      currency: deal.currency,
      stageId: String(deal.stageId),
      customerId: deal.customerId ? String(deal.customerId) : "",
      contactName: deal.contactName || "",
      expectedCloseDate: deal.expectedCloseDate ? new Date(deal.expectedCloseDate).toISOString().split("T")[0] : "",
      notes: deal.notes || "",
      linkedDoc,
    });
    setDialogOpen(true);
  };

  const handleSubmit = () => {
    if (!form.title.trim() || !form.stageId) {
      toast({ title: "Title and stage are required", variant: "destructive" });
      return;
    }
    let quoteId: number | null = null;
    let estimateId: number | null = null;
    if (form.linkedDoc.startsWith("quote-")) quoteId = parseInt(form.linkedDoc.replace("quote-", ""));
    else if (form.linkedDoc.startsWith("estimate-")) estimateId = parseInt(form.linkedDoc.replace("estimate-", ""));

    const payload = {
      title: form.title,
      value: form.value ? parseFloat(form.value) : 0,
      currency: form.currency,
      stageId: parseInt(form.stageId),
      customerId: form.customerId ? parseInt(form.customerId) : null,
      contactName: form.contactName || null,
      expectedCloseDate: form.expectedCloseDate ? new Date(form.expectedCloseDate).toISOString() : null,
      notes: form.notes || null,
      quoteId,
      estimateId,
    };
    if (editingDeal) updateMutation.mutate({ id: editingDeal.id, data: payload });
    else createMutation.mutate(payload);
  };

  const sortedStages = [...stages].sort((a, b) => a.sortOrder - b.sortOrder);
  const isLoading = stagesLoading || dealsLoading;

  const totalPipelineValue = deals
    .filter(d => d.status !== "won" && d.status !== "lost")
    .reduce((s, d) => s + Number(d.value || 0), 0);

  const allDocs = [
    ...quotes.map(q => ({ key: `quote-${q.id}`, label: `${docLabel(q.type)}: ${q.docNumber || `#${q.id}`} — ${q.clientName}` })),
    ...estimates.map(e => ({ key: `estimate-${e.id}`, label: `Estimate: ${e.title} — ${e.clientName}` })),
  ];

  return (
    <div className="p-6 md:p-8 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-pipeline-title">Pipeline</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {deals.length} deals &bull; {totalPipelineValue.toLocaleString()} TRY total value
          </p>
        </div>
        <Button size="sm" className="gap-1.5" onClick={() => openCreate()} data-testid="button-new-deal">
          <Plus className="w-4 h-4" /> New Deal
        </Button>
      </div>

      {isLoading ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="w-64 h-48 flex-shrink-0 rounded-xl" />)}
        </div>
      ) : sortedStages.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <GitBranch className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>No pipeline stages configured</p>
        </div>
      ) : (
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-4 items-start">
            {sortedStages.map((stage) => {
              const stageDeals = deals.filter(d => d.stageId === stage.id).sort((a, b) => a.sortOrder - b.sortOrder);
              const stageValue = stageDeals.reduce((s, d) => s + Number(d.value || 0), 0);
              const colorClass = STAGE_COLORS[stage.color] || "bg-slate-400";
              return (
                <div key={stage.id} className="flex-shrink-0 w-64" data-testid={`column-stage-${stage.id}`}>
                  <div className="bg-muted/50 rounded-xl border">
                    <div className="p-3 flex items-center gap-2">
                      <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${colorClass}`} />
                      <span className="font-semibold text-sm flex-1 truncate" data-testid={`text-stage-name-${stage.id}`}>{stage.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{stageDeals.length}</span>
                    </div>
                    {stageValue > 0 && (
                      <div className="px-3 pb-2 -mt-1">
                        <span className="text-xs font-medium text-primary tabular-nums">{stageValue.toLocaleString()} TRY</span>
                      </div>
                    )}
                    <Droppable droppableId={String(stage.id)}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className={`px-2 pb-2 space-y-2 min-h-[60px] transition-colors rounded-b-xl ${snapshot.isDraggingOver ? "bg-primary/5" : ""}`}
                        >
                          {stageDeals.map((deal, index) => (
                            <Draggable key={deal.id} draggableId={String(deal.id)} index={index}>
                              {(dragProvided, dragSnapshot) => (
                                <div
                                  ref={dragProvided.innerRef}
                                  {...dragProvided.draggableProps}
                                  {...dragProvided.dragHandleProps}
                                >
                                  <DealCard
                                    deal={deal}
                                    onEdit={openEdit}
                                    onDelete={id => deleteMutation.mutate(id)}
                                    isDragging={dragSnapshot.isDragging}
                                    quotes={quotes}
                                    estimates={estimates}
                                  />
                                </div>
                              )}
                            </Draggable>
                          ))}
                          {provided.placeholder}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full h-8 text-xs text-muted-foreground border border-dashed hover:border-primary/40"
                            onClick={() => openCreate(stage.id)}
                            data-testid={`button-add-deal-${stage.id}`}
                          >
                            <Plus className="w-3 h-3 mr-1" /> Add deal
                          </Button>
                        </div>
                      )}
                    </Droppable>
                  </div>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingDeal ? "Edit Deal" : "New Deal"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>Title *</Label>
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Deal name" data-testid="input-deal-title" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Value</Label>
                <Input type="number" min="0" step="0.01" value={form.value} onChange={e => setForm(f => ({ ...f, value: e.target.value }))} placeholder="0" data-testid="input-deal-value" />
              </div>
              <div>
                <Label>Currency</Label>
                <Select value={form.currency} onValueChange={v => setForm(f => ({ ...f, currency: v }))}>
                  <SelectTrigger data-testid="select-deal-currency"><SelectValue /></SelectTrigger>
                  <SelectContent>{CURRENCIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Stage *</Label>
              <Select value={form.stageId} onValueChange={v => setForm(f => ({ ...f, stageId: v }))}>
                <SelectTrigger data-testid="select-deal-stage"><SelectValue placeholder="Select stage..." /></SelectTrigger>
                <SelectContent>{sortedStages.map(s => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Customer</Label>
              <Select value={form.customerId} onValueChange={v => {
                setForm(f => ({ ...f, customerId: v }));
                if (v && v !== "none") {
                  const c = customers.find(c => c.id === parseInt(v));
                  if (c) setForm(f => ({ ...f, customerId: v, contactName: c.contactPerson || f.contactName }));
                }
              }}>
                <SelectTrigger data-testid="select-deal-customer"><SelectValue placeholder="Select customer..." /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {customers.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Contact Name</Label>
              <Input value={form.contactName} onChange={e => setForm(f => ({ ...f, contactName: e.target.value }))} placeholder="Contact person" data-testid="input-deal-contact" />
            </div>
            <div>
              <Label>Expected Close Date</Label>
              <Input type="date" value={form.expectedCloseDate} onChange={e => setForm(f => ({ ...f, expectedCloseDate: e.target.value }))} data-testid="input-deal-close-date" />
            </div>
            <div>
              <Label>Linked Document</Label>
              <Select value={form.linkedDoc || "none"} onValueChange={v => setForm(f => ({ ...f, linkedDoc: v === "none" ? "" : v }))}>
                <SelectTrigger data-testid="select-deal-linked-doc"><SelectValue placeholder="Link to a quote or estimate..." /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {allDocs.map(d => (
                    <SelectItem key={d.key} value={d.key}>{d.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional notes..." className="resize-none min-h-[60px]" data-testid="textarea-deal-notes" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={createMutation.isPending || updateMutation.isPending} data-testid="button-save-deal">
              {createMutation.isPending || updateMutation.isPending ? "Saving..." : editingDeal ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
