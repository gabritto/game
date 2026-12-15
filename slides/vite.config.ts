import { fileURLToPath } from "node:url";

const workspaceRoot = fileURLToPath(new URL("..", import.meta.url));

export default {
  server: {
    fs: {
      allow: [workspaceRoot],
    },
  },
};
