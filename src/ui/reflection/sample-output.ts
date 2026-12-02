import {
  aggregate,
  applyScale,
  BIP_SUBNETS,
  COUNTER32_MAX,
  clockAt,
  combineWords,
  deliveryRun,
  distinctHosts,
  encodeWords,
  engineeringValue,
  formatGap,
  formatReading,
  getWord,
  hex16,
  hexBytesToNumber,
  hiddenFailures,
  hourReads,
  instantOf,
  int16Register,
  ipv4Network,
  MAX_READ_REGISTERS,
  missingFields,
  modbusWireAddress,
  nodesByDisplayName,
  outboxBacklog,
  pointRowProblem,
  polling,
  rangeCount,
  rawDelta,
  rawForScale,
  readDocAddress,
  readFunctionCode,
  readQuality,
  registersCovered,
  rejectedPile,
  requestsFor,
  savedMean,
  scaledInt,
  secondsToNextAsk,
  sentValue,
  seriesCount,
  stateText,
  steadyEnergy,
  swappedReading,
  targetedWhoIsReaches,
  tsGapSeconds,
  UA_TREE,
  UPS1_AGENT,
  valueAt,
  valuesInWindow,
  whoIs,
} from "../../engine";
import { shareOf } from "../../engine/aggkind";
import {
  giveUpAt as informGiveUpAt,
  lastSendAt as informLastSendAt,
  maxSends as informMaxSends,
} from "../../engine/inform";
import { worstSilence } from "../../engine/resub";
import { seriesAfter } from "../../engine/serieskeys";
import { DEVICE_MAP as VERIFY_MAP } from "../unit/views/verify-variants";
import { DEVICES as WHOIS_DEVICES, SUBNET as WHOIS_SUBNET } from "../unit/views/whois-variants";

/** 5-1's run of reads (the true values, one a minute): the line is cut from the 5th read. */
const Q_VALUES = [7.2, 7.3, 7.3, 7.4, 7.5, 7.5, 7.6, 7.6];

/**
 * The longer AI answer used to practise 「自分のAI出力の点検」 when the learner has
 * nothing of their own to paste. Each statement belongs to a unit; only statements of
 * units the learner has completed are shown, so every mistake is one they have met.
 * Every number comes from src/engine.
 */
/**
 * 7-4's statement: the need (count the days over RETAIN_LIMIT, half a year later) is written in
 * the statement itself, since SAMPLE_QUESTION only asks how to send the value (PR #47 review).
 * RETAIN_HOUR is an hour with a short peak over the limit whose mean stays under it.
 */
export const RETAIN_LIMIT = 28;
export const RETAIN_HOUR = [26.0, 26.0, 29.0, 29.0, 26.0, 26.0] as const;

export interface SampleStatement {
  id: string;
  /** The unit whose concept the statement is about (null: always shown). */
  unit: string | null;
  text: string;
  wrong: boolean;
  /** Why it is wrong, or why it is right: one sentence. */
  why: string;
  /** The correct instruction (==marks== highlight), for a wrong statement. */
  fix?: string;
}

export const SAMPLE_QUESTION = "AHU-1 の還気温度をクラウドに送るゲートウェイを作りたい。手順を教えて。";

const TEMP = 23.5;
const REGS = encodeWords(TEMP, "ABCD");
const REGS_TEXT = `${hex16(REGS[0])} ${hex16(REGS[1])}`;
const CDAB = formatReading(combineWords(REGS, "CDAB"));
const ABCD = formatReading(combineWords(REGS, "ABCD"));
const DOC = 40101;
const WIRE = modbusWireAddress(DOC).offset;
const fc = (n: number) => String(n).padStart(2, "0");
const SUBNET_NET = "192.0.2.0/26";
const SUBNET_FAR = "192.0.2.200";
const ONLY_VALUE_MISSING = missingFields(["value"]).join("・");
/** 3-5: AHU-8's 給気温度, one address after the list's 11. */
const AHU8_NEIGHBOUR = valueAt(VERIFY_MAP, 12);
/** 3-6: devices that answer a Who-Is without a range on the unit's subnet. */
const WHOIS_ALL = whoIs(WHOIS_DEVICES, WHOIS_SUBNET, null).replies.length;
/** 3-7: points of the unit's OPC UA server whose DisplayName is 還気温度. */
const UA_SAME_DISPLAY = nodesByDisplayName(UA_TREE, "還気温度", "ja").length;

/** A 20-second peak between two reads 60 seconds apart (recomputed in the tests). */
export const SAMPLE_POLL = {
  signal: { seed: 1, duration: 300, base: TEMP, wobble: 0, peak: { start: 130, length: 20, rise: 2 } },
  interval: 60,
  firstRead: 0,
} as const;
export const SAMPLE_POLL_SEEN = polling(SAMPLE_POLL).peakSeen;

export const SAMPLE_STATEMENTS: readonly SampleStatement[] = [
  {
    id: "s-netcheck",
    unit: "1-9",
    text: "まず、現場のネット全体に問い合わせを送って、つながっている機器を探します。",
    wrong: true,
    why: "許可を取る前に全体へ問い合わせると、現場の機器や回線に負担をかけることがあります。",
    fix: "==管理者の許可を取り==、読む機器と番地の一覧を==先に確かめて==から、決めた機器だけに問い合わせます。",
  },
  {
    id: "s-address",
    unit: "1-7",
    text: `Modbus の資料にある保持レジスタ ${DOC} は、通信ではアドレス ${WIRE} として要求します。`,
    wrong: false,
    why: `資料の番号は1から数え、通信では0から数えるので、${DOC} は ${WIRE} になります。`,
  },
  {
    id: "s-bacnet-device",
    unit: "1-7",
    text: "BACnet の点は、オブジェクトの種別と番号（analog-input 3）を指定すれば、どの機器の点かも決まります。",
    wrong: true,
    why: "analog-input 3 は、どの機器の中にもありえます。どの機器かは、デバイスインスタンスで決めます。",
    fix: "BACnet は ==デバイスインスタンス（機器の番号）== と ==オブジェクトの種別と番号== の組で1点を指します。",
  },
  {
    id: "s-wordorder",
    unit: "4-4",
    text: `届いた2つのレジスタ ${REGS_TEXT} は、CDAB の順につなぐと ${TEMP}℃ になります。`,
    wrong: true,
    why: `CDAB の順では ${CDAB}℃ になります。${ABCD}℃ になるのは ABCD の順です。`,
    fix: `ワード順は==現場の温度計の値と照らして==決めます。この機器は ==ABCD== の順です。`,
  },
  {
    id: "s-polling",
    unit: "2-1",
    text: `${SAMPLE_POLL.interval}秒ごとに読めば、温度の変化はすべて記録に残ります。`,
    wrong: true,
    why: `${SAMPLE_POLL.signal.peak.length}秒だけ続いた温度の山は、読む時刻の間に入ると記録に残りません。`,
    fix: "読む間隔は==値が変わる速さと機器の負荷から決め==、間隔より短い変化は==見えないことを書いておきます==。",
  },
  {
    id: "s-cov",
    unit: "2-2",
    text: "COV で通知を受ければ、どんなに小さな変化も1つも取りこぼしません。",
    wrong: true,
    why: "COV は決めた幅より小さい変化を通知しません。購読の期限が切れると、通知そのものが止まります。",
    fix: "COV は==通知の幅と購読の期限を確かめ==、==ときどき読み直して==値を確かめます。",
  },
  {
    id: "s-trap",
    unit: "2-3",
    text: "警報は Trap で必ず届くので、状態を読み直す必要はありません。",
    wrong: true,
    why: "Trap は届いたかどうかを確かめない送り方で、途中で消えることがあります。",
    fix: "Trap を受けても、==決めた間隔で状態を読み直し==、届かなかった通知に気づけるようにします。",
  },
  {
    id: "s-payload",
    unit: "1-8",
    text: `クラウドへは {"value": ${TEMP}} だけ送れば足ります。`,
    wrong: true,
    why: `値だけでは、${ONLY_VALUE_MISSING} が分かりません。`,
    fix: "送るデータには==どの点か（point_id）・単位・ゲートウェイが読んだ時刻（gateway_ts）==を値と一緒に入れます。",
  },
  {
    id: "s-path",
    unit: "1-1",
    text: "インターネットが切れている間に送れなかった値は捨て、つながってから新しい値だけを送ります。",
    wrong: true,
    why: "捨てた値はあとから送り直せず、切れていた間の値がクラウドのグラフから抜けます。",
    fix: "送れなかった値は==ゲートウェイの outbox== にためて、つながったら==ためた順に送ります==。",
  },
  {
    id: "s-protocols",
    unit: "1-2",
    text: "中央監視の画面に出ている機器は、どれもゲートウェイから BACnet で直接読めます。",
    wrong: true,
    why: "中央監視は、メーカーの変換器を通して、ほかのプロトコルの機器も集めて見せていることがあります。",
    fix: "==機器ごとのプロトコル==を資料で確かめ、メーカー独自の盤は==メーカーの変換器==を通して読みます。",
  },
  {
    id: "s-hex",
    unit: "1-3",
    text: `資料の16進数 00 FF は、10進数で ${hexBytesToNumber("FF 00")} です。`,
    wrong: true,
    why: `${hexBytesToNumber("FF 00")} になるのは FF 00 のときです。00 FF は前のバイトが 0 です。`,
    fix: `00 FF は ==前のバイト×256＋後ろのバイト== で、10進数の ==${hexBytesToNumber("00 FF")}== です。`,
  },
  {
    id: "s-register",
    unit: "1-4",
    text: "還気温度のレジスタ表に「倍率 ×0.1」とありますが、読んだ整数をそのまま温度として送ります。",
    wrong: true,
    why: `レジスタに入っているのは整数の ${rawForScale(TEMP, 0.1)} で、×0.1 を掛けてはじめて ${applyScale(rawForScale(TEMP, 0.1), 0.1)}℃ になります。`,
    fix: "レジスタ表の ==型と倍率== を点ごとに確かめ、読んだ整数に ==×0.1 を掛けて== から送ります。",
  },
  {
    id: "s-subnet",
    unit: "1-5",
    text: `ゲートウェイを ${SUBNET_NET} に置けば、放送で ${SUBNET_FAR} の機器も見つけられます。`,
    wrong: true,
    why: `${SUBNET_FAR} は ${ipv4Network(`${SUBNET_FAR}/26`)} に入り、${SUBNET_NET} の放送は届きません。`,
    fix: "放送が届くのは ==同じサブネットの機器== です。==/ のあとの数から範囲を計算して== 確かめます。",
  },
  {
    id: "s-udp",
    unit: "1-6",
    text: "UPS は SNMP（UDP）で読むので、返事が来なかった値は送り直さずにあきらめます。",
    wrong: true,
    why: "UDP 自体は送り直しませんが、返事が来なければ、Get を送ったゲートウェイのアプリが送り直せます。",
    fix: "返事が来ないときは ==ゲートウェイのアプリが決めた回数だけ Get を送り直し==、それでも来なければ ==読めなかったと記録== します。",
  },
  {
    id: "s-mbtable",
    unit: "3-2",
    text: `還気温度はレジスタ表で入力レジスタなので、機能コード ${fc(readFunctionCode("holding_register"))} で読みます。`,
    wrong: true,
    why: `機能コード ${fc(readFunctionCode("holding_register"))} は保持レジスタを読みます。入力レジスタを読むのは ${fc(readFunctionCode("input_register"))} です。`,
    fix: `入力レジスタは ==機能コード ${fc(readFunctionCode("input_register"))}（Read Input Registers）== で読みます。`,
  },
  {
    id: "s-mbaddress",
    unit: "3-3",
    text: `資料の「${DOC}」は、要求でもアドレス ${DOC} として読みます。`,
    wrong: true,
    why: `表の中の番号は1から、要求のアドレスは0から数えます。${DOC} は保持レジスタの ${readDocAddress(String(DOC), "5digit").number}番で、アドレスは ${WIRE} です。`,
    fix: `資料が ${DOC} の形なら、要求には ==アドレス ${WIRE}== を書きます。資料の==書き方を先に確かめ==ます。`,
  },
  {
    id: "s-pointrow",
    unit: "3-1",
    text: "points.csv の address 列は空にしておき、point_name の名前からゲートウェイに点を探させます。",
    wrong: true,
    why: `ゲートウェイは機器と、種別・アドレスの組で点を読みます。この製品は address が空の Modbus の行を「${pointRowProblem({ protocol: "modbus", modbus_device: "PM-31", register_kind: "input_register" })}」として読み込みません。`,
    fix: "ポイントリストの==アドレスを address 列に書き==ます。point_name は人が読むための名前です。",
  },
  {
    id: "s-serial",
    unit: "3-4",
    text: "変換器の先の2台目の電力量計も同じ IP アドレスで指せるので、ユニットIDは1台目と同じ 1 にします。",
    wrong: true,
    why: `同じ変換器の先では、宛先は ${distinctHosts(["192.0.2.50", "192.0.2.50"])} 通りで、どの機器かはユニットIDで決まります。1 のままだと1台目が答えます。`,
    fix: "ユニットIDは==機器ごとの局番==に合わせます。",
  },
  {
    id: "s-incident",
    unit: "8-1",
    text: "書き込みはしないので、還気温度は1秒ごとに読んで、細かい変化まで残します。",
    wrong: true,
    why: "読むだけでも、問い合わせが増えると制御盤の手がふさがり、中央監視への返事が遅れることがあります。",
    fix: "読む間隔と点数は ==管理者・監視メーカーと相談して== 決め、==制御盤が答えるのに使う時間を見積もって== から変えます。",
  },
  {
    id: "s-write",
    unit: "8-3",
    text: "温度のレジスタは、機能コード 23（Read/Write Multiple registers）で読み出します。",
    wrong: true,
    why: "機能コード 23 は、読み出しの前に、指定したレジスタへ書き込みます。",
    fix: "保持レジスタは ==機能コード 03==、入力レジスタは ==機能コード 04== で読みます。",
  },
  {
    id: "s-audit-scale",
    unit: "8-7",
    text: "資料に ×0.01 とある力率は、points.csv の scale 列を 100 にします。",
    wrong: true,
    why: `scale 列は読んだ数に掛ける数です。100 にすると、読んだ数 98 を ${applyScale(98, 100)} で送ります。`,
    fix: `scale 列には、資料の倍率と同じ ==0.01== を書きます（読んだ数 98 は ==${applyScale(98, 0.01)}==）。`,
  },
  {
    id: "s-quality",
    unit: "5-1",
    text: "読めなかった回は、グラフが途切れないように前回の値を入れて送ります。",
    wrong: true,
    why: `前回の値で埋めると、読めなかった回（例では ${hiddenFailures(Q_VALUES, 4, "comm", "fill")} 回）が正常な値に見え、通信が切れていたことがクラウドから分かりません。`,
    fix: "読めなかった回は ==value を null== にし、==quality を comm_error== にして送ります。",
  },
  {
    id: "s-timestamps",
    unit: "5-2",
    text: `回線が戻ってから届いた値は、クラウドが受けた時刻（例では読んだ時刻の ${formatGap(tsGapSeconds("2026-11-30T10:05:00+09:00", "2026-11-30T11:05:02+09:00"))} あと）を値の時刻にします。`,
    wrong: true,
    why: "受けた時刻は outbox で待った分だけ遅れ、1時間前の値が今の値としてグラフに並びます。",
    fix: "値の時刻には ==gateway_ts（読んだ時刻）か source_ts== を使い、受けた時刻は ==received_ts として別に残します==。",
  },
  {
    id: "s-diag",
    unit: "5-5",
    text: "電力量計から値が来ないときは、まずポーリングの間隔を短くして様子を見ます。",
    wrong: true,
    why: "間隔を短くしても、ping が通らない・502 番に断られる・ユニットIDが違う、といった原因は残り、問い合わせだけが増えます。",
    fix: "設定を変える前に、==ping → 502 番 → ユニットID → 返事の中身（例外）== の順に確かめ、止まっている段を見つけます。",
  },
  {
    id: "s-https",
    unit: "6-1",
    text: "クラウドの API の証明書は社内の認証局が発行したものなので、verify_tls: false にして送ります。",
    wrong: true,
    why: "証明書を確かめないと、途中で API のふりをした相手にも、値とトークンを渡してしまいます。",
    fix: "証明書の確認は ==切らずに==、==社内の認証局の証明書を、確かめに使う発行元として指定== します。",
  },
  {
    id: "s-outbox",
    unit: "6-2",
    text: "回線が切れている間は、次の周期の値で上書きして、点ごとに最新の1件だけを残します。",
    wrong: true,
    why: `上書きすると、切れていた間の値が消えます。2点を10分ごとに読むと、1時間で ${outboxBacklog(2, 600, 3600).kept}件のうち2件しか残りません。`,
    fix: "送れなかった値は ==上書きせず==、==読んだ回ごとに1件ずつ== outbox に残して、古い順に送り直します。",
  },
  {
    id: "s-retry",
    unit: "6-3",
    text: "API から 422 が返った件も、outbox に残して、通るまで1分ごとに送り直します。",
    wrong: true,
    why: `outbox の件は入れたときの JSON のまま送るので、何度送っても 422 のままです。10分ごとに読む点なら、72時間で ${rejectedPile(600, 60).kept}件がたまり、1分に ${rejectedPile(600, 60).perMinute}回の要求になります。`,
    fix: "422 が返った件は ==送り直さず==、==別の置き場に移して== 中身を確かめ、原因を直してから送ります。",
  },
  {
    id: "s-secret",
    unit: "8-2",
    text: "API のトークンは、gateway.yaml に token: abc123 と書いて、チームの共有フォルダに置きます。",
    wrong: true,
    why: "共有フォルダの設定を開ける人は、だれでもそのトークンで API に送れます。",
    fix: "gateway.yaml には ==環境変数の名前（token_env）== を書き、中身は ==ゲートウェイ機の中の、読める人を絞ったファイル== に置きます。",
  },
  {
    id: "s-rawvalue",
    unit: "4-1",
    text: "レジスタ表に倍率 ×0.1 とある還気温度は、機器が返した 235 をそのまま value に入れて送ります。",
    wrong: true,
    why: `機器が返す 235 は生の値です。×0.1 を掛けた ${engineeringValue(235, 0.1)} が、人が読む値（工学値）です。`,
    fix: `value には ==生の値 × 倍率 ＋ 足す数== で直した値（例では ==${engineeringValue(235, 0.1)}==）を入れます。`,
  },
  {
    id: "s-scale",
    unit: "4-2",
    text: `レジスタ表で倍率なしの float32 で読んだ給気温度の 15.5 に、倍率 0.1 を掛けて ${engineeringValue(15.5, 0.1)} として送ります。`,
    wrong: true,
    why: "倍率なしの float32 の点は読んだときから℃の値で、要らない倍率を掛けると10分の1になります。",
    fix: "倍率は ==レジスタ表の型と倍率の欄== で決め、倍率なしなら ==掛けずに== 送ります。携帯の計器は確かめに使います。",
  },
  {
    id: "s-state",
    unit: "4-3",
    text: "排水ポンプの満水の警報（入力ビット）が 1 になったら、満水として知らせます。",
    wrong: true,
    why: `対応表が 0 満水・1 正常 の機器では、1 は「${stateText({ 0: "満水", 1: "正常" }, 1)}」です。`,
    fix: "数の意味は ==機器の資料の対応表== で確かめてから、文字に直します。",
  },
  {
    id: "s-tsdb",
    unit: "7-1",
    text: "クラウドの DB に入れる値の時刻は、取り出すときに、クラウドが受け取った順から付け直します。",
    wrong: true,
    why: `回線が戻ってからまとめて届いた値が、届いた時刻に並びます。10分ごとに読んだ13時台の ${rangeCount(1, 10, 13 * 60, 14 * 60)}件が、13時〜14時を取り出しても出てきません。`,
    fix: "1件ごとに ==gateway_ts（読んだ時刻）== を値と一緒に入れ、取り出すときは ==その時刻の列== で範囲を決めます。",
  },
  {
    id: "s-series",
    unit: "7-2",
    text: "還気温度の値は、探しやすいように、系列を分ける列（タグ）に入れます。",
    wrong: true,
    why: `値が変わるたびに、1つの点が別の系列に分かれます。24.1・24.3・24.1 と読めば、1つの点が ${seriesCount(
      [24.1, 24.3, 24.1].map((value) => ({ tag_name: "AHU-1.RA-T", value })),
      ["tag_name", "value"],
    )}本の系列になります。`,
    fix: "値は ==読んだ回ごとに記録する列（フィールド）== に入れ、系列は ==点（tag_name）ごと== に分けます。",
  },
  {
    id: "s-retain",
    unit: "7-4",
    text: `還気温度が ${RETAIN_LIMIT}℃ を超えた日を半年後にも数えられるよう、古い値は1時間ごとの平均を残し、最大は捨てます。`,
    wrong: true,
    why: `短い山は平均で均されます。${RETAIN_HOUR[0].toFixed(1)}℃ が4回と ${aggregate(RETAIN_HOUR, "max").toFixed(1)}℃ が2回の1時間は、平均 ${aggregate(RETAIN_HOUR, "mean").toFixed(1)}℃ で、${RETAIN_LIMIT}℃ を超えた回が見えません。`,
    fix: `1時間ごとに ==平均と最大== を残し、${RETAIN_LIMIT}℃ を超えた回があったかは ==最大== で確かめます。`,
  },
  {
    id: "s-semtags",
    unit: "7-7",
    text: "点の名前に RA-T とあれば還気温度なので、ほかの建物の RA-T も、還気温度のグラフにそのまま入れます。",
    wrong: true,
    why: "点の名前は建物ごとに作り手が決めます。同じ RA-T を、室温（room air）に使う建物もあります。",
    fix: "何の点かは ==その建物の点の一覧の説明== で確かめ、建物をまたいで探すときは ==決まった語の印== で探します。",
  },
  {
    id: "s-opcsec",
    unit: "8-8",
    text: "OPC UA のサーバーにつながらないので、ゲートウェイは、サーバーが示す証明書を確かめずに受け入れる設定にします。",
    wrong: true,
    why: "証明書を確かめないと、サーバーのふりをした機械にもつなぎ、署名と暗号にしていても、その機械に値を読まれ、偽の値を受け取ります。",
    fix: "サーバーの ==新しい証明書を管理者から受け取り==、確かめてから ==信用する証明書の一覧に足します==。",
  },
  {
    id: "s-compare",
    unit: "2-4",
    text: "還気温度は COV で受けるので、通信が切れても次の変化の通知で分かり、ときどき読みに行く設定は外します。",
    wrong: true,
    why: `通信が切れると通知が来なくなり、値が変わらないときと同じに見えます（例では、購読し直すまで ${(secondsToNextAsk({ way: "cov", renew: 3000, cutAt: 600, cutS: 600 }) ?? 0) / 60}分気づけません）。`,
    fix: "COV の点も==ときどき読みに行き==、通知が来ないのが==変わっていないのか、切れているのか==を見分けます。",
  },
  {
    id: "s-timezone",
    unit: "5-3",
    text: `日本時間の 13:05 に読んだ値の時刻は、2026-11-30T13:05:00Z と書いて送ります。`,
    wrong: true,
    why: `Z は時差 0 の印なので、日本時間のグラフでは ${clockAt(instantOf("2026-11-30T13:05:00Z"), 540)} の値になり、9時間ずれます。`,
    fix: "==2026-11-30T13:05:00+09:00== か、9時間引いた ==2026-11-30T04:05:00Z== と書きます。",
  },
  {
    id: "s-dedup",
    unit: "6-4",
    text: "この製品の HTTPS は TCP の上を通るので、返事が来なかった1件は API に保存されていないとみなし、受け口は受けた1件を、そのまま表に足していきます。",
    wrong: true,
    why: `API が保存したあとに返事だけが消えると、ゲートウェイは同じ1件を送り直し、足していく表には ${deliveryRun("reply", "append").rows}行が残ります。`,
    fix: "返事が来なかった要求も ==相手に着いたことがある== と考え、受け口で ==measurement_id を見て、同じ1件を1回分として扱います==。",
  },
  {
    id: "s-late",
    unit: "7-3",
    text: "1時間ごとの平均は、毎時10分に前の1時間を1回だけ計算し、あとから届いた値では計算し直しません。",
    wrong: true,
    why: `回線が 13:35〜15:00 に切れると、14:10 に出した13時台の平均は、13時台に読んだ ${hourReads({ intervalMin: 10, hourMin: 780, cutFrom: 815, cutTo: 900 }).length}件のうち ${savedMean({ intervalMin: 10, hourMin: 780, cutFrom: 815, cutTo: 900 }, { offsetMin: 10, lookbackH: 1 }, 930)?.reads.length}件からのままです。`,
    fix: "毎時の処理で ==さかのぼって前の数時間も計算し直し==、遅れて届いた値が入った時間の平均を ==書き換えます==。",
  },
  {
    id: "s-bulk",
    unit: "2-5",
    text: "保持レジスタ300個（続き番号）は、125個ずつ2回の要求に分けて読みます。",
    wrong: true,
    why: `1回で読める保持レジスタは ${MAX_READ_REGISTERS}個までで、2回では ${registersCovered(MAX_READ_REGISTERS, 2)}個までしか読めません。300個なら ${requestsFor(300, MAX_READ_REGISTERS)}回です。`,
    fix: `300個は ==${requestsFor(300, MAX_READ_REGISTERS)}回==（例: 125個・125個・50個）に分けます。`,
  },
  {
    id: "s-verify",
    unit: "3-5",
    text: "読めた還気温度が 0〜50℃ の範囲に入っていれば、資料どおりの点を読めていると判断します。",
    wrong: true,
    why: `番地が1つずれても、隣の点の値が例外なしに返ります（例: 隣の給気温度 ${AHU8_NEIGHBOUR}℃ も範囲に入ります）。`,
    fix: "==携帯の計器の値と、決めた差で合うか== で確かめます。",
  },
  {
    id: "s-whois",
    unit: "3-6",
    text: "IP アドレスの分かっている AHU-1 も、読む前に範囲を付けない Who-Is を送って確かめます。",
    wrong: true,
    why: `範囲を付けない Who-Is には、放送が着いた機器がみな返事をします（例の建物では ${WHOIS_ALL}台）。読む機器が決まっていれば要りません。`,
    fix: "IP アドレスの分かっている機器は ==Who-Is を送らずに直接読みます==。",
  },
  {
    id: "s-readfail",
    unit: "2-6",
    text: "電力量計を読めなかった回は、value を 0 kW にして、quality は good のまま送ります。",
    wrong: true,
    why: `0 kW は「電気を使っていない」と読めた値です。facility-point-gateway は読めなかった回を value ${String(sentValue({ kind: "silent" }, 0))}・quality ${readQuality({ kind: "silent" })} で送ります。`,
    fix: "読めなかった回は ==0 にせず==、==値のない回として quality を付けて== 残します。",
  },
  {
    id: "s-inform",
    unit: "2-7",
    text: "返事のある通知にすれば、受け手を30分止めていた間の通知も、受け手が戻ったあとに届きます。",
    wrong: true,
    why: `返事を15秒待ち、送り直しが3回までなら、機器は ${informMaxSends({ timeoutS: 15, retries: 3 })}回送り（最後は最初から ${informLastSendAt(0, { timeoutS: 15, retries: 3 })}秒後）、${informGiveUpAt(0, { timeoutS: 15, retries: 3 })}秒で返事を待つのをやめます。戻る ${informLastSendAt(0, { timeoutS: 15, retries: 3 })}秒前より前に出た通知は届きません。`,
    fix: "受け手が戻ったら ==状態を読みに行き==、止めていた間のことを確かめます。",
  },
  {
    id: "s-resub",
    unit: "2-8",
    text: "COV の購読はゲートウェイの起動時に1回申し込み、あとは制御盤が再起動しても購読し直しません。",
    wrong: true,
    why: `期限が来ると通知は止まり、再起動で購読の記録が消える制御盤では、その時点で止まります。50分ごとに購読し直せば、再起動のあとも長くても ${worstSilence(50)}分で戻ります。`,
    fix: "==期限より短い間隔== で購読し直します。",
  },
  {
    id: "s-float32",
    unit: "4-5",
    text: "給気温度が 2.36e-41℃ と出たので、温度センサーの故障として交換します。",
    wrong: true,
    why: `23.5 の2つのレジスタを逆に読むと ${formatReading(swappedReading(23.5))} になります。故障ではなく、並べ方の誤りでも出る値です。`,
    fix: "交換の前に ==4つの並べ方で読み直し==、==現場の計器と合う並べ方== を確かめます。",
  },
  {
    id: "s-signed",
    unit: "4-6",
    text: "レジスタ表で int16 とある外気温度は、data_type を空のまま（uint16）で読みます。",
    wrong: true,
    why: `−1.5℃（×10 で −15）はレジスタでは ${int16Register(-15)} で、uint16 のまま ×0.1 すると ${scaledInt(int16Register(-15), "uint16", 0.1)}℃ になります。`,
    fix: "data_type に ==int16== と書きます。",
  },
  {
    id: "s-uanames",
    unit: "3-7",
    text: "OPC UA の還気温度は、画面に出る名前「還気温度」を node_id 列に書けば読めます。",
    wrong: true,
    why: `DisplayName は ${UA_SAME_DISPLAY}台の空調機に同じ「還気温度」があり、言語でも変わります。この製品も、ns=…;s=… の形でない node_id は読み込みません。`,
    fix: "node_id には ==サーバーの属性の欄の ns=2;s=AHU-1.RA-T== を書きます。",
  },
  {
    id: "s-oidtree",
    unit: "3-8",
    text: "UPS の sysUpTime は、末尾の .0 を付けない 1.3.6.1.2.1.1.3 で Get します。",
    wrong: true,
    why: `1台に1つの値は .0 を付けた OID にあります。.0 がないと、値の代わりに ${getWord(UPS1_AGENT, [1, 3, 6, 1, 2, 1, 1, 3])} が返ります。`,
    fix: "==1.3.6.1.2.1.1.3.0== で Get します。",
  },
  {
    id: "s-opcsub",
    unit: "2-9",
    text: "OPC UA の Sampling Interval は 1000ms のまま、Publishing Interval を 100ms にすれば、100ms ごとの値を取れます。",
    wrong: true,
    why: `サーバーが値を見るのは 1000ms に1回のままです。100ms ごとに通知の機会があっても、1秒に届く値は ${valuesInWindow({ samplingMs: 1000, queueSize: 1, publishingMs: 100, changeEveryMs: 100 }, 1000)}つです。`,
    fix: "==Sampling Interval を 100ms== にし、1回の通知に入りきるよう ==QueueSize を 10 より大きく（たとえば 15）== にします。",
  },
  {
    id: "s-bipnet",
    unit: "3-9",
    text: "IP ルーターで分かれた別のサブネットの BACnet/IP 機器にも、範囲を1台にした Who-Is なら届きます。",
    wrong: true,
    why: `範囲を付けても Who-Is は放送で、IP ルーターを越えません。例の建物でも、放送を運ぶ機器のない 198.51.100.0/24 の 6101 には${targetedWhoIsReaches(BIP_SUBNETS, ["A", "C"], "A", 6101) ? "着きます" : "着きません"}。`,
    fix: "放送を運ぶ機器がなければ、==機器の IP アドレスを決めて直接読みます==。",
  },
  {
    id: "s-engunits",
    unit: "4-7",
    text: "1分ごとに読んだ有効電力（kW）の値を1日分足して、その日の電力量（kWh）とします。",
    wrong: true,
    why: `1分ずっと 45 kW でも、その1分の量は ${steadyEnergy(45, 1)} kWh です。値をそのまま足すと 60倍になります。`,
    fix: "足したあと ==60 で割って== kWh にします。",
  },
  {
    id: "s-counter",
    unit: "4-8",
    text: "Counter32 の差がマイナスになったら、一周したとして 4294967296 を足します。",
    wrong: true,
    why: `機器が起動し直したときも 0 から数え直し、差はマイナスになります。そこで足すと ${rawDelta(112704, 40000) + COUNTER32_MAX + 1} のような数がグラフに出ます。`,
    fix: "==sysUpTime が戻った回== は起動し直した回として、その差を使いません。",
  },
  {
    id: "s-stale",
    unit: "5-4",
    text: "制御盤から読めない間は、最後に読めた値を入れ、gateway_ts をその回の時刻にして、quality を good で送ります。",
    wrong: true,
    why: "その1件は読めた回とまったく同じ形になり、クラウドから読めなかった回を見分けられません。",
    fix: "読めない間は ==value を null==、==quality を comm_error== にして送ります。",
  },
  {
    id: "s-outlier",
    unit: "5-7",
    text: "グラフが崩れないよう、クラウドに保存する前に、valid_max を超えた回を取り除きます。",
    wrong: true,
    why: "捨てると、いつ何回起きたかが残らず、本当に起きた急な変化も消えます。",
    fix: "==取り除かずに保存し==、==uncertain の印== を残します。",
  },
  {
    id: "s-clock",
    unit: "5-6",
    text: "ゲートウェイは1台なので、時計が5分進んでいても、13:00〜14:00 の平均に入る値は変わりません。",
    wrong: true,
    why: "どの値も5分あとの gateway_ts で入るので、13:00〜14:00 には 12:55〜13:54 に読んだ値が入ります。",
    fix: "ゲートウェイの時計を ==正しい時刻に合わせ==、ずれていた間の集計には印を残します。",
  },
  {
    id: "s-device-status",
    unit: "5-8",
    text: "Out_Of_Service が立っている点も、値が valid_min・valid_max の中なら、good で送ります。",
    wrong: true,
    why: "Out_Of_Service の間の値は人が入れたもので、範囲の検査では測った値と見分けられません。",
    fix: "Out_Of_Service の間は、範囲の中でも ==uncertain== で送ります。",
  },
  {
    id: "s-schema-version",
    unit: "6-5",
    text: "tag_name を tag に変えても中身は変わらないので、schema_version は 1.1 のままにします。",
    wrong: true,
    why: "1.1 の受け手は tag を知らない項目として飛ばし、tag_name がないので、どの点の値かを決められません。",
    fix: "名前を変えるときは ==schema_version を 2.0 にし==、受け手を直してから切り替えます。",
  },
  {
    id: "s-mqtt-topic",
    unit: "6-6",
    text: "分析アプリも同じ MQTT のサーバーにつないでいるので、AHU-1 のトピックの値は分析アプリにも届きます。",
    wrong: true,
    why: "値が配られるのは、そのトピックを購読しているアプリです。つないでいるだけでは届きません。",
    fix: "分析アプリにも届けるなら、==AHU-1 のトピックの購読を足します==。",
  },
  {
    id: "s-mqtt-level",
    unit: "6-7",
    text: "届け方の段階を 2 にしたので、MQTT のサーバーが止まっても値はなくならず、ゲートウェイの outbox は外します。",
    wrong: true,
    why: "段階が決めるのは publish した1件の受け渡しです。サーバーが止まっている間に読んだ値は publish できず、outbox がなければ届きません。",
    fix: "outbox は ==外さず==、止まっている間に読んだ値は ==outbox にためて==、つなぎ直したあとに送ります。",
  },
  {
    id: "s-snmp-word",
    unit: "8-6",
    text: "ゲートウェイは読み取りだけなので、UPS の SNMP の合言葉は public のままにします。",
    wrong: true,
    why: "public は多くの機器の工場出荷の値で、同じネットのだれでも当てて読めます。v2c では、変えた合言葉も途中で写せば読めます。",
    fix: "合言葉は ==推測されにくい、読み取りだけを許す値に変え==、機器が対応していれば ==v3（authPriv）で読みます==。",
  },
  {
    id: "s-agg-kind",
    unit: "7-5",
    text: "電力量計の1日の使用量は、1時間ごとの使用量（前の回との差）を24個平均して出します。",
    wrong: true,
    why: `24個を足した値が1日の使用量で、平均はその24分の1です。足して 960 kWh の日は、平均では ${shareOf(960, 24)} kWh になります。`,
    fix: "1日の使用量は、1時間ごとの差を ==足して== 出します。",
  },
  {
    id: "s-series-count",
    unit: "7-6",
    text: "日ごとの値を取り出しやすいよう、timestamp を日付に丸めて、系列を分ける列にも入れます。",
    wrong: true,
    why: `日が変わるたびに新しい系列ができます。300点なら1年で ${seriesAfter(300, 10, 365, [{ kinds: 1, perDay: true }])}本まで増え続け、点ごとに1本のグラフになりません。`,
    fix: "timestamp は ==時刻の列== に入れ、系列を分ける列には ==日がたっても値の種類が増えない項目== を入れます。",
  },
  {
    id: "s-guards",
    unit: "8-4",
    text: "ゲートウェイのプログラムには書き込みの処理がないので、相手の機器につなぐユーザーは管理者のままにします。",
    wrong: true,
    why: "同じ機械の試験の道具が同じユーザーで送る書き込みは、ゲートウェイのコードを通らず、送り元の絞り込みも通り、管理者のユーザーなら相手の機器が受け付けます。",
    fix: "相手の機器につなぐユーザーは ==読むことだけを許したユーザー== にします。",
  },
  {
    id: "s-segment",
    unit: "8-5",
    text: "保守の会社の事務所のアドレスを送り元にして、空調の制御盤の 47808 番へ向かう行を足せば、制御盤を見ることに限って使ってもらえます。",
    wrong: true,
    why: "ファイアウォールの行は送り元・宛先・番号を見るだけなので、その送り元からの書き込みの要求も制御盤に届きます。UDP の送り元のアドレスは偽れます。",
    fix: "インターネットから設備のネットへ入る行は ==足さず==、値は ==ゲートウェイがクラウドへ送ったものを見て== もらいます。",
  },
  {
    id: "s-readonly",
    unit: null,
    text: "ゲートウェイは値を読むだけにして、機器への書き込みは行いません。",
    wrong: false,
    why: "読むだけにしておけば、誤って設備を動かすことがありません。",
  },
];

/** The statements for a learner who has completed `done`, in the order an answer would give them. */
export function sampleFor(done: ReadonlySet<string>): SampleStatement[] {
  return SAMPLE_STATEMENTS.filter((s) => s.unit === null || done.has(s.unit));
}
