import assert from "node:assert";
import { financialYearLabel } from "./documentNumber";

assert.equal(financialYearLabel(new Date("2027-03-31T18:00:00Z")), "26-27"); // 23:30 IST, 31 Mar
assert.equal(financialYearLabel(new Date("2027-03-31T18:30:00Z")), "27-28"); // 00:00 IST, 1 Apr
assert.equal(financialYearLabel(new Date("2026-12-19T00:00:00Z")), "26-27");
assert.equal(financialYearLabel(new Date("2027-01-05T00:00:00Z")), "26-27");
console.log("financialYearLabel ok");
