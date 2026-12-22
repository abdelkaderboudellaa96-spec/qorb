# Qorb outreach campaign

A one-city test selling Qorb to independent US coffee shops with
[Sellbird](https://github.com/ethanplusai/sellbird). Sellbird runs separately from
Qorb: these files are only its settings and writing rules, and none of its code is here.

**The test:** 100 independent coffee shops in Philadelphia, three emails each, every
email approved by hand. The offer is a free sample card with the shop's name on it.

| File | What it controls |
|---|---|
| `sellbird.local.yaml` | Who you are, the offer, who to target, sending limits |
| `skills/email_rules.md` | What the emails may say, with an example of each one |
| `skills/product_knowledge.md` | Facts used in emails and replies, including Qorb's limits |
| `skills/competitive_intel.md` | How to answer "we already use something" |

## Before the first email

**Qorb**

- [ ] Qorb is online, and `/healthz` shows `"apple":true,"appleUpdates":true,"google":true`.
      The emails say the card is saved in the phone's wallet, which is only true once these are on.
- [ ] You made a sample card and tested it on a real iPhone and a real Android phone.
- [ ] You have a way to charge $59 a month. Qorb has no billing yet.
- [ ] The landing page matches what you can deliver:
  - "Stamp and reward notifications always arrive" is too strong: phones can block notifications.
  - "A printed counter sign is included" reads as if you ship one. Qorb gives them a page to print.
  - It has no contact address and no privacy page. Shop owners will look for both.

**Sending**

- [ ] A separate domain and mailbox for outreach, not the domain Qorb runs on.
- [ ] SPF, DKIM and DMARC set up on that domain, and warmup running for at least 14 days.
- [ ] A key for an address checker (Reoon has a free tier). Without one, nothing is sent.
- [ ] The four `FILL IN` lines in `sellbird.local.yaml`: mailbox, Qorb's domain, warmup
      date and postal address. US law requires a postal address where you receive mail.
      Sellbird only warns if it's missing.

## Set up

You need a computer that stays on, Python 3.11 or newer, and Claude Code signed in to
a Pro or Max plan. Run these from the folder that contains `qorb`:

```bash
git clone https://github.com/ethanplusai/sellbird.git
```

```bash
cp qorb/outreach/sellbird.local.yaml sellbird/ && cp qorb/outreach/skills/*.md sellbird/skills/
```

```bash
cd sellbird && python3 -m venv .venv && source .venv/bin/activate && pip install -e . && cp .env.example .env
```

Put the Gmail and address checker keys in `.env`, then sign in to the mailbox:

```bash
sellbird gmail auth
```

Don't run `sellbird train`: it would replace these files with its own.

## Launch

1. Turn on the signals that matter for coffee shops. The rest are about websites and startups.

   ```bash
   sellbird signals --confirm CONTACT_FOUND,DECISION_MAKER_TITLE,LIKELY_OWNER,TECH_STACK,CONTACT_FORM_URL,EMAIL_PATTERN,EMAIL_STATUS
   ```

2. Find the shops. This is free and emails nobody.

   ```bash
   sellbird discover --limit 300
   ```

3. Check that the domain is ready. Continue only if it says READY.

   ```bash
   sellbird warmup
   ```

4. Start Sellbird, then open the dashboard in a second terminal (activate `.venv` there too).

   ```bash
   sellbird run
   ```

   ```bash
   sellbird dashboard
   ```

5. Read every draft before approving it. Reject it if it's for a chain, a closed shop, or a
   café inside a hotel or hospital, or if it claims something about the shop you can't see
   on their website. Follow-ups wait for your approval too. Stop approving new shops at 100.

## When someone wants the sample

1. Open `/start` on your Qorb site and create a shop with their name and time zone.
2. Save the admin link and PIN. **The admin link is the password, so never send it with the sample.**
3. Open `/join/<their-shop>` on your phone to check it.
4. Reply with that join link and one line: "Here's your sample. Open it on your phone."
5. If they want to go ahead, set up their address, messages and logo with them, then start the 30 days.

## Weekly rhythm

Emails go out from 10:00 to 16:00 in Philadelphia, which is 16:00 to 22:00 in Algeria in
winter and 15:00 to 21:00 in summer. Sellbird can't skip a single weekday, so to keep
Friday free, pause on Thursday night:

```bash
sellbird sending pause
```

And start again on Saturday or Sunday:

```bash
sellbird sending resume
```

Resuming resets Sellbird's bounce counter, so look at the bounces in the dashboard first.

## Deciding what's next

Count shops, not emails, once 100 shops have had all three. These cutoffs are a starting
judgment, not an industry benchmark.

| Shops that asked for the sample | What to do |
|---|---|
| 5 or more | The offer works. Add a second city. |
| 2 to 4 | Keep the city, change the offer or the first email, and test again. |
| 0 or 1 | Stop. Call or message ten owners to learn why before sending more. |

The number that matters most is how many shops start the 30 days and are still stamping
cards in week three.

If bounces pass 3%, Sellbird pauses sending. Fix the list before you resume.
