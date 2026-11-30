# What goes where

The site is first of all the home and archive of SPACEKID's work; visitors come second. Anything should be findable in
two clicks from the home page.

| Section | What it's for | What doesn't go there |
| --- | --- | --- |
| **Home** `/` | A one-line intro and a feed of the newest work: tool releases, archive posts and sketches mixed, newest first (`src/data/newest.ts`). Below it: music and the contact form | Anything that isn't in a section of its own |
| **Archive** `/archive` | Finished writing and experiments: labs, calculators, notes, references, project write-ups. One page per post; filtered by type and topic | Loose ideas and rough audio (Sketches) |
| **Tools** `/tools` | Every plugin and app. A released one has its own page; one that isn't out yet is only listed under "In development" | Small calculators and labs that belong to a post (Archive) |
| **Sketches** `/sketches` | Unfinished demos and loose ideas, as they are | Anything finished |
| **Samples** `/samples` | Sample packs: listen to every sound, download one or the whole pack | |
| **Music** | Released music. Gets `/music` once releases are added (#29); until then a block on the home page (`/#featured`) | Demos (Sketches) |
| **Services** `/services` | Production, mixing, sound design and software for hire. Stays small; linked from the footer, not the menu | |

The menu has Archive, Tools, Sketches and Samples (Music later). The footer adds Services, Contact (`/#contact`), RSS and
Privacy.

## When something moves

Old URLs keep working. Add a line to `public/_redirects` (Cloudflare answers 301) and a `<Navigate>` route in
`src/App.tsx`, change the page's path in `scripts/site.ts` (pre-rendering, sitemap, structured data) and
`ROUTE_PRELOADERS`, and search the repo for the old path. Links to sections that left the home page (`/#code`,
`/#samples`) are sent on by `src/pages/Landing.tsx`.
