import assert from "node:assert/strict";
import test from "node:test";

import { parseTerm, parseType } from "./parser.ts";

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