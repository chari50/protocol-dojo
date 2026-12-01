/**
 * State values (unit 4-3). Run/stop, alarms and modes travel as numbers: a Modbus coil or
 * discrete input is one bit, 1 = ON and 0 = OFF (Modbus Application Protocol V1.1b3 §4.3,
 * §6.1, §6.2); which state ON means is written in the device's own documents. A mode
 * travels as a whole number whose meaning is again the device's table.
 * facility-point-gateway reads coils and discrete inputs as a bool (modbus/client.py
 * `bool(rr.bits[0])`) and sends the number of a BACnet multi-state object as it is; it
 * does not turn numbers into words.
 */

/** A device document's table: number → the state it means. */
export type StateTable = Readonly<Record<number, string>>;

/** The state a number means in this table, or null when the table does not have it. */
export function stateText(table: StateTable, n: number): string | null {
  if (!Number.isInteger(n)) throw new RangeError(`a state is a whole number: ${n}`);
  return Object.hasOwn(table, n) ? (table[n] ?? null) : null;
}

/** A Modbus bit (0/1) as facility-point-gateway sends it in `value`: false / true. */
export function bitAsBool(bit: number): boolean {
  if (bit !== 0 && bit !== 1) throw new RangeError(`a bit is 0 or 1: ${bit}`);
  return bit === 1;
}

/** How many states a table has (2 for a bit, 3 or more for a mode). */
export function stateCount(table: StateTable): number {
  return Object.keys(table).length;
}

/** The numbers of the table in order: [0, 1] or [1, 2, 3]. */
export function stateNumbers(table: StateTable): number[] {
  return Object.keys(table)
    .map(Number)
    .sort((a, b) => a - b);
}
