// The three scalar textures are linear data. glTF uses red for occlusion,
// green for roughness and blue for metallic, even when stored separately.
export const pbrSlots = Object.freeze([
  {slot:'roughness', map:'roughnessMap', factor:'roughness', property:'roughness', channel:1, title:'Rauheit', name:'Roughness'},
  {slot:'metalness', map:'metalnessMap', factor:'metalness', property:'metallic', channel:2, title:'Metall', name:'Metalness'},
  {slot:'ao', map:'aoMap', factor:'aoMapIntensity', property:'aoIntensity', channel:0, title:'Schatten', name:'AO'}
]);

export function mappingSource(base, map) {
  // A glTF metallic/roughness pair must use the same coordinates on export.
  const pair=map==='metalnessMap' || map==='roughnessMap';
  return base?.[map] || (pair && (base?.roughnessMap || base?.metalnessMap)) ||
    base?.map || base?.normalMap || base?.roughnessMap || base?.metalnessMap || base?.aoMap || null;
}

export function installPbrMaps(store, ui, dependencies) {
  const {rootObject,singleMaterialNode,rememberBaseMaterial,ensureLocalMaterial,loadTexture,textureMap,
    materialMap,textureAsset,linked,imageMime}=dependencies;
  const find=key=>pbrSlots.find(item=>item.slot===key);
  const supported=node=>!!node?.material?.isMeshStandardMaterial;
  const source=(node,def)=>mappingSource(rememberBaseMaterial(node),def.map);
  const available=(node,def)=>{
    const channel=source(node,def)?.channel || 0;
    return !!node.geometry?.attributes?.[channel?'uv'+channel:'uv'];
  };
  const errorFor=(id,node,def)=>{
    if (!def || !node || !rootObject(id)) return 'Bitte ein einzelnes GLB-Bauteil wählen.';
    if (store.isObjectLocked?.(id)) return 'Die Auswahl ist gesperrt.';
    if (!supported(node)) return 'Dieses Material unterstützt keine PBR-Texturen.';
    return '';
  };

  function assign(id,key,node,def,texture) {
    const base=rememberBaseMaterial(node), material=ensureLocalMaterial(node);
    material[def.map]=texture || base[def.map] || null;
    // A metalness factor of zero would hide a newly loaded metalness image.
    // Keep explicitly edited material values, including an intentional zero.
    const explicit=materialMap(id)[key]?.[def.property];
    material[def.factor]=explicit ?? (texture ? 1 : base[def.factor]);
    linked.refresh(id,key,node);
    material.needsUpdate=true;
  }

  function hydrate(id,key,node,def) {
    const ref=textureMap(id)[key]?.[def.slot];
    const asset=ref && textureAsset(ref);
    if (!asset || !available(node,def)) {
      assign(id,key,node,def,null);
      return;
    }
    loadTexture(asset,def.slot,source(node,def)).then(texture=>{
      // A replacement, removal, undo or model reload may win the decode race.
      if (textureMap(id)[key]?.[def.slot]!==ref || singleMaterialNode(id,key)!==node) return;
      assign(id,key,node,def,texture);
      store.emit('importedPbrHydrated',{rootObjectId:id,sourceKey:key,slot:def.slot,assetId:ref,ok:!!texture});
      if (!texture) ui.setStatus?.(def.name+' konnte nicht geladen werden.');
      ui.render();
    });
  }
  function hydrateRoot(id) {
    for (const [key,entry] of Object.entries(textureMap(id))) {
      const node=singleMaterialNode(id,key);
      if (!supported(node)) continue;
      for (const def of pbrSlots) if (entry[def.slot]) hydrate(id,key,node,def);
    }
  }

  function change(id,key,slot,file,resetFactor=false) {
    const def=find(slot),node=singleMaterialNode(id,key);
    const error=errorFor(id,node,def);
    if (error) return {ok:false,message:error};
    const object=rootObject(id),current=textureMap(id)[key]?.[slot];
    const remove=file===null;
    let asset;
    if (remove) {
      if (!current && !(resetFactor && materialMap(id)[key]?.[def.property]!=null)) return {ok:true,unchanged:true};
    } else {
      if (!available(node,def)) return {ok:false,message:'Für dieses Bauteil fehlen die Texturkoordinaten.'};
      const {mimeType,dataUrl,name}=file || {};
      const prefix='data:'+mimeType+';base64,';
      if (!imageMime.test(mimeType) || typeof dataUrl!=='string' ||
          !dataUrl.startsWith(prefix) || dataUrl.length<=prefix.length) {
        return {ok:false,message:'Bitte ein PNG-, JPEG- oder WebP-Bild auswählen.'};
      }
      // A packed image can be assigned to all three slots without storing it three times.
      asset=store.project.assets?.find(a=>a.kind==='image.texture' && a.dataUrl===dataUrl);
      if (asset && current===asset.assetId) return {ok:true,unchanged:true,assetId:current};
      if (!asset) asset={assetId:'asset_'+crypto.randomUUID(),kind:'image.texture',name:String(name || def.name),
        format:mimeType.split('/')[1],mimeType,dataUrl};
    }
    const before=store.snapshot();
    const overrides=object.data.importedOverrides??={};
    const textures=overrides.texture??={};
    const entry=textures[key]??={};
    if (remove) {
      delete entry[slot];
      if (!Object.keys(entry).length) delete textures[key];
      if (!Object.keys(textures).length) delete overrides.texture;
      if (resetFactor && overrides.material?.[key]) {
        delete overrides.material[key][def.property];
        if (!Object.keys(overrides.material[key]).length) delete overrides.material[key];
        if (!Object.keys(overrides.material).length) delete overrides.material;
      }
      if (!Object.keys(overrides).length) delete object.data.importedOverrides;
    } else {
      store.project.assets??=[];
      if (!store.project.assets.includes(asset)) store.project.assets.push(asset);
      entry[slot]=asset.assetId;
    }
    store.touch();
    store.pushHistory(before,def.name+'-Map '+(remove?'zurücksetzen':'ersetzen'));
    hydrate(id,key,node,def);
    store.emit('importedPbrChanged',{rootObjectId:id,sourceKey:key,slot,assetId:asset?.assetId || null});
    ui.render();
    return {ok:true,assetId:asset?.assetId || null};
  }
  store.setImportedTexture=(id,key,slot,file)=>change(id,key,slot,file || {});
  store.removeImportedTexture=(id,key,slot)=>change(id,key,slot,null);
  store.resetImportedTextureSlot=(id,key,slot)=>change(id,key,slot,null,true);
  return {hydrateRoot,supported,available,ensureLocalMaterial};
}
