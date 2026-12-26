# KALYA — Frontend

Next.js responsive web app for the KALYA dating platform. Four primary destinations: Connect, Chats, AI, Profile.

## Structure

```
frontend/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── layout.tsx          # Root layout + providers
│   │   ├── page.tsx            # Landing (PUB-01)
│   │   ├── globals.css         # Design tokens as CSS vars
│   │   ├── signup/             # AUTH-01
│   │   ├── login/              # AUTH-02
│   │   ├── connect/            # DASH-01 / DISC-01 (Phase 3)
│   │   ├── chats/              # CHAT-01 (Phase 4)
│   │   ├── ai/                 # AI-01 (Phase 5)
│   │   └── profile/            # Profile (Phase 2)
│   ├── components/
│   │   ├── layout/
│   │   │   └── AppShell.tsx    # Nav (top desktop / bottom mobile)
│   │   ├── providers/
│   │   │   └── ThemeProvider.tsx
│   │   └── errors/
│   │       └── ErrorBoundary.tsx
│   └── lib/
│       ├── design-tokens.ts    # Shared brand tokens
│       └── supabase.ts         # Supabase client
├── .env.example
├── package.json
├── next.config.js
└── tsconfig.json
```

## Tech Stack

- **Framework:** Next.js 14 (App Router)
- **Language:** TypeScript
- **Styling:** CSS variables (design tokens from PRD §3)
- **Auth:** Supabase Auth
- **Deployment:** Vercel

## Design Tokens (PRD §3)

- **Light:** Editorial Ivory (`#FBF5F1`) & Burgundy (`#6A2035`)
- **Dark:** Dusk Rose (`#EAA8B6`) & Deep Wine (`#2C0F1D`)
- **Typography:** Playfair Display (headlines), Inter/Poppins (UI)
- **Breakpoints:** compact <600, medium 600-1023, expanded 1024-1599, large ≥1600
- **CTA:** 48-52px high, 14-18px radius
- **Accessibility:** 44×44px touch targets, reduced-motion support, focus rings

## Setup

1. Copy `.env.example` → `.env.local` and fill in values.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start dev server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon key |
| `NEXT_PUBLIC_API_URL` | Backend API base URL |

## Responsive Behavior

- **Mobile web:** Single column, bottom nav, full-screen chat, bottom sheets.
- **Tablet web:** Two-column discovery, split chat list/detail in landscape.
- **Desktop web:** Max width 1280, 12-column grid, top navigation, chat sidebar.
- **TV web:** Remote-focus layout, large labels, overscan-safe margins.

## Phases

- **Phase 1 (now):** Landing, auth screens (static), responsive shell, theme toggle, error boundaries.
- **Phase 2:** Full auth flow, profile setup, adult gate.
- **Phase 3:** Discovery cards, connection requests.
- **Phase 4:** Realtime chat UI.
- **Phase 5:** AI assistant UI.
- **Phase 6:** Billing UI.
- **Phase 7:** Native apps (React Native/Expo).
