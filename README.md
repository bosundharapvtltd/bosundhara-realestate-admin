This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Admin Bootstrap

This panel includes an env-driven bootstrap script that creates or updates the authorized admin in Supabase Auth and the `users` table.

1. Set these values in `.env.local`:
	- `ADMIN_EMAIL`
	- `ADMIN_PASSWORD`
	- `ADMIN_FULL_NAME` (optional)
	- `NEXT_PUBLIC_SUPABASE_URL`
	- `NEXT_PUBLIC_MAIN_SITE_URL` (main website base URL used by Visit actions)
	- `SUPABASE_SERVICE_ROLE_KEY`
2. Run:

```bash
npm run admin:bootstrap
```

## Production Environment Variables

Set these in your admin deployment environment (for example, Vercel Project Settings -> Environment Variables):

- `NEXT_PUBLIC_MAIN_SITE_URL=https://your-main-site-domain.com`

Without this variable, Visit actions in the admin panel fall back to `http://localhost:3000`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
