import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    const assetUrl = new URL(url);
    if (assetUrl.protocol === "file:" && assetUrl.searchParams.has("raw")) {
      return {
        format: "module",
        source: `export default ${JSON.stringify(readFileSync(assetUrl, "utf8"))};`,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const { parseTerm, parseType } = await import("../dist/parser.js");
const { arenaFromType } = await import("../dist/arena.js");

test("builds an arena from parsed type text", () => {
  assert.deepEqual(arenaFromType(parseType("(nat x unit) -> nat")), {
    kind: "FunctionArena",
    parameter: {
      kind: "ProductArena",
      left: { kind: "NatArena" },
      right: { kind: "UnitArena" },
    },
    result: { kind: "NatArena" },
  });
});

test("parses type precedence and associativity", () => {
  assert.deepEqual(parseType("nat x unit -> nat -> unit"), {
    kind: "FunctionType",
    parameter: {
      kind: "ProductType",
      left: { kind: "NatType" },
      right: { kind: "UnitType" },
    },
    result: {
      kind: "FunctionType",
      parameter: { kind: "NatType" },
      result: { kind: "UnitType" },
    },
  });
});

test("parses application before addition", () => {
  assert.deepEqual(parseTerm("f x 1 + 2"), {
    kind: "Addition",
    left: {
      kind: "Application",
      callee: {
        kind: "Application",
        callee: { kind: "Variable", name: "f" },
        argument: { kind: "Variable", name: "x" },
      },
      argument: { kind: "NumberLiteral", value: 1 },
    },
    right: { kind: "NumberLiteral", value: 2 },
  });
});

test("parses lambdas and parentheses", () => {
  assert.deepEqual(parseTerm(String.raw`\f: nat -> nat. f (1 + 2)`), {
    kind: "Lambda",
    parameter: "f",
    parameterType: {
      kind: "FunctionType",
      parameter: { kind: "NatType" },
      result: { kind: "NatType" },
    },
    body: {
      kind: "Application",
      callee: { kind: "Variable", name: "f" },
      argument: {
        kind: "Addition",
        left: { kind: "NumberLiteral", value: 1 },
        right: { kind: "NumberLiteral", value: 2 },
      },
    },
  });
});

test("reports invalid syntax", () => {
  assert.throws(() => parseTerm("1 +"), SyntaxError);
  assert.throws(() => parseType("nat ->"), SyntaxError);
});