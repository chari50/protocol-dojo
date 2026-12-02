/**
 * Calculation engine: pure functions that produce every correct answer shown in
 * the app (word order, address offsets, missed peaks, COV deadband, lost traps).
 * Content files never hard-code a computed number; they ask the engine.
 *
 * Each calculation lives in its own file next to this one (wordorder.ts,
 * address.ts, polling.ts, cov.ts, trap.ts) and is re-exported here.
 * Register each one in CALCS (calcs.ts) so content checks can recompute it.
 */

export {
  BACNET_OBJECT_TYPES,
  type BacnetObjectType,
  bacnetObjectIdentifier,
  formatBacnetObject,
  formatNodeId,
  formatOid,
  type ModbusTable,
  type ModbusWireAddress,
  modbusWireAddress,
} from "./address";
// ---- 3-7 OPC UA names, 3-8 SNMP Get
export * from "./addrnames-scenes";
export {
  AGG_KINDS,
  type AggKind,
  aggOf,
  lastOf,
  meanTimesHours,
  midpointOf,
  shareOf,
  sumOf,
} from "./aggkind";
// ---- 8-7 checking a long AI design
export { type AuditItem, auditDoc, auditErrors, auditFunctionCode, auditOk, auditSent } from "./audit";
// ---- 3-9 BACnet broadcasts across IP subnets
export * from "./bbmd";
export {
  allOn,
  bitPatterns,
  bitsToNumber,
  bitWeight,
  hexBytesToNumber,
  numberToBits,
  toBinary,
  toggleBit,
  toHexBytes,
  toHexDigit,
} from "./bits";
export { ipv4Broadcast, ipv4HostCount, ipv4Network, ipv4Reaches } from "./broadcast";
// ---- 2-5 bulk reads, 3-5 checking a register list, 3-6 Who-Is with a range
export {
  deviceShare,
  ILLEGAL_DATA_VALUE,
  MAX_READ_REGISTERS,
  PRODUCT_BLOCK_DEFAULT,
  planReadBlocks,
  type QuantityReply,
  type ReadBlock,
  readQuantityReply,
  refreshSeconds,
  registersCovered,
  registersDelivered,
  requestQuantities,
  requestsFor,
  roundFits,
  roundSeconds,
  sendablePerSecond,
} from "./bulk";
export { CALCS, type CalcFn, type CalcInput } from "./calcs";
export {
  apparentGapMin,
  type ClockedRead,
  dbOrder,
  stampedMin,
  stampMinusReceivedMin,
  type WindowReads,
  windowReads,
} from "./clock";
export {
  type CutScene,
  nextAsk,
  noticesCut,
  READ_WAYS,
  type ReadWay,
  secondsToNextAsk,
} from "./compare";
// ---- 4-7 engineering units mixed up, 4-8 values that count up and go back to 0
export {
  advance,
  COUNTER32_MAX,
  rawDelta,
  restarted,
  type UptimeRead,
  uptimeTicks,
  uptimeWrapDays,
  usableDelta,
  wrapDelta,
  wrapDeltaOffByOne,
} from "./counter";
export {
  type CovCase,
  type CovInput,
  type CovResult,
  type CovSignalInput,
  cov,
  covCases,
  covNotify,
  covSends,
  covSignal,
} from "./cov";
export {
  API_TIMEOUT_S,
  type Attempt,
  CUTS,
  type Cut,
  type DeliveryRun,
  deliveryRun,
  lastSeen,
  RECEIVERS,
  type Receiver,
} from "./dedup";
// ---- 2-9・3-9 scenes and calcs
export * from "./deep-2-9-3-9";
// ---- 7-7 finding points by markers, 8-8 the OPC UA secure channel
export * from "./deep-7-7-8-8-scenes";
export {
  type ConnectResult,
  type DeviceState,
  DIAG_STAGE_LABELS,
  DIAG_STAGES,
  type DiagScenario,
  type DiagStage,
  deviceRow,
  deviceState,
  EXCEPTION_NAMES,
  exceptionHex,
  failingStage,
  GATEWAY_EXCEPTIONS,
  stageNumber,
} from "./diag";
export {
  addedUp,
  cloudEnergy,
  cToF,
  energyFromKw,
  forgotFactor,
  fToC,
  graphCelsius,
  POWER_UNITS,
  type PowerUnit,
  roundTo,
  steadyEnergy,
  steadyRun,
  TEMP_UNITS,
  type TempUnit,
} from "./engunits";
export {
  closestScale,
  decimalPlaces,
  doubleScaled,
  engineeringValue,
  matchesMeter,
  matchingScales,
  SCALE_STEPS,
  sameAsRaw,
  valueCandidates,
} from "./engvalue";
// ---- 2-6 failed reads, 4-5 inside a float32, 4-6 signed registers
export {
  FLOAT32_BIAS,
  type Float32Kind,
  type Float32Parts,
  float32Parts,
  orderParts,
  PRODUCT_ORDER_SETTINGS,
  powerOfTwo,
  productOrder,
  type SizeClass,
  significand,
  sizeClass,
  swappedReading,
  TINY_POWER,
} from "./float32";
// ---- 8-4 three guards against a write
export {
  GUARDS,
  type Guard,
  type GuardOutcome,
  type GuardSet,
  type Origin,
  stopAt,
  stoppedBy,
  type WriteAttempt,
} from "./guards";
export { busyShare, busyWari, requestsPerSecond } from "./incident";
// ---- 2-7 notifications with an answer, 2-8 subscriptions lost on a restart
export {
  type Delivery,
  deliver,
  giveUpAt,
  INFORM_DEFAULT,
  type InformSetting,
  lastSendAt,
  maxSends,
  type NoticeAttempt,
  type NoticeForm,
  type NoticeScene,
  sendsUntilAnswered,
} from "./inform";
export {
  arrivalMinute,
  arrivedBy,
  hourReads,
  type Job,
  type LateScene,
  lateReads,
  meanOf,
  runsFor,
  type SavedMean,
  savedMean,
} from "./late";
export {
  DOC_FORMS,
  type DocAddress,
  type DocForm,
  exceptionFunctionCode,
  formatDocAddress,
  hexByte,
  ILLEGAL_DATA_ADDRESS,
  isRegisterTable,
  MODBUS_TABLES,
  type ModbusDeviceMap,
  type ModbusReply,
  modbusRead,
  type ReadFunctionCode,
  readDocAddress,
  readFunctionCode,
  tableOfFunctionCode,
} from "./modbus-table";
export {
  forwardedTo,
  readsIn,
  SEND_METHODS,
  type SendMethod,
  type Subscriber,
  sendsFor,
} from "./mqtt";
// ---- 6-7 MQTT when the line drops, 8-6 SNMP on the wire
export * from "./mqttcut";
export * from "./opcsec";
// ---- 2-9 OPC UA notifications
export * from "./opcsub";
export {
  isoWithOffset,
  localClock,
  missingFields,
  PAYLOAD_FIELDS,
  type PayloadField,
  type PointPayload,
  payloadJson,
  productItemJson,
} from "./payload";
export {
  isPointsCsvColumn,
  jsonV1Item,
  jsonV1Key,
  POINTS_CSV_COLUMNS,
  type PointRead,
  type PointRow,
  type PointsCsvColumn,
  pointRowProblem,
  REQUIRED_REFS,
  type RowProtocol,
} from "./pointrow";
export {
  type PollingInput,
  type PollingResult,
  type PollingSignalInput,
  polling,
  pollingSignal,
  questionInterval,
  type Reading,
  readsPerHour,
  readTimes,
} from "./polling";
export {
  FAULTS,
  type Fault,
  hiddenFailures,
  QUALITIES,
  type Quality,
  qualityOf,
  type ReadResult,
  readPoint,
  SEND_MODES,
  type SendMode,
  type SentItem,
  sendItem,
  sendSeries,
  sentText,
} from "./quality";
export {
  attemptsFor,
  attemptTimeline,
  FATAL_EXCEPTION_CODES,
  type FailKind,
  giveUpSeconds,
  isRetried,
  isSent,
  PRODUCT_RETRIES,
  PRODUCT_TIMEOUT_S,
  type ReadAttempt,
  type ReadCase,
  readQuality,
  requestsSent,
  sentValue,
} from "./readfail";
export {
  clock9,
  expiryGap,
  liveAt,
  nextSubscribeAfter,
  type ResubInput,
  type ResubRun,
  resubRun,
  silenceAfterRestart,
  subscribeTimes,
  worstSilence,
} from "./resub";
export {
  type AggFn,
  aggregate,
  downsample,
  highest,
  hourSeenHighest,
  rowsPerYear,
  seenAt,
  type Tier,
  type TimedValue,
  TOUCH_INTERVAL_MIN,
  TOUCH_PEAK,
  TOUCH_PLAN,
  tierAt,
  touchDay,
} from "./retain";
export {
  BUSY_FOR_S,
  backoffSendsToDelivery,
  backoffTimes,
  FIXED_EVERY_S,
  fixedTimes,
  LONGEST_WAIT_S,
  productHow,
  RETRY_HOWS,
  RETRY_SCENES,
  type RetryHow,
  type RetryRun,
  type RetryScene,
  RUN_WINDOW_S,
  rejectedPile,
  retryRun,
  sceneStatus,
} from "./retry";
export { mulberry32 } from "./rng";
export {
  applyScale,
  fitsRegister,
  float32Registers,
  REGISTER_BITS,
  rawForScale,
  registerRange,
} from "./scale";
export {
  BUMPS,
  type Bump,
  bumpVersion,
  misreadValue,
  neededBump,
  OUTCOMES,
  type Outcome,
  parseVersion,
  receive,
  SCHEMA_CHANGES,
  type SchemaChange,
  type Version,
} from "./schema";
export { exposesSecret, REDACTED, redact } from "./secret";
// ---- 8-5 networks split at a boundary device
export {
  type Flow,
  type FlowResult,
  flowResult,
  type Host,
  matchingRule,
  type PassRule,
  reachCount,
  reaches,
  ZONES,
  type Zone,
} from "./segment";
export {
  HOSTS,
  type LabeledFlow,
  type LabeledRule,
  PREDICT_FLOWS,
  PREDICT_RULES,
  type PredictRuleId,
  TOUCH_FLOWS,
  TOUCH_RULES,
} from "./segment-scenes";
export * from "./semtags";
export {
  AUTH_RETRY_S,
  type Backlog,
  OUTBOX_BACKOFF_BASE_S,
  OUTBOX_BACKOFF_MAX_S,
  outboxBacklog,
  RETENTION_DEFAULT_S,
  RETRY_AFTER_CAP_S,
  readsDuring,
  retryAfterWait,
  retryDelaySeconds,
  SEND_OUTCOMES,
  type SendOutcome,
  sendOutcome,
} from "./send";
export {
  BACKOFF_CAP_S,
  backoffSeconds,
  backoffSleeps,
  distinctHosts,
  GATEWAY_TARGET_FAILED,
  holdSeconds,
  type LineDevice,
  type RoundSlot,
  roundWaits,
  type SerialReply,
  serialRead,
} from "./serial";
export {
  addedSeries,
  type KeyColumn,
  maxSeries,
  QUALITY_VALUES,
  readsInDays,
  seriesAfter,
} from "./serieskeys";
export {
  asInt16,
  type IntType,
  int16Misreads,
  int16Register,
  PRODUCT_DEFAULT_INT,
  REGISTER_SIZE,
  readInt,
  scaledInt,
  topBit,
} from "./signed";
export {
  type AgentObject,
  type GetOutcome,
  getWord,
  instanceOid,
  instanceSuffix,
  type Oid,
  oidText,
  parseOid,
  snmpGet,
} from "./snmpget";
export * from "./snmpwire";
export { bitAsBool, type StateTable, stateCount, stateNumbers, stateText } from "./states";
export {
  BACNET_BITS,
  type BacnetBit,
  bacnetQuality,
  bacnetValue,
  type MappedQuality,
  UA_CLASSES,
  type UaClass,
  uaQuality,
  uaValue,
  withRangeCheck,
} from "./statusmap";
export {
  formatGap,
  type ThreeTimes,
  threeTimes,
  threeTimesIso,
  tsGapSeconds,
} from "./timestamps";
export {
  clockAt,
  formatShift,
  instantOf,
  offsetOf,
  type Placement,
  placeOnGraph,
  utcZ,
} from "./timezone";
export {
  getsPerHour,
  getTimes,
  knownStateAt,
  lostTraps,
  type SentTrap,
  stateAt,
  type TrapEvent,
  type TrapInput,
  type TrapLoss,
  type TrapNotice,
  type TrapResult,
  trap,
} from "./trap";
export {
  closedRangeCount,
  DAY_MIN,
  type DbRecord,
  dayReadMinutes,
  dayRecords,
  hhmm,
  inRange,
  latestTableCount,
  minuteOf,
  rangeCount,
  rangeMinutes,
  SAMPLE_GATEWAY,
  SAMPLE_SITE,
  sampleDayRecords,
  sampleTemp,
  seriesCount,
  seriesKey,
} from "./tsdb";
export {
  canonicalNodeId,
  indexAfterChange,
  namespaceIndex,
  nodeById,
  nodesByBrowseName,
  nodesByDisplayName,
  productAcceptsNodeId,
  type UaLocale,
  type UaNode,
  walkNodes,
} from "./uanames";
export {
  arrivedCount,
  baselineMisreadCount,
  checkSeries,
  dropFlagged,
  everyRead,
  holdLastAsGood,
  LINE_CUTS,
  type LineCut,
  panelReads,
  qualityAfterCut,
  qualityCounts,
  type SentQuality,
  type SentRead,
  type Suspect,
  sendChecked,
  staleRun,
  type TimedRead,
  uncertainCount,
  type ValueRules,
} from "./valuecheck";
export { TEST_VECTORS, type TestVector } from "./vectors";
export { agreeingNeighbour, agreesAt, inValidRange, readAt, valueAt } from "./verify";
export {
  answersWhoIs,
  type BacnetDevice,
  directRead,
  INSTANCE_MAX,
  type WhoIsRange,
  type WhoIsResult,
  whoIs,
} from "./whois";
export {
  type ByteName,
  combineWords,
  encodeWords,
  findOrder,
  formatReading,
  hex8,
  hex16,
  matchesReference,
  orderedBytes,
  type Registers,
  registerBytes,
  WORD_ORDERS,
  type WordOrder,
} from "./wordorder";
