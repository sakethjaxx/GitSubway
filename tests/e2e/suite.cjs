const vscode = require('vscode');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

exports.run = async () => {
  const extension = vscode.extensions.getExtension('gitsubway.gitsubway');
  assert.ok(extension);
  const mode = process.env.GITSUBWAY_TRIGGER;
  assert.equal(extension.isActive, false, 'Extension activated before ' + mode);
  await vscode.commands.executeCommand(mode === 'open' ? 'gitsubway.open' : 'gitsubway.stations.focus');
  for (let i = 0; i < 100 && !extension.isActive; i++) await delay(100);
  assert.ok(extension.isActive, mode);
  const commands = await vscode.commands.getCommands(true);
  for (const { command } of extension.packageJSON.contributes.commands) {
    assert.ok(commands.includes(command), command);
  }
  const views = extension.packageJSON.contributes.views['gitsubway-container'];
  assert.deepEqual(views.map(view => view.id), ['gitsubway.stations']);
  const tree = extension.exports.treeProvider;
  const roots = await tree.getChildren();
  const children = kind => tree.getChildren(roots.find(item => item.groupKind === kind));
  assert.deepEqual((await children('branches')).map(b => b.targetRef).sort(), ['feature/express', 'main']);
  assert.equal(roots.find(item => item.groupKind === 'actions').collapsibleState,
    vscode.TreeItemCollapsibleState.Expanded);
  const stations = await children('stations');
  assert.equal(stations.length, 6);
  assert.equal(stations[0].parentRef, stations[1].targetRef);
  const uri = vscode.Uri.parse('gitsubway-diff://commit/' + stations[0].targetRef + '.diff');
  const doc = await vscode.workspace.openTextDocument(uri);
  assert.match(doc.getText(), /\+Extend blue line/);
  console.log('GitSubway host passed for ' + mode);
};
