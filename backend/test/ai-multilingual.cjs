// Offline intent tests. A separate fluent review is required for generated prose.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {intent}=require('../dist/ai/intents');
const suites=[
 ['English',['Good morning','Hi','Good evening','Hello','Hey'],['new profiles','any requests','any matches','starting a chat','make it shorter','they said no']],
 ['Telugu',['శుభోదయం','నమస్కారం','హాయ్','హలో','శుభ సాయంత్రం'],['కొత్త ప్రొఫైల్స్ ఉన్నాయా','రిక్వెస్టులు ఉన్నాయా','మ్యాచ్లు ఉన్నాయా','ఈ వ్యక్తితో ఎలా మాట్లాడాలి','చిన్నగా చెప్పు','వద్దు అని చెప్పారు']],
 ['Hindi',['नमस्ते','सुप्रभात','हैलो','शुभ संध्या','हाय'],['कोई नई प्रोफ़ाइल','कोई रिक्वेस्ट आई','नए मैच','बात कैसे शुरू करूँ','छोटा लिखो','उसने मना कर दिया']],
 ['Mixed',['Good morning','Hey','నమస్కారం','Hi','नमस्ते'],['any ప్రొఫైల్స్','requests unnaya','matches hain kya','help me chat cheyali','rewrite in తెలుగు','they said no क्या करूँ']]
];
for(const [name,greetings,questions] of suites)test(name+' • 30 routing checks',()=>{
 for(const greeting of greetings)questions.forEach((question,index)=>{
  const message=greeting+'! '+question+'?';
  assert.ok(intent(message).greeting,message);
  assert.equal(intent(message).kind,['profiles','incoming','chats','coach','personal','boundary'][index],message);
 });
});
