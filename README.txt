WOO TITAN — Play page visual update

This ZIP contains complete replacement files for the current player UI:
- apps/web/app/page.tsx
- apps/web/app/play/page.tsx
- apps/web/app/profile/page.tsx
- apps/web/app/globals.css

The Home and Profile files are included unchanged to keep the existing pages intact.
The Play page now follows the supplied Page 2 reference more closely: amount/multiplier/
quantity controls open in a selection popup, leaving the main page focused on round,
outcome choices, and history.

IMPORTANT: This remains a frontend preview. Balance, round timer, results, history,
and bet submission are placeholder/demo UI. Betting is intentionally disabled.
No backend, database, authentication, wallet, or game settlement code is changed.

On GitHub, replace the matching files with these versions, commit, and wait for Render
to finish deploying. Do not append code to existing files.
