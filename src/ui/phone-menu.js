// The phone sheet forwards actions to the existing project, import and sketch
// commands. In particular, keep file input clicks inside the original tap.
const icons = {
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3z M3 10h18',
  save: 'M4 3h12l5 5v13H3V3z M7 3v6h9V3 M7 21v-8h10v8 M13 5v2',
  import: 'M12 2v13 M7 10l5 5 5-5 M3 15v6h18v-6',
  export: 'M12 16V3 M7 8l5-5 5 5 M3 15v6h18v-6',
  cube: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',
  edit: 'M3 21l1-5L17 3l4 4L8 20z M14 6l4 4',
  inspector: 'M3 6h3m4 0h11 M3 12h11m4 0h3 M3 18h5m4 0h9 M6 4v4h4V4z M14 10v4h4v-4z M8 16v4h4v-4z',
  grid: 'M6 3h12l4 18H2z M5 8h14 M4 14h16 M10 3L9 21 M14 3l1 18',
  view: 'M2 12Q12 -3 22 12Q12 27 2 12z M9 12a3 3 0 1 1 6 0 3 3 0 0 1-6 0',
  back: 'M20 12H4 M11 5l-7 7 7 7'
};

export function createPhoneMenu(container, {open, close, store, ui}) {
  const grid = document.createElement('div');
  grid.className = 'phone-menu-grid';
  container.append(grid);

  function button(label, action, icon) {
    const item = document.createElement('button');
    item.type = 'button';
    if (icon) item.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[icon]}"/></svg>`;
    item.append(document.createTextNode(label));
    item.onclick = action;
    grid.append(item);
    return item;
  }

  function page(id, label, icon) {
    const item = button(label, () => render(id), icon);
    item.dataset.menuPage = id;
    return item;
  }

  function command(id, label, icon) {
    // The inline SVG sprite also contains IDs like "save-project".
    const target = document.querySelector('button#' + id);
    const item = button(label, () => {
      if (target.disabled) return;
      target.click();
      if (['start-model-export','export-partial-project','start-extrude'].includes(id)) {
        if (!document.querySelector('#tool-inspector').hidden) open('inspector');
      } else if (id === 'new-sketch') render('sketch');
      else if (id === 'delete-project') render('project');
      else close();
    }, icon);
    item.dataset.phoneCommand = id;
    item.disabled = target.disabled;
    if (id.startsWith('delete-')) item.classList.add('danger');
    return item;
  }

  function field(id, label) {
    const target = document.getElementById(id);
    const control = target.cloneNode(true);
    control.removeAttribute('id');
    control.dataset.phoneField = id;
    if (control.type === 'checkbox') control.checked = target.checked;
    else control.value = target.value;
    if (control.type === 'number') control.inputMode = 'decimal';
    control.onchange = () => {
      if (control.type === 'checkbox') target.checked = control.checked;
      else target.value = control.value;
      target.dispatchEvent(new Event('change', {bubbles:true}));
      control.value = target.value;
      if (id === 'display-unit' || id === 'project-select') render(id === 'display-unit' ? 'grid' : 'project');
    };
    const row = document.createElement('label');
    row.append(label, control);
    grid.append(row);
  }

  const pages = {
    home() {
      page('project', 'Projekt & Dateien', 'folder');
      command('save-project', 'Speichern', 'save');
      command('import-gltf-model', 'GLB importieren', 'import').title = 'GLB / GLTF importieren';
      command('start-model-export', 'Exportieren', 'export');
      page('create', 'Neues Objekt', 'cube');
      page('edit', 'Bearbeiten', 'edit');
      button('Inspector', () => open('inspector'), 'inspector');
      page('view', 'Ansicht', 'view');
      page('grid', 'Raster & Maße', 'grid');
      page('sketch', 'Skizze', 'edit');
    },
    project() {
      field('project-select', 'Auf diesem Gerät');
      const noProject = !ui.projectSelect.value;
      command('load-project', 'Laden').disabled = noProject;
      command('save-project', 'Speichern');
      command('new-project', 'Neues Projekt');
      command('project-settings', 'Einstellungen');
      command('import-project-file', 'CM3D öffnen');
      command('save-project-as', 'Speichern unter…');
      command('import-gltf-model', 'GLB / GLTF laden');
      command('import-obj-stl-model', 'OBJ / STL laden');
      command('export-project-file', 'CM3D exportieren');
      command('start-model-export', '3D exportieren');
      command('merge-project-objects', 'Objekte dazuladen');
      command('export-partial-project', 'Teilprojekt sichern');
      command('close-project', 'Projekt schließen');
      command('delete-project', 'Speicherstand löschen').disabled = noProject;
    },
    create() {
      command('add-box', 'Würfel');
      command('add-sphere', 'Kugel');
      command('add-cylinder', 'Zylinder');
      command('add-camera', 'Kamera');
      page('sketch', 'Skizze');
      command('import-obj-stl-model', 'OBJ / STL laden');
    },
    edit() {
      button('Teile', () => open('tree'));
      button('Inspector', () => open('inspector'));
      // Scene actions operate on the whole model. Never offer "Löschen"
      // for a submesh when that would actually remove its entire root.
      if (store.selection.importedElement) {
        command('part-whole', 'Gesamtes Modell auswählen').classList.add('wide');
        return;
      }
      command('duplicate-object', 'Duplizieren');
      command('delete-object', 'Löschen');
      command('group-selected', 'Gruppieren');
      command('assembly-selected', 'Baugruppe');
      command('ungroup-selected', 'Auflösen');
    },
    sketch() {
      field('sketch-plane', 'Skizzenebene');
      command('new-sketch', 'Neue Skizze').classList.add('wide');
      if (store.getObject(store.selection.activeObjectId)?.type !== 'sketch') return;
      for (const tool of document.querySelectorAll('[data-context="sketch"] button[id]')) {
        command(tool.id, tool.querySelector('span:last-child').textContent);
      }
    },
    view() {
      const labels = {top:'Von oben', front:'Von vorn', side:'Von rechts', perspective:'Perspektive', isometric:'Isometrie'};
      for (const view of document.querySelectorAll('.app-header [data-fixed-view]')) {
        button(labels[view.dataset.fixedView], () => { view.click(); close(); });
      }
      const preview = document.querySelector('button#camera-preview');
      command('camera-preview', preview.querySelector('span:last-child').textContent);
    },
    grid() {
      field('display-unit', 'Einheit');
      field('snap-enabled', 'Am Raster einrasten');
      field('snap-move', 'Verschieben (' + ui.unit() + ')');
      field('snap-rotate', 'Drehen (°)');
      field('snap-scale', 'Skalieren (Faktor)');
    }
  };

  let current = 'home';
  function render(id) {
    current = id;
    grid.replaceChildren();
    if (id !== 'home') page('home', 'Zurück', 'back').classList.add('wide');
    pages[id]();
    container.scrollTop = 0;
  }
  store.subscribe(event => {
    if (!['selectionChanged', 'lockChanged', 'projectLoaded', 'projectChanged'].includes(event.type)) return;
    if (['sketch','edit','view','project'].includes(current) && grid.getClientRects().length) render(current);
  });
  return () => render('home');
}
