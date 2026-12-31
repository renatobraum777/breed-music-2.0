# Importação da Lin Wei — etapa de personagem

## O que foi preparado

O protótipo agora possui um carregador local de FBX baseado no FBXLoader do Three.js. Ele lê os arquivos diretamente no navegador; os arquivos selecionados não são enviados para o servidor nem gravados no repositório.

## Como testar com os arquivos do Mixamo

1. Extraia o ZIP Lin Wei(1).zip no computador.
2. Abra a página do protótipo na branch desta PR.
3. Antes de clicar em Entrar no Vale, use Escolher arquivos FBX.
4. Selecione juntos os FBX que pertencem à mesma personagem e ao mesmo esqueleto. Inclua Dwarf Idle.fbx, Walking.fbx, Running.fbx, Jump.fbx, Great Sword Blocking.fbx, Sword And Shield Attack.fbx, Hit On Legs.fbx e Dying.fbx. Os restantes podem ser selecionados também.
5. Aguarde a mensagem de carregamento. O FBX com Idle será usado como modelo-base; os demais serão lidos como fontes de clips.
6. Clique em Entrar no Vale e teste movimento, corrida, salto, ataque e defesa.

## Mapeamento automático

| Arquivo reconhecido | Estado do jogo |
|---|---|
| Dwarf Idle | Idle |
| Walking | Walk |
| Running / Great Sword Run | Run |
| Jump | Jump |
| Sword And Shield Attack | Attack |
| Great Sword Blocking | Block |
| Hit On Legs | Hit (clip preparado; falta gatilho de dano) |
| Dying | Death (clip preparado; falta estado de morte) |
| Great Sword Strafe / 180 Turn | Dodge (fallback de movimento; validar visualmente) |

A esquiva e o agachamento ainda não têm clips dedicados confirmados no conjunto. O sistema usa fallback quando um clip não existe; não inventa uma animação ausente.

## Limitação importante do GLB

O arquivo WEI PROTA.glb foi inspecionado: ele contém malhas e textura, mas não contém skins, pesos de vértices nem animações. Portanto, ele é um modelo estático e não pode receber diretamente os clips do Mixamo. Para a primeira validação animada, o FBX com skin e armature é a fonte de personagem. O GLB pode ser integrado depois de receber um rig compatível ou passar por retarget no Blender.

## Critérios para considerar a etapa concluída

- [ ] O FBX-base exibe a personagem certa, com escala e orientação corretas.
- [ ] Idle, Walk, Run, Jump, Attack e Block animam sem deformação.
- [ ] A espada fica corretamente na mão direita e não atravessa o corpo.
- [ ] Hit e Death são disparados por estados reais de combate.
- [ ] Dodge e Crouch recebem clips adequados.
- [ ] Teste no navegador desktop e em desempenho aceitável.

O carregador é uma etapa de integração e teste, não uma confirmação de que todos os clips já foram validados visualmente.
