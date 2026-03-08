# QuoteAI - AI-Powered Quote & Invoice Application

## Overview
A full-stack, mobile-first, responsive AI-Powered Quote & Invoice application. Users can create professional quotes manually or via AI natural language chat (Turkish/English), share them with clients via unique public URLs, track views, receive approvals, and generate PDF invoices. Includes a product catalog with stock management and bank account management for payment details on invoices.

## Tech Stack
- **Frontend**: React SPA with Wouter routing, Tailwind CSS, Shadcn UI, Lucide Icons
- **Backend**: Express.js with TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **AI**: Google Gemini via Replit AI Integrations (gemini-2.5-flash model)

## Project Structure
```
client/src/
  pages/
    dashboard.tsx       - Main dashboard with stats cards, recent activity, low-stock alerts
    quotes.tsx          - Quote list with search and status filtering
    create-quote.tsx    - Manual quote creation form with product search and bank account selection
    quote-detail.tsx    - Single quote view with actions (share, PDF, delete)
    quote-pdf.tsx       - Print-friendly proforma invoice with HS codes, logistics, bank info
    ai-assistant.tsx    - AI chat interface for natural language quote generation
    public-quote.tsx    - Public client-facing quote page (no auth needed)
    products.tsx        - Product/Service catalog with CRUD, stock management, logistics
    bank-accounts.tsx   - Bank account management with IBAN, SWIFT, default account
  components/
    app-sidebar.tsx     - Navigation sidebar (Dashboard, Quotes, New Quote, Products, Bank Accounts, AI)
    ui/                 - Shadcn UI components
server/
  ai.ts               - Gemini AI integration for quote generation
  routes.ts           - Express API routes (quotes, products, bank accounts, AI, dashboard)
  storage.ts          - Database storage layer (CRUD operations for all entities)
  db.ts               - Database connection
shared/
  schema.ts           - Drizzle schema (quotes, quoteViews, conversations, messages, products, bankAccounts)
```

## Database Schema
- **products**: id, name, description, hsCode, listPrice, priceCurrency, taxType, stockQuantity, minStockQuantity, width/height/depth, dimensionUnit, netWeight/grossWeight, weightUnit, originCountry, createdAt
- **bank_accounts**: id, bankName, branchName, iban, swiftCode, accountNumber, currency, isDefault, createdAt
- **quotes**: id, publicId, clientName, clientEmail, clientPhone, items (jsonb with logistics fields), subtotal, discount, discountType, total, currency, status, notes, bankAccountId, viewedAt, approvedAt, createdAt
- **quote_views**: id, quoteId, viewedAt, ipAddress, userAgent
- **conversations**: id, title, createdAt
- **messages**: id, conversationId, role, content, createdAt

## QuoteItem Interface
Items in quotes jsonb column include: description, quantity, unitPrice, optional, selected, productId, hsCode, width/height/depth, dimensionUnit, netWeight/grossWeight, weightUnit, originCountry

## Key Features
1. **AI Quote Generation**: Natural language to structured quote via Gemini
2. **Quote Management**: Full CRUD with status tracking (draft/sent/viewed/approved/rejected)
3. **Public URLs**: Unique shareable links for each quote
4. **View Tracking**: Automatic tracking when clients open quote links
5. **Client Approval**: Interactive public page with optional service selection
6. **PDF/Print**: Professional proforma invoice with HS codes, logistics, and bank info
7. **WhatsApp Sharing**: Pre-formatted business message with quote link
8. **PWA Ready**: manifest.json for installable web app
9. **Product Catalog**: Full product/service management with stock tracking, HS codes, logistics
10. **Bank Accounts**: IBAN/SWIFT management with default account auto-selection
11. **Low Stock Alerts**: Dashboard widget showing products below minimum stock threshold
12. **Product Search in Quotes**: Search and auto-fill product details when creating quotes

## API Routes
- `GET/POST /api/quotes` - List/Create quotes
- `GET/PATCH/DELETE /api/quotes/:id` - Single quote operations
- `GET /api/quotes/public/:publicId` - Public quote view (tracks views)
- `POST /api/quotes/public/:publicId/approve` - Client approval
- `GET/POST /api/products` - List/Create products
- `GET/PATCH/DELETE /api/products/:id` - Single product operations
- `GET /api/products/search?q=` - Search products by name
- `GET /api/products/low-stock` - Get products below min stock
- `GET/POST /api/bank-accounts` - List/Create bank accounts
- `GET/PATCH/DELETE /api/bank-accounts/:id` - Single bank account operations
- `POST /api/ai/generate-quote` - AI quote generation
- `POST /api/ai/suggestions` - AI smart suggestions
- `GET /api/dashboard/stats` - Dashboard statistics with low-stock products

## Design Notes
- Professional blue theme (primary: 217 91% 60%)
- Mobile-first responsive design
- Uses hover-elevate/active-elevate-2 utilities (no hover:bg-* on Buttons/Badges)
- Sidebar uses SidebarMenuButton with data-active pattern
- No emoji in UI
