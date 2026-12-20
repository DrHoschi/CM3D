// The GLTF scene itself is represented by the native object row. Descendants
// retain their imported source keys, even when several nodes have the same name.
const iconFor = kind => kind === 'mesh' ? '◇' : kind === 'line' ? '╱' : kind === 'points' ? '⋯' : '◆';
const generic = /^(mesh|node|line|points)[\s_.-]*\d+(?:[/_.-]\d+)*$/i;
const words = text => String(text).toLocaleLowerCase().replace(/[_./-]+/g, ' ').trim();

function buildIndex(descriptors, rootName) {
  const elements = new Map();
  const children = [];
  // describeImportedStructure returns parents before their children.
  for (const {sourceKey, parentSourceKey, name, kind} of descriptors) {
    if (parentSourceKey === null) continue;
    const parent = elements.get(parentSourceKey);
    const context = generic.test(name) ? (parent?.context || parent?.name || rootName) : '';
    const item = {sourceKey, parent, kind, name, context, text:words(name), children:[]};
    elements.set(sourceKey, item);
    (parent?.children || children).push(item);
  }
  return {rootName, elements, children};
}

// Match individual names and combinations like “Kamin 24” for Kamin > mesh_24.
// Context rows are shown in the tree but never inflate the number of hits.
export function searchParts(index, query, rootMatches, ancestors = []) {
  const terms = query.split(/\s+/).map(words).filter(Boolean);
  const hits = new Set();
  const visible = new Set();
  const root = words([...ancestors, index.rootName].join(' '));
  const matchingBranches = new Set();
  for (const item of index.elements.values()) {
    const matches = terms.length && terms.some(term => item.text.includes(term)) &&
      terms.every(term => {
        for (let node = item; node; node = node.parent) if (node.text.includes(term)) return true;
        return root.includes(term);
      });
    if (matches || item.sourceKey.toLocaleLowerCase() === query) {
      hits.add(item.sourceKey);
      for (let node = item; node && !visible.has(node.sourceKey); node = node.parent) visible.add(node.sourceKey);
    }
    // A matching assembly remains browsable down to its individual parts.
    if (rootMatches || hits.has(item.sourceKey) || matchingBranches.has(item.parent)) {
      matchingBranches.add(item);
      visible.add(item.sourceKey);
    }
  }
  return {hits, visible};
}

export function createImportedTree(structures, store, select, isVisible) {
  const cache = new WeakMap();
  function index(rootObjectId) {
    const descriptors = structures.get(rootObjectId);
    if (!descriptors) return null;
    const name = store.getObject(rootObjectId)?.name;
    if (!cache.has(descriptors) || cache.get(descriptors).rootName !== name) {
      cache.set(descriptors, buildIndex(descriptors, name));
    }
    return cache.get(descriptors);
  }

  function displayName(rootObjectId, sourceKey) {
    const item = index(rootObjectId)?.elements.get(sourceKey);
    return item?.context ? `${item.context} · ${item.name}` : item?.name;
  }

  function createRow(id, item, expander) {
    const row = document.createElement('div');
    row.className = 'tree-item imported-tree-item';
    row.dataset.sourceKey = item.sourceKey;
    if (item.children.length) row.append(expander(item.sourceKey));
    else row.classList.add('tree-leaf');
    const label = document.createElement('span');
    label.className = 'tree-part-name';
    label.title = displayName(id,item.sourceKey);
    label.setAttribute('role','button');
    label.tabIndex = 0;
    label.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        label.click();
      }
    };
    label.textContent = `${iconFor(item.kind)} ${item.context || item.name}`;
    if (item.context) {
      label.classList.add('tree-context');
      const original = document.createElement('small');
      original.textContent = item.name;
      label.append(original);
    }
    const visibility = document.createElement('button');
    visibility.type = 'button';
    visibility.className = 'tree-visibility';
    visibility.onclick = event => {
      event.stopPropagation();
      store.toggleImportedElementVisible(id, item.sourceKey);
    };
    row.append(label,visibility);
    row.onclick = event => { event.stopPropagation(); select(id, item.sourceKey); };
    return {row,visibility};
  }

  function append(wrap, id, tree, depth, filter, folded, expander) {
    const active = store.selection.importedElement;
    const selected = active?.rootObjectId === id ? active.sourceKey : null;
    // Keep an unchanged subtree intact during continuous transforms.
    const rows = tree.rows ??= document.createElement('div');
    let next = rows.firstChild;
    const visit = (item, level) => {
      if (filter && !filter.visible.has(item.sourceKey)) return;
      const closed = folded.has(item.sourceKey);
      // Reuse controls while a 3D drag updates the inspector every frame.
      if (!item.view || item.closed !== closed) {
        item.view = createRow(id, item, expander);
        item.closed = closed;
      }
      const {row, visibility} = item.view;
      row.style.paddingLeft = `${Math.min(level, 6) * 10 + 4}px`;
      row.classList.toggle('tree-collapsed', closed);
      row.classList.toggle('selected', selected === item.sourceKey);
      row.classList.toggle('tree-match', !!filter?.hits.has(item.sourceKey));
      const shown = isVisible(id, item.sourceKey);
      if (item.view.shown !== shown) {
        row.classList.toggle('tree-item-hidden', !shown);
        visibility.title = shown ? 'Importiertes Element ausblenden' : 'Importiertes Element einblenden';
        visibility.setAttribute('aria-label', visibility.title);
        visibility.textContent = shown ? '◉' : '○';
        item.view.shown = shown;
      }
      if (next === row) next = next.nextSibling;
      else rows.insertBefore(row, next);
      if (!closed) for (const child of item.children) visit(child,level+1);
    };
    for (const child of tree.children) visit(child,depth+1);
    while (next) {
      const stale = next;
      next = next.nextSibling;
      stale.remove();
    }
    wrap.append(rows);
  }
  return {index, displayName, append};
}
