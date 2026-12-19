import { getNextSequence } from "../models/Counter";

// Atomic document numbering via the Counter collection, so two concurrent
// requests can never be handed the same number.
export async function nextDocumentNumber(
  prefix: string,
  sequenceName: string,
  pad = 4,
) {
  const year = new Date().getFullYear();
  const seq = await getNextSequence(`${sequenceName}-${year}`);
  return `${prefix}/${year}/${String(seq).padStart(pad, "0")}`;
}

// Indian financial year (1 April - 31 March), worked out in IST so a bill made
// at 23:30 IST on 31 March (already 1 April in UTC) lands in the right year.
export function financialYearLabel(date = new Date()) {
  const ist = new Date(date.getTime() + 5.5 * 3600 * 1000);
  const start = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}

// "BILL-MCW/001/26-27" style: counter restarts at 001 each financial year.
export async function nextFyNumber(prefix: string, sequenceName: string, date = new Date()) {
  const fy = financialYearLabel(date);
  const seq = await getNextSequence(`${sequenceName}-FY${fy}`);
  return `${prefix}${String(seq).padStart(3, "0")}/${fy}`;
}
