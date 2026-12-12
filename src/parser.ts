import grammarSource from "../language.ohm?raw";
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

export type LocatedTypeNode = TypeNode & { sourceStart?: number };

export type TypingJudgment = {
	context: ContextNode;
	term: TermNode;
	annotatedType?: LocatedTypeNode;
};

export type ContextNode = {
	bindings: [string, LocatedTypeNode][];
	emptySymbol?: { sourceString: string; sourceStart: number };
};

export const languageGrammar = ohm.grammar(grammarSource);

const semantics = languageGrammar
	.createSemantics()
	.addOperation<TypeNode>("toType", {
		Type_function(parameter, _arrow, result) {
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
	.addOperation<LocatedTypeNode>("toTypeAnnotation", {
		TypeAnnotation(_colon, type) {
			return { ...type.toType(), sourceStart: type.source.startIdx };
		},
	})
	.addOperation<TypingJudgment>("toTypingJudgment", {
		TypingJudgment(context, _turnstile, term, annotationOpt) {
			const judgment: TypingJudgment = {
				context: context.toContext(),
				term: term.toTerm(),
			};
			if (annotationOpt.children.length > 0) {
				judgment.annotatedType = annotationOpt.child(0).toTypeAnnotation();
			}
			return judgment;
		},
	})
	.addOperation<ContextNode>("toContext", {
		TypingContext_empty(dot) {
			return {
				bindings: [],
				emptySymbol: { sourceString: dot.sourceString, sourceStart: dot.source.startIdx },
			};
		},
		TypingContext_bindings(bindings) {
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
