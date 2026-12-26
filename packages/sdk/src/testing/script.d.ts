/** A file and what it imports, bundled into one script that sets `pageReader`. See `inline-script.ts`. */
declare module '*?script' {
  const code: string;
  export default code;
}
