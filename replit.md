# QuoteAI - AI-Powered Quote & Invoice Application

## Overview
A full-stack, mobile-first AI-Powered Proforma Invoice & Invoice application with full RBAC team management. Features company profile management, customer CRM, product catalog with stock tracking, comprehensive proforma/invoice creation, team invite system, and audit logging. Includes auto-generated document numbering (PI-prefixed for proformas, I-prefixed for invoices) with daily-resetting counters, one-click conversion from proforma to invoice, voice-to-text comment entry, comment search, document sorting, draft editing, document duplication, expandable customer profiles with contact persons management.

Also includes: Estimates system (lightweight quotes with shareable public links), Pipeline/Kanban deal tracking, and clickable dashboard stat cards with status-filter navigation.

## Tech Stack
- **Frontend**: React SPA with Wouter routing, Tailwind CSS, Shadcn UI, Lucide Icons
- **Backend**: Express.js with TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **AI**: Google Gemini via Replit AI Integrations (gemini-2.5-flash model)

## Project Structure
```
client/src/
  pages/
    dashboard.tsx       - Stats cards, recent activity, low-stock alerts
    quotes.tsx          - Document list (proformas & invoices) with search, status filtering, and server-side sorting (date/client/amount/status, asc/desc)
    create-quote.tsx    - Document creation AND draft editing (/quotes/:id/edit prefills form, shows "Update Draft" button). Contact person select when customer linked.
    quote-detail.tsx    - Single document view with docNumber display, Convert to Invoice, Edit Draft button, Duplicate button, voice-to-text comment input, comment search bar
    quote-pdf.tsx       - Dynamic PDF: PROFORMA INVOICE or INVOICE header based on type, compact payment info block, dynamic footer
    ai-assistant.tsx    - Multi-intent AI chat: create customers, products, or quotes via natural language + voice
    public-quote.tsx    - Public client-facing quote page
    products.tsx        - Product/Service catalog: CRUD, image upload, SKU, stock unit, 3-decimal pricing
    bank-accounts.tsx   - Bank account management: IBAN, SWIFT, default account
    customers.tsx       - Customer CRM: corporate/individual, address, tax ID, social links. Cards are clickable → Sheet with tabs: Profile (full details, contacts, recent docs) and Account Statement (summary cards, transactions table, Receive Payment / Issue Refund dialogs)
    finances.tsx        - Finances page: bank account cards with current balances + all-company transactions table
    settings.tsx        - Settings: company profile + app settings (tax types, currency, tags) + Payment Accounts tab (add/edit/delete bank accounts)
    profile.tsx         - User profile: name, email, password change
    admin.tsx           - Owner-only admin panel: Team tab (list users, change roles, remove), Invite tab (generate 7-day invite links), Audit Log tab (recent actions)
    auth.tsx            - Login/Register page (email + password auth). Accepts inviteToken, inviteEmail, inviteRole props for invite-based registration flow.
  components/
    app-sidebar.tsx     - Navigation sidebar with role-based nav items, role badge in footer, user info and logout. Owners see "Team & Admin" link.
    ui/                 - Shadcn UI components
server/
  ai.ts               - Gemini AI integration (generateQuoteFromPrompt, processChatMessage for multi-intent)
  routes.ts           - Express API routes (all entities)
  storage.ts          - Database storage layer
  db.ts               - Database connection
  index.ts            - Express server setup (10MB JSON limit for image uploads)
shared/
  schema.ts           - Drizzle schema (all tables, types, Zod schemas)
```

## Database Schema
- **users**: id, email (unique), password (bcrypt hash), name, role (varchar: owner/sales_manager/logistics/viewer, default "viewer"), createdAt. First registered user automatically gets "owner" role.
- **invite_tokens**: id, email, role, token (hex 64), expiresAt (7 days), used (bool), createdBy (userId FK), createdAt. Owner-only invite flow via /invite/:token URL.
- **audit_logs**: id, userId, userName, action (created/deleted/converted/role_changed/user_removed/invite_sent), entityType, entityId, entityLabel, createdAt
- **app_settings**: id, taxTypes (jsonb string[]), defaultCurrency, customerTags (jsonb string[]), productTags (jsonb string[])
- **company_profile**: id, companyName, address, city, country, postalCode, phone, email, website, taxId, logoUrl (base64)
- **customers**: id, type (corporate/individual), name, contactPerson, email, phone, address, city, country, postalCode, taxId, website, linkedin, instagram, facebook, tags (jsonb string[]), notes
- **products**: id, name, description, sku, hsCode, imageUrl (base64), productUrl, listPrice (3 decimals), priceCurrency, taxType, stockQuantity, minStockQuantity, stockUnit, width/height/depth, dimensionUnit, netWeight/grossWeight, weightUnit, originCountry
- **bank_accounts**: id, nickname, bankName, branchName, iban, swiftCode, accountNumber, currency, isDefault, currentBalance (numeric 14,4, default 0)
- **transactions**: id, companyId, customerId (FK→customers RESTRICT), date, type (INVOICE_ISSUED/PAYMENT_RECEIVED/REFUND_ISSUED), amount, currency, documentId (FK→quotes SET NULL), bankAccountId (FK→bank_accounts SET NULL), notes. Unique index on (companyId, documentId) for INVOICE_ISSUED.
- **quotes**: id, publicId, type (proforma/invoice), clientName, clientEmail, clientPhone, customerId, billTo (jsonb), shipTo (jsonb), items (jsonb), subtotal, taxTotal, discount, discountType, total, currency, status, notes, deliveryTerms, paymentTerms, deliveryDate, bankAccountId, createdBy (userId FK)
- **quote_views**: id, quoteId, viewedAt, ipAddress, userAgent
- **quote_comments**: id, quoteId, content, createdAt
- **contact_persons**: id, customerId (FK→customers), name, title, email, phone, createdAt
- **password_reset_tokens**: id, userId, token (6-char hex), expiresAt, used, createdAt
- **conversations / messages**: AI chat history

## QuoteItem Interface
description, quantity, unitPrice, unit, optional, selected, productId, hsCode, dimensions, weights, originCountry, discount, discountType, taxRate, taxLabel

## QuoteAddress Interface (jsonb for billTo/shipTo)
name, contactPerson, address, city, country, postalCode, phone, email

## RBAC Roles (Dynamic — DB-backed)
Permissions live in three DB tables: `roles`, `permissions`, `role_permissions`. Each role grants a `(module, action, scope)` triple where scope is `global | team | owner`. Field-level security (FLS) is encoded as `action='view_field'` rows on cost-sensitive fields.

- **super_admin**: Full global access on all modules + all cost fields. Replaces the legacy `owner` role.
- **sales_manager**: Team-scoped on deals/invoices/customers/pipeline + finance view; sees all cost fields for their team.
- **sales_representative**: Owner-scoped on deals/invoices/customers (no delete, no finance, no cost fields). Replaces legacy `viewer` and `user`.
- **finance**: Global read on deals + full CRUD on invoices/finance + all cost fields. Replaces legacy `logistics`.

Legacy role values are auto-migrated on server boot via `bootstrapRbacForExistingCompanies()`.

### Cost fields under FLS
`unit_cost`, `landing_cost`, `gross_margin`, `profit` — applied to `deals`, `invoices`, `products` payloads (and inside `items[]` arrays). Server masks denied fields to `null` before sending; the client `<MaskedField>` component renders a lock affordance.

### How to gate code
- **Backend route**: `app.get(path, requirePermission("deals", "view"), handler)` — middleware sets `req.scope.accessibleUserIds` for in-handler scope filtering, and 403s otherwise.
- **Backend FLS**: `await applyFls(user, "deals", payload)` strips cost fields the role cannot see.
- **Frontend feature toggle**: `const { can } = useCan(); if (!can("deals", "edit")) return null;` or `<CanShow module="deals" action="create">…</CanShow>`.
- **Frontend FLS**: `<MaskedField module="deals" field="profit" value={deal.profit} />`.
- **Live policy preview**: visit `/demo/rbac` to see the matrix for every role side-by-side and inspect a sample deal as each role.

## Invite Flow
1. Owner generates invite link via Admin > Invite tab → calls `POST /api/admin/invites`
2. Token stored in `invite_tokens` table (expires 7 days, single-use)
3. Invitee visits `/invite/:token` URL → app fetches token info from `GET /api/auth/invite/:token`
4. Registration form pre-fills email (locked) and shows role banner
5. On submit, `POST /api/auth/register` with `inviteToken` → validates and marks token used, assigns role

## Key Features
1. **Company Profile**: Logo upload (base64), company info for invoices
2. **Customer CRM**: Corporate/individual records with full address details
3. **Product Catalog**: Images, SKU, HS codes, 3-decimal pricing, stock units, stock alerts
4. **Quote Creation**: Customer/product autocomplete, per-item discount & tax, Incoterms, payment terms
5. **Quote Type**: Proforma or Invoice, selectable at creation and detail view
6. **Quote Comments**: Add/delete comments on individual quotes
7. **In-App AI Assistant**: Multi-intent natural language chat (Turkish/English + voice input)
8. **Public URLs / View Tracking / Client Approval / PDF Print**
9. **WhatsApp Sharing / Bank Accounts / Low Stock Alerts**
10. **Actionable Smart Notes** (Dashboard): Type/speak notes → AI summarizes + extracts calendar follow-ups automatically
    - `POST /api/notes` processes raw text via AI (title, content summary, action item extraction)
    - Action items become calendar events in `calendar_events` table
11. **Pre-Meeting AI Briefing** (Dashboard): Shows upcoming meetings (next 24h) with AI-generated context
    - `GET /api/calendar-events/upcoming` returns events enriched with AI briefings, open proformas, recent notes
12. **Proactive Follow-up Engine** (Dashboard): Shows proformas >3 days old not converted to invoice
    - `GET /api/dashboard/follow-ups` returns overdue proformas
    - `POST /api/ai/draft-followup` generates WhatsApp or email copy for one-click copying

## API Routes
- `GET/POST /api/profile` - Company profile (singleton upsert)
- `GET/POST /api/customers`, `GET/PATCH/DELETE /api/customers/:id`, `GET /api/customers/search?q=`
- `GET/POST /api/products`, `GET/PATCH/DELETE /api/products/:id`, `GET /api/products/search?q=`, `GET /api/products/low-stock`
- `GET/POST /api/bank-accounts`, `GET/PATCH/DELETE /api/bank-accounts/:id`
- `GET /api/transactions?customerId=` - List transactions (company-wide or per customer)
- `POST /api/transactions/payment` - Record a PAYMENT_RECEIVED, updates bank balance
- `POST /api/transactions/refund` - Record a REFUND_ISSUED, decrements bank balance
- `GET/POST /api/quotes`, `GET/PATCH/DELETE /api/quotes/:id`
- `GET /api/quotes/public/:publicId`, `POST /api/quotes/public/:publicId/approve`
- `POST /api/ai/generate-quote`, `POST /api/ai/suggestions`, `POST /api/ai/chat` (unified multi-intent)
- `POST /api/notes`, `GET /api/notes` - Smart sales notes with AI parsing
- `GET /api/calendar-events`, `GET /api/calendar-events/upcoming` - Calendar events with AI briefings
- `GET /api/dashboard/stats`, `GET /api/dashboard/follow-ups`
- `POST /api/ai/draft-followup` - AI-generated WhatsApp/email follow-up messages
- `GET /api/auth/me` - Returns { id, email, name, role }
- `GET /api/auth/invite/:token` - Public: Validate invite token, return { email, role }
- `GET /api/admin/users` - Owner only: list all users with roles
- `PATCH /api/admin/users/:id/role` - Owner only: update a user's role, writes audit log
- `DELETE /api/admin/users/:id` - Owner only: remove a user, writes audit log
- `POST /api/admin/invites` - Owner only: create invite token (7-day), writes audit log
- `GET /api/admin/invites` - Owner only: list active (unused, non-expired) invites
- `GET /api/admin/audit-logs` - Owner only: last 200 audit log entries

## Database Tables (new)
- `notes` (id, customer_id, title, content, raw_input, reminder_at, created_at)
- `note_tags` (id, name, color_code, created_at) — CRUD managed in Settings
- `notes_to_note_tags` (note_id FK→notes, note_tag_id FK→note_tags) — junction table for many-to-many
- `calendar_events` (id, customer_id, quote_id, note_id, title, description, start_time, end_time, briefing, created_at)

## Note Reminder → Calendar Sync
- `POST /api/notes`: creates a calendar_events row when reminderAt is provided
- `PUT /api/notes/:id`: creates/updates/deletes the linked calendar event when reminderAt changes
- `DELETE /api/notes/:id`: removes linked calendar event before deleting note
- `GET /api/calendar-events/upcoming`: merges real calendar_events with **synthetic events** derived from notes.reminder_at that don't yet have a calendar_events row (noteId-covered check), showing amber dots on the calendar grid

## Design Notes
- Zoho Books-inspired theme: dark navy sidebar (`218 38% 17%`), bright blue primary (`213 72% 52%`), light gray-blue content area (`220 30% 97%`), white cards
- Sidebar uses sidebar-specific CSS variables (`--sidebar-*`) with inline styles for proper contrast on dark bg
- Active nav item: `--sidebar-primary` (bright blue) background with white text
- hover-elevate/active-elevate-2 utilities, no hover:bg-* on Buttons/Badges
- Images stored as base64 data URIs in database (max 2MB per image)
- Body parser limit: 10MB for image uploads
