import { originalUV } from '../runtime-three/linked-textures.js';

const axes=[
  ['scale','Größe','%',10,400,1,10000],
  ['rotation','Drehung','°',-180,180,-360,360],
  ['offsetU','Horizontal','%',-100,100,-1000,1000],
  ['offsetV','Vertikal','%',-100,100,-1000,1000]
];
const number=value=>String(value).replace('.',',');
const chain='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 15l6-6m-5-3 2-2a5.7 5.7 0 0 1 8 8l-3 3m-3 3-2 2a5.7 5.7 0 0 1-8-8l3-3"/></svg>';

export function createAlignmentEditor(store,imported,notify) {
  const {linked}=imported;
  const panel=document.createElement('section');
  panel.className='uv-editor';
  panel.setAttribute('aria-label','Texturen ausrichten');
  panel.innerHTML=`
    <div class="uv-heading">${chain}<span></span></div>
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
    <div class="uv-pad" hidden>
      <button type="button" aria-label="Vorzeichen wechseln">±</button><button type="button">Fertig</button>
    </div>`;
  const q=selector=>panel.querySelector(selector);
  const title=q('.uv-heading span'),reset=q('[data-uv-reset]'),pad=q('.uv-pad');
  const controls=axes.map(([key,label,unit,,,min,max])=>{
    const row=q('[data-uv="'+key+'"]');
    return {key,label,unit,min,max,row,input:row.querySelector('input[type=text]'),range:row.querySelector('input[type=range]')};
  });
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
  function refresh(visible) {
    const next=visible?selection():null;
    const reason=next && linked.status(next.node);
    if (!next || reason || next.node!==active?.node) cancel();
    panel.hidden=!next || !!reason;
    active=panel.hidden?null:next;
    if (!active) return reason;
    const {map,normalMap}=next.node.material;
    title.textContent=map && normalMap?'Basisfarbe + Normal Map':map?'Basisfarbe':'Normal Map';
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
    const {key,range,input,label,unit,min,max}=control;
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
      refresh(true);
    };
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
      if (save && str && Number.isFinite(value) && value>=min && value<=max) apply({[key]:value});
      else {
        if (save) notify(label+' zwischen '+min+' und '+max+' '+unit+' eingeben.');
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
  reset.onclick=()=>apply(originalUV);
  return {panel,refresh,cancel};
}
