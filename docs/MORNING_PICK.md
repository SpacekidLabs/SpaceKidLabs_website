# Morning pick: the scheduled task

Claude suggests 1–3 issues for the day each weekday morning. The suggestion waits in **/dev → Launchpad → Today**; nothing
is set until you press **Accept** there, and each issue can be swapped or taken out first. Code: `worker/morning.ts`.

## Setting it up (once)

1. After this is deployed, re-add the spacekidlabs connector in Claude, so it sees the new tools `morning_pick_data` and
   `suggest_today`.
2. Create a scheduled task: **weekdays at 07:30**, with the prompt below. Replace `<TIME ZONE>` with your IANA time zone
   (e.g. `Asia/Jerusalem`), so "today" is your day and not UTC's.

## Prompt

```
Suggest today's issues for SPACEKID LABS, using the spacekidlabs connector.

1. Call morning_pick_data with time_zone "<TIME ZONE>". If "today" is "accepted" or "dismissed", stop: the day is already
   decided.
2. Choose 1–3 open issues. Weigh, in this order:
   - the nearest milestone: the one due soonest, or close to done (few open issues left);
   - priority "now";
   - spreading: prefer projects that weren't in the recent picks, and don't take two issues of one project unless a
     milestone is nearly finished;
   - one of them is small (size "small"), so the streak keeps going.
   Leave out "later" issues unless they belong to the nearest milestone. Leave out issues that wait for something else
   ("wait for…", "depends on…") when that isn't done; read one with get_issue if its title doesn't tell you.
   Fewer good ones is better than three.
3. Call suggest_today with them and the same time_zone. "why" is one short plain line per issue that gives the actual
   reason ("last open issue of 0.7.0", "small, keeps the streak going"). Add a note only if it says something the lines don't.
4. Don't change anything else: no labels, no milestones, no comments, no closing, no ideas, no drafts.
5. Answer with the list you suggested, one line each.
```
