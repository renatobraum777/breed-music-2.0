import * as THREE from 'three';

// Rastro mágico de fogo ativado somente durante o golpe da espada.
export function createFireSlash(parent) {
  const effect = new THREE.Group();
  effect.position.set(.48, 1.35, .42);
  effect.visible = false;
  parent.add(effect);
  const outerMaterial = new THREE.MeshBasicMaterial({color:0xff4a0a,transparent:true,opacity:.88,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
  const innerMaterial = new THREE.MeshBasicMaterial({color:0xffd35a,transparent:true,opacity:.96,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
  const points=[];
  for(let i=0;i<=24;i++){const a=-1.18+(i/24)*2.36;points.push(new THREE.Vector3(Math.cos(a)*.92,Math.sin(a)*.92,0));}
  const curve=new THREE.CatmullRomCurve3(points);
  effect.add(new THREE.Mesh(new THREE.TubeGeometry(curve,48,.095,8,false),outerMaterial));
  effect.add(new THREE.Mesh(new THREE.TubeGeometry(curve,48,.035,6,false),innerMaterial));
  const particles=[],palette=[0xff3b08,0xff7620,0xffc247,0xffe6a0];
  for(let i=0;i<28;i++){const material=new THREE.MeshBasicMaterial({color:palette[i%palette.length],transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false});const mesh=new THREE.Mesh(new THREE.SphereGeometry(.035+(i%4)*.009,7,6),material);effect.add(mesh);particles.push(mesh);}
  const attachTo = parent => { if (!parent) return; parent.add(effect); effect.position.set(.02,.12,.08); effect.rotation.set(0,0,-.15); };
  return {group:effect,attachTo,update(progress=0,active=false,time=0){effect.visible=active;if(!active)return;const pulse=Math.sin(Math.max(0,Math.min(1,progress))*Math.PI);effect.scale.setScalar(.72+pulse*.5);effect.rotation.z=-1+progress*1.95;outerMaterial.opacity=.35+pulse*.58;innerMaterial.opacity=.4+pulse*.6;particles.forEach((particle,i)=>{const angle=-1.18+((i/particles.length+progress*.42)%1)*2.36;const radius=.72+(i%5)*.055+pulse*.2;const flicker=.7+.3*Math.sin(time*19+i*2.1);particle.position.set(Math.cos(angle)*radius,Math.sin(angle)*radius,.035+(i%3)*.025);particle.scale.setScalar(flicker*(.65+pulse*.85));particle.material.opacity=flicker*(.25+pulse*.75);});}};
}
