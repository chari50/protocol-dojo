import "./route-path.css";

/**
 * 道のりの絵 (curriculum B-1): the one picture every unit follows. Four places
 * (①センサー ②制御盤 ③ゲートウェイ with its outbox ④クラウド) and three 区間 named A–C
 * so they never mix with the place numbers. 「送信」 is what happens on 区間C, not a place.
 */
export const ROUTE_POINTS = [
  { no: "①", name: "センサー" },
  { no: "②", name: "制御盤" },
  { no: "③", name: "ゲートウェイ", inner: "outbox" },
  { no: "④", name: "クラウド" },
] as const;

export const ROUTE_SEGMENTS = [
  { id: "A", from: "センサー", to: "制御盤", how: "配線" },
  { id: "B", from: "制御盤", to: "ゲートウェイ", how: "設備のプロトコル" },
  { id: "C", from: "ゲートウェイ", to: "クラウド", how: "HTTPS" },
] as const;

export type SegmentId = (typeof ROUTE_SEGMENTS)[number]["id"];

function describe(open: readonly SegmentId[], focus?: SegmentId, inner = true): string {
  const segs = ROUTE_SEGMENTS.map((s) => {
    const state = open.includes(s.id) ? "（通った）" : s.id === focus ? "（いまの区間）" : "";
    return `区間${s.id}は${s.from}から${s.to}まで、${s.how}${state}`;
  }).join("。");
  const gw = inner ? "③ゲートウェイ（中に outbox）" : "③ゲートウェイ";
  return `値の道のり。①センサー、②制御盤、${gw}、④クラウドの4地点。${segs}。`;
}

export function RoutePath({
  open = [],
  focus,
  caption = "値の道のり",
  inner = true,
}: {
  /** 区間 already passed. */
  open?: readonly SegmentId[];
  /** The 区間 this screen is about. */
  focus?: SegmentId;
  caption?: string;
  /** false hides 「outbox」 inside the gateway (6-2's 予想, whose 用語 is that word). */
  inner?: boolean;
}) {
  return (
    <figure class="rp" data-testid="route-path">
      <figcaption class="rp-cap">{caption}</figcaption>
      <div class="rp-row" role="img" aria-label={describe(open, focus, inner)}>
        {ROUTE_POINTS.map((p, i) => {
          const seg = ROUTE_SEGMENTS[i];
          const cls = seg
            ? `${open.includes(seg.id) ? " is-open" : ""}${seg.id === focus ? " is-focus" : ""}`
            : "";
          return (
            <div class="rp-cell" key={p.name}>
              <div class="rp-pt">
                <span class="rp-no">{p.no}</span>
                <span class="rp-name">{p.name}</span>
                {inner && "inner" in p ? <span class="rp-inner">{p.inner}</span> : null}
              </div>
              {seg ? (
                <div class={`rp-seg${cls}`}>
                  <span class="rp-id">{seg.id}</span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <ul class="rp-legend" aria-hidden="true">
        {ROUTE_SEGMENTS.map((s) => (
          <li
            key={s.id}
            class={
              `${open.includes(s.id) ? "is-open" : ""}${s.id === focus ? " is-focus" : ""}`.trim() ||
              undefined
            }
          >
            <b>{s.id}</b> {s.how}
          </li>
        ))}
      </ul>
    </figure>
  );
}
