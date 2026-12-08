"use client";

import PageError from "./error";
import "./nicejobs-theme.css";

export default function GlobalError() {
  return <html lang="en" style={{ colorScheme: "light dark" }}>
    <body style={{ margin: 0 }}><PageError/></body>
  </html>;
}
