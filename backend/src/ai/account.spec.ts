import {intent} from './intents';
import {accountAnswer} from './account';

describe('Local account answers',()=>{
  it.each([
    ['Which plan am I using?', 'plan'],
    ['Am I a Premium user?', 'plan'],
    ['Am I on the free plan?', 'plan'],
    ['Am I an Elite member?', 'plan'],
    ['How many days are left in my subscription?', 'expiry'],
    ['When does it expire?', 'expiryChoice'],
    ['When will it end?', 'expiryChoice'],
    ['Am I a subscriber?', 'plan'],
    ['Am I currently Premium?', 'plan'],
    ['Do I have Premium?', 'plan'],
    ['Have I upgraded?', 'plan'],
    ['Premium or Free?', 'plan'],
    ['Is my account Premium?', 'plan'],
    ['How many days left?', 'expiry'],
    ['When is my renewal date?', 'expiry'],
    ['What is my expiry date?', 'expiry'],
    ['Is my subscription ending today?', 'expiry'],
    ['How much time is remaining?', 'expiry'],
    ['How many days do I have left on Premium?', 'expiry'],
    ['Inka enni days unnayi?', 'expiry'],
    ['Personal AI use cheyocha?', 'aiQuota'],
    ['Enni credits unnayi?', 'aiQuota'],
    ['Is Personal AI available for me?', 'aiQuota'],
    ['Do I have access to Personal AI?', 'aiQuota'],
    ['Can I generate another reply?', 'aiQuota'],
    ['Can I use Personal AI on Elite?', 'aiQuota'],
    ['Can I use Personal AI for free?', 'aiQuota'],
    ['How many days are left until our date?', 'personal'],
    ['This coupon is valid for a week. When does it expire?', 'personal'],
    ['Can I still use Personal AI?', 'aiQuota'],
    ['Can I use AI to write a bio?', 'personal'],
    ['Am I free to ask her out?', 'personal'],
    ['When does my subscription expire?', 'expiry'],
    ['How many messages can I send today?', 'messageQuota'],
    ['How many AI replies are remaining?', 'aiQuota'],
    ['Good morning, ela unnav?', 'greet'],
    ['Hi, kaise ho?', 'greet'],
    ['Help me plan a date', 'personal'],
    ['Help me write an AI reply', 'personal']
  ])('%s routes to %s',(question,kind)=>expect(intent(question).kind).toBe(kind));

  it.each(['When does it expire?', 'When will it end?', 'When does it renew?'])('resolves %s from the previous topic',q=>{
    expect(intent(q,'plan').kind).toBe('expiry');
    expect(intent(q,'expiry').kind).toBe('expiry');
    expect(intent(q,'personal').kind).toBe('expiryChoice');
  });
  it.each(['free','elite'])('explains Personal AI access on %s',async plan=>{
    const rpc=jest.fn().mockResolvedValue({data:plan});
    await expect(accountAnswer({rpc} as any,'member','aiQuota','en','Can I still use Personal AI?')).resolves.toBe('Personal AI needs Premium.');
  });
  it('includes remaining days with the plan end date',async()=>{
    const db={rpc:async()=>({data:'premium'}),from:()=>db,select:()=>db,eq:()=>db,
      maybeSingle:async()=>({data:{current_period_end:new Date(Date.now()+2.5*86400000).toISOString()}})};
    await expect(accountAnswer(db as any,'member','expiry','en','How many days are left in my subscription?')).resolves.toMatch(/^3 days left · Premium ends .* IST$/);
  });
  it('honours uncapped Premium messages without inventing a limit',async()=>{
    const rpc=jest.fn().mockResolvedValue({data:{limit:null,messagesRemaining:null}});
    await expect(accountAnswer({rpc} as any,'member','messageQuota','en')).resolves.toBe('Unlimited messages today.');
    expect(rpc).toHaveBeenCalledWith('message_quota',{actor:'member'});
  });
  it('reports zero separately from an outage',async()=>{
    const rpc=jest.fn().mockResolvedValueOnce({data:{limit:30,messagesRemaining:0}}).mockResolvedValueOnce({error:true});
    await expect(accountAnswer({rpc} as any,'member','messageQuota','en')).resolves.toBe('0 messages left today.');
    await expect(accountAnswer({rpc} as any,'member','messageQuota','en')).rejects.toThrow();
  });
});
