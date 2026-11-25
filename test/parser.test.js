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
const { arenaFromType, arenaToStringAndTree, arenaToTree, getArenaColor, getArenaColorStops, getArenaBackgroundRegions, getArenaLabelParts, indexArenaStringPaths } = await import("../dist/arena.js");

function arenaDisplay(source) {
  const { arenaString, arenaTree } = arenaToStringAndTree(arenaFromType(parseType(source)));
  return { arenaTree, paths: indexArenaStringPaths(arenaString) };
}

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

test("displays product arenas with the tensor product symbol", () => {
  const { arenaString } = arenaToStringAndTree(arenaFromType(parseType("nat x unit")));
  assert.deepEqual(arenaString, [
    { string: "(" },
    { string: "Nat", path: ["left"] },
    { string: "\u2297" },
    { string: "1", path: ["right"] },
    { string: ")" },
  ]);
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

test("assigns display IDs in string order and matches them by path", () => {
  const { arenaTree, paths } = arenaDisplay("(nat x unit) -> nat");
  const [parameter] = arenaTree.children;
  assert.deepEqual(parameter.pair_path.map(paths.getId), [1, 2]);
  assert.equal(paths.getId([...parameter.children[0].path]), 3);
  assert.equal(paths.getId(arenaTree.path), undefined);
});

test("adds ID subscripts only to metavariable labels", () => {
  const cases = [
    ["nat", [{ text: "n" }, { text: "1", subscript: true }]],
    ["unit", [{ text: "*" }]],
    ["nat -> unit", [{ text: "*" }]],
  ];
  for (const [source, expected] of cases) {
    const { arenaTree, paths } = arenaDisplay(source);
    assert.deepEqual(getArenaLabelParts(arenaTree, paths), expected, source);
  }
  assert.deepEqual(getArenaLabelParts({ label: "n", path: [] }, indexArenaStringPaths([])), [{ text: "n" }]);
});

test("matches pair subscripts by position including units and unmatched paths", () => {
  const cases = [
    ["unit x nat", [
      { text: "<" }, { text: "*" }, { text: ", " },
      { text: "n" }, { text: "2", subscript: true }, { text: ">" },
    ]],
    ["nat x unit", [
      { text: "<" }, { text: "n" }, { text: "1", subscript: true },
      { text: ", " }, { text: "*" }, { text: ">" },
    ]],
    ["(nat -> unit) x nat", [
      { text: "<" }, { text: "*" }, { text: ", " },
      { text: "n" }, { text: "3", subscript: true }, { text: ">" },
    ]],
  ];
  for (const [source, expected] of cases) {
    const { arenaTree, paths } = arenaDisplay(source);
    assert.deepEqual(getArenaLabelParts(arenaTree, paths), expected, source);
  }
});

test("matches metavariable subscripts through nested pair paths", () => {
  for (const source of ["(nat x unit) x nat", "nat x (unit x nat)"]) {
    const { arenaTree, paths } = arenaDisplay(source);
    const parts = getArenaLabelParts(arenaTree, paths);
    assert.deepEqual(parts.filter(part => part.subscript).map(part => part.text), ["1", "3"]);
    assert.equal(parts.filter(part => !part.subscript).map(part => part.text).join(""), arenaTree.label);
  }
});

test("splits paired background colors equally without blending", () => {
  const singleton = arenaDisplay("nat");
  const pair = arenaDisplay("nat x unit");
  assert.deepEqual(getArenaColorStops(singleton.arenaTree.path, singleton.paths), [
    { offset: 0, color: getArenaColor(1) },
    { offset: 1, color: getArenaColor(1) },
  ]);
  assert.deepEqual(getArenaColorStops(pair.arenaTree.path, pair.paths), [
    { offset: 0, color: getArenaColor(1) },
    { offset: 0.5, color: getArenaColor(1) },
    { offset: 0.5, color: getArenaColor(2) },
    { offset: 1, color: getArenaColor(2) },
  ]);
});

test("preserves nested pairs and recursively splits their colors", () => {
  for (const [source, firstSplit, secondSplit] of [["(nat x unit) x nat", 0.25, 0.5], ["nat x (unit x nat)", 0.5, 0.75]]) {
    const { arenaTree, paths } = arenaDisplay(source);
    assert.deepEqual(getArenaColorStops(arenaTree.path, paths), [
      { offset: 0, color: getArenaColor(1) },
      { offset: firstSplit, color: getArenaColor(1) },
      { offset: firstSplit, color: getArenaColor(2) },
      { offset: secondSplit, color: getArenaColor(2) },
      { offset: secondSplit, color: getArenaColor(3) },
      { offset: 1, color: getArenaColor(3) },
    ]);
  }
});

test("keeps an unmatched function path uncolored on the correct side", () => {
  const { arenaTree, paths } = arenaDisplay("(nat -> unit) x nat");
  assert.deepEqual(getArenaColorStops(arenaTree.path, paths), [
    { offset: 0, color: "transparent" },
    { offset: 0.5, color: "transparent" },
    { offset: 0.5, color: getArenaColor(3) },
    { offset: 1, color: getArenaColor(3) },
  ]);
});

test("limits function-parameter backgrounds to their own paths", () => {
  for (const source of ["nat -> unit", "(nat x unit) -> nat", "((nat x unit) x nat) -> unit"]) {
    const { arenaTree, paths } = arenaDisplay(source);
    const root = d3.tree().nodeSize([104, 116])(d3.hierarchy(arenaTree));
    const parameter = root.children[0];
    const result = parameter.children[0];
    const regions = getArenaBackgroundRegions(root.descendants(), 48, paths);
    assert.equal(regions.length, 2);
    const region = regions.find(region => region.path === parameter.data.path);

    assert.deepEqual(region, {
      path: parameter.data.path,
      x: parameter.x - 48,
      y: parameter.y - 48,
      width: 96,
      height: 96,
    });
    assert.ok(region.y + region.height < result.y - 40);
  }
});

test("backgrounds stop at foreign paths, unmatched paths, and spacers", () => {
  const move = (label, path, children = []) => ({ label, path, children, qa: "answer", op: "proponent" });
  const { paths } = arenaDisplay("((nat x unit) x nat) -> unit");
  const data = move("pair", ["param"], [
    move("left", ["param", "left", "left"]),
    move("right", ["param", "right"]),
    move("foreign", ["result"], [move("matched beyond foreign", ["param", "left", "left"])]),
    move("unmatched", ["param", "result"], [move("matched beyond unmatched", ["param", "left", "right"])]),
    move("", ["param", "left", "left"]),
  ]);
  const root = d3.tree().nodeSize([104, 116])(d3.hierarchy(data));
  const regions = getArenaBackgroundRegions(root.descendants(), 48, paths);
  const region = regions.find(region => region.path === root.data.path);
  const owned = [root, root.children[0], root.children[1]];
  const left = d3.min(owned, node => node.x) - 48;
  const top = d3.min(owned, node => node.y) - 48;

  assert.deepEqual(region, {
    path: root.data.path,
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