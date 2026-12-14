# LimeTrace Ops — Quicklime Traceability & Dual-View QR / Barcode Platform

A full-stack Next.js (TypeScript) platform combining **Quicklime manufacturing, Lab QC, Customer PO, and Truck Dispatch operations** with **role-aware QR Code + Code 128 1D Barcode scanning**:

- **Outsiders / Customers (`/q/<token>`):** Normal phone camera scans render a verified customer pass, stealth showcase visual (`image_only`), image + card, or website redirect—strictly hiding internal plant fields (kiln, shift, screen, operator, QC inspector, yard location, FIFO alerts, PO, truck, weighbridge, and transfers).
- **Internal Team (`/scanner` & Operations Hubs):** Staff scanning either the QR code or Code 128 barcode (`00001`–`Z9999`) via camera, image upload, or USB scanner unlock full traceability across **Simple Mode** (5 core hubs) or **Full ERP Mode**.

## Deploying to Supabase + Vercel

1. **Configure Supabase Environment Variables**
   Copy variables from [`.env.example`](.env.example) into `.env` (for pushing schema locally) and your **Vercel Project Settings → Environment Variables**:
   - `DATABASE_URL` (Supabase Transaction Pooler URI with `?pgbouncer=true&connection_limit=1`)
   - `DIRECT_URL` (Supabase Direct PostgreSQL URI for schema push)
   - `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` (persists public images & QC/dispatch attachments in private Supabase Storage buckets `public-images` and `attachments`)
   - `AUTH_SECRET` (strong random secret — required in production)
   - `APP_PUBLIC_URL` (`https://your-app.vercel.app` so printed QR codes encode your HTTPS production domain)
   - `SEED_ADMIN_EMAIL` & `SEED_ADMIN_PASSWORD` (bootstraps your real admin account cleanly without weak demo passwords)

2. **Push Prisma Schema to Supabase**
   ```bash
   npm install
   npx prisma generate
   npx prisma db push
   ```

3. **Deploy on Vercel**
   - `postinstall` automatically runs `prisma generate` (`binaryTargets = ["native", "rhel-openssl-3.0.x"]` in `prisma/schema.prisma`).
   - Demo quick-fill buttons on `/login` and weak demo passwords in `seed.ts` are disabled automatically in production (`NODE_ENV === "production"`).

## Key Workspaces & Routes

- `/dashboard` — Period throughput KPIs, 45-day FIFO shelf-life analytics, and Customer PO progress.
- `/barcodes` — **QR & Barcode Studio**: create dual stickers (`00001`–`Z9999`), upload showcase images, configure global or bulk outsider QR views, and inspect side-by-side previews.
- `/packing`, `/quality`, `/opening-stock` — Production batch entry, Lab CaO QC approval with certificate uploads, and pre-go-live stock migration.
- `/orders`, `/dispatch-plan`, `/dispatch`, `/dispatch-qc`, `/invoices`, `/returns` — Commercial POs, dispatch planning, FIFO truck loading, weighbridge checks, gate QC, invoices, and returns.
- `/stock`, `/transfer`, `/lots`, `/settings`, `/scanner`, `/logs` — Live inventory aging, yard transfers, lot depletion, master configuration, optical dual scanner (`@zxing/browser`), and audit logs.
