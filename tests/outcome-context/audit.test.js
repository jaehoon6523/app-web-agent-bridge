import test from "node:test";
import { exercise } from "./fixture.js";
import { audit } from "./audit-fixture.js";

for (const [id,fault] of [["A01","clean"],["A02","rework"],["A03","unsent"]]) {
  test(id+" "+fault,t=>exercise(id,f=>audit(t,f,fault),{},true));
}
