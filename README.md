# Visualizing Game Semantics

This is an interactive visual explainer website for call-by-value game semantics.
You can access it at https://gabritto.github.io/game/.

## Setup

The code for the website 
First, install dependencies:

```sh
npm ci
```

Then, to launch the website locally (assuming you have Node.js installed), run:

```sh
npm run dev
```

To build the website into the `/dist/web` folder, run:

```sh
npm run build
```

## Repository structure

Contents of the `/slides` and `/report` folders should be ignored.

After installing dependencies, all of the dependencies will be inside `/node_modules`.
We use Ohm for parsing types and programs, D3.js for building static and interactive visualizations, and Vite as a build tool for the website.

Source code scripts for the website is in `/src`, and tests are in `/test`, and the web pages are the `.html` files in the root directory.
The content of the website is in `explainer.md`.
The grammar for the programming language we use as reference is in `language.ohm`.

All code in this repository with the exception of dependencies in  `/node_modules` was developed by me with the assistance of Copilot.
The content of the website was fully authored by me.

The structure of `/src` is as follows:
- All arena-related code is in `arena.ts`, including the data structures for representing arenas, the code to convert a type to an arena representation, and the code for visualizing arenas.
`arena-page.ts` has auxiliary code for embedding the interactive arena view.
- All strategy-related code is in `strategy.ts`, including the data structures for representing strategies, the code to convert a program to a strategy, and the code for visualizing strategies.
`strategy-page.ts` has auxiliary code for embedding the interactive strategy view. `strategy-operators.ts` has code for visualizing the strategy operators, and `strategy-operators-page.ts` has auxiliary code for embedding the interactive strategy operators view.
- `utils.ts` has an utility function, `visualizer-widget.ts` has code for rendering all of the strategy and arena views, `parser.ts` has code for converting the output of the Ohm parser into our AST representation of types and programs, and the several `.css` files have styles for the website.
- The two static figures used for arena operators in the explainer are implemented in `explainer.figure.ts`.

`arena.html` is the arena visualizer page, `index.html` is the main explainer page, `strategy.html` is the strategy visualizer page, and `strategy-explore.html` is the strategy operators visualizer page.