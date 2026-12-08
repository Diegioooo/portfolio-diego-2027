import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CARD, STEP, createBadgePhysics, clampBadgeDrag } from './badge-physics.js';

// Physics follows Vercel's hanging badge: three rope joints and a spherical card joint.
// This native Three.js adapter works with the portfolio's existing static-page router.
let physicsReady;
const RED = '#ff2500';


async function loadLogo() {
  const image = new Image();
  image.src = '/icons/icon.svg?v=20261204-7';
  try { await image.decode(); return image; } catch { return null; }
}

async function printTexture(original){
 const load=async file=>{const image=new Image();image.src='/badge/'+file+'?v=13';await image.decode();return image};
 const [front,back]=await Promise.all([load('fronte.svg'),load('retro.svg')]);
 const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=2048;const ctx=canvas.getContext('2d');
 ctx.drawImage(original,0,0,2048,2048);ctx.drawImage(front,0,0,1024,1544);ctx.drawImage(back,1024,0,1024,1544);
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.flipY=false;texture.anisotropy=16;return texture;
}

async function strapTexture(){
 const texture=await new THREE.TextureLoader().loadAsync('/badge/cordino.svg?v=13');texture.colorSpace=THREE.SRGBColorSpace;
 const image=texture.image,canvas=document.createElement('canvas');canvas.width=image.height;canvas.height=image.width;const ctx=canvas.getContext('2d');ctx.translate(0,canvas.height);ctx.rotate(-Math.PI/2);ctx.drawImage(image,0,0);
 texture.dispose();const woven=new THREE.CanvasTexture(canvas);woven.colorSpace=THREE.SRGBColorSpace;woven.wrapT=THREE.RepeatWrapping;woven.repeat.y=2;woven.anisotropy=16;return woven;
}

async function createCard(scene,logo){
 const gltf=await new GLTFLoader().loadAsync('/badge/tag.glb');
 const group=new THREE.Group();scene.add(group);const texture=await printTexture(gltf.scene.getObjectByName('card').material.map.image),pickables=[],oldMaterials=new Set;
 const scale=2.9,centerY=.52290517;
 for(const name of ['card','clip','clamp']){
  const mesh=gltf.scene.getObjectByName(name);if(!mesh)throw new Error('Badge model missing '+name);
  const geometry=mesh.geometry;geometry.translate(0,-centerY,0);geometry.scale(scale,scale,scale);mesh.position.set(0,0,0);
  oldMaterials.add(mesh.material);
  if(name==='card'){
   mesh.material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,toneMapped:false,dithering:true});
   pickables.push(mesh);
  }else{
   mesh.material=mesh.material.clone();mesh.material.metalness=1;mesh.material.roughness=name==='clip'?.3:.22;mesh.material.envMapIntensity=1.1;
  }
  group.add(mesh);
 }
 for(const material of oldMaterials){material.map?.dispose();material.dispose()}
 return {group,pickables,textures:[texture]};
}

function studioEnvironment(renderer){
 const studio=new THREE.Scene();studio.background=new THREE.Color('black');
 const sources=[{i:2,p:[0,-1,5],r:[0,0,Math.PI/3],s:[100,.1]}, {i:3,p:[-1,-1,1],r:[0,0,Math.PI/3],s:[100,.1]}, {i:3,p:[1,1,1],r:[0,0,Math.PI/3],s:[100,.1]}, {i:10,p:[-10,0,14],r:[0,Math.PI/2,Math.PI/3],s:[100,10]}];
 const planes=[];
 for(const source of sources){const material=new THREE.MeshBasicMaterial({color:new THREE.Color().setRGB(source.i,source.i,source.i),side:THREE.DoubleSide,toneMapped:false});const mesh=new THREE.Mesh(new THREE.PlaneGeometry(...source.s),material);mesh.position.set(...source.p);mesh.rotation.set(...source.r);studio.add(mesh);planes.push(mesh)}
 const generator=new THREE.PMREMGenerator(renderer),environment=generator.fromScene(studio,.04);generator.dispose();for(const mesh of planes){mesh.geometry.dispose();mesh.material.dispose()}return environment;
}

async function createStrap(scene) {
  const segments = 48, positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2), indices = [];
  for (let i = 0; i <= segments; i++) {
    uvs.set([0, i / segments, 1, i / segments], i * 4);
    if (i < segments) { const j = i * 2; indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geometry.setIndex(indices);
  const texture = await strapTexture();
  const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false, dithering: true });
  const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; scene.add(mesh);
  const points = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const curve = new THREE.CatmullRomCurve3(points); curve.curveType = 'chordal';
  const point = new THREE.Vector3(), tangent = new THREE.Vector3(), across = new THREE.Vector3();
  return {
    mesh, texture,
    update(bodies, delta, attachment, cardRotation, snap = false) {
      bodies.forEach((body, i) => {
        const p = body.translation();
        if (snap || i === 0 || i === 3) points[i].set(p.x, p.y, p.z);
        else points[i].lerp(new THREE.Vector3(p.x, p.y, p.z), 1 - Math.exp(-32 * delta));
      });
      points[3].copy(attachment);
      const endAcross=new THREE.Vector3(1,0,0).applyQuaternion(cardRotation);
      for (let i = 0; i <= segments; i++) {
        const t = i / segments; curve.getPoint(t, point); curve.getTangent(t, tangent);
        across.set(-tangent.y,tangent.x,0).normalize();if(across.dot(endAcross)<0)across.negate();across.lerp(endAcross,THREE.MathUtils.smoothstep(t,.7,1)).normalize().multiplyScalar(.105);
        const offset = i * 6;
        positions[offset] = point.x - across.x; positions[offset + 1] = point.y - across.y; positions[offset + 2] = point.z - across.z;
        positions[offset + 3] = point.x + across.x; positions[offset + 4] = point.y + across.y; positions[offset + 5] = point.z + across.z;
      }
      geometry.attributes.position.needsUpdate = true; geometry.computeVertexNormals();
    },
  };
}

export async function mountBadge(root) {
  physicsReady ??= RAPIER.init();
  await Promise.all([physicsReady, document.fonts.ready]);
  const logo = await loadLogo();
  if (!root.isConnected) return null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  canvas.className = 'about-badge-canvas'; canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Interactive 3D badge of Diego Cogliati. Drag to move, use arrow keys to swing, or press R to reset.');
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0, 0); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  root.prepend(canvas);
  const camera = new THREE.PerspectiveCamera(25, 1, .1, 60); camera.position.set(0, .35, 13);
  camera.lookAt(0, .35, 0);
  const environment=studioEnvironment(renderer);scene.environment=environment.texture;scene.environmentIntensity=1;
  scene.add(new THREE.AmbientLight('white',Math.PI));
  let card;try{card=await createCard(scene,logo)}catch(error){environment.dispose();renderer.dispose();canvas.remove();throw error}const strap=await createStrap(scene);
  if(!root.isConnected){card.group.traverse(object=>{object.geometry?.dispose();object.material?.dispose()});card.textures.forEach(texture=>texture.dispose());strap.mesh.geometry.dispose();strap.mesh.material.dispose();strap.texture.dispose();environment.dispose();renderer.dispose();canvas.remove();return null}
  const {world,anchor,fixed,joints,body,start}=createBadgePhysics(reduced.matches);
  if (!reduced.matches) body.setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(.06, -.24, -.1)), true);
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3(), offset = new THREE.Vector3(), target = new THREE.Vector3(), limited = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const ropeBodies = [fixed, ...joints],attachment=new THREE.Vector3();
  let entering = !reduced.matches, entranceAnimation = null;
  let dragging = false, pointerId = null, disposed = false, frame = 0, last = 0, accumulator = 0, frames = 0;
  let visible = true, settleFrames = 0;
  const abort = new AbortController(), options = { signal: abort.signal };

  function updateVisuals(delta, snap = false) {
    const p = body.translation(), q = body.rotation(); card.group.position.set(p.x, p.y, p.z); card.group.quaternion.set(q.x, q.y, q.z, q.w);
    card.group.updateMatrixWorld(true);attachment.set(0,CARD.anchor,CARD.anchorZ).applyMatrix4(card.group.matrixWorld);
    strap.update(ropeBodies, delta, attachment,card.group.quaternion,snap); scene.updateMatrixWorld(true);
  }
  function wake() {
    if (!frame && !disposed && visible && !document.hidden) { last = 0; settleFrames = 0; frame = requestAnimationFrame(animate); }
  }
  function animate(now) {
    frame = 0; if (disposed || !visible || document.hidden) return;
    const delta = last ? Math.min((now - last) / 1000, .05) : STEP; last = now; accumulator += delta;
    while (accumulator >= STEP) {
      if (dragging) {
        clampBadgeDrag(target,anchor,limited);
        body.setNextKinematicTranslation({ x: limited.x, y: limited.y, z: limited.z });
      } else if (!body.isSleeping()) {
        const q = body.rotation(); rotation.set(q.x, q.y, q.z, q.w); euler.setFromQuaternion(rotation);
        const v = body.angvel();
        body.setAngvel({ x: v.x - euler.x * .045, y: v.y - euler.y * .25, z: v.z }, false);
      }
      world.step(); accumulator -= STEP;
    }
    updateVisuals(delta); renderer.render(scene, camera); frames++;
    const sleeping = !dragging && body.isSleeping() && joints.every(joint => joint.isSleeping());
    settleFrames = sleeping ? settleFrames + 1 : 0;
    if (settleFrames < 15) frame = requestAnimationFrame(animate);
  }
  function pointerRay(event) {
    const rect = canvas.getBoundingClientRect(); pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    raycaster.setFromCamera(pointer, camera); return raycaster;
  }
  function release(event) {
    if (!dragging || (event && event.pointerId !== pointerId)) return;
    dragging = false; body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    const velocity = body.linvel(); const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    if (speed > 7) body.setLinvel({ x: velocity.x / speed * 7, y: velocity.y / speed * 7, z: velocity.z / speed * 7 }, true);
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    pointerId = null; canvas.classList.remove('is-dragging'); root.classList.remove('is-dragging'); wake();
  }
  window.addEventListener('touchstart',event=>{
    const touch=event.changedTouches[0];
    if(!entering&&touch&&pointerRay(touch).intersectObjects(card.pickables,false)[0])event.preventDefault();
  },{...options,capture:true,passive:false});
  window.addEventListener('pointerdown', event => {
    if (entering || event.button !== 0) return;
    const intersection = pointerRay(event).intersectObjects(card.pickables, false)[0]; if (!intersection) return;
    event.preventDefault();event.stopPropagation(); dragging = true; pointerId = event.pointerId;
    canvas.setPointerCapture(pointerId); canvas.classList.add('is-dragging'); root.classList.add('is-dragging');
    const p = body.translation(); offset.copy(intersection.point).sub(new THREE.Vector3(p.x, p.y, p.z));
    plane.constant = -intersection.point.z;
    target.set(p.x, p.y, p.z); body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    joints.forEach(joint => joint.wakeUp()); wake();
  }, {...options,capture:true});
  window.addEventListener('pointermove', event => {
    if (entering) return;
    if (dragging) {
      event.preventDefault(); if (pointerRay(event).ray.intersectPlane(plane, hit)) target.copy(hit).sub(offset);
      wake(); return;
    }
    canvas.classList.toggle('is-hovering', !!pointerRay(event).intersectObjects(card.pickables, false)[0]);
  }, options);
  window.addEventListener('pointerup', release, options); window.addEventListener('pointercancel', release, options);
  canvas.addEventListener('lostpointercapture', event => { if (dragging) release(event); }, options);
  canvas.addEventListener('pointerleave', () => canvas.classList.remove('is-hovering'), options);
  canvas.addEventListener('keydown', event => {
    const keys = { ArrowLeft: [-1.4, 0], ArrowRight: [1.4, 0], ArrowUp: [0, 1.5], ArrowDown: [0, -1.5] };
    if (keys[event.key]) { event.preventDefault(); const [x, y] = keys[event.key]; body.applyImpulse({ x, y, z: 0 }, true); joints.forEach(joint => joint.wakeUp()); wake(); }
    if (event.key.toLowerCase() === 'r') { event.preventDefault(); release(); body.setTranslation(start, true); body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true); wake(); }
  }, options);
  function resize() {
    const rect = root.getBoundingClientRect(); if (!rect.width || !rect.height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    // Keep the entire badge usable in narrow mobile viewports.
    camera.position.z = (rect.width/rect.height < .7 ? 15.6 : 13)*innerHeight/rect.height;
    const visibleHeight=2*camera.position.z*Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
    camera.position.x=(innerWidth/2-(rect.left+rect.width/2))/innerHeight*visibleHeight;
    camera.position.y=.35+(rect.top+rect.height/2-innerHeight/2)/innerHeight*visibleHeight;
    camera.lookAt(camera.position.x,camera.position.y,0);camera.updateProjectionMatrix();wake();
  }
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(root);
  const intersectionObserver = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;canvas.style.visibility=visible?'':'hidden'; if (visible) {resize();wake();} else { cancelAnimationFrame(frame); frame = 0; release(); }
  }); intersectionObserver.observe(root);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0; release(); } else wake(); }, options);
  window.addEventListener('blur', () => release(), options);
  window.addEventListener('scroll',resize,{...options,capture:true,passive:true});
  resize();
  // Start in a fully constrained state when motion reduction is requested.
  if (reduced.matches) for (let i = 0; i < 120; i++) world.step();
  updateVisuals(STEP, true); renderer.render(scene, camera);
  if (!reduced.matches) {
    // Enter from above, with a short overshoot as the lanyard catches the card.
    entranceAnimation = canvas.animate([
      { transform:'translateY(-110%)', opacity:1, offset:0, easing:'cubic-bezier(.45,0,.8,.55)' },
      { transform:'translateY(2.5%)', opacity:1, offset:.66, easing:'ease-out' },
      { transform:'translateY(-1%)', opacity:1, offset:.84, easing:'ease-in-out' },
      { transform:'translateY(0)', opacity:1, offset:1 }
    ], { duration:1100 });
    entranceAnimation.finished.then(() => { entering=false; entranceAnimation=null; wake(); }, () => { entering=false; });
  }
  root.dataset.badgeReady = 'true'; wake();

  return {
    async retract(){
      entranceAnimation?.cancel(); entering=false; release();root.querySelector('.about-badge-hint')?.animate([{opacity:1},{opacity:0}],{duration:180,fill:'forwards'});
      await canvas.animate([{transform:'translateY(0)'},{transform:'translateY(-115%)'}],{duration:720,easing:'cubic-bezier(.65,0,.35,1)',fill:'forwards'}).finished;
    },
    dispose() {
      if (disposed) return; disposed = true; entranceAnimation?.cancel(); cancelAnimationFrame(frame); abort.abort(); resizeObserver.disconnect(); intersectionObserver.disconnect();
      if (dragging) release();
      const geometries = new Set(), materials = new Set();
      scene.traverse(object => { if (object.geometry) geometries.add(object.geometry); if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => materials.add(material)); });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
      card.textures.forEach(texture => texture.dispose()); strap.texture.dispose(); environment.dispose();
      renderer.dispose(); canvas.remove(); world.free(); delete root.dataset.badgeReady;
    },
  };
}
