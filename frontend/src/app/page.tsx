import Link from 'next/link';
import Image from 'next/image';
import { HeartScene } from '@/components/HeartScene';
import { Icon } from '@/components/Icon';
import { Plans, Conversation } from '@/components/HomePreview';
import styles from './Home.module.css';

const steps = [
  ['person', 'Show a little of yourself', 'Choose a photo or avatar, add your interests and set your dating preferences.'],
  ['request', 'Make the first move', 'Explore profiles in Connect. See something you have in common? Send a request with a short introduction.'],
  ['chat', 'Start talking', 'Chat opens when the other person accepts. Keep the conversation in KALYA without sharing a phone number.'],
];
const questions = [
  ['Can I try KALYA for free?', 'Yes. You can create a profile, explore Connect, send requests and chat on Free. No payment details are needed to join.'],
  ['Who can see my profile?', 'Other members can find you in discovery when your profile is visible. You can turn off visibility in your profile settings.'],
  ['Does AI send messages for me?', 'No. You choose whether to ask for a draft, what to edit and what to send. Selected text may go to an AI provider, so keep personal details out of prompts.'],
  ['What if someone makes me uncomfortable?', 'You can block or report someone on any plan. Reporting, blocking and account deletion are free.'],
  ['Will my plan renew automatically?', 'No. Elite and Premium last 30 days. When your access ends, you return to Free. You can manage access and view invoices under Subscription.'],
];

export default function LandingPage() {
  return <div className={styles.home}>
    <section className={styles.lake} aria-labelledby="welcome">
      <div className={styles.art} aria-hidden="true">
        <Image src="/ruby/lake.webp" alt="" fill priority unoptimized />
        <span/><span/><span/><span/><span/>
      </div>
      <div className={styles.copy}>
        <span className={styles.label}>Intentional dating</span>
        <h1 id="welcome">It starts with<br/><em>a little hello.</em></h1>
        <p>Meet people who share your interests. Start a conversation when you both say yes.</p>
        <div className={styles.actions}>
          <Link className="ruby" href="/signup">Join for free <span aria-hidden>→</span></Link>
          <a href="#how">How it works <span aria-hidden>↓</span></a>
        </div>
        <small><Icon name="shield"/> Privacy first <b>·</b> Adults 18+ <b>·</b> No card needed</small>
      </div>
    </section>
    <section id="how" className={styles.tour} aria-labelledby="steps">
      <div className={styles.object}><HeartScene /></div>
      <div>
        <span className={styles.label}>How KALYA works</span>
        <h2 id="steps">From a profile to <em>a conversation.</em></h2>
        <ol>{steps.map(([art,title,text])=><li key={art}>
          <span className="jewel" aria-hidden style={{backgroundImage:'url(/ruby/'+art+'.webp)'}}/>
          <div><h3>{title}</h3><p>{text}</p></div>
        </li>)}</ol>
      </div>
    </section>
    <Conversation/>
    <Plans/>
    <section id="safety" className={styles.info}>
      <div>
        <span className="jewel" aria-hidden style={{backgroundImage:'url(/ruby/shield.webp)'}}/>
        <h2>Dating on <em>your terms.</em></h2>
        <Link href="/policies">Read our privacy and safety policies →</Link>
      </div>
      <div>{questions.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
    </section>
    <div className={styles.close}>
      <span className="jewel" aria-hidden style={{backgroundImage:'url(/ruby/mail.webp)'}}/>
      <h2>Ready to say <em>hello?</em></h2>
      <Link className="ruby" href="/signup">Create your free account →</Link>
    </div>
    <footer className={styles.foot}>
      <strong>KALYA</strong>
      <Link href="/login">Log in</Link><a href="#plans">Memberships</a><Link href="/policies">Terms and privacy</Link>
      <small>© {new Date().getFullYear()} KALYA · 18+</small>
    </footer>
  </div>;
}
