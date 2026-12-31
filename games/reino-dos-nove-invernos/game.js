import * as THREE from 'three';
import { loadMixamoFiles } from './asset-loader.js';
import { createFireSlash } from './fire-slash.js';
import { createGameAudio } from './audio.js';
import { createLinWeiVoice } from './lin-wei-voice.js';

const canvas = document.querySelector('#game-canvas');
const loadingLabel = document.querySelector('#loading-label');
const startScreen = document.querySelector('#start-screen');
const startButton = document.querySelector('#start-button');
const fbxInput = document.querySelector('#fbx-files');
const assetStatus = document.querySelector('#asset-status');
const audio = createGameAudio();
const voiceCaption = document.querySelector('#voice-caption');
const linWeiVoice = createLinWeiVoice(text => { if (!voiceCaption) return; clearTimeout(voiceCaption._timer); voiceCaption.textContent = text; if (!text) { voiceCaption.classList.remove('visible'); return; } voiceCaption.classList.add('visible'); voiceCaption._timer = setTimeout(() => voiceCaption.classList.remove('visible'), 2600); });
const importedRoot = new THREE.Group();
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bb9ca);
scene.fog = new THREE.FogExp2(0xa8c0ce, 0.0105);

const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.1, 260);
camera.position.set(0, 4.6, 7.4);
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

scene.add(new THREE.HemisphereLight(0xe6f5ff, 0x52606a, 2.0));
const sun = new THREE.DirectionalLight(0xffe8c7, 2.5);
sun.position.set(-28, 45, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-38;sun.shadow.camera.right=38;sun.shadow.camera.top=38;sun.shadow.camera.bottom=-38;
sun.shadow.bias=-0.00018;
scene.add(sun);
const coolFill = new THREE.DirectionalLight(0x9bc9e8, .72);
coolFill.position.set(24,18,-26);
scene.add(coolFill);
const characterRim = new THREE.PointLight(0x8cc8e8, 1.15, 18, 2);
characterRim.position.set(-2,4,1);
scene.add(characterRim);

function proceduralTexture(base, variation, mode = 'grain') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 19000; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const alpha = .025 + Math.random() * .09;
    ctx.fillStyle = variation.replace('ALPHA', alpha.toFixed(3));
    if (mode === 'wood') ctx.fillRect(x, y, 1 + Math.random() * 2, 8 + Math.random() * 45);
    else ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  if (mode === 'wood') for (let i = 0; i < 24; i++) {
    ctx.strokeStyle = 'rgba(24,14,10,.12)';
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    const y = Math.random() * 512;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(150, y - 8, 340, y + 9, 512, y + Math.random() * 8);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  return texture;
}
const mat = (color, roughness=0.9) => new THREE.MeshStandardMaterial({color,roughness});
const snowTexture = proceduralTexture('#dce8ed', 'rgba(255,255,255,ALPHA)');
snowTexture.repeat.set(22, 22);
const woodTexture = proceduralTexture('#725849', 'rgba(24,13,8,ALPHA)', 'wood');
woodTexture.repeat.set(1.6, 1.6);
const clothTexture = proceduralTexture('#1b2938', 'rgba(185,210,225,ALPHA)');
clothTexture.repeat.set(2, 3);
const leatherTexture = proceduralTexture('#49352d', 'rgba(210,165,115,ALPHA)', 'wood');
leatherTexture.repeat.set(1.2, 1.2);
const snowMat=mat(0xe6f0f4);
snowMat.map = snowTexture; snowMat.bumpMap = snowTexture; snowMat.bumpScale = .035; snowMat.needsUpdate = true;
const iceMat=new THREE.MeshStandardMaterial({color:0x91bdcf,roughness:.22,metalness:.18,transparent:true,opacity:.86});
const darkWood=mat(0x493b35), wood=mat(0x725849), roofMat=mat(0x34424b), pineMat=mat(0x183d3c), pineLight=mat(0x28504b), stoneMat=mat(0x687983);
wood.map = woodTexture; wood.bumpMap = woodTexture; wood.bumpScale = .055; wood.needsUpdate = true;
roofMat.map = proceduralTexture('#35444d', 'rgba(220,235,245,ALPHA)'); roofMat.needsUpdate = true;
stoneMat.map = proceduralTexture('#687983', 'rgba(225,240,250,ALPHA)'); stoneMat.bumpMap = stoneMat.map; stoneMat.bumpScale = .06; stoneMat.needsUpdate = true;
const ground=new THREE.Mesh(new THREE.PlaneGeometry(220,220,64,64),snowMat);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);

function box(parent,w,h,d,material,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
function tree(x,z,s=1){const g=new THREE.Group();g.position.set(x,0,z);g.scale.setScalar(s);const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.12,.2,1.6,6),darkWood);trunk.position.y=.8;trunk.castShadow=true;g.add(trunk);for(let i=0;i<3;i++){const c=new THREE.Mesh(new THREE.ConeGeometry(1.05-i*.17,2.15,7),i===1?pineLight:pineMat);c.position.y=1.8+i*.75;c.castShadow=true;g.add(c);const snowCap=new THREE.Mesh(new THREE.ConeGeometry(.88-i*.15,.62,7),snowMat);snowCap.position.y=2.45+i*.75;snowCap.castShadow=true;g.add(snowCap)}scene.add(g)}
function cabin(x,z,s=1){const g=new THREE.Group();g.position.set(x,0,z);g.scale.setScalar(s);box(g,5,2.7,4,wood,0,1.35,0);const roof=new THREE.Mesh(new THREE.ConeGeometry(3.8,2.2,4),roofMat);roof.rotation.y=Math.PI/4;roof.position.y=3.55;roof.scale.z=.78;roof.castShadow=true;g.add(roof);box(g,.9,1.7,.12,darkWood,0,.85,2.06);box(g,.8,.65,.15,iceMat,-1.5,1.65,2.08);box(g,.8,.65,.15,iceMat,1.5,1.65,2.08);scene.add(g)}
// Anel de montanhas para dar profundidade ao vale.
for(let i=0;i<18;i++){const a=i/18*Math.PI*2;const radius=66+(i%3)*7;const h=15+(i%5)*5;const m=new THREE.Mesh(new THREE.ConeGeometry(10+(i%4)*2,h,5),i%2?snowMat:stoneMat);m.position.set(Math.cos(a)*radius,h/2-2,Math.sin(a)*radius);m.rotation.y=a;m.castShadow=true;scene.add(m)}
// Bosque, clareiras e vila.
for(let i=0;i<95;i++){const a=i*2.399;const r=18+(i%11)*2.1;tree(Math.cos(a)*r,Math.sin(a)*r,.72+(i%4)*.12)}
cabin(-10,-13,1.1);cabin(9,-17,.9);cabin(15,5,.78);cabin(-18,8,.85);
for(let i=0;i<14;i++){const x=-24+(i%7)*8,z=19+Math.floor(i/7)*8;const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1.2+(i%3)*.5,0),stoneMat);rock.position.set(x,.25,z);rock.scale.y=.55;rock.castShadow=true;scene.add(rock)}
const lake=new THREE.Mesh(new THREE.CircleGeometry(10,48),iceMat);lake.rotation.x=-Math.PI/2;lake.position.set(0,.025,-34);lake.scale.set(1.45,.7,1);scene.add(lake);
for(let i=0;i<25;i++){const x=(Math.random()-.5)*23,z=-34+(Math.random()-.5)*13;const crack=new THREE.Mesh(new THREE.BoxGeometry(1.1,.018,.035),mat(0xdaf4ff,.3));crack.position.set(x,.045,z);crack.rotation.y=Math.random()*Math.PI;scene.add(crack)}
// Flocos de neve leves em uma única geometria de pontos.
const snowCount=1100,snowPositions=new Float32Array(snowCount*3);for(let i=0;i<snowCount;i++){snowPositions[i*3]=(Math.random()-.5)*100;snowPositions[i*3+1]=Math.random()*34;snowPositions[i*3+2]=(Math.random()-.5)*100}
const snowGeo=new THREE.BufferGeometry();snowGeo.setAttribute('position',new THREE.BufferAttribute(snowPositions,3));const snow=new THREE.Points(snowGeo,new THREE.PointsMaterial({color:0xffffff,size:.12,transparent:true,opacity:.8}));scene.add(snow);

// Lin Wei — personagem provisória estilizada, com roupa de inverno e uma única espada na mão direita.
const player=new THREE.Group();scene.add(player);player.add(importedRoot);
const fireSlash = createFireSlash(player);
const bodyMat=mat(0x263c4c),clothMat=mat(0x101c2a),coatMat=mat(0x263747),skinMat=mat(0xd7b7a1),hairMat=mat(0x171821),leatherMat=mat(0x49352d);
for (const fabric of [bodyMat, clothMat, coatMat]) { fabric.map = clothTexture; fabric.bumpMap = clothTexture; fabric.bumpScale = .018; fabric.needsUpdate = true; }
leatherMat.map = leatherTexture; leatherMat.bumpMap = leatherTexture; leatherMat.bumpScale = .035; leatherMat.needsUpdate = true;
const metalMat=new THREE.MeshStandardMaterial({color:0xd5e2e9,metalness:.88,roughness:.2});
const goldMat=new THREE.MeshStandardMaterial({color:0xb58a4d,metalness:.76,roughness:.28});
const accentMat=new THREE.MeshStandardMaterial({color:0x8e2635,roughness:.72});
function capsule(parent,r,len,material,x,y,z){const m=new THREE.Mesh(new THREE.CapsuleGeometry(r,len,6,10),material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
function sphere(parent,r,material,x,y,z,sx=1,sy=1,sz=1){const m=new THREE.Mesh(new THREE.SphereGeometry(r,16,12),material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;parent.add(m);return m}
// Tronco, túnica, gola e faixas de couro.
capsule(player,.39,.72,bodyMat,0,1.53,0);
const tunic=new THREE.Mesh(new THREE.CylinderGeometry(.34,.48,1.12,10),coatMat);tunic.position.y=1.38;tunic.castShadow=true;player.add(tunic);
const frontPanel=box(player,.28,.95,.045,clothMat,0,1.42,.27);
const belt=box(player,.48,.095,.48,leatherMat,0,1.02,0);
const beltBuckle=box(player,.105,.12,.035,goldMat,0,1.02,.255);
const scarf=capsule(player,.13,.28,accentMat,0,1.98,.02);scarf.rotation.z=Math.PI/2;
const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(.13,.62,.035),accentMat);
scarfTail.position.set(.22,1.72,-.18);scarfTail.rotation.z=-.28;scarfTail.rotation.x=-.22;player.add(scarfTail);
const collar=new THREE.Mesh(new THREE.TorusGeometry(.28,.065,8,16),clothMat);collar.rotation.x=Math.PI/2;collar.position.y=1.98;player.add(collar);
// Cabeça, cabelo preso e mechas laterais.
sphere(player,.255,skinMat,0,2.28,.015,1,.98,.9);
sphere(player,.28,hairMat,0,2.43,-.035,1.08,.72,1.05);
const pony=sphere(player,.16,hairMat,0,2.23,-.29,.8,1.9,.8);pony.rotation.x=-.25;
for(const x of [-1,1]){const strand=capsule(player,.055,.34,hairMat,x*.22,2.18,-.04);strand.rotation.z=x*.18}
 // Pernas articuladas, calças e botas.
const legs=[];
for(const x of [-.22,.22]){const pivot=new THREE.Group();pivot.position.set(x,.91,0);player.add(pivot);capsule(pivot,.145,.57,clothMat,0,-.37,0);capsule(pivot,.15,.19,leatherMat,0,-.73,.08);box(pivot,.3,.13,leatherMat,0,-.82,.12);legs.push(pivot)}
// Ombreiras de couro e metal reforçam a silhueta de guerreira.
for (const side of [-1,1]) { const shoulder = new THREE.Mesh(new THREE.SphereGeometry(.2,12,8), leatherMat); shoulder.position.set(side*.49,1.84,-.005); shoulder.scale.set(1.25,.7,1.05); shoulder.castShadow=true; player.add(shoulder); const plate = new THREE.Mesh(new THREE.SphereGeometry(.145,12,8), metalMat); plate.position.set(side*.51,1.91,.075); plate.scale.set(1.2,.48,.38); plate.castShadow=true; player.add(plate); }
// Ombreiras de couro e metal reforçam a silhueta de guerreira.
const arms=[];
for(const x of [-.49,.49]){const pivot=new THREE.Group();pivot.position.set(x,1.88,0);player.add(pivot);capsule(pivot,.13,.48,coatMat,0,-.29,0);sphere(pivot,.105,skinMat,0,-.62,.015);capsule(pivot,.12,.19,leatherMat,0,-.22,.01);arms.push(pivot)}
const sword=new THREE.Group();arms[1].add(sword);
const grip=box(sword,.075,.34,.075,leatherMat,0,-.78,.035);
const guard=box(sword,.31,.055,.085,goldMat,0,-.98,.035);
const blade=new THREE.Mesh(new THREE.BoxGeometry(.105,1.02,.035),metalMat);blade.position.set(0,-1.5,.035);blade.castShadow=true;sword.add(blade);
const bladeTip=new THREE.Mesh(new THREE.ConeGeometry(.075,.2,4),metalMat);bladeTip.rotation.z=Math.PI;bladeTip.position.set(0,-2.08,.035);bladeTip.castShadow=true;sword.add(bladeTip);
const swordPommel=sphere(sword,.075,goldMat,0,-.59,.035);
const offhandSword=sword.clone(true);arms[0].add(offhandSword);offhandSword.rotation.y=Math.PI;offhandSword.rotation.z=.12;
const shadow=new THREE.Mesh(new THREE.CircleGeometry(.72,24),new THREE.MeshBasicMaterial({color:0x172633,transparent:true,opacity:.22}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.035;player.add(shadow);
player.position.set(0,0,3);
const keys=new Set(),pressed=new Set();let started=false,velocityY=0,heading=0,cameraYaw=0,dragging=false,lastPointerX=0,walkClock=0,action='idle',actionTimer=0,actionDuration=.62,crouching=false,blocking=false,wasAirborne=false;
let importedRig=null,lastImportedState='';
addEventListener('keydown',e=>{if(!keys.has(e.code))pressed.add(e.code);keys.add(e.code);if(['Space','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault()});
addEventListener('keyup',e=>keys.delete(e.code));
canvas.addEventListener('pointerdown',e=>{dragging=true;lastPointerX=e.clientX;canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointerup',()=>dragging=false);
canvas.addEventListener('pointermove',e=>{if(!dragging||!started)return;cameraYaw-=(e.clientX-lastPointerX)*.006;lastPointerX=e.clientX});
startButton.addEventListener('click',()=>{started=true;startScreen.classList.add('hidden');audio.start();loadingLabel.textContent='WASD mover · SHIFT correr · J atacar · Q esquivar · E defender · C agachar'});
fbxInput?.addEventListener('change', async () => {
  if (!fbxInput.files?.length) return;
  try {
    assetStatus.textContent = 'Preparando arquivos FBX…';
    importedRig = await loadMixamoFiles(fbxInput.files, importedRoot, message => { assetStatus.textContent = message; });
    for (const child of [...player.children]) child.visible = false;
    importedRoot.visible = true;
    fireSlash.group.visible = true;
    if (importedRig.rightHand) fireSlash.attachTo(importedRig.rightHand);
    if (importedRig.actions.idle) importedRig.play('idle', 0);
    assetStatus.classList.add('is-ready');
  } catch (error) {
    assetStatus.textContent = 'Não foi possível carregar: ' + (error?.message || error);
    assetStatus.classList.remove('is-ready');
  }
});
document.querySelector('#fullscreen-button').addEventListener('click',()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.()});

const clock=new THREE.Clock();
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);const t=clock.elapsedTime;
  const p=snow.geometry.attributes.position;for(let i=0;i<snowCount;i++){let y=p.array[i*3+1]-dt*(1.8+(i%5)*.22);if(y<0)y=34;p.array[i*3+1]=y;p.array[i*3]+=Math.sin(t+i)*dt*.12}p.needsUpdate=true;
  if(started){let f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);let s=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0);const moving=Math.hypot(f,s)>0;const run=keys.has('ShiftLeft')||keys.has('ShiftRight');const speed=run?8.2:4.6;
    if(moving){audio.step(run);audio.breath(run);const len=Math.hypot(f,s);f/=len;s/=len;const angle=cameraYaw;const dx=Math.sin(angle)*f+Math.cos(angle)*s;const dz=-Math.cos(angle)*f+Math.sin(angle)*s;player.position.x+=dx*speed*dt;player.position.z+=dz*speed*dt;heading=Math.atan2(dx,dz);player.rotation.y=heading;walkClock+=dt*(run?13:8)}else walkClock=0;
    if(pressed.has('Space')&&player.position.y<=.001){velocityY=7.2;audio.jump();wasAirborne=true;}velocityY-=18*dt;player.position.y=Math.max(0,player.position.y+velocityY*dt);if(player.position.y===0){velocityY=0;if(wasAirborne){audio.land();wasAirborne=false;}}
    if(pressed.has('KeyJ')&&actionTimer<=0){action='attack';actionDuration=Math.max(.62,importedRig?.actions.attack?.getClip().duration||.62);actionTimer=actionDuration;audio.swing();if(!importedRig||importedRig.hasLeftHand)audio.swing(true);audio.fire();linWeiVoice.speak('attack')}
    if(pressed.has('KeyQ')&&actionTimer<=0){action='dodge';actionDuration=Math.max(.48,importedRig?.actions.dodge?.getClip().duration||.48);actionTimer=actionDuration;audio.dodge();linWeiVoice.speak('dodge')}
    if(pressed.has('KeyH')&&actionTimer<=0){action='hit';actionDuration=Math.max(.72,importedRig?.actions.hit?.getClip().duration||.72);actionTimer=actionDuration;audio.impact();audio.hurt();linWeiVoice.speak('hit')}
    if(pressed.has('KeyK')&&actionTimer<=0){action='death';actionDuration=Math.max(3.2,importedRig?.actions.death?.getClip().duration||3.2);actionTimer=actionDuration;audio.death();linWeiVoice.speak('death')}
    const wasBlocking=blocking;blocking=keys.has('KeyE');crouching=keys.has('KeyC');audio.breath(moving&&run);if(blocking&&!wasBlocking){audio.block();linWeiVoice.speak('block')}
    if(actionTimer>0)actionTimer=Math.max(0,actionTimer-dt);else action='idle';
    const stride=moving?Math.sin(walkClock):0;
    legs[0].rotation.x=stride*(run ? 0.78 : 0.48);legs[1].rotation.x=-stride*(run ? 0.78 : 0.48);
    arms[0].rotation.x=-stride*.32;arms[1].rotation.x=stride*.28;arms[0].rotation.z=0;arms[1].rotation.z=0;
    if(blocking){arms[0].rotation.x=-1.05;arms[0].rotation.z=-.55;arms[1].rotation.x=-1.1;arms[1].rotation.z=.55}
    if (importedRig) {
      let state = action === 'attack' ? 'attack' : action === 'dodge' ? 'dodge' : action === 'hit' ? 'hit' : action === 'death' ? 'death' : blocking ? 'block' : moving ? (run ? 'run' : 'walk') : player.position.y > .05 ? 'jump' : crouching ? 'crouch' : 'idle';
      if (state !== lastImportedState) { importedRig.play(state); lastImportedState = state; }
      importedRig.mixer.update(dt);
    }
    if(action==='attack'){const progress=1-actionTimer/actionDuration;const swing=Math.sin(progress*Math.PI);arms[1].rotation.x=-1.75*swing;arms[1].rotation.z=-.65*swing;fireSlash.update(progress,true,t)}
    else fireSlash.update(0,false,t)
    if(action==='dodge'){player.rotation.z=Math.sin((1-actionTimer/actionDuration)*Math.PI)*.42;player.position.x+=Math.sin(heading)*dt*2.4}
    else player.rotation.z+=(0-player.rotation.z)*Math.min(1,dt*9);
    if(crouching){player.scale.y=.78}else player.scale.y+=(1-player.scale.y)*Math.min(1,dt*8);
    pressed.clear();
  }
  const target=new THREE.Vector3(player.position.x,player.position.y+1.25,player.position.z);const desired=new THREE.Vector3(Math.sin(cameraYaw)*6.5,3.8,Math.cos(cameraYaw)*6.5);camera.position.lerp(target.clone().add(desired),1-Math.pow(.001,dt));camera.lookAt(target);
  renderer.render(scene,camera);
}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));loadingLabel.textContent='VALE DO INVERNO · CENA 3D ATIVA'});
loadingLabel.textContent='Cenário 3D carregado';
