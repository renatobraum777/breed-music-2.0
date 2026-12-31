// Lin Wei: falas em mandarim padrão (zh-CN). Usa somente vozes instaladas no dispositivo.
const lines = {
  attack: {text:'接招！',translation:'Receba esta!'},
  dodge: {text:'太慢了！',translation:'Lento demais!'},
  hit: {text:'我还没输。',translation:'Ainda não perdi.'},
  death: {text:'这不是结束……',translation:'Isto não é o fim…'},
  block: {text:'休想得逞。',translation:'Não vai conseguir.'}
};
export function createLinWeiVoice(onCaption=()=>{}) {
  let enabled=true, last='';
  const supported=typeof window!=='undefined' && 'speechSynthesis' in window;
  const speak=(key)=>{
    if(!enabled||!supported||!lines[key]||last===key)return;
    last=key;
    const line=lines[key]; onCaption(line.translation);
    window.speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(line.text);
    utterance.lang='zh-CN'; utterance.rate=1.02; utterance.pitch=.92; utterance.volume=.85;
    const voices=window.speechSynthesis.getVoices();
    const chinese=voices.find(v=>/^zh(-|_)?(CN|Hans)/i.test(v.lang))||voices.find(v=>/^zh/i.test(v.lang));
    if(chinese)utterance.voice=chinese;
    utterance.onend=()=>{last=''};
    utterance.onerror=()=>{last=''};
    window.speechSynthesis.speak(utterance);
  };
  return {speak,setEnabled(value){enabled=!!value;if(!enabled&&supported)window.speechSynthesis.cancel()},supported};
}
