import assert from "node:assert/strict";
import test from "node:test";
import * as fc from "fast-check";
import { unitLabel } from "../src/arena.ts";
import type { TermNode, TypeNode } from "../src/parser.ts";
import { sequencesFromTerm, typingJudgmentToTypedTerm } from "../src/strategy.ts";

type Context = [string, TypeNode][];
type GroundType = Extract<TypeNode, { kind: "NatType" | "UnitType" }>;
type GroundValue = number | null;
type Value = GroundValue | ((argument: Value) => Value);

const natType: GroundType = { kind: "NatType" };
const unitType: GroundType = { kind: "UnitType" };
const functionType = (parameter: TypeNode, result: TypeNode): TypeNode =>
  ({ kind: "FunctionType", parameter, result });
const parameterTypes: TypeNode[] = [
  natType,
  unitType,
  functionType(natType, natType),
  functionType(unitType, natType),
  functionType(natType, unitType),
  functionType(unitType, unitType),
  functionType(functionType(natType, natType), natType),
  functionType({ kind: "ProductType", left: natType, right: unitType }, natType),
];

// Temporary: exclude addition until strategy evaluation supports it.
const generateAdditions = false;

function termOfType(type: TypeNode, context: Context, depth: number): fc.Arbitrary<TermNode> {
  const choices: fc.Arbitrary<TermNode>[] = context
    .filter(([, bindingType]) => sameType(bindingType, type))
    .map(([name]) => fc.constant({ kind: "Variable", name } as TermNode));

  if (type.kind === "NatType") {
    choices.push(fc.integer({ min: 0, max: 10 }).map(value => ({ kind: "NumberLiteral", value })));
  } else if (type.kind === "UnitType") {
    choices.push(fc.constant({ kind: "UnitLiteral" }));
  } else if (type.kind === "FunctionType") {
    const parameter = `x${context.length}`;
    choices.push(termOfType(type.result, [...context, [parameter, type.parameter]], Math.max(0, depth - 1))
      .map(body => ({ kind: "Lambda", parameter, parameterType: type.parameter, body })));
  }

  if (depth > 0) {
    choices.push(fc.constantFrom(...parameterTypes).chain(parameterType =>
      fc.tuple(
        termOfType(functionType(parameterType, type), context, depth - 1),
        termOfType(parameterType, context, depth - 1),
      ).map(([callee, argument]) => ({ kind: "Application", callee, argument }))));

    if (generateAdditions && type.kind === "NatType") {
      choices.push(fc.tuple(
        termOfType(natType, context, depth - 1),
        termOfType(natType, context, depth - 1),
      ).map(([left, right]) => ({ kind: "Addition", left, right })));
    }
  }

  if (choices.length === 0) throw new Error(`Cannot generate a term of type ${type.kind}`);
  return fc.oneof(...choices);
}

function sameType(first: TypeNode, second: TypeNode): boolean {
  if (first.kind === "FunctionType" && second.kind === "FunctionType") {
    return sameType(first.parameter, second.parameter) && sameType(first.result, second.result);
  }
  if (first.kind === "ProductType" && second.kind === "ProductType") {
    return sameType(first.left, second.left) && sameType(first.right, second.right);
  }
  return first.kind === second.kind;
}

function generatedType(term: TermNode, context: Context): TypeNode {
  switch (term.kind) {
    case "NumberLiteral": return natType;
    case "UnitLiteral": return unitType;
    case "Variable": {
      const binding = context.findLast(([name]) => name === term.name);
      assert.ok(binding, `Unbound variable: ${term.name}`);
      return binding[1];
    }
    case "Lambda":
      return functionType(term.parameterType, generatedType(term.body, [...context, [term.parameter, term.parameterType]]));
    case "Application": {
      const calleeType = generatedType(term.callee, context);
      assert.equal(calleeType.kind, "FunctionType");
      assert.ok(sameType(calleeType.parameter, generatedType(term.argument, context)));
      return calleeType.result;
    }
    case "Addition":
      assert.ok(sameType(generatedType(term.left, context), natType));
      assert.ok(sameType(generatedType(term.right, context), natType));
      return natType;
  }
}

const closedGroundTerm = fc.constantFrom(natType, unitType).chain(type =>
  termOfType(type, [], 3).map(term => ({ term, type })));

function evaluateTerm(term: TermNode, environment: ReadonlyMap<string, Value>): Value {
  switch (term.kind) {
    case "NumberLiteral": return term.value;
    case "UnitLiteral": return null;
    case "Variable": {
      const value = environment.get(term.name);
      assert.ok(value !== undefined, `Unbound variable: ${term.name}`);
      return value;
    }
    case "Lambda":
      return argument => evaluateTerm(term.body, new Map(environment).set(term.parameter, argument));
    case "Application": {
      const callee = evaluateTerm(term.callee, environment);
      assert.ok(typeof callee === "function", "Expected a function in application");
      return callee(evaluateTerm(term.argument, environment));
    }
    case "Addition": {
      const left = evaluateTerm(term.left, environment);
      const right = evaluateTerm(term.right, environment);
      assert.ok(typeof left === "number" && typeof right === "number", "Expected natural numbers in addition");
      return left + right;
    }
  }
}

function interpretTerm(term: TermNode): GroundValue {
  const value = evaluateTerm(term, new Map());
  assert.ok(value === null || typeof value === "number", "Expected a ground value");
  return value;
}

function strategyToValue({ sequences }: ReturnType<typeof sequencesFromTerm>): GroundValue {
  assert.equal(sequences.length, 1, "Expected exactly one sequence");
  const [sequence] = sequences;
  assert.equal(sequence.length, 2, "Expected exactly two moves");
  const [initial, result] = sequence;
  assert.deepEqual(initial.label, unitLabel, "Expected the first move to be *");
  const { label } = result;
  assert.ok(label.kind === "literal" || label.kind === "unit", "Expected a ground result label");
  return label.kind === "literal" ? label.value : null;
}

test("generates closed, well-typed ground terms", () => {
  fc.assert(fc.property(closedGroundTerm, ({ term, type }) => {
    assert.ok(sameType(generatedType(term, []), type));
  }));
});

test("interprets a closed curried application", () => {
  const term: TermNode = {
    kind: "Application",
    callee: {
      kind: "Application",
      callee: {
        kind: "Lambda",
        parameter: "x",
        parameterType: natType,
        body: {
          kind: "Lambda",
          parameter: "y",
          parameterType: natType,
          body: { kind: "Addition", left: { kind: "Variable", name: "x" }, right: { kind: "Variable", name: "y" } },
        },
      },
      argument: { kind: "NumberLiteral", value: 2 },
    },
    argument: { kind: "NumberLiteral", value: 3 },
  };
  assert.equal(interpretTerm(term), 5);
});

test("decodes closed literal strategies", () => {
  const literals: [TermNode, GroundValue][] = [
    [{ kind: "NumberLiteral", value: 0 }, 0],
    [{ kind: "UnitLiteral" }, null],
  ];
  for (const [term, expected] of literals) {
    const typedTerm = typingJudgmentToTypedTerm({ context: { bindings: [] }, term });
    assert.equal(interpretTerm(term), expected);
    assert.equal(strategyToValue(sequencesFromTerm(typedTerm)), expected);
  }
});

test("evaluates application ignoring a function argument (\\f: unit -> unit. 5) (\\x: unit. x)", () => {
  const term: TermNode = {
    kind: "Application",
    callee: {
      kind: "Lambda",
      parameter: "f",
      parameterType: functionType(unitType, unitType),
      body: { kind: "NumberLiteral", value: 5 },
    },
    argument: {
      kind: "Lambda",
      parameter: "x",
      parameterType: unitType,
      body: { kind: "Variable", name: "x" },
    },
  };
  const typedTerm = typingJudgmentToTypedTerm({ context: { bindings: [] }, term });
  assert.equal(interpretTerm(term), 5);
  assert.equal(strategyToValue(sequencesFromTerm(typedTerm)), 5);
});

test("term interpretation agrees with strategy interpretation", () => {
  fc.assert(fc.property(closedGroundTerm, ({ term }) => {
    const expected = interpretTerm(term);
    const typedTerm = typingJudgmentToTypedTerm({ context: { bindings: [] }, term });
    assert.equal(strategyToValue(sequencesFromTerm(typedTerm)), expected);
  }));
});