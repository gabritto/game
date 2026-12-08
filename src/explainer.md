Game semantics is a style of denotational semantics in which terms of a programming language are interpreted as an interaction between the context and the term that is being evaluated.
The term and the context interact through a sequence of **moves**, in an analogy to moves in a game, and this interaction captures, in a sense, the computation of the term.

This guide aims to introduce the basic concepts of game semantics for people who are familiar with basic concepts of programming language theory, such as operational semantics.
No knowledge of category theory is required.

By the end of this guide, our goal is to provide game semantics for the following language:

**Syntax**

$$
\begin{array}{lrcl}
\text{Ground types} & G &::=& \text{nat} \mid \text{unit} \\
\text{Types}        & T &::=& G \mid T \to T \mid T \times T \mid (T) \\
\text{Terms}        & t &::=& n \mid () \mid x \mid \lambda x : T.\, t \mid t\; t \mid t + t \mid (t) \\
\text{Values}       & v &::=& n \mid () \mid \lambda x : T.\, t \\
\text{Contexts}     & \Gamma &::=& \cdot \mid \Gamma, x : T
\end{array}
$$

**Typing rules** ($\Gamma \vdash t : T$)

$$
\begin{gathered}
\dfrac{}{\Gamma \vdash n : \text{nat}}\;\text{\small (T-Nat)}
\qquad
\dfrac{}{\Gamma \vdash () : \text{unit}}\;\text{\small (T-Unit)}
\qquad
\dfrac{x : T \in \Gamma}{\Gamma \vdash x : T}\;\text{\small (T-Var)}
\\[1.5em]
\dfrac{\Gamma, x : T_1 \vdash t : T_2}{\Gamma \vdash \lambda x : T_1.\, t : T_1 \to T_2}\;\text{\small (T-Abs)}
\qquad
\dfrac{\Gamma \vdash t_1 : T_1 \to T_2 \qquad \Gamma \vdash t_2 : T_1}{\Gamma \vdash t_1\; t_2 : T_2}\;\text{\small (T-App)}
\\[1.5em]
\dfrac{\Gamma \vdash t_1 : \text{nat} \qquad \Gamma \vdash t_2 : \text{nat}}{\Gamma \vdash t_1 + t_2 : \text{nat}}\;\text{\small (T-Add)}
\end{gathered}
$$

**Big-step operational semantics** ($t \Downarrow v$)

$$
\begin{gathered}
\dfrac{}{v \Downarrow v}\;\text{\small (E-Val)}
\qquad
\dfrac{t_1 \Downarrow n_1 \qquad t_2 \Downarrow n_2 \qquad n = n_1 + n_2}{t_1 + t_2 \Downarrow n}\;\text{\small (E-Add)}
\\[1.5em]
\dfrac{t_1 \Downarrow \lambda x : T.\, t \qquad t_2 \Downarrow v_2 \qquad t[x \mapsto v_2] \Downarrow v}{t_1\; t_2 \Downarrow v}\;\text{\small (E-App)}
\end{gathered}
$$

There are many different flavors of game semantics, depending on the programming language being interpreted. Our language is statically typed and uses call-by-value evaluation, so we'll pick a typed, call-by-value flavor of game semantics based on the work of Honda & Yoshida [@HONDA1999].

## Overview

Informally, game semantics models computation as a game between two players, Opponent (O) and Proponent (P), which play moves following certain rules.
This game corresponds to interactions between a context (Opponent) and a term (Proponent), and the rules to be followed are dictated by the type of the term and the type of the variables in the context.
These interactions are represented as a sequence of **moves**.
For instance, we can interpret the term 13 on the empty context ($ \cdot \vdash 3 : nat $) as the following interaction:

$$
\begin{array}{llll}
& * & 13 & \\
& O \: (Ctx) & P \: (Term) & \\
\end{array}
$$

We can read this interaction as the context (O) saying, "Give me the evaluation result for the empty context", and the term (P) saying, "The result is 13".
The set of all such interactions between a context and a term is called a **strategy**.

The moves a player is allowed to play is determined by **arenas**.
Arenas are defined by interpreting the types of our programming language.
In the example above, the moves used in the sequence are $*$ and $13$.
The term $13$ has type $nat$, which is interpreted as an arena called $Nat$, and $Nat$ allows the player (P) to play any natural number as a move.
Similarly, the empty context $\cdot$ can be though of as having type $unit$, which is interpreted as an arena called $\mathbbm{1}$, which allows the player (O) to play only a single move $*$.

In addition to determining a set of allowed moves by Opponent and Proponent, an arena also determines which moves enable other moves.
For instance, consider the interpretation of $\vdash \lambda x : nat . x + 1 : nat -> nat $

$$
\begin{array}{cccc}
\move{0}{*} & \move{1}{*} & \jmove{2}{1}{n} & \jmove{3}{2}{n + 1} \\
O & P & O & P \\
\end{array}
$$

We can read this interaction as the following conversation:

- O: Give me the evaluation result for the empty context.
- P: The result is a function.
- O: What's the function result for argument $n$?
- P: The function result is $n+1$.

In the example above, the moves that can be played by Opponent and Proponent when evaluating the term are dictated by the type of the term, $nat \to nat$, which is interpreted as an arena called $Nat \Rightarrow Nat$.
Arena $Nat \Rightarrow Nat$ defines that first, the term (P) can play only move $*$ (meaning "the result is a function").
Then, this arena says that this move _enables_ one move for each natural number that the context (O) can play to ask for a result ("what's the result for argument $n$?").
Finally, each of these moves in turn enable one move for each natural number that the term (P) can play to answer Opponent's question ("the function result is $n+1$").
The strategy for $\vdash \lambda x : nat . x + 1 : nat -> nat $ then is the set of all the interactions that look like the one above, for $n = 0, 1, \ldots$.

Now we're ready to formally define arenas and strategies, and then we'll be able to define a game semantics interpretation for every type and term in our language.

## Arenas

Formally, an arena $A$ is a triple $\braket{M_{A}, \lambda_{A}, \vdash_{A}}$ where:

- $M_{A}$ is a set of **moves**;
- $\lambda_{A}: M_{A} \to \{O, P\} \times \{Q, A\}$ is a labeling function which labels each move as either **O**pponent or **P**roponent and either **Q**uestion or **A**nswer;
- $~\vdash_{A}~\subseteq (M_{A} + \{\cdot\}) \times M_{A}$ is the enabling relation between moves (and special element&nbsp;$\cdot$), and it defines which moves enable which other moves (with $\cdot$ enabling initial moves). This relation must satisfy:
  - $\cdot \vdash_{A} m \implies \lambda_{A}(m) = PA \land n \vdash_{A} m \implies n = \cdot$ (an initial move is always proponent answer, and no move enables it)
  - $n \vdash_{A} m \land \lambda_{A}^{QA}(n) = A \implies \lambda_{A}^{QA}(m) = Q$ (answers are enabled by questions)
  - $n \vdash_{A} m \land n \neq \cdot \implies \lambda_{A}^{OP}(n) \neq \lambda_{A}^{OP}(m)$ (opponent moves enable proponent moves and vice versa)

As we saw above, we interpret type $nat$ as arena $Nat = \braket{\mathbb{N}, \lambda_{Nat}(n) = PA, \cdot \vdash_{Nat} n}$. We write this as $\llbracket nat \rrbracket = Nat$.

TODO: fat arrow and tensor product


## References

[^ref]


===

In the explanation that follows, we'll omit some constraints that are part of the definitions but which do not contribute to the data and task abstractions.

The two main concepts to understand game semantics are **arenas** and **strategies**.
An arena is the game semantics interpretation of a type in a programming language, and a strategy is the interpretation of a well-typed term under a given context.
Intuitively, strategies are objects which capture the interactions between a term as it is evaluated, and the context in which it is being evaluated, and arenas are objects which dictate which interactions are possible.

Formally, an arena $A$ is a triple $\braket{M_{A}, \lambda_{A}, \vdash_{A}}$ where:

- $M_{A}$ is a set of **moves**;
- $\lambda_{A}: M_{A} \to \{O, P\} \times \{Q, A\}$ is a labeling function which labels each move as either **O**pponent or **P**roponent and either **Q**uestion or **A**nswer;
- $~\vdash_{A}~\subseteq (M_{A} + \{\cdot\}) \times M_{A}$ is the enabling relation between moves (and special element&nbsp;$\cdot$), and it defines which moves enable which other moves (with $\cdot$ enabling initial moves). This relation must satisfy:
  - $\cdot \vdash_{A} m \implies \lambda_{A}(m) = PA \land n \vdash_{A} m \implies n = \cdot$ (an initial move is always proponent answer, and no move enables it)
  - $n \vdash_{A} m \land \lambda_{A}^{QA}(n) = A \implies \lambda_{A}^{QA}(m) = Q$ (answers are enabled by questions)
  - $n \vdash_{A} m \land n \neq \cdot \implies \lambda_{A}^{OP}(n) \neq \lambda_{A}^{OP}(m)$ (opponent moves enable proponent moves and vice versa)

As an example, if the programming language we're interpreting into game semantics has a type $nat$ of natural numbers, we interpret this type as arena $Nat = \braket{\mathbb{N}, \lambda_{Nat}(n) = PA, \cdot \vdash_{Nat} n}$.
We write this as $\llbracket nat \rrbracket = Nat$.
In a similar way, if the programming language has a type $bool$, we interpret it as an arena $Bool = \braket{\{ true, false \}, \lambda_{Bool}(b) = PA, \cdot \vdash_{Bool} b}$, and so on for other ground types of the programming language.

A strategy is a set of justified sequences of moves from one arena $A$ to another arena $B$.
By justified sequence of moves, we mean a sequence of moves in which each move in the sequence (except initial ones) have a justification pointer which points to a previous move in the sequence.
More formally, a **justified sequence** $s$ from arena $A$ to arena $B$ is a pair $\braket{\underline{s}, \curvearrowleft}$ where:

- $\underline{s}$ is a sequence $m_0 m_1 \cdots m_{n}$ of moves in $M_{A} \uplus M_{B}$, i.e. a sequence of moves in the disjoint union of moves of $A$ and $B$
- $\curvearrowleft$ is a justification relation between indices of the sequence. $i \curvearrowleft j$ means "i justifies j", and it is such that:
  - if $i \curvearrowleft j$, then $i < j$;
  - each $j$ has at most one $i$ which justifies it;
  - only two indices in the sequence don't have a justifier: $0$, such that $m_{0}$ must be an initial move in $A$, and $k$ (for some unique $k$), such that $m_{k}$ is an initial move in $B$;
  - if $i \curvearrowleft j$, then either $m_{i} \vdash_{A} m_{j}$ or $m_{i} \vdash_{B} m_{j}$, that is, justification respects $A$ and $B$'s enabling relations.
- In a justified sequence from $A$ to $B$, moves from arena $A$ have inverted O-P labeling; we represent this new labeling function by $\overline{\lambda_{A}}$.
  Similarly, we write $\overline{A}$ for $A$ but with labeling function $\overline{\lambda_{A}}$.

Then, a **strategy** $\sigma$ from $A$ to $B$ is a prefix-closed set of justified sequences from $A$ to $B$.
Prefix-closed means that if a sequence $sm$ is in $\sigma$, then $s$ is in $\sigma$.
As an example of a strategy, consider a language with natural number constants.
The well-typed term $\cdot \vdash 3$ is interpreted as a strategy from the empty context arena, $\mathbbm{1}$, which has only a single initial move $*$, to the arena $Nat$ of natural numbers.
This strategy is exactly $\{\varepsilon, *, * \, 3 \}$, where $\varepsilon$ stands for the empty sequence.
We write this as $\llbracket \cdot \vdash 3 \rrbracket = \{\varepsilon, *, * \, 3 \}$.

Besides those basic concepts, there are operators which we can use to combine arenas and strategies.
Just as there are type constructors in a programming language, there are arena operators in game semantics.
For instance, the function type constructor $\to$, which given two types, $T_1$ and $T_2$, constructs a function type $T_1 \to T_2$, has an equivalent operator in game semantics.
The $\Rightarrow$ operator on arenas takes two arenas, $A$ and $B$, and constructs a new arena $A \Rightarrow B$.
Similarly, the product type constructor $\times$ gives rise to the tensor product operator $\otimes$ on arenas.
<!-- TODO: actually define this? -->

For combining strategies, the basic operator is composition: given strategies $\sigma$ from arena $A$ to $B$, and $\tau$ from $B$ to $C$, we can compose $\sigma$ and $\tau$, indicated by $\sigma;\tau$, and obtain a new strategy from $A$ to $C$.
Strategy composition works by combining all pairs of justified sequences $s$, $t$, where $s$ is from $\sigma$, $t$ is from $\tau$, such that the subsequences of moves of arena $B$ in $s$ and $t$ are the same. The result of combining those justified sequences is then a new justified sequence interleaving the moves from $s$ and $t$ of arenas $A$ and $C$, but omitting the moves from $B$.
For instance, consider the previous example strategy $\llbracket \cdot \vdash 3 \rrbracket = \{\varepsilon, *, * \, 3 \}$ from arena $\mathbbm{1}$ to $Nat$, and a strategy from $Nat$ to $Bool$ given by $\{\varepsilon, 3, 3 \, true\}$.
We can compose the justified sequence $* \, 3$ from the first strategy with the justified sequence $3 \, true$ from the second one.
Note that in $* \, 3$, the first move is of arena $\mathbbm{1}$, and the second is of $Nat$, and in $3 \, true$, the first move is of $Nat$ arena, and the second is of $Bool$.
The moves of arena $Nat$ in both sequences form the same subsequence ($3$), and so we can compose them, and omit that subsequence, such that we end up with the sequence $* \, true$ as a result.
So the composition of those two strategies is $\{\varepsilon, *, * \, true \}$.
