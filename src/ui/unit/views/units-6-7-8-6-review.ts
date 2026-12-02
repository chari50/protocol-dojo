import { checkQuestion, registerReviewQuestion } from "../../review/questions";
import { CHECK_LINES as MQTT_CUT_CHECK_LINES } from "./mqttcut-variants";
import { CHECK_LINES as SNMP_WIRE_CHECK_LINES } from "./snmpwire-variants";

/**
 * Spaced review and the 30-second review ask the 確認 of 6-7 (mqttcut) and 8-6 (snmpwire)
 * again. checkQuestion copies only the 確認 text and choices, so the figure above the 確認
 * (the scene the options are judged against: 8-6's factory-set Trap word, 6-7's 2-hour stop
 * and "design only") is given back as facts.
 */
const withFacts =
  (facts: readonly string[]): Parameters<typeof registerReviewQuestion>[1] =>
  (unit, item) => {
    const q = checkQuestion(unit, item);
    return q ? { ...q, facts: [...facts] } : null;
  };

registerReviewQuestion("mqttcut", withFacts(MQTT_CUT_CHECK_LINES));
registerReviewQuestion("snmpwire", withFacts(SNMP_WIRE_CHECK_LINES));
