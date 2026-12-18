import crypto from 'node:crypto';
import { askJson } from './llm.js';
import { addMessage, enqueueVoiceJob, findAction, getSession, listMessages, listSessions, saveAction, saveSession, voiceStorageReady } from './voice-storage.js';
import { startVoiceJobs } from './voice-jobs.js';
import { buildGoogleAuthUrl, checkCalendarAvailability, createCalendarEvent, exchangeGoogleCode, googleConnectionStatus, sendGmail } from './voice-google.js';

const now=()=>new Date().toISOString();
const clean=(v,n=500)=>typeof v==='string'?v.trim().slice(0,n):'';
const langLabel=l=>l==='mr-IN'?'मराठी':l==='hi-IN'?'हिंदी':'English';
const yesRx=/^(yes|yeah|yep|confirm|confirmed|book it|go ahead|हो|होय|नक्की|कन्फर्म|ठीक आहे|हाँ|जी हाँ|पक्का|कर दीजिए)[.!\s]*$/i;
const noRx=/^(no|cancel|not now|नको|रद्द|नहीं|मत करो)[.!\s]*$/i;
const pendingOAuth=new Map();
function localReply(lang,missing,lead) {
 const mr={name:'तुमचे नाव',email:'ईमेल',date:'meeting ची तारीख',time:'meeting ची वेळ'};
 const hi={name:'आपका नाम',email:'ईमेल',date:'मीटिंग की तारीख',time:'मीटिंग का समय'};
 const en={name:'your name',email:'email address',date:'meeting date',time:'meeting time'};
 const map=lang==='mr-IN'?mr:lang==='hi-IN'?hi:en; const field=missing[0];
 if(field) return lang==='mr-IN'?`नक्की. कृपया ${map[field]} सांगा.`:lang==='hi-IN'?`ज़रूर। कृपया ${map[field]} बताइए।`:`Sure. Please share ${map[field]}.`;
 const d=new Date(`${lead.date}T${lead.time}:00`); const label=Number.isNaN(d.getTime())?`${lead.date} ${lead.time}`:d.toLocaleString(lang==='mr-IN'?'mr-IN':lang==='hi-IN'?'hi-IN':'en-IN',{dateStyle:'full',timeStyle:'short',timeZone:'Asia/Kolkata'});
 return lang==='mr-IN'?`मी ${lead.name} यांच्यासाठी ${label} या वेळेची meeting आणि ${lead.email} वर confirmation email तयार ठेवली आहे. ही वेळ book करू का?`:lang==='hi-IN'?`मैं ${lead.name} के लिए ${label} की मीटिंग और ${lead.email} पर confirmation email तैयार करूँ?`:`I have ${label} ready for ${lead.name}, with confirmation to ${lead.email}. Shall I book this meeting?`;
}
function validIso(date,time) { const d=new Date(`${date}T${time}:00+05:30`); return Number.isFinite(d.getTime()) && d.getTime()>Date.now()+5*60_000; }
async function extractTurn(message,history,lang) {
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
 const system=`Today in India (Asia/Kolkata) is ${today}. You are the structured information extractor for ShrikantAI's business voice assistant. Return strict JSON with keys: meeting_intent(boolean), fields(object with name,email,date,time,timezone), cancel(boolean), summary(string). Only extract facts explicitly stated by the customer. Never invent missing details. Dates must be YYYY-MM-DD and times HH:mm in 24-hour India local time when clear; if ambiguous, leave blank. Preserve existing known values by returning them only if explicitly present in conversation. Language: ${langLabel(lang)}.`;
 const user=`Conversation:\n${history.slice(-14).map(m=>`${m.role}: ${m.content}`).join('\n')}\nLatest customer message: ${message}`;
 const result=await askJson(system,user,{prefer:'gemini'}); return result?.data||null;
}
export function registerAutonomousVoice(app) {
 startVoiceJobs();
 app.get('/api/voice/autonomous/status',async(req,res)=>{try{res.json({storage:voiceStorageReady()?'supabase':'local-fallback',google:await googleConnectionStatus(req.user.sub)});}catch(e){res.status(503).json({error:e.message});}});
 app.get('/api/voice/autonomous/google/connect',(req,res)=>{try{const state=crypto.randomBytes(32).toString('hex');pendingOAuth.set(state,{owner:req.user.sub,expires:Date.now()+10*60_000});res.json({url:buildGoogleAuthUrl(state)});}catch(e){res.status(503).json({error:e.message});}});
 // OAuth callback intentionally sits outside /api JWT middleware; one-time state binds it to the initiating authenticated user.
 app.get('/voice/google/callback',async(req,res)=>{const state=clean(req.query.state,128);const pending=pendingOAuth.get(state);pendingOAuth.delete(state);if(!pending||pending.expires<Date.now())return res.status(400).send('Google connection expired. Return to ShrikantAI and try again.');if(req.query.error)return res.status(400).send('Google authorization was not granted. Return to ShrikantAI and retry.');try{const profile=await exchangeGoogleCode(clean(req.query.code,4096),pending.owner);const redirect=(process.env.APP_URL||process.env.PUBLIC_URL||'https://shrikantaitech.github.io').replace(/\/$/,'');res.redirect(`${redirect}/?google_connected=1&google_email=${encodeURIComponent(profile.email||'')}`);}catch(e){console.error('[voice-google-oauth]',e.message);res.status(502).send('Google connection could not be completed. Return to ShrikantAI and retry.');}});
 app.get('/api/voice/autonomous/sessions',async(req,res)=>{try{res.json({sessions:await listSessions(req.user.sub)});}catch(e){res.status(503).json({error:e.message});}});
 app.post('/api/voice/autonomous/sessions',async(req,res)=>{try{const lang=['mr-IN','hi-IN','en-IN'].includes(req.body?.language)?req.body.language:'mr-IN';const session={id:crypto.randomUUID(),owner_id:req.user.sub,stage:'greeting',language:lang,lead:{name:'',email:'',date:'',time:'',timezone:'Asia/Kolkata'},meeting_status:'not_requested',email_status:'not_requested',created_at:now(),updated_at:now()};await saveSession(session);res.status(201).json({session});}catch(e){res.status(503).json({error:e.message});}});
 app.get('/api/voice/autonomous/sessions/:id',async(req,res)=>{try{const s=await getSession(req.user.sub,req.params.id);if(!s)return res.status(404).json({error:'Conversation not found.'});res.json({session:s,messages:await listMessages(req.user.sub,s.id)});}catch(e){res.status(503).json({error:e.message});}});
 app.post('/api/voice/autonomous/sessions/:id/message',async(req,res)=>{try{
  const owner=req.user.sub,session=await getSession(owner,req.params.id);if(!session)return res.status(404).json({error:'Conversation not found.'});
  const message=clean(req.body?.message,3000);if(!message)return res.status(400).json({error:'Message is required.'});
  const history=await listMessages(owner,session.id);await addMessage({id:crypto.randomUUID(),owner_id:owner,session_id:session.id,role:'user',content:message,created_at:now()});
  const lang=session.language||'en-IN';let updated={...session,updated_at:now()};let reply='';let actionResult=null;
  if(noRx.test(message)&&['confirmation','awaiting_confirmation'].includes(session.stage)){updated={...updated,stage:'discovery',meeting_status:'cancelled'};reply=lang==='mr-IN'?'ठीक आहे. Meeting book केलेली नाही. आणखी काही मदत हवी आहे का?':lang==='hi-IN'?'ठीक है। मीटिंग बुक नहीं की गई है। क्या मैं किसी और चीज़ में मदद करूँ?':'No problem. I have not booked the meeting. Can I help with anything else?';}
  else if(yesRx.test(message)&&['confirmation','awaiting_confirmation'].includes(session.stage)){
   const idempotency=`meeting:${session.id}`;const prior=await findAction(owner,idempotency);
   if(prior?.status==='succeeded'){updated={...updated,stage:'follow_up',meeting_status:'confirmed',email_status:prior.email_status||'sent',calendar_event_id:prior.calendar_event_id};reply=lang==='mr-IN'?'Meeting आधीच यशस्वीरीत्या book झाली आहे. Confirmation email status dashboard मध्ये उपलब्ध आहे.':lang==='hi-IN'?'मीटिंग पहले ही बुक हो चुकी है। ईमेल की स्थिति dashboard में है।':'This meeting was already booked. The email status is available in your dashboard.';}
   else if(prior?.status==='creating'){reply='The booking request is already being processed. I will not create a duplicate event.';}
   else if(prior?.status==='event_created'){
    const lead=updated.lead||{};let emailStatus='failed',emailError='';try{const start=new Date(`${lead.date}T${lead.time}:00+05:30`);const when=start.toLocaleString('en-IN',{dateStyle:'full',timeStyle:'short',timeZone:'Asia/Kolkata'});const mail=await sendGmail(owner,{to:lead.email,subject:'Your ShrikantAI demo meeting is confirmed',body:`Hello ${lead.name},\n\nYour ShrikantAI demo meeting is confirmed.\nDate and time: ${when} (India Standard Time)\n${prior.calendar_event_link?`Calendar event: ${prior.calendar_event_link}\n`:''}\nRegards,\nShrikantAI Innovation, Pune`});emailStatus=mail.id?'sent':'failed';if(!mail.id)emailError='Gmail returned no message ID.';}catch(e){emailError=e.message;}
    prior.status='succeeded';prior.email_status=emailStatus;prior.email_error=emailError;prior.updated_at=now();await saveAction(prior);updated={...updated,stage:'follow_up',meeting_status:'confirmed',email_status:emailStatus,calendar_event_id:prior.calendar_event_id,calendar_event_link:prior.calendar_event_link||'',email_error:emailError};reply=`The meeting is already in Google Calendar. ${emailStatus==='sent'?'The confirmation email was sent.':'The confirmation email could not be sent.'}`;
   }
   else {
    const lead=updated.lead||{};if(!lead.email||!lead.date||!lead.time||!validIso(lead.date,lead.time)){reply='I still need a valid future date, time and email address before booking.';}
    else {
     const start=new Date(`${lead.date}T${lead.time}:00+05:30`);const end=new Date(start.getTime()+30*60_000);
     const action={id:crypto.randomUUID(),owner_id:owner,session_id:session.id,idempotency_key:idempotency,action_type:'calendar_booking',status:'creating',email_status:'pending',created_at:now(),updated_at:now(),payload:{lead}};await saveAction(action);
     try{
      const availability=await checkCalendarAvailability(owner,start.toISOString(),end.toISOString());
      if(!availability.available){action.status='conflict';action.error='Requested time is busy';action.updated_at=now();await saveAction(action);updated={...updated,stage:'scheduling',meeting_status:'conflict'};reply=lang==='mr-IN'?'क्षमस्व, त्या वेळेत Calendar वर आधीच event आहे. कृपया दुसरी वेळ सांगा.':lang==='hi-IN'?'उस समय Calendar में पहले से event है। कृपया दूसरा समय बताइए।':'That time is already busy in Google Calendar. Please suggest another time.';}
      else {
       const event=await createCalendarEvent(owner,{summary:`ShrikantAI demo meeting — ${lead.name}`,description:`Requested through ShrikantAI Voice Agent.\nContact: ${lead.email}\nConversation ID: ${session.id}`,start:start.toISOString(),end:end.toISOString(),email:lead.email,requestId:crypto.createHash('sha256').update(idempotency).digest('hex').slice(0,40),timeZone:lead.timezone||'Asia/Kolkata'});
       action.calendar_event_id=event.id;action.calendar_event_link=event.htmlLink;action.status='event_created';action.updated_at=now();await saveAction(action);
       let emailStatus='failed',emailError='';try{const when=start.toLocaleString('en-IN',{dateStyle:'full',timeStyle:'short',timeZone:'Asia/Kolkata'});const mail=await sendGmail(owner,{to:lead.email,subject:'Your ShrikantAI demo meeting is confirmed',body:`Hello ${lead.name},\n\nYour ShrikantAI demo meeting is confirmed.\nDate and time: ${when} (India Standard Time)\nDuration: 30 minutes\n${event.htmlLink?`Calendar event: ${event.htmlLink}\n`:''}\nRegards,\nShrikantAI Innovation, Pune`});emailStatus=mail.id?'sent':'failed';if(!mail.id)emailError='Gmail returned no message ID.';}catch(e){emailError=e.message;}
       action.status='succeeded';action.email_status=emailStatus;action.email_error=emailError;action.updated_at=now();await saveAction(action);updated={...updated,stage:'follow_up',meeting_status:'confirmed',email_status:emailStatus,calendar_event_id:event.id,calendar_event_link:event.htmlLink||'',email_error:emailError};
       const scheduleJob=async(type,dueAt,subject,body)=>enqueueVoiceJob({id:crypto.randomUUID(),owner_id:owner,session_id:session.id,idempotency_key:`${type}:${session.id}`,job_type:type,status:'queued',attempts:0,due_at:dueAt.toISOString(),payload:{job_type:type,session_id:session.id,email:lead.email,subject,body},created_at:now(),updated_at:now()});
       if(emailStatus!=='sent') await scheduleJob('confirmation_email',new Date(Date.now()+60_000),'Your ShrikantAI demo meeting is confirmed',`Hello ${lead.name},\n\nYour ShrikantAI demo meeting is confirmed for ${start.toLocaleString('en-IN',{dateStyle:'full',timeStyle:'short',timeZone:'Asia/Kolkata'})} (India Standard Time).\n${event.htmlLink||''}\n\nRegards,\nShrikantAI Innovation, Pune`);
       const reminderAt=new Date(Math.max(Date.now()+60_000,start.getTime()-(start.getTime()-Date.now()>24*60*60_000?24*60*60_000:60*60_000)));if(reminderAt<start) await scheduleJob('meeting_reminder',reminderAt,'Reminder: ShrikantAI demo meeting',`Hello ${lead.name},\n\nA reminder for your ShrikantAI demo meeting scheduled for ${start.toLocaleString('en-IN',{dateStyle:'full',timeStyle:'short',timeZone:'Asia/Kolkata'})} (India Standard Time).\n${event.htmlLink||''}\n\nRegards,\nShrikantAI Innovation, Pune`);
       const followAt=new Date(end.getTime()+60*60_000);await scheduleJob('meeting_followup',followAt,'Thank you for meeting with ShrikantAI',`Hello ${lead.name},\n\nThank you for your time today. Please reply to this email if you would like to discuss next steps with ShrikantAI Innovation.\n\nRegards,\nShrikantAI Innovation, Pune`);
       reply=lang==='mr-IN'?`तुमची meeting Google Calendar मध्ये book झाली आहे. ${emailStatus==='sent'?'Confirmation email पाठवला आहे.':'Meeting book झाली; पण email पाठवता आला नाही.'}`:lang==='hi-IN'?`आपकी मीटिंग Google Calendar में बुक हो गई है। ${emailStatus==='sent'?'Confirmation email भेज दिया गया है।':'मीटिंग बुक हुई, लेकिन email नहीं भेजा जा सका।'}`:`Your meeting is booked in Google Calendar. ${emailStatus==='sent'?'The confirmation email was sent.':'The meeting is booked, but the confirmation email could not be sent.'}`;
      }
     }catch(e){action.status='failed';action.error=clean(e.message,500);action.updated_at=now();await saveAction(action);updated={...updated,stage:'scheduling',meeting_status:'failed'};reply=lang==='mr-IN'?'Meeting book करता आली नाही. कृपया पुन्हा प्रयत्न करा किंवा टीमशी संपर्क साधा.':lang==='hi-IN'?'मीटिंग बुक नहीं हो सकी। कृपया फिर कोशिश करें।':'I could not complete the booking. Please try again or ask our team for help.';}
    }
   }
  } else {
   const extracted=await extractTurn(message,[...history,{role:'user',content:message}],lang);
   if(!extracted){reply=lang==='mr-IN'?'माफ करा, मला ते नीट समजले नाही. कृपया पुन्हा सांगा.':lang==='hi-IN'?'माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। कृपया दोबारा बताइए।':'Sorry, I did not understand that clearly. Could you say it another way?';}
   else {
    const fields=extracted.fields||{};const lead={...updated.lead};for(const k of ['name','email','date','time','timezone'])if(clean(fields[k],k==='email'?254:120))lead[k]=clean(fields[k],k==='email'?254:120);
    if(lead.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email))lead.email='';
    const intent=Boolean(extracted.meeting_intent)||!['not_requested','cancelled'].includes(updated.meeting_status);const missing=['name','email','date','time'].filter(k=>!lead[k]);
    updated={...updated,lead,stage:!intent?'discovery':missing.length?'scheduling':'confirmation',meeting_status:intent?(missing.length?'collecting':'awaiting_confirmation'):'not_requested'};
    reply=intent?localReply(lang,missing,lead):clean(extracted.summary,400)|| (lang==='mr-IN'?'समजलं. तुमच्या सध्याच्या प्रक्रियेबद्दल थोडं अधिक सांगाल का?':lang==='hi-IN'?'समझ गया। आपकी मौजूदा प्रक्रिया के बारे में थोड़ा और बताएँगे?':'Understood. Could you tell me a little more about your current process?');
    if(intent&&!missing.length&&!validIso(lead.date,lead.time)){updated.stage='scheduling';updated.meeting_status='collecting';reply=lang==='mr-IN'?'कृपया भविष्यातील तारीख आणि वेळ सांगा. वेळ भारताच्या स्थानिक वेळेनुसार घ्यायची आहे.':lang==='hi-IN'?'कृपया भविष्य की तारीख और समय बताएँ। समय भारतीय स्थानीय समय के अनुसार होगा।':'Please provide a future date and time in India Standard Time.';}
   }
  }
  updated=await saveSession(updated);await addMessage({id:crypto.randomUUID(),owner_id:owner,session_id:session.id,role:'assistant',content:reply,created_at:now()});
  res.json({reply,session:updated,action:actionResult});
 }catch(e){console.error('[voice-autonomous-turn]',e.message);res.status(502).json({error:e.message||'Could not process this conversation turn.'});}});
}
