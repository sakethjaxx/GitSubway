/**
 * GitSubway design system.
 *
 * Principles
 *  - Neutral zinc surfaces (≈90%), one muted blue accent reserved for the primary action and focus.
 *  - Depth comes from 1px borders, never shadows, glows or blur.
 *  - 4px / 8px spacing grid. Radius 4px (controls) and 6px (panels).
 *  - Inter / system sans for UI; monospace for hashes, counts and timestamps.
 *
 * Theme follows the VS Code color theme through the class VS Code puts on <body>
 * (`vscode-light`, `vscode-dark`, high-contrast variants). Dark is the default.
 */
export const CSS = /* css */ `
:root {
  --gs-font: Inter, Geist, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --gs-mono: "Geist Mono", "JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace;
  --gs-bg: #09090b;
  --gs-surface: #18181b;
  --gs-hover: #1f1f23;
  --gs-active: #27272a;
  --gs-border: #27272a;
  --gs-border-strong: #3f3f46;
  --gs-text: #fafafa;
  --gs-text-2: #a1a1aa;
  --gs-text-3: #85858f;
  --gs-accent: #3b6edc;
  --gs-accent-hover: #3361c4;
  --gs-accent-fg: #ffffff;
  --gs-danger: #e5736e;
  --gs-warn: #d0963a;
  --gs-radius: 6px;
  --gs-radius-sm: 4px;
}
body.vscode-light,
body.vscode-high-contrast-light {
  --gs-bg: #ffffff;
  --gs-surface: #fafafa;
  --gs-hover: #f4f4f5;
  --gs-active: #e4e4e7;
  --gs-border: #e4e4e7;
  --gs-border-strong: #d4d4d8;
  --gs-text: #18181b;
  --gs-text-2: #52525b;
  --gs-text-3: #71717a;
  --gs-accent: #2f5fc4;
  --gs-accent-hover: #264fa6;
  --gs-danger: #c2413c;
  --gs-warn: #a86c0a;
}
body.vscode-high-contrast,
body.vscode-high-contrast-light {
  --gs-border: var(--vscode-contrastBorder, currentColor);
  --gs-border-strong: var(--vscode-contrastBorder, currentColor);
}

*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
html body {
  padding: 0;
  background: var(--gs-bg);
  color: var(--gs-text);
  font: 400 13px/1.4 var(--gs-font);
  -webkit-font-smoothing: antialiased;
}
[hidden] { display: none !important; }
.gs-mono { font-family: var(--gs-mono); font-variant-numeric: tabular-nums; }
.gs-icon { flex-shrink: 0; display: block; }
.gs-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--gs-border-strong); border: 2px solid var(--gs-bg); border-radius: 4px; }
::-webkit-scrollbar-thumb:hover { background: var(--gs-text-3); }
::-webkit-scrollbar-corner { background: transparent; }

/* ── Layout ─────────────────────────────────────────────── */
.gs-root {
  display: flex; flex-direction: column; width: 100%; height: 100%;
  overflow: hidden; background: var(--gs-bg);
  container-type: inline-size; container-name: gs;
}
.gs-header, .gs-filterbar {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px;
  border-bottom: 1px solid var(--gs-border); flex-shrink: 0;
}
.gs-header { min-height: 48px; flex-wrap: wrap; }
.gs-spacer { flex: 1; }
.gs-sep { width: 1px; height: 16px; background: var(--gs-border); flex-shrink: 0; }
.gs-group { display: flex; align-items: center; gap: 4px; }
.gs-branch {
  display: inline-flex; align-items: center; gap: 8px; min-width: 0;
  font-size: 13px; font-weight: 500; color: var(--gs-text);
}
.gs-branch .gs-icon { color: var(--gs-text-3); }
.gs-branch-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }
.gs-meta { font: 400 12px var(--gs-mono); color: var(--gs-text-3); white-space: nowrap; }
.gs-tag {
  display: inline-flex; align-items: center; height: 20px; padding: 0 8px;
  border: 1px solid var(--gs-border-strong); border-radius: var(--gs-radius-sm);
  font: 500 11px var(--gs-font); color: var(--gs-text-2);
}

.gs-banner {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px; min-height: 40px;
  border-bottom: 1px solid var(--gs-border); background: var(--gs-surface);
  font-size: 12px; color: var(--gs-text-2); flex-shrink: 0;
}
.gs-banner .gs-icon { color: var(--gs-text-3); }
.gs-banner--warn .gs-icon { color: var(--gs-warn); }
.gs-banner-text .gs-icon { display: inline-block; vertical-align: middle; }
.gs-banner-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }

.gs-main { display: flex; flex: 1; min-height: 0; position: relative; }
.gs-viewport { flex: 1; min-width: 0; position: relative; min-height: 0; overflow-y: auto; overflow-x: hidden; overflow-anchor: none; scrollbar-gutter: stable; }

/* ── Controls ───────────────────────────────────────────── */
.gs-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 28px; padding: 0 8px; flex-shrink: 0;
  border: 1px solid transparent; border-radius: var(--gs-radius-sm);
  background: transparent; color: var(--gs-text-2);
  font: 500 12px/1 var(--gs-font); white-space: nowrap; cursor: pointer;
  transition: background-color .12s ease, border-color .12s ease, color .12s ease;
}
.gs-btn:hover { background: var(--gs-hover); color: var(--gs-text); }
.gs-btn:active { background: var(--gs-active); }
.gs-btn:focus-visible { outline: 2px solid var(--gs-accent); outline-offset: 1px; }
.gs-btn:disabled { opacity: .4; cursor: not-allowed; pointer-events: none; }
.gs-btn--icon { width: 28px; padding: 0; }
.gs-btn--sm { height: 24px; width: 24px; padding: 0; }
.gs-btn--lg { height: 32px; padding: 0 12px; font-size: 13px; }
.gs-btn--block { width: 100%; justify-content: flex-start; }
.gs-btn--outline { border-color: var(--gs-border-strong); color: var(--gs-text); }
.gs-btn--outline:hover { border-color: var(--gs-text-3); }
.gs-btn--primary { background: var(--gs-accent); border-color: var(--gs-accent); color: var(--gs-accent-fg); }
.gs-btn--primary:hover { background: var(--gs-accent-hover); border-color: var(--gs-accent-hover); color: var(--gs-accent-fg); }
.gs-btn--primary:active { background: var(--gs-accent-hover); }
.gs-btn--danger { color: var(--gs-danger); }
.gs-btn--danger:hover { color: var(--gs-danger); }
.gs-btn[aria-pressed="true"] { background: var(--gs-active); border-color: var(--gs-border-strong); color: var(--gs-text); }
.gs-btn.is-loading { pointer-events: none; color: var(--gs-text-3); }
.gs-btn.is-loading .gs-btn-ico { display: none; }
.gs-btn.is-loading::before {
  content: ""; width: 12px; height: 12px; border-radius: 50%;
  border: 1.5px solid var(--gs-border-strong); border-top-color: var(--gs-text-2);
  animation: gs-spin .7s linear infinite;
}
.gs-btn-ico { display: inline-flex; }

.gs-field { position: relative; flex: 1; min-width: 0; }
.gs-field > .gs-icon { position: absolute; left: 8px; top: 6px; color: var(--gs-text-3); pointer-events: none; }
.gs-field > .gs-btn { position: absolute; right: 2px; top: 2px; }
.gs-input, .gs-select {
  width: 100%; height: 28px; background: var(--gs-bg); color: var(--gs-text);
  border: 1px solid var(--gs-border-strong); border-radius: var(--gs-radius-sm);
  font: 400 13px var(--gs-font); transition: border-color .12s ease;
}
.gs-input { padding: 0 28px 0 28px; }
.gs-select { padding: 0 8px; width: auto; max-width: 200px; }
.gs-input::placeholder { color: var(--gs-text-3); }
.gs-input:hover, .gs-select:hover { border-color: var(--gs-text-3); }
.gs-input:focus, .gs-select:focus { outline: 2px solid var(--gs-accent); outline-offset: -1px; border-color: var(--gs-accent); }

/* ── Commit rows ────────────────────────────────────────── */
.gs-row {
  position: absolute; left: 0; right: 0; display: flex; flex-direction: column; justify-content: center;
  gap: 2px; padding: 2px 8px; border-radius: var(--gs-radius-sm); cursor: pointer;
  transition: background-color .08s ease, opacity .12s ease;
}
.gs-row:hover { background: var(--gs-hover); }
.gs-row.is-selected { background: var(--gs-active); }
.gs-row.is-route { background: var(--gs-hover); }
.gs-row.is-dim { opacity: .3; }
.gs-row:focus-visible { outline: 2px solid var(--gs-accent); outline-offset: -2px; }
.gs-row-main, .gs-row-meta { display: flex; align-items: center; gap: 8px; min-width: 0; }
.gs-subject {
  flex: 1; min-width: 0; overflow-wrap: anywhere; line-height: 17px;
  font-size: 13px; font-weight: 500; color: var(--gs-text);
}
.gs-row-meta { line-height: 17px; font-size: 12px; color: var(--gs-text-3); white-space: nowrap; overflow: hidden; }
.gs-row-meta .gs-author { overflow: hidden; text-overflow: ellipsis; }
.gs-row-meta .gs-mono { font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
.gs-row--compact .gs-hash { color: var(--gs-text-3); font-size: 12px; }

.gs-refs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.gs-row .gs-refs { flex-wrap: nowrap; min-width: 0; max-width: 48%; margin-left: auto; }
.gs-row .gs-ref { min-width: 0; height: 17px; padding: 0 5px; }
#meta-list { container-type: inline-size; }
@container (max-width: 360px) {
  .gs-row-meta { flex-wrap: wrap; row-gap: 3px; }
  .gs-row-meta .gs-author { flex: 1; min-width: 0; }
  .gs-row-meta .gs-refs { flex-basis: 100%; max-width: 100%; }
}
.gs-row--compact .gs-refs { max-width: 30%; }
.gs-row--compact .gs-row-main { flex-wrap: wrap; }
.gs-row--compact .gs-subject { flex-basis: 50%; }

.gs-ref {
  display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 8px; max-width: 128px;
  border: 1px solid var(--gs-border-strong); border-radius: var(--gs-radius-sm);
  font: 400 11px/1 var(--gs-mono); color: var(--gs-text-2); white-space: nowrap;
}
.gs-ref > span { overflow: hidden; text-overflow: ellipsis; }
.gs-ref--head { background: var(--gs-active); color: var(--gs-text); }
.gs-ref .gs-icon { color: var(--gs-text-3); }

.gs-node { position: absolute; overflow: visible; cursor: pointer; }
.gs-node-wt { animation: gs-pulse 2s ease-in-out infinite; }

/* ── Inspector drawer ───────────────────────────────────── */
.gs-drawer {
  position: relative; flex: 0 0 320px; min-height: 0; min-width: 0;
  background: var(--gs-surface); border-left: 1px solid var(--gs-border);
}
.gs-drawer-inner { display: flex; flex-direction: column; height: 100%; }
.gs-resize {
  position: absolute; inset: 0 auto 0 -4px; width: 7px; cursor: col-resize;
  touch-action: none; z-index: 2;
}
.gs-resize::before { content: ""; position: absolute; inset: calc(50% - 16px) 2px; background: var(--gs-border-strong); border-radius: 2px; }
.gs-bottom .gs-resize::before { inset: 2px calc(50% - 16px); }
.gs-resize::after { content: ""; position: absolute; inset: 0 2px; }
.gs-resize:is(:hover, :active, :focus-visible)::after { background: var(--gs-accent); }
.gs-bottom { flex-direction: column; }
.gs-bottom .gs-drawer { border-left: none; border-top: 1px solid var(--gs-border); }
.gs-bottom .gs-resize { inset: -4px 0 auto; width: auto; height: 7px; cursor: row-resize; }
.gs-bottom .gs-resize::after { inset: 2px 0; }
.gs-bottom .gs-drawer-head { height: 36px; }
.gs-bottom .gs-drawer-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); align-content: start; }
.gs-bottom .gs-hr { display: none; }
.gs-drawer-head {
  display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
  height: 48px; padding: 0 8px 0 16px; border-bottom: 1px solid var(--gs-border);
}
.gs-drawer-title { font-size: 12px; font-weight: 600; color: var(--gs-text-2); }
.gs-drawer-body { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 16px; }
.gs-d-subject { margin: 0; font-size: 14px; font-weight: 600; line-height: 20px; overflow-wrap: anywhere; }
.gs-kv { display: grid; grid-template-columns: 64px 1fr; gap: 8px 12px; margin: 0; font-size: 12px; }
.gs-kv dt { color: var(--gs-text-3); }
.gs-kv dd { margin: 0; min-width: 0; color: var(--gs-text); overflow-wrap: anywhere; }
.gs-sha { display: flex; align-items: flex-start; gap: 4px; }
.gs-sha code { flex: 1; font: 400 12px/16px var(--gs-mono); word-break: break-all; }
.gs-label { margin: 0 0 8px; font-size: 12px; font-weight: 500; color: var(--gs-text-3); }
.gs-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr)); gap: 8px; }
.gs-span-2 { grid-column: 1 / -1; }
.gs-list { display: flex; flex-direction: column; gap: 4px; }
.gs-hr { height: 1px; margin: 0; border: 0; background: var(--gs-border); }

/* ── Empty, loading and no-match states ─────────────────── */
.gs-empty {
  position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column;
  align-items: center; justify-content: center; padding: 32px; text-align: center; background: var(--gs-bg);
}
.gs-empty-icon {
  display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin-bottom: 16px;
  border: 1px solid var(--gs-border-strong); border-radius: 8px; color: var(--gs-text-3);
}
.gs-empty h2 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
.gs-empty p { margin: 0 0 24px; max-width: 360px; font-size: 13px; line-height: 20px; color: var(--gs-text-2); }
.gs-empty-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 240px; }
.gs-empty-actions .gs-btn { height: 32px; font-size: 13px; }

.gs-skel { display: flex; flex-direction: column; justify-content: center; gap: 8px; height: 40px; padding: 0 12px; }
.gs-skel i { display: block; height: 8px; border-radius: 4px; background: var(--gs-active); animation: gs-pulse 1.4s ease-in-out infinite; }
.gs-skel i:last-child { height: 6px; opacity: .7; }
.gs-nomatch { padding: 48px 16px; text-align: center; color: var(--gs-text-2); font-size: 13px; }
.gs-nomatch strong { display: block; margin-bottom: 4px; color: var(--gs-text); font-weight: 600; }
.gs-nomatch .gs-btn { margin-top: 16px; }

@keyframes gs-spin { to { transform: rotate(360deg); } }
@keyframes gs-pulse { 50% { opacity: .45; } }

/* Narrow editors: collapse labelled actions to icon buttons. */
@container gs (max-width: 560px) {
  .gs-btn--act { width: 28px; padding: 0; }
  .gs-btn--act .gs-btn-label { display: none; }
  .gs-branch-name { max-width: 140px; }
  .gs-header { gap: 4px; padding-inline: 8px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;
