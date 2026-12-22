# EOS Operations Portal

A Next.js command portal for EOS mission planning, operator accounts, mission assessments, rank progression and private command records. SQLite persists records on the server; passwords are salted and hashed, and authenticated sessions use signed HTTP-only cookies.

## Run locally

1. Install Node.js 20.9 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Set `EOS_SESSION_SECRET` to a random secret of at least 32 characters. For example, generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
5. To create the administrator automatically on first startup, set `EOS_ADMIN_USERNAME`, `EOS_ADMIN_NAME` and `EOS_ADMIN_PASSWORD` in `.env.local`. The password must be at least 12 characters. If those values are omitted, the first-run setup screen creates the initial administrator.
6. Start the portal with `npm run dev`, then open the local address printed by Next.js.

Production builds can be checked with `npm run typecheck` and `npm run build`, then served with `npm start`. The SQLite file is stored at `data/eos.sqlite` by default; `EOS_DATABASE_FILE` can select another filename within `data`. Back up this file regularly.

## EOS rules represented

- Mission assessments award up to 10 points each for Combat, Support, Communication and Swimming.
- ROA, JOA, OC, OLC, OS, OSS and OMW progression uses the supplied thresholds. OWO requires majority approval from current High Ranks. Administrators can record the handpicked LT appointment; LT is not automatically earned from points.
- Admins create and update missions, register operator accounts, record scores and manage blacklist entries. Blacklist data is returned only to an authenticated administrator.
- The account named by `EOS_ADMIN_USERNAME` is the protected owner. The owner can create delegated admin accounts and grant Lore, score, mission, operator, restricted-record or rank-appointment permissions.
- Lore pages support downloadable image, video and text attachments up to 750 MB each. Attachment files are stored in `data/lore-attachments`; back up that directory with the SQLite database.
- Operators can see the leaderboard and their own assessment history. Current High Ranks can review OWO candidates and cast one approval vote each.
- The public landing page shows EOS information, rank rules, operator totals and mission briefings. Individual assessment histories and blacklist records remain behind sign-in.

## Deployment notes

Keep `.env.local` and the SQLite database private. Use HTTPS in production, a strong unique session secret, a persistent writable disk, and infrastructure-level rate limiting for sign-in requests. SQLite is intended for a single application instance with persistent local storage; use a managed database when deploying multiple instances. The seeded Iron Veil mission is illustrative and can be edited or removed by an administrator.
