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

interface QuoteAddress {
  name?: string;
  contactPerson?: string;
  address?: string;
  city?: string;
  country?: string;
  postalCode?: string;
  phone?: string;
  email?: string;
}

function isAddressEmpty(addr: QuoteAddress | null | undefined): boolean {
  if (!addr) return true;
  return !addr.name && !addr.address && !addr.city && !addr.country;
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
    const quoteTypeLabel = quote.type === "invoice" ? "INVOICE" : "PROFORMA INVOICE";
    const docNum = quote.docNumber || `#${quote.id}`;
    const companyName = companyProfile?.companyName || "Company";
    const subtotal = Number(quote.subtotal);
    const taxTotal = Number(quote.taxTotal);
    const globalDiscount = Number(quote.discount || 0);
    const total = Number(quote.total);

    const blue = "#1d4ed8";
    const dark = "#0f172a";
    const muted = "#64748b";
    const W = 495; // usable width (595 - 100 margins)

    // ── Header ──────────────────────────────────────────────────────────────
    // Left column: 0..240  |  Right column: 250..W  (within the box, x-offset by 50)
    const headerH = 60;
    doc.rect(50, 50, W, headerH).fill(blue);

    // Company name — left, vertically centred
    doc.fillColor("#ffffff").fontSize(18).font("Helvetica-Bold")
      .text(companyName, 65, 62, { width: 230, lineBreak: false });

    // Type label + doc number — right-aligned within right column
    const rightX = 300;
    const rightW = W - (rightX - 50); // 495 - 250 = 245
    doc.fontSize(8).font("Helvetica")
      .text(quoteTypeLabel, rightX, 58, { width: rightW, align: "right" });
    doc.fontSize(13).font("Helvetica-Bold")
      .text(docNum, rightX, 72, { width: rightW, align: "right", lineBreak: false });

    // ── Company info (left column) ─────────────────────────────────────────
    let leftY = 130;
    doc.fillColor(muted).fontSize(8).font("Helvetica");
    if (companyProfile?.address) {
      doc.text(companyProfile.address, 50, leftY); leftY += 12;
    }
    const cityLine = [companyProfile?.city, companyProfile?.postalCode, companyProfile?.country].filter(Boolean).join(", ");
    if (cityLine) { doc.text(cityLine, 50, leftY); leftY += 12; }
    if (companyProfile?.phone) { doc.text(companyProfile.phone, 50, leftY); leftY += 12; }
    if (companyProfile?.email) { doc.text(companyProfile.email, 50, leftY); leftY += 12; }
    if (companyProfile?.taxId) { doc.text(`Tax ID: ${companyProfile.taxId}`, 50, leftY); leftY += 12; }

    // ── Bill To + Ship To ──────────────────────────────────────────────────
    const billTo: QuoteAddress = (quote.billTo as QuoteAddress) || {};
    const shipTo: QuoteAddress = (quote.shipTo as QuoteAddress) || {};
    const hasBillTo = !isAddressEmpty(billTo);
    const hasShipTo = !isAddressEmpty(shipTo);

    // If we have both, split into two sub-columns; otherwise one at 300
    const col1X = 300;
    const col2X = 420;
    const singleColW = 195;
    const dualColW = 110;

    function renderAddress(
      label: string,
      addr: QuoteAddress,
      name: string,
      x: number,
      startY: number,
      colW: number,
    ): number {
      let y = startY;
      doc.fillColor(muted).fontSize(7).font("Helvetica").text(label, x, y, { width: colW });
      y += 11;
      doc.fillColor(dark).fontSize(9).font("Helvetica-Bold")
        .text(addr.name || name, x, y, { width: colW });
      y += 13;
      doc.font("Helvetica").fontSize(8).fillColor(muted);
      if (addr.contactPerson) { doc.text(addr.contactPerson, x, y, { width: colW }); y += 11; }
      if (addr.address) { doc.text(addr.address, x, y, { width: colW }); y += 11; }
      const addrCityLine = [addr.city, addr.postalCode].filter(Boolean).join(" ");
      if (addrCityLine) { doc.text(addrCityLine, x, y, { width: colW }); y += 11; }
      if (addr.country) { doc.text(addr.country, x, y, { width: colW }); y += 11; }
      if (addr.phone) { doc.text(addr.phone, x, y, { width: colW }); y += 11; }
      if (addr.email) { doc.text(addr.email, x, y, { width: colW }); y += 11; }
      return y;
    }

    // Fallback Bill To using quote.clientName when billTo is empty
    const billToName = billTo.name || quote.clientName || "";
    let rightEndY = 130;

    if (hasBillTo && hasShipTo) {
      const endA = renderAddress("BILL TO", billTo, billToName, col1X, 130, dualColW);
      const endB = renderAddress("SHIP TO", shipTo, shipTo.name || "", col2X, 130, dualColW);
      rightEndY = Math.max(endA, endB);
    } else if (hasBillTo) {
      rightEndY = renderAddress("BILL TO", billTo, billToName, col1X, 130, singleColW);
    } else {
      // Minimal fallback from quote fields
      let infoY = 130;
      doc.fillColor(muted).fontSize(7).font("Helvetica").text("BILL TO", col1X, infoY); infoY += 11;
      doc.fillColor(dark).fontSize(9).font("Helvetica-Bold").text(quote.clientName || "", col1X, infoY, { width: singleColW }); infoY += 13;
      doc.font("Helvetica").fontSize(8).fillColor(muted);
      if (quote.clientEmail) { doc.text(quote.clientEmail, col1X, infoY, { width: singleColW }); infoY += 11; }
      if (quote.clientPhone) { doc.text(quote.clientPhone, col1X, infoY, { width: singleColW }); infoY += 11; }
      rightEndY = infoY;
    }

    // ── Document no + Terms (below address, right column) ─────────────────
    let termsY = rightEndY + 6;
    doc.fillColor(muted).fontSize(8).font("Helvetica");

    // Doc number in small font — above payment terms
    doc.fillColor(dark).fontSize(7.5).font("Helvetica-Bold")
      .text(docNum, col1X, termsY, { width: singleColW });
    termsY += 11;

    doc.fillColor(muted).fontSize(8).font("Helvetica");
    if (quote.paymentTerms) {
      doc.text(`Payment: ${quote.paymentTerms}`, col1X, termsY, { width: singleColW }); termsY += 11;
    }
    if (quote.deliveryTerms && quote.deliveryTerms !== "none") {
      doc.text(`Delivery: ${quote.deliveryTerms}`, col1X, termsY, { width: singleColW }); termsY += 11;
    }
    if (quote.deliveryDate) {
      doc.text(`Delivery Date: ${quote.deliveryDate}`, col1X, termsY, { width: singleColW }); termsY += 11;
    }

    const tableY = Math.max(leftY, termsY) + 16;

    // ── Items table ───────────────────────────────────────────────────────
    const cols = { desc: 50, qty: 280, unit: 320, net: 380, tax: 430, total: 470 };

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

      const subParts: string[] = [];
      if (item.hsCode) subParts.push(`HS: ${item.hsCode}`);
      if (item.netWeight) subParts.push(`Net Wt: ${item.netWeight} ${item.weightUnit || "kg"}`);
      const hasSubText = subParts.length > 0;
      const rowH = hasSubText ? 28 : 18;
      const midY = rowY + Math.floor((rowH - 8) / 2);

      if (i % 2 === 1) doc.rect(50, rowY, W, rowH).fill("#f8fafc");

      doc.fillColor(dark).font("Helvetica").fontSize(8);
      doc.text(String(i + 1), 54, midY);
      doc.text(item.description + (item.optional ? " (opt)" : ""), 68, midY, { width: cols.qty - 68 });

      if (hasSubText) {
        doc.fillColor(muted).fontSize(6.5).font("Helvetica");
        doc.text(subParts.join("   "), 68, midY + 11, { width: cols.qty - 68 });
        doc.fillColor(dark).fontSize(8).font("Helvetica");
      }

      doc.text(String(item.quantity), cols.qty, midY, { width: 35, align: "right" });
      doc.text(`${fmt(item.unitPrice, 2)}`, cols.unit, midY, { width: 55, align: "right" });
      doc.text(`${fmt(net)}`, cols.net, midY, { width: 45, align: "right" });
      doc.text(tax > 0 ? `${fmt(tax)}` : "-", cols.tax, midY, { width: 35, align: "right" });
      doc.text(`${fmt(lineTotal)}`, cols.total, midY, { width: W - (cols.total - 50), align: "right" });

      rowY += rowH;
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
