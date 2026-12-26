export type Intent='expiryChoice'|'expiry'|'messageQuota'|'aiQuota'|'quotaChoice'|'profiles'|'incoming'|'chats'|'choose'|'greet'|'coach'|'plan'|'safety'|'boundary'|'profile'|'personal';
export const language=(s:string)=>/[\u0c00-\u0c7f]/.test(s)?'te':/[\u0900-\u097f]/.test(s)?'hi':'en';
export function intent(input:string,previousKind?:string):{kind:Intent;greeting:string}{
  const s=input.toLowerCase().trim().replace(/[!.,?।]+/g,' ').replace(/\s+/g,' ').trim();
  const greeting=s.match(/^(good morning|good evening|good afternoon|hi|hello|hey|gm|శుభోదయం|నమస్కారం|హాయ్|హలో|శుభ సాయంత్రం|हैलो|शुभ संध्या|हाय|नमस्ते|सुप्रभात)(?: |$)/)?.[1]||'';
  const q=s.slice(greeting.length).trim();
  const result=(kind:Intent)=>({kind,greeting:greeting==='gm'?'Good morning!':greeting?greeting[0].toUpperCase()+greeting.slice(1)+'!':''});
  if(/^(ela unnav(u|aru)?|ela unnaru|kaise ho|kaisi ho|aap kaise hain|how are you|ఎలా ఉన్నావు|कैसे हो)$/.test(q)){
    const reply=/ela |ఎలా/.test(q)?'Bagunnanu! Meeru?':/kais|कैसे/.test(q)?'Main theek hoon! Aap?':'Doing well! How about you?';
    return {kind:'greet',greeting:[result('greet').greeting,reply].filter(Boolean).join(' ')};
  }
  if(greeting&&!q)return result('greet');
  if(/stop (contacting|texting|messaging)|said no\b|not interested(?! in (?!you|meeting|dating|talking|chatting))|leave me alone|do not contact|don't (contact|message|text) me|मना कर|వద్దు అని/.test(q))return result('boundary');
  if(/^(dating safety|safety tips|report abuse|how (do i|to) block)/.test(q))return result('safety');
  const account=accountIntent(q,previousKind);
  if(account)return result(account);
  if(/^(profile tips|edit my profile|my profile)$/.test(q))return result('profile');
  if(/starting a chat|help me (to )?(chat|talk|reply|message)|how (do|can|should) i (reply|respond|chat)|what (should i|to) (reply|say)|ఈ వ్యక్తి|बात कैसे/.test(q))return result('coach');
  if(/^(make it|shorter|rewrite|translate|softer)/.test(q))return result('personal');
  if(/(write|improve|edit|bio|advice|tips|translate|create|rewrite|suggest|draft|decline|send a|reject|cancel|my profile|why |how to )/.test(q))return result('personal');
  const correction=q.replace(/^(no )?i meant /,'').split(' not ')[0];
  if(/(joined today|viewed my profile|sent requests|outgoing requests|who likes me|who liked me|who visited|profile views)/.test(q))return result('choose');
  if(/any(one|body) new|wrong topic|unrelated|not what i meant/.test(q))return result('choose');
  const hits:Intent[]=[];
  if(/\bprofiles?\b|ప్రొఫైల|प्रोफाइल|प्रोफ़ाइल/.test(correction))hits.push('profiles');
  if(/\brequests?\b|रिक्वेस्ट|अनुरोध|రిక్వెస్ట/.test(correction))hits.push('incoming');
  if(/\b(matches|connections|chats)\b|मैच|మ్యాచ్/.test(correction))hits.push('chats');
  if(hits.length>1||hits.length&&/^(no |not )/.test(correction))return result('choose');
  return result(hits[0]||'personal');
}
export const copy={
  en:{profiles:'No new profiles yet.',incoming:'No new requests yet.',chats:'No matches yet.',choose:'New profiles or requests?',coach:'Which chat?',safety:'Keep personal details private. You can block or report in chat.',boundary:'Respect their choice. Give them space.',profile:'Share one interest and a favourite weekend activity.',plan:'Your plan',pick:'Choose a chat in Chats.'},
  hi:{profiles:'अभी कोई नई प्रोफ़ाइल नहीं।',incoming:'अभी कोई नई रिक्वेस्ट नहीं।',chats:'अभी कोई मैच नहीं।',choose:'नई प्रोफ़ाइल या रिक्वेस्ट?',coach:'कौन सी चैट?',safety:'निजी जानकारी साझा न करें। चैट में ब्लॉक या रिपोर्ट करें।',boundary:'उनके फ़ैसले का सम्मान करें।',profile:'अपनी पसंद और शौक बताइए।',plan:'आपका प्लान',pick:'चैट चुनें।'},
  te:{profiles:'కొత్త ప్రొఫైల్స్ ఇంకా లేవు.',incoming:'కొత్త రిక్వెస్టులు ఇంకా లేవు.',chats:'ఇంకా మ్యాచులు లేవు.',choose:'కొత్త ప్రొఫైల్స్ లేదా రిక్వెస్టులు?',coach:'ఏ చాట్?',safety:'వ్యక్తిగత వివరాలు పంచుకోకండి. చాట్‌లో బ్లాక్ లేదా రిపోర్ట్ చేయవచ్చు.',boundary:'వారి నిర్ణయాన్ని గౌరవించండి.',profile:'మీ అభిరుచుల గురించి రాయండి.',plan:'మీ ప్లాన్',pick:'చాట్ ఎంచుకోండి.'}
};
export const styles:Record<string,string[]>={
  length:['short','normal'],tone:['friendly','formal','casual'],language:['English','Telugu','Hindi','Romanized Telugu','Romanized Hindi'],emoji:['none','occasional']
};
export function clean(s:string){
  return s.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.\w+|\+?\d[\d -]{7,}\d/gi,'[private]');
}

export function accountIntent(s:string,previousKind?:string){
  // A topic hint only disambiguates the question. Account data always comes from the authenticated lookup.
  if(/^when (?:does|will) it (?:expire|end|renew)$/.test(s))
    return previousKind==='plan'||previousKind==='expiry'?'expiry':'expiryChoice';
  if(/^(?:how many days (?:are )?(?:left|remaining)|how much time (?:is )?(?:left|remaining)|(?:inka )?enni days (?:unnayi|unnay)|(?:when|what) is my (?:renewal|expiry|expiration) date)$/.test(s))return 'expiry';
  if(/^(?:is (?:personal )?ai available(?: for me| today)?|do i have access to (?:personal )?ai|can i generate another reply|(?:personal )?ai use chey(?:o|a)ch(?:a|u)|enni (?:ai )?credits unnayi)$/.test(s))return 'aiQuota';
  if(/^(?:am i a subscriber|have i upgraded|(?:free|elite|premium) or (?:free|elite|premium))$/.test(s))return 'plan';
  if(/^(?:can i|am i (?:still )?able to) (?:still )?use (?:personal )?ai(?: today| now| right now| on (?:elite|premium|free)| for free)?$/.test(s))return 'aiQuota';
  if(/^when (?:does|will) my plan (?:expire|end|renew)$/.test(s))return 'expiry';
  if(/^(?:am i (?:currently )?|do i have |is my account )(?:on (?:the |a |an )?|an? )?(?:free|premium|elite)(?: user| member| subscriber| plan)?(?: now| today| currently)?$/.test(s))return 'plan';
  if(/\b(ai|assistant|companion)\b|एआई|ఏఐ/.test(s)&&/how many|credits?|quota|remaining|left|limit|usage|per day|ఎన్ని|कितन|kitne|enni/.test(s))return 'aiQuota';
  if(/messages?|texts?|chats?|మెసేజ్|संदेश|मैसेज/.test(s)&&/how many|limit|quota|allow|per day|daily|remaining|left|ఎన్ని|कितन|enni|kitne/.test(s))return 'messageQuota';
  if(/subscription|membership|\bplan\b|premium|elite|ప్లాన్|प्लान/.test(s)&&/expir|renew|valid|end date|ending today|when.*end|days? (?:(?:are|is|do i have) )?(?:left|remain)|until|ఎప్పుడు|कब/.test(s))return 'expiry';
  if(/subscription|membership|my (current )?plan\b|which plan|what plan|plan am i|^plan$|^current plan$|నా ప్లాన్|मेरा प्लान|na plan|mera plan/.test(s))return 'plan';
  if(/\b(quota|credits?|daily limits?|usage limits?)\b/.test(s))return 'quotaChoice';
}
