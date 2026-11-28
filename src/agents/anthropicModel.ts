/**
 * A live model behind the same Model interface, for the text tasks: reading product pages, picking
 * products and planning walls. Each task is a forced tool call with a JSON schema, and the answer is
 * validated with zod before any agent sees it. Photo tasks need real images, so they are not offered
 * here; the evaluation runs on the simulated model.
 */
import { z } from "zod";
import type { Model, ModelOutput, ModelTask, Usage } from "../core/env.js";
import { CATEGORIES } from "../core/types.js";

const num = z.number().finite();
const partialDims = z.object({ w: num.optional(), d: num.optional(), h: num.optional() }).nullable();

export const PageFactsSchema = z.object({
  title: z.string(),
  dims: partialDims,
  unit: z.enum(["cm", "in"]).nullable(),
  variant: z.string().nullable(),
  packageDims: partialDims,
  flatpack: z.boolean().nullable(),
  price: num.nullable(),
  diagonal: num.nullable(),
});

const PicksSchema = z.object({
  picks: z.array(z.object({ category: z.enum(CATEGORIES), productId: z.string() })),
});
const IntentsSchema = z.object({
  intents: z.array(
    z.object({
      key: z.string(),
      wall: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).nullable(),
      note: z.string(),
    }),
  ),
});

const dimsJson = {
  type: ["object", "null"],
  properties: { w: { type: "number" }, d: { type: "number" }, h: { type: "number" } },
  description: "Only values the page states. Leave a key out when the page does not state it.",
};

const TOOLS = {
  extract_page: {
    name: "record_product_facts",
    description:
      "Record what a product page states. Never estimate or infer a value that is not on the page.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        dims: dimsJson,
        unit: { type: ["string", "null"], enum: ["cm", "in", null] },
        variant: {
          type: ["string", "null"],
          description: "size or variant label exactly as the page states it",
        },
        packageDims: dimsJson,
        flatpack: { type: ["boolean", "null"] },
        price: { type: ["number", "null"] },
        diagonal: { type: ["number", "null"], description: "diagonal depth, if stated" },
      },
      required: ["title", "dims", "unit", "variant", "packageDims", "flatpack", "price", "diagonal"],
    },
  },
  pick_products: {
    name: "pick_products",
    description: "Pick one product per requested category that fits the brief's style and budget.",
    input_schema: {
      type: "object",
      properties: {
        picks: {
          type: "array",
          items: {
            type: "object",
            properties: { category: { type: "string" }, productId: { type: "string" } },
            required: ["category", "productId"],
          },
        },
      },
      required: ["picks"],
    },
  },
  plan_intents: {
    name: "plan_walls",
    description:
      "Say which wall (0 south, 1 east, 2 north, 3 west) each piece should stand against, or null when it belongs to another piece.",
    input_schema: {
      type: "object",
      properties: {
        intents: {
          type: "array",
          items: {
            type: "object",
            properties: {
              key: { type: "string" },
              wall: { type: ["integer", "null"] },
              note: { type: "string" },
            },
            required: ["key", "wall", "note"],
          },
        },
      },
      required: ["intents"],
    },
  },
} as const;

type TextTask = Extract<ModelTask, { kind: "extract_page" | "pick_products" | "plan_intents" }>;

function prompt(task: TextTask): string {
  switch (task.kind) {
    case "extract_page":
      return `Read this product page and record what it states.\n\n<page url="${task.page.url}">\n${task.page.text}\n</page>`;
    case "pick_products":
      return `Brief: ${JSON.stringify(task.brief)}\nDo not pick: ${JSON.stringify(task.avoid)}\nCandidates:\n${task.candidates.map((c) => JSON.stringify(c)).join("\n")}`;
    case "plan_intents":
      return `Room (cm): ${JSON.stringify(task.room)}\nPieces: ${JSON.stringify(task.items)}\nBrief: ${JSON.stringify(task.brief)}`;
  }
}

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** € per million tokens, for the usage report */
  priceIn?: number;
  priceOut?: number;
}

export class AnthropicModel implements Model {
  readonly name: string;
  private u: Usage = { calls: 0, tokensIn: 0, tokensOut: 0, costEur: 0, ms: 0 };

  constructor(private readonly o: AnthropicOptions) {
    this.name = o.model;
  }

  usage(): Usage {
    return { ...this.u };
  }

  async run<T extends ModelTask>(task: T): Promise<ModelOutput<T["kind"]>> {
    if (task.kind !== "extract_page" && task.kind !== "pick_products" && task.kind !== "plan_intents") {
      throw new Error(`${task.kind} needs real photos or a layout; run it on the simulated model`);
    }
    const tool = TOOLS[task.kind];
    const started = Date.now();
    const res = await (this.o.fetchImpl ?? fetch)(
      `${this.o.baseUrl ?? "https://api.anthropic.com"}/v1/messages`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.o.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.o.model,
          max_tokens: 1024,
          tools: [tool],
          tool_choice: { type: "tool", name: tool.name },
          messages: [{ role: "user", content: prompt(task) }],
        }),
      },
    );
    if (!res.ok) throw new Error(`model call failed: ${res.status} ${await res.text()}`);
    const body = (await res.json()) as {
      content: Array<{ type: string; input?: unknown }>;
      usage?: { input_tokens: number; output_tokens: number };
    };
    const input = body.content.find((c) => c.type === "tool_use")?.input;
    this.u.calls++;
    this.u.tokensIn += body.usage?.input_tokens ?? 0;
    this.u.tokensOut += body.usage?.output_tokens ?? 0;
    this.u.costEur +=
      ((body.usage?.input_tokens ?? 0) * (this.o.priceIn ?? 2.8) +
        (body.usage?.output_tokens ?? 0) * (this.o.priceOut ?? 14)) /
      1e6;
    this.u.ms += Date.now() - started;
    switch (task.kind) {
      case "extract_page":
        return PageFactsSchema.parse(input) as ModelOutput<T["kind"]>;
      case "pick_products":
        return PicksSchema.parse(input).picks as ModelOutput<T["kind"]>;
      case "plan_intents":
        return IntentsSchema.parse(input).intents as ModelOutput<T["kind"]>;
    }
  }
}
