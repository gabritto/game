Game semantics is a style of denotational semantics in which programs of a programming language are interpreted as an interaction between a term and the context in which it is being evaluated.
The term and the context interact through a sequence of **moves**, in an analogy to moves in a game, and this interaction captures, in a sense, the computation of the program.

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

**Small-step operational semantics** ($t \longrightarrow t'$)

$$
\begin{gathered}
\dfrac{t_1 \longrightarrow t_1'}{t_1\; t_2 \longrightarrow t_1'\; t_2}\;\text{\small (E-App1)}
\qquad
\dfrac{t_2 \longrightarrow t_2'}{v_1\; t_2 \longrightarrow v_1\; t_2'}\;\text{\small (E-App2)}
\\[1.5em]
\dfrac{t_1 \longrightarrow t_1'}{t_1 + t_2 \longrightarrow t_1' + t_2}\;\text{\small (E-Add1)}
\qquad
\dfrac{t_2 \longrightarrow t_2'}{v_1 + t_2 \longrightarrow v_1 + t_2'}\;\text{\small (E-Add2)}
\\[1.5em]
\dfrac{}{(\lambda x : T.\, t)\; v_2 \longrightarrow t[x \mapsto v_2]}\;\text{\small (E-AppAbs)}
\qquad
\dfrac{n = n_1 + n_2}{n_1 + n_2 \longrightarrow n}\;\text{\small (E-Add)}
\end{gathered}
$$

There are many different flavors of game semantics, depending on the programming language being interpreted. Our language is statically typed and uses call-by-value evaluation, so we'll pick a typed, call-by-value flavor of game semantics based on the work of Honda & Yoshida [@HONDA1999].

## Overview

Informally, game semantics models computation as a game between two players, Opponent (O) and Proponent (P), which play moves following certain rules.
This game corresponds to interactions between a context (Opponent) and a term (Proponent) as a program (i.e. a well-typed term together with its context) runs, and the rules to be followed are dictated by the type of the term and the types of the variables in the context.
These interactions are represented as a sequence of **moves**.
For instance, we can interpret the program $\cdot \vdash 13 : nat$ (the term $13$ in the empty context) as the following interaction:

$$
\begin{array}{llll}
& * & 13 & \\
& O \: (Ctx) & P \: (Term) & \\
\end{array}
$$

We can read this interaction as the context (O) saying, “Give me the evaluation result for the empty context”, and the term (P) saying, “The result is 13”.
The set of all such interactions between a context and a term is called a **strategy**.

The moves a player is allowed to play are determined by **arenas**.
Arenas are defined by interpreting the types of our programming language.
In the example above, the moves used in the sequence are $*$ and $13$.
The term $13$ has type $nat$, which is interpreted as an arena called $Nat$, and $Nat$ allows the player (P) to play any natural number as a move.
Similarly, the empty context $\cdot$ can be thought of as having type $unit$, which is interpreted as an arena called $\mathbbm{1}$, which allows the player (O) to play only a single move $*$.

In addition to determining a set of allowed moves by Opponent and Proponent, an arena also determines which moves enable other moves.
For instance, consider the interpretation of the program $\cdot \vdash \lambda x : nat .\, x + 1 : nat \to nat$:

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

Note that in this interaction, $n$ is a metavariable: it stands for any natural number.
So the interaction above is actually a set of interactions, one for each $n \in \mathbb{N}$.

In the example, the moves that can be played by Opponent and Proponent when evaluating the term are dictated by the type of the term, $nat \to nat$, which is interpreted as an arena called $Nat \Rightarrow Nat$.
Arena $Nat \Rightarrow Nat$ defines that first, the term (P) can play only move $*$ (meaning “the result is a function”).
Then, this arena says that this move _enables_ one move for each natural number that the context (O) can play to ask for a result (“what's the result for argument $n$?”).
Finally, each of these moves in turn enables one move for each natural number that the term (P) can play to answer Opponent's question (“the function result is $n+1$”).
The arrows in the sequence above are *justification pointers*: they point from an enabling move to the move it enabled.
The strategy for the program $\cdot \vdash \lambda x : nat .\, x + 1 : nat \to nat$ then is the set of all the interactions that look like the one above, for $n = 0, 1, \ldots$.

Now we're ready to formally define arenas and strategies, and then we'll be able to define a game semantics interpretation for every type, context, and program in our language.

## Arenas

Formally, an arena $A$ is a triple $\braket{M_{A}, \lambda_{A}, \vdash_{A}}$ where:

- $M_{A}$ is a set of **moves**;
- $\lambda_{A}: M_{A} \to \{O, P\} \times \{Q, A\}$ is a labeling function which labels each move as either **O**pponent or **P**roponent and either **Q**uestion or **A**nswer;
- $~\vdash_{A}~\subseteq (M_{A} + \{\cdot\}) \times M_{A}$ is the enabling relation between moves (and special element&nbsp;$\cdot$), and it defines which moves enable which other moves (with $\cdot$ enabling initial moves). This relation must satisfy:
  - $\cdot \vdash_{A} m \implies \lambda_{A}(m) = PA \land n \vdash_{A} m \implies n = \cdot$ (an initial move is always a proponent answer, and no move enables it)
  - $n \vdash_{A} m \land \lambda_{A}^{QA}(n) = A \implies \lambda_{A}^{QA}(m) = Q$ (answers are enabled by questions)
  - $n \vdash_{A} m \land n \neq \cdot \implies \lambda_{A}^{OP}(n) \neq \lambda_{A}^{OP}(m)$ (opponent moves enable proponent moves and vice versa).

The moves of an arena can be whatever meaningfully captures the desired interactions.
For instance, the arena $Nat$, which corresponds to type $nat$, has $\mathbb{N}$ as its set of moves.
In broad terms, the labeling function distinguishes the role of each move, and the enabling relation determines which moves can be played in reaction to a certain move, giving structure to the interactions of game semantics.
More specifically, the labeling function first tells us which moves can be played by Opponent and which by Proponent.
This, along with the restriction that Opponent moves can only enable Proponent moves and vice versa, means that the interactions captured by game semantics are the externally observable ones, at the interface of term and context.
If we for instance allowed instead that a Proponent move enable another Proponent move, we would then also possibly capture any internal interaction of the term with itself.
The labeling function also tells us which moves are Questions and which are Answers.
We'll see in more detail in a later example that Question moves correspond to function calling, and answers roughly correspond to returns.

Just as our programming language has base types $nat$ and $unit$, $Nat$ and $\mathbbm{1}$ are our base arenas.
As we saw above, we interpret type $nat$ as arena $Nat = \braket{\mathbb{N}, \lambda_{Nat}(n) = PA, \cdot \vdash_{Nat} n}$.
We write this as $\llbracket nat \rrbracket = Nat$.
Similarly, we have that $\llbracket unit \rrbracket$ is arena $\mathbbm{1} = \braket{\{*\}, \lambda_{\mathbbm{1}}(*) = PA, \cdot \vdash_{\mathbbm{1}} *}$.

And, as our language has type operators $\to$ and $\times$, we need to define corresponding arena operators $\Rightarrow$ and $\otimes$.

Given arenas $A$ and $B$, we will first define arena $A \Rightarrow B$.
But in order to do that, it is useful to first think of an arena $A$ as a forest, where each move is a node, each tree is rooted at an initial move, and there is an edge from $m$ to $n$ if $m$ enables $n$ ($m \vdash_{A} n$).

With that in mind, we can now define $A \Rightarrow B = \braket{M_{A \Rightarrow B}, \lambda_{A \Rightarrow B}, \vdash_{A \Rightarrow B}}$ in two steps:

1. For each initial move $m_i$ of $A$ (with $\cdot \vdash_{A} m_i$), let $A_i = \braket{M_{A_i}, \lambda_{A_i}, \vdash_{A_i}}$ be the tree in $A$ rooted at $m_i$.
We construct arena $C_i = \braket{M_{C_i}, \lambda_{C_i}, \vdash_{C_i}}$ by taking the disjoint union of moves of $A_i$ and $B$, reversing the O-P labels of $A_i$, relabeling its root $m_i$ to $OQ$, and connecting $m_i$ to every initial move of $B$:
   - $M_{C_i} = M_{A_i} \uplus M_{B}$;
   - $\lambda_{C_i}$ is such that:
     - $\lambda_{C_i}(m_i) = OQ$ (the root of $A_i$ is labeled $OQ$),
     - $\lambda_{C_i}(m) = \overline{\lambda_{A_i}}(m)$ for $m \in M_{A_i}$ with $m \neq m_i$, where $\overline{\lambda_{A_i}}$ is $\lambda_{A_i}$ with the O-P labels reversed,
     - $\lambda_{C_i}(m) = \lambda_{B}(m)$ for $m \in M_{B}$ (moves from $B$ keep their labels);
   - $\vdash_{C_i}$ is such that:
     - $\cdot \vdash_{C_i} m_i$ ($m_i$ is the root and only initial move of $C_i$),
     - $m_i \vdash_{C_i} m_{B}$ for every $m_{B} \in M_{B}$ with $\cdot \vdash_{B} m_{B}$ (the root of $A_i$ enables every initial move in $B$),
     - $m \vdash_{C_i} n$ for $m, n \in M_{A_i}$ with $m \vdash_{A_i} n$ and for $m, n \in M_{B}$ with $m \vdash_{B} n$ (we preserve the enabling relations from $A_i$ and $B$ for non-initial moves).
2. We construct arena $A \Rightarrow B$ by taking the disjoint union of the moves of all $C_i$'s together with a special move $*$, and connecting $*$ to the root $m_i$ of each $C_i$:
   - $M_{A \Rightarrow B} = \{*\} \uplus \biguplus_{i} M_{C_i}$;
   - $\lambda_{A \Rightarrow B}$ is such that:
     - $\lambda_{A \Rightarrow B}(*) = PA$,
     - $\lambda_{A \Rightarrow B}(m) = \lambda_{C_i}(m)$ for $m \in M_{C_i}$;
   - $\vdash_{A \Rightarrow B}$ is such that:
     - $\cdot \vdash_{A \Rightarrow B} *$ (the special move $*$ is the only initial move),
     - $* \vdash_{A \Rightarrow B} m_i$ for each $C_i$ ($*$ enables the root of every $C_i$),
     - $m \vdash_{A \Rightarrow B} n$ for $m, n \in M_{C_i}$ with $m \vdash_{C_i} n$ (we preserve the enabling relation from each $C_i$).

There's quite a lot in this definition, so it is easier to visualize this process for arenas $A$ and $B$ as the following graph construction:

<div data-figure="arrow-construction"></div>

The idea behind this definition is that each tree $A_i$ of $A$ gets its own copy of $B$ connected to its root, forming a tree $C_i$, and all of those trees are combined under a single special move $*$ which will be the only initial move for the arena.
This special move $*$ is needed because, in call-by-value game semantics, every value term needs to have an *initial* move that specifies what the value is, and for lambda values we use $*$ as this move.

To understand why that is, let's revisit the dialogue corresponding to the interpretation of the program $\cdot \vdash \lambda x : nat .\, x + 1 : nat \to nat$:

- O: Give me the evaluation result for the empty context.
- P: The result is a function.
- O: What's the function result for argument $n$?
- P: The function result is $n+1$.

Move $*$ corresponds to the Proponent saying, “The result is a function.”
The initial $*$ move enables all initial moves from $A$, which are now labeled as Questions; this amounts to allowing the Opponent to ask, “What's the function result for argument $n$?”.
And the moves that are initial in $A$, which are now labeled as questions, enable moves that are initial in $B$, which remain labeled as answers, allowing the Proponent to answer the Opponent with the result of calling the function, saying “The function result is $n+1$”.

We can visualize the arena $Nat \Rightarrow Nat$, which dictates the moves allowed for term $\lambda x : nat .\, x + 1$, like this:

<div data-arena="nat -> nat"></div>

In the visualization above, instead of trying to show an infinite number of nodes corresponding to each natural number move, we show an aggregate node that represents all natural number moves.
This aggregate node is labeled with metavariable $n$, akin to our previous usage of metavariables to represent different instances of an interaction. Independent metavariables are labeled with different indices, so $n_{1}$ and $n_{2}$ can each be replaced by different natural numbers.

An important point in our definition of $\Rightarrow$ is that when an arena $A$ is used as the *domain* of operator $\Rightarrow$, its Opponent and Proponent labels are reversed, and we refer to this arena with reversed labels as $\overline{A}$.
This means that term and context switch roles on the left side of such an arrow.
It's easier to understand why if we consider an interaction for a program with a higher-order function, such as $\cdot \vdash \lambda f : nat \to nat .\, f \; 0 : (nat \to nat) \to nat$:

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

First it is the Opponent who is asking for a result given an argument; this corresponds to the context calling $\lambda f: nat \to nat.\, f 0$ with some argument function $f$.
But then the roles reverse, and Proponent is the one who asks for a result given an argument when calling the function $f$ that was provided by the context with argument $0$.
Opponent is the one that answers with the result of calling $f 0$, and then we go back to the original roles we started with, and it is Proponent's role to answer with the result of calling $\lambda f: nat \to nat.\, f 0$.

The arena that dictates the possible moves when evaluating term $\lambda f : nat \to nat .\, f \; 0 $ is $(Nat \Rightarrow Nat) \Rightarrow Nat$, which corresponds to $\llbracket (nat \to nat) \to nat \rrbracket$.
We can visualize it as such:

<div data-arena="(nat -> nat) -> nat"></div>

The next arena operator we will define is the tensor product $\otimes$, which corresponds to the product type operator $\times$.

Given arenas $A$ and $B$, we define $A \otimes B = \braket{M_{A \otimes B}, \lambda_{A \otimes B}, \vdash_{A \otimes B}}$ in two steps:

1. For each initial move $m_i$ of $A$ ($\cdot \vdash_{A} m_i$) with tree $A_i = \braket{M_{A_i}, \lambda_{A_i}, \vdash_{A_i}}$ rooted at $m_i$, and each initial move $m'_j$ of $B$ ($\cdot \vdash_{B} m'_j$) with tree $B_j = \braket{M_{B_j}, \lambda_{B_j}, \vdash_{B_j}}$ rooted at $m'_j$, define $C_{i,j} = \braket{M_{C_{i,j}}, \lambda_{C_{i,j}}, \vdash_{C_{i,j}}}$ by:
   - $M_{C_{i,j}} = \{\braket{m_i, m'_j}\} \uplus (M_{A_i} \setminus \{m_i\}) \uplus (M_{B_j} \setminus \{m'_j\})$;
   - $\lambda_{C_{i,j}}$ is such that:
     - $\lambda_{C_{i,j}}(\braket{m_i, m'_j}) = PA$ (the root of $C_{i, j}$ is labeled PA),
     - $\lambda_{C_{i,j}}(m) = \lambda_{A_i}(m)$ for $m \in M_{A_i} \setminus \{m_i\}$, and
     - $\lambda_{C_{i,j}}(m) = \lambda_{B_j}(m)$ for $m \in M_{B_j} \setminus \{m'_j\}$ (labels for the non-initial moves are preserved);
   - $\vdash_{C_{i,j}}$ is such that:
     - $\cdot \vdash_{C_{i,j}} \braket{m_i, m'_j}$ ($\braket{m_i, m'_j}$ is the new initial move of $C_{i, j}$),
     - $\braket{m_i, m'_j} \vdash_{C_{i,j}} m$ for every $m \in M_{A_i}$ with $m_i \vdash_{A_i} m$ and every $m \in M_{B_j}$ with $m'_j \vdash_{B_j} m$ (the new initial move enables all moves that each individual initial move $m_i$, $m'_{j}$ enabled before), and
     - $m \vdash_{C_{i,j}} n$ for $m, n \in M_{A_i} \setminus \{m_i\}$ with $m \vdash_{A_i} n$ and for $m, n \in M_{B_j} \setminus \{m'_j\}$ with $m \vdash_{B_j} n$ (enablement for non-initial moves is preserved).
2. Define $A \otimes B$ as the disjoint union of all $C_{i,j}$:
   - $M_{A \otimes B} = \biguplus_{i, j} M_{C_{i,j}}$;
   - $\lambda_{A \otimes B}(m) = \lambda_{C_{i,j}}(m)$ for $m \in M_{C_{i,j}}$;
   - $\vdash_{A \otimes B}$ is such that:
     - $\cdot \vdash_{A \otimes B} \braket{m_i, m'_j}$ for each $C_{i,j}$,
     - $m \vdash_{A \otimes B} n$ for $m, n \in M_{C_{i,j}}$ with $m \vdash_{C_{i,j}} n$.

<div data-figure="tensor-construction"></div>

When interpreting our programming language, the tensor product will only show up in the arena that represents a context with multiple variables.

Consider the example of interpreting the program $x : nat, y : nat \vdash x + y : nat$:

$$
\begin{array}{cc}
\move{0}{\braket{n_1, n_2}} & \move{1}{n_1 + n_2} \\
O & P \\
\end{array}
$$

This corresponds to the following dialogue:

- O: Give me the result for the context where $x = n_{1}$, $y = n_{2}$.
- P: The result is $n_{1} + n_{2}$.

We interpret the list of bindings from variable to value in the context as a tensor product arena: a context with a list of bindings of type $nat$, $nat$ can be thought of as having type $nat \times nat$, and gives rise to arena $Nat \otimes Nat$.
It is in this arena that the context plays its initial move $\braket{n_1, n_2}$.
We write this as $\llbracket x:\,nat, \, y:\,nat \rrbracket = Nat \otimes Nat$, meaning context $x:\,nat, \, y:\,nat$ is interpreted as arena $Nat \otimes Nat$.

This arena can be visualized like this:

<div data-arena="nat x nat"></div>

This means that the initial move from the context is always a tuple move containing the value representations of each variable binding in the context.
For bindings of base type like $nat$, there's no follow-up interaction needed: the initial move already contains everything there is to know about that value.
But for bindings of function type, further interaction may be needed with the context to actually call the function.

Consider an interaction for the program $f:\,nat \to nat, \, x:\,nat \vdash f\,x : nat$:

$$
\begin{array}{cccc}
\move{0}{\braket{*, n_1}} & \jmove{1}{0}{n_1} & \jmove{2}{1}{n_2} & \move{3}{n_2} \\
O & P & O & P \\
\end{array}
$$

This corresponds to the following dialogue:

- O: Give me the result for the context where $f =$ \<some function\>, $x = n_{1}$.
- P: What's the result of $f$ for argument $n_{1}$?
- O: The result of $f$ for argument $n_{1}$ is $n_{2}$.
- P: The result is $n_{2}$.

The arena $(Nat \Rightarrow Nat) \otimes Nat$ that corresponds to the context can be visualized as such:

<div data-arena="(nat -> nat) x nat"></div>

We can now formalize the interpretation of types and contexts as arenas:

**Type interpretation** ($\sem{T}$)

$$
\begin{array}{rcl}
\sem{\text{nat}} &=& Nat \\
\sem{\text{unit}} &=& \mathbbm{1} \\
\sem{T_1 \to T_2} &=& \sem{T_1} \Rightarrow \sem{T_2} \\
\sem{T_1 \times T_2} &=& \sem{T_1} \otimes \sem{T_2}
\end{array}
$$

**Context interpretation** ($\sem{\Gamma}$)

$$
\begin{array}{rcll}
\sem{\cdot} &=& \mathbbm{1} & \\
\sem{x : T} &=& \sem{T} & \\
\sem{\Gamma, x : T} &=& \sem{\Gamma} \otimes \sem{T} & \quad (\Gamma \neq \cdot)
\end{array}
$$

## Strategies

Now that we have defined arenas, we're ready to define strategies.
As we alluded to before, strategies are sets of interactions between term and context as a program runs.
Those interactions are represented as *justified sequences*: sequences of moves from the arenas that represent the context and the term, plus justification pointers which point from a move to the moves it enabled.

Formally, given arenas $A$ and $B$, a justified sequence from $A$ to $B$ is a sequence of moves $m_0 m_1 m_2 \ldots m_{n}$ from $\overline{A} \uplus B$, together with a justification relation $i \curvearrowright j$ (“i justifies j”), such that:
- If $i \curvearrowright j$, then $i < j$ and $m_{i} \vdash_{\overline{A}} m_{j}$ or $m_{i} \vdash_{B} m_{j}$ (a move can only justify a future move, and a move can only justify moves it enables);
- If $i \curvearrowright k$ and $j \curvearrowright k$, then $i = j$ (each move is justified by at most one move);
- $m_0$ is an initial move in $\overline{A}$, and it is unjustified;
- There is at most one other unjustified move $m_j$ in $m_0 m_1 m_2 \ldots m_{n}$, and that $m_j$ must be an initial move in $B$;
- If $m_i$ is a Question, then there is at most one $j$ such that $m_j$ is an Answer and $i \curvearrowright j$ (a question is answered at most once).

A justified sequence is always from some arena $A$ to some arena $B$ because, as our previous examples implied, it is always the interaction between a term and its context as a program runs, such that arena $A$ is the context arena (the interpretation of the context type), and arena $B$ is the term arena (the interpretation of the term's type).

Our definition of justified sequences places basic constraints on sequences of moves to make sure the justification pointers are meaningful and the sequencing respects the arenas, but to make sure those sequences only capture interactions that can occur in our language, we need to further constrain what we consider a **legal sequence**:

A legal sequence from $A$ to $B$ is a justified sequence $m_0 m_1 \ldots m_{n}$ such that:
- (Alternation) If $m_{i-1}$ is an Opponent move, then $m_{i}$ is a Proponent move, and vice versa (players alternate)[^alternation];
- (Well-bracketing) Suppose $m_j$ is an Answer, and $i \curvearrowright j$, that is, $m_j$ answers $m_i$. Then, for any $m_k$ where $i < k < j$ and $m_k$ is a Question, there must be an $l < j$ such that $m_l$ is an Answer and $k \curvearrowright l$, that is, $m_l$ answers $m_k$ (a player answers questions in the opposite order in which they were asked)[^well-bracketing][^visibility].

[^alternation]: We add this restriction here because we are interpreting a programming language that has a sequential evaluation strategy. If instead our language had some form of concurrency, we would lift this restriction.
[^well-bracketing]: We add this restriction here because we are interpreting a programming language that has no control flow operators that can change the typical order in which functions are called and return: we must return from the function called the latest. If instead our language had continuations or exceptions, we would lift this restriction.
[^visibility]: There is another condition we impose on legal sequences, called visibility, which imposes additional restrictions on what moves a move can justify, but we'll omit it in this guide.

We can now define a strategy.
Given arenas $A$ and $B$, a strategy $\sigma$ from $A$ to $B$ is a set of legal sequences from $A$ to $B$ such that:
- (Prefix-closedness) If $s\,m \in \sigma$, then $s \in \sigma$ (any prefix of a legal sequence in the strategy is also in the strategy);
- (Determinacy) If $s$ ends in an Opponent move (implying the next move is a P-move), then $s\,m, s\,n \in \sigma$ implies $m = n$ (a Proponent move is completely determined by the history of moves so far)[^determinism];
- (Completeness) If $s \in \sigma$ is empty or ends with a Proponent move (implying the next move is an O-move), and if $s\,m$ is a legal sequence, then $s\,m \in \sigma$ (Opponent can play any valid move)[^innocence].

[^determinism]: In the same vein as alternation, we add this restriction because we are interpreting a programming language that is deterministic. We would lift this restriction to model a non-deterministic language.
[^innocence]: There is another condition we impose on strategies, called innocence, which further constrains which past moves determine a Proponent move, but we'll also omit it in this guide.

We have been visualizing arenas as forests so far, and now we can think about how to visualize strategies in a similar way.
A strategy is a set of legal sequences, and we can think of each legal sequence from $A$ to $B$ as a sequence of nodes in the arena graphs of $\overline{A}$ and $B$, and we can think of the justification pointers as justification edges between the nodes of the sequence.
But because a legal sequence's justification relation must respect the enabling relations of its arenas, those justification edges are actually edges in the original graphs of those arenas, such that we can think of a legal sequence as subgraphs of the arena graphs of $\overline{A}$ and $B$.
For instance, revisiting our previous example of program $\cdot \vdash \lambda f : nat \to nat .\, f \; 0 : (nat \to nat) \to nat$, we can visualize its corresponding strategy like this, reading the sequence top to bottom:

<div data-strategy="|- \x: nat. x + 1"></div>

Note that we're visualizing here only the maximal sequences in a strategy, but the strategy contains all of the prefixes of those sequences. 

## Language interpretation

Based on our definitions so far, we know how to interpret contexts and types.
We can also state that, given a program $\Gamma \vdash t: \, T$, the interpretation of that program is a strategy from the arena that corresponds to $\Gamma$'s type to the arena that corresponds to $T$.
We can write that as $\sem{\Gamma \vdash t: \, T} :\, \sem{\Gamma} \to \sem{T}$, where $\sigma : \, A \to B$ means $\sigma$ is a strategy from arena $A$ to arena $B$.
A subtle point perhaps obscured by this notation is that we define our interpretation $\sem{\Gamma \vdash t: \, T}$ of programs recursively on typing derivations, that is, on the tree of typing rules that concludes with $\Gamma \vdash t: \, T$.

We can now begin interpreting programs of our language as strategies.
Our approach to defining this interpretation is compositional: like we did for types and arenas, we'll look at each syntax construct of our programming language and define how to interpret it in terms of syntax we already know how to interpret, and some strategy operators we'll define along the way.

### Constants

The constants in our language are interpreted as strategies with a single legal sequence, where the context plays its initial move, and the term responds by playing the move that corresponds to the constant:

$$
\begin{array}{rcll}
\sem{\Gamma \vdash n : \text{nat}} &=& \{\, \varepsilon,\; m,\; m\:n \mid \cdot \vdash_{\sem{\Gamma}} m \,\} & : \sem{\Gamma} \to Nat \\[0.4em]
\sem{\Gamma \vdash () : \text{unit}} &=& \{\, \varepsilon,\; m,\; m\:* \mid \cdot \vdash_{\sem{\Gamma}} m \,\} & : \sem{\Gamma} \to \mathbbm{1}
\end{array}
$$

For instance, the program $\cdot \vdash 13: nat$ is interpreted as the strategy $\{ \varepsilon, *, *\:13  \}$.
We can visualize it like this:

<div data-strategy="|- 13"></div>

### Variables

When a term refers to a variable, we can think of the behavior of that variable as being *copied* from the behavior of whatever value the variable is bound to in the context.
For instance, consider program $x: nat \vdash x$.
The interpretation of this program is the set of all interactions where the context says, “Give me the evaluation result for the context where $x = n$”, and the term responds, “The result is $n$”, so that the term merely *copies* whatever value $x$ has.
We call that a copycat behavior.

We'll interpret variables as a strategy $\pi_i$ that has copycat behavior of copying the appropriate variable from the context's list of variables.
For that, we define $\pi_i$ as a strategy that copies the $i$-th variable in the context:

Given arenas $A_1, \ldots, A_k$ and $1 \le i \le k$, write $A_i^l$ for the $i$-th component of the domain $A_1 \otimes \cdots \otimes A_k$ and $A_i^r$ for the codomain $A_i$.
We define $\pi_i : A_1 \otimes \cdots \otimes A_k \to A_i$ inductively as the smallest set of legal sequences such that:

- $\varepsilon \in \pi_i$ (the empty sequence is in $\pi_i$);
- If $s \in \pi_i$ has even length and $s\:m$ is a legal sequence from $A_1 \otimes \cdots \otimes A_k$ to $A_i$, then $s\:m \in \pi_i$ (Opponent can play any legal move);
- If $m_0 = \braket{x_1, \ldots, x_k} \in \pi_i$ (an initial Opponent move in $\overline{A_1 \otimes \cdots \otimes A_k}$), then $m_0\:x_i \in \pi_i$, where $x_i$ is the corresponding initial Proponent move in $A_i^r$ with no justifier (Proponent replies to the initial tuple move by copying its $i$-th component);
- If $s \, m \in \pi_i$ with $s \, m$ of odd length $\ge 3$, then $s\,m \: m' \in \pi_i$, where $m' = m$ is the copy of $m$ in the opposite component ($A_i^r$ if $m$ is in $A_i^l$, or $A_i^l$ if $m$ is in $A_i^r$), with the justification pointer for $m'$ coming from the copy of the move that justifies $m$ (Proponent copies Opponent's move into the other occurrence of $A_i$, justified by the copycat counterpart of its justifier).

Because contexts are interpreted as tensor products, we can think of $\pi_i$ as the $i$-th **projection**, and we define the interpretation of variables as:

$$
\sem{\Gamma \vdash x : T} = \pi_x : \sem{\Gamma} \to \sem{T}
$$

where $x: T \in \Gamma$ and $\pi_x$ is the appropriate projection onto $\sem{T}$.

As an example, we can visualize the strategy $\sem{x: nat, y: nat \vdash y : nat}$ like this:

<div data-strategy="x: nat, y: nat |- y"></div>

### Abstraction

When interpreting abstraction, we'll follow the structure of the corresponding typing rule:

$$
\begin{gathered}
\dfrac{\Gamma, x : T_1 \vdash t : T_2}{\Gamma \vdash \lambda x : T_1.\, t : T_1 \to T_2}\;\text{\small (T-Abs)}
\end{gathered}
$$

This means we'll interpret an abstraction with this structure:

$$
\sem{\Gamma \vdash \lambda x : T_1.\, t : T_1 \to T_2} =\: ??(\sem{\Gamma, x : T_1 \vdash t : T_2}) : \sem{\Gamma} \to (\sem{T_1} \Rightarrow \sem{T_2})
$$

While $\Gamma, x : T_1 \vdash t : T_2$ should have a similar behavior to $\Gamma \vdash \lambda x : T_1.\, t : T_1 \to T_2$, some adjustments are needed: $\sem{\Gamma, x : T_1 \vdash t : T_2}$ is a strategy from $\sem{\Gamma} \otimes \sem{T_1}$ to $\sem{T_2}$, while we need a strategy from $\sem{\Gamma}$ to $\sem{T_1} \Rightarrow \sem{T_2}$.

To do this adjustment, we'll define the **currying operator**:

Given arenas $C, A, B$ and a strategy $\sigma : C \otimes A \to B$, we define $p\lambda(\sigma) : C \to (A \Rightarrow B)$ inductively as the smallest set of legal sequences such that:

- $\varepsilon \in p\lambda(\sigma)$ (the empty sequence is in $p\lambda(\sigma)$);
- If $s \in p\lambda(\sigma)$ has even length and $s\:m$ is a legal sequence from $C$ to $A \Rightarrow B$, then $s\:m \in p\lambda(\sigma)$ (Opponent can play any legal move);
- If $m_C \in p\lambda(\sigma)$ (an initial Opponent move in $\overline{C}$), then $m_C\:* \in p\lambda(\sigma)$, where $*$ is the initial Proponent move in $A \Rightarrow B$ with no justifier (Proponent immediately responds to the initial Opponent move with $*$ to indicate a function value result);
- If $m_C\:*\:m_A \in p\lambda(\sigma)$ and $\braket{m_C, m_A}\:s \in \sigma$, then $m_C\:*\:m_A\:s \in p\lambda(\sigma)$ (once Opponent supplies an argument $m_A$ justified by $*$, the rest of the sequence is copied from $\sigma$)[^multi-call].

[^multi-call]: If Opponent calls the function more than once (by playing additional initial moves of $A$ justified by $*$), $p\lambda(\sigma)$ runs an independent copy of $\sigma$ for each call, sharing $m_C$.

For instance, we can visualize currying applied to $\sem{x : nat, y : nat \vdash x + y : nat}$ like this:

<div data-operator="curry" data-input="x: nat, y: nat |- x + y"></div>

With the currying operator defined, we interpret abstraction as:

$$
\sem{\Gamma \vdash \lambda x : T_1.\, t : T_1 \to T_2} = p\lambda(\sem{\Gamma, x : T_1 \vdash t : T_2}) : \sem{\Gamma} \to (\sem{T_1} \Rightarrow \sem{T_2})
$$

where $\sem{\Gamma, x : T_1 \vdash t : T_2} : \sem{\Gamma} \otimes \sem{T_1} \to \sem{T_2}$.

### Application

Like we did for abstraction, when interpreting function application, we'll follow the structure of the corresponding typing rule:

$$
\begin{gathered}
\dfrac{\Gamma \vdash t_1 : T_1 \to T_2 \qquad \Gamma \vdash t_2 : T_1}{\Gamma \vdash t_1\; t_2 : T_2}\;\text{\small (T-App)}
\end{gathered}
$$

This means we'll interpret an application with this structure:

$$
\sem{\Gamma \vdash t_1\; t_2 : T_2} =\: ??(\sem{\Gamma \vdash t_1 : T_1 \to T_2}, \sem{\Gamma \vdash t_2 : T_1})
$$

To understand the idea behind how application behaves, let's first look at an example.
Say we want to interpret $\cdot \vdash (\lambda x: nat.\, x)\, 0: nat$.
Let's look at the shape of the legal sequences from $\sem{\cdot \vdash (\lambda x: nat.\, x)}$ and $\sem{\cdot \vdash 0}$:

$$
\begin{array}{cccc}
\move{0}{*} & \move{1}{*} & \jmove{2}{1}{n} & \jmove{3}{2}{n} \\
O & P & O & P \\[1em]
* & & 0 & \\
O & & P & \\
\end{array}
$$

One way we could get a legal sequence for $\sem{\cdot \vdash (\lambda x: nat.\, x)\, 0: nat}$ is if we *match* the moves that represent the argument in both of the sequences above, and then *hide* them:

$$
\begin{array}{cccc}
\move{0}{*} & \move{1}{*} & \jmove{2}{1}{0} & \jmove{3}{2}{0} \\
O & P & O & P \\[0.25em]
& & \updownarrow\mathrlap{\;\text{\small match}} & \\[0.25em]
* & & 0 & \\
O & & P & \\
\end{array}
\quad \longrightarrow \quad
\begin{array}{cccc}
\move{4}{*} & \move{5}{\cancel{*}} & \jmove{6}{5}{\cancel{0}} & \jmove{7}{6}{0} \\
O & \cancel{P} & \cancel{O} & P \\
\end{array}
\quad \longrightarrow \quad
\begin{array}{cc}
\move{8}{*} & \move{9}{0} \\
O & P \\
\end{array}
$$

Note that we also need to cross out the initial, special $*$ move of the function.

This matching and hiding behavior is how we'll define the strategy **composition** operator $;$:

Given a legal sequence $s : A \to B$, define $s \upharpoonright B$ as the subsequence of moves from $B$ in $s$ preserving justification pointers, and similarly $s \upharpoonright A$ for the subsequence of moves from $A$.

Two legal sequences $s : A \to B$ and $t : B \to C$ are **composable**, written $s \asymp t$, when $s \upharpoonright B = t \upharpoonright B$.
For composable sequences $s \asymp t$, define their composition $s ; t : A \to C$ recursively on their underlying sequences (writing $m^A, m^B, m^C$ to indicate which arena a move belongs to)[^zipper-lemma]:

$$
\begin{array}{rcll}
\varepsilon ; \varepsilon &=& \varepsilon & \\[0.3em]
s'\,m^B ; t'\,m^B &=& s' ; t' & \quad \text{(matching moves in } B \text{ are hidden)} \\[0.3em]
s'\,m^A ; t' &=& (s' ; t')\,m^A & \quad \text{(moves in } A \text{ are kept)} \\[0.3em]
s' ; t'\,m^C &=& (s' ; t')\,m^C & \quad \text{(moves in } C \text{ are kept)}
\end{array}
$$

[^zipper-lemma]: The definition below is valid because we can only ever be in one of the specified states. For more details, see the zipper lemma in Honda & Yoshida [@HONDA1999].

with justification pointers preserved within $A$ and within $C$, that is, $(s ; t) \upharpoonright A = s \upharpoonright A$ and $(s ; t) \upharpoonright C = t \upharpoonright C$.

Given two strategies $\sigma : A \to B$ and $\tau : B \to C$, we define their composition $\sigma ; \tau : A \to C$ as:

$$
\sigma ; \tau = \{\, s ; t \mid s \in \sigma,\; t \in \tau,\; s \asymp t \,\} : A \to C
$$

We can think of composing strategies $\sigma: A \to B$ and $\tau: B \to C$ as a strategy that plays $A$ moves as $\sigma$, but that when $\sigma$ plays moves in $B$, it forward those same moves to $\tau$, and responds as $\tau$ would respond.
One essential thing to note here is that $\sigma$ plays moves from $B$, but $\tau$ actually plays moves from $\overline{B}$, which are the same moves, but with a reversed Opponent/Proponent labeling.
That means if the context plays some move $m_B$ in $\sigma$, then that same move is played by the *term* in $\tau$, and vice-versa.
And because strategies are meant to capture only externally observable interactions between context and term, we hide the internal $B$ moves that were used to synchronize the $\sigma$ and $\tau$ interactions.

For instance, we can visualize composing $\sem{\cdot \vdash \lambda x : nat.\, x : nat \to nat}$ with $\sem{f : nat \to nat \vdash f\, 0 : nat}$ like this:

<div data-operator="compose" data-first="|- \x: nat. x" data-second="f: nat -> nat |- f 0"></div>

This definition of composition captures precisely our previous idea of matching intermediary moves of two sequences or strategies, and hiding those moves.
Now we need to define two other parts.
First, we need to define an operator that combines the function strategy and the argument strategy in one single strategy that contains the behavior of both.
Then, this resulting strategy will be composed with a strategy we'll define that has the behavior of, through composition, matching the argument moves in sequences of both the function and the argument strategies, like we saw in the example above.

For combining our function and argument strategies, we define a **pairing** strategy operator, $\lpair{\cdot}{\cdot}$[^pairing].
The idea behind this operator is to model the behavior of first evaluating the left strategy, then evaluating the right strategy, and then behaving like both of those strategies.

[^pairing]: More specifically, we use the *left* pairing here to match the left-to-right evaluation strategy of our language. There is a similar *right* pairing operator we could use to model right-to-left evaluation.

Given strategies $\sigma : C \to A$ and $\tau : C \to B$, we define $\lpair{\sigma}{\tau} : C \to A \otimes B$ inductively as the smallest set of legal sequences such that:

- $\varepsilon \in \lpair{\sigma}{\tau}$ (the empty sequence is in $\lpair{\sigma}{\tau}$);
- If $s \in \lpair{\sigma}{\tau}$ has even length and $s\:m$ is a legal sequence from $C$ to $A \otimes B$, then $s\:m \in \lpair{\sigma}{\tau}$ (Opponent can play any legal move);
- If $m_C\:s_1 \in \sigma$ consists only of moves in $\overline{C}$, then $m_C\:s_1 \in \lpair{\sigma}{\tau}$ (first, Proponent behaves as $\sigma$ until $\sigma$ is ready to answer in $A$);
- If $m_C\:s_1\:m_A \in \sigma$ (where $s_1$ consists only of moves in $\overline{C}$ and $m_A$ is an initial move in $A$) and $m_C\:s_2 \in \tau$ consists only of moves in $\overline{C}$, then $m_C\:s_1\:s_2 \in \lpair{\sigma}{\tau}$, with moves in $s_2$ justified by $m_C$ still pointing to $m_C$ (once $\sigma$ is ready to answer $m_A$, Proponent holds $m_A$ and switches to behaving as $\tau$ from the same initial context move $m_C$);
- If $m_C\:s_1\:m_A \in \sigma$ and $m_C\:s_2\:m_B \in \tau$ (where $s_1, s_2$ consist only of moves in $\overline{C}$ and $m_A, m_B$ are initial moves in $A$ and $B$), then $m_C\:s_1\:s_2\:\braket{m_A, m_B} \in \lpair{\sigma}{\tau}$, where $\braket{m_A, m_B}$ is the initial Proponent move in $A \otimes B$ with no justifier (once both $\sigma$ and $\tau$ are ready to answer, Proponent plays their combined initial move $\braket{m_A, m_B}$)[^pairing-totality];
- If $s = m_C\:s_1\:s_2\:\braket{m_A, m_B}\:s' \in \lpair{\sigma}{\tau}$ has odd length, let $s_\sigma$ (resp. $s_\tau$) be the subsequence of moves in $s'$ belonging to $\sigma$'s interaction in $A$ and $\overline{C}$ (resp. $\tau$'s interaction in $B$ and $\overline{C}$). If the last move of $s'$ belongs to $\sigma$'s interaction and $m_C\:s_1\:m_A\:s_\sigma\:m \in \sigma$, then $s\:m \in \lpair{\sigma}{\tau}$; symmetrically, if it belongs to $\tau$'s interaction and $m_C\:s_2\:m_B\:s_\tau\:m \in \tau$, then $s\:m \in \lpair{\sigma}{\tau}$ (after $\braket{m_A, m_B}$, Proponent answers moves according to $\sigma$ or $\tau$)[^pairing-pointers].

[^pairing-totality]: Even though our language doesn't have divergence, we can think of a strategy that doesn't respond with an initial move on its result arena as modeling divergence. As a consequence, this rule means if either $\sigma$ or $\tau$ diverges, then their pairing diverges too, which is consistent with call-by-value evaluation.
[^pairing-pointers]: In the last clause, moves justified by $m_A$ in $\sigma$ or by $m_B$ in $\tau$ are justified by $\braket{m_A, m_B}$ in $\lpair{\sigma}{\tau}$.

For instance, we can visualize pairing $\sem{\cdot \vdash \lambda x : nat.\, x : nat \to nat}$ and $\sem{\cdot \vdash 0 : nat}$ like this:

<div data-operator="pair" data-left="|- \x: nat. x" data-right="|- 0"></div>

Now all that's left to define is a strategy, which we'll call **eval**, that has the behavior of matching argument moves given function and argument strategies:

Given arenas $A$ and $B$, writing $(A^l \Rightarrow B^l) \otimes A^r \to B^r$ to distinguish the two occurrences of $A$ and of $B$, we define $\mathrm{ev}_{A, B} : (A \Rightarrow B) \otimes A \to B$ inductively as the smallest set of legal sequences such that:

- $\varepsilon \in \mathrm{ev}_{A, B}$ (the empty sequence is in $\mathrm{ev}_{A, B}$);
- If $s \in \mathrm{ev}_{A, B}$ has even length and $s\:m$ is a legal sequence from $(A \Rightarrow B) \otimes A$ to $B$, then $s\:m \in \mathrm{ev}_{A, B}$ (Opponent can play any legal move);
- If $m_0 = \braket{*, m_A} \in \mathrm{ev}_{A, B}$ (an initial Opponent move in $\overline{(A^l \Rightarrow B^l) \otimes A^r}$), then $m_0\:m_A \in \mathrm{ev}_{A, B}$, where the second $m_A$ is the corresponding $PQ$-move in $\overline{A^l}$ justified by $m_0$ (Proponent invokes the function with argument $m_A$);
- If $s\:m_B \in \mathrm{ev}_{A, B}$ has odd length, where $m_B$ is an initial move of $\overline{B^l}$ (justified by $m_A$ in $\overline{A^l}$), then $s\:m_B\:m'_B \in \mathrm{ev}_{A, B}$, where $m'_B = m_B$ is the corresponding initial Proponent move in $B^r$ with no justifier (when the function returns $m_B$, Proponent forwards it as the result of the application);
- If $s\:m \in \mathrm{ev}_{A, B}$ has odd length for any other move $m$ (a non-initial move in $\overline{A^l}, \overline{A^r}, \overline{B^l}$, or $B^r$), then $s\:m\:m' \in \mathrm{ev}_{A, B}$, where $m' = m$ is the copy of $m$ in the opposite occurrence ($A^l \leftrightarrow A^r$ or $B^l \leftrightarrow B^r$), with its justification pointer coming from the copy of the move that justifies $m$ (where $m_0$ serves as the $A^r$-copy of $m_A$; Proponent plays copycat between the two copies of $A$ and between the two copies of $B$).

Intuitively, we can interpret $\mathrm{ev}_{A, B}$ as a strategy that has copycat behavior between the two occurrences of arena $A$ ($A^{l}$ and $A^{r}$), and between the two occurrences of arena $B$ ($B^{l}$ and $B^{r}$).

For instance, we can visualize $\mathrm{ev}_{Nat, Nat}$ like this:

<div data-strategy="ev(nat, nat)"></div>

We can now define our interpretation of function application:

$$
\sem{\Gamma \vdash t_1\; t_2 : T_2} = \lpair{\sem{\Gamma \vdash t_1 : T_1 \to T_2}}{\sem{\Gamma \vdash t_2 : T_1}} ; \mathrm{ev} : \sem{\Gamma} \to \sem{T_2}
$$

where $\sem{\Gamma \vdash t_1 : T_1 \to T_2} : \sem{\Gamma} \to (\sem{T_1} \Rightarrow \sem{T_2})$ and $\sem{\Gamma \vdash t_2 : T_1} : \sem{\Gamma} \to \sem{T_1}$.

### Addition

To define addition, we first look at the corresponding typing rule:

$$
\begin{gathered}
\dfrac{\Gamma \vdash t_1 : \text{nat} \qquad \Gamma \vdash t_2 : \text{nat}}{\Gamma \vdash t_1 + t_2 : \text{nat}}\;\text{\small (T-Add)}
\end{gathered}
$$

We'll interpret addition with this structure:

$$
\sem{\Gamma \vdash t_1 + t_2 : \text{nat}} =\: ??(\sem{\Gamma \vdash t_1 : \text{nat}}, \sem{\Gamma \vdash t_2 : \text{nat}}) : \sem{\Gamma} \to Nat
$$

We already have all the components we need to define this.
The idea is that the two strategies corresponding to each natural number are strategies from the context arena to the $Nat$ arena, and so, their legal sequences each end with some number move as the initial move in the result arena.
If we pair those two strategies, then we end up with a strategy that ends with the two number moves combined, and now we can compose it with an *addition* strategy $\mathrm{plus}$ which receives the combined numbers and returns their sum:

$$
\mathrm{plus} = \{\, \varepsilon,\; \braket{n_1, n_2},\; \braket{n_1, n_2}\:(n_1 + n_2) \mid n_1, n_2 \in \mathbb{N} \,\} : Nat \otimes Nat \to Nat
$$

Now we can define our interpretation of addition[^plus-equiv]:

[^plus-equiv]: We could equivalently define $\mathrm{plus}: Nat \Rightarrow (Nat \Rightarrow Nat)$ as a strategy that behaves like the function $\lambda x : nat.\,(\lambda y : nat.\, x + y)$, and interpret a term $t_1 + t_2$ as the function application $((\lambda x : nat.\,(\lambda y : nat.\, x + y))\: t_1)\: t_2$.

$$
\sem{\Gamma \vdash t_1 + t_2 : \text{nat}} = \lpair{\sem{\Gamma \vdash t_1 : \text{nat}}}{\sem{\Gamma \vdash t_2 : \text{nat}}} ; \mathrm{plus} : \sem{\Gamma} \to Nat
$$

where $\sem{\Gamma \vdash t_1 : \text{nat}} : \sem{\Gamma} \to Nat$ and $\sem{\Gamma \vdash t_2 : \text{nat}} : \sem{\Gamma} \to Nat$.

TODO: example?

### Full interpretation

Putting together all of the definitions, here's the complete interpretation of our language:

**Type interpretation** ($\sem{T}$)

$$
\begin{array}{rcl}
\sem{\text{nat}} &=& Nat \\
\sem{\text{unit}} &=& \mathbbm{1} \\
\sem{T_1 \to T_2} &=& \sem{T_1} \Rightarrow \sem{T_2} \\
\sem{T_1 \times T_2} &=& \sem{T_1} \otimes \sem{T_2}
\end{array}
$$

**Context interpretation** ($\sem{\Gamma}$)

$$
\begin{array}{rcll}
\sem{\cdot} &=& \mathbbm{1} & \\
\sem{x : T} &=& \sem{T} & \\
\sem{\Gamma, x : T} &=& \sem{\Gamma} \otimes \sem{T} & \quad (\Gamma \neq \cdot)
\end{array}
$$

**Program interpretation** ($\sem{\Gamma \vdash t : T} : \sem{\Gamma} \to \sem{T}$)

$$
\begin{array}{rcl}
\sem{\Gamma \vdash n : \text{nat}} &=& \{\, \varepsilon,\; m,\; m\:n \mid \cdot \vdash_{\sem{\Gamma}} m \,\} \\[0.5em]
\sem{\Gamma \vdash () : \text{unit}} &=& \{\, \varepsilon,\; m,\; m\:* \mid \cdot \vdash_{\sem{\Gamma}} m \,\} \\[0.5em]
\sem{\Gamma \vdash x : T} &=& \pi_x \quad (x : T \in \Gamma) \\[0.5em]
\sem{\Gamma \vdash \lambda x : T_1.\, t : T_1 \to T_2} &=& p\lambda(\sem{\Gamma, x : T_1 \vdash t : T_2}) \\[0.5em]
\sem{\Gamma \vdash t_1\; t_2 : T_2} &=& \lpair{\sem{\Gamma \vdash t_1 : T_1 \to T_2}}{\sem{\Gamma \vdash t_2 : T_1}} ; \mathrm{ev} \\[0.5em]
\sem{\Gamma \vdash t_1 + t_2 : \text{nat}} &=& \lpair{\sem{\Gamma \vdash t_1 : \text{nat}}}{\sem{\Gamma \vdash t_2 : \text{nat}}} ; \mathrm{plus}
\end{array}
$$

## Playground

You can explore our game semantics interpretation and try out any type or program from our language in the standalone visualizers:

- [Arena visualizer](./arena.html): build and inspect the arena graph for any type expression.
- [Strategy visualizer](./strategy.html): visualize the strategy for any well-typed program.
- [Strategy operators visualizer](./strategy-explore.html): visualize the application of strategy operators (currying, pairing, composition) and inspect built-in strategies ($\pi_i$, $\mathrm{ev}$, $\mathrm{plus}$).

===

TODO: examples in vis for each interpretation rule

## References

[^ref]

