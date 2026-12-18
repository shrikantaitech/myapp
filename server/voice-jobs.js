import { claimDueVoiceJobs, patchSession, updateVoiceJob } from './voice-storage.js';
import { sendGmail } from './voice-google.js';

let running=false;
export async function processVoiceJobs() {
  if (running) return; running=true;
  try {
    const jobs=await claimDueVoiceJobs(10);
    for (const job of jobs) {
      try {
        const p=job.payload||{};
        const result=await sendGmail(job.owner_id,{to:p.email,subject:p.subject,body:p.body});
        if(!result.id) throw new Error('Gmail returned no message ID.');
        await updateVoiceJob(job.id,{status:'succeeded',provider_message_id:result.id,last_error:null});
        if (p.session_id && p.job_type === 'confirmation_email') await patchSession(job.owner_id,p.session_id,{email_status:'sent',email_error:null});
      } catch(e) {
        const attempts=Number(job.attempts||0)+1;
        await updateVoiceJob(job.id,{status:attempts>=5?'failed':'queued',attempts,last_error:String(e.message||e).slice(0,500),due_at:new Date(Date.now()+Math.min(60,2**attempts)*60_000).toISOString()});
        if (p.session_id && p.job_type === 'confirmation_email' && attempts>=5) await patchSession(job.owner_id,p.session_id,{email_status:'failed',email_error:String(e.message||e).slice(0,500)});
      }
    }
  } catch(e) { console.error('[voice-jobs]',e.message); }
  finally { running=false; }
}
export function startVoiceJobs() {
  void processVoiceJobs();
  const timer=setInterval(()=>void processVoiceJobs(),60_000);
  timer.unref?.();
  return ()=>clearInterval(timer);
}
