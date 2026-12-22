# Data and privacy

Stargaze runs on your machine and works with your project's own files. This is everything it reads, writes and runs.

- **Project files:** Stargaze never changes plan files, specs or code, and never commits, stages or stashes anything. It writes only in `.stargaze/` folders: implementation logs and review files in each change's folder, sent requests in `openspec/.stargaze/requests/` (consider adding that folder to `.gitignore`), and the agent and model of each lane in `openspec/.stargaze/lanes.yaml` once you add a second lane. The default models you choose on the Project page are saved in `openspec/.stargaze/models.yaml`. Other files change only after confirmation: `stargaze init` adds one line to `openspec/config.yaml`, **Archive** runs `openspec archive`, and **Setup** runs `openspec init`. Change groups are only read from `openspec/.stargaze/groups.yaml`.
- **Git:** measuring what changed for a task leaves unreferenced objects in `.git/objects`, which git's normal cleanup removes. Without git, logs are kept without file statistics.
- **Programs:** the OpenSpec CLI for setup, validation and archiving, and the user's own coding agent while a dashboard session runs, one process per running lane. Both run only on request. Finding which agents are installed only looks for their programs and runs none of them. Opening a stopped lane or **Add lane** starts each installed agent for a moment to ask which models it offers, without sending a message.
- **Outside the project:** `stargaze connect` stores the connected session's address in `~/.stargaze/connections/`, readable only by the user. Stargaze also keeps a small file in the system temp folder (`stargaze/<id>.json`) while a dashboard runs, and a short-lived copy of git's index there while a log entry is measured.
- **Network:** no telemetry and no update checks. The only requests go to `127.0.0.1`: to Stargaze itself, to detect a running dashboard, and to the connected agent session's local inbox when a request is sent.
- **Local access only:** the server listens on `127.0.0.1`, so other computers on the network cannot reach it, and it refuses requests from other websites.

See [`openspec-compat.md`](openspec-compat.md) for the supported OpenSpec versions and file conventions.

- **Package size:** the npm package is about 180 kB (520 kB unpacked). About 45 kB of that is the visual design: the JetBrains Mono font (31 kB), the icons, the favicons and their licenses, all served by Stargaze itself.
