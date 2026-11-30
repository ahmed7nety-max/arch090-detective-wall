# Backend and deployment — 2026-11-30

## Quick deploy

1. Finish the Supabase project, SQL, and editor-user steps below.
2. Run `gh auth login`, then return to this folder in PowerShell.
3. Run `.\site-deploy.ps1`; enter only the requested public connection values.
4. Wait for the script to print the professor and `?edit=1` links.

Chosen: Supabase Free (Postgres + Auth + Realtime + Storage), with GitHub Pages hosting the static site. No framework/build step; the online client loads pinned Supabase JS 2.49.1 from jsDelivr. Empty config uses local mode without that dependency.

## Free-tier evidence and limits

- [Supabase pricing](https://supabase.com/pricing): Free is $0, 500 MB database, 1 GB file storage, 5 GB egress, 200 peak realtime connections and 2 million realtime messages/month. More than two simultaneous editors fit this allowance. Free projects can pause after one inactive week.
- [Official cost controls](https://supabase.com/docs/guides/platform/cost-control): Free does not charge overage; excess usage can be restricted. [Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq) explains restrictions and managing usage instead of upgrading.
- [No-card free-tier listing](https://itsfree.dev/) lists Supabase as no card required. Official pricing confirms the ongoing $0 plan; the signup flow has not been completed here. Keep the organization on Free, do not add a card or paid add-ons. No vendor can promise unchanged terms forever; these are the current published terms checked today.
- [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site): free hosting from a public repository on GitHub Free.
- Implementation references: [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes), [Presence](https://supabase.com/docs/guides/realtime/presence), [Storage policies](https://supabase.com/docs/guides/storage/security/access-control).

## Ahmed's exact setup steps

1. Open https://supabase.com/dashboard/sign-up. Create your account using email or GitHub. Create an organization on **Free** and a new project named `arch090`. Choose a nearby region and save the database password privately. Do not enter payment details or select Pro. Wait for provisioning.
2. Open the project's **SQL Editor → New query**. Paste the complete contents of `site/backend.sql` and run once. This creates the item table, editor membership table, write policies, realtime publication, and public photo bucket.
3. Open **Authentication → Users → Add user → Create new user**. Enter an email controlled by you and a strong, unique team passphrase; enable automatic email confirmation. This is the shared editor login, not your Supabase dashboard login. Copy its user UUID. In Authentication settings, disable new user signups; there is no public signup in this app.
4. In SQL Editor run the following, substituting that UUID:

   ```sql
   insert into public.wall_editors(room,user_id)
   values ('arch090','PASTE-USER-UUID-HERE');
   ```

5. Open the project's **Connect** dialog / **Settings → API Keys**. Copy the Project URL and public **anon** key (legacy tab), or the publishable key. Never copy `service_role` or a secret key. Edit `site/config.js`:

   ```js
   window.WALL_CONFIG = {
     supabaseUrl: 'https://YOUR-PROJECT.supabase.co',
     supabaseKey: 'YOUR-PUBLIC-ANON-OR-PUBLISHABLE-KEY',
     editorEmail: 'YOUR-SHARED-EDITOR-EMAIL',
     room: 'arch090'
   };
   ```

6. Sign in to https://github.com on a free account and run `gh auth login`. The deployment script creates or reuses the public `arch090-detective-wall` repository and uploads the **contents** of `site/` to its root.
7. Run `.\site-deploy.ps1`. It writes the public client configuration, deploys `site/`, enables Pages from **main / (root)**, and waits up to three minutes for the site.
8. Use the professor and `?edit=1` links printed by the script. Each teammate clicks **Edit wall**, enters their own display name and the same team passphrase. Send the passphrase privately; never put it in config, source control, or a URL. Names and cursors are per browser, including three or more browsers using the shared login.
9. Test with three separate browsers/devices. Type on different cards, drag/resize/rotate, add a string, and upload a photo. Confirm all devices converge after reload and that the professor sees updates without editing controls. Confirm anonymous writes are denied by the policies. These account-dependent tests could not be performed by the delegate.
10. If you edited locally first: export `state.json`, configure/deploy, sign in to the online editor, then **Import wall** once. Local and online caches are intentionally separate. For a purely static publication, upload the exported `state.json` next to index.html. Online database overrides take precedence over this seed.

## Behavior and operational notes

All viewers can read the public board and photos. Only the configured authenticated user's membership permits writes; hiding controls is not the security boundary. A public realtime presence channel carries display names and positions only. Presence is informational and is not a verified identity. Board writes always go through database policies. The shared account is intentional to match the shared-passphrase brief; rotate its password if needed.

Changes are last-write-wins per item, with independent records for strings and tombstones for deletions. A photo updates its card. Undo/redo restores one local transaction; restoring a card can overwrite someone else's later edit of that same card. Failed writes remain in a local queue; reconnect/login retries. Uploading new photos requires a live connection. Export before clearing browser data. Photo replacement/deletion does not automatically remove old stored files; remove unused objects manually in Storage if approaching the free quota.

No account was created and nothing was published. SQL, live auth, real three-person syncing, storage upload and deployed Pages remain unverified until the above steps. No payment card is part of this setup. If a provider changes its free terms, stop rather than adding billing details.
