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

const { languageGrammar, parseTerm, parseType, parseTypingJudgment } = await import("../dist/parser.js");
const { arenaFromType, arenaRegionPath, arenaToStringAndTree, arenaToTree, buildDisplayVarMap, getArenaColor, getArenaColorStops, getArenaBackgroundRegions, getLabelParts, getLabelTokens, indexArenaStringPaths, labelToString, layoutArena, typeToStringParts, unitLabel, visConfig } = await import("../dist/arena.js");
const { allInterleavings, arenaStrings, arenaTreesFromTerm, evalArenaStrings, evalSequencesFromTypes, initLegalityState, layoutStrategySequenceTrees, layoutStrategyTrees, maximalSequences, plusStrategy, sequenceToStrategyTrees, sequencesFromTerm, strategyFromTerm, strategyTreesFromEval, strategyTreesFromTerm, typedTermToStrategyString, typingJudgmentToStringParts, typingJudgmentToTypedTerm } = await import("../dist/strategy.js");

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
    { string: "\u{1D7D9}", path: ["right"] },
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

test("excludes blue and yellow pastel colors from arena backgrounds", () => {
  const excluded = [
    d3.interpolateRgb("#fff", "#cbd5e8")(0.6),
    d3.interpolateRgb("#fff", "#fff2ae")(0.6),
  ];
  const palette = Array.from({ length: 6 }, (_, i) => getArenaColor(i + 1));
  assert.equal(new Set(palette).size, 6);
  for (const color of excluded) {
    assert.ok(!palette.includes(color));
  }
  assert.equal(getArenaColor(7), palette[0]);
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

test("deaggregates literal results while keeping the unplayed aggregate arena node", () => {
  const trees = strategyTreesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("|- 5")));
  assert.equal(trees.length, 1);
  const [{ contextTrees, resultTrees }] = trees;

  assert.equal(contextTrees.length, 1);
  assert.equal(contextTrees[0].sequenceIndex, 0);
  assert.equal(contextTrees[0].aggregate, undefined);

  assert.equal(resultTrees.length, 2);
  const [played, remainder] = resultTrees;
  assert.deepEqual(played.label, { kind: "literal", value: 5 });
  assert.equal(played.sequenceIndex, 1);
  assert.equal(played.backEdge, undefined);
  assert.equal(played.aggregate, undefined);
  assert.equal(played.deaggregated, true);

  assert.equal(remainder.label.kind, "natVar");
  assert.equal(remainder.sequenceIndex, undefined);
  assert.equal(remainder.backEdge, undefined);
  assert.equal(remainder.aggregate, true);
});

test("deaggregates interior concrete and copied moves with fresh unplayed variable subscripts", () => {
  const trees = strategyTreesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(String.raw`|- \f: nat -> nat. f 2`)));
  assert.equal(trees.length, 1);
  const [{ resultTrees }] = trees;

  assert.equal(resultTrees.length, 1);
  const rootParam = resultTrees[0].children[0];
  assert.equal(rootParam.sequenceIndex, 2);
  assert.equal(rootParam.backEdge, 1);
  // [playedCall(2), unplayedCall, playedReturn(n), unplayedReturn]
  assert.equal(rootParam.children.length, 4);

  const [playedCall, unplayedCall, playedReturn, unplayedReturn] = rootParam.children;
  assert.deepEqual(playedCall.label, { kind: "literal", value: 2 });
  assert.equal(playedCall.sequenceIndex, 3);
  assert.equal(playedCall.backEdge, 2);
  assert.equal(playedCall.aggregate, undefined);
  assert.equal(playedCall.deaggregated, true);
  assert.equal(playedCall.boundVars, undefined);

  // Original occurrence of f's return variable stays aggregate
  const callResult = playedCall.children[0];
  assert.equal(callResult.sequenceIndex, 4);
  assert.equal(callResult.backEdge, 3);
  assert.equal(callResult.aggregate, true);
  assert.equal(callResult.deaggregated, undefined);
  assert.equal(callResult.boundVars, undefined);

  // Copied return is non-aggregate, deaggregated, and bound to move 4
  assert.deepEqual(playedReturn.label, callResult.label);
  assert.equal(playedReturn.sequenceIndex, 5);
  assert.equal(playedReturn.backEdge, 2);
  assert.equal(playedReturn.aggregate, undefined);
  assert.equal(playedReturn.deaggregated, true);
  assert.deepEqual(playedReturn.boundVars, new Map([[callResult.label.index, 4]]));

  assert.equal(unplayedCall.sequenceIndex, undefined);
  assert.equal(unplayedCall.aggregate, true);
  assert.equal(unplayedCall.children[0].sequenceIndex, undefined);
  assert.notEqual(unplayedCall.children[0].label.index, callResult.label.index);

  assert.equal(unplayedReturn.sequenceIndex, undefined);
  assert.equal(unplayedReturn.aggregate, true);
  assert.notEqual(unplayedReturn.label.index, callResult.label.index);
});

test("marks only original variable occurrences as aggregate and deaggregates copied occurrences", () => {
  for (const source of ["x: nat |- x", "x: nat x unit |- x", "x: nat, y: nat |- x"]) {
    const trees = strategyTreesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(source)));
    assert.equal(trees.length, 1, source);
    const [{ contextTrees, resultTrees }] = trees;

    // Context root introduces free variables -> aggregate, no remainder
    assert.equal(contextTrees.length, 1, source);
    assert.equal(contextTrees[0].sequenceIndex, 0, source);
    assert.equal(contextTrees[0].aggregate, true, source);
    assert.equal(contextTrees[0].deaggregated, undefined, source);
    assert.equal(contextTrees[0].boundVars, undefined, source);

    // Copied result is non-aggregate and deaggregated beside an unplayed remainder
    assert.equal(resultTrees.length, 2, source);
    const [copiedResult, unplayedRemainder] = resultTrees;
    assert.equal(copiedResult.sequenceIndex, 1, source);
    assert.equal(copiedResult.aggregate, undefined, source);
    assert.equal(copiedResult.deaggregated, true, source);
    assert.ok(copiedResult.boundVars && copiedResult.boundVars.size === 1, source);
    for (const binder of copiedResult.boundVars.values()) {
      assert.equal(binder, 0, source);
    }

    assert.equal(unplayedRemainder.sequenceIndex, undefined, source);
    assert.equal(unplayedRemainder.aggregate, true, source);
  }
});

test("repeats arena subtrees when a sequence invokes the same node multiple times", () => {
  const trees = strategyTreesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("f: nat -> nat |- f (f 0)")));
  assert.equal(trees.length, 1);
  const [{ contextTrees, resultTrees }] = trees;

  assert.equal(contextTrees.length, 1);
  const ctxRoot = contextTrees[0];
  assert.equal(ctxRoot.sequenceIndex, 0);
  // First call (0) + remainder, then second copied call (n_1) + remainder
  assert.equal(ctxRoot.children.length, 4);

  const [call1, unplayed1, call2, unplayed2] = ctxRoot.children;
  assert.deepEqual(call1.label, { kind: "literal", value: 0 });
  assert.equal(call1.sequenceIndex, 1);
  assert.equal(call1.backEdge, 0);
  assert.equal(call1.aggregate, undefined);
  assert.equal(call1.deaggregated, true);
  assert.equal(call1.children[0].sequenceIndex, 2);
  assert.equal(call1.children[0].backEdge, 1);
  assert.equal(call1.children[0].aggregate, true);
  assert.equal(call1.children[0].boundVars, undefined);

  assert.equal(unplayed1.sequenceIndex, undefined);
  assert.equal(unplayed1.aggregate, true);

  // Second call copies call1's return -> non-aggregate, deaggregated, bound to move 2
  assert.deepEqual(call2.label, call1.children[0].label);
  assert.equal(call2.sequenceIndex, 3);
  assert.equal(call2.backEdge, 0);
  assert.equal(call2.aggregate, undefined);
  assert.equal(call2.deaggregated, true);
  assert.deepEqual(call2.boundVars, new Map([[call1.children[0].label.index, 2]]));
  assert.equal(call2.children[0].sequenceIndex, 4);
  assert.equal(call2.children[0].backEdge, 3);
  assert.equal(call2.children[0].aggregate, true);
  assert.equal(call2.children[0].boundVars, undefined);

  assert.equal(unplayed2.sequenceIndex, undefined);
  assert.equal(unplayed2.aggregate, true);

  assert.notEqual(unplayed1.children[0].label.index, call1.children[0].label.index);
  assert.notEqual(unplayed1.children[0].label.index, call2.children[0].label.index);
  assert.notEqual(unplayed2.children[0].label.index, call2.children[0].label.index);

  // Final result copies call2's return -> non-aggregate, deaggregated + remainder
  assert.equal(resultTrees.length, 2);
  const [playedResult, unplayedResult] = resultTrees;
  assert.equal(playedResult.sequenceIndex, 5);
  assert.deepEqual(playedResult.label, call2.children[0].label);
  assert.equal(playedResult.aggregate, undefined);
  assert.equal(playedResult.deaggregated, true);
  assert.deepEqual(playedResult.boundVars, new Map([[call2.children[0].label.index, 4]]));
  assert.equal(unplayedResult.sequenceIndex, undefined);
  assert.equal(unplayedResult.aggregate, true);
});

test("repeats lambda call subtrees when a lambda is called multiple times in one sequence", () => {
  const strat = strategyFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(String.raw`|- \x: nat. x`)));
  const rootParam = strat.resultArena.children[0];
  const play = [{ label: strat.contextArena.label, node: strat.contextArena }];
  play.push(strat.respond(play)); // 1: result(*)
  play.push({ label: { kind: "literal", value: 3 }, node: rootParam, back_edge: 1 }); // 2
  play.push(strat.respond(play)); // 3: result.result(3)
  play.push({ label: { kind: "literal", value: 7 }, node: rootParam, back_edge: 1 }); // 4
  play.push(strat.respond(play)); // 5: result.result(7)

  const { resultTrees } = sequenceToStrategyTrees(play, strat.contextArena, strat.resultArena);
  assert.equal(resultTrees.length, 1);
  // Two played concrete calls (3 and 7), each paired with its unplayed aggregate remainder under result(*)
  assert.equal(resultTrees[0].children.length, 4);
  const [call1, unplayed1, call2, unplayed2] = resultTrees[0].children;
  assert.deepEqual(call1.label, { kind: "literal", value: 3 });
  assert.equal(call1.sequenceIndex, 2);
  assert.equal(call1.backEdge, 1);
  assert.deepEqual(call1.children[0].label, { kind: "literal", value: 3 });
  assert.equal(call1.children[0].sequenceIndex, 3);
  assert.equal(call1.children[0].backEdge, 2);
  assert.equal(call1.children[1].sequenceIndex, undefined); // unplayed Nat return remainder

  assert.equal(unplayed1.sequenceIndex, undefined);
  assert.equal(unplayed1.aggregate, true);

  assert.deepEqual(call2.label, { kind: "literal", value: 7 });
  assert.equal(call2.sequenceIndex, 4);
  assert.equal(call2.backEdge, 1);
  assert.deepEqual(call2.children[0].label, { kind: "literal", value: 7 });
  assert.equal(call2.children[0].sequenceIndex, 5);
  assert.equal(call2.children[0].backEdge, 4);

  assert.equal(unplayed2.sequenceIndex, undefined);
  assert.equal(unplayed2.aggregate, true);
});

test("preserves unplayed higher-order arena branches in strategy trees", () => {
  const trees = strategyTreesFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("f: (unit -> unit) -> nat |- f")));
  assert.equal(trees.length, 2);
  const noCallback = trees.find(entry => entry.sequence.length === 6);
  assert.ok(noCallback);

  const ctxParamCall = noCallback.contextTrees[0].children[0];
  assert.equal(ctxParamCall.sequenceIndex, 3);
  assert.equal(ctxParamCall.children.length, 2);
  // Unplayed callback subtree + played return
  assert.equal(ctxParamCall.children[0].sequenceIndex, undefined);
  assert.equal(ctxParamCall.children[0].children[0].sequenceIndex, undefined);
  assert.equal(ctxParamCall.children[1].sequenceIndex, 4);
  assert.equal(ctxParamCall.children[1].backEdge, 3);
});

test("lays out context and result strategy trees with strictly one played node per vertical row", () => {
  assert.equal(visConfig.nodeRadius, 27);
  assert.equal(visConfig.unplayedNodeRadius, 20);
  assert.equal(visConfig.orderStep, 78);

  for (const source of [
    "|- 5",
    String.raw`|- \f: nat -> nat. f 2`,
    "f: nat -> nat |- f (f 0)",
    "f: (unit -> unit) -> nat |- f",
  ]) {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(source));
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);
    const trees = strategyTreesFromTerm(typedTerm);

    for (const entry of trees) {
      const panel = layoutStrategySequenceTrees(entry, paths);
      const played = panel.nodes
        .filter(node => node.data.sequenceIndex !== undefined)
        .sort((a, b) => a.data.sequenceIndex - b.data.sequenceIndex);

      assert.equal(played.length, entry.sequence.length, source);
      // Strictly one played node per vertical row across both trees, with zero vertical overlap
      // (both node shapes and background regions stay in disjoint horizontal bands)
      const ySet = new Set();
      assert.equal(played[0].y, 0, source);
      ySet.add(played[0].y);
      for (let i = 1; i < played.length; i++) {
        assert.equal(played[i].data.sequenceIndex, i, source);
        assert.ok(played[i].y >= played[i - 1].y + visConfig.orderStep, `Expected strict vertical order in ${source}`);
        assert.ok(
          played[i].y - visConfig.nodeRadius >= played[i - 1].y + visConfig.nodeRadius + visConfig.regionMinGap,
          `Expected non-overlapping played node rows in ${source}`,
        );
        assert.ok(!ySet.has(played[i].y), `Duplicate played row in ${source}`);
        ySet.add(played[i].y);
      }

      // Regions on distinct rows also occupy strictly disjoint horizontal bands
      for (let i = 0; i < panel.regions.length; i++) {
        for (let j = i + 1; j < panel.regions.length; j++) {
          const a = panel.regions[i];
          const b = panel.regions[j];
          const aCenterY = a.y + a.height / 2;
          const bCenterY = b.y + b.height / 2;
          if (Math.abs(aCenterY - bCenterY) < 1) continue;
          const upper = aCenterY < bCenterY ? a : b;
          const lower = aCenterY < bCenterY ? b : a;
          const upperBottom = upper.y + upper.height + 1;
          const lowerTop = lower.y - visConfig.regionTopPeak;
          assert.ok(
            lowerTop - upperBottom >= visConfig.regionMinGap - 0.5,
            `Expected disjoint region rows in ${source}: upperBottom=${upperBottom}, lowerTop=${lowerTop}`,
          );
        }
      }

      // Context and result trees stay horizontally separated
      const halfWidth = node =>
        (node.data.sequenceIndex === undefined ? visConfig.unplayedNodeRadius : visConfig.nodeRadius) +
        (visConfig.regionPadding - visConfig.nodeRadius) +
        visConfig.regionBottomOutset;
      const maxContextRight = Math.max(...panel.nodes.filter(n => n.side === "context").map(n => n.x + halfWidth(n)));
      const minResultLeft = Math.min(...panel.nodes.filter(n => n.side === "result").map(n => n.x - halfWidth(n)));
      assert.ok(minResultLeft - maxContextRight >= visConfig.treeGap - 1, source);

      // Every rendered justification edge (`backEdges`) and unplayed arena edge points strictly downward (forward)
      for (const edge of panel.backEdges) {
        assert.ok(edge.source.y < edge.target.y, `Expected forward-rendered back edge in ${source}`);
        assert.notEqual(edge.target.data.backEdge, undefined, `Expected backEdge metadata on target in ${source}`);
      }
      for (const edge of panel.unplayedEdges) {
        assert.ok(edge.source.y < edge.target.y, `Expected downward unplayed edge in ${source}`);
      }
      if (source !== "|- 5") {
        // Non-trivial examples with unplayed interior subtrees retain their forward arena edges
        const hasUnplayedChild = panel.nodes.some(n => n.data.sequenceIndex === undefined && n.data.path.length > 1);
        if (hasUnplayedChild) {
          assert.ok(panel.unplayedEdges.length > 0, `Expected unplayed arena edges in ${source}`);
        }
      }
    }
  }
});

test("shares background regions across same-level arena nodes and renders rounded triangular paths", () => {
  // In `|- 5`, the deaggregated `5` and unplayed `n` in Nat share one single result region
  {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment("|- 5"));
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);
    const [entry] = strategyTreesFromTerm(typedTerm);
    const panel = layoutStrategySequenceTrees(entry, paths);
    const resultRegions = panel.regions.filter(r => r.path.join("/") === "result");
    assert.equal(resultRegions.length, 1);
    const resultNodes = panel.nodes.filter(n => n.side === "result");
    assert.equal(resultNodes.length, 2);
    for (const node of resultNodes) {
      assert.ok(node.x >= resultRegions[0].x && node.x <= resultRegions[0].x + resultRegions[0].width);
      assert.ok(node.y >= resultRegions[0].y && node.y <= resultRegions[0].y + resultRegions[0].height);
    }
  }

  // In `|- \f: nat -> nat. f 2`, `2` + unplayed `n` share one region, and their result children share one region
  {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(String.raw`|- \f: nat -> nat. f 2`));
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);
    const [entry] = strategyTreesFromTerm(typedTerm);
    const panel = layoutStrategySequenceTrees(entry, paths);
    assert.equal(panel.regions.filter(r => r.path.join("/") === "result/param/param").length, 1);
    assert.equal(panel.regions.filter(r => r.path.join("/") === "result/param/result").length, 1);
    assert.equal(panel.regions.filter(r => r.path.join("/") === "result/result").length, 1);
  }

  // Rounded triangular SVG path uses quadratic curves and closes cleanly
  const path = arenaRegionPath({ x: 0, y: 0, width: 76, height: 76 });
  assert.ok(path.startsWith("M") && path.endsWith("Z"));
  assert.equal((path.match(/Q/g) ?? []).length, 5);
});

test("places smaller unplayed nodes closer to played nodes using radius-aware separation", () => {
  const expectedPairDist = visConfig.nodeRadius + visConfig.unplayedNodeRadius + visConfig.unplayedPairGap;
  assert.ok(expectedPairDist < visConfig.nodeSizeX);

  // `|- 5`: played `5` and unplayed `n` sit `expectedPairDist` apart on the same row
  {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment("|- 5"));
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);
    const [entry] = strategyTreesFromTerm(typedTerm);
    const panel = layoutStrategySequenceTrees(entry, paths);
    const [played, unplayed] = panel.nodes.filter(n => n.side === "result");
    assert.equal(played.y, unplayed.y);
    assert.ok(Math.abs((unplayed.x - played.x) - expectedPairDist) < 1e-6);
  }

  // `|- \f: nat -> nat. f 2`: played call `2` + unplayed `n` AND played return + unplayed `n` both sit `expectedPairDist` apart
  {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(String.raw`|- \f: nat -> nat. f 2`));
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);
    const [entry] = strategyTreesFromTerm(typedTerm);
    const panel = layoutStrategySequenceTrees(entry, paths);
    const calls = panel.nodes.filter(n => n.data.path.join("/") === "result/param/param").sort((a, b) => a.x - b.x);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].y, calls[1].y);
    assert.ok(Math.abs((calls[1].x - calls[0].x) - expectedPairDist) < 1e-6);

    const returns = panel.nodes.filter(n => n.data.path.join("/") === "result/result").sort((a, b) => a.x - b.x);
    assert.equal(returns.length, 2);
    assert.equal(returns[0].y, returns[1].y);
    assert.ok(Math.abs((returns[1].x - returns[0].x) - expectedPairDist) < 1e-6);
  }
});

test("keeps distinct strategy background regions strictly separated without touching", () => {
  const { regionBottomOutset, regionTopPeak } = visConfig;
  const bounds = region => ({
    left: region.x - regionBottomOutset,
    right: region.x + region.width + regionBottomOutset,
    top: region.y - regionTopPeak,
    bottom: region.y + region.height + 1,
  });

  for (const source of [
    "|- 5",
    "x: nat |- x",
    String.raw`|- \f: nat -> nat. f 2`,
    "f: nat -> nat |- f (f 0)",
    "f: (unit -> unit) -> nat |- f",
    "x: (nat -> nat) x (unit -> unit) |- x",
  ]) {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(source));
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);
    for (const entry of strategyTreesFromTerm(typedTerm)) {
      const panel = layoutStrategySequenceTrees(entry, paths);
      for (let i = 0; i < panel.regions.length; i++) {
        for (let j = i + 1; j < panel.regions.length; j++) {
          const a = bounds(panel.regions[i]);
          const b = bounds(panel.regions[j]);
          const hGap = Math.max(a.left - b.right, b.left - a.right);
          const vGap = Math.max(a.top - b.bottom, b.top - a.bottom);
          assert.ok(
            hGap >= 0 || vGap >= 0,
            `Regions ${panel.regions[i].path.join(".")} and ${panel.regions[j].path.join(".")} overlap in ${source} (hGap=${hGap}, vGap=${vGap})`,
          );
        }
      }
    }
  }
});

test("aligns per-sequence arena syntax header tokens directly above each arena component's nodes", () => {
  for (const [source, expectedHeader] of [
    ["|- 5", "\u{1D7D9}\u2192Nat"],
    [String.raw`|- \f: nat -> nat. f 2`, "\u{1D7D9}\u2192((Nat\u21D2Nat)\u21D2Nat)"],
    ["f: nat -> nat |- f (f 0)", "(Nat\u21D2Nat)\u2192Nat"],
    ["f: (unit -> unit) -> nat |- f", "((\u{1D7D9}\u21D2\u{1D7D9})\u21D2Nat)\u2192((\u{1D7D9}\u21D2\u{1D7D9})\u21D2Nat)"],
    ["f: nat -> nat, x: nat |- f x", "((Nat\u21D2Nat)\u2297Nat)\u2192Nat"],
    ["x: (nat -> nat) x (unit -> unit) |- x", "((Nat\u21D2Nat)\u2297(\u{1D7D9}\u21D2\u{1D7D9}))\u2192((Nat\u21D2Nat)\u2297(\u{1D7D9}\u21D2\u{1D7D9}))"],
  ]) {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(source));
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);

    for (const entry of strategyTreesFromTerm(typedTerm)) {
      const panel = layoutStrategySequenceTrees(entry, paths);
      assert.equal(panel.headerTokens.map(t => t.text).join(""), expectedHeader, source);

      // Header tokens are strictly non-overlapping left to right
      for (let i = 0; i < panel.headerTokens.length - 1; i++) {
        const left = panel.headerTokens[i];
        const right = panel.headerTokens[i + 1];
        assert.ok(
          right.x - right.width / 2 >= left.x + left.width / 2 - 0.5,
          `Header tokens "${left.text}" and "${right.text}" overlap in ${source}`,
        );
      }

      // Every colored arena token sits centered over the horizontal span of regions sharing its path
      for (const token of panel.headerTokens) {
        if (!token.path) continue;
        const matchingRegions = panel.regions.filter(r => r.path.join("/") === token.path.join("/"));
        for (const region of matchingRegions) {
          const regionCenter = region.x + region.width / 2;
          assert.ok(
            Math.abs(token.x - regionCenter) < 1e-6,
            `Header token "${token.text}" (${token.path.join(".")}) at x=${token.x} not aligned with region center ${regionCenter} in ${source}`,
          );
        }
      }
    }
  }
});

test("routes blocked strategy edges via waypoints rendered with D3 curveBasis", () => {
  const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment("f: nat -> nat |- f (f 0)"));
  const [from, to] = arenaStrings(typedTerm);
  const paths = indexArenaStringPaths([...from, ...to]);
  const [entry] = strategyTreesFromTerm(typedTerm);
  const panel = layoutStrategySequenceTrees(entry, paths);

  const straightEdges = panel.edges.filter(edge => !edge.curved);
  assert.ok(straightEdges.length > 0);
  for (const edge of straightEdges) {
    assert.equal(edge.points.length, 2);
    assert.ok(edge.d.startsWith("M") && edge.d.includes("L") && !edge.d.includes("C"));
  }

  const curvedEdges = panel.edges.filter(edge => edge.curved);
  assert.ok(curvedEdges.length > 0);
  for (const edge of curvedEdges) {
    assert.ok(edge.points.length >= 3, `Expected >= 3 waypoints, got ${edge.points.length}`);
    assert.ok(edge.d.includes("C"), `Expected D3 curveBasis cubic Bézier path, got ${edge.d}`);
    assert.ok(!edge.d.includes("Q"), `Did not expect quadratic curve, got ${edge.d}`);
    assert.ok(edge.minX >= panel.minX && edge.maxX <= panel.maxX);
  }
});

test("lays out arena graphs in aligned component columns under an arena syntax title", () => {
  const cases = [
    "nat",
    "nat x unit",
    "(nat x unit) -> nat",
    "nat -> nat -> nat",
    "(nat -> nat) -> nat",
    "(nat -> nat) -> (nat -> nat)",
    "(nat -> nat) x nat",
    "nat x (nat -> nat)",
    "(nat -> nat) x (nat -> nat)",
  ];

  for (const source of cases) {
    const arena = arenaFromType(parseType(source));
    const { arenaString, arenaTree } = arenaToStringAndTree(arena);
    const paths = indexArenaStringPaths(arenaString);
    const layout = layoutArena(arena, arenaTree, paths);

    // Header text matches the exact arena syntax string
    const expectedHeader = arenaString.map(piece => piece.string).join("");
    assert.equal(layout.headerTokens.map(t => t.text).join(""), expectedHeader, source);

    // Header tokens stay strictly ordered and never overlap horizontally
    for (let i = 0; i < layout.headerTokens.length - 1; i++) {
      const left = layout.headerTokens[i];
      const right = layout.headerTokens[i + 1];
      assert.ok(
        left.x + left.width / 2 <= right.x - right.width / 2 + 1e-6,
        `Header tokens "${left.text}" and "${right.text}" overlap in ${source}`,
      );
    }

    // Every colored token aligns with the center of any matching region and node
    for (const token of layout.headerTokens) {
      if (!token.path) continue;
      for (const region of layout.regions) {
        if (region.path.join("/") === token.path.join("/")) {
          const regionCenter = region.x + region.width / 2;
          assert.ok(
            Math.abs(token.x - regionCenter) < 1e-6,
            `Header token "${token.text}" (${token.path.join(".")}) at x=${token.x} not aligned with region center ${regionCenter} in ${source}`,
          );
        }
      }
      for (const node of layout.nodes) {
        if (node.data.path.join("/") === token.path.join("/")) {
          assert.ok(
            Math.abs(token.x - node.x) < 1e-6,
            `Node at ${node.data.path.join(".")} (x=${node.x}) not aligned with header token "${token.text}" (x=${token.x}) in ${source}`,
          );
        }
      }
    }

    // Function `*` nodes sit directly beneath an `⇒` operator token
    const arrowXs = layout.headerTokens.filter(t => t.text === "\u21D2").map(t => t.x);
    for (const node of layout.nodes) {
      if (node.data.label.kind === "unit" && !paths.getId(node.data.path) && !paths.isProduct(node.data.path)) {
        assert.ok(
          arrowXs.some(ax => Math.abs(ax - node.x) < 1e-6),
          `Function node at ${node.data.path.join(".")} (x=${node.x}) not aligned under an ⇒ token in ${source}`,
        );
      }
    }

    // Distinct background regions never overlap or touch
    const { regionTopPeak, regionBottomOutset, regionMinGap } = visConfig;
    for (let i = 0; i < layout.regions.length; i++) {
      for (let j = i + 1; j < layout.regions.length; j++) {
        const a = layout.regions[i];
        const b = layout.regions[j];
        const horizGap = Math.max(
          (b.x - regionBottomOutset) - (a.x + a.width + regionBottomOutset),
          (a.x - regionBottomOutset) - (b.x + b.width + regionBottomOutset),
        );
        const vertGap = Math.max(
          (b.y - regionTopPeak) - (a.y + a.height + 1),
          (a.y - regionTopPeak) - (b.y + b.height + 1),
        );
        assert.ok(
          horizGap >= regionMinGap - 0.5 || vertGap >= regionMinGap - 0.5,
          `Arena regions ${a.path.join(".")} and ${b.path.join(".")} touch/overlap in ${source}`,
        );
      }
    }

    // All routed edges stay within layout horizontal bounds
    for (const edge of layout.edges) {
      assert.ok(edge.points.length >= 2);
      assert.ok(edge.minX >= layout.minX && edge.maxX <= layout.maxX, source);
    }
  }
});

test("stacks maximal strategy sequences vertically with each arena header separating panels", () => {
  const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment("f: (unit -> unit) -> nat |- f"));
  const [from, to] = arenaStrings(typedTerm);
  const paths = indexArenaStringPaths([...from, ...to]);
  const sequenceTrees = strategyTreesFromTerm(typedTerm);
  assert.ok(sequenceTrees.length >= 2);

  const layout = layoutStrategyTrees(sequenceTrees, paths);
  assert.equal(layout.panels.length, sequenceTrees.length);

  // Type colon sits centered horizontally above the first panel's arena header string
  const firstHeaderMinX = Math.min(...layout.panels[0].headerTokens.map(token => token.x - token.width / 2));
  const firstHeaderMaxX = Math.max(...layout.panels[0].headerTokens.map(token => token.x + token.width / 2));
  assert.ok(layout.typeColon);
  assert.ok(Math.abs(layout.typeColon.x - (firstHeaderMinX + firstHeaderMaxX) / 2) < 1e-6);
  assert.ok(layout.typeColon.y < layout.panels[0].headerY - visConfig.headerBoxHeight / 2);

  for (let i = 0; i < layout.panels.length; i++) {
    const panel = layout.panels[i];
    // Every header token in this panel shares the panel's headerY and sits above its nodes
    assert.ok(panel.headerTokens.length > 0);
    for (const token of panel.headerTokens) {
      assert.equal(token.y, panel.headerY);
    }
    const minNodeY = Math.min(...panel.nodes.map(node => node.y));
    assert.ok(panel.headerY + visConfig.headerBoxHeight / 2 < minNodeY);

    // One horizontal row divider separates every consecutive pair of rows without touching any node or region
    const rowYs = [...new Set(panel.nodes.map(node => node.y))].sort((a, b) => a - b);
    assert.equal(panel.rowDividers.length, rowYs.length - 1);
    for (let r = 0; r < panel.rowDividers.length; r++) {
      const divider = panel.rowDividers[r];
      assert.ok(divider.x1 < divider.x2);
      assert.ok(divider.y > rowYs[r] + visConfig.regionPadding + 1);
      assert.ok(divider.y < rowYs[r + 1] - visConfig.regionPadding - visConfig.regionTopPeak);
    }

    if (i > 0) {
      const prev = layout.panels[i - 1];
      // Each subsequent sequence starts strictly below the previous sequence by sequenceGap
      assert.equal(panel.topY, prev.bottomY + visConfig.sequenceGap);
      assert.ok(panel.headerY > prev.bottomY);
      // Panels are stacked in the same horizontal band rather than placed side by side
      const prevMinX = Math.min(...prev.headerTokens.map(token => token.x - token.width / 2));
      const prevMaxX = Math.max(...prev.headerTokens.map(token => token.x + token.width / 2));
      const currMinX = Math.min(...panel.headerTokens.map(token => token.x - token.width / 2));
      const currMaxX = Math.max(...panel.headerTokens.map(token => token.x + token.width / 2));
      assert.ok(currMinX < prevMaxX && prevMinX < currMaxX);
    }
  }
});

test("computes addition strategies via partial left pairing composed with PLUS", () => {
  // Direct PLUS : Nat x Nat -> Nat on concrete and symbolic pairs
  const plus = plusStrategy();
  assert.deepEqual(
    plus.respond([{ label: { kind: "pair", left: { kind: "literal", value: 2 }, right: { kind: "literal", value: 3 } }, node: plus.contextArena }])?.label,
    { kind: "literal", value: 5 },
  );
  const v0 = { kind: "natVar", index: 0 };
  const v1 = { kind: "natVar", index: 1 };
  assert.deepEqual(
    plus.respond([{ label: { kind: "pair", left: v0, right: v1 }, node: plus.contextArena }])?.label,
    { kind: "add", left: v0, right: v1 },
  );
  assert.deepEqual(
    plus.respond([{ label: { kind: "pair", left: v0, right: { kind: "literal", value: 0 } }, node: plus.contextArena }])?.label,
    v0,
  );
  const symSum = plus.respond([{ label: { kind: "pair", left: { kind: "add", left: v0, right: { kind: "literal", value: 1 } }, right: { kind: "literal", value: 2 } }, node: plus.contextArena }])?.label;
  assert.deepEqual(symSum, { kind: "add", left: v0, right: { kind: "literal", value: 3 } });
  assert.equal(labelToString(symSum), "n + 3");
  assert.deepEqual(getLabelParts(symSum), [
    { text: "n" }, { text: "0", subscript: true }, { text: " + " }, { text: "3" },
  ]);

  // Closed additions (including curried functions and higher-order calls)
  for (const [source, expected] of [
    ["|- 2 + 3", 5],
    [String.raw`|- (\x: nat. \y: nat. x + y) 2 3`, 5],
    [String.raw`|- (\f: nat -> nat. f 1 + f 2) (\x: nat. x + 10)`, 23],
    [String.raw`|- (\f: nat -> nat. f (f 0)) (\x: nat. x + 1)`, 2],
  ]) {
    const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(source));
    const max = maximalSequences(sequencesFromTerm(typedTerm).sequences);
    assert.equal(max.length, 1, source);
    assert.deepEqual(max[0].map(m => m.label), [unitLabel, { kind: "literal", value: expected }], source);
  }

  // Open symbolic addition simplifies nested constants and deaggregates in strategy trees
  const openTerm = typingJudgmentToTypedTerm(parseTypingJudgment("x: nat |- (x + 1) + 2"));
  const [openTree] = strategyTreesFromTerm(openTerm);
  assert.equal(openTree.contextTrees.length, 1);
  assert.equal(openTree.contextTrees[0].aggregate, true);
  assert.equal(openTree.resultTrees.length, 2);
  const [playedSum, unplayedRemainder] = openTree.resultTrees;
  assert.equal(playedSum.label.kind, "add");
  assert.deepEqual(playedSum.label.left, openTree.contextTrees[0].label);
  assert.deepEqual(playedSum.label.right, { kind: "literal", value: 3 });
  assert.equal(playedSum.aggregate, undefined);
  assert.equal(playedSum.deaggregated, true);
  assert.equal(playedSum.boundVars?.get(openTree.contextTrees[0].label.index), 0);
  assert.equal(unplayedRemainder.sequenceIndex, undefined);
  assert.equal(unplayedRemainder.aggregate, true);

  // Left-to-right evaluation order in f 1 + f 2 and symbolic sum of both answers
  const hoAddTerm = typingJudgmentToTypedTerm(parseTypingJudgment("f: nat -> nat |- f 1 + f 2"));
  const [hoAddTree] = strategyTreesFromTerm(hoAddTerm);
  const seq = hoAddTree.sequence;
  assert.deepEqual(
    seq.map(m => [m.node.path.join("."), m.back_edge]),
    [
      ["param", undefined],
      ["param.param", 0],
      ["param.result", 1],
      ["param.param", 0],
      ["param.result", 3],
      ["result", undefined],
    ],
  );
  assert.deepEqual(seq[1].label, { kind: "literal", value: 1 });
  assert.deepEqual(seq[3].label, { kind: "literal", value: 2 });
  assert.equal(seq[2].label.kind, "natVar");
  assert.equal(seq[4].label.kind, "natVar");
  assert.notEqual(seq[2].label.index, seq[4].label.index);
  assert.deepEqual(seq[5].label, { kind: "add", left: seq[2].label, right: seq[4].label });

  const [hoResultPlayed, hoResultUnplayed] = hoAddTree.resultTrees;
  assert.equal(hoResultPlayed.aggregate, undefined);
  assert.equal(hoResultPlayed.deaggregated, true);
  assert.equal(hoResultPlayed.boundVars?.get(seq[2].label.index), 2);
  assert.equal(hoResultPlayed.boundVars?.get(seq[4].label.index), 4);
  assert.equal(hoResultUnplayed.sequenceIndex, undefined);
  assert.equal(hoResultUnplayed.aggregate, true);

  // Curried successor lambda |- \x: nat. x + 1
  const succTerm = typingJudgmentToTypedTerm(parseTypingJudgment(String.raw`|- \x: nat. x + 1`));
  const [succTree] = strategyTreesFromTerm(succTerm);
  const succSeq = succTree.sequence;
  assert.equal(succSeq.length, 4);
  assert.equal(succSeq[2].label.kind, "natVar");
  assert.deepEqual(succSeq[3].label, { kind: "add", left: succSeq[2].label, right: { kind: "literal", value: 1 } });
  const paramNode = succTree.resultTrees[0].children[0];
  assert.equal(paramNode.aggregate, true);
  assert.equal(paramNode.children.length, 2);
  assert.equal(paramNode.children[0].aggregate, undefined);
  assert.equal(paramNode.children[0].deaggregated, true);
  assert.equal(paramNode.children[1].sequenceIndex, undefined);

  // Nested symbolic argument to a context function: f: nat -> nat |- f (f 0 + 1)
  const nestedTerm = typingJudgmentToTypedTerm(parseTypingJudgment("f: nat -> nat |- f (f 0 + 1)"));
  const [nestedTree] = strategyTreesFromTerm(nestedTerm);
  const nestedSeq = nestedTree.sequence;
  assert.equal(nestedSeq.length, 6);
  assert.deepEqual(nestedSeq[1].label, { kind: "literal", value: 0 });
  assert.deepEqual(nestedSeq[3].label, { kind: "add", left: nestedSeq[2].label, right: { kind: "literal", value: 1 } });
  assert.deepEqual(nestedSeq[5].label, nestedSeq[4].label);
});

test("remaps displayed variable indices from 0 without mutating internal NatVarLabel indices", () => {
  const v1 = { kind: "natVar", index: 42 };
  const v2 = { kind: "natVar", index: 17 };
  const v3 = { kind: "natVar", index: 99 };
  const labels = [
    unitLabel,
    { kind: "pair", left: v1, right: v2 },
    { kind: "add", left: v1, right: v2 },
    v3,
  ];
  const varMap = buildDisplayVarMap(labels);
  assert.deepEqual([...varMap.entries()], [[42, 0], [17, 1], [99, 2]]);

  // Internal indices remain intact
  assert.equal(v1.index, 42);
  assert.equal(v2.index, 17);
  assert.equal(v3.index, 99);

  const fmt = label => getLabelParts(label, varMap).map(p => (p.subscript ? `_${p.text}` : p.text)).join("");
  assert.equal(fmt(labels[1]), "<n_0, n_1>");
  assert.equal(fmt(labels[2]), "n_0 + n_1");
  assert.equal(fmt(labels[3]), "n_2");
});

test("removes EvalStrategy from the grammar while keeping eval strategy tree helpers", () => {
  assert.equal(languageGrammar.rules.EvalStrategy, undefined);
  assert.throws(() => parseTypingJudgment("ev(nat, nat)"), SyntaxError);

  // Regular judgments (including a variable named `ev`) still parse as TypingJudgment
  const varJudgment = parseTypingJudgment("ev: nat |- ev");
  assert.equal(varJudgment.term.kind, "Variable");
  assert.equal(varJudgment.term.name, "ev");

  // Arena strings and strategy layout for ev(nat, nat)
  const natType = parseType("nat");
  const [from, to] = evalArenaStrings(natType, natType);
  assert.equal(from.map(p => p.string).join(""), "((Nat\u21D2Nat)\u2297Nat)");
  assert.equal(to.map(p => p.string).join(""), "Nat");

  const paths = indexArenaStringPaths([...from, ...to]);
  const trees = strategyTreesFromEval(natType, natType);
  assert.equal(trees.length, 1);
  assert.equal(trees[0].sequence.length, 4);
  const layout = layoutStrategyTrees(trees, paths);
  assert.equal(layout.panels.length, 1);
  assert.equal(layout.panels[0].headerTokens.map(t => t.text).join(""), "((Nat\u21D2Nat)\u2297Nat)\u2192Nat");

  // Higher-order eval: ev(nat -> nat, nat) produces both calling and non-calling branches
  const hoTrees = strategyTreesFromEval(parseType("nat -> nat"), natType);
  assert.equal(hoTrees.length, 2);
  assert.deepEqual(hoTrees.map(t => t.sequence.length).sort((a, b) => a - b), [4, 8]);
});

test("accepts unicode counterparts for program and type symbols", () => {
  // Unicode type operators
  const unicodeType = parseType("nat × unit → nat → unit");
  assert.deepEqual(arenaFromType(unicodeType), arenaFromType(parseType("nat x unit -> nat -> unit")));
  assert.deepEqual(
    typeToStringParts(unicodeType).filter(p => p.path !== undefined),
    [
      { string: "nat", path: ["param", "left"] },
      { string: "unit", path: ["param", "right"] },
      { string: "nat", path: ["result", "param"] },
      { string: "unit", path: ["result", "result"] },
    ],
  );
  assert.equal(typeToStringParts(unicodeType).map(p => p.string).join(""), "nat × unit → nat → unit");

  // Unicode lambda, turnstile, empty context symbols, and mixed ASCII/Unicode
  for (const source of [
    "⊢ 13",
    "· ⊢ 13",
    "⋅ ⊢ 13",
    ". |- 13",
    "· ⊢ λx: nat. x + 1",
    "· ⊢ λx: nat. λy: nat. x + y",
    "f: nat → nat, x: nat ⊢ f x",
    "x: (nat × unit) ⊢ (λy: nat × unit. y) x",
    "· ⊢ (λx: nat. (x + 1)) : (nat -> nat)",
  ]) {
    const typed = typingJudgmentToTypedTerm(parseTypingJudgment(source));
    assert.ok(typed.type, source);
  }

  // Unicode lambda produces the same AST as ASCII backslash lambda
  const asciiTerm = parseTerm(String.raw`\f: nat -> nat. \x: nat. f x`);
  const unicodeTerm = parseTerm("λf: nat → nat. λx: nat. f x");
  assert.equal(unicodeTerm.kind, "Lambda");
  assert.equal(unicodeTerm.parameter, asciiTerm.parameter);
  assert.deepEqual(arenaFromType(unicodeTerm.parameterType), arenaFromType(asciiTerm.parameterType));
  assert.equal(unicodeTerm.body.kind, "Lambda");

  // λ cannot be misparsed as an identifier
  assert.throws(() => parseTypingJudgment("|- λx: nat"), SyntaxError);
  assert.throws(() => parseTerm("λ"), SyntaxError);
});

test("accepts optional trailing type annotation and checks it against the inferred type", () => {
  // Valid matching annotations (ASCII, Unicode, parenthesized)
  for (const [source, expectedType] of [
    ["|- 13 : nat", { kind: "NatType" }],
    ["· ⊢ 13 : ((nat))", { kind: "NatType" }],
    ["|- () : unit", { kind: "UnitType" }],
    [String.raw`|- \x: nat. x + 1 : nat -> nat`, { kind: "FunctionType", parameter: { kind: "NatType" }, result: { kind: "NatType" } }],
    ["· ⊢ λx: nat. x + 1 : (nat → nat)", { kind: "FunctionType", parameter: { kind: "NatType" }, result: { kind: "NatType" } }],
    ["· ⊢ λf: nat → nat. f 0 : (nat → nat) → nat", { kind: "FunctionType", parameter: { kind: "FunctionType", parameter: { kind: "NatType" }, result: { kind: "NatType" } }, result: { kind: "NatType" } }],
    ["x: nat × unit, y: nat ⊢ x : nat x unit", { kind: "ProductType", left: { kind: "NatType" }, right: { kind: "UnitType" } }],
  ]) {
    const judgment = parseTypingJudgment(source);
    assert.ok(judgment.annotatedType, source);
    const typed = typingJudgmentToTypedTerm(judgment);
    assert.deepEqual(arenaFromType(typed.type), arenaFromType(expectedType), source);
  }

  // Mismatched type annotations fail type checking
  for (const source of [
    "|- 13 : unit",
    "|- () : nat",
    String.raw`|- \x: nat. x + 1 : nat`,
    "· ⊢ λx: nat. x + 1 : nat → unit",
    "x: nat × unit ⊢ x : nat",
    "x: nat, y: unit ⊢ y : nat",
  ]) {
    const judgment = parseTypingJudgment(source);
    assert.throws(() => typingJudgmentToTypedTerm(judgment), /Type annotation mismatch/, source);
  }

  // Dangling colon fails parsing
  assert.throws(() => parseTypingJudgment("|- 13 :"), SyntaxError);

  // Source parts highlight empty context symbol and trailing result annotation
  const unicodeSource = "· ⊢ λx: nat. x + 1 : nat → nat";
  const unicodeJudgment = parseTypingJudgment(unicodeSource);
  const parts = typingJudgmentToStringParts(unicodeJudgment, unicodeSource);
  assert.equal(parts.map(p => p.string).join(""), unicodeSource);
  assert.deepEqual(parts.filter(p => p.path !== undefined), [
    { string: "·", path: ["param"] },
    { string: "nat", path: ["result", "param"] },
    { string: "nat", path: ["result", "result"] },
  ]);

  const strategySyntax = typedTermToStrategyString(typingJudgmentToTypedTerm(unicodeJudgment));
  assert.equal(strategySyntax.map(p => p.string).join(""), "\u{27E6} \u{00B7} \u{22A2} (λx: nat. (x + 1)) : nat → nat \u{27E7}");
});