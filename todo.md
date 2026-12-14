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
