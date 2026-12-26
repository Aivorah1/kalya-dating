import { Banner } from '@/components/Pearl';
import Link from 'next/link';
import css from '@/components/ProfileSetup.module.css';

export default function Policies() {
  return <section className={css.card}>
    <Banner art="scales" label="KALYA / Policies"><h1>Terms and privacy</h1></Banner>
    <strong className="notice">Pilot terms · version 1 · pending legal review</strong>
    <h2>Being a member</h2><p>KALYA is for adults 18 and older. Use truthful information and respect consent. Impersonation, harassment, fraud and sharing another person’s private details are prohibited.</p>
    <h2>Your data and visibility</h2><p>We use your email, birth date, verification status, public profile and preferences to operate your account and find eligible matches. You control discovery visibility.</p>
    <h2>Messages and optional AI</h2><p>Messages are stored on our servers. Authorized reviewers may see reported evidence. Optional AI requests may send selected text to Gemini or Groq. Do not include secrets or identifying documents.</p>
    <h2>Account deletion</h2><p>Deleting your account ends access and queues removal. Restricted payment and safety records may be retained under the applicable retention policy.</p>
    <Link href="/signup">Back to registration</Link>
  </section>;
}
