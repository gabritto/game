import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeCitation from "rehype-citation";
import rehypeKatex, { type Options as RehypeKatexOptions } from "rehype-katex";
import rehypeStringify from "rehype-stringify";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));
const bibliographyRelativePath = "src/references.bib";
const bibliographyFullPath = fileURLToPath(new URL("./src/references.bib", import.meta.url));

type MacroExpander = { consumeArgs(n: number): { text: string }[][] };

const katexMacros: NonNullable<RehypeKatexOptions["macros"]> = {
    // Support \mathbbm{1} from LaTeX's bbm package (and fall back to \mathbb for letters).
    "\\mathbbm": (context: object) => {
        const arg = (context as MacroExpander).consumeArgs(1)[0];
        const text = arg.map(token => token.text).reverse().join("");
        return text === "1"
            ? "\\html@mathml{1\\mkern-4.5mu\\mathrm{l}}{\\mathbb{1}}"
            : `\\mathbb{${text}}`;
    },
    "\\move": "\\htmlData{move=#1}{#2}",
    "\\jmove": "\\htmlData{move=#1,justifier=#2}{#3}",
    "\\sem": "\\llbracket #1 \\rrbracket",
    "\\lpair": "\\langle\\!\\langle #1, #2 \\rangle\\!\\rangle_l",
};

function markdownMathPlugin(): Plugin {
    const processor = unified()
        .use(remarkParse)
        .use(remarkGfm, { singleTilde: false })
        .use(remarkMath)
        .use(remarkRehype, { allowDangerousHtml: true, footnoteLabelProperties: {} })
        .use(rehypeCitation, {
            path: projectRoot,
            bibliography: bibliographyRelativePath,
            linkCitations: true,
        })
        .use(rehypeKatex, {
            macros: katexMacros,
            strict: (errorCode: string) => (errorCode === "htmlExtension" ? "ignore" : "warn"),
            trust: true,
        })
        .use(rehypeStringify, { allowDangerousHtml: true });

    return {
        name: "markdown-math",
        async transform(code, id) {
            if (!id.endsWith(".md")) {
                return null;
            }
            this.addWatchFile(bibliographyFullPath);
            const file = await processor.process(code);
            for (const message of file.messages) {
                this.warn(String(message));
            }
            return {
                code: `export default ${JSON.stringify(String(file))};`,
                map: null,
            };
        },
        handleHotUpdate({ file, server }) {
            if (file !== bibliographyFullPath) {
                return;
            }
            const mdModules = [...server.moduleGraph.idToModuleMap.values()]
                .filter(mod => mod.id?.endsWith(".md"));
            for (const mod of mdModules) {
                server.moduleGraph.invalidateModule(mod);
            }
            return mdModules;
        },
    };
}

export default defineConfig({
    base: "./",
    plugins: [markdownMathPlugin()],
    build: {
        rollupOptions: {
            input: {
                main: fileURLToPath(new URL("./index.html", import.meta.url)),
                arena: fileURLToPath(new URL("./arena.html", import.meta.url)),
                strategy: fileURLToPath(new URL("./strategy.html", import.meta.url)),
                strategyExplore: fileURLToPath(new URL("./strategy-explore.html", import.meta.url)),
            },
        },
    },
});