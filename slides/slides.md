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
- Game semantics papers include some diagrams...
- But not for every definition, and **none are interactive**:
    - You can't answer a question that's not already in the paper
    - You can't check that your understanding is correct!

---

# Solution

- An interactive visual explainer for game semantics
- Visualizations for each definition explained
- For people who have basic PLT knowledge
- Uses the call-by-value game semantics variant as defined by Honda & Yoshida[^1]

[^1]: Kohei Honda and Nobuko Yoshida. "Game-theoretic analysis of call-by-value computation." *Theoretical Computer Science*, 221(1):393–456, 1999.

---

# Basic definitions: reference programming language

<div class="grammar-block">

$$
\begin{array}{lrcl}
\text{Base types} & G &::=& \underset{\text{\color{#6b7280}natural numbers}}{\text{nat}\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}unit type}}{\text{unit}\vphantom{()}} \\[1.3em]
\text{Types}      & T &::=& \underset{\text{\color{#6b7280}base type}}{G\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}function type}}{T \to T\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}product type}}{T \times T\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}grouping}}{(T)} \\[1.3em]
\text{Terms}      & t &::=& \underset{\text{\color{#6b7280}number}}{n\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}unit value}}{()} \;\mid\; \underset{\text{\color{#6b7280}variable}}{x\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}abstraction}}{\lambda x : T.\, t\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}function application}}{t\; t\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}addition}}{t + t\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}grouping}}{(t)} \\[1.3em]
\text{Contexts}   & \Gamma &::=& \underset{\text{\color{#6b7280}empty context}}{\cdot\vphantom{()}} \;\mid\; \underset{\text{\color{#6b7280}variable binding}}{\Gamma, x : T\vphantom{()}}
\end{array}
$$

</div>

Example program (identity function):

$$
\underset{\text{context}}{\underline{\;\cdot\;}} \;\vdash\; \underset{\text{term}}{\underline{\lambda x : \text{nat}.\, x}} \;:\; \underset{\text{type}}{\underline{\text{nat} \to \text{nat}}}
$$

<style>
.grammar-block :deep(.katex-display) {
  text-align: left;
  font-size: 0.92em;
}
</style>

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
  - a base type, base arena, and base arena graph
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

# Arena graph layout algorithm

<div class="mt-3 grid grid-cols-[1.25fr_1px_1fr] gap-5 items-stretch">
<div class="min-w-0">

Graph layout algorithm based on a rectilinear grid:
- Each base arena and arena operator is a column
- Each node is positioned in the column of the corresponding base arena or arena operator of origin
- Each node is positioned in the row of its tree depth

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
- justification pointers between moves of the sequence, where if move $m$ justifies move $n$, then $m$ enables $n$ in either arena A or B.

Then, a **strategy** from $A$ to $B$ is a set of justified sequences from $A$ to $B$.

Game semantics interprets **programs** as **strategies**.

---

# Data abstraction: strategies

<div class="mt-4 grid grid-cols-[1.3fr_1px_1fr] gap-6 items-stretch">
  <div class="flex justify-center items-start pt-2">
    <img src="/strategy-abstraction-1.svg" alt="Diagram of data abstraction for strategies" class="w-full h-auto dark:invert" />
  </div>
  <div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
  <div class="min-w-0">
    <StrategyVis program="f: nat -> nat |- f 0" :scale="0.75" />
  </div>
</div>

---

# Task abstraction: strategies

<div class="mt-3 grid grid-cols-[1.25fr_1px_1fr] gap-5 items-stretch">
<div class="min-w-0">

- **(TS0)** Identify which moves come after a given move in a strategy sequence
  - Domain: understand the behavior of a justified sequence
- **(TS1)** Identify the correspondence between:
  - context, context type, context arena, and context arena graph
  - term, term type, term arena, and term arena graph
  - Domain: understand how a program gives rise to a context type and a term type, interpreted as a context arena and a term arena
- **(TS3)** Identify occurrences of different nodes with the same text label in a strategy sequence
  - Domain: identify occurrences of the same move in a justified sequence
- **(TAS1)** Identify which nodes and edges in an arena graph are part of a strategy subtree
  - Domain: understand that justified sequences are composed of moves taken from the context and term arenas, with justification pointers from their enabling relations

</div>
<div class="bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
<div class="min-w-0">
  <StrategyVis program="|- \x: nat. x" :scale="0.74" />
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

# Discussion

- Strengths:
  - Visualizations for every definition
  - Interactivity means users can explore any type or program in the language
- Limitations:
  - Visualizations designed for small arena graphs of depth 10 and width 6, and 2 to 3 strategy sequences at a time
  - No step-by-step visualization of the recursive interpretation of strategies (future work)


