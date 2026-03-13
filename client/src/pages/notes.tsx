import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  Brain, Send, Mic, MicOff, LoaderCircle, StickyNote,
  Search, User, Calendar, ChevronRight, Clock,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Note } from "@shared/schema";

function QuickNoteInput({ onSaved }: { onSaved: () => void }) {
  const [note, setNote] = useState("");
  const [isListening, setIsListening] = useState(false);
  const { toast } = useToast();

  const createNote = useMutation({
    mutationFn: (rawInput: string) => apiRequest("POST", "/api/notes", { rawInput }),
    onSuccess: async (res) => {
      const data = await res.json();
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/notes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events/upcoming"] });
      const hasAction = !!data.calendarEvent;
      const actionDate = hasAction
        ? new Date(data.calendarEvent.startTime).toLocaleDateString("en-US", {
            weekday: "long", month: "short", day: "numeric",
            hour: "2-digit", minute: "2-digit",
          })
        : null;
      toast({
        title: "Note saved",
        description: hasAction
          ? `"${data.note.title}" — Follow-up added to Calendar for ${actionDate}`
          : `"${data.note.title}" saved successfully`,
      });
      onSaved();
    },
    onError: (err: any) => {
      toast({ title: "Failed to save note", description: err.message, variant: "destructive" });
    },
  });

  const startVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({ title: "Voice not supported", description: "Use Chrome or Edge.", variant: "destructive" });
      return;
    }
    const recognition = new SpeechRecognition();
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
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Brain className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold">New Smart Note</span>
          <span className="text-xs text-muted-foreground">AI will summarize and extract follow-up actions</span>
        </div>
        <div className="relative">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder='e.g. "Just met with NID Global about i-Control. They want a 5% discount. Remind me to call them next Monday at 14:00 with a new Proforma."'
            className="min-h-[80px] pr-10 text-sm resize-none"
            data-testid="textarea-note-input"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && note.trim()) {
                createNote.mutate(note.trim());
              }
            }}
          />
          <button
            type="button"
            onClick={isListening ? () => setIsListening(false) : startVoice}
            className={`absolute top-2.5 right-2.5 p-1.5 rounded-md transition-all ${isListening ? "bg-red-500 text-white animate-pulse" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
            data-testid="button-voice-input"
            title={isListening ? "Stop" : "Voice input"}
          >
            {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-[11px] text-muted-foreground">Ctrl+Enter to save</span>
          <Button
            size="sm"
            onClick={() => createNote.mutate(note.trim())}
            disabled={!note.trim() || createNote.isPending}
            className="gap-1.5"
            data-testid="button-save-note"
          >
            {createNote.isPending
              ? <><LoaderCircle className="w-3.5 h-3.5 animate-spin" /> Saving...</>
              : <><Send className="w-3.5 h-3.5" /> Save Note</>}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function NoteCard({ note }: { note: Note & { customer?: any } }) {
  const date = new Date(note.createdAt);
  const dateLabel = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const timeLabel = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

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
              {note.customerId && (
                <div className="flex items-center gap-1 mt-0.5">
                  <User className="w-3 h-3 text-muted-foreground" />
                  <span className="text-[11px] text-muted-foreground">Customer linked</span>
                </div>
              )}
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
            <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground transition-colors">Show original</summary>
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

  const { data: notesList = [], isLoading } = useQuery<Note[]>({
    queryKey: ["/api/notes"],
  });

  const filtered = notesList.filter(n =>
    !search || n.title.toLowerCase().includes(search.toLowerCase()) || n.content.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notes</h1>
          <p className="text-sm text-muted-foreground mt-0.5">AI-powered sales notes with automatic follow-up extraction</p>
        </div>
        <Button
          size="sm"
          onClick={() => setShowInput(v => !v)}
          className="gap-1.5"
          data-testid="button-new-note"
        >
          <Brain className="w-4 h-4" />
          {showInput ? "Close" : "New Note"}
        </Button>
      </div>

      {showInput && (
        <QuickNoteInput onSaved={() => setShowInput(false)} />
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search notes..."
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
            <p className="font-medium mb-1">{search ? "No matching notes" : "No notes yet"}</p>
            <p className="text-sm text-muted-foreground mb-4">
              {search
                ? "Try a different search term"
                : "Type a sales note on the Dashboard or click New Note above"}
            </p>
            {!search && (
              <Button variant="outline" size="sm" onClick={() => setShowInput(true)} data-testid="button-empty-new-note">
                <Brain className="w-4 h-4 mr-1.5" />
                Write your first note
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{filtered.length} {filtered.length === 1 ? "note" : "notes"}</p>
          {filtered.map(note => (
            <NoteCard key={note.id} note={note} />
          ))}
        </div>
      )}
    </div>
  );
}
