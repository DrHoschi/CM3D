import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { createPivotSnap } from '../runtime-three/pivot-snap.js';

// An independent touch target above the canvas keeps OrbitControls and
// TransformControls out of this gesture. Only release writes to the project.
export function installPivotDrag(runtime,ui,{frame,bounds,setPoint}) {
  const {store,phone,camera,transform,renderer,orbit} = runtime;
  const canvas = renderer.domElement;
  const toolbar = ui.q('#edit-pivot');
  const magnet = ui.q('#pivot-snap');
  const overlay = document.createElement('div');
  overlay.className = 'cm-pivot-layer';
  overlay.innerHTML = '<div class="cm-pivot-targets"></div><button type="button" class="cm-pivot-handle" aria-label="Drehpunkt ziehen" title="Drehpunkt ziehen"></button><output></output>';
  overlay.hidden = true;
  runtime.container.parentElement.append(overlay);
  const [dots,handle,caption] = overlay.children;
  const {marker} = phone;
  const projected = new Vector3();
  const raycaster = new Raycaster();
  let tablet=false, snap=true, drag=null, lastPosition='';

  function desktopMode(on) {
    if (tablet===on) return;
    cancel();
    tablet=on;
    ui.q('#pivot-offscreen').hidden=true;
    toolbar.setAttribute('aria-pressed',String(on));
    toolbar.textContent=on?'Drehpunkt fertig':'Drehpunkt verschieben';
    if (!phone.active) {
      transform.enabled=!on;
      transform.getHelper().visible=!on && !!transform.object;
    }
  }
  toolbar.onclick=()=>{
    if (phone.active) ui.q('[data-ph="pivot"]').click();
    else desktopMode(!tablet);
  };
  function toggleSnap() {
    snap=!snap;
    magnet.setAttribute('aria-pressed',String(snap));
    store.emit('pivotSnapChanged');
  }
  magnet.onclick=toggleSnap;
  const active=()=>phone.active ? phone.panel==='pivot' : tablet;

  function update() {
    if (tablet && phone.active) desktopMode(false);
    if (!active() || !transform.object || !phone.outline.visible || runtime.sketchInput.enabled) {
      if (drag) cancel();
      if (marker.visible) marker.visible=false;
      if (!overlay.hidden) overlay.hidden=true;
      return;
    }
    if (tablet) transform.getHelper().visible=false;
    if (!drag) transform.object.getWorldPosition(marker.position);
    camera.updateMatrixWorld();
    projected.copy(marker.position).project(camera);
    marker.visible=projected.z>=-1 && projected.z<=1 && Math.abs(projected.x)<=1 && Math.abs(projected.y)<=1;
    // Keep an active drag captured even if a finger slips outside the view.
    const hidden=!marker.visible && !drag;
    if (overlay.hidden!==hidden) overlay.hidden=hidden;
    if (phone.active) {
      const guide=ui.q('.ph-pivot-guide span');
      const text=hidden?'Mit „Zentrum“ starten':'Goldenen Punkt ziehen';
      if (guide && guide.textContent!==text) guide.textContent=text;
    } else {
      const hint=ui.q('#pivot-offscreen');
      if (hint.hidden===hidden) hint.hidden=!hidden;
    }
    if (hidden) return;
    const x=(1+projected.x)*runtime.width/2, y=(1-projected.y)*runtime.height/2;
    const pos='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0)';
    if (pos!==lastPosition) handle.style.transform=lastPosition=pos;
  }

  function begin(e) {
    if (!active() || drag || !e.isPrimary || e.button!==0 || transform.dragging) return;
    const selected=frame();
    if (!selected) return;
    const {node,point,base}=selected;
    const box=bounds(node);
    if (box.isEmpty()) return;
    e.preventDefault();
    const rect=canvas.getBoundingClientRect();
    const origin=node.localToWorld(point.clone().sub(base));
    const plane=new Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()),origin);
    const targets=snap ? createPivotSnap(node,box,camera,rect.width,rect.height) : null;
    const start=origin.clone().project(camera);
    drag={selected,rect,plane,targets,id:e.pointerId,x:e.clientX,y:e.clientY,
      left:(1+start.x)*rect.width/2,top:(1-start.y)*rect.height/2,
      enabled:orbit.enabled};
    handle.setPointerCapture(e.pointerId);
    orbit.enabled=false;
    overlay.classList.add('is-dragging');
    caption.textContent=snap?'Ziel wählen':'Frei verschieben';
    for (const {x,y,kind} of targets?.points??[]) {
      const dot=document.createElement('i');
      dot.dataset.kind=kind;
      dot.style.left=x+'px';
      dot.style.top=y+'px';
      dots.append(dot);
    }
  }
  function move(e) {
    if (!drag || e.pointerId!==drag.id) return;
    const {rect,selected,targets,left,top,plane}=drag;
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if (!drag.next && Math.hypot(dx,dy)<3) return;
    const x=Math.max(0,Math.min(rect.width,left+dx));
    const y=Math.max(0,Math.min(rect.height,top+dy));
    const hit=targets?.pick(x,y);
    let local=hit?.point;
    if (!hit) {
      raycaster.setFromCamera(new Vector2(2*x/rect.width-1,1-2*y/rect.height),camera);
      const world=raycaster.ray.intersectPlane(plane,new Vector3());
      if (!world) return;
      local=selected.node.worldToLocal(world);
    }
    drag.next=local.clone().add(selected.base);
    marker.position.copy(selected.node.localToWorld(local));
    overlay.classList.toggle('is-snapped',!!hit);
    caption.textContent=hit?.kind || 'Frei verschieben';
    update();
  }
  function cancel() {
    if (!drag) return;
    const old=drag;
    drag=null;
    orbit.enabled=old.enabled;
    if (handle.hasPointerCapture(old.id)) handle.releasePointerCapture(old.id);
    overlay.classList.remove('is-dragging','is-snapped');
    dots.replaceChildren();
    caption.textContent='';
  }
  function finish(e) {
    if (!drag || e.pointerId!==drag.id) return;
    move(e);
    if (!drag) return;
    const {next,selected}=drag;
    cancel();
    const now=frame();
    if (next && active() && now?.node===selected.node && now.key===selected.key) setPoint('drag',null,next);
    update();
  }
  handle.addEventListener('pointerdown',begin);
  handle.addEventListener('pointermove',move);
  handle.addEventListener('pointerup',finish);
  handle.addEventListener('pointercancel',cancel);
  handle.addEventListener('lostpointercapture',cancel);
  window.addEventListener('resize',cancel);
  window.addEventListener('blur',cancel);
  window.addEventListener('pointerdown',e=>{ if (drag && drag.id!==e.pointerId) cancel(); },true);
  document.addEventListener('keydown',e=>{ if (e.key==='Escape') {cancel();desktopMode(false);} });
  store.subscribe(e=>{
    if (['selectionChanged','projectChanged','projectLoaded','lockChanged','sketchInputChanged','toolChanged','visibilityChanged'].includes(e.type)) {
      cancel();
      if (tablet) desktopMode(false);
    }
  });
  phone.pivotDrag={update,toggleSnap,get snap(){return snap;},get dragging(){return !!drag;}};
  return phone.pivotDrag;
}
