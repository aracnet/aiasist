import type { Quote, BankAccount, CompanyProfile } from "@shared/schema";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const PDFDocument = require("pdfkit");

function fmt(n: number | string, decimals = 2) {
  return Number(n).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function getItemNet(item: any): number {
  const gross = item.quantity * item.unitPrice;
  const disc = item.discount
    ? item.discountType === "fixed"
      ? item.discount
      : gross * (item.discount / 100)
    : 0;
  return gross - disc;
}

function getItemTax(item: any): number {
  const net = getItemNet(item);
  return item.taxRate ? net * (item.taxRate / 100) : 0;
}

export function generateQuotePdf(
  quote: Quote,
  companyProfile: CompanyProfile | null | undefined,
  bankAccount: BankAccount | null | undefined,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const currency = quote.currency || "TRY";
    const quoteTypeLabel = quote.type === "invoice" ? "Invoice" : "Proforma Invoice";
    const docNum = quote.docNumber || `#${quote.id}`;
    const companyName = companyProfile?.companyName || "Company";
    const subtotal = Number(quote.subtotal);
    const taxTotal = Number(quote.taxTotal);
    const globalDiscount = Number(quote.discount || 0);
    const total = Number(quote.total);

    const blue = "#1d4ed8";
    const dark = "#0f172a";
    const muted = "#64748b";
    const light = "#f8fafc";
    const W = 495; // usable width (595 - 100 margins)

    // ── Header ──────────────────────────────────────────────────────────────
    doc.rect(50, 50, W, 60).fill(blue);

    doc.fillColor("#ffffff").fontSize(18).font("Helvetica-Bold")
      .text(companyName, 65, 62, { width: W / 2 });

    doc.fontSize(9).font("Helvetica")
      .text(quoteTypeLabel.toUpperCase(), 65 + W / 2, 62, { width: W / 2, align: "right" });
    doc.fontSize(16).font("Helvetica-Bold")
      .text(docNum, 65 + W / 2, 76, { width: W / 2, align: "right" });

    // ── Company info ──────────────────────────────────────────────────────
    let y = 130;
    doc.fillColor(muted).fontSize(8).font("Helvetica");
    if (companyProfile?.address) {
      doc.text(companyProfile.address, 50, y);
      y += 12;
    }
    const cityLine = [companyProfile?.city, companyProfile?.country].filter(Boolean).join(", ");
    if (cityLine) { doc.text(cityLine, 50, y); y += 12; }
    if (companyProfile?.phone) { doc.text(companyProfile.phone, 50, y); y += 12; }
    if (companyProfile?.email) { doc.text(companyProfile.email, 50, y); y += 12; }

    // ── Client info ───────────────────────────────────────────────────────
    let infoY = 130;
    doc.fillColor(muted).fontSize(8).font("Helvetica").text("BILL TO", 300, infoY);
    infoY += 12;
    doc.fillColor(dark).fontSize(10).font("Helvetica-Bold").text(quote.clientName, 300, infoY);
    infoY += 14;
    doc.font("Helvetica").fontSize(8).fillColor(muted);
    if (quote.clientEmail) { doc.text(quote.clientEmail, 300, infoY); infoY += 11; }
    if (quote.clientPhone) { doc.text(quote.clientPhone, 300, infoY); infoY += 11; }

    // Terms
    if (quote.paymentTerms) {
      doc.text(`Payment: ${quote.paymentTerms}`, 300, infoY); infoY += 11;
    }
    if (quote.deliveryTerms && quote.deliveryTerms !== "none") {
      doc.text(`Delivery: ${quote.deliveryTerms}`, 300, infoY); infoY += 11;
    }
    if (quote.deliveryDate) {
      doc.text(`Delivery Date: ${quote.deliveryDate}`, 300, infoY); infoY += 11;
    }

    const tableY = Math.max(y, infoY) + 16;

    // ── Items table ───────────────────────────────────────────────────────
    const cols = { desc: 50, qty: 280, unit: 320, net: 380, tax: 430, total: 470 };

    // Header row
    doc.rect(50, tableY, W, 20).fill(blue);
    doc.fillColor("#ffffff").fontSize(8).font("Helvetica-Bold");
    doc.text("#", 54, tableY + 6);
    doc.text("Description", 68, tableY + 6, { width: cols.qty - 68 });
    doc.text("Qty", cols.qty, tableY + 6, { width: 35, align: "right" });
    doc.text("Unit Price", cols.unit, tableY + 6, { width: 55, align: "right" });
    doc.text("Net", cols.net, tableY + 6, { width: 45, align: "right" });
    doc.text("Tax", cols.tax, tableY + 6, { width: 35, align: "right" });
    doc.text("Total", cols.total, tableY + 6, { width: W - (cols.total - 50), align: "right" });

    let rowY = tableY + 20;
    (quote.items as any[]).forEach((item, i) => {
      const net = getItemNet(item);
      const tax = getItemTax(item);
      const lineTotal = net + tax;

      if (i % 2 === 1) doc.rect(50, rowY, W, 18).fill("#f8fafc");

      doc.fillColor(dark).font("Helvetica").fontSize(8);
      doc.text(String(i + 1), 54, rowY + 5);
      doc.text(item.description + (item.optional ? " (opt)" : ""), 68, rowY + 5, { width: cols.qty - 68 });
      doc.text(String(item.quantity), cols.qty, rowY + 5, { width: 35, align: "right" });
      doc.text(`${fmt(item.unitPrice, 2)}`, cols.unit, rowY + 5, { width: 55, align: "right" });
      doc.text(`${fmt(net)}`, cols.net, rowY + 5, { width: 45, align: "right" });
      doc.text(tax > 0 ? `${fmt(tax)}` : "-", cols.tax, rowY + 5, { width: 35, align: "right" });
      doc.text(`${fmt(lineTotal)}`, cols.total, rowY + 5, { width: W - (cols.total - 50), align: "right" });

      rowY += 18;
    });

    // ── Totals ─────────────────────────────────────────────────────────────
    rowY += 8;
    const totX = 360;
    const totW = W - (totX - 50);

    const drawTotal = (label: string, value: string, isBold = false, highlight = false) => {
      if (highlight) {
        doc.rect(totX - 4, rowY - 2, totW + 4, 20).fill(blue);
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(11);
        doc.text(label, totX, rowY + 3, { width: totW / 2 });
        doc.text(value, totX + totW / 2, rowY + 3, { width: totW / 2, align: "right" });
        rowY += 22;
      } else {
        doc.fillColor(isBold ? dark : muted).font(isBold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
        doc.text(label, totX, rowY + 2, { width: totW / 2 });
        doc.fillColor(dark).text(value, totX + totW / 2, rowY + 2, { width: totW / 2, align: "right" });
        rowY += 16;
      }
    };

    drawTotal("Subtotal", `${fmt(subtotal)} ${currency}`);
    if (globalDiscount > 0) {
      const discAmt = quote.discountType === "percent"
        ? subtotal * (globalDiscount / 100)
        : globalDiscount;
      doc.fillColor("#dc2626");
      doc.text(`Discount (${quote.discountType === "percent" ? `${globalDiscount}%` : "fixed"})`, totX, rowY + 2, { width: totW / 2 });
      doc.text(`-${fmt(discAmt)} ${currency}`, totX + totW / 2, rowY + 2, { width: totW / 2, align: "right" });
      rowY += 16;
    }
    if (taxTotal > 0) drawTotal("Tax", `${fmt(taxTotal)} ${currency}`);
    drawTotal("TOTAL", `${fmt(total)} ${currency}`, true, true);

    // ── Notes ──────────────────────────────────────────────────────────────
    if (quote.notes) {
      rowY += 12;
      doc.fillColor(dark).fontSize(9).font("Helvetica-Bold").text("Notes", 50, rowY);
      rowY += 12;
      doc.fillColor(muted).fontSize(8).font("Helvetica").text(quote.notes, 50, rowY, { width: W });
      rowY += doc.heightOfString(quote.notes, { width: W });
    }

    // ── Bank account ────────────────────────────────────────────────────────
    if (bankAccount) {
      rowY += 16;
      doc.fillColor(dark).fontSize(9).font("Helvetica-Bold").text("Bank Account", 50, rowY);
      rowY += 12;
      doc.fillColor(muted).fontSize(8).font("Helvetica");
      doc.text(`Bank: ${bankAccount.bankName}`, 50, rowY); rowY += 11;
      doc.text(`IBAN: ${bankAccount.iban}`, 50, rowY); rowY += 11;
      if (bankAccount.swiftCode) {
        doc.text(`SWIFT: ${bankAccount.swiftCode}`, 50, rowY);
      }
    }

    doc.end();
  });
}
