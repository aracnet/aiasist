import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  ArrowLeft, Download, Trash2, Copy, Eye, Clock,
  MapPin, CreditCard, CalendarDays, Truck, Mail, MessageSquare, X, Receipt, Pencil, Search, Mic, MicOff, Files, ExternalLink,
} from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import type { Quote, QuoteView, BankAccount, QuoteAddress, QuoteComment, CompanyProfile } from "@shared/schema";

function statusColor(status: string) {
  switch (status) {
    case "draft": return "secondary";
    case "sent": return "default";
    case "viewed": return "default";
    case "approved": return "default";
    case "rejected": return "destructive";
    default: return "secondary";
  }
}

function statusLabel(status: string) {
  switch (status) {
    case "draft": return "Draft";
    case "sent": return "Sent";
    case "viewed": return "Viewed";
    case "approved": return "Approved";
    case "rejected": return "Rejected";
    default: return status;
  }
}

function AddressInfo({ label, addr }: { label: string; addr?: QuoteAddress | null }) {
  if (!addr || !Object.values(addr).some(v => v)) return null;
  return (
    <div>
      <p className="text-sm text-muted-foreground flex items-center gap-1 mb-1"><MapPin className="w-3 h-3" />{label}</p>
      {addr.name && <p className="font-medium text-sm">{addr.name}</p>}
      {addr.contactPerson && <p className="text-sm text-muted-foreground">{addr.contactPerson}</p>}
      {addr.address && <p className="text-sm">{addr.address}</p>}
      {(addr.city || addr.country) && <p className="text-sm">{[addr.city, addr.postalCode, addr.country].filter(Boolean).join(", ")}</p>}
    </div>
  );
}

export default function QuoteDetail() {
  const [, params] = useRoute("/quotes/:id");
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const id = params?.id;
  const [newComment, setNewComment] = useState("");
  const [commentSearch, setCommentSearch] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const recognitionRef = useRef<any>(null);

  const { data, isLoading } = useQuery<Quote & { views: QuoteView[]; bankAccount?: BankAccount | null }>({
    queryKey: ["/api/quotes", id],
    enabled: !!id,
  });

  const { data: comments = [] } = useQuery<QuoteComment[]>({
    queryKey: ["/api/quotes", id, "comments", commentSearch],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (commentSearch) params.set("search", commentSearch);
      const res = await fetch(`/api/quotes/${id}/comments?${params}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch comments");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: profile } = useQuery<CompanyProfile | null>({
    queryKey: ["/api/profile"],
  });

  const updateMutation = useMutation({
    mutationFn: async (updates: any) => {
      const res = await apiRequest("PATCH", `/api/quotes/${id}`, updates);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/quotes/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      toast({ title: "Document deleted" });
      navigate("/quotes");
    },
  });

  const convertMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/quotes/${id}/convert-to-invoice`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      toast({ title: "Converted to invoice successfully" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const addCommentMutation = useMutation({
    mutationFn: async (content: string) => {
      await apiRequest("POST", `/api/quotes/${id}/comments`, { content });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id, "comments"] });
      setNewComment("");
      toast({ title: "Comment added" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: async (commentId: number) => {
      await apiRequest("DELETE", `/api/quotes/${id}/comments/${commentId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes", id, "comments"] });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/quotes/${id}/duplicate`);
      return res.json();
    },
    onSuccess: (dup: Quote) => {
      queryClient.invalidateQueries({ queryKey: ["/api/quotes"] });
      toast({ title: "Document duplicated", description: `Created as draft: ${dup.docNumber}` });
      navigate(`/quotes/${dup.id}`);
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const toggleVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({ title: "Not supported", description: "Voice input is not supported in this browser.", variant: "destructive" });
      return;
    }
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    let finalTranscript = newComment;
    recognition.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interim = event.results[i][0].transcript;
        }
      }
      setNewComment(finalTranscript + interim);
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.start();
    recognitionRef.current = recognition;
    setIsListening(true);
  };

  if (isLoading || !data) {
    return (
      <div className="p-4 space-y-4 max-w-4xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const quote = data;
  const publicUrl = `${window.location.origin}/quote/${quote.publicId}`;

  const getItemNet = (item: any) => {
    const gross = item.quantity * item.unitPrice;
    const disc = item.discount ? (item.discountType === "fixed" ? item.discount : gross * (item.discount / 100)) : 0;
    return gross - disc;
  };

  const getItemTax = (item: any) => {
    const net = getItemNet(item);
    return item.taxRate ? net * (item.taxRate / 100) : 0;
  };

  const subtotal = Number(quote.subtotal);
  const taxTotal = Number(quote.taxTotal);
  const globalDiscount = Number(quote.discount || 0);
  const total = Number(quote.total);

  const quoteTypeLabel = quote.type === "invoice" ? "Invoice" : "Proforma Invoice";
  const companyName = profile?.companyName || "QuoteAI";
  const docNum = quote.docNumber || `#${quote.id}`;
  const totalStr = total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const buildHtmlEmail = () => `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${quoteTypeLabel} — ${docNum}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;background:#f1f5f9;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:10px;border:1px solid #e2e8f0;overflow:hidden;">
        <tr><td style="background:#1d4ed8;padding:28px 36px;">
          <p style="margin:0;font-size:11px;font-weight:600;letter-spacing:1.5px;color:#bfdbfe;text-transform:uppercase;">${quoteTypeLabel}</p>
          <p style="margin:6px 0 0;font-size:20px;font-weight:700;color:#ffffff;">${docNum}</p>
        </td></tr>
        <tr><td style="padding:32px 36px;">
          <p style="margin:0 0 8px;font-size:15px;color:#0f172a;">Dear <strong>${quote.clientName}</strong>,</p>
          <p style="margin:0 0 24px;font-size:14px;color:#475569;line-height:1.7;">Please find your ${quoteTypeLabel.toLowerCase()} document ready for your review. You can view all details, approve the document, and download a PDF copy directly from the link below.</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:28px;">
            <tr><td style="padding:20px 24px;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-size:12px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;padding-bottom:12px;">Document Details</td>
                </tr>
                <tr>
                  <td style="font-size:13px;color:#64748b;padding-bottom:6px;">Document No</td>
                  <td style="font-size:13px;color:#0f172a;font-weight:600;text-align:right;padding-bottom:6px;">${docNum}</td>
                </tr>
                ${quote.deliveryTerms && quote.deliveryTerms !== "none" ? `<tr><td style="font-size:13px;color:#64748b;padding-bottom:6px;">Delivery Terms</td><td style="font-size:13px;color:#0f172a;font-weight:600;text-align:right;padding-bottom:6px;">${quote.deliveryTerms}</td></tr>` : ""}
                ${quote.deliveryDate ? `<tr><td style="font-size:13px;color:#64748b;padding-bottom:6px;">Delivery Date</td><td style="font-size:13px;color:#0f172a;font-weight:600;text-align:right;padding-bottom:6px;">${quote.deliveryDate}</td></tr>` : ""}
                <tr>
                  <td style="font-size:13px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:12px;">Total Amount</td>
                  <td style="font-size:18px;color:#1d4ed8;font-weight:700;text-align:right;border-top:1px solid #e2e8f0;padding-top:12px;">${totalStr} ${quote.currency}</td>
                </tr>
              </table>
            </td></tr>
          </table>
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
            <tr><td align="center">
              <a href="${publicUrl}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:14px 40px;border-radius:7px;font-size:15px;font-weight:700;letter-spacing:0.2px;">View Document</a>
            </td></tr>
          </table>
          <p style="margin:0;font-size:12px;color:#94a3b8;text-align:center;line-height:1.6;">
            If the button does not work, copy and paste this link into your browser:<br>
            <a href="${publicUrl}" style="color:#1d4ed8;word-break:break-all;font-size:11px;">${publicUrl}</a>
          </p>
        </td></tr>
        <tr><td style="border-top:1px solid #e2e8f0;padding:16px 36px;background:#f8fafc;">
          <p style="margin:0;font-size:12px;color:#94a3b8;text-align:center;">Kind regards &mdash; <strong style="color:#475569;">${companyName}</strong></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  const handleCopyHtml = async () => {
    await navigator.clipboard.writeText(buildHtmlEmail());
    toast({ title: "HTML copied to clipboard", description: "Paste it into your email editor." });
  };

  const handleOpenEmailClient = () => {
    const to = quote.clientEmail || "";
    const subject = encodeURIComponent(`${quoteTypeLabel} ${docNum} — ${quote.clientName}`);
    const body = encodeURIComponent(
      `Dear ${quote.clientName},\n\nPlease find your ${quoteTypeLabel.toLowerCase()} document ready for review.\n\nDocument No: ${docNum}\nTotal Amount: ${totalStr} ${quote.currency}${quote.deliveryDate ? `\nDelivery Date: ${quote.deliveryDate}` : ""}\n\nView and approve your document here:\n${publicUrl}\n\nKind regards,\n${companyName}`
    );
    window.location.href = `mailto:${to}?subject=${subject}&body=${body}`;
  };

  const shareWhatsApp = () => {
    const lines = [
      `📄 *${quoteTypeLabel} — ${docNum}*`,
      ``,
      `Dear *${quote.clientName}*,`,
      ``,
      `Your ${quoteTypeLabel.toLowerCase()} document has been prepared and is ready for your review.`,
      ``,
      `*Document No:* ${docNum}`,
      `*Total Amount:* ${totalStr} ${quote.currency}`,
      ...(quote.deliveryTerms && quote.deliveryTerms !== "none" ? [`*Delivery Terms:* ${quote.deliveryTerms}`] : []),
      ...(quote.deliveryDate ? [`*Delivery Date:* ${quote.deliveryDate}`] : []),
      ``,
      `Please use the link below to view, approve, or download your document as PDF:`,
      ``,
      publicUrl,
      ``,
      `Kind regards,`,
      `*${companyName}*`,
    ];
    window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank");
  };

  const sendEmail = () => setEmailDialogOpen(true);

  const copyLink = () => {
    navigator.clipboard.writeText(publicUrl);
    toast({ title: "Link copied to clipboard" });
  };

  return (
    <div className="p-6 md:p-8 space-y-5 max-w-4xl mx-auto pb-8">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => navigate("/quotes")} data-testid="button-back-detail">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold truncate" data-testid="text-detail-client">{quote.clientName}</h1>
          <p className="text-sm text-muted-foreground font-mono" data-testid="text-detail-docnumber">
            {quote.docNumber || `${quoteTypeLabel} #${quote.id}`}
          </p>
        </div>
        <Badge variant="outline" data-testid="badge-quote-type">{quoteTypeLabel}</Badge>
        <Badge variant={statusColor(quote.status)} data-testid="badge-detail-status">
          {statusLabel(quote.status)}
        </Badge>
      </div>

      <div className="flex gap-2 flex-wrap items-center">
        <Select
          value={quote.type || "proforma"}
          onValueChange={(val) => {
            updateMutation.mutate({ type: val });
            toast({ title: `Type changed to ${val}` });
          }}
        >
          <SelectTrigger className="w-32 h-8 text-xs" data-testid="select-quote-type-detail">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="proforma">Proforma</SelectItem>
            <SelectItem value="invoice">Invoice</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={quote.status}
          onValueChange={(val) => {
            const updates: any = { status: val };
            if (val === "approved") updates.approvedAt = new Date().toISOString();
            updateMutation.mutate(updates);
            toast({ title: `Status changed to ${val}` });
          }}
        >
          <SelectTrigger className="w-36 h-8 text-xs" data-testid="select-quote-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="sent">Sent</SelectItem>
            <SelectItem value="viewed">Viewed</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        {quote.status === "draft" && (
          <Button size="sm" variant="outline" onClick={() => navigate(`/quotes/${id}/edit`)} data-testid="button-edit-draft">
            <Pencil className="w-4 h-4 mr-1" />
            Edit
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => duplicateMutation.mutate()}
          disabled={duplicateMutation.isPending}
          data-testid="button-duplicate-quote"
        >
          <Files className="w-4 h-4 mr-1" />
          {duplicateMutation.isPending ? "Copying..." : "Duplicate"}
        </Button>
        <Button size="sm" variant="outline" onClick={copyLink} data-testid="button-copy-link">
          <Copy className="w-4 h-4 mr-1" />
          Copy Link
        </Button>
        <Button size="sm" variant="outline" onClick={sendEmail} data-testid="button-email">
          <Mail className="w-4 h-4 mr-1" />
          Email
        </Button>
        <Button size="sm" variant="outline" onClick={shareWhatsApp} data-testid="button-whatsapp">
          <SiWhatsapp className="w-4 h-4 mr-1" />
          WhatsApp
        </Button>
        <Button size="sm" variant="outline" onClick={() => navigate(`/quotes/${id}/pdf`)} data-testid="button-download-pdf">
          <Download className="w-4 h-4 mr-1" />
          PDF
        </Button>
        {quote.type === "proforma" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => convertMutation.mutate()}
            disabled={convertMutation.isPending}
            data-testid="button-convert-to-invoice"
          >
            <Receipt className="w-4 h-4 mr-1" />
            {convertMutation.isPending ? "Converting..." : "Convert to Invoice"}
          </Button>
        )}
        <Button
          size="sm"
          variant="destructive"
          onClick={() => {
            if (confirm("Delete this document?")) deleteMutation.mutate();
          }}
          disabled={deleteMutation.isPending}
          data-testid="button-delete-quote"
        >
          <Trash2 className="w-4 h-4 mr-1" />
          Delete
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Client Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p><span className="text-muted-foreground">Name:</span> {quote.clientName}</p>
          {quote.clientEmail && <p><span className="text-muted-foreground">Email:</span> {quote.clientEmail}</p>}
          {quote.clientPhone && <p><span className="text-muted-foreground">Phone:</span> {quote.clientPhone}</p>}
        </CardContent>
      </Card>

      {(quote.billTo || quote.shipTo) && (
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <AddressInfo label="Bill To" addr={quote.billTo} />
              <AddressInfo label="Ship To" addr={quote.shipTo} />
            </div>
          </CardContent>
        </Card>
      )}

      {(quote.deliveryTerms || quote.paymentTerms || quote.deliveryDate) && (
        <Card>
          <CardContent className="p-4 flex flex-wrap gap-4 text-sm">
            {quote.deliveryTerms && quote.deliveryTerms !== "none" && (
              <div className="flex items-center gap-1">
                <Truck className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Delivery:</span>
                <span className="font-medium">{quote.deliveryTerms}</span>
              </div>
            )}
            {quote.paymentTerms && (
              <div className="flex items-center gap-1">
                <CreditCard className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Payment:</span>
                <span className="font-medium">{quote.paymentTerms}</span>
              </div>
            )}
            {quote.deliveryDate && (
              <div className="flex items-center gap-1">
                <CalendarDays className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Delivery Date:</span>
                <span className="font-medium">{quote.deliveryDate}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Items</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {quote.items.map((item, index) => {
              const lineNet = getItemNet(item);
              const lineTax = getItemTax(item);
              return (
                <div key={index} className="py-2 border-b last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium" data-testid={`text-detail-item-desc-${index}`}>
                        {item.description}
                        {item.optional && <Badge variant="secondary" className="ml-2 text-xs">Optional</Badge>}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {item.quantity} {item.unit || ""} x {item.unitPrice.toLocaleString(undefined, { maximumFractionDigits: 3 })} {quote.currency}
                        {item.discount && item.discount > 0 ? ` (-${item.discount}${item.discountType === "percent" ? "%" : ` ${quote.currency}`})` : ""}
                        {item.taxRate && item.taxRate > 0 ? ` + ${item.taxLabel || `${item.taxRate}%`}` : ""}
                      </p>
                      {item.hsCode && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          HS: {item.hsCode}{item.originCountry ? ` | Origin: ${item.originCountry}` : ""}
                        </p>
                      )}
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="font-medium" data-testid={`text-detail-item-total-${index}`}>
                        {lineNet.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}
                      </span>
                      {lineTax > 0 && (
                        <p className="text-xs text-muted-foreground">+{lineTax.toLocaleString(undefined, { maximumFractionDigits: 2 })} tax</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{subtotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
            </div>
            {globalDiscount > 0 && (
              <div className="flex justify-between text-sm text-red-600">
                <span>Discount ({quote.discountType === "percent" ? `${globalDiscount}%` : "fixed"})</span>
                <span>-{quote.discountType === "percent" ? (subtotal * globalDiscount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }) : globalDiscount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
              </div>
            )}
            {taxTotal > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Tax</span>
                <span>{taxTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-1">
              <span>Total</span>
              <span data-testid="text-detail-total">{total.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {quote.notes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap" data-testid="text-detail-notes">{quote.notes}</p>
          </CardContent>
        </Card>
      )}

      {data.bankAccount && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Bank Account</CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            <p><span className="text-muted-foreground">Bank:</span> {data.bankAccount.bankName}</p>
            <p className="font-mono"><span className="text-muted-foreground">IBAN:</span> {data.bankAccount.iban}</p>
            {data.bankAccount.swiftCode && <p><span className="text-muted-foreground">SWIFT:</span> {data.bankAccount.swiftCode}</p>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            Comments ({comments.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <div className="relative">
              <Textarea
                value={newComment}
                onChange={e => setNewComment(e.target.value)}
                placeholder="Add a comment..."
                className={`min-h-[70px] pr-10 ${isListening ? "border-red-400 ring-1 ring-red-400" : ""}`}
                data-testid="input-new-comment"
              />
              <button
                type="button"
                onClick={toggleVoice}
                className={`absolute right-2 top-2 p-1.5 rounded-md transition-colors ${isListening ? "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
                title={isListening ? "Stop recording" : "Record voice comment"}
                data-testid="button-voice-comment"
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>
            <Button
              size="sm"
              onClick={() => addCommentMutation.mutate(newComment)}
              disabled={!newComment.trim() || addCommentMutation.isPending}
              data-testid="button-add-comment"
            >
              {addCommentMutation.isPending ? "Adding..." : "Add Comment"}
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search comments..."
              value={commentSearch}
              onChange={e => setCommentSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
              data-testid="input-search-comments"
            />
          </div>
          {comments.length > 0 ? (
            <div className="space-y-2 pt-1 border-t">
              {comments.map(c => (
                <div key={c.id} className="flex items-start gap-2 p-2 rounded-md bg-muted/50" data-testid={`comment-${c.id}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm whitespace-pre-wrap" data-testid={`text-comment-${c.id}`}>{c.content}</p>
                    <p className="text-xs text-muted-foreground mt-1">{new Date(c.createdAt).toLocaleString()}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 flex-shrink-0"
                    onClick={() => deleteCommentMutation.mutate(c.id)}
                    data-testid={`button-delete-comment-${c.id}`}
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>
              ))}
            </div>
          ) : commentSearch ? (
            <p className="text-sm text-muted-foreground text-center py-4">No comments match your search.</p>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">No comments yet. Add the first one above.</p>
          )}
        </CardContent>
      </Card>

      {quote.views && quote.views.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Eye className="w-4 h-4" />
              View History ({quote.views.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {quote.views.map((view, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="w-3 h-3" />
                  <span>{new Date(view.viewedAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4">
          <p className="text-xs text-muted-foreground mb-2">Public Link</p>
          <div className="flex gap-2">
            <code className="flex-1 text-xs bg-muted p-2 rounded-md overflow-x-auto" data-testid="text-public-link">
              {publicUrl}
            </code>
            <Button size="sm" variant="outline" onClick={copyLink} data-testid="button-copy-link-2">
              <Copy className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
        <DialogContent className="max-w-2xl w-full">
          <DialogHeader>
            <DialogTitle>Email Template</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Copy the HTML below and paste it into your email editor, or open your email client with a plain-text version.
          </p>
          <div className="border rounded-lg overflow-hidden" style={{ height: 360 }}>
            <iframe
              srcDoc={buildHtmlEmail()}
              title="Email Preview"
              className="w-full h-full border-0"
              sandbox="allow-same-origin"
            />
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={handleOpenEmailClient} data-testid="button-open-email-client" className="gap-2">
              <ExternalLink className="w-4 h-4" />
              Open Email App
            </Button>
            <Button onClick={handleCopyHtml} data-testid="button-copy-html-email" className="gap-2">
              <Copy className="w-4 h-4" />
              Copy HTML
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
