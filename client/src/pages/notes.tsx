import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  Brain, Send, Mic, MicOff, LoaderCircle, StickyNote,
  Search, User, Clock, Bell, ChevronRight,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Note, Customer } from "@shared/schema";

function QuickNoteInput({ onSaved, customers }: { onSaved: () => void; customers: Customer[] }) {
  const [note, setNote] = useState("");
  const [customerId, setCustomerId] = useState<string>("");
  const [reminderAt, setReminderAt] = useState<string>("");
  const [isListening, setIsListening] = useState(false);
  const { toast } = useToast();

  const createNote = useMutation({
    mutationFn: (payload: { rawInput: string; customerId?: number | null; reminderAt?: string | null }) =>
      apiRequest("POST", "/api/notes", payload),
    onSuccess: async (res) => {
      const data = await res.json();
      setNote("");
      setCustomerId("");
      setReminderAt("");
      queryClient.invalidateQueries({ queryKey: ["/api/notes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events/upcoming"] });
      const hasAction = !!data.calendarEvent;
      const actionDate = hasAction
        ? new Date(data.calendarEvent.startTime).toLocaleDateString("tr-TR", {
            weekday: "long", month: "short", day: "numeric",
            hour: "2-digit", minute: "2-digit",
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
    });
  };

  const startVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({ title: "Ses desteklenmiyor", description: "Chrome veya Edge kullanın.", variant: "destructive" });
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "tr-TR";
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
            title={isListening ? "Durdur" : "Sesle gir"}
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
            <Label className="text-xs text-muted-foreground mb-1.5 block">Hatırlatma tarihi (isteğe bağlı)</Label>
            <Input
              type="datetime-local"
              value={reminderAt}
              onChange={e => setReminderAt(e.target.value)}
              className="h-8 text-sm"
              data-testid="input-note-reminder"
            />
          </div>
        </div>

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

function NoteCard({ note, customers }: { note: Note; customers: Customer[] }) {
  const date = new Date(note.createdAt);
  const dateLabel = date.toLocaleDateString("tr-TR", { month: "short", day: "numeric", year: "numeric" });
  const timeLabel = date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const customer = note.customerId ? customers.find(c => c.id === note.customerId) : null;
  const reminderDate = (note as any).reminderAt ? new Date((note as any).reminderAt) : null;

  return (
    <Card className="hover:shadow-md transition-all duration-200 border" data-testid={`card-note-${note.id}`}>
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
                  <Link href={`/customers`}>
                    <span className="flex items-center gap-1 text-[11px] text-primary hover:underline cursor-pointer" data-testid={`link-note-customer-${note.id}`}>
                      <User className="w-3 h-3" />
                      {customer.name}
                    </span>
                  </Link>
                ) : (
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <User className="w-3 h-3" />
                    Kişisel not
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
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground flex-shrink-0">
            <Clock className="w-3 h-3" />
            <span>{dateLabel}, {timeLabel}</span>
          </div>
        </div>
        <p className="text-sm text-foreground/75 leading-relaxed pl-9" data-testid={`text-note-content-${note.id}`}>
          {note.content}
        </p>
        {note.rawInput && note.rawInput !== note.content && (
          <details className="pl-9 mt-2">
            <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground transition-colors">Orijinali göster</summary>
            <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed italic">"{note.rawInput}"</p>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

export default function NotesPage() {
  const [search, setSearch] = useState("");
  const [showInput, setShowInput] = useState(false);

  const { data: notesList = [], isLoading } = useQuery<Note[]>({ queryKey: ["/api/notes"] });
  const { data: customers = [] } = useQuery<Customer[]>({ queryKey: ["/api/customers"] });

  const filtered = notesList.filter(n =>
    !search || n.title.toLowerCase().includes(search.toLowerCase()) || n.content.toLowerCase().includes(search.toLowerCase())
  );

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
        <QuickNoteInput onSaved={() => setShowInput(false)} customers={customers} />
      )}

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
            <p className="font-medium mb-1">{search ? "Eşleşen not bulunamadı" : "Henüz not yok"}</p>
            <p className="text-sm text-muted-foreground mb-4">
              {search ? "Farklı bir arama terimi deneyin" : "Yeni Not butonuna tıklayarak ilk notunuzu ekleyin"}
            </p>
            {!search && (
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
            <NoteCard key={note.id} note={note} customers={customers} />
          ))}
        </div>
      )}
    </div>
  );
}
