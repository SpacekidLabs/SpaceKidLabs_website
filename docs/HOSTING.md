# Hosting: Cloudflare

spacekidlabs.com runs on **Cloudflare Workers** (free plan): Cloudflare serves the pre-rendered site from `dist/`,
and a small Worker (`worker/index.ts`) handles the contact form, the dashboard and 404s. DNS and email forwarding for the domain are on
Cloudflare too. The domain itself is registered at **GoDaddy**.

Moved from Netlify in November 2026, because Netlify's free plan allows only about 20 production deploys a month
(300 credits, 15 per deploy). Cloudflare's free plan has no deploy limit that this site gets near: Workers Builds
allows 3,000 build minutes a month and a build takes about a minute.

## How a deploy works

Every push to `main` deploys automatically (Cloudflare **Workers Builds**, connected to this GitHub repo; Worker name
`spacekidlabs`, also at https://spacekidlabs.spacekid700.workers.dev):

1. Cloudflare runs `npm run build:site`: fetches the latest DATABEND release and the latest release of Granular Drums,
   Squigs, BIRD and GENDY (`scripts/fetch-tool-releases.ts`), builds with Vite, pre-renders every
   page and writes `sitemap.xml`, `robots.txt` and `rss.xml` into `dist/`.
2. Then `npx wrangler deploy`, which uploads `dist/` and the Worker using `wrangler.jsonc`.

Pushes to other branches build a preview version with its own `*.workers.dev` address and don't touch the live site.

See builds and logs in the Cloudflare dashboard: **Workers & Pages → spacekidlabs → Deployments**. Roll back from
the same page (**⋯ → Rollback**).

To deploy by hand from your Mac instead: `npx wrangler login` once, then `npm run deploy`.

## What's where

| File | What it does |
| --- | --- |
| `wrangler.jsonc` | Worker name, static files, 404 handling, email binding, custom domain |
| `worker/index.ts` | The Worker: `POST /api/contact` emails the message, `/api/dev/*` is the dev dashboard (`worker/dev.ts`). Every other URL with a file is served without the Worker; URLs with no file get their 404 from it |
| `public/_headers` | Cache rules (copied into `dist/`): built JS/CSS for a year, audio and favicons for a week, RSS content type |
| `public/_redirects` | Moved pages (`/download` → `/tools/databend`, `/waveset-quantizer` → `/tools/waveset-quantizer`), as 301s. Add a line when a page moves, and a `<Navigate>` route in `src/App.tsx` for links inside the app |
| `scripts/prerender.ts` | Writes `dist/<page>.html` for each page, and `dist/404.html` (the empty app) for everything else |

How URLs are served (`assets` in `wrangler.jsonc`):

- `/tools/databend` serves `dist/tools/databend.html`, `/archive/wavesets` serves `dist/archive/wavesets.html`.
- Any other URL gets `dist/404.html` with a real **404** status, from the Worker (`notFound` in `worker/index.ts`). The
  React app then shows the 404 page. `/dev` has no file either: it gets the same page with a 200 status (and `noindex`), so it doesn't show up as a 404 in Traffic. These visits, bots included, count toward the free
  plan's 100,000 Worker requests a day; real pages and files don't.
- A missing file under `/assets/` gets a plain 404 with `Cache-Control: no-store`. Cloudflare's own 404
  (`not_found_handling: "404-page"`) carried the one-year `immutable` header from `_headers`, so a browser that asked
  for a new file during a deploy kept the 404, and a blank page, for a year. Now reloading the page fixes it. Keep
  `not_found_handling` at `"none"`, and check with `curl -I https://spacekidlabs.com/assets/nope.js`.
- `/api/*` goes to the Worker.

## Contact form

The form (`src/components/ContactForm.tsx`) posts to `/api/contact`. The Worker checks the fields, drops
submissions that fill in the hidden honeypot field, **keeps a copy** in the D1 database for the /dev Messages tab
(table `messages`, deleted after 12 months, as `/privacy` says; `KEEP_DAYS` in `worker/messages.ts`), and emails
the message through **Cloudflare Email Routing**. Saving comes first: if the email then fails, the visitor still
sees "sent" and the message waits in /dev.

Email details:

- **From:** `contact-form@spacekidlabs.com` (`CONTACT_FROM` in `wrangler.jsonc`)
- **To:** the `CONTACT_TO` secret. It's kept in Cloudflare, not in this repo, and must be a **verified destination
  address** in Email Routing.
- **Reply-To:** the visitor's address, so replying to the email answers them.

To change where messages go:

1. Cloudflare dashboard → **spacekidlabs.com → Email → Email Routing → Destination addresses**: add the new address
   and click the link in the verification email.
2. **Workers & Pages → spacekidlabs → Settings → Variables and Secrets**: edit `CONTACT_TO`.

If both saving and sending fail, the form shows an error with the email address as a fallback. Worker logs:
**Workers & Pages → spacekidlabs → Logs**.

## Dev dashboard (/dev)

**spacekidlabs.com/dev** (linked only as a small **DEV** in the footer, and in the top bar on the local dev server) is a password-protected dashboard for all
your GitHub projects, and for adding sketches, samples and archive posts to the website, from any browser, including
a phone. The open tab and project are in the address (e.g. `/dev#projects/xen`, `/dev#issues/data-bend`), so the back
button and bookmarks work.

How it works: the browser converts audio to MP3 and works out the duration and waveform itself, then sends it to the
Worker (`worker/dev.ts`). The Worker commits the change to `main` on GitHub through the GitHub API, and that push
deploys the site like any other, so a new item is live about 2 minutes after saving. Every save is a normal commit
("Added from the /dev dashboard"), so anything can be undone with `git revert`.

| Group | Tab | What it does |
| --- | --- | --- |
| Lab | Launchpad | the first screen: a capture box (type and press Enter, paste a link or screenshot, drop audio or any file, record a voice memo) and the **private idea inbox**. Each idea can become a GitHub issue, a sketch (a demo with the audio if it has an MP3) or an archive post (opens the Archive tab filled in), or go in the bin. Press **N** on any tab to jump to the box. Above it: the latest **weekly review** Claude wrote (folded). Under the box: **Today**, 1–3 open issues picked
for today ("now" first, then small ones, then the ones waiting longest; "later" left out; one per project where
possible), with **Done** (closes it) and **Not today** (left out until midnight, on every device). On weekday mornings **Suggested for today** waits above it: Claude's 1–3 issues, to accept, swap or turn down; accepted ones replace the automatic pick for the day. Then **Drafts**, everything saved but not on the site yet (what Claude adds lands there), to preview and publish. Ideas have **tags** (what kind of idea: sound, plugin, post…; set them under the pencil, click one to filter the inbox) and can be **merged** (the merge button: the text goes under the other idea's, with its files and tags). Above it: your **streak** and nudges; below it: a year **heatmap** of what you shipped (see Momentum below). Ideas are stored in Cloudflare D1, not in the repo (see below). **List / Board** switch on the inbox: Board groups the ideas by project (Unsorted first, then the project with the most ideas); drag a card to another column, or use its project picker, to move it; click its text to open it in the list. Claude's inbox triage proposes a project for every idea. Ideas show the **issues made from them** with their state (open, done, or struck out when not planned); in the Issues tab those issues get a lightbulb, and opening one shows the idea it came from. An issue made from an idea ends with a "From an idea in the /dev inbox" line. **Phone capture** (folded, under the inbox): make the key for an iOS Shortcut that posts to `POST /api/capture` with `Authorization: Bearer <key>` (Share → SpacekidLabs sends what you share; run on its own, it opens a menu: dictate in English or Hebrew, record sound, choose or take a photo, choose a file), with the Shortcut to download (`public/shortcuts/SpacekidLabs.shortcut`, signed, no key inside: it asks for the key on import) and the setup steps. Dictation uses Apple's Dictate Text, since Transcribe Audio has no language setting and refuses the phone's locale. Only the key's SHA-256 is stored, and a new key replaces the old one (`worker/capture.ts`, `worker/keys.ts`). **Phone Today** (folded, under it): a second key and Shortcut (`public/shortcuts/SpacekidLabs-Today.shortcut`) for `/api/today`: the streak and today's issues on the iPhone, each with **Done** (closes it on GitHub) or **Not today**. Its key can only read that list and mark the issues in it (`worker/today.ts`) |
| Lab | Ship | **Tell people:** every public ship (sketch, samples, post, release) gets a promo checklist of your channels by itself; tick each one off, or mark "No promo needed". **Releases:** every repository with releases, its latest version, days since, and downloads per release and per file; open one for a changelog draft (issues closed as done and pull requests merged since the last release) to copy, or to open GitHub's new-release page with the next version and the notes filled in (`worker/ship.ts`) |
| Lab | YouTube | the SpaceKidLabs channel (see YouTube below): numbers, every video (private and scheduled ones too), upload (always private), edit text and thumbnail, publish or schedule, link a video to what it shows, put it on a tool page, and save comments as ideas or issues (`worker/youtube.ts`) |
| Lab | Instagram | the @spacekidlabs account (see Instagram below): the token's state, followers and 28-day numbers, every post with its numbers, link a post to what it shows, and save comments as ideas or issues (`worker/instagram.ts`) |
| Lab | Messages | contact form messages, oldest unanswered first: **Reply** opens your mail app with the message quoted, then **Mark answered**; delete when done. The Launchpad nudges about unanswered ones (`worker/messages.ts`) |
| Lab | Outreach | **Places**: every channel, site, directory or account the plugins were offered to, with its status (to do, sent, replied, posted, skipped), plugins, contact and dates; **They posted** saves the link. **Mail**: the spacekidlabs@gmail.com mailbox (see Outreach mail below): inbox, unread, sent, Gmail search, threads, reply and new email (`worker/outreach.ts`, `worker/gmail.ts`) |
| All projects | Projects | every repository you own, grouped by kind (plugins & instruments, apps & tools, research, websites) with search and public/private filters. Each card shows the project's next GitHub milestone with a progress bar. Open one for its roadmap (every milestone with its issues, a milestone picker for issues without one, and a form for a new milestone; `worker/milestones.ts`), pushes per week, recent commits, issues, pull requests, releases and Actions runs (`worker/stats.ts`). Reads only, apart from the roadmap |
| All projects | Issues | GitHub issues of one project or all of them: list, create, edit title/text/labels, comment, close (done or not planned), reopen (`worker/issues.ts`). Changes issues, not files |
| Website | Overview | Cloudflare traffic (`worker/analytics.ts`), plays and downloads (`worker/events.ts`), live version vs main, counts of sketches, samples and posts, DATABEND downloads, and the website repo's GitHub activity. Reads only |
| Website | Sketches | add, edit (all fields; replace or remove audio) and delete. `src/data/sketches.json`, demo audio in `public/audio/sketches/` (a replaced file gets a new name, since browsers cache /audio for a week) |
| Website | Samples | **Google Drive** (see below): connect, upload originals to the pack's Drive folder while adding, check a pack's folder and link missing download IDs, and **Ready to release** for releases Claude queued. Add (rows appended to `src/data/samples.ts`, MP3 previews in `public/audio/`), and edit: rename, change category or pack, set the Drive file ID (download button), delete with the preview |
| Website | Archive | list, write, edit and delete posts (`src/posts/<slug>.tsx`). Title, date, type, tags, order, colour, summary and highlight can be changed on any post; the text only on posts written in the dashboard (they keep their plain text in a comment at the end of the file). Hand-written posts with labs are code: change their text in the code. The URL (slug) never changes |

**Pull before working locally.** The dashboard commits straight to GitHub, so run `git pull` before editing in this
folder, or your next push will be rejected until you do.

### How it loads GitHub data

- A tab shows the last answer at once and replaces it when the new one arrives (`src/lib/devApi.ts`,
  `src/components/dev/useLive.ts`). The slow ones are also kept in the browser (`localStorage`, `dev-last:`) for the next
  visit, and removed on logout. They include private repository names, issue titles and idea titles.
- When something fails for a moment, what's on screen stays and it's tried again by itself.
- GitHub allows 30 searches a minute, shared by everything that uses the same token (dashboard, connector, phone). Past
  that the Worker answers 503 with GitHub's waiting time (`checkRateLimit` in `worker/dev.ts`) instead of a permission error.

### Setup (once)

The dashboard needs two **secrets**, plus two optional ones. They live only in Cloudflare: never put them in this repo, in `wrangler.jsonc`
or in chat. The Worker never sends them back in a response or writes them to its logs.

1. **GitHub token (website).** github.com → Settings → Developer settings → **Fine-grained personal access tokens →
   Generate new token**. Resource owner: **SpacekidLabs**. Repository access: **Only select repositories →
   SpaceKidLabs_website**. Permissions: **Contents → Read and write**. Pick an expiry (e.g. 1 year) and copy the
   token. This is the only token that can change files, and only in the website repository.
2. **Add both secrets.** Cloudflare dashboard → **Workers & Pages → spacekidlabs → Settings → Variables and Secrets →
   Add**, type **Secret**:
   - `GITHUB_TOKEN`: the token from step 1.
   - `DEV_PASSWORD`: a long password for the dashboard (a passphrase of 4+ random words is good).

   Or from this folder: `npx wrangler secret put GITHUB_TOKEN` and `npx wrangler secret put DEV_PASSWORD`, which ask
   for the value without echoing it.
3. Open spacekidlabs.com/dev and log in.
4. **Projects token (for the Projects and Issues tabs).** A second fine-grained token, so the one that can write
   files stays limited to the website. Name it `spacekidlabs-dev-projects`. Repository access: **All repositories**.
   Permissions: **Issues → Read and write**, and **Contents**, **Pull requests**, **Actions** as **Read-only**. It
   can't change any code. Add it as the secret `GITHUB_PROJECTS_TOKEN` (same place as step 2). Without it the
   dashboard uses `GITHUB_TOKEN`, which only sees the website and your public repositories. Editing a token's
   permissions later keeps the same token, so the secret doesn't change.
5. **Traffic numbers (optional).** Cloudflare dashboard → **My Profile → API Tokens → Create Token → Create Custom
   Token**. Name it `spacekidlabs-dev-analytics`. Permissions: **Zone → Analytics → Read** and **Account → Account
   Analytics → Read**. Zone Resources: **Include → Specific zone → spacekidlabs.com**. Account Resources: your account.
   Create it, then add it to the Worker as the secret `CF_API_TOKEN` (same place as step 2). It can only read
   statistics. `CF_ZONE_ID` and `CF_ACCOUNT_ID` are plain variables in `wrangler.jsonc`: they identify the site and
   account but can't be used without a token.

`GITHUB_REPO` (which repository it commits to) is a plain variable in `wrangler.jsonc`.

**Add or change secrets only when no deploy is running.** "Add variable and deploy" in the dashboard makes a new
version from whichever version was live when the settings page opened. If a push was still deploying then, the
secret goes live on the older code and the new code is rolled back until the next push. If that happens, push again
(or re-run the latest build under **Deployments**): builds keep all existing secrets.

**Security notes.** Login sets an HttpOnly, Secure, SameSite=Strict cookie that lasts 30 days and is signed with
`DEV_PASSWORD`: changing the password logs out every device. Wrong passwords are slowed down. Requests from other
sites are refused. If the token leaks, revoke it on GitHub and create a new one. It can only touch this one
repository's files.

### Idea inbox (Launchpad)

Ideas are private, so they are **not** committed to this repo (everything in it is public). They live in a Cloudflare
**D1** database, `spacekidlabs-ideas` (binding `IDEAS_DB` in `wrangler.jsonc`), code in `worker/ideas.ts`:

- `wrangler.jsonc` has no `database_id`: the first `wrangler deploy` (the Workers Build after a push) creates the
  database, and the Worker creates its tables the first time it's used. If a build ever fails with a D1 permission
  error, create the database by hand (**Storage & databases → D1 → Create**, name `spacekidlabs-ideas`) and add its
  ID as `"database_id"` in `wrangler.jsonc`.
- Files are kept in the database in 1.9 MB pieces (a D1 row holds at most 2 MB), up to 25 MB per file. Audio is
  converted to MP3 in the browser first, if the browser can read it. Free plan: 5 GB of storage.
- Files are only served to the logged-in dashboard. Anything that isn't audio or a plain image downloads instead of
  opening, so an uploaded HTML or SVG file can't run on the site.
- Tags are a JSON list in the `tags` column, added to existing databases by the Worker the first time it runs
  (`COLUMNS` in `worker/ideas.ts`).
- **Bin** keeps an idea (Binned filter); **Delete forever** removes it and its files. To look at the data directly:
  **Storage & databases → D1 → spacekidlabs-ideas → Console**.
- Locally (`npm run preview:cf`) wrangler uses a separate local database under `.wrangler/`, never the live one.

### Issue focus (Launchpad, `worker/focus.ts`)

- **Labels:** `size:small` (an hour or two), `size:medium` (about a day), `size:big` (several days), `now`, `later`, the
  same in every repository. They're created with colours the first time an issue gets one (`ensureLabels`). Claude
  sets them when it opens issues; change them on GitHub, in the Issues tab, or with `set_issue_focus`.
- **Today:** `GET /api/dev/today` searches open issues in all your repositories (not `later`, not archived; the 100
  least recently touched) and ranks them: `now` +4, small +3, medium +1, big −2, plus up to +3 for time waiting.
- **Morning pick** (`worker/morning.ts`): a Claude scheduled task reads `morning_pick_data` and calls `suggest_today` each
  weekday (prompt: `docs/MORNING_PICK.md`). One row per day in D1 `today_picks`, kept 60 days; the Worker creates the table.
  `GET /api/dev/morning?day=` reads it, `POST /api/dev/morning` accepts (with the final issues) or dismisses. Claude can
  only suggest: no connector tool accepts.
- **Weekly review:** a Claude scheduled task runs every Monday morning, calls `weekly_review_data` and saves a short
  review with `save_weekly_review` (D1 table `reviews`, kept a year). It needs Claude with the spacekidlabs connector.

### Momentum (Launchpad)

`GET /api/dev/momentum` (`worker/momentum.ts`) lists everything shipped in the last 53 weeks as dated events. What
counts: **promo ticked off** on the Ship tab, **anything public** (commits to `src/data/sketches.json`, `src/data/samples.ts` or `src/posts/` named
`Sketches:`, `Samples:` or `Archive:` + `add` or `publish`, as /dev and the connector name them; code changes, removals
and edits don't count, so name a commit made by hand the same way when it adds something), **releases** in any of your repositories and **public YouTube videos**, **issues closed as done** in any
repository, and **ideas captured**. It's one GitHub GraphQL query with the projects token (the first 100 of each kind
a year) plus the D1 inbox; without a token only ideas count.

- **Streak:** days in a row with at least one event, in your browser's time zone. It stays alive until midnight, so
  a streak that hasn't been fed today still shows, with a "not yet today" nudge.
- **Nudges** (above the capture box): the streak ending tonight, nothing public for 7+ days, and open issues untouched
  for 21+ days (the two oldest, with a link to the rest).
- **Promo** (Ship tab): checklists are made from the public events above, for ships since the first time the
  momentum endpoint ran (a week back from then, kept in the D1 `settings` table as `promo_since`). Only ticks are
  stored (D1 `promo_ticks`, keyed by the ship's GitHub URL). Channels default to Instagram, YouTube, TikTok, Newsletter and
  Bandcamp (TikTok was added once to a list already set, after YouTube; D1 `settings` `promo_tiktok_added`); change them under the list. The Launchpad nudges about the newest ship whose promo isn't done.
- When something you do makes today count for the first time, a random hit from your **VRAC** snares, claps and perc
  plays. The speaker button turns it off (remembered in this browser).

### YouTube

`worker/youtube.ts`, on the sign-in shared with Drive (`worker/google.ts`): same OAuth app, separate connection, and
usually another Google account. Only the SpaceKidLabs channel can be connected (`CHANNEL_ID`).

- **Uploads are always private.** YouTube makes a video public when privacy is left out, so it is always sent. Only
  Publish / Schedule (`publish_video`) changes privacy. The file goes straight from the browser, or from the Mac with
  Claude Code, to YouTube; an interrupted one goes on where it stopped. The session link is kept encrypted in D1
  `video_uploads`.
- **Edits** replace whole parts at YouTube, so the video is read first and everything is sent back. Nothing deletes
  videos or writes comments.
- **Links** (D1 `video_links`): when a linked video is public, that ship's YouTube promo box counts as ticked, without a
  stored tick. Unticking it by hand sticks (D1 `promo_off`). A public video counts as a ship for the streak, once, and
  gets no checklist of its own.
- **Comments** saved as issues leave out the commenter's name and can't notify anyone with an @.
- The video list is kept 10 minutes in D1 (`settings`, `youtube_videos`). Quota: 10,000 units a day, reading about 1 a
  call, an edit 50; uploads 100 a day.

Setup, in the Google Cloud project below: enable **YouTube Data API v3** and **YouTube Analytics API**, and add the
redirect URIs `https://spacekidlabs.com/api/dev/youtube-callback` and `http://localhost:8787/api/dev/youtube-callback`
to the OAuth client. Then /dev → YouTube → **Connect YouTube**, with the SpaceKidLabs account, all permissions ticked.
No new secrets. `GOOGLE_MOCK` (local tests only) sends every Google call to a mock.

### Outreach mail (spacekidlabs@gmail.com)

`worker/gmail.ts`, on the sign-in shared with Drive and YouTube (`worker/google.ts`): same OAuth app, its **own** connection.
Only spacekidlabs@gmail.com can be connected; Drive stays on spacekid700@ and is never touched.

- Scopes: `gmail.readonly` and `gmail.send`. Nothing deletes, archives, labels or marks mail read.
- **Sending only from /dev** (Outreach → Mail, after a confirm). Plain text. A reply goes into its thread with
  In-Reply-To/References. Claude's connector can read (`search_mail`, `read_mail_thread`) but has no send tool.
- **Places** (`worker/outreach.ts`, D1 `outreach_places`): a place that was sent to turns **replied** by itself when mail
  from its address arrives after the send date (one Gmail search, at most every 10 minutes, or **Check replies**).
  Sending from /dev to a place's address marks it sent and remembers the thread. Contact addresses live only in D1,
  never in this repository. Connector: `list_outreach`, `save_outreach_place`.
- **Disconnect only forgets the token**: revoking it at Google would also end YouTube, which uses the same account.
  To cut it at Google: myaccount.google.com → Security → Third-party connections → SpaceKidLabs Dev.

Setup, in the Google Cloud project below: enable the **Gmail API**, and add the redirect URIs
`https://spacekidlabs.com/api/dev/gmail-callback` and `http://localhost:8787/api/dev/gmail-callback` to the OAuth client.
Then /dev → Outreach → Mail → **Connect Gmail**, as spacekidlabs@gmail.com, all permissions ticked (Google says the app
isn't verified: Advanced → Go to SpaceKidLabs Dev). No new secrets.

### Instagram

`worker/instagram.ts`, for **@spacekidlabs** only (Instagram user ID `17841454694991187`; @spacekid_music in the footer is
another account). Every call checks the account and refuses any other.

There is no sign-in on /dev. The token is made by hand on the Meta app and kept in the `INSTAGRAM_TOKEN` secret:

- Meta app **SpaceKidLabs Dev** (app ID 3007072949656774, unpublished), owned by the business portfolio
  **Spacekidlabs**, with the Instagram API use case. New Meta apps only get "API setup with Unified login".
- @spacekidlabs has the **Instagram Tester** role on the app (App roles → Roles), accepted in Instagram.
- The token: developers.facebook.com → the app → Use cases → Instagram API → **API setup with Unified login** →
  configuration "Instagram API (Unified Login)" in step 1 → **Generate token** next to spacekidlabs in step 2. Copy it
  and run `npx wrangler secret put INSTAGRAM_TOKEN`; never paste it anywhere else.
- Meta lists that configuration's tokens as never expiring. /dev → Instagram shows what the token really is: its
  expiry, its permissions, and whether it can read numbers (insights). If it stops working, make a new one the same way.
- **Numbers** (reach, views, saves, shares) need the `instagram_manage_insights` permission, which the template
  configuration leaves out: add it to the configuration (or make a new one with it), generate the token again and put it
  in the secret again. Without it, /dev shows likes and comments only.
- **Links** (D1 `ig_links`): a post linked to a ship ticks that ship's Instagram promo box, without a stored tick, and
  counts once toward the streak. Unticking by hand sticks (`promo_off`), as for YouTube.
- **Comments** saved as issues leave out the commenter's name and can't notify anyone with an @ (D1 `saved_comments`,
  shared with YouTube). Nothing replies to, hides or deletes comments.
- **Drafts and publishing** (`worker/igdrafts.ts`): Instagram has no private drafts, so a post waits in /dev until you
  press Publish or Schedule, or say yes to Claude (`publish_ig_draft`). A draft is a Reel, an image, a carousel or a
  **Story** (one JPEG or video, 9:16, no caption, gone after 24 hours; needs a Business account). Its files (JPEG up to
  8 MB, MP4/MOV up to 300 MB) go straight from the browser, or from the Mac with Claude Code, into a private folder of the connected Google
  Drive, **SpaceKidLabs Instagram drafts** (made on first use; D1 `settings` `ig_drive_folder`), so Google Drive must be
  connected (/dev → Samples). No R2 or billing needed. A draft is ready only when Google says each upload finished with
  the right size in that folder. Instagram fetches the files from `/api/ig-media/<key>/<file>`, which streams them from
  Drive; the key is random and exists only while publishing. Once the post is out, the files go to the Drive trash;
  drafts left for 30 days go too. The Drive files are never shared.
- A **Cron Trigger every 5 minutes** (`triggers` in wrangler.jsonc, `scheduled` in worker/index.ts) publishes scheduled
  drafts (the API has no scheduling) and finishes Reels that Instagram was still processing. Nothing deletes posts.
- The post list is kept 10 minutes in D1 (`settings`, `instagram_posts`). Only the newest 12 posts get their numbers in
  the list (Meta allows about 200 calls an hour); the others on opening.

### TikTok

`worker/tiktok.ts`, for **@spacekidlabs** (website#133). /dev → TikTok connects the account and sends draft videos
to the **TikTok inbox**: nothing is posted. TikTok shows a sent video as a notification in the app, where you add the
caption and tap Post. Direct posting needs TikTok's app review and is not built.

- App **SpaceKidLabs Dev** (individual) on developers.tiktok.com, not submitted for review. It runs from its
  **Sandbox "dev"**: Login Kit + Content Posting API, scopes `user.info.basic` and `video.upload`, web redirect URI
  `https://spacekidlabs.com/api/dev/tiktok-callback`, Terms `https://spacekidlabs.com/terms`, Privacy
  `https://spacekidlabs.com/privacy`, and @spacekidlabs as the sandbox's target user (only target users can sign in).
- Secrets: the sandbox's **Client key** and **Client secret** (Sandbox → App details), set with
  `npx wrangler secret put TIKTOK_CLIENT_KEY` and `npx wrangler secret put TIKTOK_CLIENT_SECRET`; never paste them
  anywhere else. Then /dev → TikTok → **Connect TikTok**, signed in as @spacekidlabs, all permissions allowed.
- **Tokens**: the access token lasts 24 hours and is refreshed 10 minutes early; the refresh token lasts a year (connect
  again then). Both are kept together, encrypted with a key made from `TIKTOK_CLIENT_SECRET`, in D1 `settings`
  `tiktok_tokens`; the account's name and picture in `tiktok_account`. Disconnect also revokes the token at TikTok.
  Changing the secret ends the connection: connect again.
- **Sending**: only videos in the Drive draft videos folder (so Google Drive must be connected). Push by file, no domain
  verification: the Worker opens the upload at TikTok, then copies the file from Drive one 10 MB chunk per request
  (the last chunk takes the rest), so no request runs long; then it asks TikTok how processing went. Each send is a row
  in D1 `tiktok_sends` (the upload link encrypted, and dropped when done). TikTok's upload link lasts an hour, and it
  holds at most 5 unposted videos in the inbox a day. Claude: `send_to_tiktok` (draft id) and `tiktok_status`.
- **Instagram Reels**: the TikTok tab lists the Reels already on Instagram, oldest first. Sending one first copies the
  exact posted file (Meta's `media_url`) into Video drafts → Reels as `Instagram Reel <date> <code>.mp4` (once), then
  sends that draft. Claude: `copy_ig_reel_to_drafts`.
- `TIKTOK_MOCK` (local tests only) sends every TikTok call to a mock.

### Video drafts (draft videos + video/promo issues)

**Lab → Video drafts** (`#videos`) has two parts:

- **Draft videos** (`worker/videodrafts.ts`): every video in a private folder of the connected Google Drive,
  **SpaceKidLabs draft videos** (made on first use; D1 `settings` `video_drafts_folder`). Subfolders are groups
  (Showcase, Edit, Reels, Stories, or any short name; made on first upload into them). A draft plays in place from
  `/api/dev/vdraft-file`, which streams it from Drive with the browser's Range header, so nothing is ever shared.
  Upload from /dev, or Claude uploads from the Mac with `start_draft_video_upload` and curl. The bin icon moves a draft
  to the Drive trash. `#videos/draft:<drive id>` opens a draft. **Mark ready to post** in the player marks a draft ready
  for posting (undo takes it off); ready drafts get a badge in the grid, a **Ready to post** filter, and a tick wherever an
  issue links them. The marks are in D1 (`video_draft_ready`, Drive file id → when), so any file in the folder can be
  marked; trashing a draft takes its mark off.
- **Video & promo issues** (`worker/videoissues.ts`): a small tracker numbered **V-1, V-2…**, with open/closed (done or
  not planned), labels (video, promo, reel, story…, or any), comments, and links to a draft video, promo set, YouTube
  video, Instagram post or draft, or any https link. `#videos/V-3` opens one. **Close** on a row of the list, or next to an
  issue under a playing draft, closes it as done (after asking); inside an issue there is also Not planned and Reopen. They live in their own D1 tables
  (`video_issues`, `video_issue_comments`) and are never read by the Issues tab, milestones, triage, stale issues,
  momentum or the morning pick, which all use GitHub issues.

### Google Drive (releasing samples)

Pack originals live in public Google Drive folders (`driveFolder` in `PACKS`, `driveId` on each sample for its
download button). `worker/drive.ts` connects the dashboard to the Drive of the account that owns those folders:

- **/dev → Samples → Add samples** with "Upload the originals to the pack's Drive folder": each original goes
  straight from your browser to Google (the Worker only opens a resumable upload session, so its 100 MB request
  limit doesn't apply), and the new rows get their Drive IDs, so download buttons work at once. A file with the same
  name already in the folder is linked instead of uploaded again.
- **Folder check** under the pack picker: the pack folder **and its subfolders** (matched by file name), files on
  Drive not on the site, samples without a download link (**Link N by name** fills them in), file names that appear
  twice, non-audio files, and a warning if the folder isn't shared as "Anyone with the link". Subfolders are listed
  one level per query (40 folders at a time), to stay under the free plan's 50 outgoing requests per call.
- **Claude:** "release the new files in the VRAC folder as Perc" → `start_release` queues them in D1 (`releases`).
  (The same action is `POST /api/dev/drive-release` for the dashboard.) Without a category, each file takes its subfolder's name ("Kicks/…" → Kicks), one queued release per subfolder;
  the Launchpad says "N samples ready to release", and **Release** in /dev → Samples fetches each original through
  the Worker, makes its preview in your browser and publishes everything in one go. (The Worker has too little CPU
  to make previews itself.)

Setup (done on 2026-11-28; here in case it needs redoing):

1. Google Cloud project **SpaceKidLabs Dev** (`spacekidlabs-dev`, on spacekid700@gmail.com) with the **Google Drive
   API** enabled.
2. **Google Auth Platform**: External, app name "SpaceKidLabs Dev", home page and `/privacy` link, authorized domain
   `spacekidlabs.com`, publishing status **In production** (in Testing, Google ends the connection every 7 days).
3. OAuth client **spacekidlabs.com dev dashboard** (Web application), redirect URIs
   `https://spacekidlabs.com/api/dev/google-callback` and `http://localhost:8787/api/dev/google-callback`.
   Its ID is `GOOGLE_CLIENT_ID` in `wrangler.jsonc` (not secret); its secret is the Cloudflare secret
   `GOOGLE_CLIENT_SECRET`. Google shows a client secret only once: to replace it, add a new secret on the client
   page, update the Cloudflare secret, then delete the old one.
4. /dev → Samples → **Connect Google Drive**, signed in as the account that owns the pack folders. Google says the
   app isn't verified (it's your own, with full Drive access): **Advanced → Go to SpaceKidLabs Dev**.

The refresh token is stored in D1 (`settings`), encrypted with a key derived from `GOOGLE_CLIENT_SECRET`;
**Disconnect** deletes it and revokes it at Google. To cut access from Google's side: myaccount.google.com →
Security → Third-party connections → SpaceKidLabs Dev → remove. Locally, set `SITE_ORIGIN=http://localhost:8787`
in `.dev.vars` so Google returns to localhost.

To try the dashboard locally: `npm run preview:cf` with `DEV_PASSWORD` (and a `GITHUB_TOKEN` if you want saves to
really commit) in `.dev.vars`. Saving from there commits to the real `main`.

## Plays and downloads (#19)

The site counts sample plays and downloads, full-pack downloads, DATABEND downloads, labs started and contact
messages sent. The page calls `track()` (`src/lib/track.ts`), which sends `POST /api/event` with `sendBeacon`;
`worker/events.ts` checks it came from the site's own pages, drops bots, and writes one data point to **Workers
Analytics Engine** (the `EVENTS` binding, dataset `spacekidlabs_events`, in `wrangler.jsonc`). A point holds the
event name and which thing (sample, pack, lab or file), nothing about the visitor. The contact form is counted by the
Worker after the email is sent. Nothing is counted from `npm run dev`.

Reading uses Analytics Engine's SQL API with the same `CF_API_TOKEN` as the traffic numbers (Account Analytics:
Read covers it). Cloudflare keeps the points for 3 months; the dashboard shows the last 7 or 30 days. Free plan:
100,000 points a day. If you add an event, add it to `EVENTS` in `worker/events.ts` and to `src/pages/Privacy.tsx`.

## MCP connector (/mcp)

**https://spacekidlabs.com/mcp** gives Claude (or any MCP client) the dashboard as tools. It runs in the same Worker,
on the free plan, with no extra secrets.

| Tool | Does |
| --- | --- |
| `list_projects`, `project_activity` | your repositories; one project's pushes, commits, issues, PRs, Actions, releases |
| `list_issues`, `get_issue` | issues of one project or all of them; one issue with comments |
| `create_issue`, `update_issue`, `comment_on_issue` | open (with size and priority), edit, label, close/reopen, comment |
| `set_issue_focus` | size (`size:small/medium/big`) and priority (`now`/`later`) on many issues at once |
| `today_pick` | 1–3 issues to do today, the same pick as the Launchpad |
| `morning_pick_data`, `suggest_today` | what to weigh for the morning pick; save 1–3 issues as today's suggestion, which waits on the Launchpad until you accept it |
| `stale_issues`, `close_issues` | open issues untouched for 60+ days; close a list you approved, as not planned, with a comment |
| `weekly_review_data`, `save_weekly_review` | everything for a weekly review in one call; the review Claude writes shows on the Launchpad |
| `site_traffic` | Cloudflare analytics for the site (7 or 30 days), plus plays and downloads |
| `list_sketches`, `add_sketch`, `update_sketch`, `delete_sketch` | the Sketches page (ideas and demo placeholders; new audio still goes through /dev). `add_sketch` saves a **hidden draft** |
| `list_posts`, `get_post`, `publish_archive_post`, `update_post`, `delete_post` | archive posts, with the same limits as /dev. `publish_archive_post` saves a **draft** |
| `list_drafts`, `publish_drafts` | what's saved but not on the site (draft posts, hidden sketches); publish them, which Claude does only after you say yes in the chat and say which ones need promo (the others are marked "No promo needed") |
| `list_samples`, `update_samples`, `delete_samples` | samples: rename, category, pack, Drive ID, delete |
| `drive_folder_status`, `link_drive_ids`, `start_release`, `list_queued_releases` | a pack's Drive folder vs the site; fill in missing download IDs by file name; queue the new files in a folder for release (then press Release in /dev → Samples) |
| `list_messages`, `mark_message_answered` | contact form messages, unanswered or answered; mark one answered after you replied |
| `capture_idea`, `list_ideas`, `update_idea`, `merge_ideas` | the private idea inbox: save an idea ("save idea: …") with tags, list (by tag), edit text/project/tags, bin, merge duplicates |
| `read_idea_file` | an idea's attached file for Claude to look at or listen to: images (up to 5 MB), audio such as voice memos (up to 15 MB), text |
| `promote_idea` | an idea becomes an issue, a hidden sketch draft, or a draft archive post that Claude writes |
| `triage_inbox`, `apply_triage` | "go through my ideas": Claude reads the inbox (oldest first, with likely duplicates and your projects), shows one table proposing what to do with each idea, and applies it after you approve |
| `momentum` | the Launchpad: streak (in your time zone), the last 7 days, days since something public, and the nudges (stale issues, unanswered messages, queued samples, promo not done, ideas waiting) |
| `promo_checklist`, `tick_promo` | the Ship tab's promo checklists; tick channels off after you posted |
| `play_stats` | plays and downloads for 7 and 30 days, top samples and totals per pack |
| `list_videos`, `video_stats`, `list_video_comments` | the YouTube channel: videos (private drafts too) and numbers, one video's last 28 days, newest comments |
| `save_video_comment`, `link_video`, `attach_video` | a comment becomes an idea or an issue; link a video to the ship it shows; put it on a tool page |
| `start_video_upload`, `video_upload_status`, `update_video`, `start_thumbnail_upload`, `publish_video` | upload a file from the Mac as a private video, edit its text and thumbnail, publish or schedule it, which Claude does only after you say yes in the chat and say what each one promotes |
| `list_ig_posts`, `ig_post_stats`, `list_ig_comments` | Instagram (@spacekidlabs): followers, 28-day numbers and posts with their numbers, one post's numbers, newest comments |
| `link_ig_post`, `save_ig_comment` | link a post to the ship it shows (ticks its Instagram promo); a comment becomes an idea or an issue |
| `list_ig_drafts`, `start_ig_draft`, `update_ig_draft`, `publish_ig_draft`, `drop_ig_draft` | Instagram drafts: start one with upload links into the Drive folder for the Mac, change it, publish or schedule it (only after you say yes in the chat and say what it promotes), drop it |
| `list_draft_videos`, `start_draft_video_upload`, `mark_draft_ready` | draft videos in the private Drive folder (with the open video issues on each and whether each is ready to post); upload one from the Mac; mark one ready (or not) when the user says so |
| `list_video_issues`, `get_video_issue`, `create_video_issue`, `update_video_issue`, `comment_on_video_issue`, `close_video_issue` | the video/promo issue tracker (V-1…), separate from the GitHub issue tools |
| `list_releases`, `release_notes` | releases with download counts in every repository; a changelog draft since the latest release (nothing is published) |

**Drafts first.** Anything *new* Claude adds to the site (sketches, archive posts, sketches from ideas) is saved
hidden: draft posts in `src/posts/drafts/`, sketches with `"hidden": true` in `src/data/sketches.json` (left out of
/sketches by `src/data/sketches.ts`). They wait in **/dev → Launchpad → Drafts**, with a preview, until you press
**Publish** there or tell Claude yes. Each publish is its own commit (`Archive: publish "…"`, `Sketches: publish "…"`),
which is when it counts as a ship for the streak and gets a promo checklist; saving a draft doesn't count. Edits to
things already on the site still go live directly. Sample releases were already gated: they wait for **Release** in /dev.

**Connecting.** In Claude: **Settings → Connectors → Add custom connector**, URL `https://spacekidlabs.com/mcp`. Claude
opens a spacekidlabs.com page that shows which app is asking; enter the /dev password there. In Claude Code:
`claude mcp add --transport http spacekidlabs https://spacekidlabs.com/mcp`, then `/mcp` to sign in.

**How it's secured.** OAuth 2.1 with PKCE (Cloudflare's `@cloudflare/workers-oauth-provider`, `worker/oauth.ts`): apps
register themselves, you approve each one with the dashboard password, and they get an access token that lasts an
hour and refreshes itself. A connection unused for 30 days ends (90 days at most); then sign in again. Registered
apps and grants live in the KV namespace **spacekidlabs-mcp-oauth** (binding `OAUTH_KV`), tokens only as hashes.
Changing `DEV_PASSWORD` doesn't end existing connections: to cut them all, delete the keys in that KV namespace
(Storage & databases → Workers KV) or remove the connector in Claude. The GitHub and Cloudflare tokens never leave
the Worker. Tools act only on repositories under the owner of `GITHUB_REPO`.

**Code.** `worker/mcp.ts` (tools; stateless Streamable HTTP, one server per request), `worker/oauth.ts` (the sign-in
page), `worker/index.ts` (routing). The paths the Worker handles are listed in `run_worker_first` in `wrangler.jsonc`.

**Testing locally.** `npx wrangler dev --local-upstream localhost:8788 --port 8788` with `SITE_ORIGIN=http://localhost:8788`
in `.dev.vars` (OAuth accepts plain http only on localhost).

## Email on the domain

Email Routing also forwards **hello@spacekidlabs.com** to the same Gmail inbox
(**spacekidlabs.com → Email → Email Routing → Routing rules**). It only receives; to send from that address, set
up Gmail's "Send mail as" with an SMTP service, or use a paid mailbox.

## Domain and DNS

- **Registrar:** GoDaddy (renewals and the nameserver setting are there).
- **Nameservers:** GoDaddy points the domain at Cloudflare: `craig.ns.cloudflare.com` and `kimora.ns.cloudflare.com`
  (GoDaddy → spacekidlabs.com → DNS → Nameservers). Change DNS records in Cloudflare, not GoDaddy.
- **Records:**
  - `spacekidlabs.com` is the Worker's custom domain (Cloudflare creates and manages this record).
  - `www` is a proxied CNAME. A redirect rule (**Rules → Redirect Rules → "Redirect from WWW to root"**) sends
    `https://www.spacekidlabs.com/*` to `https://spacekidlabs.com/*` (301, keeps the query string) before the
    request goes anywhere, so the CNAME's target doesn't matter.
  - MX, SPF and DKIM records for Email Routing (added by Cloudflare when Email Routing was turned on).
  - `_dmarc` TXT, carried over from GoDaddy.
- **HTTPS:** automatic (Cloudflare Universal SSL). **Always Use HTTPS** is on (**SSL/TLS → Edge Certificates**), so
  `http://` redirects to `https://`.

## Running it locally

```bash
npm run dev          # normal development: Express + Vite with hot reload, http://localhost:3000
npm run preview:cf   # the built site on Cloudflare's runtime (wrangler dev), http://localhost:8787
```

`preview:cf` serves exactly what's deployed, including 404s, `_headers` and the form. To test the form locally,
create `.dev.vars` (git-ignored) with `CONTACT_TO=test@example.com`. Emails aren't sent; wrangler saves each one
as an `.eml` file under `.wrangler/tmp/` and prints the path.

## The web apps (subdomains)

Each web app has its own GitHub repo and its own Cloudflare Worker, set up the same way as this site: Workers
Builds is connected to the repo, every push to `main` deploys, and the subdomain comes from `routes` in that
repo's `wrangler.jsonc` (`custom_domain: true` creates the DNS record and HTTPS certificate on deploy).

| App | Address | Repo | Worker |
| --- | --- | --- | --- |
| DATABEND online | https://databend.spacekidlabs.com | [data-bend](https://github.com/SpacekidLabs/data-bend) | `databend` |
| Noise Forge | https://noiseforge.spacekidlabs.com | [noise-forge](https://github.com/SpacekidLabs/noise-forge) | `noise-forge` |
| DataPaint | https://datapaint.spacekidlabs.com | [datapaint](https://github.com/SpacekidLabs/datapaint) | `datapaint` |
| Spectral Rotator FX | https://spectralrotator.spacekidlabs.com | [spectral-rotator](https://github.com/SpacekidLabs/spectral-rotator) | `spectral-rotator` |

- **DATABEND online** is built from the desktop app's own files: Workers Builds runs `npm run build:web`, which
  copies the UI files listed in `package.json` `build.files` (minus the Electron-only ones) into `web-dist/`.
  Build variable `ELECTRON_SKIP_BINARY_DOWNLOAD=1` keeps `npm ci` from downloading Electron. A push to `main`
  updates the online version; a version tag also builds the desktop release (see the data-bend README), which
  this site's download page reads on its next build.
- **Noise Forge, DataPaint and Spectral Rotator** repos hold the built apps as they were on Netlify (`site/`,
  minified); the original source wasn't available. Build command: none.

They were on `*.netlify.app` until November 2026. Those Netlify sites (noiseforge, datapaint, spectralrotatorfx,
databenddaw) were deleted on 2026-11-28, so the old addresses no longer work; nothing links to them.

## The old Netlify site

`spacekidlabs.netlify.app` still exists and still serves the last version Netlify built. It's no longer linked
from anywhere, and its pages point search engines at spacekidlabs.com. It can be deleted in the Netlify dashboard
(**Project configuration → Delete project**) once search results show the new domain.
