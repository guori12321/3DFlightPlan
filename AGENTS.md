# 3DFlightPlan releases

- Bump the query version on changed JS/CSS references (including changed module imports) to avoid pairing a fresh page with cached assets. Check an existing browser tab after deployment.

- With every user-facing change, review the GitHub About description and README, update the feature overview and usage instructions, and refresh any affected screenshots in the same release. Do not let screenshots drift from the shipped interface.
- Capture the running public UI, not a mock-up. Use the example route from the README. Keep a wide Chase + FAA chart shot over the East Bay hills and a Top + chart shot of the simulated KRHV 31R right downwind. Wait for imagery and terrain, avoid popups, keep attribution and warnings visible, and inspect images for clipping, broken tiles and private information. Keep stable paths under docs/screenshots and descriptive alt text.
- Never publish private ForeFlight captures, personal plans or local-only tools. Run node --test, verify README image links, and check the deployed GitHub Pages viewer after authorized releases.
