# GitSubway

Explore a Git repository as a subway map in VS Code. Each station is a commit. Follow a colored track toward older commits, or look for a hollow ring where branches merge.

## Open the map

Install the local VSIX with **Extensions → Install from VSIX…** in VS Code 1.85 or newer. Git must be on your PATH. Open a workspace and click the GitSubway Activity Bar icon or run **GitSubway: Open Subway Map (Editor Tab)**.

The map opens in the editor. Click a station to inspect its message, author, parents, and references. Drag the divider or focus it and use the arrow keys to resize details. In narrow editors, details appear below the map. Use the minus button to collapse details and the panel icon in the toolbar to reopen them. Right-click for Git actions. Filter by author, subject, hash, or ref. **Milestones** hides ordinary stops. **Load more commits** appears at the bottom while more history is available.

![Subway Map with a merge selected and its inspector open](docs/map.png)

The pulsing **Uncommitted Changes** station shows staged, modified, and untracked file counts. A file can be both staged and modified. Click to see the tracked changes from `git diff HEAD`. Untracked file contents are excluded. Before the first commit, the station has no parent.

## Plan a journey

Alt-click a newer commit, then Alt-click an ancestor. On macOS, use Option-click. GitSubway highlights the shortest route through the loaded history and counts commits and branch changes. If the route is incomplete, clear the filter, load more history, and try again. **Clear route** resets the map.

![Route planner highlighting five commits and one branch change](docs/journey.png)

## Work across repositories

GitSubway checks each workspace folder, its enclosing repository, and immediate child folders. When several repositories are available, choose one in the map header. The selection is saved per workspace. Use **Select Repository** to scan again.

The sidebar lists branches, the 50 most recent commits, and an expanded Actions group. Click a branch to check it out or a commit to view its diff.

![GitSubway sidebar with branches and recent stations](docs/sidebar.png)

## Commands

Search for **GitSubway** in the Command Palette. Fetch, Pull, and Push also appear in the map header and the sidebar Actions group.

| Command | ID | Effect |
| --- | --- | --- |
| Fetch | `gitsubway.fetch` | Download changes from the configured remote. |
| Pull | `gitsubway.pull` | Integrate upstream changes using your Git configuration. |
| Push | `gitsubway.push` | Send commits to the configured remote. |
| Cherry-Pick | `gitsubway.cherryPick` | Apply a selected commit to the current branch. |
| Revert | `gitsubway.revert` | Create a commit that reverses the selected change. |
| Merge into HEAD | `gitsubway.merge` | Merge the selected commit into the current branch. |
| Create Tag | `gitsubway.createTag` | Add a local lightweight tag at the selected commit. |
| Select Repository | `gitsubway.selectRepo` | Switch the map, sidebar, and watcher together. |

You can also refresh the graph, check out a commit, create a branch, compare with a parent, or reset. **Hard reset discards local tracked changes.** If Git reports conflicts, resolve them in Source Control or the terminal.

## Settings

| Setting | Default | Behavior |
| --- | --- | --- |
| `gitsubway.maxCommits` | 1000 | Initial page size, from 50 to 10,000 commits. |
| `gitsubway.autoRefresh` | true | Refresh after Git ref or index changes and editor saves. Use Refresh for external file edits. |
| `gitsubway.rowHeight` | 40 | Minimum row height from 24 to 80 pixels. Compact rows hide the author line. |
| `gitsubway.laneWidth` | 24 | Track spacing from 16 to 48 pixels. |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the local build, unit tests, VS Code host tests, and packaging checks. Screenshots and contributor files live in the source checkout.

[MIT license](LICENSE)
