# Homepage badge snapshots

These SVGs preserve the original Shields badge artwork and use Helvetica Neue for
labels and counts (with Helvetica, Arial and sans-serif fallbacks). Flat badges
use regular labels and semibold counts; Code Stars badges retain bold text. They are the local/offline fallback for the homepage and load even
when JavaScript or Shields is unavailable.

The two profile badges use these local SVGs as templates. The homepage reads
the counts from the existing scheduled JSON files and prepares the images
before displaying the numbers. A failed request or timeout reveals the local
snapshot for the rest of the page view. Local previews and browsers without
JavaScript use the same snapshots.

The profile snapshots were refreshed on 2026-12-16 from the statistics branches.
Publication Code Stars images still use their individual Shields URLs in
`data-badge-source`. The homepage script retains their original typography.

`code-stars-exact.svg` was added on 2026-11-30 using the same badge artwork.
Its fallback count of 9 was verified against the GitHub API for
`JasonW375/EXACT`; the published page refreshes it from the matching Shields endpoint.
