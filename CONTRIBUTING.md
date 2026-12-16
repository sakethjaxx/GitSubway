# Contributing to GitSubway

Use Node.js 22 or newer (the unit test glob needs its test runner), npm, and Git. Run these commands from the repository root.

```sh
npm ci
npm run check
npm test
npm run package
```

Use `npm run watch` while editing. Launch VS Code with `code --extensionDevelopmentPath=.` from the project and open a disposable Git workspace to try changes. Keep Git operations in `src/git`, geometry and journey calculations in `src/graph`, and browser code in `src/webview`.

## Integration tests

Run `npm run test:e2e` with desktop VS Code installed. The runner uses the Windows user installation or `/usr/share/code/code`. Set `VSCODE_EXECUTABLE_PATH` to the full path of the VS Code application executable for other installations. Linux without a display needs `xvfb-run -a npm run test:e2e`.

Two isolated profiles exercise command and view activation separately. The runner creates a temporary Git repository with two branches and a merge, checks commands, tree entries and diff content, then removes the fixture. Add regression tests under `tests/unit` or extend the host suite as appropriate.

## Packaging

Keep runtime dependencies empty. Production builds enforce a combined bundle budget below 150 KB. The smoke suite checks the VSIX file list. Keep screenshots in `docs/` outside the package. Before a public release, add verified repository, homepage and issue URLs and enable VSCE link rewriting for hosted images.

CI runs on Windows and Ubuntu with Node 22. Ubuntu also runs the host suite. Tags matching `v*` upload VSIX artifacts. The workflow does not publish them.
