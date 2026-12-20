const axes = ['x', 'y', 'z'];
const groups = {move:'p', rotate:'r', scale:'s', pivot:'pv'};
const presets = {origin:'Original', center:'Zentrum', bottom:'Unterkante', custom:'Frei'};
const xyz = axes.map(axis => `<label class="ph-value"><b>${axis.toUpperCase()}</b>
  <input data-axis="${axis}" aria-label="${axis.toUpperCase()}" inputmode="decimal" enterkeyhint="done" autocomplete="off" spellcheck="false"><small></small></label>`).join('');

function preset(mode, text, icon) {
  const marker = mode === 'origin' ? [5,21] : [16, mode === 'center' ? 14 : 25];
  const box = `<svg width="30" height="27" viewBox="0 0 32 30" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.5" aria-hidden="true">
    <path d="M5 8l11-5 11 5v13l-11 5-11-5zM5 8l11 5 11-5M16 13v13"/>
    <circle cx="${marker[0]}" cy="${marker[1]}" r="3.7" fill="#ffbf5b" stroke="#151e2c"/></svg>`;
  return `<button data-preset="${mode}">${mode==='custom'?icon('sliders',26):box}${text}</button>`;
}

export function createTransforms(host, store, ui, icon) {
  host.innerHTML = `
    <div class="ph-pivot-guide"><span>Goldenen Punkt ziehen</span><button type="button" data-pivot-snap aria-pressed="true">${icon('snap',16)}Einrasten</button></div>
    <div class="ph-preset">${Object.entries(presets).map(([m,t])=>preset(m,t,icon)).join('')}</div>
    <div class="ph-space">Position<button data-space="world">Welt</button><button data-space="local">Lokal</button></div>
    <label class="ph-scale">Proportional skalieren<input type="checkbox" role="switch" checked></label>
    <div class="ph-turn">
      ${axes.map(a=>`<button data-rotate="${a}">${a.toUpperCase()}</button>`).join('')}
      <button data-turn="-90">−90°</button><button data-turn="90">+90°</button>
    </div>
    <div class="ph-angle">
      <button data-turn="-1" aria-label="Ein Grad weniger">−</button>
      <input type="range" min="-180" max="180" step="1" aria-label="Drehwinkel">
      <button data-turn="1" aria-label="Ein Grad mehr">+</button>
    </div>
    <div class="ph-xyz">${xyz}</div>
    <div class="ph-sign" hidden><button aria-label="Vorzeichen wechseln">±</button><button>Fertig</button></div>`;
  const q = s => host.querySelector(s);
  const fields = [...host.querySelectorAll('[data-axis]')];
  let tab, axis='y', selection, chosen, lastPoint;
  // Original and bottom may be the same point. Remember the user's
  // explicit choice while switching parts, without changing the saved schema.
  const choices = new Map();
  const point = () => axes.map(a=>ui.toMeters(ui.fields['pv'+a].valueAsNumber)).join(',');
  const object = () => store.getObject(store.selection.activeObjectId);
  const isPart = () => !!store.selection.importedElement;
  const key = () => store.selection.importedElement?.sourceKey || store.selection.activeObjectId;
  const read = a => ui.fields[groups[tab]+a].valueAsNumber;
  const shown = n => String(Number(n.toPrecision(7))).replace('.',',');
  const range = q('input[type=range]');
  const scaleLock = q('.ph-scale input');
  // Session setting only. Use the same switch for entries and touch gestures.
  store.phoneProportionalScale = scaleLock.checked;
  scaleLock.onchange = () => { store.phoneProportionalScale = scaleLock.checked; };
  const pressed = (button,on) => button.setAttribute('aria-pressed',String(on));

  const magnet=q('[data-pivot-snap]');
  magnet.onclick=()=>ui.partEditor.drag.toggleSnap();
  function refresh(next) {
    pressed(magnet,ui.partEditor.drag.snap);
    tab = next;
    if (!groups[tab] || !object()) return;
    if (selection !== key() || lastPoint !== point()) {
      selection = key();
      lastPoint = point();
      const previous = choices.get(selection);
      chosen = previous?.point===lastPoint ? previous.mode : lastPoint === '0,0,0' ? 'origin' : 'custom';
    }
    for (const button of host.querySelectorAll('[data-preset]')) pressed(button,button.dataset.preset===chosen);
    for (const button of host.querySelectorAll('[data-rotate]')) pressed(button,button.dataset.rotate===axis);
    for (const button of host.querySelectorAll('[data-space]')) pressed(button,button.dataset.space===store.coordinateSpace);
    for (const f of fields) {
      const a = f.dataset.axis;
      const val = read(a) * (tab==='scale'?100:1);
      const unit = tab==='scale'?'%':tab==='rotate'?'°':ui.unit();
      if (document.activeElement!==f) f.value = shown(val);
      f.nextElementSibling.textContent = unit;
      f.parentElement.classList.toggle('ph-current',tab==='rotate' && axis===a);
    }
    if (tab==='rotate' && !range.matches(':active')) range.value=read(axis);
  }

  function changePoint(mode, a, value) {
    if (mode!=='custom' || a) ui.partEditor.setPoint(mode,a,value);
    chosen=mode;
    lastPoint=point();
    choices.set(selection,{point:lastPoint,mode});
    refresh(tab);
  }

  function commit(a,value) {
    const o = object();
    if (!o || key()!==selection || store.isObjectLocked(o.objectId)) return;
    if (tab==='scale') value/=100;
    if (!Number.isFinite(value) || (tab==='scale' && Math.abs(value)<1e-9)) {
      ui.setStatus('Gültige Zahl eingeben · Größe darf nicht null sein');
      return;
    }
    if (read(a)===value) return;
    if (tab==='pivot') return changePoint('custom',a,value);
    const proportional=tab==='scale' && store.phoneProportionalScale;
    if (isPart()) ui.partEditor.edit(groups[tab],a,value,proportional);
    else {
      if (proportional) {
        const ratio=value/read(a);
        for (const k of axes) ui.fields['s'+k].value=read(k)*ratio;
      } else ui.fields[groups[tab]+a].value=value;
      ui.commitTransform();
    }
    refresh(tab);
  }

  host.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button || !object() || store.isObjectLocked(object().objectId)) return;
    const data=button.dataset;
    if (data.space) store.setCoordinateSpace(data.space);
    if (data.preset) {
      changePoint(data.preset);
      if (data.preset==='custom') fields[0].focus();
    }
    if (data.rotate) {axis=data.rotate;refresh(tab);}
    if (data.turn) commit(axis,read(axis)+Number(data.turn));
  });
  range.oninput=()=>{ q('[data-axis="'+axis+'"]').value=range.value; };
  range.onchange=()=>commit(axis,range.valueAsNumber);
  range.onpointercancel=()=>refresh(tab);
  // iOS's decimal pad does not always have a minus key. Keep a sign toggle in reach.
  const pad=q('.ph-sign');
  pad.onpointerdown=e=>e.preventDefault();
  pad.firstElementChild.onclick=()=>{
    const f=document.activeElement;
    if (fields.includes(f)) f.value=f.value.startsWith('-')?f.value.slice(1):'-'+f.value;
  };
  pad.lastElementChild.onclick=()=>document.activeElement.blur();
  for (const f of fields) {
    let initial,source,mode;
    f.onfocus=()=>{
      initial=f.value; source=key(); mode=tab;
      if (tab==='rotate') {axis=f.dataset.axis;refresh(tab);}
      pad.hidden=false;
      f.select();
    };
    f.onkeydown=e=>{
      if (e.key==='Escape') f.value=initial;
      if (e.key==='Enter'||e.key==='Escape') { e.preventDefault(); f.blur(); }
    };
    f.onblur=()=>{
      pad.hidden=true;
      if (source===key() && mode===tab && initial!==f.value) {
        const str=f.value.trim().replace(',','.');
        commit(f.dataset.axis,str ? Number(str) : NaN);
      }
      refresh(tab);
    };
  }
  return refresh;
}
