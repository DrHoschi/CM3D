import { originalUV, originalTiles } from '../runtime-three/linked-textures.js?v=3.4.4';
import { pbrSlots } from '../runtime-three/pbr-maps.js?v=3.4.4';

const axes=[
  ['scale','Größe','%',10,400,1,10000],
  ['rotation','Drehung','°',-180,180,-360,360],
  ['offsetU','Horizontal','%',-100,100,-1000,1000],
  ['offsetV','Vertikal','%',-100,100,-1000,1000]
];
const number=value=>String(value).replace('.',',');
const chain='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 15l6-6m-5-3 2-2a5.7 5.7 0 0 1 8 8l-3 3m-3 3-2 2a5.7 5.7 0 0 1-8-8l3-3"/></svg>';

const directions=[['U','Horizontal'],['V','Vertikal']];
function tileColumn(axis,label) {
  const horizontal=axis==='U';
  return `<div class="uv-direction" data-tile-axis="${axis}" role="group" aria-label="${label}">
    <label for="uv-count-${axis}">
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path transform="rotate(${horizontal?0:90} 10 10)" d="M2 10h16M6 6l-4 4 4 4m8-8 4 4-4 4"/>
      </svg>${label}
    </label>
    <div class="uv-count">
      <button type="button" data-step="-1" aria-label="${label} weniger Kacheln">−</button>
      <input id="uv-count-${axis}" inputmode="numeric" enterkeyhint="done" type="text"
        autocomplete="off" aria-label="Kacheln ${label.toLowerCase()}">
      <button type="button" data-step="1" aria-label="${label} mehr Kacheln">+</button>
    </div>
    <button type="button" data-toggle="mirror${axis}" aria-pressed="false">Spiegeln</button>
    <button type="button" data-toggle="alternate${axis}" aria-pressed="false">Jede 2. spiegeln</button>
  </div>`;
}

export function createAlignmentEditor(store,imported,notify) {
  const {linked}=imported;
  const panel=document.createElement('section');
  panel.className='uv-editor';
  panel.setAttribute('aria-label','Texturen ausrichten');
  panel.innerHTML=`
    <div class="uv-heading">${chain}<span></span></div>
    <div class="uv-align">
    ${axes.map(([key,label,unit,min,max])=>`
      <div class="uv-row" data-uv="${key}">
        <label for="uv-range-${key}">${label}</label>
        <input id="uv-range-${key}" type="range" min="${min}" max="${max}" step="1">
        <div class="uv-value">
          <input type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" spellcheck="false"
            aria-label="${label} in ${unit==='%'?'Prozent':'Grad'}">
          <span>${unit}</span>
        </div>
      </div>`).join('')}
    <div class="uv-actions">
      <button type="button" data-uv-turn="-90" aria-label="90 Grad nach links">−90°</button>
      <button type="button" data-uv-turn="90" aria-label="90 Grad nach rechts">+90°</button>
      <button type="button" data-uv-reset>Zurücksetzen</button>
    </div>
    </div>
    <div class="uv-tiling">
      <div class="uv-directions">${directions.map(d=>tileColumn(...d)).join('')}</div>
      <div class="uv-actions">
        <button type="button" data-grid="2" aria-label="2 mal 2 Kacheln">2 × 2</button>
        <button type="button" data-grid="4" aria-label="4 mal 4 Kacheln">4 × 4</button>
        <button type="button" data-tile-reset>Zurücksetzen</button>
      </div>
    </div>
    <div class="uv-pad" hidden>
      <button type="button" aria-label="Vorzeichen wechseln">±</button><button type="button">Fertig</button>
    </div>`;
  const q=selector=>panel.querySelector(selector);
  const title=q('.uv-heading span'),reset=q('[data-uv-reset]'),pad=q('.uv-pad');
  const controls=axes.map(([key,label,unit,,,min,max])=>{
    const row=q('[data-uv="'+key+'"]');
    return {key,label,unit,min,max,row,input:row.querySelector('input[type=text]'),range:row.querySelector('input[type=range]')};
  });
  const tiling=q('.uv-tiling'),alignment=q('.uv-align'),tileReset=q('[data-tile-reset]');
  const counts=directions.map(([axis,label])=>{
    const row=q('[data-tile-axis="'+axis+'"]');
    return {key:'tiles'+axis,label,min:1,max:100,row,input:row.querySelector('input'),
      less:row.querySelector('[data-step="-1"]'),more:row.querySelector('[data-step="1"]')};
  });
  const toggles=panel.querySelectorAll('[data-toggle]');
  let active=null, gesture=null, typing=null;
  function selection() {
    const part=store.selection.importedElement;
    if (!part || part.rootObjectId!==store.selection.activeObjectId || store.isObjectLocked(part.rootObjectId)) return null;
    const node=imported.runtimeNode(part.rootObjectId,part.sourceKey);
    if (!node?.isMesh || !node.material || Array.isArray(node.material)) return null;
    return {id:part.rootObjectId,key:part.sourceKey,node};
  }
  function show(values) {
    for (const {key,unit,range,input} of controls) {
      if (typing?.input!==input) input.value=number(values[key]);
      if (gesture?.range!==range) range.value=values[key];
      range.setAttribute('aria-valuetext',number(values[key])+' '+unit);
    }
    for (const {key,input,less,more,min,max} of counts) {
      if (typing?.input!==input) input.value=String(values[key]);
      less.disabled=values[key]<=min;
      more.disabled=values[key]>=max;
    }
    for (const button of toggles) button.setAttribute('aria-pressed',String(values[button.dataset.toggle]));
    tileReset.disabled=Object.keys(originalTiles).every(k=>values[k]===originalTiles[k]);
    reset.disabled=axes.every(([key])=>values[key]===originalUV[key]);
  }
  function cancel() {
    if (gesture) {
      gesture=null;
      linked.cancel();
    }
    if (typing) {
      const field=typing.input;
      typing=null;
      pad.hidden=true;
      field.blur();
    }
  }
  function refresh(visible,mode='both') {
    if (mode!=='both' && ((mode==='tiles')!==alignment.hidden)) cancel();
    alignment.hidden=mode==='tiles';
    tiling.hidden=mode==='align';
    const next=visible?selection():null;
    const reason=next && linked.status(next.node);
    if (!next || reason || next.node!==active?.node) cancel();
    panel.hidden=!next || !!reason;
    active=panel.hidden?null:next;
    if (!active) return reason;
    const material=next.node.material;
    const names=[material.map && 'Basisfarbe',material.normalMap && 'Normal Map',
      ...pbrSlots.map(def=>material[def.map] && def.name)].filter(Boolean);
    title.textContent=names.length>2?names.length+' Texturen gekoppelt':names.join(' + ');
    title.title=names.join(' + ');
    if (!gesture) show(linked.get(active.id,active.key));
    return '';
  }
  function apply(change,live=false) {
    if (!active || active.node!==selection()?.node) return cancel();
    const {id,key}=active;
    const next={...linked.get(id,key),...change};
    const result=live?linked.preview(id,key,next):store.setImportedTextureTransform(id,key,next);
    if (!result.ok) notify(result.message);
    show(result.ok?next:linked.get(id,key));
  }
  for (const control of controls) {
    const {key,range}=control;
    range.onpointerdown=e=>{
      if (!active || !e.isPrimary || gesture) return;
      if (typing) typing.input.blur();
      gesture={range,id:e.pointerId,changed:false};
      range.setPointerCapture(e.pointerId);
    };
    range.oninput=()=>{
      if (gesture && gesture.range!==range) return;
      if (gesture) gesture.changed=true;
      apply({[key]:range.valueAsNumber},true);
    };
    range.onchange=()=>{
      if (!gesture) apply({[key]:range.valueAsNumber});
    };
    range.onpointerup=e=>{
      if (gesture?.range!==range || gesture.id!==e.pointerId) return;
      // A tap on an unmoved thumb must preserve a more precise typed value.
      const {changed}=gesture;
      gesture=null;
      if (changed) apply({[key]:range.valueAsNumber});
    };
    range.onpointercancel=range.onlostpointercapture=e=>{
      if (gesture?.range!==range || gesture.id!==e.pointerId) return;
      cancel();
      if (active) show(linked.get(active.id,active.key));
    };
  }
  for (const control of [...controls,...counts]) {
    const {key,input,label,unit,min,max,range}=control;
    input.onfocus=()=>{
      typing=control;
      pad.hidden=false;
      pad.firstElementChild.hidden=min>=0;
      input.select();
    };
    input.onkeydown=e=>{
      if (e.key==='Escape' || e.key==='Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (e.key==='Escape') typing=null;
        input.blur();
      }
    };
    input.onblur=()=>{
      const save=typing===control;
      typing=null;
      pad.hidden=true;
      if (!active) return;
      const str=input.value.trim().replace(',','.');
      const value=Number(str);
      if (save && str && Number.isFinite(value) && value>=min && value<=max &&
          (range || Number.isInteger(value))) apply({[key]:value});
      else {
        if (save) notify(range?label+' zwischen '+min+' und '+max+' '+unit+' eingeben.':
          'Für die Kacheln eine ganze Zahl von 1 bis 100 eingeben.');
        show(linked.get(active.id,active.key));
      }
    };
  }
  pad.onpointerdown=e=>e.preventDefault();
  pad.firstElementChild.onclick=()=>{
    if (!typing) return;
    const {input}=typing;
    input.value=input.value.startsWith('-')?input.value.slice(1):'-'+input.value;
  };
  pad.lastElementChild.onclick=()=>typing?.input.blur();
  for (const button of panel.querySelectorAll('[data-uv-turn]')) button.onclick=()=>{
    if (!active) return;
    let rotation=linked.get(active.id,active.key).rotation+Number(button.dataset.uvTurn);
    if (rotation>180) rotation-=360;
    if (rotation< -180) rotation+=360;
    apply({rotation});
  };
  for (const {key,less,more} of counts) {
    for (const button of [less,more]) button.onclick=()=>{
      if (!active) return;
      apply({[key]:linked.get(active.id,active.key)[key]+Number(button.dataset.step)});
    };
  }
  for (const button of toggles) button.onclick=()=>{
    if (!active) return;
    const key=button.dataset.toggle;
    apply({[key]:!linked.get(active.id,active.key)[key]});
  };
  for (const button of panel.querySelectorAll('[data-grid]')) button.onclick=()=>{
    const n=Number(button.dataset.grid);
    apply({tilesU:n,tilesV:n});
  };
  tileReset.onclick=()=>apply(originalTiles);
  reset.onclick=()=>apply(originalUV);
  return {panel,refresh,cancel};
}
