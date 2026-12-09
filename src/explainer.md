Game semantics is a style of denotational semantics in which terms of a programming language are interpreted as an interaction between the context and the term that is being evaluated.
The term and the context interact through a sequence of **moves**, in an analogy to moves in a game, and this interaction captures, in a sense, the computation of the term.

This guide aims to introduce the basic concepts of game semantics for people who are familiar with basic concepts of programming language theory, such as operational semantics.
No knowledge of category theory is required.

By the end of this guide, our goal is to provide game semantics for the following language:

**Syntax**

$$
\begin{array}{lrcl}
\text{Base types} & G &::=& \text{nat} \mid \text{unit} \\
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
For instance, we can interpret the term 13 on the empty context ($ \cdot \vdash 13 : nat $) as the following interaction:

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
Similarly, the empty context $\cdot$ can be thought of as having type $unit$, which is interpreted as an arena called $\mathbbm{1}$, which allows the player (O) to play only a single move $*$.

In addition to determining a set of allowed moves by Opponent and Proponent, an arena also determines which moves enable other moves.
For instance, consider the interpretation of $\cdot \vdash \lambda x : nat . x + 1 : nat \to nat $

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
The arrows in the sequence above are *justification pointers*: they point from a move to the move that enabled it.
The strategy for $\cdot \vdash \lambda x : nat . x + 1 : nat \to nat $ then is the set of all the interactions that look like the one above, for $n = 0, 1, \ldots$.

Now we're ready to formally define arenas and strategies, and then we'll be able to define a game semantics interpretation for every type and term in our language.

## Arenas

Formally, an arena $A$ is a triple $\braket{M_{A}, \lambda_{A}, \vdash_{A}}$ where:

- $M_{A}$ is a set of **moves**;
- $\lambda_{A}: M_{A} \to \{O, P\} \times \{Q, A\}$ is a labeling function which labels each move as either **O**pponent or **P**roponent and either **Q**uestion or **A**nswer;
- $~\vdash_{A}~\subseteq (M_{A} + \{\cdot\}) \times M_{A}$ is the enabling relation between moves (and special element&nbsp;$\cdot$), and it defines which moves enable which other moves (with $\cdot$ enabling initial moves). This relation must satisfy:
  - $\cdot \vdash_{A} m \implies \lambda_{A}(m) = PA \land n \vdash_{A} m \implies n = \cdot$ (an initial move is always proponent answer, and no move enables it)
  - $n \vdash_{A} m \land \lambda_{A}^{QA}(n) = A \implies \lambda_{A}^{QA}(m) = Q$ (answers are enabled by questions)
  - $n \vdash_{A} m \land n \neq \cdot \implies \lambda_{A}^{OP}(n) \neq \lambda_{A}^{OP}(m)$ (opponent moves enable proponent moves and vice versa)

Just as our programming language has base types $nat$ and $unit$, $Nat$ and $\mathbbm{1}$ are our base arenas.
As we saw above, we interpret type $nat$ as arena $Nat = \braket{\mathbb{N}, \lambda_{Nat}(n) = PA, \cdot \vdash_{Nat} n}$. We write this as $\llbracket nat \rrbracket = Nat$.
Similarly, we interpret type $unit$ as arena $\mathbbm{1} = \braket{\{*\}, \lambda_{\mathbbm{1}}(*) = PA, \cdot \vdash_{\mathbbm{1}} *}$.

And, as our language has type operators $\to$ and $\times$, we need to define corresponding arena operators $\Rightarrow$ and $\otimes$.

Given arenas $A$ and $B$, we will now define arena $A \Rightarrow B$.
But in order to do that, it is useful to first think of an arena $A$ as a forest, where each move is a node, each tree is rooted at an initial move, and there is an edge from $m$ to $n$ if $m$ enables $n$ ($m \vdash_{A} n$).

With that in mind, we can now define $A \Rightarrow B = \braket{M_{A \Rightarrow B}, \lambda_{A \Rightarrow B}, \vdash_{A \Rightarrow B}}$ in two steps:

1. For each initial move $m_i$ of $A$ (with $\cdot \vdash_{A} m_i$), let $A_i = \braket{M_{A_i}, \lambda_{A_i}, \vdash_{A_i}}$ be the tree in $A$ rooted at $m_i$.
We construct arena $C_i = \braket{M_{C_i}, \lambda_{C_i}, \vdash_{C_i}}$ by taking the disjoint union of moves of $A_i$ and $B$, reversing the O-P labels of $A_i$, relabeling its root $m_i$ to $OQ$, and connecting $m_i$ to every initial move of $B$:
   - $M_{C_i} = M_{A_i} \uplus M_{B}$;
   - $\lambda_{C_i}$ is such that:
     - $\lambda_{C_i}(m_i) = OQ$, i.e. the root of $A_i$ is labeled $OQ$,
     - $\lambda_{C_i}(m) = \overline{\lambda_{A_i}}(m)$ for $m \in M_{A_i}$ with $m \neq m_i$, where $\overline{\lambda_{A_i}}$ is $\lambda_{A_i}$ with the O-P labels reversed,
     - $\lambda_{C_i}(m) = \lambda_{B}(m)$ for $m \in M_{B}$, i.e. moves from $B$ keep their labels;
   - $\vdash_{C_i}$ is such that:
     - $\cdot \vdash_{C_i} m_i$, i.e. $m_i$ is the root and only initial move of $C_i$,
     - $m_i \vdash_{C_i} m_{B}$ for every $m_{B} \in M_{B}$ with $\cdot \vdash_{B} m_{B}$, i.e. the root of $A_i$ enables every initial move in $B$,
     - $m \vdash_{C_i} n$ for $m, n \in M_{A_i}$ with $m \vdash_{A_i} n$ and for $m, n \in M_{B}$ with $m \vdash_{B} n$, i.e. we preserve the enabling relations from $A_i$ and $B$ for non-initial moves.
2. We construct arena $A \Rightarrow B$ by taking the disjoint union of the moves of all $C_i$'s together with a special move $*$, and connecting $*$ to the root $m_i$ of each $C_i$:
   - $M_{A \Rightarrow B} = \{*\} \uplus \biguplus_{i} M_{C_i}$;
   - $\lambda_{A \Rightarrow B}$ is such that:
     - $\lambda_{A \Rightarrow B}(*) = PA$,
     - $\lambda_{A \Rightarrow B}(m) = \lambda_{C_i}(m)$ for $m \in M_{C_i}$;
   - $\vdash_{A \Rightarrow B}$ is such that:
     - $\cdot \vdash_{A \Rightarrow B} *$, i.e. the special move $*$ is the only initial move,
     - $* \vdash_{A \Rightarrow B} m_i$ for each $C_i$, i.e. $*$ enables the root of every $C_i$,
     - $m \vdash_{A \Rightarrow B} n$ for $m, n \in M_{C_i}$ with $m \vdash_{C_i} n$, i.e. we preserve the enabling relation from each $C_i$.

We can visualize this process over generic arenas $A$ and $B$

<div data-figure="arrow-construction"></div>

There's quite a lot to unpack in this definition.
The idea is that each tree $A_i$ of $A$ gets its own copy of $B$ connected to its root,forming a tree $C_i$, and all of those trees are combined under a single special move $*$ which will be the only initial move for the arena.
This special move $*$ is needed because, in call-by-value game semantics, every value term needs to have a move that specifies what the value is, and for lambda values, we'll use $*$ as this move.

To understand why that is, let's revisit the dialogue corresponding to the interpretation of $\cdot \vdash \lambda x : nat . x + 1 : nat \to nat $:

- O: Give me the evaluation result for the empty context.
- P: The result is a function.
- O: What's the function result for argument $n$?
- P: The function result is $n+1$.

Move $*$ corresponds to the Proponent saying, "The result is a function."
The initial $*$ move enables all initial moves from $A$, which are now labeled as Questions; this amounts to allowing the Opponent to ask, "What's the function result for argument $n$?".
And the moves that are initial in $A$, which are now labeled as questions, enable moves that are initial in $B$, which remain labeled as answers, allowing the Proponent to answer the Opponent with the result of calling the function, saying "The function result is $n+1$".

We can visualize the arena $Nat \Rightarrow Nat$, which dictates the moves allowed for term $\lambda x : nat . x + 1$, looks like this:

<div data-arena="nat -> nat"></div>

TODO: explain aggregate node

Another point worth of note is that, once an arena $A$ is used as the *domain* of operator $\Rightarrow$, its Opponent and Proponent labels are reversed. This means that term and context switch roles on the left side of such an arrow.
It's easier to understand why if we consider an interaction for a higher-order function such as $\cdot \vdash \lambda f : nat \to nat .\, f \; 0 : (nat \to nat) \to nat$:

$$
\begin{array}{cccccc}
\move{0}{*} & \move{1}{*} & \jmove{2}{1}{*} & \jmove{3}{2}{0} & \jmove{4}{3}{n} & \jmove{5}{2}{n} \\
O & P & O & P & O & P \\
\end{array}
$$

The dialogue goes like this:

- O: Give me the evaluation result for the empty context.
- P: The result is a function.
- O: What's the result for argument \<some function\>?
- P: What's the result of \<some function\> for argument 0?
- O: The result of \<some function\> for argument 0 is $n$.
- P: The result for argument \<some function\> is $n$.

So first it is the Opponent who is asking for a result, given an argument, but then Proponent takes on that role when it is calling the function $f$ that was provided by the context.
And, at the end, first it is the Opponent that answers what the result of calling $f 0$ is, and then it is the Proponent that answers what the result of calling $\lambda f : nat \to nat .\, f \; 0 $ is.

The arena that dictates the moves of term $\lambda f : nat \to nat .\, f \; 0 $ is $(Nat \Rightarrow Nat) \Rightarrow Nat$ 

TODO: tensor product

TODO: embed arena visualizer with Nat arena pre-loaded? Have it be a smaller version (i.e. without titles)?

## Strategies

## Language interpretation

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
