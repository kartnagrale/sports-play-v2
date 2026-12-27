# NPL Season 3

The event uses the existing championship, auction, settings, role, team, roster and bid records. Each retained captain is a zero-price member of the XI with no auction ID. The native bid limits therefore reserve ten purchases from the opening purse. Registration roles stay on the public roster. Captain overrides live in the private strategy record keyed by player UUID.

## Setup on a new installation

Use the existing platform schema and apply [the strategy migration](sql/npl3-strategy.sql) as the schema owner. Set the search path to play_neml. For an empty navigation catalogue, enable the local data seeder with the JVM option `-Dnpl.navigationOnly=true` for one launch to load the screen catalogue alone.

For the one-time import, set `NPL_IMPORT_FILE` to a private JSON file outside the repository. Supply `admin`, `participants` and `preferenceOwnerEmail`. Each entry has name, registered email, role and gender (MALE or FEMALE). Only the admin and four captains have login and password fields. Auction entries can have a preference object matching the editor. The importer binds these to generated player IDs for the identified captain. Supply only confirmed responses in draw order. The transaction rejects repeat room codes, duplicate registrations, existing login conflicts and invalid counts. Remove the import setting after success. Run with demo data disabled.

## Private advice

Navigation adds AUCTION_STRATEGY for this room's captains. The authenticated championship strategy endpoint resolves the team from the principal. GET returns the owner's settings, team, base and revision. PUT uses an optimistic revision check. Changes and client-reported recommendations are recorded in auction_strategy_audit. The room has no bid or roster command.

The page refreshes the public state and roster after committed socket events with periodic reconciliation. Outdated revisions, expired turns, stale snapshots and worker failures suspend guidance. An isolated worker searches a bounded set of squad completions, preserving low-cost options for each quota count. It compares buying with skipping and reprices a projected completion in bid increments. This approximation can miss feasible or higher-scoring squads. Prices use manual estimates or public sales and outstanding demand. Simulations replay hypothetical sales against copies of team purses. Neither search nor simulation changes the auction.

## Checks

Run `node --experimental-strip-types --test frontend/tests/npl-strategy.test.mjs` with Node 22. Build the frontend and backend as described in the deployment guide. Test draw, bidding, sale and unsold flows in a separate database before opening the event.