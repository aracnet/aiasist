import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Send, Sparkles, FileText, Loader2, ArrowRight } from "lucide-react";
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

export default function AIAssistant() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Hello! I'm your AI Quote Assistant. Tell me what quote you'd like to create in Turkish or English.\n\nFor example:\n- \"Ahmet'e 10 adet web tasarim hizmeti icin %10 indirimli teklif hazirla\"\n- \"Create a quote for John: 5 hours consulting at $150/hr with 5% discount\"",
    },
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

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
    const prompt = input.trim();
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: prompt }]);
    generateMutation.mutate(prompt);
  };

  return (
    <div className="flex flex-col h-full max-w-4xl mx-auto">
      <div className="p-4 border-b">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary" />
          <h1 className="text-xl font-bold" data-testid="text-ai-title">AI Quote Assistant</h1>
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Describe the quote you want in natural language
        </p>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] ${msg.role === "user" ? "" : ""}`}>
              <Card className={msg.role === "user" ? "bg-primary text-primary-foreground" : ""}>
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
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm text-muted-foreground">Generating quote...</span>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <div className="p-4 border-t">
        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g., Ahmet'e 10 adet web tasarim hizmeti icin %10 indirimli teklif hazirla"
            className="resize-none min-h-[44px] max-h-[120px]"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            data-testid="input-ai-prompt"
          />
          <Button
            size="icon"
            onClick={handleSend}
            disabled={!input.trim() || generateMutation.isPending}
            data-testid="button-ai-send"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
