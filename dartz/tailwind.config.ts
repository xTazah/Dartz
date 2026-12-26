import type { Config } from "tailwindcss";
// Not from "@nextui-org/react": that loads the whole component library just to compile CSS.
const { nextui } = require("@nextui-org/theme");

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    // Only the NextUI components in use; add the name here when using another one
    // (popover holds the tooltip styles).
    "./node_modules/@nextui-org/theme/dist/components/(button|modal|popover|spinner|tabs).js",
  ],
  theme: {
    extend: {
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-conic":
          "conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
      },
    },
  },
  darkMode: "class",
  plugins: [nextui()],
};
export default config;
