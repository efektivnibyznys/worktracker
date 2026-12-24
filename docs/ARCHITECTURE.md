# Work Tracker - Technical Architecture

Comprehensive technical documentation for the Work Tracker application.

## Table of Contents

1. [Project Structure](#project-structure)
2. [Database Schema](#database-schema)
3. [Features & Modules](#features--modules)
4. [Services Architecture](#services-architecture)
5. [Hooks Architecture](#hooks-architecture)
6. [Components](#components)
7. [Data Flow Diagrams](#data-flow-diagrams)
8. [Authentication](#authentication)
9. [State Management](#state-management)
10. [Utilities](#utilities)
11. [Routing](#routing)
12. [Debugging Guide](#debugging-guide)

---

## Project Structure

```
worktracker/
├── app/                              # Next.js App Router
│   ├── (auth)/                       # Public auth routes
│   │   ├── login/page.tsx
│   │   └── register/page.tsx
│   ├── (dashboard)/                  # Protected routes with layout
│   │   ├── layout.tsx               # Dashboard layout (Header + main)
│   │   ├── page.tsx                 # Dashboard home
│   │   ├── entries/page.tsx         # Entries list
│   │   ├── clients/
│   │   │   ├── page.tsx             # Clients list
│   │   │   └── [id]/page.tsx        # Client detail
│   │   ├── invoices/
│   │   │   ├── page.tsx             # Invoices list
│   │   │   └── [id]/page.tsx        # Invoice detail
│   │   ├── reports/page.tsx
│   │   └── settings/page.tsx
│   ├── layout.tsx                   # Root layout
│   └── globals.css
│
├── features/                         # Feature modules
│   ├── time-tracking/               # Time tracking feature
│   │   ├── types/
│   │   │   ├── entry.types.ts
│   │   │   ├── client.types.ts
│   │   │   ├── phase.types.ts
│   │   │   └── settings.types.ts
│   │   ├── services/
│   │   │   ├── entryService.ts
│   │   │   ├── clientService.ts
│   │   │   ├── phaseService.ts
│   │   │   └── settingsService.ts
│   │   ├── hooks/
│   │   │   ├── useEntries.ts
│   │   │   ├── useClients.ts
│   │   │   ├── usePhases.ts
│   │   │   └── useSettings.ts
│   │   └── components/
│   │       ├── EntryComposer.tsx
│   │       ├── EntryLineRow.tsx
│   │       ├── ActivityPicker.tsx
│   │       ├── ActivityForm.tsx
│   │       ├── EditEntryDialog.tsx
│   │       ├── ClientForm.tsx
│   │       ├── PhaseForm.tsx
│   │       └── charts/
│   │           ├── TimelineChart.tsx
│   │           └── DistributionChart.tsx
│   │
│   ├── billing/                     # Billing/invoicing feature
│   │   ├── types/
│   │   │   └── invoice.types.ts
│   │   ├── services/
│   │   │   └── invoiceService.ts
│   │   ├── hooks/
│   │   │   ├── useInvoices.ts
│   │   │   ├── useInvoice.ts
│   │   │   └── useEntrySelection.ts
│   │   └── components/
│   │       ├── InvoiceCard.tsx
│   │       ├── InvoiceFilters.tsx
│   │       ├── InvoiceStats.tsx
│   │       ├── CreateInvoiceDialog.tsx
│   │       ├── LinkedInvoiceForm.tsx
│   │       ├── StandaloneInvoiceForm.tsx
│   │       ├── EntrySelector.tsx
│   │       ├── InvoiceStatusBadge.tsx
│   │       └── BillingStatusBadge.tsx
│   │
│   └── reports/                     # Client work reports
│       ├── components/
│       │   ├── ReportEntrySelector.tsx
│       │   ├── ReportColumnDialog.tsx
│       │   └── ReportPdf.tsx
│       └── lib/
│           └── reportExport.ts      # Export validation, columns, totals, filename
│
├── lib/                             # Core utilities
│   ├── supabase/
│   │   ├── client.ts               # Browser Supabase client
│   │   ├── server.ts               # Server Supabase client
│   │   └── services/
│   │       └── baseService.ts      # Abstract base service
│   ├── stores/
│   │   └── authStore.ts            # Zustand auth store
│   ├── hooks/
│   │   ├── useAuth.ts
│   │   └── usePageMetadata.ts
│   └── utils/
│       ├── calculations.ts         # Stats calculations
│       ├── time.ts                 # Time/date formatting
│       ├── currency.ts             # Currency formatting
│       ├── chart-data.ts           # Chart data preparation
│       └── logger.ts               # Logging utility
│
├── components/                      # Shared components
│   ├── providers/
│   │   ├── AuthProvider.tsx
│   │   └── QueryProvider.tsx
│   ├── layout/
│   │   └── Header.tsx
│   └── ui/                         # shadcn/ui components
│       ├── button.tsx
│       ├── card.tsx
│       ├── dialog.tsx
│       ├── input.tsx
│       ├── select.tsx
│       └── ...
│
├── types/
│   └── database.ts                 # Auto-generated Supabase types
│
├── middleware.ts                   # Auth middleware
├── supabase-setup.sql             # Database schema
└── package.json
```

---

## Database Schema

### Entity Relationship Diagram

```
┌─────────────┐       ┌─────────────┐       ┌─────────────┐
│   clients   │       │   phases    │       │   entries   │
├─────────────┤       ├─────────────┤       ├─────────────┤
│ id (PK)     │←──┐   │ id (PK)     │←──┐   │ id (PK)     │
│ user_id     │   │   │ user_id     │   │   │ user_id     │
│ name        │   │   │ client_id   │───┘   │ client_id   │───┐
│ hourly_rate │   │   │ name        │       │ phase_id    │───┤
│ note        │   │   │ hourly_rate │       │ date        │   │
│ created_at  │   │   │ status      │       │ start_time  │   │
└─────────────┘   │   │ description │       │ end_time    │   │
                  │   │ created_at  │       │ duration_m  │   │
                  │   └─────────────┘       │ description │   │
                  │                         │ hourly_rate │   │
                  │                         │ billing_st  │   │
                  │                         │ invoice_id  │───┼───┐
                  │                         │ created_at  │   │   │
                  │                         └─────────────┘   │   │
                  │                                           │   │
                  │   ┌─────────────┐       ┌─────────────┐   │   │
                  │   │  settings   │       │  invoices   │←──┼───┘
                  │   ├─────────────┤       ├─────────────┤   │
                  │   │ user_id(PK) │       │ id (PK)     │   │
                  │   │ default_hr  │       │ user_id     │   │
                  │   │ currency    │       │ client_id   │───┘
                  │   │ company_*   │       │ inv_number  │
                  │   │ bank_acct   │       │ issue_date  │
                  │   │ due_days    │       │ due_date    │
                  │   │ tax_rate    │       │ inv_type    │
                  │   └─────────────┘       │ status      │
                  │                         │ subtotal    │
                  │                         │ tax_*       │
                  │                         │ total_amt   │
                  │                         │ notes       │
                  │                         │ paid_at     │
                  │                         └─────────────┘
                  │                                ↓
                  │                         ┌─────────────┐
                  │                         │invoice_items│
                  │                         ├─────────────┤
                  │                         │ id (PK)     │
                  │                         │ invoice_id  │
                  │                         │ entry_id    │
                  │                         │ phase_id    │
                  │                         │ description │
                  │                         │ quantity    │
                  │                         │ unit_price  │
                  │                         │ total_price │
                  │                         │ sort_order  │
                  └─────────────────────────└─────────────┘
```

### Table Details

#### clients
```sql
CREATE TABLE clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  name TEXT NOT NULL,
  hourly_rate NUMERIC(10,2),           -- Optional client-level rate
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
-- RLS: user_id = auth.uid()
```

#### phases
```sql
CREATE TABLE phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  hourly_rate NUMERIC(10,2),           -- Optional phase-level rate
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
  created_at TIMESTAMPTZ DEFAULT now()
);
-- RLS: user_id = auth.uid()
```

#### activities
```sql
CREATE TABLE activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  name TEXT NOT NULL,
  invoice_description TEXT,            -- Entry and invoice text; the name is used when empty
  category TEXT,                       -- Free text used to group the price list
  pricing_type TEXT NOT NULL,          -- 'hourly' or 'fixed'
  price NUMERIC(10,2) NOT NULL,        -- Rate per hour, or price per piece
  default_minutes INTEGER,             -- Prefilled for hourly activities
  archived_at TIMESTAMPTZ,             -- NULL while the activity is offered
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- RLS: user_id = auth.uid()
```

The price list lives only in the database. This repository is public: never put real prices or client names in code, tests, docs or commit messages.

#### entries

An entry is worth `fixed_price` when it is set, otherwise `duration_minutes / 60 * hourly_rate`.

| Column | Meaning |
|--------|---------|
| `start_time`, `end_time` | Optional, but only together |
| `duration_minutes` | Can be 0 only for a fixed-price entry |
| `hourly_rate` | Rate copied at the time of saving; 0 for a fixed-price entry |
| `activity_id` | Optional link to `activities`; `NULL` for older and free-text entries |
| `fixed_price` | Total for all pieces, or `NULL` for time-based work |
| `quantity` | Number of pieces of a fixed-price entry |
| `billing_status`, `invoice_id` | Maintained by the invoice functions |

RLS: `user_id = auth.uid()`. The exact constraints are in `supabase/migrations/20261224_add_activities.sql`.

#### settings
```sql
CREATE TABLE settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id),
  default_hourly_rate NUMERIC(10,2) DEFAULT 850,
  currency TEXT DEFAULT 'Kč',
  company_name TEXT,
  company_address TEXT,
  company_ico TEXT,                    -- Czech business ID
  company_dic TEXT,                    -- Czech VAT ID
  bank_account TEXT,
  default_due_days INTEGER DEFAULT 14,
  default_tax_rate NUMERIC(5,2) DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now()
);
-- RLS: user_id = auth.uid()
```

#### invoices
```sql
CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  client_id UUID REFERENCES clients(id),  -- NULL for standalone
  invoice_number TEXT UNIQUE NOT NULL,    -- Format: YYYY-NNNN
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  invoice_type TEXT NOT NULL CHECK (invoice_type IN ('linked', 'standalone')),
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'sent', 'paid', 'cancelled', 'overdue')),
  subtotal NUMERIC(10,2) NOT NULL,
  tax_rate NUMERIC(5,2) DEFAULT 0,
  tax_amount NUMERIC(10,2) DEFAULT 0,
  total_amount NUMERIC(10,2) NOT NULL,
  currency TEXT DEFAULT 'Kč',
  variable_symbol TEXT,                   -- Czech payment reference
  bank_account TEXT,
  notes TEXT,
  internal_notes TEXT,
  paid_at TIMESTAMPTZ,                    -- Set when status = 'paid'
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
-- RLS: user_id = auth.uid()
```

#### invoice_items
```sql
CREATE TABLE invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  entry_id UUID REFERENCES entries(id),   -- NULL for standalone items
  phase_id UUID REFERENCES phases(id),
  description TEXT NOT NULL,
  quantity NUMERIC(10,2) NOT NULL,
  unit TEXT DEFAULT 'hod',                -- Hours
  unit_price NUMERIC(10,2) NOT NULL,
  total_price NUMERIC(10,2) NOT NULL,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);
-- RLS: inherits from invoices
```

---

## Features & Modules

### Time Tracking Module (`features/time-tracking/`)

**Purpose:** Core functionality for tracking work hours

#### Services

**EntryService** (`services/entryService.ts`)
```typescript
class EntryService extends BaseService<'entries'> {
  getAllWithFilters(filters?: EntryFilters): Promise<EntryWithRelations[]>
  getByDateRange(dateFrom: string, dateTo: string): Promise<Entry[]>
  getToday(): Promise<Entry[]>
  getThisWeek(): Promise<Entry[]>
  getThisMonth(): Promise<Entry[]>
  createMany(entries: EntryInsert[]): Promise<Entry[]>  // One upsert by id: all or nothing
}
```

**ClientService** (`services/clientService.ts`)
```typescript
class ClientService extends BaseService<'clients'> {
  getAllWithStats(): Promise<ClientWithStats[]>  // Includes hours, amount, entry count
  getWithStats(id: string): Promise<ClientWithStats>
}
```

**PhaseService** (`services/phaseService.ts`)
```typescript
class PhaseService extends BaseService<'phases'> {
  getByClient(clientId: string): Promise<Phase[]>
  getByClientWithStats(clientId: string): Promise<PhaseWithStats[]>
  getWithStats(id: string): Promise<PhaseWithStats>
}
```

**SettingsService** (`services/settingsService.ts`)
```typescript
class SettingsService {
  get(userId: string): Promise<Settings>          // Creates defaults if not exists
  update(userId: string, updates: Partial<Settings>): Promise<Settings>
}
```

#### Types

```typescript
// entry.types.ts
interface Entry {
  id: string
  user_id: string
  client_id: string
  phase_id: string | null
  date: string                    // ISO date
  start_time: string              // HH:mm
  end_time: string                // HH:mm
  duration_minutes: number
  description: string
  hourly_rate: number
  billing_status: 'unbilled' | 'billed' | 'paid'
  invoice_id: string | null
  created_at: string
}

interface EntryWithRelations extends Entry {
  client?: { id: string; name: string }
  phase?: { id: string; name: string } | null
}

interface EntryFilters {
  clientId?: string
  phaseId?: string
  dateFrom?: string
  dateTo?: string
  billingStatus?: 'unbilled' | 'billed' | 'paid'
}

// client.types.ts
interface ClientWithStats extends Client {
  totalHours: number
  totalAmount: number
  entryCount: number
  phaseCount: number
}

// phase.types.ts
interface PhaseWithStats extends Phase {
  totalHours: number
  totalAmount: number
  entryCount: number
}
```

### Billing Module (`features/billing/`)

**Purpose:** Invoice creation, management, and tracking

#### Services

**InvoiceService** (`services/invoiceService.ts`)
```typescript
class InvoiceService extends BaseService<'invoices'> {
  // Queries
  getAllWithFilters(filters?: InvoiceFilters): Promise<InvoiceWithRelations[]>
  getByIdWithItems(id: string): Promise<InvoiceWithRelations>
  getStats(): Promise<InvoiceStats>
  getUnbilledEntries(clientId?: string): Promise<EntryWithRelations[]>

  // Mutations
  createLinkedInvoice(input: CreateLinkedInvoiceInput): Promise<Invoice>
  createStandaloneInvoice(input: CreateStandaloneInvoiceInput): Promise<Invoice>
  updateStatus(id: string, status: InvoiceStatus): Promise<Invoice>
  deleteInvoice(id: string): Promise<void>

  // Mutations call PostgreSQL RPCs; numbering and item grouping live in SQL.
}
```

#### Key Types

```typescript
// invoice.types.ts
type InvoiceStatus = 'draft' | 'issued' | 'sent' | 'paid' | 'cancelled' | 'overdue'
type InvoiceType = 'linked' | 'standalone'
type GroupBy = 'entry' | 'phase' | 'project' | 'day' | 'custom'

interface Invoice {
  id: string
  user_id: string
  client_id: string | null
  invoice_number: string
  issue_date: string
  due_date: string
  invoice_type: InvoiceType
  status: InvoiceStatus
  subtotal: number
  tax_rate: number
  tax_amount: number
  total_amount: number
  currency: string
  variable_symbol: string | null
  bank_account: string | null
  notes: string | null
  internal_notes: string | null
  paid_at: string | null
  created_at: string
  updated_at: string
}

interface InvoiceWithRelations extends Invoice {
  client?: { id: string; name: string }
  items?: InvoiceItem[]
}

interface CreateLinkedInvoiceInput {
  client_id: string
  entry_ids: string[]
  group_by: GroupBy
  custom_description?: string
  issue_date: string
  due_date: string
  tax_rate?: number
  notes?: string
  variable_symbol?: string
  bank_account?: string
}

interface CreateStandaloneInvoiceInput {
  client_id?: string
  items: StandaloneItemInput[]
  issue_date: string
  due_date: string
  tax_rate?: number
  notes?: string
}

interface InvoiceStats {
  total: number
  draft: number
  issued: number
  sent: number
  paid: number
  overdue: number
  cancelled: number
  totalAmount: number
  paidAmount: number
  unpaidAmount: number
}
```

#### Invoice Creation Flow (Linked)

```
1. User selects entries on Entries page
   └── useEntrySelection() tracks selectedIds

2. Click "Vytvořit fakturu"
   └── Opens CreateInvoiceDialog with preselectedEntries

3. LinkedInvoiceForm
   ├── Auto-detects client from entries
   ├── Shows entries summary (read-only)
   ├── User sets: group_by, optional custom_description, dates, tax_rate, notes
   └── Submit triggers handleSubmit(handleFormSubmit)

4. InvoiceService.createLinkedInvoice()
   └── Calls create_linked_invoice RPC, which atomically:
       ├── Validates ownership and locks all unbilled entries
       ├── Allocates next user/year invoice number
       ├── Creates header and rate-correct items (entry/phase/project/day/activity)
       ├── Derives subtotal from stored item amounts
       └── Updates entry billing_status and invoice_id

5. React Query invalidation
   └── Refetch invoices and entries lists
```

### Reports Module (`features/reports/`)

The reports page filters time entries, initializes all visible rows as selected, and lets the user narrow the export selection. PDF column preferences live only in React state for the current browser session; they are never written to Supabase.

`reportExport.ts` is the pure boundary for export preparation. It validates that at least one entry and column are selected, keeps the database query order, calculates totals from the selected rows, and returns columns in the canonical PDF order. `ReportPdf` renders the resulting data client-side through `@react-pdf/renderer`.

Available PDF columns are date, client, project, phase, time range, description, duration, hourly rate, and amount. The total duration is shown only when the duration column is present, and the financial total is shown only when the amount column is present.

---

## Database Tests

`npm run test:sql` needs Docker. It starts one disposable PostgreSQL 17 container with its data in memory, applies the migrations and runs the files in `tests/sql/` in parallel, each on its own copy of the database. It also compares stored rows before and after the activity migration, and the invoices issued for old entries.

---

## Services Architecture

### Base Service Pattern

Location: `lib/supabase/services/baseService.ts`

```typescript
abstract class BaseService<TableName extends keyof Database['public']['Tables']> {
  protected readonly supabase: SupabaseClient<Database>
  protected abstract readonly tableName: TableName

  constructor(supabase: SupabaseClient<Database>) {
    this.supabase = supabase
  }

  // Generic CRUD with full type safety
  async getAll(): Promise<Row[]>
  async getById(id: string): Promise<Row>
  async create(data: Insert): Promise<Row>
  async update(id: string, data: Update): Promise<Row>
  async delete(id: string): Promise<void>
}
```

**Benefits:**
- Automatic type inference from `Database` types
- Consistent error handling
- Single source of truth for CRUD operations

### Service Inheritance

```
BaseService<TableName>
    ├── EntryService extends BaseService<'entries'>
    ├── ClientService extends BaseService<'clients'>
    ├── PhaseService extends BaseService<'phases'>
    └── InvoiceService extends BaseService<'invoices'>

SettingsService (standalone - different table structure)
```

---

## Hooks Architecture

### Pattern: Service + React Query Wrapper

```typescript
export function useEntries(filters?: EntryFilters) {
  // 1. Memoize to prevent recreation on every render
  const supabase = useMemo(() => createSupabaseClient(), [])
  const entryService = useMemo(() => new EntryService(supabase), [supabase])
  const queryClient = useQueryClient()

  // 2. Query with proper key structure
  const { data: entries, isLoading, error } = useQuery({
    queryKey: [ENTRIES_KEY, filters],
    queryFn: () => entryService.getAllWithFilters(filters),
  })

  // 3. Mutations with auto-invalidation
  const createEntry = useMutation({
    mutationFn: (data: EntryInsert) => entryService.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ENTRIES_KEY] })
    },
  })

  // 4. Return data + mutations
  return { entries: entries || [], isLoading, error, createEntry, updateEntry, deleteEntry }
}
```

### Query Key Strategy

```typescript
// Constants
const ENTRIES_KEY = 'entries'
const CLIENTS_KEY = 'clients'
const PHASES_KEY = 'phases'
const INVOICES_KEY = 'invoices'
const SETTINGS_KEY = 'settings'

// Key patterns
['entries']                    // All entries
['entries', filters]           // Filtered entries
['entries', 'month']           // Dashboard optimization
['entries', 'unbilled', clientId]  // For billing

['clients']                    // All clients
['clients', id]                // Single client

['phases', clientId]           // Phases for client

['invoices']                   // All invoices (with filters in object)
['invoices', 'dashboard']       // Standalone financial data for dashboard/archive
['invoices', 'stats']          // Invoice statistics
['invoices', id]               // Single invoice

['settings', userId]           // User settings
```

### Invalidation Rules

| Mutation | Invalidates |
|----------|-------------|
| createEntry, createEntries | `['entries']` |
| create/update/deleteActivity | `['activities']` |
| updateEntry | `['entries']` |
| deleteEntry | `['entries']` |
| createClient | `['clients']` |
| updateClient | `['clients']` |
| deleteClient | `['clients']`, `['phases']` |
| createPhase | `['phases']` |
| updatePhase | `['phases']` |
| deletePhase | `['phases']` |
| createInvoice | `['invoices']`, `['entries']` |
| updateInvoiceStatus | `['invoices']`, `['entries']` |
| deleteInvoice | `['invoices']`, `['entries']` |

---

## Components

### Layout Components

**Header** (`components/layout/Header.tsx`)
- Fixed navigation bar
- Desktop/mobile responsive
- Active link highlighting
- Sign out functionality

**Dashboard Layout** (`app/(dashboard)/layout.tsx`)
- Wraps all protected pages
- Includes Header
- Responsive container

### Feature Components

#### Time Tracking

| Component | Purpose | Key Props |
|-----------|---------|-----------|
| `EntryComposer` | Create one or more entries for one client and day | `onSubmit` (must reject on failure) |
| `EntryLineRow` | One line: text, time or pieces, price and its source | `line`, `rates`, `onChange` |
| `ActivityPicker` | Most used activities and catalogue search | `activities`, `onPick`, `onCustom` |
| `ActivityForm` | Create/edit a price list activity | `activity?`, `onSubmit`, `onCancel` |
| `EditEntryDialog` | Edit existing entry | `entry`, `open`, `onSubmit` |
| `ClientForm` | Create/edit client | `client?`, `onSubmit`, `onCancel` |
| `PhaseForm` | Create/edit phase | `phase?`, `clientId`, `onSubmit` |
| `TimelineChart` | Line chart (hours over time) | `entries`, `grouping`, `metric` |
| `DistributionChart` | Pie chart (by client/phase) | `entries`, `groupBy` |

#### Billing

| Component | Purpose | Key Props |
|-----------|---------|-----------|
| `CreateInvoiceDialog` | Invoice creation modal | `open`, `preselectedEntries?` |
| `LinkedInvoiceForm` | Form for linked invoices | `preselectedEntries`, `onSubmit` |
| `StandaloneInvoiceForm` | Form for standalone invoices | `onSubmit` |
| `EntrySelector` | Checkbox list for entries | `entries`, `selectedIds`, `onToggle` |
| `InvoiceCard` | Invoice display card | `invoice` |
| `InvoiceFilters` | Filter UI | `filters`, `onFilterChange` |
| `InvoiceStats` | Stats cards | `stats` |
| `InvoiceStatusBadge` | Status badge | `status` |
| `BillingStatusBadge` | Billing status badge | `status` |

#### Reports

| Component | Purpose | Key Props |
|-----------|---------|-----------|
| `ReportEntrySelector` | Select rows from the filtered report | `entries`, `selectedIds`, selection callbacks |
| `ReportColumnDialog` | Choose columns for the current PDF export | `selectedColumnIds`, `onGenerate` |
| `ReportPdf` | Render the client-facing A4 landscape document | `entries`, `columns`, `stats`, report metadata |

---

## Data Flow Diagrams

### Creating Time Entry

```
┌──────────────┐     ┌─────────────────┐     ┌──────────────┐
│EntryComposer │ ──→ │ useEntries()    │ ──→ │ EntryService │
│              │     │ createEntries   │     │ .createMany()│
└──────────────┘     │ .mutateAsync()  │     └──────────────┘
       │             └─────────────────┘            │
       │                     │                      ↓
       │                     │             ┌──────────────┐
       │                     │             │  Supabase    │
       │                     │             │  INSERT      │
       │                     │             └──────────────┘
       │                     │                      │
       │                     ↓                      │
       │             ┌─────────────────┐            │
       │             │ onSuccess:      │ ←──────────┘
       │             │ invalidate      │
       │             │ ['entries']     │
       │             └─────────────────┘
       │                     │
       ↓                     ↓
┌──────────────┐     ┌─────────────────┐
│ toast.success│     │ UI re-renders   │
│              │     │ with new entry  │
└──────────────┘     └─────────────────┘
```

All lines are saved by one request, so either every line is stored or none. The line's id becomes the entry's id, so repeating a request whose response was lost cannot create duplicates. After a failure the form keeps the lines, and `entryDraft.ts` keeps them in the tab's `sessionStorage` for the same account, because an expired session removes the whole form. Saving or signing out clears the draft.

### Pricing an Entry

`features/time-tracking/lib/activityPricing.ts` decides the price and the form shows where it came from.

1. **Fixed-price activity:** price per piece × number of pieces. Time is optional and does not affect the amount.
2. **Everything else:** time × rate. The first rate that is set wins: manual → project → phase → client → activity → default from settings. A rate of 0 on a project, phase or client means "not set"; a manual 0 is a valid price.

**The past never changes.** The price is copied into the entry when it is saved. Later changes to the price list, client or settings affect only new entries. Archiving an activity hides it from selection and keeps its entries.

### Creating Invoice from Entries

```
┌─────────────────┐     ┌────────────────────┐
│ Entries Page    │     │ useEntrySelection  │
│ Select entries  │ ──→ │ selectedIds: Set   │
└─────────────────┘     └────────────────────┘
        │                        │
        ↓                        │
┌─────────────────┐              │
│ Click "Vytvořit │              │
│ fakturu"        │              │
└─────────────────┘              │
        │                        │
        ↓                        ↓
┌─────────────────────────────────────────┐
│ CreateInvoiceDialog                      │
│ preselectedEntries = entries.filter(...) │
└─────────────────────────────────────────┘
                    │
                    ↓
┌─────────────────────────────────────────┐
│ LinkedInvoiceForm                        │
│ - Auto-detect clientId from entries      │
│ - Show entries summary                   │
│ - Collect: grouping, text, dates, tax    │
└─────────────────────────────────────────┘
                    │
                    ↓ handleSubmit(handleFormSubmit)
┌─────────────────────────────────────────┐
│ useInvoices().createLinkedInvoice       │
│ .mutateAsync(input)                     │
└─────────────────────────────────────────┘
                    │
                    ↓
┌─────────────────────────────────────────┐
│ InvoiceService.createLinkedInvoice()    │
│ 1. Call create_linked_invoice RPC       │
│ 2. Database validates and locks entries │
│ 3. Header/items/entry state commit      │
│    together with a unique number        │
└─────────────────────────────────────────┘
                    │
                    ↓
┌─────────────────────────────────────────┐
│ onSuccess:                              │
│ - invalidateQueries(['invoices'])       │
│ - invalidateQueries(['entries'])        │
│ - clearSelection()                      │
│ - closeDialog()                         │
│ - toast.success()                       │
└─────────────────────────────────────────┘
```

### Creating a PDF Work Report

```
Reports filters → useEntries(filters) → select visible entry IDs
       ↓
ReportColumnDialog → choose temporary column IDs
       ↓
createReportExport(entries, entry IDs, column IDs)
       ↓ validate + calculate selected totals
ReportPdf → @react-pdf/renderer → browser PDF download
```

---

## Authentication

### Stack
- Supabase Auth (email/password)
- `@supabase/ssr` for cookie-based sessions
- Next.js Middleware for route protection

### Flow

```
1. User visits protected route
        ↓
2. middleware.ts intercepts
   ├── Refresh session token
   ├── Check if authenticated
   └── Redirect to /login if not
        ↓
3. AuthProvider listens to auth changes
   └── Updates Zustand store (user, loading)
        ↓
4. Protected components render
   └── Access user via useAuthStore()
```

### Key Files

| File | Purpose |
|------|---------|
| `middleware.ts` | Route protection, session refresh |
| `lib/supabase/client.ts` | Browser client factory |
| `lib/supabase/server.ts` | Server client factory |
| `lib/stores/authStore.ts` | Global auth state |
| `lib/hooks/useAuth.ts` | signIn, signUp, signOut |
| `components/providers/AuthProvider.tsx` | Auth state listener |

---

## State Management

### Zustand (Global Client State)

**AuthStore** (`lib/stores/authStore.ts`)
```typescript
interface AuthState {
  user: User | null
  loading: boolean
  setUser: (user: User | null) => void
  setLoading: (loading: boolean) => void
  signOut: () => void
}
```

### React Query (Server State)

**Configuration** (`components/providers/QueryProvider.tsx`)
```typescript
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,       // 1 minute
      refetchOnWindowFocus: true,
    },
  },
})
```

---

## Utilities

### Calculations (`lib/utils/calculations.ts`)
```typescript
calculateStats(entries: Entry[]): { totalHours, totalMinutes, totalAmount, entryCount }
getEntryAmount(entry): number                // Fixed price, or exact-minute time × rate
```

### Time/Date (`lib/utils/time.ts`)
```typescript
formatTime(minutes: number): string          // "5 h 30 min"
calculateDuration(start, end): number        // minutes
formatDate(date: string): string             // "dd.MM.yyyy"
getTodayDate(): string                       // ISO format
getWeekStart(): string                       // ISO format
getMonthStart(): string                      // ISO format
```

### Currency (`lib/utils/currency.ts`)
```typescript
formatCurrency(amount: number): string       // "1 234,56 Kč"
```

### Chart Data (`lib/utils/chart-data.ts`)
```typescript
prepareTimelineData(entries, grouping): ChartData[]
prepareDistributionData(entries, groupBy): ChartData[]
determineTimelineGrouping(dateRange): 'day' | 'week' | 'month'
```

---

## Routing

### Public Routes (no auth required)
- `/login` - Login page
- `/register` - Registration page

### Protected Routes (auth required)
- `/` - Dashboard (stats, quick add)
- `/entries` - All entries with filters
- `/clients` - Clients list
- `/clients/[id]` - Client detail with phases
- `/pricing` - Price list of activities
- `/invoices` - Invoices list with filters
- `/invoices/[id]` - Invoice detail
- `/reports` - Reports page
- `/settings` - User settings

---

## Debugging Guide

### Common Issues

#### 1. Data not updating after mutation
**Cause:** Query invalidation not working
**Solution:** Check `queryClient.invalidateQueries()` is called with correct key in `onSuccess`

#### 2. Relations not loading
**Cause:** Incorrect Supabase select syntax
**Solution:** Verify join syntax:
```typescript
.select('*, client:clients(id, name), phase:phases(id, name)')
```

#### 3. Form validation errors
**Cause:** Zod schema mismatch
**Solution:**
1. Check schema matches data shape
2. Verify `zodResolver(schema)` passed to `useForm`
3. Check error display: `{errors.fieldName?.message}`

#### 4. Preselected data not working in dialogs
**Cause:** Timing issues with props/state
**Solution:**
1. Props must be passed from parent correctly
2. Use `useMemo` with correct dependencies
3. May need `useEffect` to `setValue()` when props change
4. Consider bypassing form validation for preselected data

#### 5. Invoice creation fails with "select client" error
**Cause:** Client ID not being set properly
**Solution:**
1. Check `preselectedEntries` has `client_id` field
2. Verify `handleFormSubmit` takes the client from preselected entries and the shared schema permits an optional form client ID
3. Ensure all entries from same client

#### 6. Production login/data unavailable after Supabase email
**Cause:** Supabase project is paused or unavailable while Vercel still serves the static Next.js frontend
**Solution:**
1. Confirm `/login` loads from Vercel but Supabase Auth/PostgREST requests fail
2. Resume or restore the Supabase project in the Supabase dashboard
3. Verify Vercel environment variables still point to the active project
4. If restore is not possible, create a new Supabase project, run `supabase-setup.sql` plus migrations, update Vercel env vars, and redeploy

#### 7. Preventing Supabase free project pauses
**Cause:** Free Supabase projects can be paused after inactivity
**Solution:**
1. Prefer Supabase Pro for production apps because Pro projects are not paused
2. For free projects, enable `.github/workflows/supabase-keepalive.yml`
3. Add GitHub Actions secrets `SUPABASE_URL` and `SUPABASE_ANON_KEY`
4. Run the workflow manually once and confirm it succeeds

#### 8. Backing up Supabase production data
**Cause:** Work entries, clients, invoices, and Storage logo bytes need an independent recovery path beyond Supabase project restore
**Solution:**
1. Enable `.github/workflows/supabase-backup.yml`
2. Add GitHub Actions secrets `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `BACKUP_PASSPHRASE` (a new `sb_secret_...` key)
3. Run the workflow manually and confirm it uploads an encrypted artifact, decrypts it, restores into a disposable database created from `template0`, and checks that both security migrations preserve existing rows
4. For a hosted recovery, rehearse separately with the current Supabase restore guidance and verify a historical invoice logo; see `docs/BACKUPS.md`

#### 9. Turbopack rejects direct WOFF imports for React PDF
**Cause:** Turbopack does not treat direct `.woff` imports as JavaScript modules without a custom loader
**Solution:**
1. Keep the Czech Roboto font files sourced from the pinned `@fontsource/roboto` package
2. Let the `predev` and `prebuild` hooks run `scripts/prepare-report-fonts.mjs`
3. Register `/fonts/report-roboto-400.woff` and `/fonts/report-roboto-700.woff` in the React PDF document
4. Do not replace these same-origin URLs with a runtime CDN dependency

#### 10. Invoice creation or status changes leave inconsistent data
**Cause:** Browser-side multi-request writes can commit a header before items or allow two requests to claim the same entry.
**Solution:** Apply `supabase/migrations/20260928_secure_invoices.sql` and deploy the matching `InvoiceService` RPC calls together. The database locks selected entries, validates ownership, allocates monotonic numbers, and commits all invoice changes in one transaction. The migration refuses historical duplicate numbers; resolve those manually. A billed entry must be released by deleting its invoice before its financial details are edited.

#### 11. A PDF shows unexpected payment or supplier details
**Cause:** Older PDFs used fixed fallback details when Settings was empty.
**Solution:** Configure company name, address, IČO and bank account in Settings. PDF generation now stops with a message until the real details are present. An invoice's stored bank account takes precedence over the current setting.

#### 12. Logo upload is rejected or old logos are missing after restore
**Cause:** New uploads use a canonical `<user-id>/logo` path with bucket MIME/size limits; a database dump alone has no Storage bytes.
**Solution:** Apply `supabase/migrations/20260928_secure_logos.sql`, back up the Storage objects with the encrypted workflow, and restore using `scripts/logo-storage-archive.mjs`. The restore verifies checksums, temporarily adjusts the target bucket for legacy MIME types or larger files, resets its restrictions afterward, and rewrites logo URLs when the project host changes. If interrupted, inspect the target bucket limits before use.

#### 13. A short work entry or special numeric value distorts an invoice
**Cause:** Rounding fractional hours to two decimals in a line description can disagree with a price calculated from exact minutes. PostgreSQL `numeric` also accepts `NaN`, which passes a nonnegative check.
**Solution:** Linked invoice lines use fixed-price items calculated from exact minutes, with separate groups for different hourly rates. The invoice RPCs reject special numeric values with finite upper-bound checks before creating headers or items.

#### 14. A full Supabase dump conflicts with managed schemas during a restore rehearsal
**Cause:** An initialized test database already contains Supabase-managed objects such as `graphql`, which are also in the full database dump.
**Solution:** Create a disposable database from `template0` and restore with `pg_restore --no-owner --no-acl --exit-on-error`. The manual backup workflow follows this procedure and then checks row preservation after the security migrations. Never run a destructive full restore against production.

#### 15. Invoice descriptions or footer contain redundant details
**Cause:** The September 2026 linked-invoice RPC appended duration and rate text to stored descriptions, and the PDF footer repeated supplier IČO and bank account.
**Solution:** Apply `supabase/migrations/20261002_clean_invoice_descriptions.sql` after `20260928_secure_invoices.sql`. The RPC preserves original work/group descriptions and retains the existing exact-minute amounts, rate grouping, locking and ownership checks. Historical linked fixed-price descriptions are formatted by `features/billing/lib/invoiceItemDescription.ts` in the detail page and PDF; stored invoice rows remain unchanged. Standalone invoice descriptions are preserved. Supplier IČO and account appear only in the PDF supplier section.

#### 16. Custom invoice text or summary amounts fail validation
**Cause:** The frontend supports `group_by=custom` only with the matching invoice RPC; preselected entries previously bypassed field validation, and short entries need per-entry cent rounding before summation.
**Solution:** Apply `20261002_clean_invoice_descriptions.sql`. The form shows `Vlastní text (jedna položka)` with a required multiline description (1–1000 characters). Both selection flows use `linkedInvoiceSchema`. The RPC validates the text, creates one `ks` item totaling rounded entry amounts across rates, and bills all selected entries atomically. `calculateCustomInvoiceSubtotal` mirrors this cent rounding in the preview. Text is stored on the item and displayed unchanged in detail/PDF, except for trimming surrounding whitespace. Existing grouping choices keep their behavior.

#### 17. Standalone invoices do not appear in dashboard income
**Cause:** Dashboard cards and financial charts used only time entries, so standalone invoices had no source record in their calculations.
**Solution:** `useDashboardInvoices` loads paginated standalone financial fields under `['invoices', 'dashboard']`; all invoice mutations invalidate that key through the existing `['invoices']` prefix. `getDashboardFinancialRecords` combines entry value and non-cancelled standalone invoice `subtotal` by `issue_date`. Drafts are included in unbilled value, paid invoices in paid value, and all other active statuses in billed value. Linked invoices are excluded to prevent double counting. Summary cards, billing status, top clients, monthly revenue and archive amounts include this data; invoice-only years appear in the dashboard selector/archive. Hours, entry counts, filtered entry-list totals and hourly-rate statistics remain based on time entries. Invoice and archive query failures show an error and suppress incomplete financial amounts. The current weekly summary includes preceding December entries and standalone invoices when the first January week crosses a year boundary; annual charts remain scoped to the selected year. No database migration is needed.

#### 18. Saving an entry fails with an unknown `activity_id` or `fixed_price` column

**Cause:** The application was deployed before the database change.

**Solution:** Apply `supabase/migrations/20261224_add_activities.sql` first, then deploy. The previous application version keeps working on the migrated database until the first catalogue entry is saved (see `docs/BACKUPS.md`).

#### 18a. An invoice is refused because of VAT or its issue year

**Cause:** The supplier is not a VAT payer, and the invoice number follows the year of the issue date.

**Solution:** `supabase/migrations/20261224_invoice_year_and_no_vat.sql` refuses any non-zero `tax_rate` and any issue year before 2020 or after next year. An invoice dated 31 December and created in January continues the December series. If the supplier becomes a VAT payer, change the two RPCs, the forms and `InvoicePdf.tsx` together. The migration and the application can be released in either order.

#### 19. A Tailwind class has no effect in `features/`

**Cause:** `content` in `tailwind.config.ts` covers `pages`, `components` and `app` only. A class used solely in `features/` is not generated.

**Solution:** Use a class that already appears in the generated CSS, or an inline style. Adding `features/` to `content` also changes the look of existing screens, so check those first.

### Debug Techniques

1. **React Query DevTools** - Check query states, cache
2. **Console logging** - Add logs in hooks/services
3. **Network tab** - Verify Supabase requests/responses
4. **Supabase Dashboard** - Check RLS policies, data

### Performance Tips

1. **Memoize service instances** - Prevents recreation
2. **Use specific query keys** - Better cache invalidation
3. **Dashboard optimization** - Single query + client-side filtering
4. **Stale time balance** - 60s is good for most cases
