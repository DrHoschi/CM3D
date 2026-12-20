import { searchParts } from './imported-tree.js';

const CONTAINER_TYPES = new Set(['group', 'assembly']);
const STORAGE_PREFIX = 'cm3d.workspace.tree-collapsed.v1.';

export function installObjectTreeScalability(store, ui) {
  const collapsed = new Set();
  const searchCollapsed = new Set();
  const partFilters = new Map();
  let hitCount = 0;
  let parentIds = new Set();
  const folded = () => searchQuery ? searchCollapsed : collapsed;
  const parts = object => object?.type === 'external.gltf' ? ui.importedTree?.index(object.objectId) : null;
  const baseTreeNode = ui.treeNode.bind(ui);
  const baseRenderTree = ui.renderTree.bind(ui);
  let searchQuery = '';
  let searchVisibleIds = null;

  const projectKey = () => `${STORAGE_PREFIX}${store.project?.project?.projectId || 'unsaved'}`;
  const normalizeSearch = value => String(value ?? '').trim().toLocaleLowerCase();
  const objectMatchesSearch = (object, query) => {
    if (!query) return true;
    return normalizeSearch(object?.name).includes(query) || normalizeSearch(object?.objectId).includes(query);
  };
  const deriveSearchVisibleIds = query => {
    hitCount = 0;
    partFilters.clear();
    if (!query) return null;
    const visible = new Set();
    for (const object of Object.values(store.project.scene.objects)) {
      const match = objectMatchesSearch(object, query);
      if (match) hitCount++;
      const ancestors = [];
      for (let ancestor = store.getObject(object.parentId); ancestor; ancestor = store.getObject(ancestor.parentId)) {
        ancestors.push(ancestor);
      }
      const showBranch = match || ancestors.some(group => objectMatchesSearch(group, query));
      const index = parts(object);
      if (index) {
        const filter = searchParts(index, query, showBranch, ancestors.map(group => group.name));
        partFilters.set(object.objectId, filter);
        hitCount += filter.hits.size;
        if (!showBranch && !filter.hits.size) continue;
      } else if (!showBranch) continue;
      let current = object;
      while (current) {
        if (visible.has(current.objectId)) break;
        visible.add(current.objectId);
        current = current.parentId ? store.getObject(current.parentId) : null;
      }
    }
    return visible;
  };
  const refreshSearchProjection = () => {
    searchVisibleIds = deriveSearchVisibleIds(searchQuery);
  };

  const searchHost = document.createElement('div');
  searchHost.className = 'object-tree-search';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.id = 'object-tree-search';
  searchInput.placeholder = 'Teile suchen…';
  searchInput.autocapitalize = 'off';
  searchInput.setAttribute('autocorrect','off');
  searchInput.spellcheck = false;
  searchInput.setAttribute('aria-label', 'Objektbaum durchsuchen');
  searchInput.autocomplete = 'off';
  const searchSummary = document.createElement('div');
  searchSummary.className = 'muted object-tree-search-summary';
  searchSummary.setAttribute('role','status');
  searchHost.append(searchInput, searchSummary);
  ui.tree.parentElement?.insertBefore(searchHost, ui.tree);

  const updateSearchSummary = () => {
    if (!searchQuery) {
      searchSummary.textContent = '';
      return;
    }
    searchSummary.textContent = hitCount ? `${hitCount} Treffer` : 'Keine Treffer';
  };

  function setSearchQuery(value) {
    searchInput.value = String(value ?? '');
    searchQuery = normalizeSearch(searchInput.value);
    searchCollapsed.clear();
    ui.renderTree();
    ui.tree.parentElement.scrollTop = 0;
  }
  searchInput.addEventListener('input', () => setSearchQuery(searchInput.value));
  searchInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') searchInput.blur();
    if (event.key === 'Escape' && searchQuery) {
      event.preventDefault();
      event.stopPropagation();
      setSearchQuery('');
    }
  });

  const saveCollapsed = () => {
    try { localStorage.setItem(projectKey(), JSON.stringify([...collapsed])); }
    catch (error) { console.warn('Collapse-Zustand konnte nicht gespeichert werden.', error); }
  };

  const loadCollapsed = () => {
    collapsed.clear();
    try {
      const raw = localStorage.getItem(projectKey());
      const ids = raw ? JSON.parse(raw) : [];
      if (Array.isArray(ids)) for (const id of ids) collapsed.add(id);
    } catch (error) {
      console.warn('Collapse-Zustand konnte nicht geladen werden.', error);
    }
  };

  const pruneCollapsed = () => {
    let changed = false;
    for (const objectId of [...collapsed]) {
      // Keep GLB groups across reload, even before async hydration has finished.
      const rootId = /^imported:(.+):node:/.exec(objectId)?.[1];
      const object = store.getObject(rootId || objectId);
      if (!object || (!CONTAINER_TYPES.has(object.type) && object.type !== 'external.gltf')) {
        collapsed.delete(objectId);
        changed = true;
      }
    }
    if (changed) saveCollapsed();
  };

  const revealParentChain = startId => {
    let changed = false;
    let parentId = startId;
    while (parentId) {
      if (folded().delete(parentId)) changed = true;
      parentId = store.getObject(parentId)?.parentId ?? null;
    }
    return changed;
  };

  const scrollObjectRowIntoView = (objectId, sourceKey) => {
    queueMicrotask(() => {
      const row = sourceKey ? ui.tree.querySelector('.imported-tree-item.selected') :
        [...ui.tree.querySelectorAll('.tree-item')].find(item =>
          item.dataset.objectId === objectId || item.dataset.featureOperationId === objectId);
      row?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });
  };

  const revealObject = objectId => {
    const object = store.getObject(objectId);
    if (!object) return false;
    let changed = false;

    const selected = store.selection.importedElement;
    const sourceKey = selected?.rootObjectId === objectId ? selected.sourceKey : null;
    // A pick outside the current search must become visible in the tree.
    if (searchVisibleIds && (!searchVisibleIds.has(objectId) ||
        (sourceKey && !partFilters.get(objectId)?.visible.has(sourceKey)))) {
      setSearchQuery('');
    }
    if (sourceKey) {
      if (folded().delete(objectId)) changed = true;
      const item = parts(object)?.elements.get(sourceKey);
      for (let parent = item?.parent; parent; parent = parent.parent) {
        if (folded().delete(parent.sourceKey)) changed = true;
      }
    }

    // Feature operations are rendered below their source sketch in the tree,
    // although they are not data-model children of that sketch.
    if (object.type === 'feature.extrude' && object.data?.sourceSketchId) {
      const sourceSketch = store.getObject(object.data.sourceSketchId);
      if (sourceSketch) {
        if (revealParentChain(sourceSketch.objectId)) changed = true;
        if (revealParentChain(sourceSketch.parentId)) changed = true;
      }
    }

    if (revealParentChain(object.parentId)) changed = true;

    if (changed) {
      if (!searchQuery) saveCollapsed();
      ui.renderTree();
    }
    scrollObjectRowIntoView(objectId, sourceKey);
    return changed;
  };

  const revealSketchTarget = target => {
    const sketch = target?.sketchId ? store.getObject(target.sketchId) : null;
    if (sketch?.type !== 'sketch' || !target.kind || !target.elementId) return false;
    const changed = revealParentChain(sketch.parentId);
    if (changed) {
      if (!searchQuery) saveCollapsed();
      ui.renderTree();
    }
    queueMicrotask(() => {
      const row = [...ui.tree.querySelectorAll('.tree-item')]
        .find(item => item.dataset.sketchElement === target.elementId && item.dataset.sketchElementKind === target.kind);
      row?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });
    return changed;
  };

  ui.renderTree = () => {
    parentIds = new Set(Object.values(store.project.scene.objects).map(o => o.parentId));
    refreshSearchProjection();
    updateSearchSummary();
    baseRenderTree();
  };

  function makeExpander(key, canCollapse = true) {
    const isCollapsed = folded().has(key);
    const expander = document.createElement('button');
    expander.type = 'button';
    expander.className = `tree-expander${canCollapse ? '' : ' tree-expander-placeholder'}`;
    expander.disabled = !canCollapse;
    if (!canCollapse) return expander;
    expander.textContent = isCollapsed ? '▸' : '▾';
    expander.title = isCollapsed ? 'Inhalt aufklappen' : 'Inhalt zuklappen';
    expander.setAttribute('aria-label', expander.title);
    expander.setAttribute('aria-expanded', String(!isCollapsed));
    expander.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      if (!folded().delete(key)) folded().add(key);
      if (!searchQuery) saveCollapsed();
      ui.renderTree();
    };
    return expander;
  }

  ui.treeNode = (object, depth) => {
    if (searchVisibleIds && !searchVisibleIds.has(object.objectId)) return document.createDocumentFragment();
    if (folded().has(object.parentId)) return document.createDocumentFragment();
    const wrap = baseTreeNode(object, depth);
    const row = wrap.querySelector(':scope > .tree-item');
    if (!row) return wrap;
    row.dataset.objectId = object.objectId;
    row.style.paddingLeft = `${Math.min(depth,4)*10 + 4}px`;
    const name = row.querySelector(':scope > span');
    if (name) {
      name.title = object.name;
      if (object.type === 'group') name.textContent = object.name;
    }

    const index = parts(object);
    const isContainer = CONTAINER_TYPES.has(object.type) || !!index;
    const canCollapse = isContainer && (parentIds.has(object.objectId) || !!index?.children.length);
    const isCollapsed = canCollapse && ((collapsed.has(object.objectId) && !searchQuery) ||
      searchCollapsed.has(object.objectId));
    const expander = makeExpander(object.objectId, canCollapse);
    const checkbox = row.querySelector(':scope > .tree-check');
    row.insertBefore(expander, checkbox ?? row.firstChild);
    row.classList.toggle('tree-container', isContainer);
    row.classList.toggle('tree-collapsed', isCollapsed);
    row.classList.toggle('tree-match', !!searchQuery && objectMatchesSearch(object, searchQuery));
    if (store.selection.importedElement?.rootObjectId === object.objectId) row.classList.remove('selected');

    if (!isCollapsed && index) {
      ui.importedTree.append(wrap,object.objectId,index,depth,partFilters.get(object.objectId),folded(),makeExpander);
    }
    return wrap;
  };

  loadCollapsed();
  pruneCollapsed();
  refreshSearchProjection();

  store.subscribe(event => {
    if (event.type === 'projectLoaded') {
      loadCollapsed();
      pruneCollapsed();
      setSearchQuery('');
      return;
    }
    if (event.type === 'projectChanged') {
      pruneCollapsed();
      if (searchQuery && !store.project.scene.rootObjectIds.length) setSearchQuery('');
      else refreshSearchProjection();
    }
    if (event.type === 'selectionChanged') {
      const sketchTarget = store.selection.sketchElement;
      if (sketchTarget) revealSketchTarget(sketchTarget);
      else if (store.selection.activeObjectId) revealObject(store.selection.activeObjectId);
    }
  });

  return {
    collapsed,
    isCollapsed: objectId => collapsed.has(objectId),
    revealObject,
    revealSketchTarget,
    getSearchQuery: () => searchQuery,
    setSearchQuery,
    getSearchVisibleIds: () => searchVisibleIds ? new Set(searchVisibleIds) : null,
    expandAll() {
      folded().clear();
      if (!searchQuery) saveCollapsed();
      ui.renderTree();
    }
  };
}
