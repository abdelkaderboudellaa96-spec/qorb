# Publishing the FOTON | Mouad Vision calculator on Replit

The whole site is one file: `index.html`, which sits next to this guide. It has no server, no database and no build step.

## Option A: ask Replit Agent to do it (easiest)

1. In Replit, click **Create App**, choose **Agent**, and paste the prompt below.
2. When the Agent asks for the code, open `index.html`, copy all of it, and paste it into the chat. You can also drag the file in.
3. When it finishes, click **Deploy**, choose **Static**, and publish.

### Prompt to paste into Replit Agent

```
Create a static website with exactly ONE file at the project root: index.html.
I will paste the full contents of index.html. Use it exactly as I paste it.
Do not rewrite it, reformat it, translate it, or "improve" it.

Rules:
- No framework, no React, no Vite, no Node server, no backend, no database.
- Do not add package.json or any build step.
- The page is in Arabic, right-to-left (dir="rtl"). Keep it that way.
- Configure deployment as a Replit STATIC deployment:
  public directory = "." (the project root), index page = index.html.
- Then deploy it and give me the public URL (https://<name>.replit.app).
- After deploying, open the URL and confirm that:
  1. the page loads with a dark charcoal background and gold "FOTON | Mouad Vision" header,
  2. choosing a service in "الخدمة" changes the big price number,
  3. adding ?pro to the end of the URL shows an extra settings section called "إعداداتك".
Name the app: foton-mouad-vision
```

## Option B: do it by hand (about 2 minutes)

1. **Create App**, then choose the **HTML, CSS, JS** template.
2. Delete everything in the default `index.html`, paste in our `index.html`, and delete `script.js` and `style.css`.
3. Click **Deploy**, then **Static**. Set the public directory to `.` and click **Deploy**.
4. Copy the `https://….replit.app` link.

## Two links, two uses

| Link | Who it's for | What it shows |
|---|---|---|
| `https://…/` | Clients (Instagram bio, WhatsApp) | Prices, the three packages and a quote they can copy. Mouad's minimum price and rate settings are hidden. |
| `https://…/?pro` | Mouad only | Everything, including the "below or above minimum" check and his day rates, which are saved in his browser. |

`?pro` keeps casual visitors out of the settings. It is not a password: anyone who knows to add it can open the pro view, so don't post the pro link anywhere public.

## Default prices (median Algerian market, DA)

These are the reference rates for a whole day of work. Mouad can change them in `?pro` under "إعداداتك".

- Shooting day: 10,000
- Editing, colour grading or preparation day: 7,000
- Minimum per day: 6,000
- Assistant per day: 3,500
- Per km: 25
- Per night away: 5,000

Default package prices for an individual client (basic / standard / full):

- Portrait: 6,500 / 8,500 / 11,500
- Product shoot: 11,500 / 15,000 / 20,500
- Wedding, full day with one assistant: standard about 31,000
- 30–60 s ad for a company: 39,000 / 52,000 / 70,000
