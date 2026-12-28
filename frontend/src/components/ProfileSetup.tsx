'use client';
import Image from 'next/image';
import { Banner } from '@/components/Pearl';
import { Jewel } from '@/components/Pearl';
import { Portrait } from '@/components/Portrait';

import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiAuthed, supabase } from '@/lib/supabase';
import css from './ProfileSetup.module.css';

const genders = { male: 'Man', female: 'Woman', non_binary: 'Non-binary', transgender: 'Transgender', other: 'Other', prefer_not_to_say: 'Prefer not to say' };
const languages = { en: 'English', hi: 'Hindi', te: 'Telugu', ta: 'Tamil', kn: 'Kannada', ml: 'Malayalam', mr: 'Marathi', bn: 'Bengali', ur: 'Urdu' };
const goals = { long_term: 'Long-term relationship', short_term: 'Short-term dating', friendship: 'Friendship', networking: 'Networking', unsure: 'Still exploring' };
const titles = ['Verify your email', 'Confirm your age', 'Introduce yourself', 'Choose your picture', 'Who would you like to meet?', 'Privacy & community'];
const avatars = ['dawn', 'lotus', 'moon', 'hills', 'bloom', 'wave'];
type Setup = {
  profile: {
    interests: string[]; display_name: string; gender: string; bio: string; language: string; broad_region: string;
    relationship_intent: string; avatar_url: string; show_age: boolean; is_discoverable: boolean; plan: string;
    request_fields: string[];
    community_accepted_at: string | null; privacy_accepted_at: string | null;
  };
  preferences: {
    preferred_min: number | null; preferred_max: number | null; min_age: number; max_age: number; interested_in: string[]; languages: string[];
    intent:string|null;allowed_regions: string[]; age_expansion_enabled: boolean;
  };
  needsBirthDate: boolean;
  pendingPhoto: boolean;
  review: string | null;
  steps: { completed: boolean }[];
};

const requestOptions = {
  photo: 'Profile picture', age: 'Age and verification', region: 'City or region',
  bio: 'About me', intent: 'Relationship goal', languages: 'Languages', interests: 'Interests',
};

function RequestPrivacy({initial, showAge, dirty}: {initial: string[]; showAge: boolean; dirty: () => void}) {
  const [selected, setSelected] = useState(initial);
  function choose(fields: string[]) {
    setSelected(fields);
    dirty();
  }
  return <fieldset className={css.sharing}>
    <legend>Pending request privacy</legend>
    <p>Choose what people see while a request you send or receive is pending. Your display name and any introduction you send stay visible.</p>
    <div className={css.presets}>
      <button type="button" onClick={()=>choose([])} aria-pressed={!selected.length}>Name only</button>
      <button type="button" onClick={()=>choose(Object.keys(requestOptions))}
        aria-pressed={selected.length===Object.keys(requestOptions).length}>Show all</button>
    </div>
    <div className={css.grid}>
      {Object.entries(requestOptions).map(([key,label])=><label key={key}>
        <input type="checkbox" name="requestFields" value={key} checked={selected.includes(key)}
          onChange={e=>choose(e.target.checked?[...selected,key]:selected.filter(value=>value!==key))}/>
        {label}
      </label>)}
    </div>
    {!showAge&&<p>Your age stays hidden because you turned it off in Edit profile.</p>}
    <p>These choices apply to existing and new requests. Discovery and accepted chats have separate visibility rules.</p>
  </fieldset>;
}

function options(items: Record<string, string>) {
  return Object.entries(items).map(([key, label]) => <option key={key} value={key}>{label}</option>);
}

function choices(title: string, name: string, items: Record<string, string>, values: string[]) {
  return <fieldset><legend>{title}</legend><div className={css.grid}>
    {Object.entries(items).map(([key, label]) => <label key={key}>
      <input type="checkbox" name={name} value={key} defaultChecked={values.includes(key)} />{label}
    </label>)}
  </div></fieldset>;
}

async function request<T>(path: string, options?: RequestInit) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please sign in again.');
  return apiAuthed<T>('/onboarding/' + path, session.access_token, options);
}

export default function ProfileSetup({ editing = false }: { editing?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<Setup>();
  const [step, setStep] = useState(-1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState('');
  const [name, setName] = useState<string>();
  const [bio, setBio] = useState<string>();

  useEffect(() => {
    let current = true;
    request<Setup>('state').then(data => {
      if (!current) return;
      const next = data.steps.findIndex(s => !s.completed);
      if (editing && next >= 0) return router.replace('/onboarding');
      if (!editing && next < 0) return router.replace('/overview');
      setState(data);
      setStep(next);
    }).catch(e => setError(e.message));
    return () => { current = false; };
  }, [router, editing]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!dirty) return;
    function leave(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    function navigate(e: MouseEvent) {
      if ((e.target as Element).closest('a') && !confirm('Discard unsaved changes?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', leave);
    document.addEventListener('click', navigate, true);
    return () => {
      window.removeEventListener('beforeunload', leave);
      document.removeEventListener('click', navigate, true);
    };
  }, [dirty]);

  function open(index: number) {
    if (dirty && !confirm('Discard unsaved changes?')) return;
    setStep(index);
    setDirty(false);
    setError('');
    setPreview('');
    setName(undefined);
    setBio(undefined);
  }

  const first = !editing && (step === 2 || step === 3 || (step === 1 && state?.needsBirthDate));
  const last = !editing && (step === 4 || step === 5);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const skip = !editing && !form.has('avatar') && !(form.get('photo') as File | null)?.size;
    const file = form.get('photo') as File | null;
    const upload = !skip && file && file.size > 0;
    const actions = [
      null,
      ['birth-date', { dateOfBirth: form.get('dob'), terms: form.has('terms') }],
      ['profile', { displayName: form.get('name'), gender: form.get('gender'), bio: form.get('bio'),
        broadRegion: form.get('region'), language: form.get('language'), relationshipIntent: form.get('goal'),
        interests: String(form.get('interests') || '').split(',').map(x => x.trim()).filter(Boolean),
        showAge: form.has('showAge') }],
      ['avatar', { avatarUrl: skip ? '' : form.get('avatar') }],
      ['preferences', { interestedIn: form.getAll('gender'), minAge: Number(form.get('min')), maxAge: Number(form.get('max')),
        languages: form.getAll('language'), allowedRegions: String(form.get('regions') || '').split(',').map(x => x.trim()).filter(Boolean),
        intent:form.get('intent')||null,
        preferredMin: form.get('low') ? Number(form.get('low')) : null,
        preferredMax: form.get('high') ? Number(form.get('high')) : null,
        ageExpansionEnabled: form.has('expand') }],
      ['finish', { privacy: form.has('privacy'), community: form.has('community'), visible: form.has('visible'),
        requestFields: form.getAll('requestFields') }],
    ] as const;
    if (!state) return;
    setBusy(true);
    setError('');
    try {
      if (upload && file.size > 5242880) throw new Error('Choose a photo under 5 MB.');
      if (editing && step === 3 && !upload && !form.has('avatar')) throw new Error('Choose a picture.');
      const tasks = first ? (state.needsBirthDate ? [1,2,3] : [2,3]) : last ? [4,5] : [step];
      for (const index of tasks) {
        const action = actions[index];
        if (!action) continue;
        const photo = index === 3 && upload;
        if (photo) {
          const body = new FormData();
          body.append('photo', file);
          await request('photo', { method: 'POST', body });
        } else {
          await request(action[0], {method: 'PUT', body: JSON.stringify(action[1])});
        }
        if (index === 1) {
          setState(current => current && ({ ...current, needsBirthDate: false }));
          setStep(2);
          if (state.review) break;
        }
      }
      const data = await request<Setup>('state');
      setDirty(false);
      setPreview('');
      setState(data);
      const next = data.steps.findIndex(s => !s.completed);
      if (!editing && next < 0) return router.replace('/overview');
      setStep(editing ? -1 : next);
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save changes. Try again.');
    } finally { setBusy(false); }
  }

  async function refreshReview(submit: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (submit) await request('review', {method:'POST'});
      const data = await request<Setup>('state');
      const next = data.steps.findIndex(item => !item.completed);
      if (next < 0) return router.replace('/overview');
      setState(data);
      setStep(next);
    } catch {
      setError('Unable to refresh your review. Check your status before trying again.');
    } finally {
      setBusy(false);
    }
  }
  if (!state) return <section className={css.card} role="status">{error || 'Loading your profile…'}</section>;
  const p = state.profile;
  const prefs = state.preferences;
  if (step === 1 && !first && !state.review) return <section className={css.card}>
    <h1>Account unavailable</h1>
    <p role="alert">KALYA requires a valid birth date showing you are 18 or older. Contact support if your details are incorrect.</p>
  </section>;
  if (step === 1 && !first) return <section className={css.card}>
    <Jewel art="shield"/><small>PROFILE SETUP / 18+</small><h1>Adult verification</h1>
    <p>KALYA is for adults aged 18 and over. Your profile stays hidden until verification and setup are complete.</p>
    <p>Email verified. Your age check is a separate step.</p>
    <p className="notice" role="status">{state.review === 'available' ? 'Request an independent age check to continue.'
      : state.review === 'declined' ? 'Your age could not be verified. You can appeal the decision.'
      : state.review === 'appealed' ? 'Your appeal is awaiting review.'
      : 'Your request is awaiting review. Check again after the reviewer has made a decision.'}</p>
    {state.review && <p>Do not upload identity documents here.</p>}
    {['available','declined'].includes(state.review || '') && <button className={css.save} disabled={busy}
      onClick={()=>refreshReview(true)}>{state.review==='declined'?'Appeal decision':'Request age review'}</button>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} onClick={() => refreshReview(false)}>{busy?'Checking…':'Check again'}</button>
  </section>;
  if (step < 0) return <section className={css.card}>
    <Banner label="My account" art="flower"><h1>Profile</h1></Banner>
    <div className="columns"><div className="pearl identity">
    {p.avatar_url ? <Portrait className={css.portrait} alt="" src={p.avatar_url} /> : <Jewel art="flower"/>}
    <h2>{p.display_name}</h2>
    <p>{p.bio}</p>
    <p>{[p.broad_region, p.language.toUpperCase(), p.show_age ? 'Age shown' : 'Age hidden'].filter(Boolean).join(' · ')}</p>
    {state.pendingPhoto && <p role="status">Your photo is private and awaiting review.</p>}
    <button className={css.save} onClick={() => open(2)}>Edit profile</button>
    <button onClick={() => open(3)}>Change picture</button>
    </div><div className="pearl settings"><h2>Preferences</h2>
    <button onClick={() => open(4)}>Discovery preferences · {prefs.min_age}–{prefs.max_age}</button>
    <button onClick={() => open(5)}>Privacy · Discovery and requests</button>
    <Link href="/notifications">Notifications and preferences</Link>
    <Link href="/subscription">Subscription and receipts</Link>
    <Link href="/forgot-password">Reset password</Link>
    <Link href="/safety">Safety and account deletion</Link>
    <details><summary>Help &amp; safety</summary><p>Hide your profile under Privacy to pause discovery. Keep your address and contact details private. Block or report unwanted contact.</p></details></div></div>
  </section>;

  return <form className={css.card} key={first ? 'basics' : last ? 'preferences' : step} onSubmit={submit} onChange={() => setDirty(true)}>
    {editing ? <small>PROFILE SETTINGS</small> : <>
      <small>GETTING STARTED · {first ? 1 : 2} OF 2</small><progress value={first ? 1 : 2} max={2} />
    </>}
    <Jewel art={step === 0 ? 'mail' : step === 5 ? 'shield' : step === 4 ? 'hearts' : 'flower'}/>
    <h1>{first ? 'Introduce yourself' : last ? 'Your preferences and privacy' : titles[step]}</h1>
    {first && state.needsBirthDate && <>
      <label>Date of birth<input name="dob" type="date" required /></label>
      <label><input type="checkbox" name="terms" required />I am 18 or older and accept the <Link href="/policies" target="_blank">terms</Link>.</label>
    </>}
    {(first || step === 2) && <>
      <div className={css.grid}>
        <label>Display name<input required minLength={2} maxLength={40} name="name" defaultValue={state.needsBirthDate && p.display_name === 'New User' ? '' : p.display_name} onChange={e => setName(e.target.value)} /></label>
        <label>Gender<select name="gender" defaultValue={p.gender}>{options(genders)}</select></label>
        <label>Primary language<select name="language" defaultValue={p.language}>{options(languages)}</select></label>
        <label>City or region<input name="region" defaultValue={p.broad_region || ''} maxLength={80} /></label>
      </div>
      <details open={editing}><summary>More about you (optional)</summary>
      <label>Relationship goal<select name="goal" defaultValue={p.relationship_intent || 'unsure'}>{options(goals)}</select></label>
      <label>Interests (up to eight, comma separated)<input name="interests" defaultValue={p.interests.join(', ')} /></label>
      <label>About me (optional)<textarea rows={3} maxLength={500} name="bio" defaultValue={p.bio || ''} onChange={e => setBio(e.target.value)} /></label>
      </details>
      <label><input type="checkbox" name="showAge" defaultChecked={p.show_age} />Show my age on my profile</label>
      <aside><small>PREVIEW</small><h2>{name ?? p.display_name}</h2>{bio ?? p.bio}</aside>
    </>}
    {(first || step === 3) && <details open={editing}><summary>Choose a picture (optional)</summary>
      <p>Choose an illustration or upload a photo. Skipping uses the dawn illustration.</p>
      <div className={css.avatars}>{avatars.map(key => {
        const url = '/avatars/' + key + '.svg';
        return <label key={key}><input type="radio" name="avatar" value={url} defaultChecked={p.avatar_url === url} />
          <Image width={120} height={120} style={{height:'auto'}} unoptimized alt={key} src={url} /></label>;
      })}</div>
      <label>Upload a photo<input type="file" name="photo" accept="image/png,image/webp,image/jpeg"
        onChange={e => { const f = e.target.files?.[0]; setPreview(f && f.size <= 5242880 ? URL.createObjectURL(f) : ''); }} /></label>
      {preview && <Image width={180} height={180} style={{height:'auto',aspectRatio:'1'}} unoptimized className={css.portrait} alt="Crop preview" src={preview} />}
      <p>A photo takes priority over the illustration. JPEG, PNG or WebP up to 5 MB. Photos stay private pending review. Saving an illustration removes your pending photo.</p>
    </details>}
    {first && <p>You can add a photo later from Profile.</p>}
    {(last || step === 4) && <>
      {choices('Interested in', 'gender', genders, prefs.interested_in.length ? prefs.interested_in : Object.keys(genders))}
      <div className={css.grid}>
        <label>Minimum age<input type="number" required min="18" max="99" name="min" defaultValue={prefs.min_age} /></label>
        <label>Maximum age<input type="number" required min="18" max="99" name="max" defaultValue={prefs.max_age} /></label>
      </div>
      <details open={editing}><summary>More preferences (optional)</summary>
      <div className={css.grid}>
        <label>Preferred minimum (optional)<input type="number" min="18" max="99" name="low" defaultValue={prefs.preferred_min ?? ''} /></label>
        <label>Preferred maximum (optional)<input type="number" min="18" max="99" name="high" defaultValue={prefs.preferred_max ?? ''} /></label>
      </div>
      <label><input type="checkbox" name="expand" defaultChecked={prefs.age_expansion_enabled} />Expand my preferred range one year at a time within my minimum and maximum</label>
      {choices('Languages (optional)', 'language', languages, prefs.languages)}
      <label>Preferred relationship goal<select name="intent" defaultValue={prefs.intent||''}>
        <option value="">Any goal</option>{options(goals)}</select></label>
      <label>Regions (optional, comma separated)<input name="regions" defaultValue={prefs.allowed_regions.join(', ')} /></label>
      </details>
    </>}
    {(last || step === 5) && <>
      <p>We store your account, profile and matching preferences. If visible, other eligible members can see your public profile, including your region and any age you choose to show.</p>
      <label><input type="checkbox" name="privacy" required defaultChecked={!!p.privacy_accepted_at} />I accept the privacy notice.</label>
      <p>Respect boundaries. Ask for consent. No harassment, impersonation, scams or sharing private information.</p>
      <label><input type="checkbox" name="community" required defaultChecked={!!p.community_accepted_at} />I agree to the community guidelines.</label>
      <label><input type="checkbox" name="visible" defaultChecked={p.is_discoverable} />Show me in discovery</label>
      <RequestPrivacy initial={p.request_fields ?? []} showAge={p.show_age} dirty={()=>setDirty(true)}/>
    </>}
    {error && <p role="alert">{error}</p>}
    <button className={css.save} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : last ? 'Finish setup' : 'Continue'}</button>
    {editing && <button type="button" disabled={busy} onClick={() => open(-1)}>Cancel</button>}
  </form>;
}
