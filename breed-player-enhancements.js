(() => {
'use strict';
const player=document.getElementById('expanded-player');
const toggle=document.querySelector('[data-action="toggle-mobile-lyrics"]');
if(!player||!toggle)return;
function setLyricsOpen(open){player.classList.toggle('mobile-lyrics-open',Boolean(open));toggle.setAttribute('aria-expanded',String(Boolean(open)));toggle.setAttribute('aria-label',open?'Fechar letras':'Abrir letras');toggle.textContent=open?'×':'🎙';}
document.addEventListener('click',event=>{if(event.target.closest('[data-action="toggle-mobile-lyrics"]'))setLyricsOpen(!player.classList.contains('mobile-lyrics-open'));else if(event.target.closest('[data-action="close-expanded-player"]'))setLyricsOpen(false);});
window.addEventListener('resize',()=>{if(window.matchMedia('(min-width:761px)').matches)setLyricsOpen(false);});
})();
