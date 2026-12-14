import test from "node:test";
import { exercise } from "./fixture.js";
import { audit } from "./audit-fixture.js";

for (const [id,fault] of [["A04","active"],["A05","format"],["A06","conflict"]]) {
  test(id+" "+fault,t=>exercise(id,f=>audit(t,f,fault),{},true));
}
