git# Product Requirements Document (PRD) & Technical Specification

**Project Name:** GitSubway  
**Category:** Developer Tooling / Source Control Management (SCM)  
**Target Environments:** Visual Studio Code Marketplace & Open VSX Registry (Google Antigravity compatible)  
**Status:** Approved for Implementation  
**Version:** 1.0.0  

---

## 1. Executive Summary & Problem Statement

### 1.1 Problem Overview
Modern software engineering teams balance complex branching strategies—feature flags, trunk-based developments, short-lived hotfix branches, and rebase cascades. Existing IDE-based Git visualization tools fall into two unhelpful extremes:

1. **Heavyweight Git Suites (e.g., GitLens):** While feature-rich, they suffer from high background CPU/memory overhead, telemetry collection, complex multi-panel UIs, and paywalled visual commit graphs.
2. **Raw Terminal Graphs (`git log --graph --oneline`):** Terminal output cannot be interacted with, wraps unpredictably on multi-branch divergence, and offers zero contextual drill-down without manual SHA copying.

### 1.2 Product Mission
**GitSubway** delivers an ultra-fast, zero-telemetry Git branch visualizer modeled on metropolitan transit maps. It translates complex Directed Acyclic Graphs (DAGs) into distinct, color-coded subway lines connected by smooth Bezier junctions.

### 1.3 Key Success Metrics (KPIs)
* **Cold Boot Latency:** $< 150 \text{ ms}$ to parse and render 500 commits in a warm workspace.
* **Memory Footprint:** $< 25 \text{ MB}$ extension host RAM usage during active graph viewing.
* **Bundle Footprint:** $< 150 \text{ KB}$ packaged VSIX with zero runtime node_modules dependencies.
* **Frame Rate:** Consistent $60 \text{ FPS}$ during continuous vertical scrolling over a virtualized list of 5,000 commits.

---

## 2. User Personas & Core Journeys

| Persona | Primary Goal | Critical Pain Point | GitSubway Solution |
| :--- | :--- | :--- | :--- |
| **Feature Engineer** | Track divergence between local feature branch and `origin/main`. | Forgets how many commits they are ahead/behind remote trunk. | Subway station dots clearly show branch terminus points and remote sync tags. |
| **Tech Lead / Reviewer** | Untangle complex merge trains and rebases before approving PRs. | Terminal line wraps make merge directions ambiguous. | Cubic Bezier junctions distinctly indicate merge-in vs. fork-out trajectories. |
| **Cloud/Remote IDE User** | Work inside cloud instances (Codespaces, Antigravity). | Heavy Webviews lag over remote desktop/browser IPC. | Pure inline SVG and virtual DOM ensure lightweight rendering without canvas canvas lag. |

---

## 3. System Architecture & Data Pipeline

GitSubway operates as a zero-dependency extension orchestrating a headless Git process and rendering output via a sandboxed VS Code Webview.

```
┌────────────────────────────────────────────────────────┐
│               VS Code Extension Host                   │
│                                                        │
│  [Git Subprocess Worker]                               │
│         │ (child_process.execFile)                     │
│         ▼                                              │
│  [Delimited Binary Stream Buffer]                      │
│         │ (Unit / Record Separators)                   │
│         ▼                                              │
│  [DAG Parse & Normalizer]                              │
│         │ (postMessage JSON)                           │
└─────────┼──────────────────────────────────────────────┘
          │
          ▼
┌────────────────────────────────────────────────────────┐
│             Sandboxed Webview Container                │
│                                                        │
│  [Greedy Lane Allocation Engine]                       │
│         │ (Computes column indices & track paths)      │
│         ▼                                              │
│  [SVG Subway Track Compositor]                         │
│         │ (Dual-layer rendering: tracks + nodes)       │
│         ▼                                              │
│  [Virtualized Metadata Scroller]                       │
│         │ (Syncs row DOM nodes with SVG track offsets) │
│         ▼                                              │
│  [Interactive Flyout Inspector]                        │
└────────────────────────────────────────────────────────┘
```

### 3.1 Headless Data Extraction Pipeline
To prevent escaping bugs and unhandled exceptions caused by quotes, brackets, and emojis in commit messages, data is requested using standard ASCII boundary delimiters:

* **Record Separator (`RS`):** `\x1e` (demarcates complete commits)
* **Unit Separator (`US`):** `\x1f` (demarcates fields within a commit)

```bash
git log --all --format=format:%h%x1f%H%x1f%p%x1f%an%x1f%cr%x1f%d%x1f%s%x1e -n 500
```

Field order:
1. Short Hash (`%h`)
2. Full Commit Hash (`%H`)
3. Parent Hashes (`%p`)
4. Author Name (`%an`)
5. Relative Date (`%cr`)
6. Ref Names / Decoration (`%d`)
7. Subject Line (`%s`)

---

## 4. Functional Requirements

### 4.1 P0 (Must Have - MVP Foundation)
* **FR-01: Headless DAG Ingestion:** Stream and parse Git commit histories asynchronously without freezing the UI thread.
* **FR-02: Subway Track Routing:** Assign commit nodes to parallel lanes using a greedy lane-packing algorithm. Forks curve outward, merges curve inward, and straight lines maintain lane stability.
* **FR-03: Semantic Badging:** Distinguish between local branches, remote trackers (`origin/*`), and tags (`tag: v1.0.0`) using color-coded badge pills.
* **FR-04: Commit Inspector Panel:** Clicking any commit displays an inspector card showing full commit SHA, commit author, timestamp, parent links, and complete message.

### 4.2 P1 (Should Have - Operational Enhancements)
* **FR-05: Real-Time File System Watcher:** Listen to changes in `.git/HEAD` and `.git/refs/` to automatically trigger lightweight graph invalidations when a commit, checkout, or merge occurs in the terminal.
* **FR-06: Direct SCM Action Menu:** Right-click context menus on commit stations:
  * Checkout commit / branch (`git checkout <sha>`)
  * Create new branch at station (`git checkout -b <name> <sha>`)
  * Copy short / full SHA to clipboard
  * Reset current branch to node (`git reset --soft` or `--hard`)
* **FR-07: In-Memory Search & Filtering:** Real-time search bar filtering commits by branch name, author, message regex, or specific commit hashes.

### 4.3 P2 (Nice to Have - Advanced Workflows)
* **FR-08: Side-by-Side Diff Trigger:** Double-clicking any commit opens VS Code's native file comparison view (`vscode.diff`) against its primary parent.
* **FR-09: Stash Branch Loops:** Display Git stash entries as temporary dashed loops that branch out and rejoin their base commit.

---

## 5. UI/UX Design System & Layout Tokens

The design follows a high-contrast dark palette inspired by physical rapid transit systems (e.g., London Tube, Tokyo Metro, NYC Subway).

### 5.1 Design Tokens

| Token | Value | Purpose |
| :--- | :--- | :--- |
| `--track-blue` | `#38BDF8` | Trunk / Primary branch (`main` or `master`) |
| `--track-purple` | `#A855F7` | Secondary feature branch line |
| `--track-green` | `#22C55E` | Tertiary feature branch line |
| `--track-amber` | `#F59E0B` | Hotfix / Maintenance line |
| `--track-pink` | `#EC4899` | Staging / Experimental line |
| `--track-cyan` | `#06B6D4` | Release candidate line |
| `--row-height` | `40px` | Uniform vertical line spacing |
| `--lane-width` | `24px` | Horizontal column separation |
| `--station-radius` | `5px` | Station stop circle radius |
| `--track-weight` | `2.5px` | Subway line stroke width |

### 5.2 Subway Geometry & Curve Mathematics
When connecting a child commit node at $(x_1, y_1)$ to an ancestor commit node at $(x_2, y_2)$:

1. **Straight Track ($x_1 = x_2$):** Rendered as an SVG `<line>`:
   $$(x_1, y_1) \longrightarrow (x_2, y_2)$$

2. **Branch Fork / Merge Track ($x_1 \neq x_2$):** Rendered as a cubic Bezier curve:
   $$\mathbf{B}(t) = (1-t)^3 \mathbf{P}_0 + 3(1-t)^2 t \mathbf{P}_1 + 3(1-t)t^2 \mathbf{P}_2 + t^3 \mathbf{P}_3, \quad t \in [0, 1]$$
   Where:
   * $\mathbf{P}_0 = (x_1, y_1)$ (Child station center)
   * $\mathbf{P}_1 = \left(x_1, y_1 + \frac{y_2 - y_1}{2}\right)$ (Vertical exit guide)
   * $\mathbf{P}_2 = \left(x_2, y_1 + \frac{y_2 - y_1}{2}\right)$ (Lane alignment guide)
   * $\mathbf{P}_3 = (x_2, y_2)$ (Parent station center)

This curve geometry ensures lines exit vertically from nodes before transitioning across columns, preventing jagged diagonal lines.

---

## 6. Non-Functional Requirements & Security

### 6.1 Performance Bounds
* **DOM Virtualization:** Only rows within the viewport plus an overscan buffer of $\pm 10$ rows are mounted to the DOM tree.
* **Buffer Safety:** Hard limit child process stdout buffers to $8 \text{ MB}$. If output exceeds this threshold, the command automatically degrades to the most recent 1,000 commits with a notification banner.

### 6.2 Security Posture
* **Zero Outbound Requests:** GitSubway makes no network calls. It requires no API tokens, external dependencies, or telemetry services.
* **Strict Webview CSP:** The webview enforces a rigid Content Security Policy:
  ```text
  default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;
  ```

---

## 7. Implementation Roadmap & Release Plan

```
Phase 1: Alpha Core (Days 1–3)
├── Git process runner with fallback detection
├── In-memory greedy lane allocator
├── SVG track and node rendering engine
└── Read-only metadata row list

Phase 2: Interaction Layer (Days 4–7)
├── Commit details slide-out drawer
├── Branch, HEAD, and tag badges
├── Watcher for automatic refresh on file change
└── Keyboard navigation (Up/Down arrow selection)

Phase 3: Production Hardening (Days 8–10)
├── Context menu actions (checkout, branch creation)
├── Webview theme variable binding (VS Code native colors)
├── Marketplace bundle optimization (esbuild target)
└── Open VSX Registry deployment for Antigravity & VSCodium
```