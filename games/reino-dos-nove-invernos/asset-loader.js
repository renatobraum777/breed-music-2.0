import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const loader = new FBXLoader();
const normalize = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function keyForFile(name) {
  const n = normalize(name);
  if (n.includes('dwarf idle') || n.includes('idle')) return 'idle';
  if (n.includes('walking') || n.includes('walk')) return 'walk';
  if (n.includes('running') || n.includes('great sword run')) return 'run';
  if (n.includes('jump')) return 'jump';
  if (n.includes('sword and shield attack') || n.includes('slash') || n.includes('attack')) return 'attack';
  if (n.includes('blocking') || n.includes('block')) return 'block';
  if (n.includes('hit')) return 'hit';
  if (n.includes('dying') || n.includes('death')) return 'death';
  if (n.includes('strafe') || n.includes('180 turn')) return 'dodge';
  return null;
}

function findHand(root, side = 'right') {
  const candidates = [];
  root.traverse(object => {
    if (!object.isBone) return;
    const n = normalize(object.name).replace(/[^a-z0-9]/g, '');
    const isRight = n.endsWith('righthand') || n === 'handr' || n === 'rhand';
    const isLeft = n.endsWith('lefthand') || n === 'handl' || n === 'lhand';
    if (side === 'right' ? isRight : isLeft) candidates.push(object);
  });
  return candidates[0] || null;
}

function addSword(hand) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({color:0xdbe7ef, metalness:.88, roughness:.2});
  const gold = new THREE.MeshStandardMaterial({color:0xb58a4d, metalness:.72, roughness:.3});
  const leather = new THREE.MeshStandardMaterial({color:0x49352d, roughness:.86});
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.055,.28,.055), leather);
  grip.position.y = -.12;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(.25,.045,.065), gold);
  guard.position.y = -.28;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(.075,.92,.025), metal);
  blade.position.y = .2;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(.053,.16,4), metal);
  tip.rotation.z = Math.PI;
  tip.position.y = .74;
  group.add(grip,guard,blade,tip);
  group.position.set(.04,.02,.02);
  group.rotation.set(0,0,-.12);
  hand.add(group);
  return group;
}

export async function loadMixamoFiles(fileList, target, onStatus = () => {}) {
  const files = [...fileList].filter(file => file.name.toLowerCase().endsWith('.fbx'));
  if (!files.length) throw new Error('Selecione arquivos FBX do Mixamo.');
  const parsed = [];
  for (let i=0;i<files.length;i++) {
    onStatus('Lendo ' + files[i].name + ' (' + (i+1) + '/' + files.length + ')…');
    const buffer = await files[i].arrayBuffer();
    const root = loader.parse(buffer, '');
    parsed.push({file:files[i], root, key:keyForFile(files[i].name)});
  }

  const baseIndex = parsed.findIndex(item => item.key === 'idle');
  let base = parsed.splice(baseIndex >= 0 ? baseIndex : 0, 1)[0];
  const hasSkinnedMesh = root => { let found = false; root.traverse(object => { if (object.isSkinnedMesh && object.skeleton) found = true; }); return found; };
  if (!hasSkinnedMesh(base.root)) {
    const riggedIndex = parsed.findIndex(item => hasSkinnedMesh(item.root));
    if (riggedIndex < 0) throw new Error('Nenhum FBX selecionado contém personagem com malha e esqueleto. Exporte novamente do Mixamo com Skin habilitado.');
    parsed.push(base);
    base = parsed.splice(riggedIndex, 1)[0];
  }
  const box = new THREE.Box3().setFromObject(base.root);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (!Number.isFinite(size.y) || size.y < .2) throw new Error('O FBX escolhido não contém uma malha 3D válida.');
  const scale = 2.25 / size.y;
  base.root.scale.setScalar(scale);
  base.root.position.y = -box.min.y * scale;
  base.root.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => { material.side = THREE.DoubleSide; material.needsUpdate = true; });
      }
    }
  });

  const mixer = new THREE.AnimationMixer(base.root);
  const actions = {};
  const all = [base, ...parsed];
  for (const item of all) {
    const clips = item.root.animations || [];
    if (!clips.length) continue;
    const key = item.key || keyForFile(clips[0].name);
    if (!key || actions[key]) continue;
    const clip = clips[0].clone();
    // Descarta tracks que não encontram um osso/propriedade no esqueleto base.
    clip.tracks = clip.tracks.filter(track => {
      try {
        const parsed = THREE.PropertyBinding.parseTrackName(track.name);
        return !!THREE.PropertyBinding.findNode(base.root, parsed.nodeName);
      } catch { return false; }
    });
    if (!clip.tracks.length) { onStatus('Animação ignorada por incompatibilidade de esqueleto: ' + item.file.name); continue; }
    clip.name = key;
    actions[key] = mixer.clipAction(clip, base.root);
    if (['attack','hit','death'].includes(key)) { actions[key].setLoop(THREE.LoopOnce, 1); actions[key].clampWhenFinished = true; }
  }
  target.clear();
  target.add(base.root);
  const rightHand = findHand(base.root, 'right');
  const leftHand = findHand(base.root, 'left');
  const rightSword = rightHand ? addSword(rightHand) : null;
  const leftSword = leftHand ? addSword(leftHand) : null;
  let current = null;
  const play = (key, fade = .2) => {
    const next = actions[key] || actions.idle;
    if (!next || next === current) return;
    // Para estados de ação, o clipe reinicia; transições suaves evitam cortes secos.
    next.enabled = true;
    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.fadeIn(fade).play();
    if (current) current.fadeOut(fade);
    current = next;
  };
  play(actions.idle ? 'idle' : Object.keys(actions)[0], 0);
  onStatus('Lin Wei carregada · ' + Object.keys(actions).length + ' animações reconhecidas' + (rightHand ? (leftHand ? ' · duas katanas ligadas às mãos' : ' · katana ligada à mão direita; mão esquerda não encontrada') : ' · osso da mão direita não encontrado'));
  return {mixer, actions, play, swords:{right:rightSword,left:leftSword}, root:base.root, rightHand, leftHand, hasRightHand:!!rightHand, hasLeftHand:!!leftHand, availableStates:Object.keys(actions)};
}
