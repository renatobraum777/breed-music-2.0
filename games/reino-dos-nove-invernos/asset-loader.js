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

function addSword(hand, side = 'right') {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({color:0xdbe7ef, metalness:.92, roughness:.19});
  const hamon = new THREE.MeshStandardMaterial({color:0x9ec8d8, metalness:.78, roughness:.24});
  const gold = new THREE.MeshStandardMaterial({color:0xb58a4d, metalness:.78, roughness:.27});
  const leather = new THREE.MeshStandardMaterial({color:0x30242a, roughness:.82});
  const wrap = new THREE.MeshStandardMaterial({color:0x8e2635, roughness:.78});
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(.035,.045,.31,8), leather);
  grip.position.y = -.13;
  const wrapBand = new THREE.Mesh(new THREE.CylinderGeometry(.047,.047,.22,8,1,true), wrap);
  wrapBand.position.y = -.13;
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(.105,.105,.045,12), gold);
  guard.position.y = -.31;
  guard.rotation.x = Math.PI / 2;
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-.035, -.29);
  bladeShape.quadraticCurveTo(-.045, .05, -.025, .72);
  bladeShape.quadraticCurveTo(-.012, .86, .018, .94);
  bladeShape.quadraticCurveTo(.055, .78, .045, .68);
  bladeShape.quadraticCurveTo(.025, .05, .035, -.29);
  bladeShape.closePath();
  const bladeGeometry = new THREE.ExtrudeGeometry(bladeShape,{depth:.018,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.008,bevelThickness:.008});
  const blade = new THREE.Mesh(bladeGeometry, metal);
  blade.position.set(0,.04,-.009);
  blade.castShadow = true;
  const hamonLine = new THREE.Mesh(new THREE.BoxGeometry(.009,.72,.004),hamon);
  hamonLine.position.set(.018,.48,.022);
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(.052,10,8),gold);
  pommel.position.y = -.31;
  group.add(grip,wrapBand,guard,blade,hamonLine,pommel);
  group.position.set(side === 'right' ? .035 : -.035,.015,.025);
  group.rotation.set(0,0,side === 'right' ? -.1 : .1);
  hand.add(group);
  return group;
}

export async function loadMixamoFiles(fileList, target, onStatus = () => {}) {
  const files = [...fileList].filter(file => file.name.toLowerCase().endsWith('.fbx'));
  if (!files.length) throw new Error('Selecione arquivos FBX do Mixamo.');

  // Carrega primeiro o Idle como malha/esqueleto-base. Os demais FBX são
  // processados um por vez para evitar manter 16 personagens completos na memória.
  const baseFileIndex = files.findIndex(file => keyForFile(file.name) === 'idle');
  const orderedFiles = [...files];
  if (baseFileIndex > 0) orderedFiles.unshift(orderedFiles.splice(baseFileIndex, 1)[0]);
  const baseFile = orderedFiles[0];
  onStatus('Lendo personagem-base: ' + baseFile.name + '…');
  const baseBuffer = await baseFile.arrayBuffer();
  const baseRoot = loader.parse(baseBuffer, '');
  const hasSkinnedMesh = root => {
    let found = false;
    root.traverse(object => { if (object.isSkinnedMesh && object.skeleton) found = true; });
    return found;
  };
  if (!hasSkinnedMesh(baseRoot)) {
    baseRoot.traverse(object => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => {
        for (const value of Object.values(material)) if (value && value.isTexture) value.dispose();
        material.dispose();
      });
    });
    throw new Error('O FBX ' + baseFile.name + ' não contém malha com esqueleto (SkinnedMesh). Exporte o personagem com Skin habilitado.');
  }

  const box = new THREE.Box3().setFromObject(baseRoot);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (!Number.isFinite(size.y) || size.y < .2) throw new Error('O FBX escolhido não contém uma malha 3D válida.');
  const scale = 2.25 / size.y;
  baseRoot.scale.setScalar(scale);
  baseRoot.position.y = -box.min.y * scale;
  baseRoot.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => { material.side = THREE.DoubleSide; material.needsUpdate = true; });
      }
    }
  });

  const mixer = new THREE.AnimationMixer(baseRoot);
  const actions = {};
  const addClip = (clipSource, key, fileName) => {
    if (!key || actions[key] || !clipSource) return;
    const clip = clipSource.clone();
    clip.tracks = clip.tracks.filter(track => {
      try {
        const parsedTrack = THREE.PropertyBinding.parseTrackName(track.name);
        return !!THREE.PropertyBinding.findNode(baseRoot, parsedTrack.nodeName);
      } catch { return false; }
    });
    if (!clip.tracks.length) {
      onStatus('Animação incompatível com o esqueleto-base: ' + fileName);
      return;
    }
    clip.name = key;
    actions[key] = mixer.clipAction(clip, baseRoot);
    if (['attack','hit','death'].includes(key)) {
      actions[key].setLoop(THREE.LoopOnce, 1);
      actions[key].clampWhenFinished = true;
    }
    onStatus('Animação integrada: ' + key + ' (' + clip.tracks.length + ' canais)');
  };

  const baseKey = keyForFile(baseFile.name);
  if (baseRoot.animations?.length) addClip(baseRoot.animations[0], baseKey, baseFile.name);
  const baseBoneCount = (() => { let count = 0; baseRoot.traverse(object => { if (object.isBone) count++; }); return count; })();

  for (let i = 1; i < orderedFiles.length; i++) {
    const file = orderedFiles[i];
    const key = keyForFile(file.name);
    if (!key || actions[key]) continue;
    onStatus('Lendo animação ' + file.name + ' (' + (i + 1) + '/' + orderedFiles.length + ')…');
    const buffer = await file.arrayBuffer();
    const temporaryRoot = loader.parse(buffer, '');
    const sourceClip = temporaryRoot.animations?.[0];
    if (sourceClip) addClip(sourceClip, key, file.name);
    else onStatus('Nenhum clipe de animação encontrado em ' + file.name);
    temporaryRoot.traverse(object => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => {
        for (const value of Object.values(material)) if (value && value.isTexture) value.dispose();
        material.dispose();
      });
    });
  }

  target.clear();
  target.add(baseRoot);
  const rightHand = findHand(baseRoot, 'right');
  const leftHand = findHand(baseRoot, 'left');
  const rightSword = rightHand ? addSword(rightHand, 'right') : null;
  const leftSword = leftHand ? addSword(leftHand, 'left') : null;
  let current = null;
  const play = (key, fade = .2) => {
    const next = actions[key] || actions.idle;
    if (!next || next === current) return;
    next.enabled = true;
    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.fadeIn(fade).play();
    if (current) current.fadeOut(fade);
    current = next;
  };
  play(actions.idle ? 'idle' : Object.keys(actions)[0], 0);
  const states = Object.keys(actions);
  onStatus('Modelo carregado · ' + baseBoneCount + ' ossos · ' + states.length + ' animações válidas' +
    (rightHand ? (leftHand ? ' · duas katanas ligadas às mãos' : ' · katana direita; mão esquerda não encontrada') : ' · mão direita não encontrada'));
  return {mixer, actions, play, swords:{right:rightSword,left:leftSword}, root:baseRoot, rightHand, leftHand, hasRightHand:!!rightHand, hasLeftHand:!!leftHand, availableStates:states, boneCount:baseBoneCount};
}
