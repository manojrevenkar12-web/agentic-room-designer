import { describe, expect, it } from "vitest";
import { AnthropicModel } from "../src/agents/anthropicModel.js";
import { runSeed } from "../src/eval/run.js";

describe("evaluation", () => {
  it("is deterministic for a seed", async () => {
    const a = await runSeed(7, 5);
    const b = await runSeed(7, 5);
    expect(a.rows).toEqual(b.rows);
  });

  it("the platform lets fewer wrong designs reach customers than the model alone", async () => {
    const { rows } = await runSeed(8, 12);
    const get = (id: string) => rows.find((r) => r.design === id)!;
    expect(get("platform").escapedPct).toBeLessThan(get("model_alone").escapedPct);
    expect(get("platform").wrongDimsPct).toBeLessThan(get("model_alone").wrongDimsPct);
    expect(get("platform").failedDeliveriesPer100).toBeLessThanOrEqual(
      get("no_delivery").failedDeliveriesPer100,
    );
  });
});

describe("live model adapter", () => {
  it("sends a forced tool call and validates the answer", async () => {
    let sent: { tool_choice: { name: string }; model: string } | null = null;
    const fake = (async (_url: string, init: { body: string }) => {
      sent = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          content: [
            {
              type: "tool_use",
              input: {
                title: "Nordhem Oslo sofa 3-seat",
                dims: { w: 84.3, d: 36.2, h: 31.9 },
                unit: "in",
                variant: "3-seat",
                packageDims: null,
                flatpack: false,
                price: 1299,
                diagonal: null,
              },
            },
          ],
          usage: { input_tokens: 300, output_tokens: 60 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const m = new AnthropicModel({ apiKey: "test", model: "claude-test", fetchImpl: fake });
    const out = await m.run({
      kind: "extract_page",
      strict: true,
      page: {
        id: "p",
        url: "https://x/p",
        domain: "x",
        title: "t",
        text: 'Dimensions: 84.3" W x 36.2" D x 31.9" H',
      },
    });
    expect(out.unit).toBe("in");
    expect(out.dims?.w).toBe(84.3);
    expect(sent!.tool_choice.name).toBe("record_product_facts");
    expect(m.usage().calls).toBe(1);
  });

  it("rejects an answer that breaks the schema", async () => {
    const fake = (async () =>
      new Response(JSON.stringify({ content: [{ type: "tool_use", input: { title: 3 } }] }), {
        status: 200,
      })) as unknown as typeof fetch;
    const m = new AnthropicModel({ apiKey: "test", model: "claude-test", fetchImpl: fake });
    await expect(
      m.run({
        kind: "extract_page",
        strict: true,
        page: { id: "p", url: "u", domain: "d", title: "t", text: "" },
      }),
    ).rejects.toThrow();
  });

  it("refuses photo tasks", async () => {
    const m = new AnthropicModel({
      apiKey: "test",
      model: "claude-test",
      fetchImpl: (async () => new Response("{}")) as unknown as typeof fetch,
    });
    await expect(
      m.run({ kind: "read_photo", homeId: "h", photo: { id: "p", walls: [0], kind: "room" } }),
    ).rejects.toThrow(/simulated/);
  });
});
