import { createTransforms } from './phone-transform.js?v=3.3';
import { createPhoneMenu } from './phone-menu.js';
import { createPhoneMaterial } from './phone-material.js?v=3.4.2';

const tools={move:'Bewegen',rotate:'Drehen',scale:'Größe',pivot:'Drehpunkt',material:'Material'};
const secondary={menu:'Menü',tree:'Objektbaum',inspector:'Inspector',views:'Ansicht'};
const modes={move:'translate',rotate:'rotate',scale:'scale'};
const icons = {
  menu: 'M3 5.5h18M3 12h18M3 18.5h18',
  undo: 'M9 5l-6 6 6 6M4 11h10q7 0 7 8',
  redo: 'M15 5l6 6-6 6M20 11H10q-7 0-7 8',
  save: 'M5 3h11l5 5v11q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM7 3v6h9V3M7 21v-8h10v8M13 5v2',
  tree: 'M3 3h6v5H3zM6 8v11h6M6 12h6M12 9h9v5h-9zM12 17h9v5h-9z',
  target: 'M3 9V4h5M16 4h5v5M3 15v5h5M16 20h5v-5M9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0Z',
  view: 'M3 8V3h5M16 3h5v5M3 16v5h5M16 21h5v-5',
  grid: 'M6 3h12l4 18H2ZM5 8h14M4 14h16M10 3L9 21M14 3l1 18',
  snap: 'M4 3v10a8 8 0 0 0 16 0V3h-5v10a3 3 0 0 1-6 0V3zM4 8h5M15 8h5',
  sliders: 'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9M6 4v4h4V4zM14 10v4h4v-4zM8 16v4h4v-4z',
  move: 'M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3M19 9l3 3-3 3M9 19l3 3 3-3',
  rotate: 'M4 10a8.3 8.3 0 1 1 1 7M4 4v6h6M10 12a2 2 0 1 1 4 0 2 2 0 0 1-4 0',
  scale: 'M3 3h4m4 0h2m4 0h4v4m0 4v2m0 4v4h-4M3 7V3M3 11v2M3 12h9v9H3zM12 12l8-8',
  pivot: 'M4 12a8 8 0 1 1 16 0 8 8 0 0 1-16 0ZM12 1v5M12 18v5M1 12h5M18 12h5M10 12a2 2 0 1 1 4 0 2 2 0 0 1-4 0',
  material: 'M2 12a10 10 0 0 1 20 0c0 3-2 4-5 4h-2c-4 0 1 6-4 6a10 10 0 0 1-9-10ZM7 10h.3M11 6.5h.3M16 8h.3M6.5 14.5h.3',
  cube: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  close: 'M5 5l14 14M19 5L5 19',
  import: 'M12 2v13M7 10l5 5 5-5M3 15v6h18v-6',
};
function icon(name,size=22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
}
const action=(id,label,symbol,text='')=>`<button data-ph="${id}" aria-label="${label}" title="${label}">${icon(symbol)}${text}</button>`;
function shell(version) {
  return `<header class="ph-header">
    ${action('menu','Menü','menu')}
    <div class="ph-title"><svg class="cm-icon" aria-hidden="true"><use href="./design/icons/cm3d-ui-icons-v3.svg#app-logo"/></svg>
      <strong>CyberMotion 3D</strong><small>${version}</small>
    </div>
    ${action('undo','Rückgängig','undo')}${action('redo','Wiederholen','redo')}${action('save-project','Speichern','save')}
  </header>
  <div class="ph-float">
    ${action('tree','Teile','tree','Teile')}${action('focus','Auswahl zentrieren','target')}${action('fit','Gesamte Szene einpassen','view')}
  </div>
  <button class="ph-views" aria-label="Ansicht wählen" data-ph="views">
    <svg viewBox="0 0 68 70" width="64" height="66" aria-hidden="true">
      <g stroke="#c3cfde" stroke-width="1.1" stroke-linejoin="round">
        <path d="M7 18l33-10 21 12-33 12Z" fill="#65788f"/><path d="M7 18l21 14v29L7 47z" fill="#344358"/>
        <path d="M28 32l33-12v30L28 61z" fill="#4a6078"/>
      </g>
      <g fill="#e1edfc" text-anchor="middle" font-weight="700" font-size="9">
        <text transform="translate(45 43) skewY(-19)">VORN</text><text transform="translate(17 42) skewY(32)">L</text>
      </g>
    </svg>
  </button>
  <div class="ph-help">
    <button data-ph="units" aria-label="Einheit ändern">${icon('grid',18)}<span></span></button>
    ${action('snap','Am Raster einrasten','snap','Raster')}
  </div>
  <div class="ph-start">
    <button data-ph="sample">${icon('cube')}Testkisten laden</button>
    <button data-ph="import-gltf-model">${icon('import')}GLB importieren</button>
  </div>
  <div class="ph-sheet">
    <div class="ph-handle"></div>
    <div class="ph-selection">
      ${action('prev','Vorheriges Teil','left')}
      <button data-ph="tree">${icon('cube',20)}<strong></strong><small></small></button>
      ${action('next','Nächstes Teil','right')}
      ${action('toggle','Menü ein- oder ausklappen','down')}
    </div>
    <div class="ph-caption"><strong></strong>${action('close','Schließen','close')}</div>
    <div class="ph-content" id="phone-details">
      <div class="ph-transform"></div>
      <div class="ph-hint"><span></span><button data-phone-panel="tree">Teile anzeigen</button></div>
      <div class="ph-material"></div>
      <div class="ph-menu"></div>
      <div class="ph-view-list">${Object.entries({top:'Von oben',front:'Von vorn',side:'Von rechts',perspective:'Perspektive',isometric:'Isometrie'})
        .map(([id,name])=>`<button data-view="${id}">${name}</button>`).join('')}</div>
    </div>
  </div>
  <nav class="ph-tools" aria-label="Bearbeitungsmenüs">
    ${Object.entries(tools).map(([id,name])=>`<button data-ph="${id}" aria-label="${name}" title="${name}" aria-controls="phone-details">${icon(id,23)}<span>${name}</span></button>`).join('')}
  </nav>`;
}

export function installPhoneEditor(store, runtime, ui, imported, interchange, version) {
  const size=matchMedia('(max-width: 620px), (max-width: 1000px) and (max-height: 540px)');
  const landscape=matchMedia('(orientation: landscape)');
  const body=document.body;
  const host=document.createElement('div');
  host.id='phone-editor';
  host.innerHTML=shell(version);
  const q=s=>host.querySelector(s);
  const workspace=document.querySelector('.workspace');
  const viewport=document.querySelector('.viewport-panel');
  const inspector=document.querySelector('.inspector-panel');
  const tree=document.querySelector('.tree-panel');
  const content=q('.ph-content');
  const button=id=>document.querySelector('button#'+id);
  const active=()=>store.getObject(store.selection.activeObjectId);
  let panel='',last='move',parts=[],pos=-1,queued=false,returnTo='';
  const refreshTransform=createTransforms(q('.ph-transform'),store,ui,icon);
  const refreshMaterial=createPhoneMaterial(q('.ph-material'),store,runtime,imported,ui);
  const resetMenu=createPhoneMenu(q('.ph-menu'),{open,close,store,runtime,ui});

  let listedId, descriptors=[];
  function updateList() {
    const {activeObjectId:id, importedElement:part}=store.selection;
    if (listedId!==id) {
      descriptors=active()?.type==='external.gltf'?imported.get(id):[];
      listedId=id;
    }
    const current=part && descriptors.find(item=>item.sourceKey===part.sourceKey);
    const children=descriptors.filter(item=>item.kind!=='node' && item.parentSourceKey!==null);
    parts=children.length ? children : Object.values(store.project.scene.objects);
    pos=parts.findIndex(item=>item.sourceKey ? item.sourceKey===part?.sourceKey : item.objectId===id);
    const name=(current && imported.displayName(id,current.sourceKey)) || current?.name || active()?.name || (parts.length?'Teil auswählen':'Neue Szene');
    q('.ph-selection strong').textContent=name;
    q('.ph-selection strong').title=name;
    q('.ph-selection small').textContent=current?.kind==='node'?'Gruppe':pos>=0?`${pos+1} / ${parts.length}`:children.length?`${children.length} Teile`:'';
    for (const id of ['prev','next']) q('[data-ph="'+id+'"]').disabled=parts.length<=(pos<0?0:1);
  }
  function cycle(step) {
    const item=parts[(pos<0?(step>0?0:parts.length-1):(pos+step+parts.length)%parts.length)];
    if (!item) return;
    if (item.sourceKey) imported.select(item.rootObjectId,item.sourceKey);
    else store.select(item.objectId);
  }
  function render() {
    if (!size.matches) return;
    const object=active(),locked=object && store.isObjectLocked(object.objectId);
    updateList();
    host.classList.toggle('ph-subpart',!!store.selection.importedElement);
    q('[data-ph="undo"]').disabled=!store.undoStack.length;
    q('[data-ph="redo"]').disabled=!store.redoStack.length;
    q('[data-ph="focus"]').disabled=!object;
    q('[data-ph="fit"]').disabled=!parts.length;
    q('[data-ph="units"] span').textContent=ui.fromMeters(store.snap.translate)+' '+ui.unit();
    q('[data-ph="snap"]').setAttribute('aria-pressed',String(store.snap.enabled));
    q('.ph-start').hidden=!!parts.length || !!panel;
    q('.ph-caption').hidden=!secondary[panel];
    q('.ph-caption strong').textContent=secondary[panel]||'';
    q('.ph-selection').hidden=!!secondary[panel];
    q('[data-ph="toggle"]').setAttribute('aria-expanded',String(!!panel));
    for (const tab of host.querySelectorAll('.ph-tools button')) {
      tab.setAttribute('aria-expanded',String(panel===tab.dataset.ph));
      tab.disabled=!parts.length;
    }
    const transform=!!tools[panel] && panel!=='material';
    const needsPart=panel==='pivot' && !store.selection.importedElement && !ui.partEditor.supportsPivot(object);
    const hint=transform && (!object||locked||needsPart);
    q('.ph-hint').hidden=!hint;
    if (hint) q('.ph-hint span').textContent=!object?'Wähle ein Teil in der Szene.':locked?'Die Auswahl ist gesperrt.':'Wähle ein Modell, eine Baugruppe oder ein Bauteil.';
    q('.ph-transform').hidden=!transform||hint;
    if (transform && !hint) refreshTransform(panel);
    q('.ph-material').hidden=panel!=='material';
    refreshMaterial(panel==='material');
    q('.ph-menu').hidden=panel!=='menu';
    q('.ph-view-list').hidden=panel!=='views';
    tree.hidden=panel!=='tree';
    inspector.hidden=panel!=='inspector';
    content.hidden=!panel;
  }
  function open(next) {
    if (!size.matches) return;
    if (next==='tree' && panel!=='tree') returnTo=tools[panel]?panel:'';
    panel=next;
    if (tools[panel]) last=panel;
    body.dataset.phonePanel=panel;
    if (modes[panel] && store.toolMode!==modes[panel]) store.setToolMode(modes[panel]);
    if (panel==='menu') resetMenu();
    render();
    content.scrollTop=0;
    if (panel==='menu') q('.ph-menu').scrollTop=0;
    if (panel==='inspector') inspector.scrollTop=0;
    if (panel==='tree') {
      const row=tree.querySelector('.imported-tree-item.selected') || tree.querySelector('.tree-item.selected');
      row?.scrollIntoView({block:'nearest'});
    }
    runtime.resize();
  }
  function close() {open('');}
  function refresh() {
    if (queued || !size.matches) return;
    queued=true;
    queueMicrotask(()=>{queued=false;render();});
  }

  // Keep the existing live tree and inspector with their original handlers and IDs.
  // Restore their exact positions if this window grows to tablet/desktop width.
  function layout() {
    body.classList.toggle('cm-phone',size.matches);
    if (size.matches) {
      body.classList.toggle('ph-wide',landscape.matches);
      if (!host.isConnected) {
        workspace.append(host);
        content.append(tree,inspector);
      }
      open(panel);
    } else if (host.isConnected) {
      document.activeElement?.blur();
      body.classList.remove('ph-wide');
      delete body.dataset.phonePanel;
      tree.hidden=inspector.hidden=false;
      workspace.insertBefore(tree,viewport);
      workspace.append(inspector);
      host.remove();
      runtime.resize();
    }
    if (!size.matches) refreshMaterial();
  }

  async function sample(target) {
    target.disabled=true;
    try {
      const project=store.project;
      const {createSampleFile}=await import('./phone-sample.js');
      const file=await createSampleFile();
      if (store.project!==project || project.scene.rootObjectIds.length) return;
      const {objectId}=await interchange.importFiles([file]);
      await interchange.waitForHydration();
      if (active()?.objectId!==objectId) return;
      const part=imported.get(objectId).filter(n=>n.kind==='mesh').at(-1);
      if (part) imported.select(objectId,part.sourceKey);
      open('pivot');
      runtime.focusScene();
    } catch (error) { ui.fail(error); }
    finally {target.disabled=false;}
  }

  async function history(direction) {
    const {activeObjectId:id,importedElement:part}=store.selection;
    button(direction).click();
    const project=store.project;
    if (!id || !store.getObject(id)) { if (!parts.length) close(); return; }
    // Project history rebuilds GLBs asynchronously. Never override a newer pick.
    if (part) await interchange.waitForHydration();
    if (project!==store.project || store.selection.activeObjectId) return;
    if (part && imported.select(id,part.sourceKey)) return;
    store.select(id);
  }

  const actions={
    prev:()=>cycle(-1), next:()=>cycle(1), close,
    toggle:()=>panel?close():open(last),
    focus:()=>runtime.focusSelection(), fit:()=>runtime.focusScene(),
    units:()=>button('project-settings').click(),
    snap:()=>store.setSnapEnabled(!store.snap.enabled),
    undo:()=>history('undo'), redo:()=>history('redo'), sample
  };
  host.addEventListener('click',event=>{
    const b=event.target.closest('button');
    if (!b || b.disabled) return;
    const {ph,phonePanel,view}=b.dataset;
    if (phonePanel) {
      open(phonePanel);
      if (b.hasAttribute('data-phone-material-detail')) ui.q('#material-fields').scrollIntoView({block:'start'});
    } else if (view) {runtime.setFixedView(view);close();}
    else if (tools[ph] || secondary[ph]) open(panel===ph?'':ph);
    else if (actions[ph]) actions[ph](b);
    else if (ph) button(ph)?.click();
  });
  // Tree rows stop propagation and are rebuilt synchronously on selection.
  tree.addEventListener('click',event=>{
    if (!size.matches || event.target.closest('input,button,select') || !event.target.closest('.tree-item')) return;
    queueMicrotask(()=>{ if (panel==='tree') open(returnTo); });
  },true);
  document.addEventListener('keydown',e=>{ if(size.matches && e.key==='Escape') close(); });
  const drag=q('.ph-handle');
  let dragY;
  drag.onpointerdown=e=>{dragY=e.clientY;drag.setPointerCapture(e.pointerId);};
  drag.onpointerup=e=>{
    const delta=e.clientY-dragY;
    if (delta>12) close();
    else if (delta< -12) open(panel||last);
    else actions.toggle();
  };
  let toastTimer;
  ui.status.setAttribute('role','status');
  new MutationObserver(()=>{
    if (!size.matches) return;
    clearTimeout(toastTimer);
    ui.status.classList.add('ph-notice');
    toastTimer=setTimeout(()=>ui.status.classList.remove('ph-notice'),2600);
  }).observe(ui.status,{childList:true});
  store.subscribe(event=>{
    if (!size.matches) return refreshMaterial();
    if (['projectLoaded','projectChanged','importedStructureChanged'].includes(event.type)) listedId=undefined;
    if (event.type==='projectLoaded' || (event.type==='projectChanged' && !store.project.scene.rootObjectIds.length)) close();
    if (event.type==='selectionChanged' && panel==='tree' && event.importedElement) return open(returnTo);
    if (event.type==='selectionChanged') return render();
    refresh();
  });
  // Safari's soft keyboard can cover the bottom of the layout viewport.
  // Leave browser zoom alone and follow only the visible editing area.
  const vv=window.visualViewport;
  function fitKeyboard() {
    const field=document.activeElement;
    const editing=size.matches && vv && vv.scale===1 && innerHeight-vv.height>100 &&
      host.contains(field) && field.matches('input:not([type=range]):not([type=checkbox])');
    body.classList.toggle('ph-keyboard',!!editing);
    if (!editing) {
      workspace.style.removeProperty('height');
      workspace.style.removeProperty('top');
      return;
    }
    workspace.style.height=vv.height+'px';
    workspace.style.top=vv.offsetTop+'px';
    field.scrollIntoView({block:'nearest'});
  }
  vv?.addEventListener('resize',fitKeyboard);
  vv?.addEventListener('scroll',fitKeyboard);
  host.addEventListener('focusin',fitKeyboard);
  host.addEventListener('focusout',()=>requestAnimationFrame(fitKeyboard));
  size.addEventListener('change',layout);
  landscape.addEventListener('change',layout);
  layout();
}
