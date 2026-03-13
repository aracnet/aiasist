import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Send, Sparkles, Loader2, ArrowRight, Mic, MicOff, Globe } from "lucide-react";
import type { QuoteItem } from "@shared/schema";

interface AIQuoteResult {
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  items: QuoteItem[];
  discount: number;
  discountType: "percent" | "fixed";
  currency: string;
  notes?: string | null;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  quoteData?: AIQuoteResult;
}

const VOICE_LANGS = [
  { code: "tr-TR", label: "TR" },
  { code: "en-US", label: "EN" },
];

export default function AIAssistant() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Hello! I'm your AI Quote Assistant. Tell me what quote you'd like to create — by typing or using the microphone.\n\nExamples:\n- \"Ahmet'e 10 adet web tasarım hizmeti için %10 indirimli teklif hazırla\"\n- \"Create a quote for John: 5 hours consulting at $150/hr with 5% discount\"",
    },
  ]);
  const [isListening, setIsListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState("tr-TR");
  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
    };
  }, []);

  const toggleVoice = () => {
    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      toast({
        title: "Not supported",
        description: "Voice input is not supported in this browser. Please use Chrome or Edge.",
        variant: "destructive",
      });
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognitionAPI();
    recognition.lang = voiceLang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = (e: any) => {
      setIsListening(false);
      if (e.error === "not-allowed") {
        toast({
          title: "Microphone access denied",
          description: "Please allow microphone access in your browser settings.",
          variant: "destructive",
        });
      } else if (e.error !== "aborted" && e.error !== "no-speech") {
        toast({ title: "Voice input error", description: e.error, variant: "destructive" });
      }
    };
    recognition.onresult = (e: any) => {
      let interim = "";
      let final = "";
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) {
          final += t;
        } else {
          interim += t;
        }
      }
      setInput(final || interim);
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const cycleLang = () => {
    const next = VOICE_LANGS[(VOICE_LANGS.findIndex(l => l.code === voiceLang) + 1) % VOICE_LANGS.length];
    setVoiceLang(next.code);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
  };

  const generateMutation = useMutation({
    mutationFn: async (prompt: string) => {
      const res = await apiRequest("POST", "/api/ai/generate-quote", { prompt });
      return res.json() as Promise<AIQuoteResult>;
    },
    onSuccess: (data) => {
      const subtotal = data.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
      const discountAmt = data.discountType === "percent" ? subtotal * (data.discount / 100) : data.discount;
      const total = subtotal - discountAmt;

      setMessages(prev => [...prev, {
        role: "assistant",
        content: `Here's the quote I generated:\n\nClient: ${data.clientName}\nItems: ${data.items.length}\nSubtotal: ${subtotal.toLocaleString()} ${data.currency}\n${data.discount > 0 ? `Discount: ${data.discount}${data.discountType === "percent" ? "%" : ` ${data.currency}`}\n` : ""}Total: ${total.toLocaleString()} ${data.currency}\n\nWould you like to create this quote?`,
        quoteData: data,
      }]);
    },
    onError: (error: Error) => {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: `Sorry, I couldn't generate the quote: ${error.message}. Please try again with more details.`,
      }]);
    },
  });

  const createFromAI = useMutation({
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

  const handleSend = () => {
    if (!input.trim() || generateMutation.isPending) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    const prompt = input.trim();
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: prompt }]);
    generateMutation.mutate(prompt);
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
            <h1 className="text-lg font-bold leading-tight" data-testid="text-ai-title">AI Quote Assistant</h1>
            <p className="text-xs text-muted-foreground leading-tight">Describe your quote in Turkish or English — by text or voice</p>
          </div>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className="max-w-[85%]">
              <Card className={msg.role === "user" ? "bg-primary text-primary-foreground border-primary" : ""}>
                <CardContent className="p-3">
                  <p className="text-sm whitespace-pre-wrap" data-testid={`text-chat-message-${i}`}>
                    {msg.content}
                  </p>
                  {msg.quoteData && (
                    <div className="mt-3 space-y-2">
                      <div className="p-2 bg-background/10 rounded-md text-sm">
                        {msg.quoteData.items.map((item, idx) => (
                          <div key={idx} className="flex justify-between gap-2 py-1">
                            <span className="truncate">
                              {item.description}
                              {item.optional && " (optional)"}
                            </span>
                            <span className="flex-shrink-0">
                              {item.quantity} x {item.unitPrice.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="w-full"
                        onClick={() => createFromAI.mutate(msg.quoteData!)}
                        disabled={createFromAI.isPending}
                        data-testid={`button-create-from-ai-${i}`}
                      >
                        {createFromAI.isPending ? (
                          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                        ) : (
                          <ArrowRight className="w-4 h-4 mr-1" />
                        )}
                        Create This Quote
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ))}
        {generateMutation.isPending && (
          <div className="flex justify-start">
            <Card>
              <CardContent className="p-3 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-sm text-muted-foreground">Generating quote...</span>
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
            <span className="text-xs text-red-500 font-medium">Listening — speak now ({currentLangLabel})</span>
          </div>
        )}
        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isListening ? "Listening..." : "Type or speak your request..."}
            className={`resize-none min-h-[44px] max-h-[120px] transition-all duration-200 ${isListening ? "border-red-400 ring-1 ring-red-400" : ""}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            data-testid="input-ai-prompt"
          />
          <div className="flex flex-col gap-1.5">
            <Button
              size="icon"
              onClick={handleSend}
              disabled={!input.trim() || generateMutation.isPending}
              className="transition-all duration-200"
              data-testid="button-ai-send"
            >
              <Send className="w-4 h-4" />
            </Button>
            <div className="flex flex-col gap-1">
              <Button
                size="icon"
                variant={isListening ? "destructive" : "outline"}
                onClick={toggleVoice}
                className={`transition-all duration-200 ${isListening ? "ring-2 ring-red-400 ring-offset-1" : ""}`}
                title={isListening ? "Stop listening" : "Start voice input"}
                data-testid="button-voice-input"
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={cycleLang}
                className="h-7 w-9 text-[10px] font-bold text-muted-foreground transition-all duration-200"
                title={`Voice language: ${currentLangLabel} — click to switch`}
                data-testid="button-voice-lang"
              >
                {currentLangLabel}
              </Button>
            </div>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground mt-2 px-1">
          Press <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono">Enter</kbd> to send &middot; <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono">Shift+Enter</kbd> for new line &middot; Click the mic for voice input
        </p>
      </div>
    </div>
  );
}
