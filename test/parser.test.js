import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import * as d3 from "d3";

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
const { arenaFromType, arenaToString, arenaToTree, getArenaColor, getArenaColorStops, getArenaBackgroundRegions, getArenaLabelParts } = await import("../dist/arena.js");

test("builds an arena from parsed type text", () => {
  assert.deepEqual(arenaFromType(parseType("(nat x unit) -> nat")), {
    kind: "FunctionArena",
    parameter: {
      kind: "ProductArena",
      left: { kind: "NatArena", id: 1 },
      right: { kind: "UnitArena", id: 2 },
    },
    result: { kind: "NatArena", id: 3 },
  });
});

test("keeps repeated arena strings distinct and punctuation unidentified", () => {
  const pieces = arenaToString(arenaFromType(parseType("nat -> nat")));
  assert.deepEqual(pieces, [
    { string: "(" },
    { string: "Nat", id: 1 },
    { string: "=>" },
    { string: "Nat", id: 2 },
    { string: ")" },
  ]);
  assert.notEqual(getArenaColor(1), getArenaColor(2));
});

test("displays product arenas with the tensor product symbol", () => {
  assert.deepEqual(arenaToString(arenaFromType(parseType("nat x unit"))), [
    { string: "(" },
    { string: "Nat", id: 1 },
    { string: "\u2297" },
    { string: "1", id: 2 },
    { string: ")" },
  ]);
});

test("uses distinguishable categorical backgrounds and cycles the palette", () => {
  const palette = ["#91cef0", "#59c0a4", "#f5ed84", "#dea8c6"];
  palette.forEach((color, index) => {
    assert.equal(getArenaColor(index + 1), color);
    assert.equal(getArenaColor(index + 1 + palette.length), color);
  });
});

test("distinguishes Q/A and O/P roles for rendering", () => {
  const tree = arenaToTree(arenaFromType(parseType("nat -> unit")));
  const parameter = tree.children[0];
  const result = parameter.children[0];
  assert.equal(tree.qa, "answer");
  assert.equal(parameter.qa, "question");
  assert.equal(result.qa, "answer");
  assert.equal(tree.op, "proponent");
  assert.equal(parameter.op, "opponent");
  assert.equal(result.op, "proponent");
});

test("stores singleton and paired tree IDs in left-to-right order", () => {
  assert.deepEqual(arenaToTree(arenaFromType(parseType("nat"))).ids, [1]);
  assert.deepEqual(arenaToTree(arenaFromType(parseType("nat x unit"))).ids, [1, 2]);
  const tree = arenaToTree(arenaFromType(parseType("(nat x unit) -> nat")));
  assert.deepEqual(tree.children[0].ids, [1, 2]);
  assert.deepEqual(tree.children[0].children[0].ids, [3]);
});

test("adds ID subscripts only to metavariable labels", () => {
  assert.deepEqual(getArenaLabelParts(arenaToTree(arenaFromType(parseType("nat")))), [
    { text: "n" }, { text: "1", subscript: true },
  ]);
  assert.deepEqual(getArenaLabelParts(arenaToTree(arenaFromType(parseType("unit")))), [
    { text: "()" },
  ]);
  assert.deepEqual(getArenaLabelParts(arenaToTree(arenaFromType(parseType("nat -> unit")))), [
    { text: "*" },
  ]);
  assert.deepEqual(getArenaLabelParts({ label: "n", ids: [12] }), [
    { text: "n" }, { text: "12", subscript: true },
  ]);
  assert.deepEqual(getArenaLabelParts({ label: "n" }), [{ text: "n" }]);
});

test("matches pair subscripts by position including units and missing IDs", () => {
  const cases = [
    ["unit x nat", [
      { text: "<" }, { text: "()" }, { text: ", " },
      { text: "n" }, { text: "2", subscript: true }, { text: ">" },
    ]],
    ["nat x unit", [
      { text: "<" }, { text: "n" }, { text: "1", subscript: true },
      { text: ", " }, { text: "()" }, { text: ">" },
    ]],
    ["(nat -> unit) x nat", [
      { text: "<" }, { text: "*" }, { text: ", " },
      { text: "n" }, { text: "3", subscript: true }, { text: ">" },
    ]],
  ];
  for (const [source, expected] of cases) {
    const tree = arenaToTree(arenaFromType(parseType(source)));
    assert.deepEqual(getArenaLabelParts(tree), expected, source);
  }
});

test("matches metavariable subscripts through nested paired IDs", () => {
  for (const source of ["(nat x unit) x nat", "nat x (unit x nat)"]) {
    const tree = arenaToTree(arenaFromType(parseType(source)));
    const parts = getArenaLabelParts(tree);
    assert.deepEqual(parts.filter(part => part.subscript).map(part => part.text), ["1", "3"]);
    assert.equal(parts.filter(part => !part.subscript).map(part => part.text).join(""), tree.label);
  }
});

test("splits paired background colors equally without blending", () => {
  assert.deepEqual(getArenaColorStops([1]), [
    { offset: 0, color: getArenaColor(1) },
    { offset: 1, color: getArenaColor(1) },
  ]);
  assert.deepEqual(getArenaColorStops([1, 2]), [
    { offset: 0, color: getArenaColor(1) },
    { offset: 0.5, color: getArenaColor(1) },
    { offset: 0.5, color: getArenaColor(2) },
    { offset: 1, color: getArenaColor(2) },
  ]);
});

test("preserves nested pairs and recursively splits their colors", () => {
  const tree = arenaToTree(arenaFromType(parseType("(nat x unit) x nat")));
  assert.deepEqual(tree.ids, [[1, 2], 3]);
  assert.deepEqual(arenaToTree(arenaFromType(parseType("nat x (unit x nat)"))).ids, [1, [2, 3]]);
  assert.deepEqual(getArenaColorStops(tree.ids), [
    { offset: 0, color: getArenaColor(1) },
    { offset: 0.25, color: getArenaColor(1) },
    { offset: 0.25, color: getArenaColor(2) },
    { offset: 0.5, color: getArenaColor(2) },
    { offset: 0.5, color: getArenaColor(3) },
    { offset: 1, color: getArenaColor(3) },
  ]);
});

test("keeps missing source IDs uncolored on the correct side", () => {
  const tree = arenaToTree(arenaFromType(parseType("(nat -> unit) x nat")));
  assert.deepEqual(tree.ids, [undefined, 3]);
  assert.deepEqual(getArenaColorStops(tree.ids), [
    { offset: 0, color: "transparent" },
    { offset: 0.5, color: "transparent" },
    { offset: 0.5, color: getArenaColor(3) },
    { offset: 1, color: getArenaColor(3) },
  ]);
});

test("limits function-parameter backgrounds to their own IDs", () => {
  for (const source of ["nat -> unit", "(nat x unit) -> nat", "((nat x unit) x nat) -> unit"]) {
    const data = arenaToTree(arenaFromType(parseType(source)));
    const root = d3.tree().nodeSize([104, 116])(d3.hierarchy(data));
    const parameter = root.children[0];
    const result = parameter.children[0];
    const regions = getArenaBackgroundRegions(root.descendants(), 48);
    const region = regions.find(region => region.ids === parameter.data.ids);

    assert.deepEqual(region, {
      ids: parameter.data.ids,
      x: parameter.x - 48,
      y: parameter.y - 48,
      width: 96,
      height: 96,
    });
    assert.ok(region.y + region.height < result.y - 40);
  }
});

test("backgrounds stop at foreign IDs, missing IDs, and spacers", () => {
  const move = (label, ids, children = []) => ({ label, ids, children, qa: "answer", op: "proponent" });
  const data = move("pair", [[1, 2], 3], [
    move("left", [1]),
    move("right", [2, 3]),
    move("foreign", [4], [move("same ID beyond foreign", [1])]),
    move("unidentified", undefined, [move("same ID beyond unidentified", [2])]),
    move("", [1]),
  ]);
  const root = d3.tree().nodeSize([104, 116])(d3.hierarchy(data));
  const regions = getArenaBackgroundRegions(root.descendants(), 48);
  const region = regions.find(region => region.ids === root.data.ids);
  const owned = [root, root.children[0], root.children[1]];
  const left = d3.min(owned, node => node.x) - 48;
  const top = d3.min(owned, node => node.y) - 48;

  assert.deepEqual(region, {
    ids: root.data.ids,
    x: left,
    y: top,
    width: d3.max(owned, node => node.x) + 48 - left,
    height: d3.max(owned, node => node.y) + 48 - top,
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