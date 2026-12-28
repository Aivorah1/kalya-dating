'use client';

import {useState} from 'react';
import type {RequestProfile as Person} from '@/hooks/useRequests';
import {Portrait} from './Portrait';
import {useModalDialog} from './useModalDialog';
import css from './RequestProfile.module.css';

const intents: Record<string,string> = {
  long_term:'Long-term relationship', short_term:'Short-term relationship',
  friendship:'Friendship', networking:'Networking', unsure:'Still figuring it out',
};

function languageName(code:string) {
  try { return new Intl.DisplayNames(['en'],{type:'language'}).of(code) || code; }
  catch { return code; }
}

type Props = {
  person: Person;
  date: string;
  accept?: () => void;
  busy: boolean;
};

function ProfileDialog({person,accept,busy,close}:Omit<Props,'date'> & {close:()=>void}) {
  const dialog=useModalDialog();
  return <dialog ref={dialog} className={css.profile} aria-labelledby="request-profile-name"
    onCancel={event=>{event.preventDefault();close();}}
    onClick={event=>{if(event.target===dialog.current) close();}}>
    <div className={css.body}>
      <button type="button" className={css.close} aria-label="Close profile" onClick={close}>×</button>
      {person.available && person.avatar_url &&
        <Portrait src={person.avatar_url} alt={person.display_name} width={640} height={640} className={css.photo}/>}
      <div className={css.info}>
        <h2 id="request-profile-name">{person.display_name}{person.age!=null && ', '+person.age}</h2>
        {!person.available?<p>This profile is currently hidden.</p>:<>
          <p>{[person.broad_region,person.is_age_verified?'Age verified':''].filter(Boolean).join(' · ')}</p>
          {person.limited&&<p>This member keeps some details private while requests are pending.</p>}
          {person.bio&&<div><h3>About me</h3><p className={css.bio}>{person.bio}</p></div>}
          {person.relationship_intent&&<div><h3>Looking for</h3><p>{intents[person.relationship_intent] || person.relationship_intent}</p></div>}
          {!!person.languages?.length&&<div><h3>Languages</h3><p>{person.languages.map(languageName).join(', ')}</p></div>}
          {!!person.interests?.length&&<div><h3>Interests</h3><div className={css.interests}>
            {person.interests.map(interest=><span key={interest}>{interest}</span>)}
          </div></div>}
        </>}
      </div>
      <footer>
        <button type="button" onClick={close}>Back to requests</button>
        {accept&&person.available&&<button type="button" className={css.accept} disabled={busy}
          onClick={()=>{close();accept();}}>Accept request</button>}
      </footer>
    </div>
  </dialog>;
}

export function RequestProfile({person,date,accept,busy}:Props){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className={css.trigger} aria-haspopup="dialog"
      aria-label={'View profile of '+person.display_name} onClick={()=>setOpen(true)}>
      <span className={css.avatar} aria-hidden>{person.avatar_url?
        <Portrait src={person.avatar_url} width={112} height={112} alt=""/>:
        person.display_name.slice(0,1).toUpperCase()}</span>
      <span className={css.details}>
        <strong>{person.display_name}</strong>
        <span>{[person.broad_region,date].filter(Boolean).join(' · ')}</span>
      </span>
      <span className={css.view}>View profile ›</span>
    </button>
    {open&&<ProfileDialog person={person} busy={busy} accept={accept} close={()=>setOpen(false)}/>}
  </>;
}
