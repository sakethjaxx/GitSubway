# GitSubway 🚇

**Ultra-fast, zero-dependency Git commit graph visualizer styled as a metropolitan transit map.**

GitSubway transforms complex Git DAG histories into intuitive, elegant subway maps. Featuring greedy lane allocation, smooth cubic Bezier curve junctions, station interchange taxonomy, a 60 FPS sandboxed virtualized scroller, and interactive journey planning.

---

## ✨ Features

- 🚇 **Transit Map DAG Topology**: Visualizes branches, merges, and stashes as vibrant metro lines with interchange hubs and terminus stations.
- 📐 **Greedy Lane Allocation**: Minimizes track crossings and optimizes visual clarity using discrete column assignment and trunk pinning.
- 〰️ **Smooth Cubic Bezier Curves**: Connects parent and child commits using mathematical Bezier paths with guaranteed vertical exits before lane transfers.
- ⚡ **Virtualized Scroller (60 FPS)**: Mounts visible rows with dynamic overscan buffers, ensuring silky-smooth scrolling across 5,000+ commits with under 25 MB RAM consumption.
- 🔍 **Interactive Inspector & Real-Time Search**: Instant in-memory filtering by branch, author, hash, and regex message queries, with a slide-out commit flyout drawer.
- 🗺️ **Transit Journey Planner**: Calculates optimal transit paths between any two commits, displaying station stops and line interchanges.
- 🛠️ **Seamless SCM Workflows**: Checkout commits, branch creation, reset operations, and native side-by-side diffing directly from station context menus.
- 🚀 **Zero Runtime Dependencies**: Ultra-lean extension bundle (< 150 KB VSIX) powered by an optimized esbuild dual-pipeline.

---

## 🚀 Getting Started

### Opening GitSubway
1. Open any Git repository in VS Code.
2. Click the **GitSubway** icon in the Activity Bar, or run the command:
   ```
   GitSubway: Open Subway Map
   ```
3. Use the top navigation bar to filter branches, search commits, or trigger a manual refresh.

---

## ⚙️ Extension Settings

Configure GitSubway via **Settings** (`Ctrl+,` or `Cmd+,` searching for `gitsubway`):

| Setting | Default | Description |
|---|---|---|
| `gitsubway.maxCommits` | `1000` | Maximum number of commits fetched and rendered in the transit map (50 – 10,000). |
| `gitsubway.autoRefresh` | `true` | Automatically refresh the transit map upon changes to `.git/HEAD` or `.git/refs/`. |
| `gitsubway.rowHeight` | `40` | Spacing (in pixels) allocated per commit row (24 – 80 px). |
| `gitsubway.laneWidth` | `24` | Horizontal spacing (in pixels) between transit tracks (16 – 48 px). |

---

## 📋 Requirements

- **VS Code**: Version `1.85.0` or higher.
- **Git**: Git CLI installed and available in system `PATH`.

---

## 📄 License

GitSubway is open-source software licensed under the [MIT License](LICENSE).
