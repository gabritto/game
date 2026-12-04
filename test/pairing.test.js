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
const { parseType, parseTypingJudgment } = await import("../dist/parser.js");
const {
  allInterleavings,
  composeStrategy,
  dedupeSequences,
  evalStrategyFromTypes,
  initLegalityState,
  maximalSequences,
  pairStrategy,
  strategyFromTerm,
  strategyToSequences,
  tryAppendLegalMove,
  typingJudgmentToTypedTerm,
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

function strategyFromSequences(contextArena, resultArena, sequences) {
  const keyOf = seq => JSON.stringify(seq.map(m => [m.node.path, m.back_edge ?? null]));
  const responseMap = new Map();
  for (const seq of sequences) {
    for (let i = 1; i < seq.length; i += 2) {
      responseMap.set(keyOf(seq.slice(0, i)), seq[i]);
    }
  }
  return {
    contextArena,
    resultArena,
    respond(oddPlay) {
      const template = responseMap.get(keyOf(oddPlay));
      return template ? { ...template } : undefined;
    },
  };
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

test("pairs ground values and combines initial copy paths", () => {
  const iC1 = makeNode(["param"], "opponent", "answer", pair(unitLabel, nvar(0)));
  const iC2 = makeNode(["param"], "opponent", "answer", pair(unitLabel, nvar(1)));
  const iA = makeNode(["result"], "proponent", "answer", nvar(0));
  const iB = makeNode(["result"], "proponent", "answer", lit(5));

  const first = {
    contextArena: iC1,
    resultArena: iA,
    respond(oddPlay) {
      return { label: oddPlay[0].label.right, node: iA, copyPath: ["param", "pright"] };
    },
  };
  const second = {
    contextArena: iC2,
    resultArena: iB,
    respond() {
      return { label: lit(5), node: iB };
    },
  };

  const res = strategyToSequences(pairStrategy(first, second));
  assert.equal(res.sequences.length, 1);
  const [seq] = res.sequences;
  assert.equal(seq.length, 2);
  assert.deepEqual(seq[0].label, pair(unitLabel, nvar(0)));
  assert.deepEqual(seq[1].label, pair(nvar(0), lit(5)));
  assert.equal(seq[1].back_edge, undefined);
  assert.deepEqual(seq[1].copyPath, { left: ["param", "pright"] });
});

test("deduplicates sequences without merging distinct labels or copy paths", () => {
  const context = makeNode(["param"], "opponent", "answer");
  const result = makeNode(["result"], "proponent", "answer", nvar(0));
  const leftCopy = ["param", "pleft"];
  const rightCopy = ["param", "pright"];
  const play = (label, copyPath) => [move(context), { ...move(result, label), copyPath }];

  const unique = dedupeSequences([
    play(lit(1), leftCopy),
    play({ value: 1, kind: "literal" }, [...leftCopy]),
    play(lit(1), rightCopy),
    play(lit(2), leftCopy),
  ]);

  assert.deepEqual(unique.map(([, res]) => [res.label, res.copyPath]), [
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

test("concatenates non-initial context calls sequentially and shifts second strategy back pointers", () => {
  // f: nat -> nat |- (f 1, f 2) : nat x nat
  const mkCallStrategy = (argValue, answerVar) => {
    const af = makeNode(["param", "right", "result"], "opponent", "answer", nvar(answerVar));
    const qf = makeNode(["param", "right", "param"], "proponent", "question", nvar(answerVar + 1), [af]);
    const iC = makeNode(["param"], "opponent", "answer", pair(unitLabel, unitLabel), [qf]);
    const iR = makeNode(["result"], "proponent", "answer", nvar(answerVar));
    return {
      contextArena: iC,
      resultArena: iR,
      respond(oddPlay) {
        if (oddPlay.length === 1) return move(qf, lit(argValue), 0);
        if (oddPlay.length === 3) return move(iR, oddPlay[2].label);
        return undefined;
      },
    };
  };

  const res = strategyToSequences(pairStrategy(mkCallStrategy(1, 10), mkCallStrategy(2, 20)));
  assert.deepEqual(res.sequences.map(s => s.length), [2, 4, 6]);
  assert.ok(res.sequences.every(s => initLegalityState(s)));

  const [seq] = maximalSequences(res.sequences);
  assert.deepEqual(seq.map(m => m.back_edge), [undefined, 0, 1, 0, 3, undefined]);
  assert.deepEqual(seq[1].label, lit(1));
  assert.deepEqual(seq[3].label, lit(2));
  assert.equal(seq[2].label.kind, "natVar");
  assert.equal(seq[4].label.kind, "natVar");
  assert.notEqual(seq[2].label.index, seq[4].label.index);
  assert.deepEqual(seq[5].label, pair(seq[2].label, seq[4].label));
});

test("keeps param O-moves inside atomic result turns and remaps back pointers across interleavings", () => {
  // f: nat -> nat |- (\x. f x, \y. f y)
  const mkClosureCall = (seed) => {
    const af = makeNode(["param", "right", "result"], "opponent", "answer", nvar(seed));
    const qf = makeNode(["param", "right", "param"], "proponent", "question", nvar(seed + 1), [af]);
    const iC = makeNode(["param"], "opponent", "answer", pair(unitLabel, unitLabel), [qf]);
    const aR = makeNode(["result", "result"], "proponent", "answer", nvar(seed));
    const qR = makeNode(["result", "param"], "opponent", "question", nvar(seed + 1), [aR]);
    const iR = makeNode(["result"], "proponent", "answer", unitLabel, [qR]);
    return {
      contextArena: iC,
      resultArena: iR,
      respond(oddPlay) {
        if (oddPlay.length === 1) return move(iR);
        if (oddPlay.length === 3) return move(qf, oddPlay[2].label, 0);
        if (oddPlay.length === 5) return move(aR, oddPlay[4].label, 2);
        return undefined;
      },
    };
  };

  const res = strategyToSequences(pairStrategy(mkClosureCall(30), mkClosureCall(40)));
  assert.ok(res.sequences.every(seq => initLegalityState(seq)));
  const max = maximalSequences(res.sequences);
  // Exactly 2 maximal interleavings: left then right, and right then left (never split on af)
  assert.equal(max.length, 2);
  for (const seq of max) {
    assert.equal(seq.length, 10);
    assert.deepEqual(seq.map(m => m.back_edge), [undefined, undefined, 1, 0, 3, 2, 1, 0, 7, 6]);
  }
  assert.deepEqual(max[0][2].node.path, ["result", "left", "param"]);
  assert.deepEqual(max[0][6].node.path, ["result", "right", "param"]);
  assert.deepEqual(max[1][2].node.path, ["result", "right", "param"]);
  assert.deepEqual(max[1][6].node.path, ["result", "left", "param"]);
});

test("prunes higher-order interleavings that violate well-bracketing", () => {
  // A = (1 -> 1) -> 1, B = (1 -> 1) -> 1
  // Out of C(4,2) = 6 raw interleavings, U1 V1 U2 V2 and V1 U1 V2 U2 violate well-bracketing -> 4 valid.
  const mkHo = () => {
    const iC = makeNode(["param"], "opponent", "answer");
    const ak = makeNode(["result", "param", "result"], "opponent", "answer");
    const qk = makeNode(["result", "param", "param"], "proponent", "question", unitLabel, [ak]);
    const aR = makeNode(["result", "result"], "proponent", "answer");
    const qR = makeNode(["result", "param"], "opponent", "question", unitLabel, [qk, aR]);
    const iR = makeNode(["result"], "proponent", "answer", unitLabel, [qR]);
    return strategyFromSequences(iC, iR, [[
      move(iC),
      move(iR),
      move(qR, unitLabel, 1),
      move(qk, unitLabel, 2),
      move(ak, unitLabel, 3),
      move(aR, unitLabel, 2),
    ]]);
  };

  const seqs = strategyToSequences(pairStrategy(mkHo(), mkHo())).sequences;
  assert.ok(seqs.every(seq => initLegalityState(seq)));
  const max = maximalSequences(seqs);
  assert.equal(max.length, 4);

  const signatures = max.map(s =>
    s.slice(2).map(m => m.node.path[1] === "left" ? "L" : "R").join("")
  ).sort();
  assert.deepEqual(signatures, [
    "LLLLRRRR", // U1 U2 V1 V2
    "LLRRRRLL", // U1 V1 V2 U2
    "RRLLLLRR", // V1 U1 U2 V2
    "RRRRLLLL", // V1 V2 U1 U2
  ]);
});

test("prunes higher-order interleavings that violate O-visibility", () => {
  // A = 1 -> (1 -> 1): U1 = [qA(1), aA(2)], U2 = [qh(3), ah(4)]
  // B = (1 -> 1) -> 1: V1 = [qB(1), ql1(2)], V2 = [al1(3), ql2(2)], V3 = [al2(5), aB(2)]
  // Playing V1 -> U1 -> V2 drops aA from O-view when ql2 jumps back to qB, pruning 3 of 10 raw interleavings -> 7 valid.
  const iC1 = makeNode(["param"], "opponent", "answer");
  const ah = makeNode(["result", "result", "result"], "proponent", "answer");
  const qh = makeNode(["result", "result", "param"], "opponent", "question", unitLabel, [ah]);
  const aA = makeNode(["result", "result"], "proponent", "answer", unitLabel, [qh]);
  const qA = makeNode(["result", "param"], "opponent", "question", unitLabel, [aA]);
  const iA = makeNode(["result"], "proponent", "answer", unitLabel, [qA]);
  const s1 = strategyFromSequences(iC1, iA, [[
    move(iC1),
    move(iA),
    move(qA, unitLabel, 1),
    move(aA, unitLabel, 2),
    move(qh, unitLabel, 3),
    move(ah, unitLabel, 4),
  ]]);

  const iC2 = makeNode(["param"], "opponent", "answer");
  const al = makeNode(["result", "param", "result"], "opponent", "answer");
  const ql = makeNode(["result", "param", "param"], "proponent", "question", unitLabel, [al]);
  const aB = makeNode(["result", "result"], "proponent", "answer");
  const qB = makeNode(["result", "param"], "opponent", "question", unitLabel, [ql, aB]);
  const iB = makeNode(["result"], "proponent", "answer", unitLabel, [qB]);
  const s2 = strategyFromSequences(iC2, iB, [[
    move(iC2),
    move(iB),
    move(qB, unitLabel, 1),
    move(ql, unitLabel, 2),
    move(al, unitLabel, 3),
    move(ql, unitLabel, 2),
    move(al, unitLabel, 5),
    move(aB, unitLabel, 2),
  ]]);

  const seqs = strategyToSequences(pairStrategy(s1, s2)).sequences;
  assert.ok(seqs.every(seq => initLegalityState(seq)));
  const max = maximalSequences(seqs).filter(s => s.length === 12);
  assert.equal(max.length, 7);

  const signatures = max.map(s =>
    s.slice(2).map(m => m.node.path[1] === "left" ? "L" : "R").join("")
  );
  assert.ok(!signatures.includes("RRLLRRLLRR")); // V1 U1 V2 U2 V3 (aA dropped by ql2)
  assert.ok(!signatures.includes("RRLLRRRRLL")); // V1 U1 V2 V3 U2 (aA dropped by ql2 & aB)
  assert.ok(!signatures.includes("RRRRLLRRLL")); // V1 V2 U1 V3 U2 (aA dropped by aB)
});

test("supports late callbacks pointing back into s1/s2 after the paired initial move", () => {
  // C = ((1 -> 1) -> (1 -> 1)):
  // s1 = [qf(0), af(1)]; s2 = [qf(0), af(1)];
  // After <iA, iB>, A calls h1 = qh(2) and O invokes callback qg(1) into s1;
  // then B calls h2 = qh(4) and O invokes callback qg(3) into s2.
  const mkLate = () => {
    const ah = makeNode(["param", "result", "result"], "opponent", "answer");
    const qh = makeNode(["param", "result", "param"], "proponent", "question", unitLabel, [ah]);
    const ag = makeNode(["param", "param", "result"], "proponent", "answer");
    const qg = makeNode(["param", "param", "param"], "opponent", "question", unitLabel, [ag]);
    const af = makeNode(["param", "result"], "opponent", "answer", unitLabel, [qh]);
    const qf = makeNode(["param", "param"], "proponent", "question", unitLabel, [qg, af]);
    const iC = makeNode(["param"], "opponent", "answer", unitLabel, [qf]);
    const aR = makeNode(["result", "result"], "proponent", "answer");
    const qR = makeNode(["result", "param"], "opponent", "question", unitLabel, [aR]);
    const iR = makeNode(["result"], "proponent", "answer", unitLabel, [qR]);
    return {
      contextArena: iC,
      resultArena: iR,
      respond(oddPlay) {
        if (oddPlay.length === 1) return move(qf, unitLabel, 0);
        if (oddPlay.length === 3) return move(iR);
        const last = oddPlay[oddPlay.length - 1];
        if (last.node === qR) return move(qh, unitLabel, 2);
        if (last.node === qg) return move(ag, unitLabel, oddPlay.length - 1);
        if (last.node === ah) return move(aR, unitLabel, 4);
        return undefined;
      },
    };
  };

  const paired = pairStrategy(mkLate(), mkLate());
  const iC = paired.contextArena;
  const qf = iC.children[0];
  const [qg, af] = qf.children;
  const qh = af.children[0];
  const ah = qh.children[0];
  const [qA, qB] = paired.resultArena.children;

  const play = [move(iC)];
  play.push(paired.respond(play)); // 1: s1 qf(0)
  play.push(move(af, unitLabel, 1)); // 2: s1 af(1)
  play.push(paired.respond(play)); // 3: s2 qf(0)
  play.push(move(af, unitLabel, 3)); // 4: s2 af(3)
  play.push(paired.respond(play)); // 5: <iA, iB>
  play.push(move(qA, unitLabel, 5)); // 6: qA(5)
  play.push(paired.respond(play)); // 7: qh(2) -> points into s1
  play.push(move(qg, unitLabel, 1)); // 8: qg(1) -> callback into s1
  play.push(paired.respond(play)); // 9: ag(8)
  play.push(move(ah, unitLabel, 7)); // 10: ah(7)
  play.push(paired.respond(play)); // 11: aA(6)
  play.push(move(qB, unitLabel, 5)); // 12: qB(5)
  play.push(paired.respond(play)); // 13: qh(4) -> points into s2
  play.push(move(qg, unitLabel, 3)); // 14: qg(3) -> callback into s2
  play.push(paired.respond(play)); // 15: ag(14)
  play.push(move(ah, unitLabel, 13)); // 16: ah(13)
  play.push(paired.respond(play)); // 17: aB(12)

  assert.ok(initLegalityState(play));
  assert.deepEqual(
    play.map(m => m.back_edge),
    [undefined, 0, 1, 0, 3, undefined, 5, 2, 1, 8, 7, 6, 5, 4, 3, 14, 13, 12],
  );
});

test("handles partial left pairing when first or second strategy diverges in Phase 1, 2, or 3", () => {
  const mkPartial = (stopAt) => {
    const af = makeNode(["param", "result"], "opponent", "answer");
    const qf = makeNode(["param", "param"], "proponent", "question", unitLabel, [af]);
    const iC = makeNode(["param"], "opponent", "answer", unitLabel, [qf]);
    const aR = makeNode(["result", "result"], "proponent", "answer");
    const qR = makeNode(["result", "param"], "opponent", "question", unitLabel, [aR]);
    const iR = makeNode(["result"], "proponent", "answer", unitLabel, [qR]);
    return {
      contextArena: iC,
      resultArena: iR,
      respond(oddPlay) {
        if (oddPlay.length === 1) return stopAt === 0 ? undefined : move(qf, unitLabel, 0);
        if (oddPlay.length === 3) return stopAt === 1 ? undefined : move(iR);
        if (oddPlay.length === 5) return stopAt === 2 ? undefined : move(aR, unitLabel, 4);
        return undefined;
      },
    };
  };

  // Phase 1 diverges immediately -> empty even-prefix set
  assert.deepEqual(strategyToSequences(pairStrategy(mkPartial(0), mkPartial(3))).sequences, []);

  // Phase 1 diverges after qf -> stops before Phase 2
  const phase1 = strategyToSequences(pairStrategy(mkPartial(1), mkPartial(3))).sequences;
  assert.deepEqual(phase1.map(s => s.length), [2]);
  assert.ok(phase1.every(s => initLegalityState(s)));

  // Phase 2 diverges after second qf -> stops before <iA, iB>
  const phase2 = strategyToSequences(pairStrategy(mkPartial(3), mkPartial(1))).sequences;
  assert.deepEqual(phase2.map(s => s.length), [2, 4]);
  assert.ok(phase2.every(s => initLegalityState(s)));

  // Phase 3 diverges on second qB -> Phase 1, Phase 2, <iA, iB>, and first qA->aA all succeed
  const phase3 = strategyToSequences(pairStrategy(mkPartial(3), mkPartial(2))).sequences;
  assert.deepEqual(phase3.map(s => s.length).sort((a, b) => a - b), [2, 4, 6, 8]);
  assert.ok(phase3.every(s => initLegalityState(s)));
});

test("Phase 1 emits plays even when right strategy diverges immediately", () => {
  const af1 = makeNode(["param", "result"], "opponent", "answer");
  const qf1 = makeNode(["param", "param"], "proponent", "question", unitLabel, [af1]);
  const iC1 = makeNode(["param"], "opponent", "answer", unitLabel, [qf1]);
  const iA = makeNode(["result"], "proponent", "answer");

  const af2 = makeNode(["param", "result"], "opponent", "answer");
  const qf2 = makeNode(["param", "param"], "proponent", "question", unitLabel, [af2]);
  const iC2 = makeNode(["param"], "opponent", "answer", unitLabel, [qf2]);
  const iB = makeNode(["result"], "proponent", "answer");

  const first = {
    contextArena: iC1,
    resultArena: iA,
    respond(oddPlay) {
      if (oddPlay.length === 1) return move(qf1, unitLabel, 0);
      return move(iA);
    },
  };
  const emptyRight = {
    contextArena: iC2,
    resultArena: iB,
    respond: () => undefined,
  };

  const res = strategyToSequences(pairStrategy(first, emptyRight));
  assert.deepEqual(res.sequences.map(s => s.length), [2]);
  assert.ok(initLegalityState(res.sequences[0]));
});

test("evalStrategy supports repeated higher-order calls to its argument", () => {
  const ev = evalStrategyFromTypes(parseType("nat -> nat"), parseType("nat"));
  const iC = ev.contextArena;
  const paramNode = iC.children.find(c => c.path.join(".") === "param.left.param");
  const argCall = paramNode.children.find(c => c.path.join(".") === "param.left.param.param");
  const fnRet = paramNode.children.find(c => c.path.join(".") === "param.left.result");
  const rightCall = iC.children.find(c => c.path.join(".") === "param.right.param");
  const rightRet = rightCall.children[0];

  const play = [move(iC, pair(unitLabel, unitLabel))];
  play.push(ev.respond(play)); // 1: param.left.param(*)
  play.push(move(argCall, lit(3), 1)); // 2: fn calls arg(3)
  play.push(ev.respond(play)); // 3: param.right.param(3)
  play.push(move(rightRet, lit(10), 3)); // 4: arg returns 10
  play.push(ev.respond(play)); // 5: param.left.param.result(10)
  play.push(move(argCall, lit(7), 1)); // 6: fn calls arg(7)
  play.push(ev.respond(play)); // 7: param.right.param(7)
  play.push(move(rightRet, lit(20), 7)); // 8: arg returns 20
  play.push(ev.respond(play)); // 9: param.left.param.result(20)
  play.push(move(fnRet, lit(30), 1)); // 10: fn returns 30
  play.push(ev.respond(play)); // 11: result(30)

  assert.ok(initLegalityState(play));
  assert.deepEqual(play.map(m => m.back_edge), [undefined, 0, 1, 0, 3, 2, 1, 0, 7, 6, 1, undefined]);
  assert.deepEqual(play[3].label, lit(3));
  assert.deepEqual(play[5].label, lit(10));
  assert.deepEqual(play[7].label, lit(7));
  assert.deepEqual(play[9].label, lit(20));
  assert.deepEqual(play[11].label, lit(30));
});

test("composeStrategy hides repeated internal B interactions and is associative", () => {
  const idNat = strategyFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment(String.raw`|- \x: nat. x`)));
  const doubleApp = strategyFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("f: nat -> nat |- f (f 0)")));
  const seqs = strategyToSequences(composeStrategy(idNat, doubleApp)).sequences;
  assert.equal(seqs.length, 1);
  assert.ok(initLegalityState(seqs[0]));
  assert.deepEqual(seqs[0].map(m => m.label), [unitLabel, lit(0)]);
  assert.deepEqual(seqs[0].map(m => m.back_edge), [undefined, undefined]);

  const ho1 = strategyFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("f: (unit -> unit) -> nat |- f")));
  const ho2 = strategyFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("g: (unit -> unit) -> nat |- g")));
  const ho3 = strategyFromTerm(typingJudgmentToTypedTerm(parseTypingJudgment("h: (unit -> unit) -> nat |- h")));
  const lhs = strategyToSequences(composeStrategy(composeStrategy(ho1, ho2), ho3)).sequences;
  const rhs = strategyToSequences(composeStrategy(ho1, composeStrategy(ho2, ho3))).sequences;
  const key = seq => JSON.stringify(seq.map(m => [m.node.path, m.back_edge ?? null]));
  assert.deepEqual(lhs.map(key).sort(), rhs.map(key).sort());
});
