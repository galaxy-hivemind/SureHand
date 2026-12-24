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

## Using the demo

1. Choose **Start a demo**. This makes a room with a 6-letter code.
2. Open the same room on another device with the QR code or the room code.
3. Tap a login card, then **Log in**. Every PIN is `1234`. Each browser tab can hold a different person.
4. The **Demo** menu moves the room to another demo date, resets it, prepares the walkthrough, or logs out.

All people, jobs, money and approvals are made-up sample data.

Rooms and their recordings are deleted after 48 hours.

### Hire a worker

The contractor types or says a job, checks the job card, and sees up to three workers with the reason for each. The chosen worker has 15 minutes to accept, then adds a before photo, does the work and adds an after photo. The customer says whether it works and the contractor releases the payment, which is only simulated. A photo check advises; it never moves money by itself. A complaint or photos that do not match put the job on hold.

### Learn a second trade

A worker whose quiet season is coming sees which trade to learn next and which skills are missing. After the lesson and quiz, they ask to join booked jobs with an experienced worker. The worker and the customer must both agree, and only skills marked "Practised" count.

### Approvals

Three supervisor accounts approve, edit or send back skill lists, lessons and safety checklists. Only the field assessor can mark a learner field-trained, and only then can the learner be offered jobs alone. The content is demo content; do not use it for real repairs.

### Add work

A worker records up to 30 seconds (or types, or adds photos) and gets a list of skills to tick or cross. Only ticked skills are saved. Voice notes and photos are sent to Gemini and are not kept by this app.

To stay inside the free tier:

- `gemini-3.5-flash-lite` is tried first, then `gemini-helium`, which can take about a minute on the free tier.
- The app stops at 200 and 20 calls a day, and 8 live reads for each demo room. Change the order and limits in `src/ai/settings.js`.
- When no live read is possible, a saved "Recorded result" is shown for the sample note. Anything else opens a list for adding skills by hand.

The same limits apply to reading a job and checking job photos. Before and after job photos are stored with the room and deleted with it. The sample photos are drawings.

Without a Gemini key, or with `AI_MODE=replay`, nothing is sent to Google. `AI_MODE=record`, on your own computer, saves each live reply to `data/ai-recordings/`.

The server signs logins with a random key that it creates and keeps in the database. To choose your own, set `SESSION_SECRET`.

## Check a new deployment

- [ ] `/health.html` shows: database **postgres, reachable**; Gemini key **set**, with both models **available**; clean-up secret **set**; region **sin1**.
- [ ] Start a demo, log in on a laptop and a phone, and change the demo date on one. The other follows within a few seconds.
- [ ] Use **Microphone test** on the start page: record on the phone, save, and play it on the laptop.
- [ ] In **Demo**, choose **Prepare the walkthrough**, then take one job from posting to payment.
