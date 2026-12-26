import {copy,language,intent} from './intents';
export type Quote={speaker:'me'|'other';text:string};
export const coachingTask=(tone:string)=>
  'Dating chat, chronological. Coach me on what to say to other. Line 1: conversation tip starting Ask, Share or Acknowledge (8 words). Second line: one '+tone+
  ' reply (18 words). Ask about their last specific detail. No labels or invented first-person claims. If no reply is appropriate write WAIT followed by a tip.';
export function coach(quotes:Quote[],style:Record<string,string>,tone:string){
  const last=quotes[quotes.length-1];
  const refusal=quotes.find(q=>q.speaker==='other'&&intent(q.text).kind==='boundary');
  if(refusal)return {text:'',tip:copy[language(refusal.text)].boundary};
  if(last.speaker==='me'&&/[?？]\s*$/.test(last.text))
    return {text:'',tip:{en:'Give them time to reply.',hi:'उन्हें जवाब देने का समय दें।',te:'వారికి సమయం ఇవ్వండి.'}[language(last.text)]};
  if(last.speaker!=='other'||tone==='formal'||style.tone==='formal'||(style.language&&style.language!=='English'))return;
  const s=last.text.trim();
  if(/^(i (like|love|enjoy)|my favourite is) (quiet |cozy |cosy )?caf[eé]s[.!]*$/i.test(s))
    return {tip:'Ask about their favourite spot.',text:tone==='brief'||style.length==='short'?'Any favourite cafés?':'What’s your favourite café for a quiet weekend?'};
  if(/^(hi|hello|hey)[!. ]*$/i.test(s))return {tip:'Start with a simple question.',text:'Hey! How’s your day going?'};
}
export function parseDraft(raw:string){
  const [first,...rest]=raw.split(/\n+/).map(line=>line.replace(/^(?:tip|draft|reply|message):\s*/i,'').trim());
  if(/^WAIT\b/i.test(first))return {text:'',tip:raw.slice(4).trim()||'Give them space.'};
  const text=rest.length?rest.join(' '):first;
  if(/\bi (know (a|the)|live|work|went|have been|visited|love|also|too)\b|\bmy (address|number|favourite|favorite)\b/i.test(text))
    return {tip:'Ask about their experience.',text:'What do you like most about it?'};
  const tip=language(raw)==='en'&&!/^(ask|share|mention|avoid|acknowledge|answer|keep|say|reflect|respond|invite|start|show|give|try|follow|let|respect|wait|offer|use)\b/i.test(first)
    ?(text.includes('?')?'Ask one question about their last message.':'Keep your reply warm and brief.')
    :rest.length?first:'';
  return {tip,text};
}
