import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  PATH_POINTS,
  PATH_TARGET_TEXT,
  PATH_TARGETS,
  PATH_VARIANTS,
  type PathTarget,
  type PathVariant,
  pathProgress,
  pathVars,
} from "./path-variants";
import "./intro.css";

/**
 * Unit 1-1 「23.5℃がクラウドに届くまで」: the 4-point / 3-segment path drawn inside the
 * unit's own stage (the home's 開通図 is not changed here). The learner taps segments
 * A–C and the outbox inside the gateway; each tap is one sim_action.
 */

type P = DrillProps<PathVariant>;

/** Centre x of each point in the picture (viewBox 0 0 380 196). */
const X = [44, 132, 226, 334] as const;
const Y = 112;

interface PictureProps {
  value: string;
  /** Segments and outbox drawn as seen (solid, accent). */
  seen: readonly PathTarget[];
  /** The one to emphasise. */
  current?: PathTarget | null;
  /** Where the value tag sits: index of the point (0–3). */
  at: number;
}

function segClass(t: PathTarget, p: PictureProps): string {
  return `p1-seg${p.seen.includes(t) ? " seen" : ""}${p.current === t ? " now" : ""}`;
}

function pictureLabel(p: PictureProps): string {
  const where = PATH_POINTS[p.at];
  const seen = p.seen.filter((t) => t !== "outbox");
  return `建物の中の①センサー・②制御盤・③ゲートウェイ（中に outbox）と、建物の外の④クラウドが、区間A・B・Cでつながっています。${p.value}℃の値はいま${where?.no}${where?.name}にあります。${seen.length ? `見た区間: ${seen.join("・")}。` : ""}`;
}

export function PathPicture(p: PictureProps) {
  const tagX = X[p.at] ?? X[0];
  return (
    <svg class="p1-svg" viewBox="0 0 380 196" role="img" aria-label={pictureLabel(p)}>
      {/* the building (points ①–③) */}
      <rect x="4" y="34" width="272" height="156" rx="12" class="p1-bld" />
      <text x="14" y="52" class="p1-zlab">
        建物
      </text>
      <text x="292" y="52" class="p1-zlab">
        インターネット
      </text>

      {/* segments */}
      <g class={segClass("A", p)}>
        <line x1={X[0] + 20} y1={Y} x2={X[1] - 28} y2={Y} />
        <circle cx={(X[0] + X[1]) / 2 - 4} cy={Y - 22} r="10" />
        <text x={(X[0] + X[1]) / 2 - 4} y={Y - 18}>
          A
        </text>
      </g>
      <g class={segClass("B", p)}>
        <line x1={X[1] + 28} y1={Y} x2={X[2] - 40} y2={Y} />
        <circle cx={(X[1] + X[2]) / 2 - 6} cy={Y - 22} r="10" />
        <text x={(X[1] + X[2]) / 2 - 6} y={Y - 18}>
          B
        </text>
      </g>
      <g class={segClass("C", p)}>
        <path d={`M${X[2] + 40} ${Y} C ${X[2] + 62} ${Y}, ${X[3] - 48} ${Y - 20}, ${X[3] - 34} ${Y - 20}`} />
        <circle cx={X[2] + 58} cy={Y - 44} r="10" />
        <text x={X[2] + 58} y={Y - 40}>
          C
        </text>
      </g>

      {/* ① sensor */}
      <g class="p1-node">
        <rect x={X[0] - 20} y={Y - 18} width="40" height="36" rx="18" />
        <circle cx={X[0]} cy={Y} r="7" class="p1-dot" />
      </g>
      {/* ② controller panel */}
      <g class="p1-node">
        <rect x={X[1] - 28} y={Y - 30} width="56" height="60" rx="6" />
        <rect x={X[1] - 18} y={Y - 22} width="36" height="14" rx="3" class="p1-lcd" />
        <circle cx={X[1] - 10} cy={Y + 14} r="3" class="p1-dot" />
        <circle cx={X[1]} cy={Y + 14} r="3" class="p1-dot" />
      </g>
      {/* ③ gateway with the outbox inside */}
      <g class="p1-node">
        <rect x={X[2] - 40} y={Y - 30} width="80" height="60" rx="8" />
      </g>
      <g
        class={`p1-outbox${p.seen.includes("outbox") ? " seen" : ""}${p.current === "outbox" ? " now" : ""}`}
      >
        <rect x={X[2] - 30} y={Y - 4} width="60" height="26" rx="4" />
        <text x={X[2]} y={Y + 13}>
          outbox
        </text>
      </g>
      {/* ④ cloud */}
      <path
        class="p1-cloud"
        d={`M${X[3] - 32} ${Y - 10} h64 a12 12 0 0 0 0 -24 a16 16 0 0 0 -28 -10 a14 14 0 0 0 -26 8 a13 13 0 0 0 -10 26 z`}
      />

      {/* point names */}
      {PATH_POINTS.map((pt, i) => (
        <text key={pt.name} x={X[i]} y={i === 3 ? Y + 8 : Y + 50} class="p1-name">
          {pt.no}
          {pt.name}
        </text>
      ))}

      {/* where the value is now */}
      <g class="p1-tag">
        <rect x={tagX - 30} y={p.at === 3 ? Y + 18 : 8} width="60" height="22" rx="11" />
        <text x={tagX} y={p.at === 3 ? Y + 33 : 23}>
          {p.value}℃
        </text>
      </g>
    </svg>
  );
}

/** Where the value has got to, given what the learner has looked at. */
function valueAt(seen: readonly PathTarget[]): number {
  if (seen.includes("C")) return 3;
  if (seen.includes("B")) return 2;
  if (seen.includes("A")) return 1;
  return 0;
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  const prog = pathProgress(s.actions);
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  const all = [...PATH_TARGETS];
  return (
    <div class="wo-scene dr-pad p1-scene">
      <PathPicture
        value={v.value}
        seen={step === 1 ? [] : step === 3 ? prog.seen : all}
        at={step === 4 ? 3 : 0}
      />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = pathProgress(s.actions);
  const look = (t: PathTarget) => {
    // Read the latest log so two quick taps never record the same look twice in a row.
    const now = pathProgress(drillState(log.all(), unitId, PATH_VARIANTS, "").actions);
    if (now.current === t) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "look", target: t } });
  };
  return (
    <div class="wo-scene dr-pad p1-scene">
      <PathPicture value={v.value} seen={prog.seen} current={prog.current} at={valueAt(prog.seen)} />
      <fieldset class="p1-taps" aria-label="区間とoutboxを見る">
        {PATH_TARGETS.map((t) => (
          <button
            key={t}
            type="button"
            class={`p1-tap${prog.seen.includes(t) ? " seen" : ""}`}
            aria-pressed={prog.current === t}
            onClick={() => look(t)}
          >
            <span class="k">{PATH_TARGET_TEXT[t].title}</span>
            {prog.next === t && <span class="ad-focus">次</span>}
          </button>
        ))}
      </fieldset>
      <p class="p1-now" aria-live="polite" data-testid="p1-now">
        {prog.current ? (
          <>
            <b>
              {PATH_TARGET_TEXT[prog.current].title}（{PATH_TARGET_TEXT[prog.current].from}）
            </b>
            {PATH_TARGET_TEXT[prog.current].role}
          </>
        ) : (
          "ボタンを押すと、ここに役目が出ます。"
        )}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = pathProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="4つの地点">
        {PATH_POINTS.map((pt) => (
          <div key={pt.name}>
            <dt>
              {pt.no}
              {pt.name}
            </dt>
            <dd>{pt.role}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>区間の役目</span>
        <span>
          {prog.seen.length} / {PATH_TARGETS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="区間の役目">
        {PATH_TARGETS.map((t) => {
          const on = prog.seen.includes(t);
          const txt = PATH_TARGET_TEXT[t];
          return (
            <li key={t} class={`${on ? "ok" : ""}${prog.current === t ? " now" : ""}`} data-target={t}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>
                  {txt.title}（{txt.from}）
                </b>
                <span class="tx">{on ? txt.role : "絵の下のボタンを押すと、役目が出ます。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

defineDrill<PathVariant>({
  sim: "path",
  variants: PATH_VARIANTS,
  nextPreviewUnit: "1-2",
  vars: pathVars,
  Stage,
  Touch,
  touchGate: (s) =>
    pathProgress(s.actions).done
      ? { ok: true, hint: "3つの区間と outbox を見ました" }
      : { ok: false, hint: "区間A〜C と outbox を押すと次へ進めます" },
  undecidable:
    "実は、この情報で決められます。さっき見た3つの区間の役目と、ゲートウェイの中の outbox を思い出してください。",
});
