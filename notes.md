# Game semantics visualization

## Programming language

```
G ::= nat | unit
T ::= G | T -> T | T x T | (T)
t ::= n | x | \x: T. t | t t | t + t | (t)
```

## Arenas
```
A ::= 1 | Nat | A => A | A \otimes A
```
