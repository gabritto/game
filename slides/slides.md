---
theme: default
title: Visualizing Game Semantics
info: |
  Visualizing call-by-value game semantics.
class: text-center
drawings:
  persist: false
transition: slide-left
comark: true
---

# Visualizing Game Semantics

Gabriela Araujo Britto

---

# Motivation

- There are different techniques for defining the *semantics* of a programming language
- One of them is **game semantics**:
  - Types → Arenas
  - Programs → Strategies
- Game semantics papers include some static diagrams...
- But not for every definition, and **none are interactive**:
    - You can't answer a question that's not already in the paper
    - You can't check that your understanding is correct!

---

# Solution

- An interactive visual explainer for game semantics
- For people who have basic PLT knowledge
- Uses the call-by-value game semantics variant as defined by Honda & Yoshida[^1]
- Visualizations for each definition explained

[^1]: Kohei Honda and Nobuko Yoshida. "Game-theoretic analysis of call-by-value computation." *Theoretical Computer Science*, 221(1):393–456, 1999.

---

# Basic definitions: reference programming language

$$
\begin{array}{lrcl}
\text{Base types} & G &::=& \text{nat} \mid \text{unit} \\
\text{Types}      & T &::=& G \mid T \to T \mid T \times T \mid (T) \\
\text{Terms}      & t &::=& n \mid () \mid x \mid \lambda x : T.\, t \mid t\; t \mid t + t \mid (t) \\
\text{Contexts}   & \Gamma &::=& \cdot \mid \Gamma, x : T
\end{array}
$$

Example program (identity function):

$$
\underset{\text{context}}{\underline{\;\cdot\;}} \;\vdash\; \underset{\text{term}}{\underline{\lambda x : \text{nat}.\, x}} \;:\; \underset{\text{type}}{\underline{\text{nat} \to \text{nat}}}
$$

---

# Arenas: definition

Formally, an arena is defined as a triple:

- a set of **moves**;
- a labeling function which labels each move as either **O**pponent or **P**roponent and either **Q**uestion or **A**nswer;
- an enabling relation between moves defining initial moves and which moves enable which other moves

Game semantics interprets **types** as **arenas**

---

# Data abstraction: arenas

<div class="mt-4 grid grid-cols-[1fr_1px_1fr] gap-6 items-stretch">
  <div class="flex justify-center items-start pt-2">
    <img src="/arena-abstraction.svg" alt="Diagram of data abstraction for arenas" class="w-full h-auto dark:invert" />
  </div>
  <div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
  <div class="min-w-0">
    <ArenaVis type="nat" :scale="0.82" />
  </div>
</div>

---

# Data abstraction: arenas

<div class="mt-4 grid grid-cols-[1fr_1px_1fr] gap-6 items-stretch">
  <div class="flex justify-center items-start pt-2">
    <img src="/arena-comp-abstraction.svg" alt="Diagram of data abstraction for arenas" class="w-full h-auto dark:invert" />
  </div>
  <div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
  <div class="min-w-0">
    <ArenaVis type="nat" :scale="0.82" />
  </div>
</div>

<!-- Change to nat -> nat -->


---

# Task abstraction: arenas

<div class="mt-3 grid grid-cols-[1.25fr_1px_1fr] gap-5 items-stretch">
<div class="min-w-0">

- **(TA1)** Identify the neighborhood of a node in an arena graph
  - Domain: understand the enabling relation in the arena definition
- **(TA2)** Identify subtrees of an arena graph rooted at nodes with a Question label
  - Domain: identify moves of an arena corresponding to a function call
- **(TA3)** Identify which base arena graph in an arena graph a node belongs to
  - Domain: identify the arena origin of a move
- **(TA4)** Identify the correspondence between:
  - a base type string, base arena string, and base arena graph
  - a type operator string, arena operator string, and arena graph operator
  - Domain: understand how game semantics interprets types as arenas

</div>
<div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
<div class="min-w-0">
  <ArenaVis type="nat -> nat" :scale="0.72" />
</div>
</div>

<style>
li {
  font-size: 1rem;
  line-height: 1.45;
  margin-bottom: 0.25rem;
}
ul ul li {
  font-size: 0.92rem;
  line-height: 1.38;
  margin-bottom: 0.1rem;
}
</style>

---

# Arena algorithm

<div class="mt-3 grid grid-cols-[1.25fr_1px_1fr] gap-5 items-stretch">
<div class="min-w-0">

Graph layout algorithm based on a rectilinear grid:
- Each base arena string and arena operator string is a column
- Each node is positioned in the column of the corresponding base arena or arena operator of origin
- One row for each layer of the tree
- Each node is positioned in the row of its depth

Containment marks algorithm:
- Group nodes by row and column
- Compute a box around those nodes according to their bounds
- Use D3 to draw a prettier shape for this box

</div>
<div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
<div class="min-w-0">
  <ArenaVis type="nat -> nat" :scale="0.72" />
</div>
</div>

<style>
li {
  font-size: 1rem;
  line-height: 1.45;
  margin-bottom: 0.25rem;
}
ul ul li {
  font-size: 0.92rem;
  line-height: 1.38;
  margin-bottom: 0.1rem;
}
</style>

---

# Strategies: definition

A **justified sequence** from context arena $A$ to term arena $B$ is a pair of:

- a sequence of moves from either $A$ or $B$;
- justification pointers between moves of the sequence, such that each pointer respects $A$ and $B$'s enabling relations

Then, a **strategy** from $A$ to $B$ is a set of justified sequences from $A$ to $B$.

---

# Data abstraction: strategies

<div class="mt-4 grid grid-cols-[1fr_1px_1fr] gap-6 items-stretch">
  <div class="flex justify-center items-start pt-2">
    <img src="/strategy-abstraction-1.svg" alt="Diagram of data abstraction for strategies" class="w-full h-auto dark:invert" />
  </div>
  <div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
  <div class="min-w-0">
    <StrategyVis program="|- 13" :scale="0.80" />
  </div>
</div>

<!-- Change to |- \x: nat. x + 1 -->

---

# Task abstraction: strategies

<div class="mt-3 grid grid-cols-[1.25fr_1px_1fr] gap-5 items-stretch">
<div class="min-w-0">

- **(TS0)** Identify which moves come after a given move in a strategy sequence
  - Domain: understand the behavior of a justified sequence
- **(TS1)** Identify the correspondence between:
  - context string, context type string, context arena string, and context arena graph
  - term string, term type string, term arena string, and term arena graph
  - Domain: understand how a program gives rise to a context type and a term type, interpreted as a context arena and a term arena
- **(TS3)** Identify occurrences of different nodes with the same move label in a strategy sequence
  - Domain: identify occurrences of the same move in a justified sequence
- **(TAS1)** Identify which nodes and edges in an arena graph are part of a strategy subtree
  - Domain: understand that justified sequences are composed of moves taken from the context and term arenas, with justification pointers from their enabling relations

</div>
<div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
<div class="min-w-0">
  <StrategyVis program="|- \x: nat. x + 1" :scale="0.80" />
</div>
</div>

<style>
li {
  font-size: 1rem;
  line-height: 1.45;
  margin-bottom: 0.25rem;
}
ul ul li {
  font-size: 0.92rem;
  line-height: 1.38;
  margin-bottom: 0.1rem;
}
</style>

---

# Strategy algorithm

<div class="mt-3 grid grid-cols-[1.25fr_1px_1fr] gap-5 items-stretch">
<div class="min-w-0">

Same graph layout algorithm as the arena visualization, but:
- Each row now contains only one node from either arena graph
- Each node is placed into a row in the order it appears in the strategy sequence

</div>
<div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
<div class="min-w-0">
  <StrategyVis program="|- \x: nat. x + 1" :scale="0.80" />
</div>
</div>

<style>
li {
  font-size: 1rem;
  line-height: 1.45;
  margin-bottom: 0.25rem;
}
ul ul li {
  font-size: 0.92rem;
  line-height: 1.38;
  margin-bottom: 0.1rem;
}
</style>

---

# Data abstraction: strategy operators

<div class="mt-4 grid grid-cols-[1fr_1px_1.1fr] gap-6 items-stretch">
  <div class="flex justify-center items-start pt-2">
    <img src="/strategy-abstraction-2.svg" alt="Diagram of data abstraction for strategy operators" class="w-full h-auto dark:invert" />
  </div>
  <div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
  <div class="min-w-0">
    <StrategyExplorerVis operator="curry" input="x: nat |- x" :scale="0.49" />
  </div>
</div>

---

# Task abstraction: strategy operators

<div class="mt-3 grid grid-cols-[1fr_1px_1.5fr] gap-5 items-stretch">
<div class="min-w-0">

- **(TS2)** Identify the correspondence between a strategy operator and how each argument strategy sequence and its subtrees transform into the resulting strategy sequence and subtrees
  - Domain: understand the definition and behavior of a strategy operator acting on strategies

</div>
  <div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
  <div class="min-w-0">
    <StrategyExplorerVis operator="curry" input="x: nat |- x" :scale="0.54" />
  </div>
</div>

<style>
li {
  font-size: 1rem;
  line-height: 1.45;
  margin-bottom: 0.25rem;
}
ul ul li {
  font-size: 0.92rem;
  line-height: 1.38;
  margin-bottom: 0.1rem;
}
</style>


---

# Strengths

- Visualization for every definition
- Interactivity means users can explore any type or program in the language

---

# Limitations

- Designed for small arena graphs and few strategy sequences
- No step-by-step visualization of the recursive interpretation of strategies (future work)
