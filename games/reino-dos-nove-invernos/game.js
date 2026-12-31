import * as THREE from 'three';

const canvas = document.querySelector('#game-canvas');
const loadingLabel = document.querySelector('#loading-label');
const startScreen = document.querySelector('#start-screen');
const startButton = document.querySelector('#start-button');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bb9ca);
scene.fog = new THREE.FogExp2(0xa8c0ce, 0.0105);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 260);
camera.position.set(0, 5, 9);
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
sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;
scene.add(sun);

const mat = (color, roughness=0.9) => new THREE.MeshStandardMaterial({color,roughness});
const snowMat=mat(0xe6f0f4), iceMat=new THREE.MeshStandardMaterial({color:0x91bdcf,roughness:.22,metalness:.18,transparent:true,opacity:.86});
const darkWood=mat(0x493b35), wood=mat(0x725849), roofMat=mat(0x34424b), pineMat=mat(0x183d3c), pineLight=mat(0x28504b), stoneMat=mat(0x687983);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(220,220),snowMat);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);

function box(parent,w,h,d,material,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
function tree(x,z,s=1){const g=new THREE.Group();g.position.set(x,0,z);g.scale.setScalar(s);const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.12,.2,1.6,6),darkWood);trunk.position.y=.8;trunk.castShadow=true;g.add(trunk);for(let i=0;i<3;i++){const c=new THREE.Mesh(new THREE.ConeGeometry(1.05-i*.17,2.15,7),i===1?pineLight:pineMat);c.position.y=1.8+i*.75;c.castShadow=true;g.add(c)}scene.add(g)}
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

// Manequim provisório de gameplay. O FBX enviado será integrado após confirmar rig, materiais e retarget das animações.
const player=new THREE.Group();scene.add(player);
const bodyMat=mat(0x243b4a),clothMat=mat(0x182a38),skinMat=mat(0xd7b7a1),hairMat=mat(0x201c24),metalMat=new THREE.MeshStandardMaterial({color:0xc7d5df,metalness:.82,roughness:.22}),goldMat=new THREE.MeshStandardMaterial({color:0x9b7951,metalness:.7,roughness:.3});
function capsule(parent,r,len,material,x,y,z){const m=new THREE.Mesh(new THREE.CapsuleGeometry(r,len,4,8),material);m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m}
const torso=capsule(player,.42,.65,bodyMat,0,1.55,0);torso.scale.set(1,1.12,.62);
const coat=box(player,.9,1.15,.5,clothMat,0,1.35,0);coat.rotation.x=-.05;
const head=new THREE.Mesh(new THREE.SphereGeometry(.28,12,10),skinMat);head.position.y=2.35;head.castShadow=true;player.add(head);
const hair=new THREE.Mesh(new THREE.SphereGeometry(.31,12,10),hairMat);hair.scale.set(1.05,1.12,1.05);hair.position.set(0,2.48,-.035);hair.castShadow=true;player.add(hair);
const legs=[];for(const x of [-.22,.22]){const leg=capsule(player,.14,.63,bodyMat,x,.55,0);legs.push(leg)}
const arms=[];for(const x of [-.55,.55]){const arm=capsule(player,.115,.55,skinMat,x,1.55,0);arms.push(arm)}
// Duas lâminas provisórias nas mãos.
for(const side of [-1,1]){const hilt=box(player,.08,.42,.08,goldMat,side*.68,1.25,.03);hilt.rotation.z=side*.25;const blade=box(player,.055,.95,.035,metalMat,side*.72,1.92,.03);blade.rotation.z=side*.16}
const shadow=new THREE.Mesh(new THREE.CircleGeometry(.72,24),new THREE.MeshBasicMaterial({color:0x172633,transparent:true,opacity:.22}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.035;player.add(shadow);
player.position.set(0,0,3);

const keys=new Set();let started=false,velocityY=0,heading=0,cameraYaw=0,dragging=false,lastPointerX=0,walkClock=0;
addEventListener('keydown',e=>{keys.add(e.code);if(['Space','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault()});
addEventListener('keyup',e=>keys.delete(e.code));
canvas.addEventListener('pointerdown',e=>{dragging=true;lastPointerX=e.clientX;canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointerup',()=>dragging=false);
canvas.addEventListener('pointermove',e=>{if(!dragging||!started)return;cameraYaw-=(e.clientX-lastPointerX)*.006;lastPointerX=e.clientX});
startButton.addEventListener('click',()=>{started=true;startScreen.classList.add('hidden');loadingLabel.textContent='WASD para explorar · SHIFT para correr'});
document.querySelector('#fullscreen-button').addEventListener('click',()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.()});

const clock=new THREE.Clock();
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);const t=clock.elapsedTime;
  const p=snow.geometry.attributes.position;for(let i=0;i<snowCount;i++){let y=p.array[i*3+1]-dt*(1.8+(i%5)*.22);if(y<0)y=34;p.array[i*3+1]=y;p.array[i*3]+=Math.sin(t+i)*dt*.12}p.needsUpdate=true;
  if(started){let f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);let s=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0);const moving=Math.hypot(f,s)>0;const run=keys.has('ShiftLeft')||keys.has('ShiftRight');const speed=run?8.2:4.6;if(moving){const len=Math.hypot(f,s);f/=len;s/=len;const angle=cameraYaw;const dx=Math.sin(angle)*f+Math.cos(angle)*s;const dz=-Math.cos(angle)*f+Math.sin(angle)*s;player.position.x+=dx*speed*dt;player.position.z+=dz*speed*dt;heading=Math.atan2(dx,dz);player.rotation.y=heading;walkClock+=dt*(run?13:8)}else walkClock=0;
    if(keys.has('Space')&&player.position.y<=.001)velocityY=7.2;velocityY-=18*dt;player.position.y=Math.max(0,player.position.y+velocityY*dt);if(player.position.y===0)velocityY=0;
    legs[0].rotation.x=Math.sin(walkClock)*.55;legs[1].rotation.x=-Math.sin(walkClock)*.55;arms[0].rotation.x=-Math.sin(walkClock)*.4;arms[1].rotation.x=Math.sin(walkClock)*.4;
  }
  const target=new THREE.Vector3(player.position.x,player.position.y+1.25,player.position.z);const desired=new THREE.Vector3(Math.sin(cameraYaw)*7,4.2,Math.cos(cameraYaw)*7);camera.position.lerp(target.clone().add(desired),1-Math.pow(.001,dt));camera.lookAt(target);
  renderer.render(scene,camera);
}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));loadingLabel.textContent='VALE DO INVERNO · CENA 3D ATIVA'});
loadingLabel.textContent='Cenário 3D carregado';
