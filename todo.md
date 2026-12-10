# Next


## Arenas

- [x] Background matching arena strings and arena subtrees
- [x] Different shapes depending on Q/A
- [x] Outline hue depending on O/P
- [x] Encode aggregated nodes
- [] Background matching type strings
- [x] Figure out background when products e.g. `Nat x 1`
- [x] In e.g. nat -> nat, make sure the right "nat" arena is to the right of the root *
- [] Aggregation: display it like a stack of squares or circles instead of double outline
- [x] Each metavariable should get an index of its id
- [x] Review the attribute -> channel encodings.
- [x] Review for interference


## Strategies
- [x] Show subscripts in metavariable label moves
- [x] Separate specific from aggregate
- [x] Decide on position encodings for sequences: linear vs tree
- [x] Implement sequence for each kind of term
    + [x] Literals
    + [x] Variable (copycat)
    + [x] Lambdas
    + [x] Application
        * [x] Pairing
        * [x] Composition
        * [x] Eval
    + [] Addition
        * [] Simplify from lambda addition
- [] Figure out how to more strongly indicate sequencing: draw dashed arrows? But then that could be confused with tne unplayed nodes; yellow highlighting?
- [] Linked highlighting of copied variables?

## Test
- [x] Function (higher order?) applied to context variable argument: do we need variable strategy to be full projection, or is copycat enough?
- [x] Higher order functions
- [x] Variable in context of function type
- [x] Property-based tests!

## Misc
- [x] Get rid of interleavings page
- [] Use Abramsky & McCusker's equivalent presentation of CBV game semantics instead of Honda's
- [] Short mode for strategies: just justified sequences?
- [] Adapt Q/A of Honda and: construct arena A -> B and have strategies inhabit it; make initial context move be a Question; see Murkowski intro paper

## Tasks
TODO: define arena, define type, define term, define moves, define context, typing judgments.

+ Understand arenas:
    – T1. Identify the neighborhood of a node in an arena graph.
    This corresponds to identifying the enabling relation of an arena.
    – T2. Identify subtrees of an arena graph that are rooted at nodes that
have a Question label.
    This corresponds to identifying which moves of an arena correspond to calling lambda terms.
    – T3A. Identify the correspondence between a base type string, base arena string, and base arena graph.
    - T3B. Identify the correspondence between a type operator, arena operator, and graph operator.
    These two tasks taken together correspond to identifying how game semantics maps types to arenas.
    In the same way that types are constructed by composing base types, like "nat", via type operators, like "->", arenas are constructed by composing base arenas, like "Nat", via arena operators, like "=>".
    Similarly, the game semantics mapping from types to arenas is also constructed by composition: first, we map base types to base arenas, which corresponds to task T3A, and then we map type operators to arena operators, which corresponds to task T3B, such that the composition of those two pieces results in a mapping from any type to any arena.
    We can also think of this mapping as split into two steps: a mapping from a type name to an arena name, and a mapping from an arena name to an arena.
    - T4. Identify how each graph operator operates on graphs.
    This corresponds to understanding how the arena operators combine different arenas into a resulting arenas.
    More precisely, this corresponds to understanding how the arena operators combine the sets of moves, labeling functions, and enabling relations of different arenas into a set of moves, labeling function, and enabling relation of the resulting arena.
    – T5. Distinguish occurrences of the same base arena graph in an arena graph.
    When an arena operator is applied to base arena A and base arena B, the resulting set of moves is composed of the set of moves of arena A and the set of moves of arena B, but each move is tagged with the arena it came from (in mathematical terms, this is a disjoint union).
    This is essential to distinguish between moves which would otherwise look identical, and distinguishing multiple occurrences of the same base arena graph means understanding that otherwise identical moves that come from different base arenas remain separate and identifiable.


+ Understand strategies:
    – T6. Identify the correspondence between a context string, a context type
string, a context arena string, and context arena graph. Similarly,
identify the correspondence between a well-typed term string, result type string, result arena
string, and result arena graph.
    This is analogous to tasks T3A and T3B, but with an added first step: identifying the correspondence between a context string and context type string means understanding how the context is transformed into a context type, and identifying the correspondence between a well-typed term string and a result type string means understanding that we obtain a result type by type checking the well-typed term within the given context.
    – T7. Identify the correspondence between a strategy operator and how each strategy sequence in strategy substrings transforms into a strategy sequence in a strategy string, and similarly how each strategy subtree in strategy  substrings transforms into a strategy subtree in a strategy string.
    TODO here.
    – T8. Identify occurrences of different nodes with same move string label
in a strategy sequence.
    This corresponds to identifying when a value is passed around during the evaluation of a term. TODO: better explanation; assumptions here. TODO: linked highlighting? that is ON by default just for a first example in explainer.

+ Understand the relationship between arenas and strategies:
    – T9. Identify which nodes and edges in an arena graph are part of a strategy subtree, and which aren't.
    One way to think about types and terms is that a type describes the possible behaviors of all terms that inhabit that type. For instance, the type "nat" tells us we can compute the successor of all terms that are natural numbers.
    Under this framing, we can think of strategies as describing the behaviors of a term, and arenas as describing all the possible behaviors of all possible strategies that inhabit it.
    So identifying which nodes and edges of an arena graph are part of a strategy subtree corresponds to first noticing that a strategy's behavior is a subset of the behaviors allowed by an arena, and then identifying which subset of all arena behaviors a strategy corresponds to.
    – T10. Identify the correspondence between a strategy sequence and the two strategy subtrees, including how each strategy sequence back edge corresponds to a subtree edge, and how each strategy sequence node is a subtree node.
    TODO here: maybe get rid of this task; seems just like T10 + back edge, we could probably incorporate it into T9, or maybe it's still worth talking about this but in a more refined way?
    - TODO: maybe have a task which is like "identify that a strategy is a set of sequences in the context, result arena trees". But that seems silly, that's something I'll explain, and not a task.
