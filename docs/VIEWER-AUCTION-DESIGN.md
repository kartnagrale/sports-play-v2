# Viewer auction design

Implemented from the supplied `Viewer auction view.png`, `Viewer_sold_card.html`, celebration MP4 and `sold sound.mp3` in the user's reference folder.

- `/auction/broadcast` uses the full viewport with the navy-and-gold three-column viewer layout. The normal `/auction` route uses this layout for read-only roles and retains the existing controls for administrators and captains. The existing navigation/tenant access checks still apply.
- The board displays the actual current player, confirmed bid, remaining players, timer, team purses, roster counts and gender requirements. On small screens the player appears first, followed by the leaderboard and purses. The squads link opens `/teams`.
- The state payload adds `currentTeamBids` so the leaderboard can show each team's current-player bid even when it has fallen outside the 50-entry recent feed. `teamBidLimits` uses the existing server calculation, including money reserved for unfilled roster slots. No bidding rule is changed by these presentation fields. Older responses can still render using the recent-history/purse fallbacks.
- `PLAYER_SOLD` opens the supplied gold-framed card with the actual player, winning team and amount. The supplied media are served locally from `frontend/public/media/auction`. Duplicate sale events do not replay the same celebration.
- The sold card closes with its button, Escape, backdrop click or after 12 seconds. The audio control supports pause/play; if the browser blocks autoplay, it can be started explicitly. The popup traps keyboard focus, restores focus when closed and stops audio/particle work on dismissal. Reduced-motion preferences disable video autoplay and decorative motion.

The dashboard and sold card were visually checked at 1600×900 and 390×844 using a temporary fixture page, including live-bid reordering, real media loading, audio pause, and Escape dismissal. The temporary page was removed after verification. Three leaderboard tests cover undone/other-player filtering, stable ordering and bids absent from the recent feed:

```powershell
cd frontend
node --experimental-strip-types --test tests/viewer-auction.test.mjs
```

Validation: all three tests passed; TypeScript passed; `next build --no-lint` completed successfully, including both auction routes; Maven `-DskipTests package` passed, including Java/test compilation. ESLint could not run because this checkout's installed dependencies lack `eslint` and `eslint-config-next`; no lint success is claimed. Docker was not running, so no real database/WebSocket deployment regression was performed for this change. The visual checks used fixture state, not a real sale.

This work extends the existing uncommitted auction-turn changes in the current checkout. It does not copy those changes into a different deployment worktree, deploy containers, reset a database or publish Git changes.
