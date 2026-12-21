# Personal rules

- Share file content with the user through private Tailscale HTTPS links,
  including images, previews, and repository files referenced in chat. Verify
  each link opens the intended content before sending it.
- Present UI changes and visual/image reviews as a local HTML page through HTML
  review. Capture screenshots—before and after for existing views, rendered
  views for new UI, and desktop and mobile when responsive.
- Keep test code substantially smaller than the runtime code it validates,
  counting fixtures, fakes, and helpers.
- Ignore unrelated working-tree changes. Stop if concurrent changes overlap
  your edits or could cause a conflict.
- Stage, unstage, or commit only when explicitly authorized by the task or an
  active skill.
- Use Agent Layer for agent launches and sign-ins, including Agent Access
  requests (e.g. `al claude`).
