# Auto-updating the Google Sites embed

This is the "macro" that keeps the Google Sites page in sync with the repo. A small Google Apps Script web app downloads `index.html` and `projects.json` from this repo and serves them from a `script.google.com` link. Embed that link in Google Sites once; after that, every push to the repo shows up on the site by itself.

```
git push  ->  GitHub (main)  ->  Apps Script web app  ->  Google Sites embed
                                  (re-reads the repo every 5 min)
```

To change what is on the site, edit `projects.json` (project cards, links, cyber cards, coursework units) or `index.html`, then push to `main`. Nothing to paste into Sites again.

## One-time setup (about 5 minutes)

1. Go to <https://script.google.com> and choose **New project**. Name it `portfolio`.
2. Replace the contents of `Code.gs` with `apps-script/Code.gs` from this repo.
3. Open **Project Settings**, tick **Show "appsscript.json" manifest file in editor**, then paste in `apps-script/appsscript.json`.
4. Press **Run** on `testFetch` and approve the permission prompt (it only needs to reach GitHub). The log should show the sizes of both files.
5. **Deploy -> New deployment -> Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** (if your Sites page is limited to your school, **Anyone within myfsd.org** also works)
6. Copy the web app URL (it ends in `/exec`).

## Put it on Google Sites

1. In Google Sites, open the page and choose **Insert -> Embed -> By URL**, then paste the `/exec` link.
2. Drag the embed to full width and make it tall (or set the page to the full-page layout). The portfolio scrolls inside the frame.
3. Publish the site. From now on it updates itself.

The pages for the two featured projects are linked from `projects.json` in each project's `site` field:

| Project | Link used on the page |
| --- | --- |
| LOCKED OUT | `https://sites.google.com/myfsd.org/lockedout/city-museum-site` |
| Site Mutagen | `https://sites.google.com/myfsd.org/sitemutagen/mutagen` |

Other projects fall back to their GitHub link until you add a `site` value for them.

## Update behaviour

| What you do | When the site changes |
| --- | --- |
| Push to `main` | within about 5 minutes |
| Open `<web app URL>?refresh=1` once | immediately |
| Push webhook (optional, below) | immediately |

To preview a different branch before merging, add a Script Property named `BRANCH` (Project Settings -> Script properties) with the branch name. Remove it to go back to `main`.

### Optional: refresh on every push
1. Edit the value in `setWebhookSecret()`, run it once, then change the value in the file back so the secret is not kept in code.
2. In the GitHub repo: **Settings -> Webhooks -> Add webhook**
   - Payload URL: `<web app URL>?key=<your secret>`
   - Content type: `application/json`, event: **Just the push event**
3. GitHub may show the delivery as a redirect. That is expected: the cache is still cleared.

## Optional: show Google Classroom work

The page already has a **Cybersecurity** section whose coursework list comes from `units` in `projects.json`. To have it fill itself from Classroom instead:

1. In the Apps Script editor, **Services (+) -> Google Classroom API -> Add**.
2. In `Code.gs`, set `CLASSROOM: true` (and, if you only want one class, `CLASSROOM_COURSE_MATCH: 'Cyber'`).
3. Add these to `oauthScopes` in `appsscript.json`:
   - `https://www.googleapis.com/auth/classroom.courses.readonly`
   - `https://www.googleapis.com/auth/classroom.coursework.me.readonly`
   - `https://www.googleapis.com/auth/classroom.student-submissions.me.readonly`
4. Redeploy (Deploy -> Manage deployments -> edit -> New version) and approve the permissions.

Things to know before turning it on:
- It runs as **your** account and shows assignment titles, class names, due dates and a status (Assigned / Turned in / Returned). It never reads grades, comments or attachments.
- Anyone who can open the Sites page can see that list. Use `CLASSROOM_COURSE_MATCH` to limit it to one class.
- School accounts can block the Classroom API for Apps Script. If the section stays on the `projects.json` list, that is why, and you can ask your admin or keep editing `classwork` by hand.

## Troubleshooting
- **Blank page in Sites:** open the `/exec` link directly. If it shows an error, run `testFetch` in the editor and read the log.
- **Old content:** open `<web app URL>?refresh=1` once.
- **Repo made private:** add a read-only GitHub token as the Script Property `GITHUB_TOKEN`.
