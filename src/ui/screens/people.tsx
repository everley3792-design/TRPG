import { useEffect, useState } from 'preact/hooks';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import type { InventoryView } from '../../kernel/modules/inventory/inventory.module';
import { DiceCard } from '../components/dice';
import { Confirm, TopBar } from '../components';
import { useT, type Translate } from '../i18n';
import { useServices } from '../kernel-context';
import { PersonClose } from './person-close';

interface Person {
  id: string; known: boolean; name_key: string | null; epithet_key: string; description_key: string;
  here: boolean; awake: boolean; location: string | null; attitude: string; stage: string; familiarity: number;
  likes: string[]; dislikes: string[]; giftLikes: string[]; giftDislikes: string[];
  ties: { other: string; type: string }[];
  journal: { text_key: string; params: Record<string, string | number>; at: number; valence: number }[];
  giftsToday: number;
}
interface KnownPerson { id: string; name_key: string; epithet_key: string; attitude: string; stage: string; here: boolean }
interface SocialResult { action: string; attitude: string; check?: CheckOutcome; reaction?: string; learned?: string | null; landed?: boolean; diminished?: boolean; heardOf?: string | null }

const ATTITUDE_TONE: Record<string, string> = { hostile: 'bad', cold: 'bad', wary: 'warn', fond: 'warn', friendly: 'warn' };

/** Turn memory params that name content (npc, topic, item) into words. */
function memoryText(t: Translate, nameOf: (id: string) => string, m: Person['journal'][number]): string {
  const params: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(m.params)) params[k] = typeof v === 'string' && /^(npc|topic|item)\./.test(v) ? nameOf(v) : v;
  return t(m.text_key, params);
}

/** Everyone the player has been introduced to. */
export function PeopleScreen(props: { onBack: () => void; onPerson: (id: string) => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [people, setPeople] = useState<KnownPerson[] | null>(null);
  useEffect(() => { kernel.api.query<KnownPerson[]>('social.people').then(setPeople).catch(fail); }, []);
  return (
    <main class="screen">
      <TopBar title={t('ui.people.known_title')} onBack={props.onBack} />
      {people && people.length === 0 && <p class="faint">{t('ui.people.known_none')}</p>}
      <ul class="list">
        {people?.map((p) => (
          <li key={p.id}>
            <button class="btn" onClick={() => props.onPerson(p.id)}>
              <span>{t(p.name_key)} <span class="faint">· {t(p.epithet_key)}</span></span>
              <span class={`tag ${ATTITUDE_TONE[p.attitude] ?? ''}`}>{t(`social.attitude.${p.attitude}`)}{p.here ? ` · ${t('ui.people.here')}` : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

/** One person: what you know of them, how they seem to regard you, and what you can say or give. */
export function PersonScreen(props: { npc: string; onBack: () => void; onDialogue: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [p, setP] = useState<Person | null>(null);
  const [topics, setTopics] = useState<{ id: string; name_key: string }[]>([]);
  const [inv, setInv] = useState<InventoryView | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SocialResult | null>(null);
  const [rude, setRude] = useState(false);
  const [offers, setOffers] = useState<{ dialogue: string; label_key: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [person, inventory, o] = await Promise.all([kernel.api.query<Person | null>('social.person', { npc: props.npc }), kernel.api.query<InventoryView>('inventory.of'), kernel.api.query<{ dialogue: string; label_key: string }[]>('story.offers', { npc: props.npc })]);
    setP(person); setInv(inventory); setOffers(o);
  };
  const talk = async (dialogue: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const out = await kernel.api.dispatch('story.start', { dialogue });
      if (!out.ok) { notify('warn', t(out.error.message)); await load(); } else props.onDialogue();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  // Names for journal entries: people the player knows, topics and items (reloaded after each action: an introduction adds one).
  const loadNames = () => Promise.all([kernel.api.query<KnownPerson[]>('social.people'), kernel.api.query<{ id: string; name_key: string }[]>('social.topics'), kernel.api.query<{ id: string; name_key: string }[]>('inventory.item_names')])
    .then(([pp, tt, ii]) => { setTopics(tt); setNames(Object.fromEntries([...pp.map((x) => [x.id, x.name_key]), ...tt.map((x) => [x.id, x.name_key]), ...ii.map((x) => [x.id, x.name_key])])); });
  useEffect(() => { load().catch(fail); loadNames().catch(fail); }, [props.npc]);
  const nameOf = (id: string) => (names[id] ? t(names[id]!) : t('ui.people.someone'));

  const act = async (type: string, payload: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      const out = await kernel.api.dispatch<SocialResult>(type, { npc: props.npc, ...payload });
      if (!out.ok) notify('warn', t(out.error.message)); else setResult(out.result);
      if (await kernel.api.query('story.active')) { props.onDialogue(); return; } // the action's time let a scene begin
      await Promise.all([load(), loadNames()]);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  if (!p) return <main class="screen"><TopBar onBack={props.onBack} /></main>;
  const title = p.name_key ? t(p.name_key) : t(p.epithet_key);
  const canTalk = p.here && p.awake;
  const equipped = new Set(Object.values(inv?.equipment ?? {}).map((i) => i.id));
  const giftable = inv?.items.filter(({ item }) => !equipped.has(item.id) && !item.bound) ?? [];
  return (
    <main class="screen">
      <TopBar eyebrow={p.name_key ? t(p.epithet_key) : undefined} title={title} onBack={props.onBack} />
      <p class="prose muted">{t(p.description_key)}</p>
      <p class={`tag ${ATTITUDE_TONE[p.attitude] ?? ''}`}>{t(`social.attitude.${p.attitude}`)} · {t(`social.stage.${p.stage}`)}</p>
      {!p.here && <p class="faint">{t('ui.people.not_here')}</p>}
      {p.here && !p.awake && <p class="faint">{t('social.asleep')}</p>}

      {result && (
        <section class="panel" aria-live="polite">
          {result.check && <DiceCard check={result.check} skillName={t('skill.persuasion.name')} />}
          <p class="narration result-line">{t(resultKey(result))}</p>
          {result.learned && <p class="narration result-line">{t(`ui.people.learned_${result.learned}`)}</p>}
          {result.heardOf && <p class="narration result-line">{t(`ui.people.heard_${result.heardOf}`)}</p>}
          {result.diminished && <p class="faint">{t('ui.people.diminished')}</p>}
        </section>
      )}

      {canTalk && offers.length > 0 && (
        <section class="panel">
          <p class="eyebrow">{t('ui.people.conversations')}</p>
          <div class="menu">
            {offers.map((o) => <button key={o.dialogue} class="btn primary" disabled={busy} onClick={() => talk(o.dialogue)}>{t(o.label_key)}</button>)}
          </div>
        </section>
      )}

      {canTalk && (
        <section class="panel">
          <p class="eyebrow">{t('ui.people.actions')}</p>
          {!p.known ? (
            <div class="menu"><button class="btn primary" disabled={busy} onClick={() => act('social.introduce', {})}>{t('ui.people.introduce')}<span class="hint">{t('ui.people.minutes', { minutes: 5 })}</span></button></div>
          ) : (
            <>
              <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{t('ui.people.talk_about')}</p>
              <div class="row wrap">
                {topics.map((tp) => (
                  <button key={tp.id} class="btn compact" disabled={busy} onClick={() => act('social.chat', { topic: tp.id })}>
                    {t(tp.name_key)}{p.likes.includes(tp.id) ? ' ♥' : p.dislikes.includes(tp.id) ? ' ✕' : ''}
                  </button>
                ))}
              </div>
              <div class="row wrap">
                <button class="btn compact" disabled={busy} onClick={() => act('social.compliment', {})}>{t('ui.people.compliment')}</button>
                <button class="btn compact danger" disabled={busy} onClick={() => setRude(true)}>{t('ui.people.rude')}</button>
              </div>
              {giftable.length > 0 && p.giftsToday < 2 && (
                <>
                  <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{t('ui.people.give')}</p>
                  <div class="row wrap">
                    {giftable.map(({ item }) => (
                      <button key={item.id} class="btn compact" disabled={busy} onClick={() => act('social.gift', { item: item.id })}>
                        {t(item.name_key)}{p.giftLikes.includes(item.id) ? ' ♥' : p.giftDislikes.includes(item.id) ? ' ✕' : ''}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}

      {p.known && <PersonClose npc={props.npc} here={p.here} awake={p.awake} onChanged={load} onDialogue={props.onDialogue} />}

      {p.known && (p.likes.length > 0 || p.dislikes.length > 0 || p.giftLikes.length > 0) && (
        <section class="panel">
          <p class="eyebrow">{t('ui.people.what_you_know')}</p>
          <dl class="kv">
            {p.likes.length > 0 && <><dt>{t('ui.people.likes')}</dt><dd>{p.likes.map((x) => nameOf(x)).join(t('ui.common.list_sep'))}</dd></>}
            {p.dislikes.length > 0 && <><dt>{t('ui.people.dislikes')}</dt><dd>{p.dislikes.map((x) => nameOf(x)).join(t('ui.common.list_sep'))}</dd></>}
            {p.giftLikes.length > 0 && <><dt>{t('ui.people.gift_likes')}</dt><dd>{p.giftLikes.map((x) => nameOf(x)).join(t('ui.common.list_sep'))}</dd></>}
          </dl>
        </section>
      )}

      {p.ties.length > 0 && (
        <section class="panel">
          <p class="eyebrow">{t('ui.people.ties')}</p>
          <ul class="list">{p.ties.map((x) => <li key={x.other + x.type}>{nameOf(x.other)} <span class="faint">· {t(`social.tie.${x.type}`)}</span></li>)}</ul>
        </section>
      )}

      {p.journal.length > 0 && (
        <section class="panel">
          <p class="eyebrow">{t('ui.people.journal')}</p>
          <ul class="list">{p.journal.map((m) => <li key={m.at + m.text_key} class="muted" style={{ fontSize: 'var(--fs-sm)' }}>{memoryText(t, nameOf, m)}</li>)}</ul>
        </section>
      )}

      {rude && <Confirm danger text={t('ui.people.rude_confirm')} onNo={() => setRude(false)} onYes={() => { setRude(false); void act('social.rude', {}); }} />}
    </main>
  );
}

function resultKey(r: SocialResult): string {
  switch (r.action) {
    case 'introduce': return `social.result.introduce.${r.attitude === 'unknown' ? 'neutral' : r.attitude}`;
    case 'chat': return `social.result.chat.${r.reaction ?? 'neutral'}`;
    case 'compliment': return r.landed ? 'social.result.compliment.landed' : 'social.result.compliment.missed';
    case 'gift': return `social.result.gift.${r.reaction ?? 'accepted'}`;
    default: return 'social.result.rude';
  }
}
