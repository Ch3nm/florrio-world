# florrio-world

A server-side reconstruction project for the current version of florr.io. It utilizes a fixed, original game client paired with an independent, authoritative C++20 server. Client identity is determined via `data/client.json`, while map data, protocols, game content, and rules are loaded from the corresponding data files for the current version.

## Running Locally

For first-time installation, please refer to the [complete installation and startup guide](INSTALLATION.md). This covers dependency installation, building, launching, and troubleshooting for Windows (via WSL2), Linux, and macOS.

Requirements include Node.js 22+, CMake 3.20+, a C++20-compliant compiler, SQLite3, and the OpenSSL 3.0+ crypto development libraries. The initial build process will automatically download a specific version of the Boost header files.

```sh
npm ci
npm run build
npm start
```

Access the game at **<http://localhost:8490/>** or **<http://127.0.0.1:8490/>**. The default save file is `data/local/guests.sqlite`. You can change the port using the `WORLD_PREVIEW_PORT` environment variable or the `--port` command-line argument.

The default level cap is 200, with a Talent Point (TP) multiplier of 1. You can customize these using `--level-cap` (set between 1 and 320) and `--tp-multiplier` (a positive integer). For example, to set a level cap of 320 and double the TP gain:

```sh
npm start -- --level-cap 320 --tp-multiplier 2
```

These parameters apply only to the current session. After making changes, restart the server and refresh the game page to ensure both the client and server operate under the updated rules. For more details, see [Levels and Talents](docs/talents.md#等级与天赋点).

To run in standalone "Rift" mode, use `npm start -- --rift`. In this mode, the game runs entirely in-memory—no database read/write operations occur, and administrative, registration, or bug-reporting pages are disabled. For information on dual-server deployment and reward redemption, see [Rift Standalone Mode](docs/rift.md). Allow devices on the local network to access the application via the host machine's IP address:

```sh
npm start -- --host 0.0.0.0
# Alternatively, use an environment variable: WORLD_PREVIEW_HOST=0.0.0.0 npm start
```

Then, access `http://<server-IP>:8490/` from other devices. The `--host` flag can also be set to a specific IPv4 or IPv6 address of the host machine; by default, it only listens on `127.0.0.1`. Client discovery and WebSocket connections will automatically follow the page's URL and port.

Static assets can be loaded from a CDN by using the startup parameter `--cdn https://static.example.com/florrio/release-001/`;
if not specified, they will continue to be served by the local server. First, run `npm run export:cdn -- --out build/cdn/release-001`,
then upload the files from the output directory to the specified CDN prefix, maintaining their original structure. For details on the upload manifest, response headers, and update procedures, see [CDN Deployment](docs/cdn.md).
If a CDN resource fails to load or times out, the page will automatically refresh once and fall back to the origin server; for the subsequent 5 minutes, the server-hosted resources will be prioritized.

Map simulation and player projection share a persistent thread pool. The pool prioritizes simulation tasks for each map; idle threads assist with tasks such as petal rotation speeds, activation logic, track layout, damage/contact detection, and candidate generation for entity collisions. The thread pool is also utilized once a single map reaches 512 entities.
When many players are present on the same map, projections are processed in parallel batches. You can limit the number of worker threads using `npm start -- --world-threads 4`, or revert to serial processing by setting `--world-threads 1`.
The default value, `0`, is determined based on the number of hardware cores and tasks, with an explicit upper limit of 64.
Once all maps have completed the same tick, map transitions and projections are processed collectively. For performance benchmarks, see [Parallel Simulation Performance Test](reports/world-parallel-performance-2026-12-10.md). The simulation interval ("tick") and the publication interval ("publish") both default to 30 ms. These can be modified independently each time the application is started:

```sh
npm start -- --tick-ms 30 --publish-ms 60
```

Omitted parameters will revert to their default values, and these startup arguments apply only to the current session. Both values ​​must be positive integers (in milliseconds).
Publication checks occur at the end of each simulation step; therefore, the actual publication frequency cannot exceed the tick frequency.
For performance data based on a 30/60 ms configuration, please refer to the [30 ms Performance Record](reports/world-30ms-compiler-performance-2026-12-10.md).

The dedicated account page is located at **`/register`** and includes tabs for registration, login, and password recovery. The username provided during registration becomes the player's permanent in-game nickname. Upon successful registration or login, an authentication token is saved to `localStorage.cp6_player_id`, and the user is automatically redirected to the game's home page—tokens are never passed via the URL. Legacy login links (e.g., `/?token=...`) remain functional; upon verification, the token is saved to local storage, and the original client is launched. For detailed rules, see [Account Registration and Login](docs/accounts.md).

The administrator page is located at **`/admin`** and shares the same login session as the game. Administrator status is managed via the `guests.is_admin` field in the database. Administrators can view user online status, maps, and guilds; they can also modify inventories, levels, and "Stars," as well as configure global starting petal counts and daily login bonuses. For setup instructions, see [Admin Page](docs/admin.md).

The in-game shop features a rotating selection of ten petals, which refreshes randomly every 20 hours by default. The distribution of rarity tiers and the refresh interval can be configured via the admin page, where manual refreshes can also be triggered. The shop supports purchases using "Stars," as well as locking and unlocking specific offers. Daily login "Stars" are distributed based on the UTC+8 calendar day; the default grant amount is `0`, but this can be enabled via the admin page. For more details, see [Shop and Stars](docs/shop.md).

The bug report page is located at **`/report-bug`**. While all users can view reports, logged-in users and game guests can submit them—with their usernames automatically recorded. Administrators have the authority to update the status of a report or delete it entirely. See [Bug Reports](docs/bugs.md) for details.

## Key Entry Points

- [Original Assets and Extracted Data](reference/52618cae/README.md): Current client snapshot and research materials (historical snapshots each retain their own README).
- [Protocol Documentation](docs/protocol/transport.md): Transport, messaging, and client interfacing.
- [Protocol Versioning Layer](protocol/README.md): Shared build definitions, generated bindings, and upgrade procedures.
- [52618cae Migration & Validation](reports/client-update-52618cae.md): Summary of changes, migration scope, and verification results (historical reports, such as [8dc46ade](reports/client-update-8dc46ade.md), remain as-is).
- [Content Catalog](docs/catalog.md), [World Maps](docs/world-maps.md), and [Economy & Loadouts](docs/economy.md): Overviews of core gameplay mechanics.
- [Rift Standalone Mode](docs/rift.md): Independent startup, session rules, memory state, and reward redemption for the main server.
- [Simulation Contracts](docs/simulation-contract.md) and [Monster/Petal Mechanics](docs/behaviors.md): Runtime rules and calibration parameters.
- [Shop & Stars](docs/shop.md): Configurable rotations, price locking, purchasing, and daily login rewards.
- [Squads, Guilds, and Chat](docs/social.md): Native social features, chat commands, and data persistence/settlement rules.
- [Account Registration & Login](docs/accounts.md): Registration, login, password resets, and compatibility with existing login links.
- [Admin Panel](docs/admin.md): Database administration, user profile management, and global initial petal allocation.
- [Coding Conventions](docs/conventions.md): Development standards.
- [Replay Analysis Tools](tools/recording/README.md): Data recording and WebSocket analysis. ## Common Verification Tasks

```sh
npm run verify:reference  # Verify original game assets
npm run test:wire         # Build and run C++ tests
npm run test:unit         # Run Node.js unit tests
npm run test:browser      # Run browser-based acceptance tests
```

Browser acceptance tests use an installed version of Chrome (the path can be specified via the `WORLD_BROWSER` environment variable); reports are saved to `reports/local/`. For other available commands, please refer to [package.json](package.json).
Browser test cases are named by functionality—for example: `--case session-*`, `--case multiplayer`, `--case map-garden`, or `--case portals`. Use `--case '*'` to run all available test cases.
`npm run verify:standalone` performs a build, test, and launch of the host environment within a clean directory—free from historical build plans, compiled artifacts, or files from adjacent repositories.

The GitHub Actions [CI workflow](.github/workflows/ci.yml) executes CTest, Node.js tests, Python-based tool/data tests, and browser acceptance tests—as well as verifying a standalone build—whenever code is pushed, a Pull Request is opened, or the workflow is triggered manually. (This excludes the `cdn` branch, which contains only static assets.) Browser test scripts are automatically discovered and partitioned into four groups; all groups share the same host build, with the primary browser acceptance suite running via `--case '*'`. Test reports, screenshots, and logs can be downloaded from the workflow's "Artifacts" section.
Each test category is executed independently. If native (C++) tests fail, the built host remains available for subsequent Node.js and browser tests. Within each browser test group, execution continues even if individual scripts fail. Finally, an "All test results" task aggregates the outcomes from every category and browser script; if any category fails, the overall CI check is marked as failed.
The CI process does not execute protocol-related tests (found in `tests/protocol-spec.test.mjs`) or recording-analysis tests (located under `tests/recording/`), nor does it rely on research evidence or private recordings that are not tracked under version control.

Original game assets remain the property of their respective rights holders and are used solely as input for compatibility research. Font licenses are preserved alongside the snapshots.
