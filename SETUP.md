# MARGIN setup (one time, about 20 minutes)

Four parts: protect the content, put the app online (GitHub Pages), add the sync table to your existing FORGE Supabase project, connect phone and PC.

The code repo is public, which is fine: it holds **no course content and no data**. Packs live in `C:\Projects Private\Written Exam\_packs\`, on your devices and in your own Supabase rows. Two guards keep it that way: `.gitignore` ignores every `*.pack.json` except the demo, and a pre-commit hook refuses any commit that contains 8 words in a row from a pack.

## 1. Turn on the leak guard

Run these once in PowerShell. The first tells the hook where the packs are; it applies to terminals you open afterwards.

```powershell
setx MARGIN_PACKS_DIR "C:\Projects Private\Written Exam\_packs"
```

Close the terminal, open a new one, then:

```powershell
cd "C:\Projects Work\iu_exam_app\app"
git init -b main
git config core.hooksPath .githooks
npm test
```

`npm test` should end with `fail 0`.

## 2. Put the app online (GitHub Pages)

Run these yourself (GitHub login opens in the browser):

```powershell
cd "C:\Projects Work\iu_exam_app\app"
git add -A
git commit -m "MARGIN v1"
gh repo create margin --public --source . --push
gh api -X POST repos/katarixonaga/margin/pages -f build_type=workflow
gh workflow run pages.yml -R katarixonaga/margin --ref main
```

If the commit is refused with "leakcheck", read the lines it prints: they name the file and the matching text. Nothing was committed.

After 1 to 2 minutes the app is live at **https://katarixonaga.github.io/margin/**. The workflow runs the tests first and only deploys when they pass.

## 3. Add the sync table (your FORGE Supabase project)

MARGIN shares the Supabase project you already use for FORGE. It gets its own table, so the two apps never touch each other's rows.

1. Open https://supabase.com, open the **forge** project.
2. **SQL Editor** → **New query** → paste the whole file `supabase/schema.sql` → **Run**. You should see "Success. No rows returned".
3. **Authentication → URL Configuration → Redirect URLs** → **Add URL**: `https://katarixonaga.github.io/margin/**`, and a second one, `http://localhost:4300/**`, for local use. Leave the Site URL as it is (FORGE's).
4. **Project Settings → API Keys**: copy the **Project URL** and the **Publishable key**, the same two values FORGE uses.

If you turned off "Allow new users to sign up" for FORGE, nothing changes: you sign in with the same email and account.

## 4. Connect your devices

On the PC, then on the phone (Samsung Internet or Chrome), open https://katarixonaga.github.io/margin/. The first welcome screen has a **Sync phone and PC** card. Later you find the same card under **More → Cloud sync**.

1. Tap **Use the connection from FORGE**. That button only shows in a browser where FORGE is already connected. Otherwise paste the Project URL and the Publishable key (the same two values as FORGE) and tap **Save connection**.
2. Enter your email → **Email me a sign-in link**. FORGE's sign-in is not reused: each app signs in on its own, once per device.
3. Open the link **on the same device, in the same browser**. On the phone, if the mail app opens a different browser: long-press the link, copy it, paste it into the browser where MARGIN runs.
4. On the second device your packs and plan come over by themselves, and the app goes straight to Today.
5. On the phone: browser menu → **Add to Home screen**. MARGIN then opens full-screen like an app.

## 5. Import the packs and plan

1. **Welcome step 1** (or **More → Packs**): choose the files from `C:\Projects Private\Written Exam\_packs\<course>\out\`. Each file is checked before anything is saved.
2. **Step 2**: deadline and order. Set each target exam date. You can change them any time under **More → Change course order and dates**.
3. **Step 3**: minutes per weekday. The line below shows capacity, need and margin as you type.
4. **Step 4**: hard mode, your start sentence, and **Add the blocks to my calendar**. Open the downloaded `study-blocks.ics` on the phone to add a reminder for every planned block to Samsung Calendar.
5. **Step 5**: **Start the first 10 minutes now**.

Once a real pack is in, delete the demo course under **More → Packs** (bin icon).

## Good to know

- **Online tests come first.** The course screen has **Online tests passed**. Booking in the exam portal is only possible after that, so MARGIN only lets you tick **Booked** once the tests are ticked.
- **Pause rule.** Free Supabase projects pause after 7 days without activity. FORGE and MARGIN both keep it awake. If it ever pauses: dashboard → **Restore project**.
- **Backups.** Once a month: **More → Backup (.json)**, saved to OneDrive. Tick **Include packs** if you want the content in the same file.
- **Offline.** Everything works offline. Answers sync when the connection is back.
- **Updating a pack.** Import the new file. A higher `packVersion` upgrades in place and keeps your progress on unchanged items.

## Local development

```powershell
cd "C:\Projects Work\iu_exam_app\app"
node serve.mjs
```

```powershell
npm test
```

```powershell
node tools/validate-pack.mjs "C:\Projects Private\Written Exam\_packs\<course>\out\<course>.pack.json" --deep
```

The first serves the app at http://localhost:4300. The second runs the unit tests. The third checks a pack (replace both `<course>` with the course folder name) against every rule in PACK_FORMAT.md.

After changing any file in `js/` or `styles.css`, raise `?v=N` in `index.html` and `CACHE` in `sw.js` together, so phones pick up the new version.
