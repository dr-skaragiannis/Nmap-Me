// The class channel: one room on the class server, polled every few seconds.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteChat, fetchChat, localMode, sendChat, type ChatMsg, type Session } from '../game/cloud';
import { sanitizeProfile } from '../game/profile';
import { useLocale, useT } from '../app/i18n';
import { Avatar } from './Avatar';
import * as fx from './fx';

export function Chat({ session, online, onSignIn, onProfile }: { session: Session | null; online: boolean; onSignIn: () => void; onProfile: (callsign: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const last = useRef(0);
  const list = useRef<HTMLOListElement>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!online) return;
    let alive = true;
    const pull = () => fetchChat(last.current).then((m) => {
      if (!alive || !m.length) return;
      last.current = m[m.length - 1].id;
      setMsgs((old) => [...old, ...m.filter((x) => !old.some((o) => o.id === x.id))].slice(-300));
    }, (e: Error) => alive && setErr(e.message));
    pull();
    const id = setInterval(pull, localMode() ? 1500 : 4000);
    return () => { alive = false; clearInterval(id); };
  }, [online]);
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs.length]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || !text.trim()) return;
    setErr('');
    try {
      const m = await sendChat(session, text);
      last.current = Math.max(last.current, m.id);
      setMsgs((old) => [...old, m]);
      setText('');
      if (form.current) fx.stamp(form.current, 'SENT!', 'ΣΤΑΛΘΗΚΕ!');
    } catch (x) { setErr((x as Error).message); }
  };
  const remove = async (id: number) => {
    if (!session) return;
    try { await deleteChat(session, id); setMsgs((old) => old.filter((m) => m.id !== id)); } catch (x) { setErr((x as Error).message); }
  };

  if (!online) return (
    <div className="ranks"><h1>{t('Class channel', 'Κανάλι τάξης')}</h1>
      <p className="codex-sub">{t(
        'Chat needs a class server. Ask your educator for its address and enter it in Settings → Class server.',
        'Η συνομιλία χρειάζεται διακομιστή τάξης. Ζητήστε τη διεύθυνση από τον/την εκπαιδευτικό σας και γράψτε τη στις Ρυθμίσεις → Διακομιστής τάξης.',
      )}</p></div>
  );
  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="chat">
      <header className="chat-h">
        <h1>{t('Class channel', 'Κανάλι τάξης')}</h1>
        <span className="codex-sub">{t('Be kind. No real names, no answers to flags: hints only.', 'Ευγένεια. Χωρίς πραγματικά ονόματα, χωρίς απαντήσεις σημαιών: μόνο υποδείξεις.')}
          {localMode() && ` ${t('This channel is shared by everyone who signs in on this computer; a class server (Settings) connects the whole class.', 'Το κανάλι το μοιράζονται όσοι συνδέονται σε αυτόν τον υπολογιστή· ένας διακομιστής τάξης (Ρυθμίσεις) συνδέει όλη την τάξη.')}`}</span>
      </header>
      <ol className="chat-list" ref={list} aria-live="polite">
        {msgs.map((m) => {
          const av = sanitizeProfile({ avatar: m.avatar ?? undefined }).avatar;
          const mine = m.callsign === session?.callsign;
          return (
            <li key={m.id} className={`chat-msg${mine ? ' mine' : ''}${m.role === 'educator' ? ' edu' : ''}`}>
              <button className="chat-av" onClick={() => onProfile(m.callsign)} aria-label={m.callsign}><Avatar theme={av.theme} variant={av.variant} seed={m.callsign} size={40} /></button>
              <div className="chat-body">
                <div className="chat-meta"><b>{m.callsign}</b>{m.role === 'educator' && <span className="ptag edu">{t('educator', 'εκπαιδευτικός')}</span>}<time>{time(m.at)}</time>
                  {session?.role === 'educator' && <button className="link chat-del" onClick={() => remove(m.id)}>{t('remove', 'διαγραφή')}</button>}
                </div>
                <p>{m.text}</p>
              </div>
            </li>
          );
        })}
        {!msgs.length && <li className="codex-sub">{t('No messages yet. Say hello.', 'Κανένα μήνυμα ακόμη. Πείτε ένα γεια.')}</li>}
      </ol>
      {err && <div className="obj-wrong">{err}</div>}
      {session
        ? <form className="chat-form" ref={form} onSubmit={send}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t('Message the class…', 'Μήνυμα στην τάξη…')} aria-label={t('Message', 'Μήνυμα')} />
            <button className="btn hot" disabled={!text.trim()}>{t('Send', 'Αποστολή')}</button>
          </form>
        : <button className="btn hot" onClick={onSignIn}>{t('Sign in to chat', 'Συνδεθείτε για συνομιλία')}</button>}
    </div>
  );
}
