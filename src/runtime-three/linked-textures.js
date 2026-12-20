// The image data stays shared. Each edited part owns just two sampler views
// and one UV adjustment. Percentage scale describes the visible motif size.
export const originalUV = Object.freeze({scale:100, rotation:0, offsetU:0, offsetV:0});
const keys = Object.keys(originalUV);
const slots = ['map','normalMap'];
const same = (a,b) => keys.every(k=>a[k]===b[k]);
const valid = t => t && keys.every(k=>Number.isFinite(t[k])) &&
  t.scale>=1 && t.scale<=10000 && Math.abs(t.rotation)<=360 &&
  Math.abs(t.offsetU)<=1000 && Math.abs(t.offsetV)<=1000;

// Compose the edit with the authored mapping. Precompute the center correction
// in offset since KHR_texture_transform has no "center" parameter.
function align(view, source, t) {
  const {x:rx,y:ry}=source.repeat;
  const {x:cx,y:cy}=source.center;
  const a=source.rotation, dx=.5-cx, dy=.5-cy;
  const u=cx+source.offset.x+rx*(Math.cos(a)*dx+Math.sin(a)*dy);
  const v=cy+source.offset.y+ry*(-Math.sin(a)*dx+Math.cos(a)*dy);
  const angle=a+t.rotation*Math.PI/180;
  const x=.5+t.offsetU/100, y=.5+t.offsetV/100;
  view.center.set(0,0);
  view.rotation=angle;
  view.repeat.copy(source.repeat).multiplyScalar(100/t.scale);
  view.offset.set(u-view.repeat.x*(Math.cos(angle)*x+Math.sin(angle)*y),
    v-view.repeat.y*(-Math.sin(angle)*x+Math.cos(angle)*y));
  view.updateMatrix();
}

// With authored tangents, Three normally keeps the normal's tangent frame
// fixed even when the map turns. Use its UV-derived frame while rotated,
// matching GLTFLoader's Y convention without changing shared geometry.
function syncTangents(node, state, rotated) {
  const m=node.material;
  const needed=rotated && m.normalMap && !node.isSkinnedMesh && !node.isInstancedMesh &&
    !node.morphTargetInfluences?.length && !m.anisotropy;
  if (needed && !state.geometry && node.geometry.attributes.tangent) {
    const original=node.geometry;
    state.geometry=original;
    state.derived=original.clone().deleteAttribute('tangent');
    node.geometry=state.derived;
    if (m.normalScale) m.normalScale.y*=-1;
    if (m.clearcoatNormalScale) m.clearcoatNormalScale.y*=-1;
    m.needsUpdate=true;
  } else if (!needed && state.geometry) {
    node.geometry=state.geometry;
    state.derived.dispose();
    state.geometry=state.derived=null;
    if (m.normalScale) m.normalScale.y*=-1;
    if (m.clearcoatNormalScale) m.clearcoatNormalScale.y*=-1;
    m.needsUpdate=true;
  }
}

export function installLinkedTextures(store,runtime,{rootObject,singleMaterialNode,ensureLocalMaterial}) {
  const states=new WeakMap();
  let preview=null;
  function get(id,key) {
    const value=rootObject(id)?.data?.importedOverrides?.uv?.[key];
    return valid(value)?value:originalUV;
  }
  function status(node) {
    if (!node?.isMesh || !node.material || Array.isArray(node.material)) return 'Einzelteil mit einem Material wählen.';
    const textures=slots.map(k=>node.material[k]).filter(Boolean);
    if (!textures.length) return 'Zuerst eine Textur laden.';
    if (textures.some(tex=>!node.geometry?.attributes?.[tex.channel?'uv'+tex.channel:'uv'])) {
      return 'Für dieses Teil fehlen die Texturkoordinaten.';
    }
    return '';
  }

  function project(node,t) {
    let state=states.get(node);
    const changed=!same(t,originalUV);
    if (!changed && !state) return;
    if (!state) {
      if (!ensureLocalMaterial(node)) return;
      states.set(node,state={});
    }
    const material=node.material;
    for (const slot of slots) {
      const current=material[slot], old=state[slot];
      // The upload path can replace just one of the inputs asynchronously.
      const source=old && current===old.view ? old.source : current;
      if (old && (old.source!==source || !changed)) {
        old.view.dispose();
        delete state[slot];
      }
      if (!changed || !source) { material[slot]=source; continue; }
      const pair=state[slot]??={source,view:source.clone()};
      align(pair.view,source,t);
      material[slot]=pair.view;
    }
    syncTangents(node,state,t.rotation%360!==0);
    if (!changed) states.delete(node);
  }

  function refresh(id,key,node) {
    if (!node) return;
    const value=preview?.node===node?preview.value:get(id,key);
    project(node,value);
  }
  function refreshRoot(id) {
    const entries=rootObject(id)?.data?.importedOverrides?.uv;
    for (const key of Object.keys(entries||{})) refresh(id,key,singleMaterialNode(id,key));
    if (preview?.id===id && !entries?.[preview.key]) refresh(id,preview.key,preview.node);
  }
  function cancel() {
    const current=preview;
    preview=null;
    if (current && singleMaterialNode(current.id,current.key)===current.node) {
      project(current.node,get(current.id,current.key));
    }
  }
  function edit(id,key,value,live=false) {
    const root=rootObject(id), node=singleMaterialNode(id,key);
    const error=!root || !node?'Bauteil nicht gefunden.':store.isObjectLocked?.(id)?'Die Auswahl ist gesperrt.':
      !valid(value)?'Bitte gültige Werte für die Ausrichtung eingeben.':status(node);
    if (error) { cancel(); return {ok:false,message:error}; }
    if (preview && preview.node!==node) cancel();
    const next=Object.fromEntries(keys.map(k=>[k,value[k]]));
    if (live) {
      preview={node,id,key,value:next};
      project(node,next);
      return {ok:true};
    }
    preview=null;
    if (same(next,get(id,key))) {project(node,next);return {ok:true,unchanged:true};}
    const before=store.snapshot();
    const overrides=root.data.importedOverrides??={};
    const uv=overrides.uv??={};
    if (same(next,originalUV)) {
      delete uv[key];
      if (!Object.keys(uv).length) delete overrides.uv;
      if (!Object.keys(overrides).length) delete root.data.importedOverrides;
    } else uv[key]=next;
    project(node,next);
    store.touch();
    store.pushHistory(before,'Texturen ausrichten');
    store.emit('importedTextureTransformChanged',{rootObjectId:id,sourceKey:key});
    return {ok:true};
  }
  store.setImportedTextureTransform=(id,key,value)=>edit(id,key,value);
  store.subscribe(event=>{
    if (preview && ['selectionChanged','lockChanged','layerChanged','projectChanged','projectLoaded'].includes(event.type)) cancel();
  });

  // Release per-part sampler views before the renderer disposes a model.
  if (runtime.clearModelRoot) {
    const clear=runtime.clearModelRoot.bind(runtime);
    runtime.clearModelRoot=()=>{
      preview=null;
      runtime.modelRoot.traverse(node=>{ if (states.has(node)) project(node,originalUV); });
      clear();
    };
  }
  return {get,status,refresh,refreshRoot,cancel,preview:(id,key,value)=>edit(id,key,value,true)};
}
