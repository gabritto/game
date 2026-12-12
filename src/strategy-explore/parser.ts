import grammarSource from "./language.ohm?raw";
import * as ohm from "ohm-js";

export type TypeNode = { sourceString?: string } & (
	| { kind: "NatType" }
	| { kind: "UnitType" }
	| { kind: "FunctionType"; parameter: TypeNode; result: TypeNode }
	| { kind: "ProductType"; left: TypeNode; right: TypeNode }
);

export type FunctionType = Extract<TypeNode, { kind: "FunctionType" }>;
export type ProductType = Extract<TypeNode, { kind: "ProductType" }>;


export type TermNode =
	| { kind: "NumberLiteral"; value: number }
	| { kind: "UnitLiteral" }
	| { kind: "Variable"; name: string }
	| {
			kind: "Lambda";
			parameter: string;
			parameterType: TypeNode;
			body: TermNode;
		}
	| { kind: "Application"; callee: TermNode; argument: TermNode }
	| { kind: "Addition"; left: TermNode; right: TermNode };

export type TypingJudgment = {
	context: ContextNode;
	term: TermNode;
};

export type LocatedTypeNode = TypeNode & { sourceStart?: number };

export type EvalStrategyNode = {
	kind: "EvalStrategy";
	argumentType: LocatedTypeNode;
	resultType: LocatedTypeNode;
};

export type PlusStrategyNode = {
	kind: "PlusStrategy";
};

export type ProjectionStrategyNode = {
	kind: "ProjectionStrategy";
	index: number;
	types: LocatedTypeNode[];
};

export type StrategyInput =
	| { kind: "TypingJudgment"; judgment: TypingJudgment }
	| EvalStrategyNode
	| PlusStrategyNode
	| ProjectionStrategyNode;

export type ContextNode = {
	bindings: [string, LocatedTypeNode][]
};

export const languageGrammar = ohm.grammar(grammarSource);

const semantics = languageGrammar
	.createSemantics()
	.addOperation<TypeNode>("toType", {
		Type_function(parameter, _arrow, result) {
			parameter.source
			return {
				kind: "FunctionType",
				sourceString: this.sourceString,
				parameter: parameter.toType(),
				result: result.toType(),
			};
		},
		ProductType_product(left, _times, right) {
			return {
				kind: "ProductType",
				sourceString: this.sourceString,
				left: left.toType(),
				right: right.toType(),
			};
		},
		TypeAtom_nat(_) {
			return { kind: "NatType", sourceString: this.sourceString };
		},
		TypeAtom_unit(_) {
			return { kind: "UnitType", sourceString: this.sourceString };
		},
		TypeAtom_paren(_open, type, _close) {
			return { ...type.toType(), sourceString: this.sourceString };
		},
	})
	.addOperation<TermNode>("toTerm", {
		Lambda(_lambda, parameter, _colon, parameterType, _dot, body) {
			return {
				kind: "Lambda",
				parameter: parameter.sourceString,
				parameterType: parameterType.toType(),
				body: body.toTerm(),
			};
		},
		Addition_plus(left, _plus, right) {
			return {
				kind: "Addition",
				left: left.toTerm(),
				right: right.toTerm(),
			};
		},
		Application_apply(callee, argument) {
			return {
				kind: "Application",
				callee: callee.toTerm(),
				argument: argument.toTerm(),
			};
		},
		TermAtom_number(number) {
			return {
				kind: "NumberLiteral",
				value: Number(number.sourceString),
			};
		},
		TermAtom_variable(identifier) {
			return {
				kind: "Variable",
				name: identifier.sourceString,
			};
		},
		TermAtom_paren(_open, term, _close) {
			return term.toTerm();
		},
		TermAtom_unit(_unit) {
			return {
				kind: "UnitLiteral",
			};
		},
	})
	.addOperation<TypingJudgment>("toTypingJudgment", {
		TypingJudgment(context, _turnstile, term) {
			return {
				context: context.toContext(),
				term: term.toTerm(),
			};
		},
	})
	.addOperation<LocatedTypeNode[]>("toTypeList", {
		TypeList(list) {
			return list.asIteration().children.map(type => ({
				...type.toType(),
				sourceStart: type.source.startIdx,
			}));
		},
	})
	.addOperation<EvalStrategyNode>("toEvalStrategy", {
		EvalStrategy(_ev, _open, argumentType, _comma, resultType, _close) {
			return {
				kind: "EvalStrategy",
				argumentType: { ...argumentType.toType(), sourceStart: argumentType.source.startIdx },
				resultType: { ...resultType.toType(), sourceStart: resultType.source.startIdx },
			};
		},
	})
	.addOperation<ProjectionStrategyNode>("toProjectionStrategy", {
		ProjectionStrategy(_pi, _open, index, _semi, typeList, _close) {
			return {
				kind: "ProjectionStrategy",
				index: Number(index.sourceString),
				types: typeList.toTypeList(),
			};
		},
	})
	.addOperation<ContextNode>("toContext", {
		TypingContext(bindings) {
			return {
				bindings: bindings.asIteration().children.map(binding => {
					const [name, _colon, type] = binding.children;
					return [name.sourceString, { ...type.toType(), sourceStart: type.source.startIdx }];
				}),
			};
		},
	});

export function parseType(source: string): TypeNode {
	const match = languageGrammar.match(source, "Type");
	if (match.failed()) {
		throw new SyntaxError(match.message);
	}
	return semantics(match).toType();
}

export function parseTypeList(source: string): LocatedTypeNode[] {
	const match = languageGrammar.match(source, "TypeList");
	if (match.failed()) {
		throw new SyntaxError(match.message);
	}
	return semantics(match).toTypeList();
}

export function parseTerm(source: string): TermNode {
	const match = languageGrammar.match(source, "Term");
	if (match.failed()) {
		throw new SyntaxError(match.message);
	}
	return semantics(match).toTerm();
}

export function parseTypingJudgment(source: string): TypingJudgment {
	const match = languageGrammar.match(source, "TypingJudgment");
	if (match.failed()) {
		throw new SyntaxError(match.message);
	}
	return semantics(match).toTypingJudgment();
}

export function parseEvalStrategy(source: string): EvalStrategyNode {
	const match = languageGrammar.match(source, "EvalStrategy");
	if (match.failed()) {
		throw new SyntaxError(match.message);
	}
	return semantics(match).toEvalStrategy();
}

export function parseProjectionStrategy(source: string): ProjectionStrategyNode {
	const match = languageGrammar.match(source, "ProjectionStrategy");
	if (match.failed()) {
		throw new SyntaxError(match.message);
	}
	return semantics(match).toProjectionStrategy();
}

export function parseStrategyInput(source: string): StrategyInput {
	if (/^\s*ev\s*\(/.test(source)) {
		return parseEvalStrategy(source);
	}
	if (/^\s*plus\s*$/.test(source)) {
		return { kind: "PlusStrategy" };
	}
	if (/^\s*pi\s*\(/.test(source)) {
		return parseProjectionStrategy(source);
	}
	return { kind: "TypingJudgment", judgment: parseTypingJudgment(source) };
}
