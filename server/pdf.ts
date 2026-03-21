import type { Quote, BankAccount, CompanyProfile } from "@shared/schema";
import { createRequire } from "module";
import path from "path";

const require = createRequire(import.meta.url);

// ── Design tokens ──────────────────────────────────────────────────────────
const BLUE        = "#1e40af";
const DARK        = "#0f172a";
const MUTED       = "#64748b";
const ROW_ALT     = "#f1f5f9";
const BORDER      = "#e2e8f0";
const GRAY_BG     = "#f8fafc";
const HDR_GRAY    = "#e2e8f0"; // table header row background
const LOGO_BG     = "#eff6ff"; // logo placeholder box

// ── Helpers ────────────────────────────────────────────────────────────────
function fmt(n: number | string, decimals = 2): string {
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

function addressBlock(label: string, addr: QuoteAddress): any {
  const lines: any[] = [
    { text: label, fontSize: 7, bold: true, color: MUTED, marginBottom: 4, characterSpacing: 0.8 },
    { text: addr.name || "", fontSize: 10, bold: true, color: DARK, marginBottom: 3 },
  ];
  if (addr.contactPerson) lines.push({ text: addr.contactPerson, fontSize: 8, color: MUTED });
  if (addr.address)       lines.push({ text: addr.address, fontSize: 8, color: MUTED });
  const cityLine = [addr.city, addr.postalCode].filter(Boolean).join(" ");
  if (cityLine)           lines.push({ text: cityLine, fontSize: 8, color: MUTED });
  if (addr.country)       lines.push({ text: addr.country, fontSize: 8, color: MUTED });
  if (addr.phone)         lines.push({ text: addr.phone, fontSize: 8, color: MUTED });
  if (addr.email)         lines.push({ text: addr.email, fontSize: 8, color: MUTED });
  return { stack: lines };
}

function termsCell(label: string, value: string): any {
  return {
    stack: [
      { text: label, fontSize: 7, bold: true, color: MUTED, characterSpacing: 0.5, marginBottom: 3 },
      { text: value || "—", fontSize: 9, bold: true, color: DARK },
    ],
  };
}

// Singleton font registration
let _fontsAdded = false;

// ── Main export ────────────────────────────────────────────────────────────
export function generateQuotePdf(
  quote: Quote,
  companyProfile: CompanyProfile | null | undefined,
  bankAccount: BankAccount | null | undefined,
): Promise<Buffer> {
  const pdfmake = require("pdfmake");

  if (!_fontsAdded) {
    const robotoDir = path.resolve(
      process.cwd(),
      "node_modules/pdfmake/build/fonts/Roboto",
    );
    pdfmake.addFonts({
      Roboto: {
        normal:      path.join(robotoDir, "Roboto-Regular.ttf"),
        bold:        path.join(robotoDir, "Roboto-Medium.ttf"),
        italics:     path.join(robotoDir, "Roboto-Italic.ttf"),
        bolditalics: path.join(robotoDir, "Roboto-MediumItalic.ttf"),
      },
    });
    _fontsAdded = true;
  }

  const currency      = quote.currency || "TRY";
  const docTypeLabel  = quote.type === "invoice" ? "INVOICE" : "PROFORMA INVOICE";
  const docNum        = quote.docNumber || `#${quote.id}`;
  const docDate       = new Date(quote.createdAt).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric",
  });

  const companyName   = companyProfile?.companyName || "";
  const subtotal      = Number(quote.subtotal);
  const taxTotal      = Number(quote.taxTotal ?? 0);
  const globalDiscount = Number(quote.discount ?? 0);
  const total         = Number(quote.total);

  const billTo: QuoteAddress = (quote.billTo as QuoteAddress) ?? {};
  const shipTo: QuoteAddress = (quote.shipTo as QuoteAddress) ?? {};
  const hasBillTo = !isAddressEmpty(billTo);
  const hasShipTo = !isAddressEmpty(shipTo);

  // Use clientName/email/phone as fallback when billTo is empty
  if (!hasBillTo) {
    billTo.name  = quote.clientName || "";
    billTo.email = quote.clientEmail || "";
    billTo.phone = quote.clientPhone || "";
  }

  // ── HEADER ────────────────────────────────────────────────────────────────
  // Left column: logo placeholder box + company name + address
  const companyAddressLines: string[] = [];
  if (companyProfile?.address)  companyAddressLines.push(companyProfile.address);
  const cityParts = [companyProfile?.city, companyProfile?.postalCode, companyProfile?.country].filter(Boolean);
  if (cityParts.length)         companyAddressLines.push(cityParts.join(", "));
  if (companyProfile?.phone)    companyAddressLines.push(companyProfile.phone);
  if (companyProfile?.email)    companyAddressLines.push(companyProfile.email);
  if (companyProfile?.taxId)    companyAddressLines.push(`Tax ID: ${companyProfile.taxId}`);
  if (companyProfile?.website)  companyAddressLines.push(companyProfile.website);

  // Logo: use uploaded image if available, else show placeholder box
  const logoElement: any = companyProfile?.logoUrl
    ? { image: companyProfile.logoUrl, fit: [120, 45], marginBottom: 8 }
    : {
        table: {
          widths: [90],
          body: [[{
            text: "YOUR LOGO",
            fontSize: 8,
            bold: true,
            color: BLUE,
            fillColor: LOGO_BG,
            alignment: "center",
            border: [true, true, true, true],
            borderColor: [BLUE, BLUE, BLUE, BLUE],
            margin: [0, 8, 0, 8],
          }]],
        },
        layout: "noBorders",
        marginBottom: 8,
      };

  const leftColumn: any = {
    width: "*",
    stack: [
      logoElement,
      { text: companyName, fontSize: 13, bold: true, color: DARK, marginBottom: 4 },
      ...(companyAddressLines.length
        ? [{ text: companyAddressLines.join("\n"), fontSize: 8, color: MUTED, lineHeight: 1.5 }]
        : []),
    ],
  };

  // Right column: doc title + number + date in a subtle gray box
  const rightColumn: any = {
    width: 210,
    table: {
      widths: ["*"],
      body: [[{
        stack: [
          { text: docTypeLabel, fontSize: 20, bold: true, color: BLUE, alignment: "right", marginBottom: 6 },
          { text: docNum, fontSize: 11, color: DARK, alignment: "right", marginBottom: 3 },
          { text: docDate, fontSize: 8.5, color: MUTED, alignment: "right" },
        ],
        fillColor: GRAY_BG,
        border: [true, true, true, true],
        borderColor: [BORDER, BORDER, BORDER, BORDER],
        margin: [14, 12, 14, 12],
      }]],
    },
    layout: "noBorders",
  };

  const header: any = {
    columns: [leftColumn, rightColumn],
    columnGap: 20,
    marginBottom: 16,
  };

  // ── DIVIDER ───────────────────────────────────────────────────────────────
  const divider: any = {
    canvas: [{ type: "line", x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.5, lineColor: BLUE }],
    marginBottom: 18,
  };

  // ── ADDRESS SECTION ───────────────────────────────────────────────────────
  const addressSection: any = hasShipTo
    ? {
        columns: [
          { width: "*", ...addressBlock("BILL TO", billTo) },
          { width: "*", ...addressBlock("SHIP TO", shipTo) },
        ],
        columnGap: 20,
        marginBottom: 18,
      }
    : {
        columns: [
          { width: "50%", ...addressBlock("BILL TO", billTo) },
          { width: "50%", text: "" },
        ],
        marginBottom: 18,
      };

  // ── TERMS RIBBON (always shown) ───────────────────────────────────────────
  const deliveryTermsVal =
    quote.deliveryTerms && quote.deliveryTerms !== "none" ? quote.deliveryTerms : "—";

  const termsRibbon: any = {
    table: {
      widths: ["*", "*", "*"],
      body: [[
        termsCell("PAYMENT TERMS",  quote.paymentTerms  || "—"),
        termsCell("DELIVERY TERMS", deliveryTermsVal),
        termsCell("DELIVERY DATE",  quote.deliveryDate  || "—"),
      ]],
    },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: (i: number, node: any) =>
        i > 0 && i < node.table.widths.length ? 1 : 0,
      vLineColor: () => BORDER,
      paddingLeft:   () => 12,
      paddingRight:  () => 12,
      paddingTop:    () => 8,
      paddingBottom: () => 8,
      fillColor:     () => GRAY_BG,
    },
    marginBottom: 18,
  };

  // ── ITEMS TABLE ───────────────────────────────────────────────────────────
  const COL_WIDTHS = [18, "*", 38, 65, 58, 42, 62];

  const noBorder  = [false, false, false, false] as [boolean, boolean, boolean, boolean];
  const botBorder = [false, false, false, true]  as [boolean, boolean, boolean, boolean];

  // Gray header row (bold uppercase dark text)
  function hdrCell(text: string, align = "left"): any {
    return {
      text,
      bold: true,
      color: DARK,
      fillColor: HDR_GRAY,
      fontSize: 8,
      alignment: align,
      border: noBorder,
      margin: [0, 5, 0, 5],
      characterSpacing: 0.5,
    };
  }

  const tableHeader = [
    hdrCell("#"),
    hdrCell("DESCRIPTION"),
    hdrCell("QTY",        "right"),
    hdrCell("UNIT PRICE", "right"),
    hdrCell("NET",        "right"),
    hdrCell("TAX",        "right"),
    hdrCell("TOTAL",      "right"),
  ];

  const itemRows = (quote.items as any[]).map((item, i) => {
    const net       = getItemNet(item);
    const tax       = getItemTax(item);
    const lineTotal = net + tax;
    const bg        = i % 2 === 1 ? ROW_ALT : null;

    const descContent: any[] = [
      { text: item.description + (item.optional ? " (optional)" : ""), fontSize: 9, color: DARK },
    ];
    const subParts: string[] = [];
    if (item.hsCode)    subParts.push(`HS Code: ${item.hsCode}`);
    if (item.netWeight) subParts.push(`Net Wt: ${item.netWeight} ${item.weightUnit || "kg"}`);
    if (subParts.length) {
      descContent.push({ text: subParts.join("   "), fontSize: 7, color: MUTED, marginTop: 2 });
    }

    function dataCell(content: any, align = "left"): any {
      return {
        ...content,
        fillColor: bg,
        alignment: align,
        border: botBorder,
        borderColor: ["", "", "", BORDER],
        margin: [0, 4, 0, 4],
      };
    }

    return [
      dataCell({ text: String(i + 1), fontSize: 8, color: MUTED }),
      { stack: descContent, fillColor: bg, border: botBorder, borderColor: ["", "", "", BORDER], margin: [0, 4, 0, 4] },
      dataCell({ text: String(item.quantity), fontSize: 9 }, "right"),
      dataCell({ text: fmt(item.unitPrice),   fontSize: 9 }, "right"),
      dataCell({ text: fmt(net),              fontSize: 9 }, "right"),
      dataCell({ text: tax > 0 ? fmt(tax) : "—", fontSize: 9, color: tax > 0 ? DARK : MUTED }, "right"),
      dataCell({ text: fmt(lineTotal), fontSize: 9, bold: true }, "right"),
    ];
  });

  const itemsTable: any = {
    table: {
      widths: COL_WIDTHS,
      body: [tableHeader, ...itemRows],
    },
    layout: {
      hLineWidth: (i: number) => (i === 0 || i === 1 ? 0 : 0.5),
      vLineWidth: () => 0,
      hLineColor: () => BORDER,
    },
    marginBottom: 20,
  };

  // ── TOTALS ────────────────────────────────────────────────────────────────
  function totRow(
    label: string,
    value: string,
    labelColor = MUTED,
    valueColor = DARK,
    bold = false,
  ): any[] {
    return [
      { text: label, fontSize: 9, color: labelColor, bold, border: noBorder, margin: [0, 2, 0, 2] },
      { text: value, fontSize: 9, color: valueColor, bold, alignment: "right", border: noBorder, margin: [0, 2, 0, 2] },
    ];
  }

  const totalsBody: any[][] = [
    totRow("Subtotal", `${fmt(subtotal)} ${currency}`),
  ];

  if (globalDiscount > 0) {
    const discAmt = quote.discountType === "percent"
      ? subtotal * (globalDiscount / 100)
      : globalDiscount;
    const discLabel = quote.discountType === "percent"
      ? `Discount (${globalDiscount}%)`
      : "Discount";
    totalsBody.push(totRow(discLabel, `-${fmt(discAmt)} ${currency}`, "#dc2626", "#dc2626"));
  }

  if (taxTotal > 0) {
    totalsBody.push(totRow("Tax", `${fmt(taxTotal)} ${currency}`));
  }

  // Separator before grand total
  totalsBody.push([
    { text: "", border: [false, true, false, false], borderColor: ["", BORDER, "", ""], colSpan: 2, margin: [0, 4, 0, 4] },
    {},
  ]);

  totalsBody.push([
    { text: "TOTAL", fontSize: 13, bold: true, color: BLUE, border: noBorder, margin: [0, 3, 0, 3] },
    { text: `${fmt(total)} ${currency}`, fontSize: 13, bold: true, color: BLUE, alignment: "right", border: noBorder, margin: [0, 3, 0, 3] },
  ]);

  // ── BANK ACCOUNT (compact) ────────────────────────────────────────────────
  // Each row: label and value on the same line to save vertical space
  function bankLine(label: string, value: string): any {
    return {
      columns: [
        { text: label, fontSize: 6.5, bold: true, color: MUTED, width: 58, characterSpacing: 0.3 },
        { text: value, fontSize: 7.5, color: DARK, width: "*" },
      ],
      marginBottom: 2,
    };
  }

  const bankStack: any[] = [];
  if (bankAccount) {
    bankStack.push(
      { text: "BANK ACCOUNT DETAILS", fontSize: 6.5, bold: true, color: MUTED, characterSpacing: 0.8, marginBottom: 5 },
      bankLine("BANK", bankAccount.bankName),
    );
    if (bankAccount.branchName)    bankStack.push(bankLine("BRANCH", bankAccount.branchName));
    if (bankAccount.iban)          bankStack.push(bankLine("IBAN", bankAccount.iban));
    if (bankAccount.swiftCode)     bankStack.push(bankLine("SWIFT / BIC", bankAccount.swiftCode));
    if (bankAccount.accountNumber) bankStack.push(bankLine("ACCOUNT NO", bankAccount.accountNumber));
    bankStack.push(bankLine("CURRENCY", bankAccount.currency));
  }

  // ── FOOTER COLUMNS (bank | totals) ────────────────────────────────────────
  const footerLeft: any = bankAccount
    ? {
        width: "*",
        table: {
          widths: ["*"],
          body: [[{ stack: bankStack, margin: [10, 8, 10, 8] }]],
        },
        layout: {
          hLineWidth: () => 1,
          vLineWidth: () => 1,
          hLineColor: () => BORDER,
          vLineColor: () => BORDER,
          fillColor: () => GRAY_BG,
        },
      }
    : { width: "*", text: "" };

  const footerRight: any = {
    width: 220,
    table: { widths: ["*", "*"], body: totalsBody },
    layout: "noBorders",
  };

  const footer: any = {
    columns: [footerLeft, footerRight],
    columnGap: 20,
  };

  // ── NOTES ─────────────────────────────────────────────────────────────────
  const notesBlock: any | null = quote.notes
    ? {
        marginTop: 20,
        stack: [
          { text: "NOTES", fontSize: 7, bold: true, color: MUTED, characterSpacing: 0.8, marginBottom: 4 },
          { text: quote.notes, fontSize: 9, color: DARK, lineHeight: 1.5 },
        ],
      }
    : null;

  // ── ASSEMBLE DOCUMENT ─────────────────────────────────────────────────────
  const content: any[] = [
    header,
    divider,
    addressSection,
    termsRibbon,
    itemsTable,
    footer,
    ...(notesBlock ? [notesBlock] : []),
  ];

  const dd = {
    pageSize:    "A4",
    pageMargins: [40, 50, 40, 60] as [number, number, number, number],
    defaultStyle: { font: "Roboto", fontSize: 9, color: DARK },
    content,
  };

  const doc = pdfmake.createPdf(dd);
  return doc.getBuffer() as Promise<Buffer>;
}
