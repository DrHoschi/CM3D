// The image data stays shared. Each edited part owns its own sampler views
// and one UV adjustment. Percentage scale describes the visible motif size.
export const originalUV = Object.freeze({scale:100, rotation:0, offsetU:0, offsetV:0});
export const originalTiles = Object.freeze({
  tilesU:1, tilesV:1, mirrorU:false, mirrorV:false, alternateU:false, alternateV:false
});
const defaults=Object.freeze({...originalUV,...originalTiles});
const keys=Object.keys(defaults);
const uvKeys=Object.keys(originalUV);
const slots = ['map','normalMap','roughnessMap','metalnessMap','aoMap'];
const same = (a,b) => keys.every(k=>a[k]===b[k]);
const validCount = n => Number.isInteger(n) && n>=1 && n<=100;
const valid = t => t && uvKeys.every(k=>Number.isFinite(t[k])) &&
  t.scale>=1 && t.scale<=10000 && Math.abs(t.rotation)<=360 &&
  Math.abs(t.offsetU)<=1000 && Math.abs(t.offsetV)<=1000 &&
  validCount(t.tilesU) && validCount(t.tilesV) &&
  ['mirrorU','mirrorV','alternateU','alternateV'].every(k=>typeof t[k]==='boolean');

// V3.4.2 saved only the four alignment values. Never alter the loaded project
// just by displaying it, and reject malformed fields before creating a preview.
function settings(value) {
  if (!value) return null;
  const t={...originalTiles,...value};
  return valid(t)?Object.fromEntries(keys.map(k=>[k,t[k]])):null;
}

// Compose the edit with the authored mapping. Precompute the center correction
// in offset since KHR_texture_transform has no "center" parameter.
function align(view, source, t, wrapping) {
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
  // Multiply the entire mapping (including its offset) so even counts
  // start at a full tile. 1 - u reverses the first tile even in mirror mode.
  const du=t.tilesU*(t.mirrorU?-1:1), dv=t.tilesV*(t.mirrorV?-1:1);
  view.repeat.set(view.repeat.x*du,view.repeat.y*dv);
  view.offset.set(view.offset.x*du+(t.mirrorU?1:0),view.offset.y*dv+(t.mirrorV?1:0));
  const wrap=(original,count,alternate)=>alternate?wrapping.MirroredRepeatWrapping:
    count>1?wrapping.RepeatWrapping:original;
  const s=wrap(source.wrapS,t.tilesU,t.alternateU), vWrap=wrap(source.wrapT,t.tilesV,t.alternateV);
  if (view.wrapS!==s || view.wrapT!==vWrap) {
    view.wrapS=s;
    view.wrapT=vWrap;
    view.needsUpdate=true;
  }
  view.updateMatrix();
}

// With authored tangents, Three normally keeps the normal's tangent frame
// fixed even when the map turns. Use its UV-derived frame while rotated or mirrored,
// matching GLTFLoader's Y convention without changing shared geometry.
function syncTangents(node, state, transformed) {
  const m=node.material;
  const needed=transformed && m.normalMap && !node.isSkinnedMesh && !node.isInstancedMesh &&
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

// Mirrored repeat changes the lookup after the shader has calculated the
// tangent frame. Reverse the corresponding tangent on each odd tile so a
// raised detail stays raised across the seam, including for negative UVs.
function mirrorNormalHandler(wrapping) {
  const patches=new WeakMap();
  return function prepareMaterial(material) {
    const normal=material.normalMap;
    const mirrored=wrapping?.MirroredRepeatWrapping;
    const mask=normal && mirrored!=null ?
      (normal.wrapS===mirrored?1:0) | (normal.wrapT===mirrored?2:0) : 0;
    const old=patches.get(material);
    if ((old?.mask || 0)===mask) return;
    if (old) {
      material.onBeforeCompile=old.compile;
      material.customProgramCacheKey=old.cacheKey;
      patches.delete(material);
    }
    if (mask) {
      const compile=material.onBeforeCompile, cacheKey=material.customProgramCacheKey;
      const key=cacheKey.call(material)+'-cm3d-mirror-'+mask;
      const correction=[
        '#ifdef USE_NORMALMAP_TANGENTSPACE',
        mask&1?'tbn[0] *= 1.0 - 2.0 * mod(floor(vNormalMapUv.x), 2.0);':'',
        mask&2?'tbn[1] *= 1.0 - 2.0 * mod(floor(vNormalMapUv.y), 2.0);':'',
        '#endif'
      ].join('\n');
      material.onBeforeCompile=function(shader,renderer) {
        compile.call(this,shader,renderer);
        const hook='#include <normal_fragment_maps>';
        shader.fragmentShader=shader.fragmentShader.replace(hook,correction+'\n'+hook);
      };
      material.customProgramCacheKey=()=>key;
      patches.set(material,{mask,compile,cacheKey});
    }
    material.needsUpdate=true;
  };
}

export function installLinkedTextures(store,runtime,{rootObject,singleMaterialNode,ensureLocalMaterial},wrapping) {
  const prepareMaterial=mirrorNormalHandler(wrapping);
  const states=new WeakMap();
  let preview=null;
  function get(id,key) {
    const value=rootObject(id)?.data?.importedOverrides?.uv?.[key];
    return settings(value) || defaults;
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
    const changed=!same(t,defaults);
    if (!changed && !state) return prepareMaterial(node.material);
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
      align(pair.view,source,t,wrapping);
      material[slot]=pair.view;
    }
    prepareMaterial(material);
    syncTangents(node,state,t.rotation%360!==0 || t.mirrorU || t.mirrorV);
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
    const next=settings(value);
    const error=!root || !node?'Bauteil nicht gefunden.':store.isObjectLocked?.(id)?'Die Auswahl ist gesperrt.':
      !next?'Bitte gültige Werte für die Ausrichtung eingeben.':status(node);
    if (error) { cancel(); return {ok:false,message:error}; }
    if (preview && preview.node!==node) cancel();
    if (live) {
      preview={node,id,key,value:next};
      project(node,next);
      return {ok:true};
    }
    preview=null;
    const previous=get(id,key);
    if (same(next,previous)) {project(node,next);return {ok:true,unchanged:true};}
    const tileEdit=Object.keys(originalTiles).some(k=>next[k]!==previous[k]);
    const before=store.snapshot();
    const overrides=root.data.importedOverrides??={};
    const uv=overrides.uv??={};
    if (same(next,defaults)) {
      delete uv[key];
      if (!Object.keys(uv).length) delete overrides.uv;
      if (!Object.keys(overrides).length) delete root.data.importedOverrides;
    } else uv[key]=next;
    project(node,next);
    store.touch();
    store.pushHistory(before,tileEdit?'Texturen kacheln und spiegeln':'Texturen ausrichten');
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
      runtime.modelRoot.traverse(node=>{ if (states.has(node)) project(node,defaults); });
      clear();
    };
  }
  return {get,status,prepareMaterial,refresh,refreshRoot,cancel,preview:(id,key,value)=>edit(id,key,value,true)};
}
