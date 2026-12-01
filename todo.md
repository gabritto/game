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
- [] Review the attribute -> channel encodings.
- [] Review for interference


## Strategies
- [] Show subscripts in metavariable label moves from copyIDs
- [] Separate specific from aggregate
- [] Decide on position encodings for sequences: linear vs tree
- [] Implement sequence for each kind of term
    + [x] Literals
    + [x] Variable (copycat)
    + [x] Lambdas
    + [] Application
        * [] Pairing
        * [] Composition
        * [] Eval
    + [] Addition
        * [] Simplify from lambda addition
- [] Maybe only show background highlighting on hover? To avoid having too much information displayed at once

## Test
- [] Function (higher order?) applied to context variable argument: do we need variable strategy to be full projection, or is copycat enough?
- [] Higher order functions
- [] Variable in context of function type

## Misc
- [] Get rid of interleavings page
- [] Use Abramsky & McCusker's equivalent presentation of CBV game semantics instead of Honda's

