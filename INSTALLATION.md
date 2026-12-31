# Fresh Installation and Startup

This guide covers how to install `florrio-world` from scratch and run it locally, with specific instructions for Windows (via WSL2), Linux, and macOS. Once set up, you can access the original client by opening `http://localhost:8490/` in your web browser.

The project runs both a local Node.js HTTP/WebSocket proxy and a C++20 server; executing `npm start` will automatically launch both components.

## Prerequisites

| Dependency | Requirements & Purpose | How to Obtain |
| --- | --- | --- |
| Git | For fetching the project source code | Linux package manager; macOS Command Line Tools |
| Node.js & npm | Node.js **version 22 or higher**; npm is included with Node.js | Use `nvm` (on Linux/WSL) or Homebrew (on macOS) to install Node.js 22 |
| CMake | **Version 3.20 or higher** | System package manager or Homebrew |
| C++ Compiler & Build Tools | A compiler supporting **C++20**, plus build tools like Make | `build-essential` on Ubuntu; Xcode Command Line Tools on macOS |
| SQLite3 Development Libraries | Includes header files and linkable libraries for local data storage | `libsqlite3-dev` on Ubuntu; `sqlite` via Homebrew |
| OpenSSL Development Libraries | **Version 3.0 or higher** (requires the Crypto component) | `libssl-dev` on Ubuntu; `openssl@3` via Homebrew |
| Boost Header Files | Project is locked to **version 1.86.0** | Automatically downloaded and verified during the initial CMake configuration; no manual installation required |
| Web Browser | Must support WebAssembly/WebGL (e.g., Chrome or Edge) | Official browser installation channels; Windows users can use the pre-installed Edge |

An internet connection is required for the initial installation to fetch the source code, npm packages, and Boost. SQLite is an embedded database, so no separate database service needs to be started. Python 3 is used for maintenance tasks—such as map compilation, data generation, and replay analysis—but is not required for standard builds or startup. ## Windows: Using WSL2 + Ubuntu

This tutorial uses the Linux toolchain within WSL2 to run the service, which can then be accessed via a Windows web browser. Please note that this is not a guide for building natively using PowerShell or MSVC.

### 1. Installing WSL2

Ensure you are using Windows 11, or Windows 10 version 2004 (build 19041) or higher. Open **PowerShell** as an administrator and execute the following command:

```powershell
wsl --install -d Ubuntu-24.04
```

Restart your computer when prompted. Then, open "Ubuntu 24.04" from the Start menu to complete the setup of your Linux username and password. (Note: It is normal for no characters to appear in the terminal while you are typing your password.)

Verify the installation in PowerShell:

```powershell
wsl --list --verbose
```

Confirm that the `VERSION` for `Ubuntu-24.04` is `2`. If it is `1`, run the following command:

```powershell
wsl --set-version Ubuntu-24.04 2
```

If the system indicates that virtualization is not enabled, please refer to the official WSL installation documentation to enable virtualization in your computer's firmware (BIOS/UEFI) and activate the "Virtual Machine Platform" feature in Windows, then try again.

### 2. Installation and Startup in Ubuntu

All subsequent commands—including installation, cloning, building, and starting the service—must be executed within the **Ubuntu terminal**. Follow the [Linux installation steps](#linuxubuntu--debian) provided below. It is recommended to save the project in your Ubuntu home directory (e.g., `~/florrio-world`). Do not mix tools (such as Node.js, npm, or CMake) installed on Windows with those in the Linux environment.

After running `npm start`, keep the Ubuntu terminal open and access the service via a **Windows web browser** at:

```text
http://localhost:8490/
```

In the future, you can launch Ubuntu from the Start menu or by running `wsl -d Ubuntu-24.04` in PowerShell, then proceed with the steps for [daily startup, shutdown, and archiving](#日常启动停止与存档). For official instructions on installing WSL and configuring network access, please refer to the [Microsoft WSL installation documentation](https://learn.microsoft.com/windows/wsl/install) and the [WSL networking documentation](https://learn.microsoft.com/windows/wsl/networking).

## Linux: Ubuntu / Debian

The following guide uses **Ubuntu 24.04 LTS** as an example; it also applies to Ubuntu 24.04 running within WSL2. For other Debian-based distributions, you may use the same package names, but please ensure that the software versions meet the requirements mentioned above. For other Linux distributions, please use your respective package manager to install the equivalent development packages.

### 1. Install Compilation and System Dependencies

Open your terminal and execute the following:

```sh
sudo apt update
sudo apt install -y git curl ca-certificates build-essential cmake libsqlite3-dev libssl-dev
```

Verify that the tools are ready:

```sh
git --version
cmake --version
c++ --version
```

CMake must be version 3.20 or higher. The default toolchain in Ubuntu 24.04 provides the necessary C++20 support and the OpenSSL 3 development libraries.

### 2. Install Node.js 22 and npm

Use the [official nvm project](https://github.com/nvm-sh/nvm) to install and manage Node.js, as the versions provided in distribution repositories are often outdated:

```sh
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh -o /tmp/florrio-world-nvm-install.sh
bash /tmp/florrio-world-nvm-install.sh
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm install 22
nvm alias default 22
nvm use 22
node --version
npm --version
```

`node --version` should output `v22.x.x`. The installation script configures your shell startup files. If `nvm` or `node` cannot be found in a new terminal session, re-run the `export NVM_DIR=...` and `. "$NVM_DIR/nvm.sh"` commands mentioned above, then execute `nvm use 22`. Do not use `sudo npm`.

### 3. Retrieve the Project and Perform the Initial Build

```sh
cd ~
git clone https://github.com/xcx0902/florrio-world.git
cd florrio-world
npm ci
npm run verify:reference
npm run build
npm start
```

If the repository requires authentication, ensure that Git has the necessary access permissions. `npm ci` installs Node.js dependencies based on the lock file; `verify:reference` checks the original client assets included with the repository; the initial `build` step downloads a specific version of Boost and compiles the server along with the native test programs.

Once successfully started, the terminal will display: `World original client: http://localhost:8490/`. Keep the terminal running and open this URL in your local web browser. If you are using Windows or WSL, open the same URL in a web browser on your Windows system.

## macOS

The following steps utilize Xcode Command Line Tools and Homebrew. Since Homebrew installation paths differ between Apple Silicon and Intel-based Macs, the commands below use `brew --prefix` to locate dependencies.

### 1. Install Build Tools and Homebrew

Open "Terminal" and execute:

```sh
xcode-select --install
```

Follow the prompts in the pop-up window to complete the installation of the Command Line Tools. If you are notified that they are already installed, proceed to the next step. These tools include Apple Clang, Make, and Git. If you have not yet installed Homebrew, follow the instructions on the [official Homebrew website](https://brew.sh/) or run the following commands:

```sh
curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o /tmp/florrio-world-homebrew-install.sh
/bin/bash /tmp/florrio-world-homebrew-install.sh
```

Once the installation is complete, execute the commands provided under "Next steps" in the installer's output to configure `brew shellenv`. This ensures that the `brew` command is available in your current terminal session and all future sessions. Then, verify the installations:

```sh
brew --version
clang++ --version
git --version
```

### 2. Install Node.js, CMake, and Development Libraries

```sh
brew install node@22 cmake openssl@3 sqlite
export PATH="$(brew --prefix node@22)/bin:$PATH"
node --version
npm --version
cmake --version
```

The `node@22` executable needs to be added to your `PATH`. The `export` command above applies only to the current terminal session. If you are using the default macOS shell (zsh), add this same line to your `~/.zshrc` file so that Node.js 22 is available in new terminal sessions. If you are using a different shell, add it to the corresponding shell configuration file.

### 3. Clone the Project and Perform the Initial Build

```sh
cd ~
git clone https://github.com/xcx0902/florrio-world.git
cd florrio-world
npm ci
npm run verify:reference
cmake -S . -B build/world/native -DCMAKE_BUILD_TYPE=Release \
-DOPENSSL_ROOT_DIR="$(brew --prefix openssl@3)" \
-DCMAKE_PREFIX_PATH="$(brew --prefix sqlite)"
cmake --build build/world/native --parallel 4
npm start
```

During the initial configuration, we explicitly provide the paths for OpenSSL and SQLite (installed via Homebrew) to help CMake locate these development libraries. These two CMake commands handle the configuration and compilation steps equivalent to `npm run build`, with the output also placed in `build/world/native/`. As long as the locations of your dependencies remain unchanged, you can simply use `npm run build` moving forward; CMake will retain the search paths in its cache.

Keep the terminal running and open `http://localhost:8490/` in your browser.

## Routine Startup, Shutdown, and Archiving

After installation is complete...

Once setup is complete, you can start the project again by running the following commands in the project root directory:

```sh
cd ~/florrio-world
npm start
```

If you cloned the repository to a different location, please use that actual directory path. The entry point automatically launches the C++ server and proxies client connections, so there is no need to open a separate terminal to start `world_host` manually. Compiled artifacts must already exist; if you modify the C++ source code, run `npm run build` first.

- **Access URL**: Use `http://localhost:8490/` or `http://127.0.0.1:8490/` on your local machine. For other devices, use the configured listening IP address. Please access the game via the HTTP service; do not open `web/index.html` by double-clicking the file directly.
- **Starting the Game**: Follow the prompts in the original client to proceed as a guest. If a "Passkey" prompt appears, you can select the native "Skip" option. For details on using Passkeys, see [Passkey Registration and Login](docs/protocol/passkeys.md); when accessing via the HTTP IP, please use the guest flow.
- **Stopping the Service**: Press `Ctrl+C` in the terminal where `npm start` is running. The entry point will shut down the local proxy and its C++ child process.
- **Server Save Data**: By default, this is stored in `data/local/guests.sqlite` within the project directory; the file is created upon the first run. To back up your data, stop the service first, then copy the entire `data/local/` directory. Since guest accounts also rely on local browser data, ensure you use the same browser configuration and access URL when restoring the database.
- **WSL File Location**: For example, `~/florrio-world/data/local/` in a Linux environment. You can run `explorer.exe .` from within that directory to open it in Windows File Explorer.
- **Listening Scope**: The Node.js entry point binds to `127.0.0.1` by default. You can specify a different listening IP using the `--host` flag or the `WORLD_PREVIEW_HOST` environment variable. The C++ backend is proxied by the entry point and continues to use an automatically assigned loopback port. - **Registration Protection**: New account registrations via `/register` require a CAPTCHA. The CAPTCHA is valid for 5 minutes and expires after a single verification. The application itself does not enforce a registration cooldown per IP or rate-limit CAPTCHA refreshes; anti-spam measures are handled at the Nginx layer based on the client's actual IP address—see [Registration Rate Limiting (Nginx)](docs/accounts.md#nginx-注册防刷). CAPTCHAs are stored independently using random IDs and are not bound to specific IP addresses, ensuring that multiple users accessing via the same proxy do not overwrite each other's CAPTCHA data. Login, password reset, and in-game guest/Passkey flows are unaffected by this registration CAPTCHA. CAPTCHAs are stored only in-memory and are cleared upon process restart.

### Standalone Rift Mode

The same build can be launched in "Rift" mode using `npm start -- --rift`. In this mode, the application does not read from or write to any SQLite databases, nor does it provide administrative, registration, or bug-reporting pages. When running alongside the main server, a different port must be specified—for example: `npm start -- --rift --port 8492 --rift-main-url http://localhost:8490/`. Once a session concludes, defeated players must select "Continue" and have their client confirm a return to the main menu. The process will shut down only after all players have exited the game or disconnected, and all reward credentials have been confirmed as received. For configuration details regarding deployment, respawning, and reward public keys, see [Rift Standalone Mode](docs/rift.md).

### Cleaning Up Legacy Save Data

When an existing save file is opened for the first time in a newer version of the server, it is automatically upgraded to v31. This process deletes five specific database tables—`pickup_outbox`, `pickup_operations`, `mob_defeat_events`, `economy_operations`, and `npc_operation_results`—along with all their historical records. Player inventory, experience, cumulative kill counts, NPC cooldowns, and forging ownership remain persisted. Upon restart, players will recover their items through a full inventory synchronization; however, legacy "item pickup" animations will not be re-triggered.

The game process manages these five categories of records in-memory, attempting to purge completed records (that do not require retries) every 10 seconds. The main connection thread and the reward thread share the same cache. Each save file should be served by only one game process at any given time. Pages released by deleting tables can be reused by SQLite, meaning the file size may remain unchanged. After an upgrade, you can run `npm run db:cleanup` to preview—in read-only mode—the space occupied by free pages, rows with zero-balance inventory, and expired guild invitations. To shrink the file, stop all services using the save file, then run `npm run db:cleanup -- --apply`. For custom save files, you can append `--db /path/to/guests.sqlite` after the `--` separator. The script acquires an exclusive lock, creates a backup of the current save file in a `backups/` directory next to the database, and performs a `VACUUM` operation after cleanup. Compaction can also be performed even if only free pages are present.

The offline tool also supports save files from versions v6 through v30. For these versions, the script performs additional cleanup: it removes delivered loot notifications, settled "old-world" loot and kill-deduplication records, session-based economic transactions (along with their corresponding NPC outcomes), and "Sacrifice" operations. Pending loot deliveries (and their associated ledgers) that are still required by older server versions, as well as operation keys in other formats, are preserved until the migration to v31.

Both the preview and the actual cleanup process will report any existing foreign key anomalies within the save file. Before committing changes, the script compares the anomalies present before and after the cleanup; if any new anomalies are detected, the entire operation is rolled back. If legacy anomalies persist after the cleanup, the script will list the affected tables and the number of affected entries—for example, "bug reward" vouchers linked to missing administrator profiles will be preserved, and a notification will be provided.

### Changing the Port

In a terminal on Linux, macOS, or WSL, run:

```sh
WORLD_PREVIEW_PORT=8492 npm start
```

Then, access `http://localhost:8492/`. This is the entry port for browser access; the C++ backend is automatically assigned a local port by the entry service, requiring no additional configuration.

### Specifying a Listen IP (Allowing LAN Access)

```sh
npm start -- --host 0.0.0.0 --port 8490
```

`0.0.0.0` instructs the application to listen on all available IPv4 network interfaces. Assuming the server's LAN IP is `192.168.1.20`, other devices can access it via `http://192.168.1.20:8490/`. You can also restrict the server to listen only on that specific network interface:

```sh
npm start -- --host 192.168.1.20
# Alternatively, using environment variables (command-line arguments take precedence)
WORLD_PREVIEW_HOST=0.0.0.0 WORLD_PREVIEW_PORT=8490 npm start
```

For IPv6, use `npm start -- --host ::1` and access it via `http://[::1]:8490/`; to listen on all IPv6 interfaces, use `--host ::`. The browser, service discovery, and WebSocket all utilize the same address and port, so clients do not need to manually enter the server's IP.

If you need to run the C++ host directly, the corresponding listening parameters are: `build/world/native/world_host --host 127.0.0.1 --port 8491`. For routine operation, continue using `npm start`, which leverages the Node.js entry point to provide the original client assets.

### Modifying the Level Cap and Talent Point Multiplier

```sh
npm start -- --level-cap 320 --tp-multiplier 2
```

The default value for `--level-cap` is `200` (valid range: `1–320`), and the default for `--tp-multiplier` is `1` (must be a positive integer).
These parameters can be set individually; they are also supported when running `world_host` directly. The values ​​currently in effect are displayed in the startup logs and under `levelCap` and `tpMultiplier` in the `/world/health` endpoint. After changing the configuration, simply refresh the client—no modifications to the original Wasm files are required.
Lowering the level cap will not remove any existing experience points. For details on how talent points are calculated and how existing save data is handled, please refer to [Levels and Talent Points](docs/talents.md#等级与天赋点). ### Modifying Simulation and Publication Intervals

Both the `tick` and `publish` intervals default to 30 ms. You can specify custom values ​​for each at startup:

```sh
npm start -- --tick-ms 30 --publish-ms 60
```

`--tick-ms` defines the simulation step duration, while `--publish-ms` sets the interval for broadcasting the world state to clients; both must be positive integers (in milliseconds). Omitted parameters will revert to their default values, and these settings apply only to the current execution. Since publication checks occur at the end of a simulation step, the actual publication frequency cannot exceed the tick frequency. These parameters are also supported when running the C++ host directly. The startup logs—specifically `simulation.stepMs` and `publishMs`—will display the values ​​currently in effect.

### Verifying the Installation

From the project root directory, you can run the following commands in a separate terminal:

```sh
npm run verify:reference
curl --fail http://localhost:8490/world/health
```

The second command requires the service to be running; if you have changed the port, ensure the address is updated accordingly. It should return a JSON object containing the server's health information:

- `buildTime`: The UTC timestamp (ISO 8601) of the server build, along with the `buildType` and `compiler` used.
- `sourceSha256`: A list of SHA256 hashes for individual files (relative to the repository root), covering C++ source and header files within the `server/` directory, as well as CMake configurations and dependency lock files. These hashes are embedded into the binary during the build process; the runtime does not depend on the source directory. Incremental builds will refresh these values, while the original `buildTime` is preserved if both the source code and build identity remain unchanged. If `SOURCE_DATE_EPOCH` is set, the build will use that timestamp to support reproducible builds.
- `environment`: Details regarding the current operating system, kernel release, kernel version, and CPU architecture.
- `cpu`: Information on the CPU model, as well as the number of logical and physical cores. If a model cannot be detected, it is reported as `unknown`; if the core count cannot be determined, it is reported as `null`. This is supported on macOS and Linux (including WSL2).
- `worldThreads`: The upper limit for parallel threads used for both world simulation and player projection; in automatic mode, this value is resolved to a specific integer. `worldWorkerThreads` represents the number of worker threads currently created; multiple worker threads may also be utilized for scenarios involving multi-user projection within a single world.
- `cpu.usagePercent`: The overall CPU utilization of the host machine (`0`–`100`). `cpu.cores` lists the `id` and `usagePercent` for each logical core—this metric covers the entire host, not just the current service process. System counters are read every second, and utilization is calculated based on the ratio of "busy" time between two consecutive samples; on Linux, both `idle` and `iowait` states are considered "idle." `sampleWindowMs` indicates the actual duration of the sampling window, while `sampleAgeMs` represents the time elapsed since the sample was taken. If the first sampling window has not yet completed or data is unavailable, the utilization value will be `null`. The API returns the most recent sample without waiting for a new one to be collected.

Administrators can view thread, CPU, and execution time metrics on the "Performance" page under `/admin`. This page refreshes every 2 seconds while visible.
The data API endpoint is `GET /world/admin/performance`, which requires the same Bearer authentication used for the admin interface and is accessible only to administrators.
The definitions for thread and CPU fields are consistent with those used in the health check API.

`tick` tracks the duration of a single simulation step across all loaded worlds (including time spent waiting for parallel worker threads).
`publish` tracks the duration of a single "publish" cycle, covering state projection for all connected clients and the enqueuing of data for transmission (excluding time spent waiting for asynchronous network I/O).
Both metrics are recorded independently using a monotonic clock. The `budgetMs` value corresponds to the effective `--tick-ms` or `--publish-ms` configuration, respectively.
Up to 65,536 samples are retained for each metric over the last 60 seconds. Percentiles (`p50Ms`, `p95Ms`, `p99Ms`) are calculated using the "nearest-rank" method.
`overBudgetPercent` represents the percentage of samples where the execution time strictly exceeded the budget (`0`–`100`); the API also provides the total count of samples (`samples`) and the count of samples that exceeded the budget (`overBudgetSamples`).
If no samples are available, the percentile and "over-budget" percentage values ​​will be `null` (rather than displayed as zero). For further verification:

```sh
npm run test:unit
npm run test:wire
```

For automated browser-based acceptance testing (`npm run test:browser`), you must have Chrome installed; you can specify the path to the executable using the `WORLD_BROWSER` environment variable. Standard startup does not require running these automated browser tests, nor is it necessary to download the Playwright browser binaries.

## FAQ

| Issue | Solution |
| --- | --- |
| `node`, `npm`, or `cmake` not found, or Node.js version is below 22 | Install the required tools for your system and add them to your PATH. For WSL, use the Linux-native versions; for macOS, ensure the PATH includes `node@22`. |
| CMake cannot find SQLite3 or OpenSSL | On Ubuntu, install `libsqlite3-dev` and `libssl-dev` (command-line tools alone are insufficient). On macOS, re-run the configuration command, specifying `OPENSSL_ROOT_DIR` and `CMAKE_PREFIX_PATH`. |
| Boost download times out or fails | Verify that you can access `archives.boost.io` and retry the build; alternatively, use the offline archive method provided below. |
| `world_host` fails to start with an `ENOENT` error | Ensure you are running the command from the project root and that the build was successful; check if `build/world/native/world_host` exists. Windows users should follow the WSL setup instructions. |
| `EADDRINUSE` | The port is already in use. Stop the process occupying the port, or switch to a different port using `WORLD_PREVIEW_PORT=8492 npm start`. |
| Page remains stuck on "Loading" | Confirm that the service is still running in your terminal and that you are using the client associated with the current startup entry point. Check the output of `verify:reference` and any errors in your browser's console. |
| Original asset verification fails or files are missing | Restore the `reference/` files from the same commit and re-run `npm run verify:reference`. Do not replace the snapshots with JS/WASM files from a different version. |
| Build process terminates due to insufficient memory | Reduce concurrency by running `cmake --build build/world/native --parallel 1`. |
| Health check passes in WSL, but the page won't open in a Windows browser | Check for port conflicts on Windows, proxy settings, or issues with WSL localhost forwarding; refer to the WSL networking documentation provided above. |

### Using a Pre-downloaded Boost Archive

On a machine with internet access, download **`boost_1_86_0.tar.bz2`** from the official URL specified in the project's lock file (`cmake/dependencies.lock.json`). Keep the archive in its original format and copy it to the target machine. During configuration, provide the absolute path to the file, for example:

```sh
cmake -S . -B build/world/native -DCMAKE_BUILD_TYPE=Release \
-DWORLD_BOOST_ARCHIVE=/absolute/path/to/boost_1_86_0.tar.bz2
cmake --build build/world/native --parallel 4
npm start
```

Replace `/absolute/path/to/boost_1_86_0.tar.bz2` with the actual file path; if the path contains spaces, enclose it in double quotes. For the initial configuration on macOS, you must also include the OpenSSL/SQLite parameters mentioned earlier. CMake will verify the SHA-256 checksum against the lock file; this method only replaces the Boost download step—all other dependencies must still be installed beforehand.
