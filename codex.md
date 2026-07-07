# DirBot - Working Context

## Product

DirBot is a WhatsApp-first SaaS for small residential buildings in Israel, initially focused on Jerusalem and `vaad bayit` management.

Target users:
- `super_admin`: platform owner/operator
- `admin`: building manager / rosh vaad
- `resident`: building resident, WhatsApp-first

## Core V1 Decisions

### Roles and Access

- `super_admin` has global access.
- `super_admin` can create `admin` and other `super_admin` users.
- `admin` only accesses their own buildings.
- `resident` has no private dashboard access in V1.

### Authentication

- Admin and super admin login with `email + password`.
- Residents are identified by `phone`.
- Use `access token + refresh token`.
- Preferred auth routes:
  - `POST /api/auth/create-user`
  - `POST /api/auth/login`
  - `GET /api/auth/me`
  - `POST /api/auth/refresh`
  - `POST /api/auth/logout`

### Buildings

Each building has exactly one admin.
One admin can manage multiple buildings.

Required building fields:
- `name`
- `address`
- `city`
- `unitCount`
- `defaultLanguage`
- `monthlyFeeDefault`
- `billingDayOfMonth`
- `adminId`

Rules:
- `defaultLanguage` defaults to `he`
- `billingDayOfMonth` must be between `1` and `28`
- Payments are always in shekels
- No `country` or `currency` field in V1

### Users

User model fields:
- `fullName`
- `email`
- `passwordHash`
- `role`
- `language`
- `buildingIds`
- `isActive`
- `phone`
- `lastLoginAt`

### Residents

Required resident fields:
- `fullName`
- `phone`
- `buildingId`
- `apartmentNumber`
- `language`
- `status`

Optional resident fields:
- `email`
- `notes`
- `stripeCustomerId`

Rules:
- `status` defaults to `active`
- `phone` is stored in international format
- supported languages are only `he`, `fr`, `en`

### Payments

Required payment fields:
- `buildingId`
- `residentId`
- `amount`
- `status`
- `billingMonth`
- `description`

Technical payment fields:
- `paymentMethod`
- `stripePaymentIntentId`
- `stripeClientSecret`
- `idempotencyKey`
- `paidAt`
- `failureReason`

Payment statuses:
- `pending`
- `requires_action`
- `succeeded`
- `failed`
- `canceled`

Active payment methods in V1:
- `card`
- `apple_pay`
- `google_pay`

Future-ready but not active yet:
- `auto_monthly`

Rules:
- `stripeCustomerId` lives mainly on `Resident`
- only one payment per `buildingId + residentId + billingMonth`

### Monthly Automatic Billing

V1 includes monthly automatic payment creation.

Rules:
- generation day comes from each building's `billingDayOfMonth`
- only `active` residents are eligible
- if a payment already exists for the same `buildingId + residentId + billingMonth`, do not create another one

### Tickets

Ticket default types:
- `plumbing`
- `cleaning`
- `electricity`
- `elevator`
- `other`

Ticket statuses:
- `open`
- `in_progress`
- `resolved`
- `closed`

Ticket priorities:
- `low`
- `medium`
- `high`
- `urgent`

Ticket fields:
- `buildingId`
- `title`
- `description`
- `type`
- `priority`
- `status`
- `residentId` optional
- `createdByUserId` optional
- `assignedTo` optional
- `resolvedAt` optional

Residents create tickets through WhatsApp only in V1.

### WhatsApp Bot

Bot behavior in V1:
- send a menu as soon as a resident sends a message
- guided menu flow, not full free text
- support:
  - pending payments
  - payment link
  - create ticket
  - help

If the bot cannot handle the request:
- transfer the conversation to the building admin
- each building has one responsible admin for WhatsApp transfer
- the admin replies from their personal WhatsApp
- the resident still talks to the bot number

### Languages

- System default language is Hebrew.
- Building default language is Hebrew.
- User and resident personal language is chosen from:
  - `he`
  - `fr`
  - `en`
- System templates are translated.
- Free-form messages are not auto-translated in V1.

## Backend Stack

- Node.js
- Express
- TypeScript
- MongoDB Atlas with Mongoose
- JWT
- bcrypt
- Zod
- Stripe
- Green API
- Axios
- CORS
- dotenv

## Route Security

Public routes only:
- `/health`
- `/api/payments/webhook`
- `/api/whatsapp/webhook`

All other business routes must be protected.

Required route groups:
- `/api/buildings`
- `/api/residents`
- `/api/payments`
- `/api/tickets`

Authorization rules:
- `super_admin` sees everything
- `admin` is restricted to their own buildings
- enforce building-level authorization everywhere

## Delivery Structure

Expected server structure:
- `src/models`
- `src/routes`
- `src/services`
- `src/middleware`
- `src/types`

## Working Rules

- Keep code production-oriented and strict TypeScript.
- Prefer security and clarity over shortcuts.
- Avoid `any` unless absolutely necessary and justified.
- Use `zod` for POST and PATCH validation.
- Use `bcrypt` for password hashing.
- Use `express.raw({ type: 'application/json' })` only on `/api/payments/webhook`.
- Keep Stripe webhook handling idempotent.
- Keep WhatsApp provider integration abstract enough to replace Green API later.

## Recommended Workflow

Best setup for this project:

1. Keep this `codex.md` as the source of truth for product and backend decisions.
2. Build the project inside VS Code for file navigation, TypeScript feedback, and Git comfort.
3. Use Codex in agent mode for implementation tasks, refactors, route generation, model design, and review.
4. Use the terminal in VS Code for local runs, manual checks, and debugging if needed.

Recommended collaboration split:
- VS Code: reading, browsing, local edits if you want hands-on control
- Codex agent: generating architecture, writing routes/models/services, tightening validation and auth
- Shared rule: update `codex.md` whenever a product decision changes

## Next Build Step

Create the backend files and scaffold:
- `package.json`
- `tsconfig.json`
- `.env.example`
- `src/index.ts`
- all requested models, routes, middleware, types, and WhatsApp service
