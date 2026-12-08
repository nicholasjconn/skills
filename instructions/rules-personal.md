# Personal rules

- Share file content with the user through private Tailscale HTTPS links,
  including images, previews, and repository files referenced in chat. Verify
  each link opens the intended content before sending it.
- Include Playwright screenshots when presenting UI changes for review—before
  and after for existing views, and desktop and mobile when responsive.
- For AWS SSO, send
  `https://<profile-portal-host>/start/#/device?user_code=<live-code>`.
- Keep test code substantially smaller than the runtime code it validates,
  counting fixtures, fakes, and helpers.
- Ignore unrelated working-tree changes. Stop if concurrent changes overlap
  your edits or could cause a conflict.
- Stage, unstage, or commit only when explicitly authorized by the task or an
  active skill.
