/**
 * Flow units are addressable: `flow:<id>` parses, resolves to the flow file, and has a contract, so
 * the address `catalog_units` lists for a flow is one every addressed tool accepts.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  buildGraph,
  buildUnitContractSchema,
  catalogUnits,
  parseAddress,
  resolveAddressOrThrow,
  scanProject,
} from "../src/index.ts";
import {
  cleanupFlowProjects,
  DERIVE_SOURCE,
  flowProject,
  flowSource,
  REFUND_FLOW,
} from "./helpers/flow-fixture.ts";

afterEach(cleanupFlowProjects);

describe("flow addresses", () => {
  it("parses, resolves and builds the contract of a listed flow address", async () => {
    /** Scanned project with the refund flow. */
    const project = await scanProject(
      flowProject({
        "flows/refund.ts": flowSource(REFUND_FLOW),
        "derives/needs-approval.ts": DERIVE_SOURCE,
      }),
    );
    /** Graph of the project. */
    const graph = buildGraph(project);
    /** Address the catalog lists for the flow. */
    const listed = catalogUnits(project, { kind: "flow" }).items[0]?.address;
    expect(listed).toBe("flow:refund");
    expect(parseAddress("flow:refund").kind).toBe("flow");
    expect(
      resolveAddressOrThrow(project, graph, "flow:refund").loc.file,
    ).toContain("flows/refund.ts");
    expect(buildUnitContractSchema(project, graph, "flow:refund").address).toBe(
      "flow:refund",
    );
  });
});
