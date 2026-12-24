# SureHand (demo)

A free demo web app for phone and laptop.

**Demo only.** Never enter real names, faces, addresses or phone numbers.

## Run it on this computer

No accounts or keys are needed. Data is kept in `.data/`.

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:3000>. Run the tests with:

```bash
npm test
```

## Put it online

You do these once. All the plans used here are free.

### 1. GitHub

Push the code to a GitHub repository:

```bash
git push -u origin main
```

### 2. Vercel

1. Sign in at <https://vercel.com> with GitHub and stay on the **Hobby** plan.
2. **Add New → Project**, import the repository, keep the default build settings, and deploy. The first deploy will say the database is not set up. That is expected.

### 3. Database (Neon)

1. Open <https://vercel.com/marketplace/neon> and click **Install**.
2. Choose region **Singapore**, turn **Auth** off, and pick the **Free** plan.
3. On the confirmation step keep **Credential Types** as **Long-lived secrets** (the default). The app does not support the token option.
4. Connect the database to your Vercel project. This adds `DATABASE_URL` for you.

### 4. Gemini key

1. Create a key at <https://aistudio.google.com/apikey>. **Do not turn on billing.**
2. In AI Studio, note the daily limits for `gemini-helium` and `gemini-3.5-flash-lite`.

### 5. Settings

In the Vercel project, under **Settings → Environment Variables**, add the two below. Type them into Vercel yourself and do not paste them into a chat.

| Name | Value |
|---|---|
| `GEMINI_API_KEY` | The key from step 4 |
| `CRON_SECRET` | A long random text, such as the output of the command below |

```bash
openssl rand -hex 32
```

Then redeploy (**Deployments → ⋯ → Redeploy**). For local use, you can also copy `.env.example` to `.env` and add the Gemini key there.

## Check that step 1 is done

On your deployed address:

- [ ] `/health.html` shows: database **postgres, reachable**; Gemini key **set**, with both models **available**; clean-up secret **set**; region **sin1**.
- [ ] Start a demo on the laptop, scan the QR code with the phone, and tap the sync test. The other screen updates within a few seconds.
- [ ] Record on the phone, save, and play it on the laptop. Then try the other way round.
- [ ] Redeploy, open the same room code again, and check the recording is still there.

Rooms and their recordings are deleted after 48 hours.
