# QuoteAI - AI-Powered Quote & Invoice Application

## Overview
A full-stack, mobile-first, responsive AI-Powered Quote & Invoice application. Users can create professional quotes manually or via AI natural language chat (Turkish/English), share them with clients via unique public URLs, track views, receive approvals, and generate PDF invoices.

## Tech Stack
- **Frontend**: React SPA with Wouter routing, Tailwind CSS, Shadcn UI, Lucide Icons
- **Backend**: Express.js with TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **AI**: Google Gemini via Replit AI Integrations (gemini-2.5-flash model)

## Project Structure
```
client/src/
  pages/
    dashboard.tsx       - Main dashboard with stats cards and recent activity
    quotes.tsx          - Quote list with search and status filtering
    create-quote.tsx    - Manual quote creation form
    quote-detail.tsx    - Single quote view with actions (share, PDF, delete)
    quote-pdf.tsx       - Print-friendly proforma invoice page
    ai-assistant.tsx    - AI chat interface for natural language quote generation
    public-quote.tsx    - Public client-facing quote page (no auth needed)
  components/
    app-sidebar.tsx     - Navigation sidebar
    ui/                 - Shadcn UI components
server/
  ai.ts               - Gemini AI integration for quote generation
  routes.ts           - Express API routes
  storage.ts          - Database storage layer (CRUD operations)
  db.ts               - Database connection
shared/
  schema.ts           - Drizzle schema (quotes, quoteViews, conversations, messages)
```

## Database Schema
- **quotes**: id, publicId, clientName, clientEmail, clientPhone, items (jsonb), subtotal, discount, discountType, total, currency, status, notes, viewedAt, approvedAt, createdAt
- **quote_views**: id, quoteId, viewedAt, ipAddress, userAgent
- **conversations**: id, title, createdAt
- **messages**: id, conversationId, role, content, createdAt

## Key Features
1. **AI Quote Generation**: Natural language to structured quote via Gemini
2. **Quote Management**: Full CRUD with status tracking (draft/sent/viewed/approved/rejected)
3. **Public URLs**: Unique shareable links for each quote
4. **View Tracking**: Automatic tracking when clients open quote links
5. **Client Approval**: Interactive public page with optional service selection
6. **PDF/Print**: Professional proforma invoice generation
7. **WhatsApp Sharing**: Pre-formatted business message with quote link
8. **PWA Ready**: manifest.json for installable web app

## API Routes
- `GET/POST /api/quotes` - List/Create quotes
- `GET/PATCH/DELETE /api/quotes/:id` - Single quote operations
- `GET /api/quotes/public/:publicId` - Public quote view (tracks views)
- `POST /api/quotes/public/:publicId/approve` - Client approval
- `POST /api/ai/generate-quote` - AI quote generation
- `POST /api/ai/suggestions` - AI smart suggestions
- `GET /api/dashboard/stats` - Dashboard statistics
