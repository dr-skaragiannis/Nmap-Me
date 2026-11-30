import { useCallback, useEffect, useRef, useState } from 'react';
import { MISSIONS, isComplete, isUnlocked, missionById } from './game/missions';
import { fresh, load, persist, type Save } from './game/progress';
import { liveVersion } from './nmap/live';
import { useLang } from './app/i18n';
import { MissionScreen } from './ui/MissionScreen';
import { Codex, Hud, MapScreen, Settings, Title } from './ui/Screens';
import * as fx from './ui/fx';
import { apiAvailable, fetchMe, pushSave, signOut, storedSession, type Session } from './game/cloud';
import { Leaderboard, SignIn } from './ui/Online';
import { MyProfile, Operators, PlayerProfile } from './ui/Profile';
import { Chat } from './ui/Chat';
import { Educator } from './ui/Educator';

type Route = { page: 'title' } | { page: 'map' } | { page: 'codex' } | { page: 'ranks' } | { page: 'op'; id: string }
  | { page: 'profile'; who?: string } | { page: 'operators' } | { page: 'chat' } | { page: 'educator' };

/** "#/", "#/map", "#/codex", "#/op/<missionId>" */
function parse(hash: string): Route {
  const [page, id] = hash.replace(/^#\/?/, '').split('/');
  if (page === 'map') return { page: 'map' };
  if (page === 'codex') return { page: 'codex' };
  if (page === 'ranks') return { page: 'ranks' };
  if (page === 'op' && id) return { page: 'op', id: decodeURIComponent(id) };
  if (page === 'profile') return { page: 'profile', who: id ? decodeURIComponent(id) : undefined };
  if (page === 'operators') return { page: 'operators' };
  if (page === 'chat') return { page: 'chat' };
  if (page === 'educator') return { page: 'educator' };
  return { page: 'title' };
}
const go = (h: string) => { location.hash = h; };

export default function App() {
  const [route, setRoute] = useState(() => parse(location.hash));
  const [save, setSave] = useState<Save>(load);
  const [liveAvail, setLiveAvail] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  // Online: the server API answered. session: signed-in player. askSignIn: show the sign-in overlay.
  const [online, setOnline] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [askSignIn, setAskSignIn] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  const { lang } = useLang();
  const shell = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = () => setRoute(parse(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { liveVersion().then(setLiveAvail); }, []);
  useEffect(() => {
    apiAvailable().then(async (ok) => {
      setOnline(ok);
      if (!ok) return;
      const s = storedSession();
      if (s) {
        try {
          const server = await fetchMe(s);
          setSession(s);
          if (server) { const merged = { ...fresh(), ...server }; persist(merged); setSave(merged); }
          return;
        } catch { signOut(); }
      }
      let offline = false;
      try { offline = localStorage.getItem('nmaplab:offline') === '1'; } catch { /* ignore */ }
      if (!offline) setAskSignIn(true);
    });
  }, []);
  useEffect(() => { fx.bindShake(shell.current); }, []);
  useEffect(() => { Object.assign(fx.settings, save.settings); }, [save.settings]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'F11') { e.preventDefault(); (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  const update = useCallback((fn: (s: Save) => void) => setSave((s) => {
    const n: Save = structuredClone(s);
    fn(n);
    persist(n);
    if (sessionRef.current) pushSave(sessionRef.current, n);
    return n;
  }), []);

  const play = () => {
    const m = MISSIONS.find((x) => isUnlocked(x, save.done) && !isComplete(x, save.done)) ?? MISSIONS[0];
    go(`#/op/${m.id}`);
  };
  const mission = route.page === 'op' ? missionById(route.id) : undefined;
  // A locked mission link (typed by hand) falls back to the map.
  const allowed = mission && isUnlocked(mission, save.done);

  return (
    <div className="shell" ref={shell}>
      <div className="scanlines" aria-hidden="true" />
      <Hud
        save={save}
        title={mission && allowed ? `OP ${String(mission.n).padStart(2, '0')}` : undefined}
        onHome={() => go('#/')}
        onMap={() => go('#/map')}
        onCodex={() => go('#/codex')}
        onRanks={() => go('#/ranks')}
        onProfile={() => go('#/profile')}
        onChat={() => go('#/chat')}
        onEducator={() => go('#/educator')}
        educator={session?.role === 'educator'}
        callsign={session?.callsign}
        online={online}
        onAccount={() => {
          if (session) { signOut(); setSession(null); const f = fresh(); persist(f); setSave(f); go('#/'); }
          setAskSignIn(true);
        }}
        liveAvail={liveAvail}
        onLive={() => update((s) => { s.settings.live = !s.settings.live; })}
        onSettings={() => setSettings(true)}
      />
      <main className="stage">
        {route.page === 'title' && <Title save={save} onPlay={play} onMap={() => go('#/map')} />}
        {route.page === 'map' && <MapScreen save={save} onLaunch={(m) => go(`#/op/${m.id}`)} />}
        {route.page === 'codex' && <Codex />}
        {route.page === 'ranks' && <Leaderboard me={session?.callsign} online={online} save={save} onProfile={(c) => go(`#/profile/${encodeURIComponent(c)}`)} />}
        {route.page === 'profile' && (route.who && route.who !== session?.callsign && online
          ? <PlayerProfile key={route.who} callsign={route.who} onBack={() => go('#/operators')} />
          : <MyProfile save={save} session={session} online={online} onOperators={() => go('#/operators')} />)}
        {route.page === 'operators' && <Operators me={session?.callsign} onOpen={(c) => go(`#/profile/${encodeURIComponent(c)}`)} />}
        {route.page === 'chat' && <Chat session={session} online={online} onSignIn={() => setAskSignIn(true)} onProfile={(c) => go(`#/profile/${encodeURIComponent(c)}`)} />}
        {route.page === 'educator' && <Educator key={`${session?.callsign}:${online}`} session={session} online={online} onSignIn={() => setAskSignIn(true)} />}
        {route.page === 'op' && (mission && allowed
          // key: a fresh screen per mission and language, so the terminal greeting matches.
          ? <MissionScreen key={`${mission.id}:${lang}`} mission={mission} save={save} update={update} live={!!liveAvail && save.settings.live} onMap={() => go('#/map')} onNext={(m) => go(`#/op/${m.id}`)} />
          : <MapScreen save={save} onLaunch={(m) => go(`#/op/${m.id}`)} />)}
      </main>
      {askSignIn && (
        <SignIn
          onDone={(s, server) => {
            setSession(s); setAskSignIn(false);
            try { localStorage.removeItem('nmaplab:offline'); } catch { /* ignore */ }
            // A new operator starts clean; a returning one gets the server copy.
            const next = server ? { ...fresh(), ...server } : fresh();
            persist(next); setSave(next);
            if (!server) pushSave(s, next);
          }}
          onOffline={() => { setAskSignIn(false); try { localStorage.setItem('nmaplab:offline', '1'); } catch { /* ignore */ } }}
        />
      )}
      {settings && <Settings save={save} update={update} callsign={session?.callsign} onClose={() => setSettings(false)} onReset={() => { const f = fresh(); persist(f); setSave(f); setSettings(false); go('#/'); }}
        onImport={(s) => { persist(s); setSave(s); if (sessionRef.current) pushSave(sessionRef.current, s); }}
        onServer={() => location.reload()} />}
    </div>
  );
}
