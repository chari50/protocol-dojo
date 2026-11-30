import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  type Carry,
  ROLE_CARDS,
  ROLES_VARIANTS,
  type RoleCard,
  type RolesVariant,
  rolesFeedback,
  rolesProgress,
  rolesVars,
  type Side,
} from "./roles-variants";
import "./intro.css";

/**
 * Unit 1-6 「だれが話しかけるか」: five cards, each sorted by who speaks first (the
 * gateway or the device) and what carries it (TCP or UDP); the port is shown once both
 * are right. Each pick is a sim_action `role` or `carry`.
 */

type P = DrillProps<RolesVariant>;

const CARRY_NAME: Record<Carry, string> = { tcp: "TCP", udp: "UDP" };
const sideName = (c: RoleCard, s: Side) => (s === "gw" ? "ゲートウェイ" : c.device);

/** The five cards as small tiles, with what is known so far. */
function Tiles({
  roles,
  carried,
  now,
}: {
  roles: readonly string[];
  carried: readonly string[];
  now?: string;
}) {
  return (
    <ul class="pr-tiles ro-tiles" aria-label="5つの読み方">
      {ROLE_CARDS.map((c) => {
        const r = roles.includes(c.key);
        const t = carried.includes(c.key);
        return (
          <li key={c.key} class={`${t ? "ok" : ""}${now === c.key ? " now" : ""}`} data-card={c.key}>
            <b>{c.proto}</b>
            <span class="ro-who">{r ? `先: ${sideName(c, c.first)}` : "先: ？"}</span>
            <span class="pr-proto">{t ? CARRY_NAME[c.carry] : "？"}</span>
          </li>
        );
      })}
    </ul>
  );
}

const ALL = ROLE_CARDS.map((c) => c.key);

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles roles={step === 1 ? [] : ALL} carried={step === 1 ? [] : ALL} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = rolesProgress(s.actions);
  const card = prog.current;
  const pick = (action: "role" | "carry", value: string) => {
    const now = rolesProgress(drillState(log.all(), unitId, ROLES_VARIANTS, "").actions).current;
    if (!now) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action, card: now.key, pick: value },
    });
  };
  const fb = prog.last ? rolesFeedback(prog.last) : "";
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles roles={prog.roles} carried={prog.carried} now={card?.key} />
      {card ? (
        <div class="pr-ask">
          <p class="pr-card" data-testid="ro-card">
            <b>{card.scene}</b>
            <span>{prog.phase === "role" ? "先に話しかけるのは？" : "運ぶのは？"}</span>
          </p>
          {prog.phase === "role" ? (
            <fieldset class="pr-picks" aria-label={`${card.proto}で先に話しかける側`}>
              {(["gw", "device"] as const).map((sd) => (
                <button key={sd} type="button" class="pr-pick" onClick={() => pick("role", sd)}>
                  {sideName(card, sd)}
                </button>
              ))}
            </fieldset>
          ) : (
            <fieldset class="pr-picks" aria-label={`${card.proto}を運ぶ送り方`}>
              {(["tcp", "udp"] as const).map((c) => (
                <button key={c} type="button" class="pr-pick" onClick={() => pick("carry", c)}>
                  {CARRY_NAME[c]}
                </button>
              ))}
            </fieldset>
          )}
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            5つの読み方を振り分けました。
            <small>届いたかを確かめる TCP と、確かめない UDP。この2つは、IP の上で値を運ぶ送り方です。</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="ro-fb">
        {fb}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = rolesProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        <div>
          <dt>クライアント</dt>
          <dd>先に話しかける（問い合わせる）側です。</dd>
        </div>
        <div>
          <dt>サーバー</dt>
          <dd>受け口を開けて待ち、問い合わせに答える側です。</dd>
        </div>
        <div>
          <dt>TCP</dt>
          <dd>接続を作り、届いたかを確かめながら送る送り方です。</dd>
        </div>
        <div>
          <dt>UDP</dt>
          <dd>届いたかを確かめずに送る送り方です。送り直すかは、その上の決まりとアプリが決めます。</dd>
        </div>
        <div>
          <dt>ポート番号</dt>
          <dd>1台の中の受け口の番号です。IPアドレスが住所なら、ポート番号は窓口の番号です。</dd>
        </div>
      </dl>
      <div class="wo-tried-h">
        <span>振り分けた読み方</span>
        <span data-testid="sort-count">
          {prog.carried.length} / {ROLE_CARDS.length}
        </span>
      </div>
      <ul class="nc-list" aria-label="受け口（ポート番号）">
        {ROLE_CARDS.map((c) => {
          const on = prog.carried.includes(c.key);
          return (
            <li key={c.key} class={on ? "ok" : ""} data-port={c.key}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{c.proto}</b>
                <span class="tx">{on ? `受け口: ${c.port}` : "振り分けると、受け口の番号が出ます。"}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

defineDrill<RolesVariant>({
  sim: "roles",
  variants: ROLES_VARIANTS,
  nextPreviewUnit: "1-7",
  vars: rolesVars,
  Stage,
  Touch,
  touchGate: (s) =>
    rolesProgress(s.actions).done
      ? { ok: true, hint: "5つの読み方を振り分けました" }
      : { ok: false, hint: "5つの読み方を振り分けると次へ進めます" },
});
