import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  Brain, Send, Mic, MicOff, LoaderCircle, StickyNote,
  Search, User, Clock, Bell, Pencil, Trash2, Check, Tag,
  X, CalendarDays, ChevronDown,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { NoteWithTags, NoteTag, Customer } from "@shared/schema";

const PRESET_COLORS = [
  "#6366f1", "#8b5cf6", "#ec4899", "#ef4444",
  "#f97316", "#eab308", "#22c55e", "#14b8a6",
  "#3b82f6", "#64748b",
];

function TagMultiSelect({
  tags, selected, onChange,
}: { tags: NoteTag[]; selected: number[]; onChange: (ids: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = (id: number) => {
    onChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);
  };
  const selectedTags = tags.filter(t => selected.includes(t.id));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-1.5 min-h-[32px] w-full border rounded-md px-2.5 py-1 text-sm bg-background hover:bg-muted/50 transition-colors text-left"
          data-testid="button-tag-multiselect"
        >
          <Tag className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
          {selectedTags.length === 0 ? (
            <span className="text-muted-foreground">Etiket seç...</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {selectedTags.map(t => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0 rounded text-[11px] font-medium text-white"
                  style={{ backgroundColor: t.colorCode }}
                >
                  {t.name}
                </span>
              ))}
            </div>
          )}
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground ml-auto flex-shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1.5" align="start">
        {tags.length === 0 ? (
          <p className="text-xs text-muted-foreground p-2">Henüz etiket yok. Ayarlardan ekleyin.</p>
        ) : (
          tags.map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => toggle(t.id)}
              className="flex items-center gap-2 w-full px-2 py-1.5 rounded hover:bg-muted text-sm text-left"
              data-testid={`option-tag-${t.id}`}
            >
              <span
                className="w-3 h-3 rounded-sm flex-shrink-0"
                style={{ backgroundColor: t.colorCode }}
              />
              <span className="flex-1">{t.name}</span>
              {selected.includes(t.id) && <Check className="w-3.5 h-3.5 text-primary" />}
            </button>
          ))
        )}
      </PopoverContent>
    </Popover>
  );
}

function QuickNoteInput({ onSaved, customers, tags }: {
  onSaved: () => void;
  customers: Customer[];
  tags: NoteTag[];
}) {
  const [note, setNote] = useState("");
  const [customerId, setCustomerId] = useState<string>("");
  const [reminderAt, setReminderAt] = useState<string>("");
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [isListening, setIsListening] = useState(false);
  const { toast } = useToast();

  const createNote = useMutation({
    mutationFn: (payload: object) => apiRequest("POST", "/api/notes", payload),
    onSuccess: async (res) => {
      const data = await res.json();
      setNote(""); setCustomerId(""); setReminderAt(""); setSelectedTagIds([]);
      queryClient.invalidateQueries({ queryKey: ["/api/notes"], exact: false });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events/upcoming"] });
      const hasAction = !!data.calendarEvent;
      const actionDate = hasAction
        ? new Date(data.calendarEvent.startTime).toLocaleDateString("tr-TR", {
            weekday: "long", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
          })
        : null;
      toast({
        title: "Not kaydedildi",
        description: hasAction
          ? `"${data.note.title}" — Takvime eklendi: ${actionDate}`
          : `"${data.note.title}" başarıyla kaydedildi`,
      });
      onSaved();
    },
    onError: (err: any) => {
      toast({ title: "Not kaydedilemedi", description: err.message, variant: "destructive" });
    },
  });

  const handleSave = () => {
    if (!note.trim()) return;
    createNote.mutate({
      rawInput: note.trim(),
      customerId: customerId && customerId !== "none" ? parseInt(customerId) : null,
      reminderAt: reminderAt || null,
      tagIds: selectedTagIds,
    });
  };

  const startVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({ title: "Ses desteklenmiyor", description: "Chrome veya Edge kullanın.", variant: "destructive" });
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = false; recognition.interimResults = true; recognition.lang = "tr-TR";
    setIsListening(true);
    recognition.onresult = (e: any) => {
      setNote(Array.from(e.results).map((r: any) => r[0].transcript).join(""));
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.start();
  };

  return (
    <Card className="border-primary/20 bg-primary/[0.02]">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Brain className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold">Yeni Not</span>
          <span className="text-xs text-muted-foreground">AI özet çıkaracak ve takvim etkinliği oluşturabilecek</span>
        </div>
        <div className="relative">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={"örn. \"NID Global ile i-Control görüşmesi. %5 indirim istiyorlar. Pazartesi 14:00'te yeni proforma ile arayacağım.\""}
            className="min-h-[80px] pr-10 text-sm resize-none"
            data-testid="textarea-note-input"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && note.trim()) handleSave();
            }}
          />
          <button
            type="button"
            onClick={isListening ? () => setIsListening(false) : startVoice}
            className={`absolute top-2.5 right-2.5 p-1.5 rounded-md transition-all ${isListening ? "bg-red-500 text-white animate-pulse" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
            data-testid="button-voice-input"
          >
            {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Müşteri (isteğe bağlı)</Label>
            <Select value={customerId || "none"} onValueChange={v => setCustomerId(v === "none" ? "" : v)}>
              <SelectTrigger className="h-8 text-sm" data-testid="select-note-customer">
                <SelectValue placeholder="Müşteri seç..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Kişisel not</SelectItem>
                {customers.map(c => (
                  <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Hatırlatma (isteğe bağlı)</Label>
            <Input
              type="datetime-local"
              value={reminderAt}
              onChange={e => setReminderAt(e.target.value)}
              className="h-8 text-sm"
              data-testid="input-note-reminder"
            />
          </div>
        </div>
        {tags.length > 0 && (
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Etiketler (isteğe bağlı)</Label>
            <TagMultiSelect tags={tags} selected={selectedTagIds} onChange={setSelectedTagIds} />
          </div>
        )}
        <div className="flex justify-between items-center">
          <span className="text-[11px] text-muted-foreground">Ctrl+Enter ile kaydet</span>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={!note.trim() || createNote.isPending}
            className="gap-1.5"
            data-testid="button-save-note"
          >
            {createNote.isPending
              ? <><LoaderCircle className="w-3.5 h-3.5 animate-spin" /> Kaydediliyor...</>
              : <><Send className="w-3.5 h-3.5" /> Notu Kaydet</>}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function EditNoteDialog({
  note, customers, tags, onClose,
}: { note: NoteWithTags; customers: Customer[]; tags: NoteTag[]; onClose: () => void }) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [customerId, setCustomerId] = useState(note.customerId ? String(note.customerId) : "none");
  const [reminderAt, setReminderAt] = useState(
    note.reminderAt ? new Date(note.reminderAt).toISOString().slice(0, 16) : ""
  );
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>((note.tags ?? []).map(t => t.id));
  const { toast } = useToast();

  const updateNote = useMutation({
    mutationFn: (payload: object) => apiRequest("PUT", `/api/notes/${note.id}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notes"], exact: false });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events/upcoming"] });
      toast({ title: "Not güncellendi" });
      onClose();
    },
    onError: (err: any) => {
      toast({ title: "Hata", description: err.message, variant: "destructive" });
    },
  });

  const handleSave = () => {
    if (!title.trim() || !content.trim()) return;
    updateNote.mutate({
      title: title.trim(),
      content: content.trim(),
      customerId: customerId && customerId !== "none" ? parseInt(customerId) : null,
      reminderAt: reminderAt || null,
      tagIds: selectedTagIds,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardContent className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Notu Düzenle</h3>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground" data-testid="button-close-edit-note">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Başlık</Label>
              <Input
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="text-sm"
                data-testid="input-edit-note-title"
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">İçerik</Label>
              <Textarea
                value={content}
                onChange={e => setContent(e.target.value)}
                className="min-h-[100px] text-sm resize-none"
                data-testid="textarea-edit-note-content"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Müşteri</Label>
                <Select value={customerId} onValueChange={setCustomerId}>
                  <SelectTrigger className="h-8 text-sm" data-testid="select-edit-note-customer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Kişisel not</SelectItem>
                    {customers.map(c => (
                      <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Hatırlatma</Label>
                <Input
                  type="datetime-local"
                  value={reminderAt}
                  onChange={e => setReminderAt(e.target.value)}
                  className="h-8 text-sm"
                  data-testid="input-edit-note-reminder"
                />
              </div>
            </div>
            {tags.length > 0 && (
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Etiketler</Label>
                <TagMultiSelect tags={tags} selected={selectedTagIds} onChange={setSelectedTagIds} />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={onClose} data-testid="button-cancel-edit-note">İptal</Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={!title.trim() || !content.trim() || updateNote.isPending}
              data-testid="button-confirm-edit-note"
            >
              {updateNote.isPending ? <LoaderCircle className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
              Kaydet
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function NoteCard({ note, customers, tags, highlighted }: { note: NoteWithTags; customers: Customer[]; tags: NoteTag[]; highlighted?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (highlighted && cardRef.current) {
      setTimeout(() => {
        cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 300);
    }
  }, [highlighted]);

  const deleteNote = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/notes/${note.id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notes"], exact: false });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events/upcoming"] });
      toast({ title: "Not silindi" });
    },
    onError: (err: any) => {
      toast({ title: "Silinemedi", description: err.message, variant: "destructive" });
    },
  });

  const date = new Date(note.createdAt);
  const dateLabel = date.toLocaleDateString("tr-TR", { month: "short", day: "numeric", year: "numeric" });
  const timeLabel = date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const customer = note.customerId ? customers.find(c => c.id === note.customerId) : null;
  const reminderDate = note.reminderAt ? new Date(note.reminderAt) : null;

  return (
    <>
      {editing && (
        <EditNoteDialog
          note={note}
          customers={customers}
          tags={tags}
          onClose={() => setEditing(false)}
        />
      )}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Notu sil</AlertDialogTitle>
            <AlertDialogDescription>
              "{note.title}" notunu kalıcı olarak silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-note">İptal</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteNote.mutate()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-delete-note"
            >
              {deleteNote.isPending ? <LoaderCircle className="w-4 h-4 animate-spin mr-1" /> : null}
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div ref={cardRef} id={`note-${note.id}`}>
      <Card className={`hover:shadow-md transition-all duration-200 border ${highlighted ? "ring-2 ring-amber-400" : ""}`} data-testid={`card-note-${note.id}`}>
        <CardContent className="p-4">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                <StickyNote className="w-3.5 h-3.5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-sm leading-snug" data-testid={`text-note-title-${note.id}`}>{note.title}</p>
                <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                  {customer ? (
                    <Link href="/customers">
                      <span className="flex items-center gap-1 text-[11px] text-primary hover:underline cursor-pointer" data-testid={`link-note-customer-${note.id}`}>
                        <User className="w-3 h-3" />{customer.name}
                      </span>
                    </Link>
                  ) : (
                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <User className="w-3 h-3" />Kişisel not
                    </span>
                  )}
                  {reminderDate && (
                    <span className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400" data-testid={`text-note-reminder-${note.id}`}>
                      <Bell className="w-3 h-3" />
                      {reminderDate.toLocaleDateString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground mr-1">
                <Clock className="w-3 h-3" />
                {dateLabel}, {timeLabel}
              </span>
              <button
                onClick={() => setEditing(true)}
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                data-testid={`button-edit-note-${note.id}`}
                title="Düzenle"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setConfirmDelete(true)}
                className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                data-testid={`button-delete-note-${note.id}`}
                title="Sil"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <p className="text-sm text-foreground/75 leading-relaxed pl-9" data-testid={`text-note-content-${note.id}`}>
            {note.content}
          </p>
          {(note.tags?.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-1 pl-9 mt-2">
              {(note.tags ?? []).map(t => (
                <span
                  key={t.id}
                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium text-white"
                  style={{ backgroundColor: t.colorCode }}
                  data-testid={`badge-note-tag-${note.id}-${t.id}`}
                >
                  {t.name}
                </span>
              ))}
            </div>
          )}
          {note.rawInput && note.rawInput !== note.content && (
            <details className="pl-9 mt-2">
              <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground transition-colors">Orijinali göster</summary>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed italic">"{note.rawInput}"</p>
            </details>
          )}
        </CardContent>
      </Card>
      </div>
    </>
  );
}

export default function NotesPage() {
  const [search, setSearch] = useState("");
  const [showInput, setShowInput] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [filterTagIds, setFilterTagIds] = useState<number[]>([]);
  const highlightId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get("highlight");
    return v ? Number(v) : null;
  }, []);

  const { data: customers = [] } = useQuery<Customer[]>({ queryKey: ["/api/customers"] });
  const { data: allTags = [] } = useQuery<NoteTag[]>({ queryKey: ["/api/note-tags"] });

  const queryParams = useMemo(() => {
    const p = new URLSearchParams();
    if (startDate) p.set("startDate", startDate);
    if (endDate) p.set("endDate", endDate);
    if (filterTagIds.length) p.set("tags", filterTagIds.join(","));
    return p.toString();
  }, [startDate, endDate, filterTagIds]);

  const { data: notesList = [], isLoading } = useQuery<NoteWithTags[]>({
    queryKey: ["/api/notes", { startDate, endDate, tags: filterTagIds }],
    queryFn: async () => {
      const url = queryParams ? `/api/notes?${queryParams}` : "/api/notes";
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch notes");
      return res.json();
    },
  });

  const filtered = useMemo(() =>
    notesList.filter(n =>
      !search || n.title.toLowerCase().includes(search.toLowerCase()) || n.content.toLowerCase().includes(search.toLowerCase())
    ),
    [notesList, search]
  );

  const hasFilters = startDate || endDate || filterTagIds.length > 0;

  const clearFilters = () => {
    setStartDate(""); setEndDate(""); setFilterTagIds([]);
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notlar</h1>
          <p className="text-sm text-muted-foreground mt-0.5">AI destekli satış notları — otomatik takip oluşturma</p>
        </div>
        <Button
          size="sm"
          onClick={() => setShowInput(v => !v)}
          className="gap-1.5"
          data-testid="button-new-note"
        >
          <Brain className="w-4 h-4" />
          {showInput ? "Kapat" : "Yeni Not"}
        </Button>
      </div>

      {showInput && (
        <QuickNoteInput
          onSaved={() => setShowInput(false)}
          customers={customers}
          tags={allTags}
        />
      )}

      <div className="space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Notlarda ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            data-testid="input-notes-search"
          />
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 text-muted-foreground" />
            <Input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="h-8 text-sm w-36"
              placeholder="Başlangıç"
              data-testid="input-filter-start-date"
            />
            <span className="text-muted-foreground text-sm">—</span>
            <Input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="h-8 text-sm w-36"
              placeholder="Bitiş"
              data-testid="input-filter-end-date"
            />
          </div>
          {allTags.length > 0 && (
            <div className="w-48">
              <TagMultiSelect tags={allTags} selected={filterTagIds} onChange={setFilterTagIds} />
            </div>
          )}
          {hasFilters && (
            <button
              onClick={clearFilters}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              data-testid="button-clear-filters"
            >
              <X className="w-3 h-3" />
              Filtreleri temizle
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <Card key={i}>
              <CardContent className="p-4 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-12 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <StickyNote className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="font-medium mb-1">{search || hasFilters ? "Eşleşen not bulunamadı" : "Henüz not yok"}</p>
            <p className="text-sm text-muted-foreground mb-4">
              {search || hasFilters ? "Farklı filtreler deneyin" : "Yeni Not butonuna tıklayarak ilk notunuzu ekleyin"}
            </p>
            {!search && !hasFilters && (
              <Button variant="outline" size="sm" onClick={() => setShowInput(true)} data-testid="button-empty-new-note">
                <Brain className="w-4 h-4 mr-1.5" />
                İlk notunuzu yazın
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{filtered.length} not</p>
          {filtered.map(note => (
            <NoteCard key={note.id} note={note} customers={customers} tags={allTags} highlighted={highlightId === note.id} />
          ))}
        </div>
      )}
    </div>
  );
}
