import { pbrSlots } from '../runtime-three/pbr-maps.js?v=3.4.4';

const hints={roughness:'Glänzend oder matt',metalness:'Metallische Flächen',ao:'Dunkle Fugen und Ecken'};
const resetIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8.3 8.3 0 1 1 1 7M4 4v6h6"/></svg>';

function tile(def) {
  const {slot,title,name}=def;
  return `<div class="pbr-row" data-pbr="${slot}">
    <input type="file" id="material-${slot}-map-file" accept="image/png,image/jpeg,image/webp" hidden>
    <div class="pbr-actions">
      <button type="button" class="pbr-file" aria-label="${name}-Map laden">
        <canvas width="80" height="80" aria-hidden="true"></canvas>
        <span class="pbr-label">${title} <em>· ${name}</em><small></small></span><b></b>
      </button>
      <button type="button" class="pbr-reset" title="${title} und Bild zurücksetzen" aria-label="${title} und Bild zurücksetzen">${resetIcon}</button>
    </div>
    <label class="pbr-strength">
      <input type="range" min="0" max="100" step="1" aria-label="${title} in Prozent">
      <output></output>
    </label>
  </div>`;
}

// Show the channel sampled by the shader, including for a packed ORM image.
function preview(canvas,image,channel) {
  if (canvas.sourceImage===image) return;
  canvas.sourceImage=image;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const w=canvas.width,h=canvas.height;
  ctx.fillStyle='#182536';
  ctx.fillRect(0,0,w,h);
  if (!image?.width || !image?.height || image.data) {
    ctx.fillStyle='#85bfe9';
    ctx.textAlign='center';
    ctx.font='44px sans-serif';
    ctx.fillText(image?'▦':'+',w/2,55);
    return;
  }
  const side=Math.min(image.width,image.height);
  ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h);
  const d=pixels.data;
  for (let i=0;i<d.length;i+=4) d[i]=d[i+1]=d[i+2]=d[i+channel];
  ctx.putImageData(pixels,0,0);
}

async function readImage(file) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('Bitte PNG, JPEG oder WebP wählen.');
  const dataUrl=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('Die Datei konnte nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });
  const image=new Image();
  image.src=dataUrl;
  try { await image.decode(); }
  catch { throw Error('Das Bild konnte nicht geöffnet werden.'); }
  return {dataUrl,name:file.name,mimeType:file.type};
}

export function createPbrPanel(store,imported,notify) {
  const {pbr}=imported;
  const panel=document.createElement('section');
  panel.className='pbr-panel';
  panel.hidden=true;
  panel.setAttribute('aria-label','PBR-Texturen');
  panel.innerHTML=pbrSlots.map(tile).join('')+'<p>Graustufenbild oder kombinierte ORM-Textur auswählen.</p>';
  const hint=panel.querySelector('p');
  let active=null, drag=null;
  function selection() {
    const item=store.selection.importedElement;
    if (!item || store.selection.activeObjectId!==item.rootObjectId || store.isObjectLocked(item.rootObjectId)) return null;
    const {rootObjectId:id,sourceKey:key}=item;
    const node=imported.runtimeNode(id,key);
    return node?.isMesh && pbr.supported(node)?{id,key,node}:null;
  }
  function stop() {
    if (!drag) return;
    drag.material[drag.def.factor]=drag.before;
    drag=null;
  }
  const rows=pbrSlots.map(def=>{
    const row=panel.querySelector('[data-pbr="'+def.slot+'"]');
    const q=s=>row.querySelector(s);
    const file=q('input[type=file]'),button=q('.pbr-file'),reset=q('.pbr-reset');
    const range=q('input[type=range]'),output=q('output'),slider=q('.pbr-strength');
    const display=value=>{
      output.textContent=Math.round(value*100)+' %';
      range.setAttribute('aria-valuetext',output.textContent);
    };
    let request=0;
    button.onclick=()=>{if (active && !button.disabled) file.click();};
    file.onchange=async()=>{
      const chosen=file.files[0],target=active;
      file.value='';
      if (!chosen || !target) return;
      const serial=++request;
      try {
        const image=await readImage(chosen);
        if (serial!==request || target.node!==selection()?.node) return;
        const result=store.setImportedTexture(target.id,target.key,def.slot,image);
        if (!result.ok) notify(result.message);
      } catch (e) { if (serial===request) notify(e.message); }
    };
    reset.onclick=()=>{
      if (!active) return;
      request++;
      stop();
      const result=store.resetImportedTextureSlot(active.id,active.key,def.slot);
      if (!result.ok) notify(result.message);
    };
    range.oninput=()=>{
      if (!active || active.node!==selection()?.node) return stop();
      if (drag?.def!==def) {
        stop();
        const material=pbr.ensureLocalMaterial(active.node);
        drag={material,def,before:material[def.factor]};
      }
      drag.material[def.factor]=range.valueAsNumber/100;
      display(drag.material[def.factor]);
    };
    function commit() {
      if (drag?.def!==def) return;
      const value=range.valueAsNumber/100;
      const changed=value!==drag.before;
      stop();
      if (!changed || !active || active.node!==selection()?.node) return;
      const result=store.setImportedMaterialProperty(active.id,active.key,def.property,value);
      if (!result.ok) notify(result.message);
    }
    range.onchange=commit;
    range.onpointerup=commit;
    range.onpointercancel=()=>{
      if (drag?.def===def) {stop();refresh(true);}
    };
    return ()=>{
      const {id,key,node}=active,material=node.material;
      const overrides=store.getObject(id).data.importedOverrides;
      const ref=overrides?.texture?.[key]?.[def.slot];
      const asset=ref && store.project.assets.find(a=>a.assetId===ref);
      const texture=material[def.map];
      const enabled=pbr.available(node,def);
      button.disabled=!enabled;
      reset.hidden=!ref && overrides?.material?.[key]?.[def.property]==null;
      q('b').textContent=texture || ref?'Ändern':'Laden';
      q('small').textContent=!enabled?'Texturkoordinaten fehlen':ref?asset?.name || 'Bild fehlt':
        texture?'Original im Modell':hints[def.slot];
      preview(q('canvas'),texture?.image || null,def.channel);
      slider.hidden=!texture;
      if (drag?.def!==def) {
        range.value=Math.round(material[def.factor]*100);
        display(material[def.factor]);
      }
      return !!texture;
    };
  });

  function refresh(visible) {
    const next=visible?selection():null;
    if (active?.node!==next?.node) stop();
    active=next;
    panel.hidden=!active;
    if (!active) return;
    const present=rows.map(render=>render());
    hint.hidden=present.some(Boolean);
  }
  return {panel,refresh};
}
