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

const { parseTerm, parseType, parseTypingJudgment } = await import("../dist/parser.js");
const { arenaFromType, arenaToStringAndTree, arenaToTree, getArenaColor, getArenaColorStops, getArenaBackgroundRegions, getLabelParts, indexArenaStringPaths, labelToString, typeToStringParts, unitLabel } = await import("../dist/arena.js");
const { allInterleavings, arenaStrings, arenaTreesFromTerm, evalSequencesFromTypes, initLegalityState, maximalSequences, sequencesFromTerm, solveConstraints, typedTermToStrategyString, typingJudgmentToStringParts, typingJudgmentToTypedTerm } = await import("../dist/strategy.js");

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
  assert.deepEqual(["left", "right"].map(side => paths.getId([...parameter.path, side])), [1, 2]);
  assert.equal(paths.getId([...parameter.children[0].path]), 3);
  assert.equal(paths.getId(arenaTree.path), undefined);
});

test("uses the variable ID as a subscript, including zero", () => {
  assert.deepEqual(getLabelParts({ kind: "natVar", index: 0 }), [
    { text: "n" }, { text: "0", subscript: true },
  ]);
  assert.deepEqual(getLabelParts(unitLabel), [{ text: "*" }]);
  assert.deepEqual(getLabelParts({ kind: "literal", value: 42 }), [{ text: "42" }]);
});

test("reuses the variable ID for both occurrences in a nested label", () => {
  const variable = { kind: "natVar", index: 42 };
  const label = {
    kind: "pair",
    left: variable,
    right: { kind: "pair", left: { kind: "literal", value: 42 }, right: variable },
  };
  assert.deepEqual(getLabelParts(label), [
    { text: "<" }, { text: "n" }, { text: "42", subscript: true }, { text: ", " },
    { text: "<" }, { text: "42" }, { text: ", " },
    { text: "n" }, { text: "42", subscript: true }, { text: ">" }, { text: ">" },
  ]);
});

test("uses each variable ID in nested arena labels", () => {
  for (const [source, formatted] of [["(nat x unit) x nat", "<<n, *>, n>"], ["nat x (unit x nat)", "<n, <*, n>>"]]) {
    const { label } = arenaToTree(arenaFromType(parseType(source)));
    const { left, right } = label;
    const variables = left.kind === "pair" ? [left.left, right] : [left, right.right];
    const parts = getLabelParts(label);
    assert.deepEqual(parts.filter(part => part.subscript).map(part => part.text), variables.map(variable => String(variable.index)));
    assert.equal(parts.filter(part => !part.subscript).map(part => part.text).join(""), formatted);
    assert.equal(labelToString(label), formatted);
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
  const move = (path, children = []) => ({ label: unitLabel, path, children, qa: "answer", op: "proponent" });
  const { paths } = arenaDisplay("((nat x unit) x nat) -> unit");
  const data = move(["param"], [
    move(["param", "left", "left"]),
    move(["param", "right"]),
    move(["result"], [move(["param", "left", "left"])]),
    move(["param", "result"], [move(["param", "left", "right"])]),
    { ...move(["param", "left", "left"]), spacer: true },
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

test("evaluates separate argument and result arena types", () => {
  for (const [resultType, resultKind] of [["nat", "natVar"], ["unit", "unit"]]) {
    const { sequences } = evalSequencesFromTypes(parseType("nat"), parseType(resultType));
    assert.deepEqual(sequences.map(seq => seq.length), [2, 4]);

    const maximal = maximalSequences(sequences);
    assert.equal(maximal.length, 1);
    const [context, request, answer, result] = maximal[0];
    assert.deepEqual(maximal[0].map(move => move.node.path), [
      ["param"], ["param", "left", "param"], ["param", "left", "result"], ["result"],
    ]);
    assert.deepEqual(maximal[0].map(move => move.back_edge), [undefined, 0, 1, undefined]);
    assert.equal(request.label.kind, "natVar");
    assert.equal(result.label.kind, resultKind);
    assert.deepEqual(context.label.right, request.label);
    assert.deepEqual(answer.label, result.label);
  }
});

test("evaluates higher-order function arguments and results with deterministic copycat", () => {
  const hoArgAll = evalSequencesFromTypes(parseType("unit -> unit"), parseType("nat")).sequences;
  assert.equal(hoArgAll.length, 5);
  assert.ok(hoArgAll.every(seq => seq.length % 2 === 0 && initLegalityState(seq)));
  const hoArg = maximalSequences(hoArgAll);
  assert.deepEqual(
    hoArg.map(seq => seq.map(move => [move.node.path.join("."), move.back_edge])),
    [
      [
        ["param", undefined],
        ["param.left.param", 0],
        ["param.left.param.param", 1],
        ["param.right.param", 0],
        ["param.right.result", 3],
        ["param.left.param.result", 2],
        ["param.left.result", 1],
        ["result", undefined],
      ],
      [
        ["param", undefined],
        ["param.left.param", 0],
        ["param.left.result", 1],
        ["result", undefined],
      ],
    ],
  );

  const hoResultAll = evalSequencesFromTypes(parseType("nat"), parseType("nat -> nat")).sequences;
  assert.deepEqual(hoResultAll.map(seq => seq.length), [2, 4, 6, 8]);
  assert.ok(hoResultAll.every(seq => initLegalityState(seq)));
  const hoResult = maximalSequences(hoResultAll);
  assert.equal(hoResult.length, 1);
  assert.deepEqual(
    hoResult[0].map(move => [move.node.path.join("."), move.back_edge]),
    [
      ["param", undefined],
      ["param.left.param", 0],
      ["param.left.result", 1],
      ["result", undefined],
      ["result.param", 3],
      ["param.left.result.param", 2],
      ["param.left.result.result", 5],
      ["result.result", 4],
    ],
  );

  const hoBothAll = evalSequencesFromTypes(parseType("unit -> unit"), parseType("unit -> unit")).sequences;
  assert.equal(hoBothAll.length, 12);
  assert.ok(hoBothAll.every(seq => seq.length % 2 === 0 && initLegalityState(seq)));
  assert.equal(maximalSequences(hoBothAll).length, 3);
});

test("enumerates interleavings for a typed term's context and result arenas", () => {
  const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment("f: nat -> nat |- f"));
  const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
  const sequences = allInterleavings(contextArenaTree, resultArenaTree);

  assert.ok(sequences.length > 1);
  assert.ok(sequences.every(sequence => sequence[0].node === contextArenaTree));
});

test("solves transitive variable constraints toward the left representative", () => {
  const firstEquality = { kind: "var", k: [0, 1] };
  const secondEquality = { kind: "var", k: [1, 2] };
  const representative = { kind: "natVar", index: 0 };
  const expected = new Map([[0, representative], [1, representative], [2, representative]]);

  assert.deepEqual(solveConstraints([]), new Map());
  assert.deepEqual(solveConstraints([firstEquality, secondEquality]), expected);
  assert.deepEqual(solveConstraints([secondEquality, firstEquality]), expected);
});

test("keeps the first representative for cyclic constraints", () => {
  for (const [first, second] of [[0, 1], [1, 0]]) {
    const representative = { kind: "natVar", index: first };
    assert.deepEqual(solveConstraints([
      { kind: "var", k: [first, second] },
      { kind: "var", k: [second, first] },
    ]), new Map([[first, representative], [second, representative]]));
  }
});

test("propagates literal constraints across merged variables", () => {
  const literal = { kind: "literal", value: 0 };
  assert.deepEqual(solveConstraints([
    { kind: "value", k: [2, 0] },
    { kind: "var", k: [0, 1] },
    { kind: "var", k: [1, 2] },
    { kind: "value", k: [0, 0] },
    { kind: "value", k: [3, 5] },
  ]), new Map([[0, literal], [1, literal], [2, literal], [3, { kind: "literal", value: 5 }]]));
});

test("rejects conflicting literal constraints after merging variables", () => {
  assert.equal(solveConstraints([
    { kind: "value", k: [0, 0] },
    { kind: "value", k: [1, 1] },
    { kind: "var", k: [0, 1] },
  ]), undefined);
});

test("uses exact type source text and preserves its arena paths", () => {
  const source = "(( nat )xunit) \t->\n(nat->nat)";
  const parts = typeToStringParts(parseType(source));

  assert.equal(parts.map(part => part.string).join(""), source);
  assert.deepEqual(parts.filter(part => part.path !== undefined), [
    { string: "nat", path: ["param", "left"] },
    { string: "unit", path: ["param", "right"] },
    { string: "nat", path: ["result", "param"] },
    { string: "nat", path: ["result", "result"] },
  ]);
});

test("maps nonempty contexts without an extra unit arena", () => {
  for (const [source, expectedType] of [
    ["|- 0", "unit"],
    ["value: nat |- value", "nat"],
    ["value: nat x unit |- value", "nat x unit"],
    ["f: nat -> unit, value: nat, last: unit |- last", "((nat -> unit) x nat) x unit"],
  ]) {
    const { contextType } = typingJudgmentToTypedTerm(parseTypingJudgment(source));
    assert.deepEqual(arenaFromType(contextType), arenaFromType(parseType(expectedType)));
  }
});

test("copies a singleton context or the selected component of a larger context", () => {
  for (const [source, components, copyPath] of [
    ["x: nat |- x", [], ["param"]],
    ["x: nat, y: nat |- x", ["left"], ["param", "pleft"]],
    ["x: nat, y: nat |- y", ["right"], ["param", "pright"]],
    ["x: nat, y: nat, z: unit |- x", ["left", "left"], ["param", "left", "pleft"]],
  ]) {
    const { sequences } = sequencesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(source)));
    assert.equal(sequences.length, 1, source);
    const [contextMove, resultMove] = sequences[0];
    assert.deepEqual(resultMove.label, components.reduce((label, component) => label[component], contextMove.label));
    assert.deepEqual(resultMove.copyPath, copyPath);
  }
});

test("copies higher-order and product variables across all legal opponent branches", () => {
  const hoAll = sequencesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("f: (unit -> unit) -> nat |- f"))).sequences;
  assert.equal(hoAll.length, 6);
  assert.ok(hoAll.every(seq => seq.length % 2 === 0 && initLegalityState(seq)));
  const ho = maximalSequences(hoAll);
  assert.deepEqual(
    ho.map(seq => seq.map(move => [move.node.path.join("."), move.back_edge])),
    [
      [
        ["param", undefined],
        ["result", undefined],
        ["result.param", 1],
        ["param.param", 0],
        ["param.param.param", 3],
        ["result.param.param", 2],
        ["result.param.result", 5],
        ["param.param.result", 4],
        ["param.result", 3],
        ["result.result", 2],
      ],
      [
        ["param", undefined],
        ["result", undefined],
        ["result.param", 1],
        ["param.param", 0],
        ["param.result", 3],
        ["result.result", 2],
      ],
    ],
  );

  const productAll = sequencesFromTerm(
    typingJudgmentToTypedTerm(parseTypingJudgment("x: (nat -> nat) x (unit -> unit) |- x")),
  ).sequences;
  assert.ok(productAll.every(seq => seq.length % 2 === 0 && initLegalityState(seq)));
  const product = maximalSequences(productAll);
  assert.equal(product.length, 2);
  assert.ok(product.every(seq => seq.length === 10));
});

test("curries a closed lambda from its parameter arena", () => {
  for (const [parameterType, labelKind] of [["nat", "natVar"], ["(nat x unit)", "pair"]]) {
    const source = `|- \\x: ${parameterType}. x`;
    const { contextArena, resultArena, sequences } = sequencesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(source)));
    assert.deepEqual(contextArena.label, unitLabel);
    assert.deepEqual(sequences.map(seq => seq.length), [2, 4]);
    const [maximal] = maximalSequences(sequences);
    const [contextMove, , parameterMove, resultMove] = maximal;
    assert.deepEqual(contextMove.label, unitLabel);
    assert.equal(parameterMove.node, resultArena.children[0]);
    assert.equal(parameterMove.label.kind, labelKind);
    assert.deepEqual(resultMove.label, parameterMove.label);
    assert.deepEqual(resultMove.node.path, ["result", "result"]);
    assert.deepEqual(resultMove.copyPath, ["result", "param"]);
  }
});

test("curries nested moves without losing their justifiers", () => {
  for (const [source, expected] of [
    [String.raw`|- \x: nat. \y: nat. ()`, [undefined, undefined, 1, 2, 3, 4]],
    [String.raw`|- \f: nat -> nat. f 2`, [undefined, undefined, 1, 2, 3, 2]],
    [String.raw`f: nat -> nat |- \x: nat. f 2`, [undefined, undefined, 1, 0, 3, 2]],
  ]) {
    const { sequences } = sequencesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(source)));
    assert.deepEqual(sequences.map(seq => seq.length), [2, 4, 6], source);
    assert.ok(sequences.every(seq => initLegalityState(seq)), source);
    const maximal = maximalSequences(sequences);
    assert.equal(maximal.length, 1, source);
    assert.deepEqual(maximal[0].map(move => move.back_edge), expected, source);
  }
});

test("computes strategy for (\\f: unit -> unit. 5) (\\x: unit. x)", () => {
  const source = String.raw`|- (\f: unit -> unit. 5) (\x: unit. x)`;
  const { sequences } = sequencesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(source)));

  assert.equal(sequences.length, 1);
  const [sequence] = sequences;
  assert.deepEqual(sequence.map(move => move.node.path), [["param"], ["result"]]);
  assert.deepEqual(sequence.map(move => move.label), [unitLabel, { kind: "literal", value: 5 }]);
  assert.deepEqual(sequence.map(move => move.back_edge), [undefined, undefined]);
  assert.ok(initLegalityState(sequence));
});

test("computes strategy for (\\f: nat -> nat. f (f 0)) (\\x: nat. x)", () => {
  const source = String.raw`|- (\f: nat -> nat. f (f 0)) (\x: nat. x)`;
  const { sequences } = sequencesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(source)));

  assert.equal(sequences.length, 1);
  const [sequence] = sequences;
  assert.deepEqual(sequence.map(move => move.node.path), [["param"], ["result"]]);
  assert.deepEqual(sequence.map(move => move.label), [unitLabel, { kind: "literal", value: 0 }]);
  assert.deepEqual(sequence.map(move => move.back_edge), [undefined, undefined]);
  assert.ok(initLegalityState(sequence));
});

test("evaluates applications that ignore higher-order arguments via even-prefix-closed strategies", () => {
  const nestedSource = String.raw`|- (\f: (unit -> unit) -> nat. \g: unit -> unit. f g) (\h: unit -> unit. 5) (\x: unit. x)`;
  const { sequences } = sequencesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(nestedSource)));
  assert.deepEqual(sequences.map(sequence => sequence.map(move => move.label)), [
    [unitLabel, { kind: "literal", value: 5 }],
  ]);

  // Open higher-order application retains both even prefixes and filters alpha-equivalent prefixes in maximalSequences
  const open = sequencesFromTerm(
    typingJudgmentToTypedTerm(parseTypingJudgment(String.raw`f: nat -> nat, x: nat |- (\g: nat -> nat. g x) f`)),
  ).sequences;
  assert.deepEqual(open.map(seq => seq.length), [2, 4]);
  assert.ok(open.every(seq => initLegalityState(seq)));
  const openMax = maximalSequences(open);
  assert.equal(openMax.length, 1);
  assert.equal(openMax[0].length, 4);
});

test("composes identical visible plays only once", () => {
  const judgment = parseTypingJudgment(String.raw`|- (\first: nat. \middle: nat. \last: nat. middle) 0 0 0`);
  const { sequences } = sequencesFromTerm(typingJudgmentToTypedTerm(judgment));
  assert.deepEqual(sequences.map(sequence => sequence.map(move => move.label)), [
    [unitLabel, { kind: "literal", value: 0 }],
  ]);
});

test("maps context type source parts into the strategy product arena", () => {
  const source = "  natValue:\t(( nat )xunit) , f: nat->nat, unitValue: unit |- \\x: nat. x  ";
  const parts = typingJudgmentToStringParts(parseTypingJudgment(source), source);

  assert.equal(parts.map(part => part.string).join(""), source);
  assert.equal(parts[0].string, "  natValue:\t");
  assert.deepEqual(parts.at(-1), { string: " |- \\x: nat. x  " });
  assert.deepEqual(parts.filter(part => part.path !== undefined), [
    { string: "nat", path: ["param", "left", "left", "left"] },
    { string: "unit", path: ["param", "left", "left", "right"] },
    { string: "nat", path: ["param", "left", "right", "param"] },
    { string: "nat", path: ["param", "left", "right", "result"] },
    { string: "unit", path: ["param", "right"] },
  ]);
});

test("uses the context root path for a singleton annotation", () => {
  const source = "value: nat |- value";
  const parts = typingJudgmentToStringParts(parseTypingJudgment(source), source);
  assert.deepEqual(parts.filter(part => part.path !== undefined), [{ string: "nat", path: ["param"] }]);
});

test("leaves a judgment with no context as plain text", () => {
  const source = "|- \\x: nat. x";
  assert.deepEqual(typingJudgmentToStringParts(parseTypingJudgment(source), source), [{ string: source }]);
});

test("shares context and result paths between strategy syntax and arena strings", () => {
  const source = "x: (nat x unit), f: nat -> unit |- x";
  const judgment = parseTypingJudgment(source);
  const typedTerm = typingJudgmentToTypedTerm(judgment);
  const syntax = typedTermToStrategyString(typedTerm);
  const [from, to] = arenaStrings(typedTerm);
  const labeled = parts => parts.filter(part => part.path !== undefined);

  assert.equal(syntax.map(part => part.string).join(""), "\u{27E6} x: (nat x unit), f: nat -> unit \u{22A2} x : (nat x unit) \u{27E7}");
  assert.deepEqual(labeled(syntax), [
    ...labeled(typingJudgmentToStringParts(judgment, source)),
    { string: "nat", path: ["result", "left"] },
    { string: "unit", path: ["result", "right"] },
  ]);
  assert.deepEqual(labeled([...from, ...to]).map(part => part.path), labeled(syntax).map(part => part.path));
});

test("marks the empty context and splits the inferred result of a closed strategy", () => {
  const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment("|- \\x: nat. 3"));
  const syntax = typedTermToStrategyString(typedTerm);
  const [[unit]] = arenaStrings(typedTerm);
  assert.ok(syntax.map(part => part.string).join("").startsWith("\u{27E6} \u{00B7} \u{22A2} "));
  assert.deepEqual(syntax.filter(part => part.path !== undefined), [
    { string: "\u{00B7}", path: unit.path },
    { string: "nat", path: ["result", "param"] },
    { string: "nat", path: ["result", "result"] },
  ]);
});

test("formats synthetic types without source text", () => {
  assert.deepEqual(typeToStringParts({
    kind: "FunctionType",
    parameter: { kind: "UnitType" },
    result: { kind: "NatType" },
  }), [
    { string: "(" },
    { string: "unit", path: ["param"] },
    { string: " -> " },
    { string: "nat", path: ["result"] },
    { string: ")" },
  ]);
});

test("parses type precedence and associativity", () => {
  assert.deepEqual(parseType("nat x unit -> nat -> unit"), {
    kind: "FunctionType",
    sourceString: "nat x unit -> nat -> unit",
    parameter: {
      kind: "ProductType",
      sourceString: "nat x unit",
      left: { kind: "NatType", sourceString: "nat" },
      right: { kind: "UnitType", sourceString: "unit" },
    },
    result: {
      kind: "FunctionType",
      sourceString: "nat -> unit",
      parameter: { kind: "NatType", sourceString: "nat" },
      result: { kind: "UnitType", sourceString: "unit" },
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
  assert.deepEqual(parseTerm(String.raw`\f: ( nat -> nat ). f (1 + 2)`), {
    kind: "Lambda",
    parameter: "f",
    parameterType: {
      kind: "FunctionType",
      sourceString: "( nat -> nat )",
      parameter: { kind: "NatType", sourceString: "nat" },
      result: { kind: "NatType", sourceString: "nat" },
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