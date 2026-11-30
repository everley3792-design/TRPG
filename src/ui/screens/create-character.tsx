import { useEffect, useMemo, useState } from 'preact/hooks';
import { Icon } from '../icons';
import type { AttributePresetDef } from '../../kernel/content/schema';
import { checkPointBuy, NAME_RE, POINT_BUY, pointBuyCost } from '../../kernel/core/character-rules';
import { ATTRIBUTES, modifier, type Attribute } from '../../kernel/core/d20';
import type { NewGameOptions } from '../../kernel/engine';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';
import { joinName, namePool } from '../names';

export interface CharacterChoice {
  name: string; species: string; background: string; age: number; adult: true; attributes: Record<Attribute, number>;
}

const STEPS = ['species', 'background', 'attributes', 'identity', 'review'] as const;
const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Character creation in five steps. Every rule shown here is the kernel's own (shared pure functions). */
export function CreateCharacterScreen(props: { busy: boolean; onBack: () => void; onDone: (c: CharacterChoice) => void; notice?: string }) {
  const t = useT();
  const { kernel, fail, locale } = useServices();
  const zh = locale.startsWith('zh');
  const [opts, setOpts] = useState<NewGameOptions | null>(null);
  const [step, setStep] = useState(0);
  const [species, setSpecies] = useState<string | null>(null);
  const [background, setBackground] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<Attribute, number>>({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 });
  const [given, setGiven] = useState('');
  const [family, setFamily] = useState('');
  const [rolling, setRolling] = useState(false);
  // The one free-text field in the game: a typed name wins over the suggestions.
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? (given ? joinName(given, family, zh) : '');
  const [age, setAge] = useState(19);
  const [adult, setAdult] = useState(false);

  useEffect(() => {
    kernel.api.newGameOptions().then((o) => {
      setOpts(o);
      setSpecies(o.species[0]?.id ?? null);
      setBackground(o.backgrounds[0]?.id ?? null);
      const first = o.attributePresets[0];
      if (first) setScores({ ...first.scores });
    }, fail);
  }, []);

  const sp = opts?.species.find((s) => s.id === species);
  const bg = opts?.backgrounds.find((b) => b.id === background);
  useEffect(() => { if (sp && (age < sp.min_player_age || age > sp.max_player_age)) setAge(sp.min_player_age); setGiven(''); setFamily(''); setTyped(null); }, [species]);

  const used = pointBuyCost(scores);
  const pointProblem = checkPointBuy(scores);
  const skillName = useMemo(() => (id: string) => { const s = opts?.skills.find((k) => k.id === id); return s ? t(s.name_key) : id; }, [opts]);
  const trimmed = name.trim();
  const valid = {
    species: !!sp, background: !!bg, attributes: !pointProblem,
    identity: NAME_RE.test(trimmed) && !!sp && age >= sp.min_player_age && age <= sp.max_player_age && adult,
    review: true,
  };
  const key = STEPS[step]!;
  const canNext = STEPS.slice(0, step + 1).every((s) => valid[s]);

  const bump = (a: Attribute, d: number) => {
    const next = { ...scores, [a]: scores[a] + d };
    if (next[a] < POINT_BUY.min || next[a] > POINT_BUY.max || pointBuyCost(next) > POINT_BUY.budget) return;
    setScores(next);
  };
  const applyPreset = (p: AttributePresetDef) => setScores({ ...p.scores });

  if (!opts || !sp || !bg) return <main class="screen"><p class="faint">{t('ui.common.loading')}</p></main>;
  return (
    <main class="screen create">
      <TopBar eyebrow={`${step + 1} / ${STEPS.length} · ${t(`ui.create.step.${key}`)}`} title={t('ui.create.title')} onBack={step === 0 ? props.onBack : () => setStep(step - 1)} />
      {props.notice && <p class="explainer">{props.notice}</p>}

      {key === 'species' && (
        <div class="choices" role="radiogroup">
          {opts.species.map((s) => (
            <button key={s.id} role="radio" aria-checked={species === s.id} class={`choice ${species === s.id ? 'selected' : ''}`} onClick={() => setSpecies(s.id)}>
              <span class="choice-head"><span class="choice-title">{t(s.name_key)}</span><span class="tag">{t('ui.create.lifespan', { years: s.lifespan })}</span></span>
              <span class="muted">{t(s.description_key)}</span>
              {species === s.id && <span class="prose small">{t(s.biology_key)}</span>}
            </button>
          ))}
        </div>
      )}

      {key === 'background' && (
        <div class="choices" role="radiogroup">
          {opts.backgrounds.map((b) => (
            <button key={b.id} role="radio" aria-checked={background === b.id} class={`choice ${background === b.id ? 'selected' : ''}`} onClick={() => setBackground(b.id)}>
              <span class="choice-title">{t(b.name_key)}</span>
              <span class="muted">{t(b.description_key)}</span>
              <span class="tag">{t('ui.create.trained', { skills: b.skills.map(skillName).join(t('ui.common.list_sep')) })}</span>
            </button>
          ))}
        </div>
      )}

      {key === 'attributes' && (
        <>
          <p class="eyebrow">{t('ui.create.presets')}</p>
          <div class="row wrap">
            {opts.attributePresets.map((p) => <button key={p.id} class="btn compact" onClick={() => applyPreset(p)} title={t(p.description_key)}>{t(p.name_key)}</button>)}
          </div>
          <p class={`mono ${pointProblem ? 'bad-text' : 'faint'}`}>{t('ui.create.points', { used, budget: POINT_BUY.budget })}</p>
          <ul class="list attributes">
            {ATTRIBUTES.map((a) => {
              const mod = sp.attribute_modifiers[a] ?? 0;
              const final = Math.max(1, Math.min(20, scores[a] + mod));
              return (
                <li key={a} class="attr-row">
                  <span class="attr-name">{t(`attr.${a}`)}</span>
                  <span class="stepper">
                    <button class="btn compact" aria-label={`${t(`attr.${a}`)} −`} disabled={scores[a] <= POINT_BUY.min} onClick={() => bump(a, -1)}>−</button>
                    <span class="mono">{scores[a]}</span>
                    <button class="btn compact" aria-label={`${t(`attr.${a}`)} +`} disabled={scores[a] >= POINT_BUY.max || pointBuyCost({ ...scores, [a]: scores[a] + 1 }) > POINT_BUY.budget} onClick={() => bump(a, 1)}>+</button>
                  </span>
                  <span class="mono final">{mod !== 0 && <span class="faint">{sign(mod)} → </span>}{final} <span class="faint">({sign(modifier(final))})</span></span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {key === 'identity' && (
        <div class="form">
          <div class="field">
            <span class="eyebrow">{t('ui.create.name')}</span>
            <input class={`input name-input ${rolling ? 'rolling' : ''}`} type="text" maxLength={32} autoComplete="off" enterKeyHint="done"
              value={name} placeholder={t('ui.create.name_pick')} aria-label={t('ui.create.name')}
              onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
            {trimmed && !NAME_RE.test(trimmed) && <p class="bad-text small m0">{t('ui.create.name_invalid')}</p>}
            <p class="meta m0">{t('ui.create.name_hint')}</p>
            <div class="chips wrap">{namePool(sp.id, zh).given.map((g) => <button key={g} class={`chip ${typed === null && given === g ? 'on' : ''}`} aria-pressed={typed === null && given === g} onClick={() => { setTyped(null); setGiven(g); }}>{g}</button>)}</div>
            <div class="chips wrap">{namePool(sp.id, zh).family.map((f) => <button key={f} class={`chip ${typed === null && family === f ? 'on' : ''}`} aria-pressed={typed === null && family === f} onClick={() => { setTyped(null); setFamily(family === f ? '' : f); }}>{f}</button>)}</div>
            <button class="btn compact" onClick={() => {
              const pool = namePool(sp.id, zh);
              setRolling(true);
              setTyped(null);
              let n = 0;
              const spin = () => {
                setGiven(pool.given[Math.floor(Math.random() * pool.given.length)]!);
                setFamily(pool.family[Math.floor(Math.random() * pool.family.length)]!);
                if (++n < 8) setTimeout(spin, 60); else setRolling(false);
              };
              spin();
            }}><Icon name="dice" size={18} /> {t('ui.create.name_roll')}</button>
          </div>
          <label class="field">
            <span class="eyebrow">{t('ui.create.age')}</span>
            <span class="stepper">
              <button class="btn compact" disabled={age <= sp.min_player_age} onClick={() => setAge(age - 1)}>−</button>
              <span class="mono">{age}</span>
              <button class="btn compact" disabled={age >= sp.max_player_age} onClick={() => setAge(age + 1)}>+</button>
            </span>
            <span class="faint meta">{t('ui.create.age_range', { min: sp.min_player_age, max: sp.max_player_age })}</span>
          </label>
          <label class="check">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult((e.target as HTMLInputElement).checked)} />
            <span>{t('ui.create.adult')}</span>
          </label>
          <p class="explainer">{t('ui.create.adult_note')}</p>
        </div>
      )}

      {key === 'review' && (
        <section class="panel">
          <h3>{trimmed}</h3>
          <p class="muted m0">{t(sp.name_key)} · {t(bg.name_key)} · {t('ui.sheet.age', { age })}</p>
          <dl class="kv">
            {ATTRIBUTES.map((a) => { const f = Math.max(1, Math.min(20, scores[a] + (sp.attribute_modifiers[a] ?? 0))); return <><dt>{t(`attr.${a}`)}</dt><dd class="mono">{f} ({sign(modifier(f))})</dd></>; })}
          </dl>
          <p class="tag">{t('ui.create.trained', { skills: bg.skills.map(skillName).join(t('ui.common.list_sep')) })}</p>
        </section>
      )}

      {key !== 'review'
        ? <button class="btn primary compact" disabled={!canNext} onClick={() => setStep(step + 1)}>{t('ui.create.next')}</button>
        : <button class="btn primary compact" disabled={!canNext || props.busy} onClick={() => props.onDone({ name: trimmed, species: sp.id, background: bg.id, age, adult: true, attributes: scores })}>{t('ui.create.begin')}</button>}
    </main>
  );
}
