// Falas de Lin Wei em mandarim padrão. As legendas em português são independentes da disponibilidade de voz no dispositivo.
const lines = {
  attack: {text:'接招！',translation:'Receba esta!'},
  dodge: {text:'太慢了！',translation:'Lento demais!'},
  hit: {text:'我还没输。',translation:'Ainda não perdi.'},
  death: {text:'这不是结束……',translation:'Isto não é o fim…'},
  block: {text:'休想得逞。',translation:'Não vai conseguir.'}
};
export function createLinWeiVoice(onCaption=()=>{}) {
  let enabled=true, last='', captionTimer=null;
  const supported=typeof window!=='undefined' && 'speechSynthesis' in window;
  const speak=(key)=>{
    if(!enabled||!lines[key])return;
    const line=lines[key];
    // A legenda sempre aparece, mesmo que o sistema não tenha uma voz chinesa.
    onCaption(line.translation);
    if(captionTimer) clearTimeout(captionTimer);
    captionTimer=setTimeout(()=>onCaption(''),2600);
    if(!supported||last===key)return;
    const voices=window.speechSynthesis.getVoices();
    const chinese=voices.find(v=>/^zh(-|_)?(CN|Hans)/i.test(v.lang))||voices.find(v=>/^zh/i.test(v.lang));
    // Não pronuncia mandarim com uma voz de outro idioma: preserva a identidade da personagem.
    if(!chinese)return;
    last=key;
    window.speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(line.text);
    utterance.lang=chinese.lang||'zh-CN'; utterance.voice=chinese;
    utterance.rate=1.02; utterance.pitch=.92; utterance.volume=.85;
    utterance.onend=()=>{last=''};
    utterance.onerror=()=>{last=''};
    window.speechSynthesis.speak(utterance);
  };
  return {speak,setEnabled(value){enabled=!!value;if(!enabled&&supported)window.speechSynthesis.cancel()},supported,lines};
}
