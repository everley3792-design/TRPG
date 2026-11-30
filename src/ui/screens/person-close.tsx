import { useEffect, useState } from 'preact/hooks';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import { DiceCard } from '../components/dice';
import { Confirm } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

interface RomanceView {
  npc: string; open: boolean; unavailable: string | null; partner: string | null; state: string; dates: number; invited: boolean;
  next: 'courting' | 'dating' | 'partners' | null; ready: boolean; warmth: 'distant' | 'warming' | 'close' | 'ready'; coolingOff: boolean;
  boundaries: string[]; exclusive: boolean; level: 'none' | 'affectionate' | 'romantic' | 'mature'; datedToday: boolean;
}
interface Residence { id: string; name_key: string; status: string | null; starting: boolean; here: boolean; household: string[]; rent_per_week: number; owned: boolean }
type Outcome = { line: string; check?: CheckOutcome; skill?: string };

const DATE_KINDS = ['walk', 'meal', 'music', 'garden', 'stargaze', 'study'] as const;
const LEVELS = ['none', 'affectionate', 'romantic', 'mature'];
const atLeast = (v: RomanceView, l: string) => LEVELS.indexOf(v.level) >= LEVELS.indexOf(l);
const STATE_TONE: Record<string, string> = { courting: 'warn', dating: 'warn', partners: 'warn', declined: 'bad', ended: 'bad' };

/**
 * Closeness with one person: romance (only with someone open to it, and only as far as
 * the world's content setting allows), companionship on the road, and sharing a home.
 * Everything she feels is shown in words, never numbers; every step is her decision.
 */
export function PersonClose(props: { npc: string; here: boolean; awake: boolean; onChanged: () => Promise<void>; onDialogue: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [v, setV] = useState<RomanceView | null>(null);
  const [party, setParty] = useState<string[]>([]);
  const [fighter, setFighter] = useState(false);
  const [homes, setHomes] = useState<Residence[]>([]);
  const [lives, setLives] = useState(false);
  const [out, setOut] = useState<Outcome | null>(null);
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [rv, members, combat, res, hh] = await Promise.all([
      kernel.api.query<RomanceView | null>('romance.view', { npc: props.npc }),
      kernel.api.query<string[]>('party.members'),
      kernel.api.query<boolean>('party.can_fight', { npc: props.npc }),
      kernel.api.query<Residence[]>('housing.residences'),
      kernel.api.query<{ npc_id: string }[]>('housing.household'),
    ]);
    setV(rv); setParty(members); setFighter(combat); setHomes(res); setLives(hh.some((h) => h.npc_id === props.npc));
  };
  useEffect(() => { load().catch(fail); }, [props.npc]);

  const act = async (type: string, payload: Record<string, unknown>, describe: (r: never) => Outcome | null) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await kernel.api.dispatch<never>(type, { npc: props.npc, ...payload });
      if (!r.ok) notify('warn', t(r.error.message));
      else setOut(describe(r.result));
      if (await kernel.api.query('story.active')) { props.onDialogue(); return; }
      await Promise.all([load(), props.onChanged()]);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  if (!v) return null;
  const canAct = props.here && props.awake;
  const romance = v.open && !v.unavailable;
  const seeing = ['courting', 'dating', 'partners'].includes(v.state);
  const inParty = party.includes(props.npc);
  const shareable = homes.filter((h) => h.status === 'active' && !h.starting && h.here);

  return (
    <>
      {out && (
        <section class="panel" aria-live="polite">
          {out.check && <DiceCard check={out.check} skillName={t(out.skill ?? 'skill.persuasion.name')} />}
          <p class="narration result-line">{out.line}</p>
        </section>
      )}

      {v.open && (
        <section class="panel">
          <p class="eyebrow">{t('ui.romance.title')}</p>
          {v.unavailable ? (
            <p class="faint">{t(v.unavailable)}</p>
          ) : (
            <>
              <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>
                <span class={`tag ${STATE_TONE[v.state] ?? ''}`}>{t(`ui.romance.state.${v.state}`)}</span>
                {v.next && v.state !== 'declined' && <> · {t(`ui.romance.warmth.${v.warmth}`)}</>}
                {v.coolingOff && <> · {t('ui.romance.resting')}</>}
              </p>
              {v.boundaries.length > 0 && (
                <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{t('ui.romance.boundaries', { list: v.boundaries.map((b) => t(`ui.romance.boundary.${b}`)).join(t('ui.common.list_sep')) })}</p>
              )}
              {v.exclusive && seeing && <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{t('ui.romance.exclusive')}</p>}
              {v.invited && canAct && (
                <div class="panel inset">
                  <p class="narration">{t('ui.romance.invited')}</p>
                  <div class="row wrap">
                    <button class="btn primary" disabled={busy} onClick={() => act('romance.respond', { accept: true }, () => ({ line: t('ui.romance.accepted_invitation') }))}>{t('ui.romance.yes')}</button>
                    <button class="btn" disabled={busy} onClick={() => act('romance.respond', { accept: false }, () => ({ line: t('ui.romance.declined_invitation') }))}>{t('ui.romance.no_thanks')}</button>
                  </div>
                </div>
              )}
              {canAct && !['declined', 'ended'].includes(v.state) && (
                <div class="row wrap">
                  <button class="btn compact" disabled={busy} onClick={() => act('romance.flirt', {}, (r: { check: CheckOutcome; landed: boolean }) => ({ check: r.check, line: t(r.landed ? 'ui.romance.flirt_landed' : 'ui.romance.flirt_missed') }))}>{t('ui.romance.flirt')}</button>
                  {v.next && atLeast(v, v.next === 'courting' ? 'affectionate' : 'romantic') && !v.coolingOff && (
                    <button class="btn compact" disabled={busy} onClick={() => act('romance.ask', { step: v.next }, (r: { accepted: boolean; answer?: string }) => ({ line: t(r.accepted ? `ui.romance.ask_yes.${v.next}` : `ui.romance.ask_${r.answer}`) }))}>{t(`ui.romance.ask.${v.next}`)}</button>
                  )}
                </div>
              )}
              {canAct && seeing && !v.datedToday && (
                <>
                  <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{t('ui.romance.date')}</p>
                  <div class="row wrap">
                    {DATE_KINDS.map((k) => (
                      <button key={k} class="btn compact" disabled={busy} onClick={() => act('romance.date', { kind: k }, (r: { check: CheckOutcome; loved: boolean; first: boolean }) => ({ check: r.check, skill: 'skill.insight.name', line: t(r.first ? 'ui.romance.date_first' : r.loved ? 'ui.romance.date_loved' : 'ui.romance.date_done') }))}>{t(`ui.romance.date.${k}`)}</button>
                    ))}
                  </div>
                </>
              )}
              {canAct && v.state === 'partners' && atLeast(v, 'romantic') && (
                <div class="row wrap">
                  <button class="btn compact" disabled={busy} onClick={() => act('romance.together', {}, (r: { text_key: string }) => ({ line: t(r.text_key) }))}>{t(v.level === 'mature' ? 'ui.romance.together_mature' : 'ui.romance.together')}</button>
                </div>
              )}
              {seeing && <button class="btn compact danger" disabled={busy} onClick={() => setEnding(true)}>{t('ui.romance.end')}</button>}
            </>
          )}
        </section>
      )}

      {(fighter || shareable.length > 0 || lives) && (
        <section class="panel">
          <p class="eyebrow">{t('ui.party.title')}</p>
          <div class="row wrap">
            {fighter && !inParty && canAct && <button class="btn compact" disabled={busy} onClick={() => act('party.invite', {}, () => ({ line: t('ui.party.joined') }))}>{t('ui.party.invite')}</button>}
            {inParty && <button class="btn compact" disabled={busy} onClick={() => act('party.dismiss', {}, () => ({ line: t('ui.party.dismissed') }))}>{t('ui.party.dismiss')}</button>}
            {!lives && canAct && shareable.map((h) => (
              <button key={h.id} class="btn compact" disabled={busy} onClick={() => act('housing.invite_home', { residence: h.id }, () => ({ line: t('ui.home.moved_in_with') }))}>{t('ui.home.invite', { home: t(h.name_key) })}</button>
            ))}
            {!lives && canAct && shareable.filter((h) => h.rent_per_week > 0 && !h.owned).map((h) => (
              <button key={`share-${h.id}`} class="btn compact" disabled={busy} onClick={() => act('housing.share', { residence: h.id }, () => ({ line: t('ui.home.shared') }))}>{t('ui.home.share', { home: t(h.name_key) })}</button>
            ))}
            {lives && <button class="btn compact danger" disabled={busy} onClick={() => act('housing.ask_to_leave', {}, () => ({ line: t('ui.home.asked_to_leave') }))}>{t('ui.home.ask_to_leave')}</button>}
          </div>
          {inParty && <p class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{t('ui.party.with_you')}</p>}
          {lives && <p class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{t('ui.home.lives_with_you')}</p>}
        </section>
      )}

      {ending && <Confirm danger text={t('ui.romance.end_confirm')} onNo={() => setEnding(false)} onYes={() => { setEnding(false); void act('romance.end', {}, () => ({ line: t('ui.romance.ended') })); }} />}
    </>
  );
}
