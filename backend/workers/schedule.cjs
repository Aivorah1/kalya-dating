// One process per queue. Start the next batch only after the previous one exits.
const {execFile}=require('node:child_process');
const {join}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {workerIssues}=require('./config.cjs');
const intervals={scan:30,push:15,reconcile:900};

async function schedule(job,run,signal,wait=delay,report=console.log){
  if(!Object.hasOwn(intervals,job))throw Error('Unknown worker');
  let failures=0;
  while(!signal.aborted){
    try {
      await run(job,signal);
      failures=0;
    }catch{
      if(signal.aborted)return;
      failures++;
    }
    const seconds=Math.min(3600,intervals[job]*2**Math.min(failures,5));
    report(JSON.stringify({job,success:!failures,failures,nextInSeconds:seconds}));
    if(signal.aborted)return;
    try{await wait(seconds*1000,undefined,{signal});}
    catch(error){if(!signal.aborted)throw error;}
  }
}
function batch(job,signal){
  return new Promise((resolve,reject)=>{
    execFile(process.execPath,[join(__dirname,job+'.cjs')],{
      signal,timeout:job==='scan'?1900000:600000,windowsHide:true,
    },error=>error?reject(error):resolve());
  });
}
module.exports=schedule;
if(require.main===module){
  const job=process.argv[2];
  const issues=workerIssues(job,process.env);
  if(issues.length){
    console.error('Missing or invalid settings',issues.join(', '));
    process.exitCode=1;
  }else{
    const shutdown=new AbortController();
    for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>shutdown.abort());
    schedule(job,batch,shutdown.signal).catch(()=>{console.error('Worker stopped');process.exitCode=1;});
  }
}
