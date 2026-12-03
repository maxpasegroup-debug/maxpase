import { heroui } from "@heroui/theme";

export default heroui({
  defaultTheme: "light",
  themes: {
    light: {
      layout: { hoverOpacity: ".9" },
      colors: {
        background: "#f8fafc",
        foreground: "#222f3c",
        primary: { DEFAULT: "#335f80", foreground: "#ffffff" },
        secondary: { DEFAULT: "#dafa83", foreground: "#1b2b3b" },
        focus: "#41769e",
      },
    },
    dark: {
      colors: {
        background: "#141b23",
        foreground: "#eef3f7",
        content1: "#212c37",
        primary: { DEFAULT: "#3a6385", foreground: "#ffffff" },
        secondary: { DEFAULT: "#dafa83", foreground: "#1b2b3b" },
        focus: "#95c5eb",
      },
    },
  },
});
