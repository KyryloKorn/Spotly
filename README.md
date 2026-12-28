# Spotly

Book a café table, a desk or a meeting room on a live floor plan and pay online.

Spotly is a portfolio project with one invented venue. It shows how to take payments with Stripe, how to use Supabase in depth, and how to build a booking system that cannot sell the same place twice.

> **Status:** works locally, there is no public demo yet. Only Stripe test keys are accepted, so no real money can move.

## What it does

**Customers**

- See a floor plan of the café and the coworking area, as an isometric drawing, a flat map or a list
- Filter by window, power outlet, quiet zone and group size
- Watch places become taken while the page is open
- Pay a deposit or the full price with Stripe Checkout
- Cancel a booking and get the money back when it is early enough
- Join a monthly membership with a discount and a longer booking window, and cancel it without help

**Administrators**

- Revenue by month, how full the venue is, visits of the day
- Search bookings and payments, mark arrivals and no-shows, cancel with a full refund
- Compare every payment with Stripe in one click, and see failed refunds in one list
- Change places, prices, opening hours, closed days and booking rules
- Read who changed what

## Stack

| Part | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript |
| Design | Tailwind CSS 4, floor plans drawn in SVG by the app itself |
| Database, sign-in, live updates | Supabase (Postgres 17) |
| Payments | Stripe Checkout, Billing, Customer Portal |
| Input checks | Zod |
| Charts | Recharts |
| Tests | Node's built-in test runner against a real local database |

## How it works

```mermaid
sequenceDiagram
    actor Customer
    participant App as Next.js server
    participant DB as Postgres
    participant Stripe
    Customer->>App: Pay for a place
    App->>DB: create_hold (checks rules and price)
    DB-->>App: booking "held"
    App->>Stripe: open a payment page
    App-->>Customer: go to Stripe
    Customer->>Stripe: pays
    Stripe->>App: signed webhook
    App->>DB: confirm_payment (checks booking and amount)
    DB-->>Customer: live message, the page refreshes
```

### The same place is never sold twice

Asking "is it free?" and saving afterwards is not safe, because two people can ask in the same second. Here the database itself refuses bookings that overlap:

```sql
constraint bookings_no_overlap
  exclude using gist (spot_id with =, period with &&)
  where (status in ('held', 'confirmed'))
```

A test sends 50 requests for one place at the same moment and expects exactly one booking.

### Only Stripe confirms a payment

The page a customer returns to proves nothing, because anyone can open its address. A booking becomes confirmed only after a message with a valid Stripe signature, or after the server itself has asked Stripe, and only for the right booking, amount and currency.

| What can go wrong | What happens |
|---|---|
| The same message arrives twice | The second one changes nothing |
| Messages arrive in the wrong order | For memberships, the current state is asked from Stripe |
| The server was down | "Check with Stripe" and a daily job find what was missed |
| The message is lost | The page after the payment asks Stripe itself, and so does the next person who wants the same place |
| Payment arrives after the place was released | Confirmed if the place is still free, otherwise refunded automatically |
| Customer cancels while paying | The payment page is closed first, and only then the place is released |
| Double click on "Pay" | One unpaid booking per person, one payment page |

### Refunds do not get lost

Cancelling a booking and requesting its refund is one step in the database. If Stripe cannot be reached, the refund stays open and is sent again later. An idempotency key prevents paying it twice, and failed refunds stay on the administrator's list until someone deals with them.

Money returned by hand on Stripe's own page is counted too, all of it or a part. Cancelling afterwards returns only the rest.

### Rules live in the database

- **Reading:** row level security decides which rows a person sees.
- **Changing:** nobody can write to a table directly, not even the server key. Every change goes through a function that does everything or nothing.
- **Prices:** the same function calculates the price on the screen and the price that is charged. The browser never sends a price.
- **Limits:** attempts to pay are counted per person and per internet address. The numbers are in `src/lib/rate-limit.ts`.
- **Live updates:** everyone can listen to the channel of the map, only the database can write to it.

## Run it locally

You need Node.js 24 or newer, Docker, a free [Stripe](https://stripe.com) account and the [Stripe CLI](https://docs.stripe.com/stripe-cli).

**1. Install and add your Stripe key**

```bash
npm ci
cp .env.example .env
```

Put a key that starts with `sk_test_` after `STRIPE_SECRET_KEY=` in `.env`. If the command `stripe` does not work in your terminal, also set `STRIPE_CLI` to the path of the program.

**2. Start the database and save its keys**

```bash
npm run db:start
npm run env:local
```

The first start downloads several Docker images. The demo venue is added automatically.

**3. Create the membership price in your Stripe sandbox**

```bash
npm run stripe:setup
```

**4. Pass messages from Stripe to your computer.** Keep this running in its own terminal:

```bash
npm run stripe:listen
```

**5. Start the site**

```bash
npm run dev
```

Open http://localhost:3000 and create an account. Emails are not really sent: the confirmation link is at http://localhost:54324. Pay with the test card `4242 4242 4242 4242`, any future date and any CVC.

To see the admin side, create a second account and give it the role. Administrators cannot book.

```bash
npm run make-admin -- you@example.com
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Site for development |
| `npm run build`, `npm start` | Production build |
| `npm test` | Fast tests, no database needed |
| `npm run test:db` | Database and payment tests |
| `npm run check:stripe` | Three months of a membership in the real Stripe sandbox, with a test clock |
| `npm run typecheck` | TypeScript |
| `npm run db:update` | Applies new migrations and keeps the data |
| `npm run db:reset` | **Deletes all local data** and builds the database again |
| `npm run db:types` | Generates TypeScript types from the database |
| `npm run db:stop` | Stops the database |

## Tests

There are 163 tests: 39 fast ones and 124 that run against a real Postgres. They cover prices, opening hours, the days when clocks change, access rules, double bookings, webhooks, refunds, memberships and the admin side. Stripe is replaced by a small local server, so no internet is needed.

`npm run test:db` starts a second, separate database, so it never touches the accounts and bookings you made by hand.

## Structure

```
src/app                    pages, server actions, webhook and daily job
src/components/booking     search, place cards and the flat map
src/components/booking/plan  isometric floor plan
src/components/admin       admin side
src/lib                    booking rules, payments, memberships, reports
supabase/migrations        tables, access rules and database functions
tests/db                   tests with a real database
scripts                    local setup and test runner
```

## Not included

One venue only. No emails after booking, no password recovery, no invoices or taxes, no handling of card disputes.
