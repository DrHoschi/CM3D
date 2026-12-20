// Run from an empty iPhone or tablet editor page with await import('./tests/v3-tree.browser.js').
const {store,gltfInterchange:io,importedStructureUI:imported,objectTreeScalability:tree} = window.cm3d;
const check = (condition,message) => {if (!condition) throw Error(message);};
const q = s => document.querySelector(s);
const selected = () => q('.imported-tree-item.selected');
const search = query => {
  const input = q('#object-tree-search');
  input.value = query;
  input.dispatchEvent(new Event('input',{bubbles:true}));
};
const show = () => {
  if (document.body.classList.contains('cm-phone') && document.body.dataset.phonePanel!=='tree') q('[data-ph="tree"]').click();
};
const model = await (await fetch('./test-assets/wd-11b/cm3d-test-triangle.gltf')).json();
model.nodes = [
  {name:'Geschoss',children:[1,4]},
  {name:'Kamin',children:[2,3]},
  {name:'mesh_24',mesh:0},
  {name:'Sockel',mesh:0},
  {name:'Fenster',mesh:0}
];
model.scenes[0].nodes = [0];
const {objectId:id} = await io.importFiles([new File([JSON.stringify(model)], 'Haus.gltf')]);
await io.waitForHydration();
const name = text => imported.get(id).find(n=>n.name===text).sourceKey;
const part = text => q(`[data-source-key="${name(text)}"]`);
const root = () => q(`.tree-item[data-object-id="${id}"]`);
const fold = row => row.querySelector('.tree-expander').click();
show();
const before = JSON.stringify(store.project);
check(part('mesh_24').textContent.includes('Kamin'),'Anonymous part includes its group name');
check(imported.displayName(id,name('mesh_24'))==='Kamin · mesh_24','Context in phone selection label');
fold(part('Kamin'));
check(!part('mesh_24') && part('Fenster') && !store.selection.importedElement,'Collapse branch without selecting or hiding siblings');
fold(root());
check(!part('Geschoss'),'Collapse GLB root');
search('MESH_24');
check(part('mesh_24') && part('Kamin') && !part('Fenster') && !part('Sockel'),'Case-insensitive part search reveals ancestors');
check(q('.object-tree-search-summary').textContent==='1 Treffer','Ancestors are not extra hits');
search('Kamin');
check(part('mesh_24') && part('Sockel') && !part('Fenster'),'Assembly search shows contents');
search('Kamin 24');
check(part('mesh_24') && !part('Sockel'),'Combined group and mesh search');
search('kein_treffer');
check(!root() && !part('Kamin'),'No unrelated result');
search('');
check(!part('Kamin') && tree.isCollapsed(name('Kamin')),'Search preserves previous fold state');
check(JSON.stringify(store.project)===before,'Search and collapse change no project data');
imported.select(id,name('mesh_24'));
show();
check(selected()===part('mesh_24') && !root().classList.contains('selected'),'Scene selection reveals only selected part');
search('Fenster');
part('Fenster').click();
check(store.selection.importedElement?.sourceKey===name('Fenster'),'One tap selects the search result');
show();
imported.select(id,name('Sockel'));
show();
check(selected()===part('Sockel') && !tree.getSearchQuery(),'Scene selection outside filter is visible');
part('Kamin').querySelector('.tree-visibility').click();
check(!imported.isVisible(id,name('Kamin')) && selected()===part('Sockel'),'Visibility and selection are independent');
fold(part('Kamin'));
store.replaceProject(JSON.parse(JSON.stringify(store.project)));
await io.waitForHydration();
show();
check(!part('Sockel') && part('Kamin').classList.contains('tree-item-hidden'),'Collapse persists through asynchronous hydration');
tree.expandAll();
check(part('Sockel'),'Expand all includes nested imported groups');
const box = store.addBox();
search(box);
check(!root() && q(`.tree-item[data-object-id="${box}"]`),'Native object ID lookup still works');
search('');
store.select(id);
const groupId = store.assemblySelected();
await io.waitForHydration();
const group = () => q(`.tree-item[data-object-id="${groupId}"]`);
const groupName = store.getObject(groupId).name;
fold(group());
check(!root(), 'Native assembly folds imported branch');
search(groupName);
check(part('Sockel') && !q(`.tree-item[data-object-id="${box}"]`),'Native assembly search shows members');
search(groupName+' Kamin 24');
check(part('mesh_24') && !part('Sockel'),'Search across both native and imported groups');
search('');
check(!root(),'Native assembly folded state restored after search');
imported.select(id,name('mesh_24'));
check(selected()===part('mesh_24'),'Scene selection also opens native ancestors');
console.log('PASS imported tree controls, nested search, selection, visibility, hydration and native object filtering');
