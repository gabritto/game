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

const { unitLabel } = await import("../dist/arena.js");
const {
  allInterleavings,
  initLegalityState,
  pairSequence,
  pairSequences,
  tryAppendLegalMove,
} = await import("../dist/strategy.js");

function makeNode(path, op, qa, label = unitLabel, children) {
  return { label, path, op, qa, ...(children ? { children } : {}) };
}

function move(node, label = node.label, back_edge = undefined) {
  return back_edge === undefined ? { label, node } : { label, node, back_edge };
}

function lit(value) {
  return { kind: "literal", value };
}

function nvar(index) {
  return { kind: "natVar", index };
}

function pair(left, right) {
  return { kind: "pair", left, right };
}

test("LegalityState enforces alternation, well-bracketing, free signals, O-visibility, and P-visibility", () => {
  const iC = makeNode(["param"], "opponent", "answer");
  const qf = makeNode(["param", "param"], "proponent", "question");
  const af = makeNode(["param", "result"], "opponent", "answer");
  const iR = makeNode(["result"], "proponent", "answer");
  const qA = makeNode(["result", "left", "param"], "opponent", "question");
  const aA = makeNode(["result", "left", "result"], "proponent", "answer");

  // Valid play with pre-result call and post-result call
  const state = initLegalityState([
    move(iC),
    move(qf, unitLabel, 0),
    move(af, unitLabel, 1),
    move(iR),
    move(qA, unitLabel, 3),
    move(aA, unitLabel, 4),
  ]);
  assert.ok(state);
  assert.deepEqual(state.questionStack, []);

  // Rejects free initial result move while a question is still open (Prop. A.1)
  const openQ = initLegalityState([move(iC), move(qf, unitLabel, 0)]);
  assert.ok(openQ);
  assert.equal(tryAppendLegalMove(openQ, move(iR)), undefined);

  // Rejects second free proponent move
  const afterR = initLegalityState([move(iC), move(iR)]);
  assert.ok(afterR);
  const afterQ = tryAppendLegalMove(afterR, move(qA, unitLabel, 1));
  assert.ok(afterQ);
  assert.equal(tryAppendLegalMove(afterQ, move(iR)), undefined);

  // Rejects O-move whose justifier is not in current O-view
  const s1 = initLegalityState([
    move(iC),
    move(qf, unitLabel, 0),
    move(af, unitLabel, 1),
    move(iR),
  ]);
  assert.ok(s1);
  // At index 3 (iR, free P-move), O-view is {0, 3}, so pointing to index 1 (qf) is illegal
  assert.equal(tryAppendLegalMove(s1, move(af, unitLabel, 1)), undefined);

  // Rejects P-move whose justifier is not in current P-view (even when alternating & well-bracketed)
  const qk = makeNode(["param", "param", "param"], "opponent", "question");
  const ak = makeNode(["param", "param", "result"], "proponent", "answer");
  const qInner = makeNode(["param", "param", "param", "param"], "proponent", "question");
  const s2 = initLegalityState([
    move(iC),
    move(qf, unitLabel, 0),
    move(qk, unitLabel, 1),
    move(ak, unitLabel, 2),
    move(qk, unitLabel, 1),
  ]);
  assert.ok(s2);
  // At index 4 (qk -> 1), P-view jumps back to {0, 1, 4}, dropping index 2 (first qk)
  assert.equal(tryAppendLegalMove(s2, move(qInner, unitLabel, 2)), undefined);
  // Pointing to index 4 (second qk, in P-view) succeeds
  assert.ok(tryAppendLegalMove(s2, move(qInner, unitLabel, 4)));
});

test("pairs ground values without duplicating empty tail chunks and unifies context labels", () => {
  const iC1 = makeNode(["param"], "opponent", "answer", pair(unitLabel, nvar(0)));
  const iC2 = makeNode(["param"], "opponent", "answer", pair(unitLabel, nvar(1)));
  const iA = makeNode(["result"], "proponent", "answer", nvar(0));
  const iB = makeNode(["result"], "proponent", "answer", lit(5));

  const res = pairSequences(
    {
      contextArena: iC1,
      resultArena: iA,
      sequences: [[move(iC1, pair(unitLabel, nvar(0))), move(iA, nvar(0))]],
    },
    {
      contextArena: iC2,
      resultArena: iB,
      sequences: [[move(iC2, pair(unitLabel, nvar(1))), move(iB, lit(5))]],
    },
  );

  assert.equal(res.sequences.length, 1);
  const [seq] = res.sequences;
  assert.equal(seq.length, 2);
  assert.deepEqual(seq[0].label, pair(unitLabel, nvar(0)));
  assert.deepEqual(seq[1].label, pair(nvar(0), lit(5)));
  assert.equal(seq[1].back_edge, undefined);
});

test("deduplicates complete pairs without merging distinct labels or copy paths", () => {
  const firstContext = makeNode(["param"], "opponent", "answer");
  const secondContext = makeNode(["param"], "opponent", "answer");
  const firstResult = makeNode(["result"], "proponent", "answer", nvar(0));
  const secondResult = makeNode(["result"], "proponent", "answer");
  const leftCopy = ["param", "pleft"];
  const rightCopy = ["param", "pright"];
  const play = (label, copyPath) => [move(firstContext), { ...move(firstResult, label), copyPath }];

  const { sequences } = pairSequences({
    contextArena: firstContext,
    resultArena: firstResult,
    sequences: [
      play(lit(1), leftCopy),
      play({ value: 1, kind: "literal" }, [...leftCopy]),
      play(lit(1), rightCopy),
      play(lit(2), leftCopy),
    ],
  }, {
    contextArena: secondContext,
    resultArena: secondResult,
    sequences: [[move(secondContext), move(secondResult)]],
  });

  assert.deepEqual(sequences.map(([, result]) => [result.label.left, result.copyPath.left]), [
    [lit(1), leftCopy], [lit(1), rightCopy], [lit(2), leftCopy],
  ]);
});

test("deduplicates equivalent arena interleavings", () => {
  const call = () => makeNode(["param", "param"], "proponent", "question", unitLabel, [
    makeNode(["param", "result"], "opponent", "answer"),
  ]);
  const context = makeNode(["param"], "opponent", "answer", unitLabel, [call(), call()]);
  const result = makeNode(["result"], "proponent", "answer");

  const sequences = allInterleavings(context, result);
  assert.deepEqual(sequences.map(sequence => sequence.map(move => move.back_edge)), [
    [undefined, 0, 1, 0, 3, undefined],
  ]);
});

test("concatenates non-initial context calls sequentially and shifts s2 back pointers", () => {
  // f: nat -> nat |- (f 1, f 2) : nat x nat
  const af1 = makeNode(["param", "right", "result"], "opponent", "answer", nvar(10));
  const qf1 = makeNode(["param", "right", "param"], "proponent", "question", nvar(11), [af1]);
  const iC1 = makeNode(["param"], "opponent", "answer", pair(unitLabel, unitLabel), [qf1]);
  const iA = makeNode(["result"], "proponent", "answer", nvar(10));

  const af2 = makeNode(["param", "right", "result"], "opponent", "answer", nvar(20));
  const qf2 = makeNode(["param", "right", "param"], "proponent", "question", nvar(21), [af2]);
  const iC2 = makeNode(["param"], "opponent", "answer", pair(unitLabel, unitLabel), [qf2]);
  const iB = makeNode(["result"], "proponent", "answer", nvar(20));

  const res = pairSequences(
    {
      contextArena: iC1,
      resultArena: iA,
      sequences: [[
        move(iC1),
        move(qf1, lit(1), 0),
        move(af1, nvar(10), 1),
        move(iA, nvar(10)),
      ]],
    },
    {
      contextArena: iC2,
      resultArena: iB,
      sequences: [[
        move(iC2),
        move(qf2, lit(2), 0),
        move(af2, nvar(20), 1),
        move(iB, nvar(20)),
      ]],
    },
  );

  assert.equal(res.sequences.length, 1);
  const [seq] = res.sequences;
  assert.deepEqual(seq.map(m => m.back_edge), [undefined, 0, 1, 0, 3, undefined]);
  assert.deepEqual(seq[1].label, lit(1));
  assert.deepEqual(seq[2].label, nvar(10));
  assert.deepEqual(seq[3].label, lit(2));
  assert.deepEqual(seq[4].label, nvar(20));
  assert.deepEqual(seq[5].label, pair(nvar(10), nvar(20)));
});

test("keeps param O-moves inside atomic result turns and remaps back pointers across interleavings", () => {
  // f: nat -> nat |- (\x. f x, \y. f y)
  const af1 = makeNode(["param", "right", "result"], "opponent", "answer", nvar(30));
  const qf1 = makeNode(["param", "right", "param"], "proponent", "question", nvar(31), [af1]);
  const iC1 = makeNode(["param"], "opponent", "answer", pair(unitLabel, unitLabel), [qf1]);
  const aA = makeNode(["result", "result"], "proponent", "answer", nvar(30));
  const qA = makeNode(["result", "param"], "opponent", "question", nvar(31), [aA]);
  const iA = makeNode(["result"], "proponent", "answer", unitLabel, [qA]);

  const af2 = makeNode(["param", "right", "result"], "opponent", "answer", nvar(40));
  const qf2 = makeNode(["param", "right", "param"], "proponent", "question", nvar(41), [af2]);
  const iC2 = makeNode(["param"], "opponent", "answer", pair(unitLabel, unitLabel), [qf2]);
  const aB = makeNode(["result", "result"], "proponent", "answer", nvar(40));
  const qB = makeNode(["result", "param"], "opponent", "question", nvar(41), [aB]);
  const iB = makeNode(["result"], "proponent", "answer", unitLabel, [qB]);

  const res = pairSequences(
    {
      contextArena: iC1,
      resultArena: iA,
      sequences: [[
        move(iC1),
        move(iA),
        move(qA, nvar(31), 1),
        move(qf1, nvar(31), 0),
        move(af1, nvar(30), 3),
        move(aA, nvar(30), 2),
      ]],
    },
    {
      contextArena: iC2,
      resultArena: iB,
      sequences: [[
        move(iC2),
        move(iB),
        move(qB, nvar(41), 1),
        move(qf2, nvar(41), 0),
        move(af2, nvar(40), 3),
        move(aB, nvar(40), 2),
      ]],
    },
  );

  // Exactly 2 interleavings: U1 then V1, and V1 then U1 (never split on af1/af2)
  assert.equal(res.sequences.length, 2);
  for (const seq of res.sequences) {
    assert.equal(seq.length, 10);
    assert.deepEqual(seq.map(m => m.back_edge), [undefined, undefined, 1, 0, 3, 2, 1, 0, 7, 6]);
    assert.ok(initLegalityState(seq));
  }
  // Result arena child paths are tagged with left/right
  assert.deepEqual(res.sequences[0][2].node.path, ["result", "left", "param"]);
  assert.deepEqual(res.sequences[0][6].node.path, ["result", "right", "param"]);
  assert.deepEqual(res.sequences[1][2].node.path, ["result", "right", "param"]);
  assert.deepEqual(res.sequences[1][6].node.path, ["result", "left", "param"]);
});

test("prunes higher-order interleavings that violate well-bracketing", () => {
  // A = (1 -> 1) -> 1, B = (1 -> 1) -> 1
  // U1 = [qA, qk], U2 = [ak, aA]; V1 = [qB, ql], V2 = [al, aB]
  // Out of C(4,2) = 6 raw interleavings, U1 V1 U2 V2 and V1 U1 V2 U2 violate well-bracketing -> 4 valid.
  const iC = makeNode(["param"], "opponent", "answer");
  const ak = makeNode(["result", "left", "param", "result"], "opponent", "answer");
  const qk = makeNode(["result", "left", "param", "param"], "proponent", "question", unitLabel, [ak]);
  const aA = makeNode(["result", "left", "result"], "proponent", "answer");
  const qA = makeNode(["result", "left", "param"], "opponent", "question", unitLabel, [qk, aA]);
  const iA = makeNode(["result"], "proponent", "answer", unitLabel, [qA]);

  const al = makeNode(["result", "right", "param", "result"], "opponent", "answer");
  const ql = makeNode(["result", "right", "param", "param"], "proponent", "question", unitLabel, [al]);
  const aB = makeNode(["result", "right", "result"], "proponent", "answer");
  const qB = makeNode(["result", "right", "param"], "opponent", "question", unitLabel, [ql, aB]);
  const iB = makeNode(["result"], "proponent", "answer", unitLabel, [qB]);

  const pairedArena = makeNode(["result"], "proponent", "answer", pair(unitLabel, unitLabel), [qA, qB]);

  const seq1 = [
    move(iC),
    move(iA),
    move(qA, unitLabel, 1),
    move(qk, unitLabel, 2),
    move(ak, unitLabel, 3),
    move(aA, unitLabel, 2),
  ];
  const seq2 = [
    move(iC),
    move(iB),
    move(qB, unitLabel, 1),
    move(ql, unitLabel, 2),
    move(al, unitLabel, 3),
    move(aB, unitLabel, 2),
  ];

  const paired = pairSequence(seq1, seq2, pairedArena);
  assert.equal(paired.length, 4);

  const signatures = paired.map(s =>
    s.slice(2).map(m => m.node.path[1] === "left" ? "L" : "R").join("")
  ).sort();
  assert.deepEqual(signatures, [
    "LLLLRRRR", // U1 U2 V1 V2
    "LLRRRRLL", // U1 V1 V2 U2
    "RRLLLLRR", // V1 U1 U2 V2
    "RRRRLLLL", // V1 V2 U1 U2
  ]);
  for (const seq of paired) {
    assert.ok(initLegalityState(seq));
  }
});

test("prunes higher-order interleavings that violate O-visibility", () => {
  // A = 1 -> (1 -> 1): U1 = [qA(1), aA(2)], U2 = [qh(3), ah(4)]
  // B = (1 -> 1) -> 1: V1 = [qB(1), ql1(2)], V2 = [al1(3), ql2(2)], V3 = [al2(5), aB(2)]
  // Playing V1 -> U1 -> V2 drops aA from O-view when ql2 jumps back to qB, pruning V1 U1 V2 U2 V3 and V1 U1 V2 V3 U2.
  const iC = makeNode(["param"], "opponent", "answer");
  const ah = makeNode(["result", "left", "result", "result"], "proponent", "answer");
  const qh = makeNode(["result", "left", "result", "param"], "opponent", "question", unitLabel, [ah]);
  const aA = makeNode(["result", "left", "result"], "proponent", "answer", unitLabel, [qh]);
  const qA = makeNode(["result", "left", "param"], "opponent", "question", unitLabel, [aA]);
  const iA = makeNode(["result"], "proponent", "answer", unitLabel, [qA]);

  const al = makeNode(["result", "right", "param", "result"], "opponent", "answer");
  const ql = makeNode(["result", "right", "param", "param"], "proponent", "question", unitLabel, [al]);
  const aB = makeNode(["result", "right", "result"], "proponent", "answer");
  const qB = makeNode(["result", "right", "param"], "opponent", "question", unitLabel, [ql, aB]);
  const iB = makeNode(["result"], "proponent", "answer", unitLabel, [qB]);

  const pairedArena = makeNode(["result"], "proponent", "answer", pair(unitLabel, unitLabel), [qA, qB]);

  const seq1 = [
    move(iC),
    move(iA),
    move(qA, unitLabel, 1),
    move(aA, unitLabel, 2),
    move(qh, unitLabel, 3),
    move(ah, unitLabel, 4),
  ];
  const seq2 = [
    move(iC),
    move(iB),
    move(qB, unitLabel, 1),
    move(ql, unitLabel, 2),
    move(al, unitLabel, 3),
    move(ql, unitLabel, 2),
    move(al, unitLabel, 5),
    move(aB, unitLabel, 2),
  ];

  const paired = pairSequence(seq1, seq2, pairedArena);
  // Out of C(5,2) = 10 raw interleavings (all well-bracketed!), 3 fail O-visibility:
  //   V1 U1 V2 U2 V3, V1 U1 V2 V3 U2, V1 V2 U1 V3 U2 -> 7 valid!
  // Wait: check V1 V2 U1 V3 U2: aB jumps back to qB, dropping aA from O-view!
  assert.equal(paired.length, 7);

  const signatures = paired.map(s =>
    s.slice(2).map(m => m.node.path[1] === "left" ? "L" : "R").join("")
  );
  assert.ok(!signatures.includes("RRLLRRLLRR")); // V1 U1 V2 U2 V3 (aA dropped by ql2)
  assert.ok(!signatures.includes("RRLLRRRRLL")); // V1 U1 V2 V3 U2 (aA dropped by ql2 & aB)
  assert.ok(!signatures.includes("RRRRLLRRLL")); // V1 V2 U1 V3 U2 (aA dropped by aB)
  for (const seq of paired) {
    assert.ok(initLegalityState(seq));
  }
});

test("supports late callbacks pointing back into s1/s2 after the paired initial move", () => {
  // C = ((1 -> 1) -> (1 -> 1)):
  // s1 = [qf(0), af(1)]; s2 = [qf(0), af(1)];
  // After <iA, iB>, A calls h1 = qh(2), and O invokes callback qg(1) into s1!
  const ah = makeNode(["param", "result", "result"], "opponent", "answer");
  const qh = makeNode(["param", "result", "param"], "proponent", "question", unitLabel, [ah]);
  const ag = makeNode(["param", "param", "result"], "proponent", "answer");
  const qg = makeNode(["param", "param", "param"], "opponent", "question", unitLabel, [ag]);
  const af = makeNode(["param", "result"], "opponent", "answer", unitLabel, [qh]);
  const qf = makeNode(["param", "param"], "proponent", "question", unitLabel, [qg, af]);
  const iC = makeNode(["param"], "opponent", "answer", unitLabel, [qf]);

  const aA = makeNode(["result", "left", "result"], "proponent", "answer");
  const qA = makeNode(["result", "left", "param"], "opponent", "question", unitLabel, [aA]);
  const iA = makeNode(["result"], "proponent", "answer", unitLabel, [qA]);

  const aB = makeNode(["result", "right", "result"], "proponent", "answer");
  const qB = makeNode(["result", "right", "param"], "opponent", "question", unitLabel, [aB]);
  const iB = makeNode(["result"], "proponent", "answer", unitLabel, [qB]);

  const pairedArena = makeNode(["result"], "proponent", "answer", pair(unitLabel, unitLabel), [qA, qB]);

  const seq1 = [
    move(iC),
    move(qf, unitLabel, 0),
    move(af, unitLabel, 1),
    move(iA),
    move(qA, unitLabel, 3),
    move(qh, unitLabel, 2),
    move(qg, unitLabel, 1),
    move(ag, unitLabel, 6),
    move(ah, unitLabel, 5),
    move(aA, unitLabel, 4),
  ];
  const seq2 = [
    move(iC),
    move(qf, unitLabel, 0),
    move(af, unitLabel, 1),
    move(iB),
    move(qB, unitLabel, 3),
    move(qh, unitLabel, 2),
    move(ah, unitLabel, 5),
    move(aB, unitLabel, 4),
  ];

  const paired = pairSequence(seq1, seq2, pairedArena);
  assert.equal(paired.length, 2);
  for (const seq of paired) {
    assert.ok(initLegalityState(seq));
  }
  // In U1 then V1: s1 is at 1..2, s2 is at 3..4, <iA,iB> at 5,
  // U1's qh points to 2 (s1's af), qg points to 1 (s1's qf),
  // V1's qh points to 4 (s2's af)!
  const [uThenV] = paired;
  assert.equal(uThenV[7].back_edge, 2); // U1 qh -> s1 af
  assert.equal(uThenV[8].back_edge, 1); // U1 qg -> s1 qf
  assert.equal(uThenV[13].back_edge, 4); // V1 qh -> s2 af
});

test("handles full partial left pairing: Phase 1 deduplication, Phase 2 deduplication, and incomplete tails", () => {
  const af1 = makeNode(["param", "result"], "opponent", "answer");
  const qf1 = makeNode(["param", "param"], "proponent", "question", unitLabel, [af1]);
  const iC1 = makeNode(["param"], "opponent", "answer", unitLabel, [qf1]);
  const aA = makeNode(["result", "result"], "proponent", "answer");
  const qA = makeNode(["result", "param"], "opponent", "question", unitLabel, [aA]);
  const iA = makeNode(["result"], "proponent", "answer", unitLabel, [qA]);

  const af2 = makeNode(["param", "result"], "opponent", "answer");
  const qf2 = makeNode(["param", "param"], "proponent", "question", unitLabel, [af2]);
  const iC2 = makeNode(["param"], "opponent", "answer", unitLabel, [qf2]);
  const aB = makeNode(["result", "result"], "proponent", "answer");
  const qB = makeNode(["result", "param"], "opponent", "question", unitLabel, [aB]);
  const iB = makeNode(["result"], "proponent", "answer", unitLabel, [qB]);

  // Prefix-closed partial strategies:
  // sigma = { [], [iC], [iC, qf], [iC, qf, af], [iC, qf, af, iA], [iC, qf, af, iA, qA], [iC, qf, af, iA, qA, aA] }
  // tau   = { [], [iC], [iC, qf], [iC, qf, af], [iC, qf, af, iB], [iC, qf, af, iB, qB] } (ends mid-turn on qB!)
  const sigmaSeqs = [
    [],
    [move(iC1)],
    [move(iC1), move(qf1, unitLabel, 0)],
    [move(iC1), move(qf1, unitLabel, 0), move(af1, unitLabel, 1)],
    [move(iC1), move(qf1, unitLabel, 0), move(af1, unitLabel, 1), move(iA)],
    [move(iC1), move(qf1, unitLabel, 0), move(af1, unitLabel, 1), move(iA), move(qA, unitLabel, 3)],
    [move(iC1), move(qf1, unitLabel, 0), move(af1, unitLabel, 1), move(iA), move(qA, unitLabel, 3), move(aA, unitLabel, 4)],
  ];
  const tauSeqs = [
    [],
    [move(iC2)],
    [move(iC2), move(qf2, unitLabel, 0)],
    [move(iC2), move(qf2, unitLabel, 0), move(af2, unitLabel, 1)],
    [move(iC2), move(qf2, unitLabel, 0), move(af2, unitLabel, 1), move(iB)],
    [move(iC2), move(qf2, unitLabel, 0), move(af2, unitLabel, 1), move(iB), move(qB, unitLabel, 3)],
  ];

  const res = pairSequences(
    { contextArena: iC1, resultArena: iA, sequences: sigmaSeqs },
    { contextArena: iC2, resultArena: iB, sequences: tauSeqs },
  );

  // Expected plays:
  // Phase 1 (4): [], [iC], [iC, qf], [iC, qf, af]
  // Phase 2 (2): [iC, qf, af, qf], [iC, qf, af, qf, af]
  // Phase 3 (5):
  //   (iA, iB) -> [..., <iA,iB>]
  //   (iA, iB qB) -> [..., <iA,iB>, qB]
  //   (iA qA, iB) -> [..., <iA,iB>, qA]
  //   (iA qA, iB qB) -> [] (both have incomplete tails!)
  //   (iA qA aA, iB) -> [..., <iA,iB>, qA, aA]
  //   (iA qA aA, iB qB) -> [..., <iA,iB>, qA, aA, qB] (incomplete tail qB MUST stay at end!)
  // Total = 4 + 2 + 5 = 11 plays, zero duplicates!
  assert.equal(res.sequences.length, 11);

  for (const seq of res.sequences) {
    if (seq.length > 0) {
      assert.ok(initLegalityState(seq));
    }
  }

  // Verify the (iA qA aA, iB qB) play puts qB at the very end
  const longest = res.sequences.find(s => s.length === 9);
  assert.ok(longest);
  assert.deepEqual(longest[6].node.path, ["result", "left", "param"]);
  assert.deepEqual(longest[7].node.path, ["result", "left", "result"]);
  assert.deepEqual(longest[8].node.path, ["result", "right", "param"]);
  assert.equal(longest[8].back_edge, 5);
});

test("Phase 1 emits plays even when right strategy is empty", () => {
  const iC1 = makeNode(["param"], "opponent", "answer");
  const iA = makeNode(["result"], "proponent", "answer");
  const iC2 = makeNode(["param"], "opponent", "answer");
  const iB = makeNode(["result"], "proponent", "answer");

  const res = pairSequences(
    { contextArena: iC1, resultArena: iA, sequences: [[], [move(iC1)]] },
    { contextArena: iC2, resultArena: iB, sequences: [] },
  );

  assert.equal(res.sequences.length, 2);
});
