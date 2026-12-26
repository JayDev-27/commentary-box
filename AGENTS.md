# Instructions for AI coding assistants

You are helping one member of team Timedivers build Commentary Box. Read [README.md](README.md) for what it does and [TEAM.md](TEAM.md) for who owns which file and what is planned each day. Ask which teammate you are working with if you cannot tell from `git config user.name`.

## Rules that always apply

- Change only your teammate's files, listed in TEAM.md. If a change needs the other person's file, write the message for your teammate to send them.
- Keep the function names exported by `ui.js` and every `id` in `index.html`. `app.js` depends on them.
- Never read out, print, commit or ask for the Sarvam key. It lives in `.env` only.
- Never publish, submit or send anything without your teammate's yes to that exact text, each time.
- Never invent results, user numbers or quotes. Say only what you have seen working.
- Before writing code that calls Sarvam, read https://docs.sarvam.ai/api/developer-tools/build-with-ai.md and look up model names there.

## After each improvement

One improvement is one thing a visitor would notice. Do these in order, and stop at any step that fails.

1. **Start fresh.** Run `git pull` before you edit anything.
2. **Build it**, then look at it in a browser. `/?demo=1` needs no key or camera. Check a phone width of 375 pixels too.
3. **Test it.** Run `.venv/bin/python -m pytest` and the counter tests in the README. All must pass.
4. **Save it.** Show your teammate what changed. After their yes, commit under their own name, `git pull --rebase`, and push to `main`. Never force push.
5. **Check it live.** The site updates one or two minutes after a push. Open https://commentary-box-uvpy.onrender.com and try the improvement there.
6. **Draft the X post.** At most 280 characters (a link counts as 23), about this one improvement, with:
   - what is new, in plain words
   - the live link
   - `@SarvamAI @SarvamForDevs #SarvamYearEndHackathon`
   - a screenshot or short clip of the improvement
7. **Ask.** Show the exact text and picture, name the account, and ask "Post this on X?" Wait for a yes. If they change anything, show it again.
8. **Post it** on X from your teammate's own account, only after the yes. Copy the link to the post. X only, no other networks.
9. **Fill in the hackathon site.** Open https://www.sarvam.ai/year-end-hackathon#update in the browser.
   - **Add a social post:** your teammate's registered email and the link to the post. One post at a time; at most 5 a day count.
   - **Update your project:** only when the live link, the video or the list of Sarvam products has changed. Use team name Timedivers, this repository and the live link. Tick exactly the products in the README table, and no others.
   - Show what you filled in, ask "Submit this?", and submit only after a yes.
10. **Report back** in three lines: what is live, the post link, and what the site said. Reviews take about 3 hours, with none from midnight to 8 AM IST.

Your teammate signs in to X themselves and types any password. Ask them for their registered email in the chat, and never write it in this repository, which is public.

## When not to post

Fixes nobody would notice, unfinished work, and anything not yet on the live site. Two or three good posts a day are better than five thin ones, and the two of you should not post the same thing.
