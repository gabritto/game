import { readFileSync } from "node:fs";
import * as ohm from "ohm-js";

export type TypeNode =
	| { kind: "NatType" }
	| { kind: "UnitType" }
	| { kind: "FunctionType"; parameter: TypeNode; result: TypeNode }
	| { kind: "ProductType"; left: TypeNode; right: TypeNode };

export type TermNode =
	| { kind: "NumberLiteral"; value: number }
	| { kind: "Variable"; name: string }
	| {
			kind: "Lambda";
			parameter: string;
			parameterType: TypeNode;
			body: TermNode;
		}
	| { kind: "Application"; callee: TermNode; argument: TermNode }
	| { kind: "Addition"; left: TermNode; right: TermNode };

const grammarSource = readFileSync(new URL("./language.ohm", import.meta.url), "utf8");

export const languageGrammar = ohm.grammar(grammarSource);

const semantics = languageGrammar
	.createSemantics()
	.addOperation<TypeNode>("toType", {
		Type_function(parameter, _arrow, result) {
			return {
				kind: "FunctionType",
				parameter: parameter.toType(),
				result: result.toType(),
			};
		},
		ProductType_product(left, _times, right) {
			return {
				kind: "ProductType",
				left: left.toType(),
				right: right.toType(),
			};
		},
		TypeAtom_nat(_) {
			return { kind: "NatType" };
		},
		TypeAtom_unit(_) {
			return { kind: "UnitType" };
		},
		TypeAtom_paren(_open, type, _close) {
			return type.toType();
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
